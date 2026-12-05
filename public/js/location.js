/**
 * Techythrone Academy — Hardened Location Acquisition & Geocoding Engine
 *
 * Design principles:
 * 1. Check-In / Check-Out ALWAYS request a fresh browser geolocation reading (maximumAge: 0)
 *    with a dual-track probe (enableHighAccuracy: true AND enableHighAccuracy: false in parallel)
 *    so laptops/PCs without dedicated GPS hardware resolve in ~1-3 seconds instead of timing out.
 * 2. Page-load warmup (initLocationWarmup) is strictly provisional and NEVER reused for attendance.
 * 3. Accuracy thresholds (configurable):
 *      0 - 20m   : Good (GPS_VERIFIED — resolves immediately)
 *      21 - 50m  : Acceptable (GPS_VERIFIED — brief 600ms settle to catch sharper fix)
 *      51 - 100m : Retry (brief 2s settle; if window expires -> BROWSER_LOCATION unverified)
 *      > 100m    : Rejected for verified attendance (BROWSER_LOCATION unverified)
 * 4. Coordinates remain the primary data; reverse geocoding runs all providers in parallel
 *    with Promise.any (resolving in <1.5s) and NEVER upgrades verification status.
 * 5. NEVER silently substitutes server/ISP IP geolocation (which causes fake datacenter/ISP
 *    locations on cloud/remote servers).
 */

const LOCATION_CLASSIFICATIONS = Object.freeze({
  GPS_VERIFIED: 'GPS_VERIFIED',
  BROWSER_LOCATION: 'BROWSER_LOCATION',
  IP_ESTIMATED: 'IP_ESTIMATED',
  USER_SELECTED: 'USER_SELECTED',
  LOCATION_UNAVAILABLE: 'LOCATION_UNAVAILABLE'
});

const LOCATION_POLICY_DEFAULTS = {
  goodMaxMeters: 20,
  acceptableMaxMeters: 50,
  retryMaxMeters: 100,
  maxWaitMs: 2000,
  acceptableSettleMs: 500,
  coarseSettleMs: 1200,
  unavailableGraceMs: 800,
  staleReadingAgeMs: 60000,
  reverseGeocodeTimeoutMs: 1200,
  allowUnverifiedGps: true,
  allowManualSelection: true,
  officeLat: null,
  officeLng: null,
  officeRadiusMeters: 0,
  geofenceMode: 'flag', // 'flag' | 'enforce'
  maxJumpSpeedKmh: 150
};

let _locationPolicy = { ...LOCATION_POLICY_DEFAULTS };
let _provisionalLocation = null; // Strictly non-authoritative warmup hint
let _warmupPromise = null;
let _activeRequestSeq = 0;
let _activeCancelFn = null;

/**
 * Update runtime accuracy and exception policy from Admin Settings.
 */
function configureLocationPolicy(settings) {
  if (!settings || typeof settings !== 'object') return { ..._locationPolicy };

  const num = (val, fallback, minVal) => {
    const n = Number(val);
    return Number.isFinite(n) && n >= minVal ? n : fallback;
  };
  const bool = (val, fallback) => {
    if (val === undefined || val === null || val === '') return fallback;
    if (typeof val === 'boolean') return val;
    return String(val).toLowerCase() === 'true';
  };

  _locationPolicy = {
    goodMaxMeters: num(settings.gpsGoodMeters, LOCATION_POLICY_DEFAULTS.goodMaxMeters, 5),
    acceptableMaxMeters: num(settings.gpsAcceptableMeters, LOCATION_POLICY_DEFAULTS.acceptableMaxMeters, 10),
    retryMaxMeters: num(settings.gpsRetryMeters, LOCATION_POLICY_DEFAULTS.retryMaxMeters, 20),
    maxWaitMs: Math.min(12000, num(settings.gpsMaxWaitSec, LOCATION_POLICY_DEFAULTS.maxWaitMs / 1000, 3) * 1000),
    acceptableSettleMs: LOCATION_POLICY_DEFAULTS.acceptableSettleMs,
    coarseSettleMs: LOCATION_POLICY_DEFAULTS.coarseSettleMs,
    unavailableGraceMs: LOCATION_POLICY_DEFAULTS.unavailableGraceMs,
    staleReadingAgeMs: LOCATION_POLICY_DEFAULTS.staleReadingAgeMs,
    reverseGeocodeTimeoutMs: LOCATION_POLICY_DEFAULTS.reverseGeocodeTimeoutMs,
    allowUnverifiedGps: bool(settings.allowUnverifiedGps, LOCATION_POLICY_DEFAULTS.allowUnverifiedGps),
    allowManualSelection: bool(settings.allowManualSelection, bool(settings.allowUnverifiedGps, LOCATION_POLICY_DEFAULTS.allowManualSelection)),
    officeLat: settings.officeLat !== undefined && settings.officeLat !== '' && Number.isFinite(Number(settings.officeLat))
      ? Number(settings.officeLat) : null,
    officeLng: settings.officeLng !== undefined && settings.officeLng !== '' && Number.isFinite(Number(settings.officeLng))
      ? Number(settings.officeLng) : null,
    officeRadiusMeters: num(settings.officeRadiusMeters, LOCATION_POLICY_DEFAULTS.officeRadiusMeters, 0),
    geofenceMode: settings.geofenceMode === 'enforce' ? 'enforce' : 'flag',
    maxJumpSpeedKmh: num(settings.maxJumpSpeedKmh, LOCATION_POLICY_DEFAULTS.maxJumpSpeedKmh, 10)
  };

  // Enforce monotonic threshold ordering
  if (_locationPolicy.acceptableMaxMeters < _locationPolicy.goodMaxMeters) {
    _locationPolicy.acceptableMaxMeters = _locationPolicy.goodMaxMeters;
  }
  if (_locationPolicy.retryMaxMeters < _locationPolicy.acceptableMaxMeters) {
    _locationPolicy.retryMaxMeters = _locationPolicy.acceptableMaxMeters;
  }

  return { ..._locationPolicy };
}

function getLocationPolicy() {
  return { ..._locationPolicy };
}

/**
 * Validate geographic coordinates (rejects NaN, out-of-range, and Null Island 0,0).
 */
function isValidCoordinates(lat, lng) {
  if (lat === null || lat === undefined || lat === '' || lng === null || lng === undefined || lng === '') {
    return false;
  }
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return false;
  if (nLat < -90 || nLat > 90 || nLng < -180 || nLng > 180) return false;
  if (Math.abs(nLat) < 1e-6 && Math.abs(nLng) < 1e-6) return false;
  return true;
}

/**
 * Haversine distance in meters between two WGS-84 coordinates.
 */
function calculateDistanceMeters(lat1, lng1, lat2, lng2) {
  if (!isValidCoordinates(lat1, lng1) || !isValidCoordinates(lat2, lng2)) return null;
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(Number(lat2) - Number(lat1));
  const dLng = toRad(Number(lng2) - Number(lng1));
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(Number(lat1))) * Math.cos(toRad(Number(lat2))) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Classify a browser geolocation accuracy reading using active thresholds.
 */
function classifyBrowserAccuracy(accuracyMeters, policy = _locationPolicy) {
  const acc = Number(accuracyMeters);
  if (!Number.isFinite(acc) || acc <= 0) {
    return {
      tier: 'REJECTED',
      classification: LOCATION_CLASSIFICATIONS.BROWSER_LOCATION,
      verified: false
    };
  }
  if (acc <= policy.goodMaxMeters) {
    return {
      tier: 'GOOD',
      classification: LOCATION_CLASSIFICATIONS.GPS_VERIFIED,
      verified: true
    };
  }
  if (acc <= policy.acceptableMaxMeters) {
    return {
      tier: 'ACCEPTABLE',
      classification: LOCATION_CLASSIFICATIONS.GPS_VERIFIED,
      verified: true
    };
  }
  if (acc <= policy.retryMaxMeters) {
    return {
      tier: 'RETRY',
      classification: LOCATION_CLASSIFICATIONS.BROWSER_LOCATION,
      verified: false
    };
  }
  return {
    tier: 'REJECTED',
    classification: LOCATION_CLASSIFICATIONS.BROWSER_LOCATION,
    verified: false
  };
}

/**
 * Cancel any in-flight location acquisition cleanly.
 */
function cancelPendingLocationAcquisition() {
  _activeRequestSeq += 1;
  if (typeof _activeCancelFn === 'function') {
    try {
      _activeCancelFn();
    } catch (_) { }
    _activeCancelFn = null;
  }
}

/**
 * Provisional page-load warmup (triggers permission/hardware pre-lock and stores
 * a strictly non-authoritative hint for UI preview). NEVER used for attendance verification.
 */
function initLocationWarmup() {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return null;
  if (_warmupPromise) return _warmupPromise;

  _warmupPromise = new Promise((resolve) => {
    let finished = false;
    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        resolve(null);
      }
    }, 3500);

    try {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          if (!pos || !pos.coords || !isValidCoordinates(pos.coords.latitude, pos.coords.longitude)) {
            resolve(null);
            return;
          }
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const acc = pos.coords.accuracy;
          _provisionalLocation = {
            lat,
            lng,
            accuracy: acc,
            address: formatLocation(lat, lng),
            classification: LOCATION_CLASSIFICATIONS.BROWSER_LOCATION,
            verified: false,
            provisional: true,
            timestamp: Date.now()
          };
          resolve(_provisionalLocation);
        },
        () => {
          if (!finished) {
            finished = true;
            clearTimeout(timer);
            resolve(null);
          }
        },
        { enableHighAccuracy: false, timeout: 3000, maximumAge: 10000 }
      );
    } catch (_) {
      clearTimeout(timer);
      resolve(null);
    }
  }).catch(() => null);

  return _warmupPromise;
}

function getProvisionalLocationHint() {
  return _provisionalLocation ? { ..._provisionalLocation } : null;
}

/**
 * Fresh browser geolocation acquisition using dual-track probing:
 * - Track A: watchPosition({ enableHighAccuracy: true, maximumAge: 0 }) for hardware GPS / fine Wi-Fi
 * - Track B: parallel getCurrentPosition({ enableHighAccuracy: false, maximumAge: 0 }) after 400ms
 *   so laptops/desktops without GPS chips resolve OS Wi-Fi positioning in ~1-2s instead of hanging.
 * Always keeps the lowest-accuracy (most precise) reading.
 */
function queryFastBrowserPosition(maxWaitMs = _locationPolicy.maxWaitMs, options = {}) {
  const policy = { ..._locationPolicy, ...(options.policy || {}) };
  const waitMs = Math.max(1500, Math.min(12000, Number(maxWaitMs) || policy.maxWaitMs));
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;

  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({ position: null, errorCode: 'GEOLOCATION_UNSUPPORTED', errorMessage: 'Geolocation is not supported by this browser.' });
      return;
    }

    cancelPendingLocationAcquisition();
    const mySeq = _activeRequestSeq;
    const requestStartedAt = Date.now();

    let settled = false;
    let watchId = null;
    let hardTimer = null;
    let acceptableSettleTimer = null;
    let coarseSettleTimer = null;
    let desktopProbeTimer = null;
    let bestPos = null;
    let bestAcc = Infinity;
    let lastError = null;
    let sawPermissionDenied = false;

    const cleanup = () => {
      if (hardTimer) { clearTimeout(hardTimer); hardTimer = null; }
      if (acceptableSettleTimer) { clearTimeout(acceptableSettleTimer); acceptableSettleTimer = null; }
      if (coarseSettleTimer) { clearTimeout(coarseSettleTimer); coarseSettleTimer = null; }
      if (desktopProbeTimer) { clearTimeout(desktopProbeTimer); desktopProbeTimer = null; }
      if (watchId !== null && typeof navigator.geolocation.clearWatch === 'function') {
        try { navigator.geolocation.clearWatch(watchId); } catch (_) { }
        watchId = null;
      }
      if (_activeCancelFn === cancelHandler) {
        _activeCancelFn = null;
      }
    };

    const finish = (pos, errorCode = null, errorMessage = null) => {
      if (settled || mySeq !== _activeRequestSeq) return;
      settled = true;
      cleanup();
      resolve({ position: pos, errorCode, errorMessage });
    };

    const finishWithBest = () => {
      if (bestPos) {
        const evalBest = classifyBrowserAccuracy(bestAcc, policy);
        if (!evalBest.verified) {
          const msg = evalBest.tier === 'RETRY'
            ? `Device location accuracy is ±${Math.round(bestAcc)}m (verified threshold ≤${policy.acceptableMaxMeters}m).`
            : `Laptop/Wi-Fi location accuracy is ±${Math.round(bestAcc)}m (verified threshold ≤${policy.acceptableMaxMeters}m).`;
          finish(bestPos, 'POOR_ACCURACY', msg);
        } else {
          finish(bestPos, null, null);
        }
      } else if (sawPermissionDenied || (lastError && lastError.code === 1)) {
        finish(null, 'PERMISSION_DENIED', 'Location permission denied. Enable browser & OS location access and retry.');
      } else if (lastError && lastError.code === 2) {
        finish(null, 'POSITION_UNAVAILABLE', 'Device location is unavailable. Turn on OS Location Services (Windows / macOS Location Services) and retry, or select Manual Place.');
      } else {
        finish(null, 'GPS_TIMEOUT', 'Could not lock device location. Ensure OS Location Services & Wi-Fi are enabled, or use Manual Place search.');
      }
    };

    const cancelHandler = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ position: bestPos, errorCode: 'CANCELLED', errorMessage: 'Location request superseded.' });
    };
    _activeCancelFn = cancelHandler;

    const handleReading = (pos) => {
      if (settled || mySeq !== _activeRequestSeq) return;
      if (!pos || !pos.coords) return;

      const { latitude, longitude, accuracy } = pos.coords;
      if (!isValidCoordinates(latitude, longitude)) return;

      // Reject readings clearly cached before this fresh request began
      if (pos.timestamp && Number.isFinite(pos.timestamp)) {
        if (pos.timestamp < requestStartedAt - policy.staleReadingAgeMs) {
          return;
        }
      }

      const acc = Number(accuracy);
      if (!Number.isFinite(acc) || acc <= 0) return;

      // Keep the lowest-accuracy (most precise) reading only
      let improved = false;
      if (acc < bestAcc) {
        bestAcc = acc;
        bestPos = pos;
        improved = true;
      }

      const evalBest = classifyBrowserAccuracy(bestAcc, policy);

      if (onProgress) {
        try {
          onProgress({
            lat: bestPos.coords.latitude,
            lng: bestPos.coords.longitude,
            accuracy: bestAcc,
            tier: evalBest.tier,
            classification: evalBest.classification,
            elapsedMs: Date.now() - requestStartedAt
          });
        } catch (_) { }
      }

      // 0 - 20m (Good): resolve immediately
      if (bestAcc <= policy.goodMaxMeters) {
        finish(bestPos, null, null);
        return;
      }

      // 21 - 50m (Acceptable): brief 600ms settle window to let any incoming <=20m fix arrive
      if (bestAcc <= policy.acceptableMaxMeters) {
        if (coarseSettleTimer) { clearTimeout(coarseSettleTimer); coarseSettleTimer = null; }
        if (!acceptableSettleTimer) {
          acceptableSettleTimer = setTimeout(() => {
            finish(bestPos, null, null);
          }, policy.acceptableSettleMs || 600);
        }
        return;
      }

      // >50m (Laptop Wi-Fi / Coarse): wait at most 1.8s for a sharper fix, then resolve immediately
      if (improved || !coarseSettleTimer) {
        if (coarseSettleTimer) clearTimeout(coarseSettleTimer);
        const coarseMs = Math.min(waitMs, policy.coarseSettleMs || 1800);
        coarseSettleTimer = setTimeout(() => {
          finishWithBest();
        }, coarseMs);
      }
    };

    const runDesktopLowAccuracyProbe = () => {
      if (settled || mySeq !== _activeRequestSeq) return;
      try {
        navigator.geolocation.getCurrentPosition(
          (lowPos) => {
            if (settled || mySeq !== _activeRequestSeq) return;
            handleReading(lowPos);
          },
          (err) => {
            if (settled || mySeq !== _activeRequestSeq) return;
            if (err && err.code === 1) {
              sawPermissionDenied = true;
              finish(null, 'PERMISSION_DENIED', 'Location permission denied. Enable browser & OS location access and retry.');
            } else if (!bestPos && lastError) {
              finishWithBest();
            }
          },
          { enableHighAccuracy: false, maximumAge: 0, timeout: Math.min(4500, waitMs) }
        );
      } catch (_) {}
    };

    const handleError = (err) => {
      if (settled || mySeq !== _activeRequestSeq) return;
      lastError = err;
      if (err && err.code === 1) {
        sawPermissionDenied = true;
        finish(
          null,
          'PERMISSION_DENIED',
          'Location permission denied. Enable browser location access and Windows/device Location Services, then retry.'
        );
        return;
      }
      // If high-accuracy GPS errored (e.g. desktop without GPS chip), immediately trigger OS Wi-Fi probe
      if (!bestPos) {
        runDesktopLowAccuracyProbe();
      }
    };

    // Parallel desktop Wi-Fi location probe after 400ms so laptops without GPS don't wait for high-accuracy timeout
    desktopProbeTimer = setTimeout(runDesktopLowAccuracyProbe, 400);

    hardTimer = setTimeout(() => {
      if (settled || mySeq !== _activeRequestSeq) return;
      finishWithBest();
    }, waitMs);

    try {
      if (typeof navigator.geolocation.watchPosition === 'function') {
        watchId = navigator.geolocation.watchPosition(
          handleReading,
          handleError,
          {
            enableHighAccuracy: true,
            maximumAge: 0,
            timeout: Math.min(5000, waitMs)
          }
        );
      } else {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            handleReading(pos);
            if (!settled) finishWithBest();
          },
          handleError,
          { enableHighAccuracy: true, maximumAge: 0, timeout: Math.min(5000, waitMs) }
        );
      }
    } catch (ex) {
      finish(null, 'POSITION_UNAVAILABLE', 'Failed to invoke browser geolocation: ' + ex.message);
    }
  });
}

/**
 * Legacy helper name retained cleanly — returns { coords, gpsTimestamp } or throws.
 */
async function acquireBestPosition(maxWaitMs = _locationPolicy.maxWaitMs, options = {}) {
  const res = await queryFastBrowserPosition(maxWaitMs, options);
  if (!res || !res.position) {
    const err = new Error((res && res.errorMessage) || 'Location unavailable');
    err.code = (res && res.errorCode) || 'LOCATION_UNAVAILABLE';
    throw err;
  }
  return res.position;
}

/**
 * Check geolocation permission status cleanly.
 */
async function checkLocationPermission() {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return 'unsupported';
  if (navigator.permissions && navigator.permissions.query) {
    try {
      const status = await navigator.permissions.query({ name: 'geolocation' });
      return status.state; // 'granted' | 'prompt' | 'denied'
    } catch (_) { }
  }
  return 'unknown';
}

/**
 * Fast non-blocking permission check before opening the camera modal.
 * Avoids running a slow 9-10s dummy getCurrentPosition before the camera opens.
 */
async function requestLocationPermission() {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return 'unsupported';
  const perm = await checkLocationPermission();
  return perm;
}

/**
 * Fetch with explicit timeout wrapper so slow/offline geocoding never hangs check-in.
 */
async function fetchWithTimeout(url, options = {}, timeoutMs = _locationPolicy.reverseGeocodeTimeoutMs) {
  if (typeof AbortController !== 'undefined') {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: ctrl.signal });
    } finally {
      clearTimeout(tid);
    }
  }
  return await fetch(url, options);
}

/**
 * Reverse geocode coordinates into a readable address without requiring an API key.
 * Queries multiple free OpenStreetMap / BigDataCloud providers in parallel so the
 * fastest responder resolves in <1.5 seconds instead of waiting sequentially.
 */
async function reverseGeocodeAddress(lat, lng) {
  if (!isValidCoordinates(lat, lng)) {
    return 'Coordinates unavailable';
  }
  const latStr = Number(lat).toFixed(6);
  const lngStr = Number(lng).toFixed(6);
  const timeoutMs = _locationPolicy.reverseGeocodeTimeoutMs || 2200;

  const tryProxy = async () => {
    const pRes = await fetchWithTimeout(
      `/api/reverse-geocode?lat=${encodeURIComponent(latStr)}&lng=${encodeURIComponent(lngStr)}`,
      {},
      timeoutMs
    );
    if (pRes && pRes.ok) {
      const pJson = await pRes.json();
      if (pJson && pJson.success && pJson.data && pJson.data.address && !pJson.data.address.startsWith(latStr)) {
        return pJson.data.address;
      }
    }
    throw new Error('Proxy geocode empty');
  };

  const tryNominatim = async () => {
    const res = await fetchWithTimeout(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
      { headers: { 'Accept-Language': 'en' } },
      timeoutMs
    );
    if (res && res.ok) {
      const data = await res.json();
      if (data && data.address) {
        const a = data.address;
        const parts = [
          a.amenity || a.building || a.office || a.shop || a.road || a.pedestrian || a.neighbourhood,
          a.suburb || a.village || a.town || a.city_district,
          a.city || a.county || a.state_district,
          a.state,
          a.postcode
        ].filter(Boolean);
        if (parts.length > 0) return parts.join(', ');
      }
      if (data && data.display_name) return data.display_name;
    }
    throw new Error('Nominatim empty');
  };

  const tryPhoton = async () => {
    const ph = await fetchWithTimeout(
      `https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}`,
      {},
      timeoutMs
    );
    if (ph && ph.ok) {
      const d = await ph.json();
      if (d && d.features && d.features.length > 0) {
        const p = d.features[0].properties || {};
        const parts = [p.name, p.street, p.district || p.suburb, p.city || p.county, p.state, p.postcode].filter(Boolean);
        if (parts.length > 0) return parts.join(', ');
      }
    }
    throw new Error('Photon empty');
  };

  const tryBigDataCloud = async () => {
    const bdc = await fetchWithTimeout(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`,
      {},
      timeoutMs
    );
    if (bdc && bdc.ok) {
      const data = await bdc.json();
      const parts = [
        data.localityInfo && data.localityInfo.administrative && data.localityInfo.administrative.slice(-1)[0]
          ? data.localityInfo.administrative.slice(-1)[0].name : null,
        data.locality || data.city,
        data.principalSubdivision,
        data.postcode,
        data.countryName
      ].filter(Boolean);
      const unique = [...new Set(parts)];
      if (unique.length > 0) return unique.join(', ');
    }
    throw new Error('BigDataCloud empty');
  };

  try {
    if (typeof Promise.any === 'function') {
      return await Promise.any([tryNominatim(), tryPhoton(), tryBigDataCloud(), tryProxy()]);
    }
    return await tryNominatim();
  } catch (_) {
    return `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
  }
}

/**
 * Explicit diagnostic location lookup.
 * NOTE: Never returns IP-based coordinates for attendance because IP geolocation
 * resolves to ISP hubs or cloud server datacenters (fake location).
 */
async function getNetworkDiagnosticEstimate() {
  try {
    const sRes = await fetchWithTimeout('/api/geolocation', {}, 3500);
    if (sRes && sRes.ok) {
      const j = await sRes.json();
      if (j && j.success && j.data && isValidCoordinates(j.data.lat, j.data.lng)) {
        // Only trust local Windows Location Services hardware/OS fix, NEVER IP fallback
        if (j.data.source === 'windows_location_service') {
          const acc = Number.isFinite(Number(j.data.accuracy)) ? Number(j.data.accuracy) : null;
          const winVerified = Boolean(j.data.isExact);
          return {
            lat: Number(j.data.lat),
            lng: Number(j.data.lng),
            accuracy: acc,
            address: j.data.address || formatLocation(j.data.lat, j.data.lng),
            classification: j.data.classification || LOCATION_CLASSIFICATIONS.BROWSER_LOCATION,
            accuracyTier: winVerified ? 'ACCEPTABLE' : 'OS',
            verified: winVerified,
            isEstimated: !winVerified,
            source: 'windows_location_service',
            gpsTimestamp: new Date().toISOString(),
            capturedAtMs: Date.now(),
            errorCode: winVerified ? null : 'POOR_ACCURACY',
            errorMessage: winVerified ? null : 'Acquired from Windows Location Services.'
          };
        }
      }
    }
  } catch (_) { }
  return null;
}

/**
 * Construct an explicitly unverified manual place selection payload.
 */
function createManualSelectedLocation(item) {
  if (!item || !isValidCoordinates(item.lat, item.lng)) {
    return null;
  }
  const lat = Number(item.lat);
  const lng = Number(item.lng);
  return {
    lat,
    lng,
    accuracy: null,
    address: String(item.address || formatLocation(lat, lng)).trim(),
    classification: LOCATION_CLASSIFICATIONS.USER_SELECTED,
    accuracyTier: 'MANUAL',
    verified: false,
    isEstimated: true,
    source: 'user_selected',
    gpsTimestamp: new Date().toISOString(),
    capturedAtMs: Date.now(),
    errorCode: 'USER_SELECTED_UNVERIFIED',
    errorMessage: 'Manually selected place — unverified (permitted under admin exception policy).'
  };
}

/**
 * Evaluate whether a location satisfies submission policy on the client before POST.
 * Phase 3 & 5 rule: NEVER block check-in/check-out because location failed;
 * capture the best available signal within 2 seconds and label/flag appropriately.
 */
function evaluateLocationPolicy(loc, policy = _locationPolicy, workMode = 'onsite') {
  if (!loc || loc.classification === LOCATION_CLASSIFICATIONS.LOCATION_UNAVAILABLE || !isValidCoordinates(loc.lat, loc.lng)) {
    if (loc && loc.officeMatch) {
      return {
        allowed: true,
        requiresException: false,
        statusLabel: 'IN_OFFICE',
        reason: `IN_OFFICE (${loc.branchName || 'Office Network Verified'})`
      };
    }
    return {
      allowed: true,
      requiresException: true,
      statusLabel: 'NO_LOCATION',
      reason: `NO_LOCATION (${(loc && loc.errorMessage) || 'Browser location unavailable — flagged for admin review'})`
    };
  }

  if (loc.officeMatch) {
    return {
      allowed: true,
      requiresException: false,
      statusLabel: 'IN_OFFICE',
      reason: `IN_OFFICE (${loc.branchName || 'Office Network Verified'})`
    };
  }

  if (loc.classification === LOCATION_CLASSIFICATIONS.GPS_VERIFIED && Number.isFinite(Number(loc.accuracy)) && Number(loc.accuracy) <= (policy.acceptableMaxMeters || 50)) {
    return {
      allowed: true,
      requiresException: false,
      statusLabel: 'IN_OFFICE',
      reason: 'IN_OFFICE (Verified coordinates)'
    };
  }

  if (Number.isFinite(Number(loc.accuracy)) && Number(loc.accuracy) <= 3000) {
    return {
      allowed: true,
      requiresException: true,
      statusLabel: 'APPROXIMATE',
      reason: `APPROXIMATE (±${Math.round(Number(loc.accuracy))}m)`
    };
  }

  return {
    allowed: true,
    requiresException: true,
    statusLabel: 'OUTSIDE_OFFICE_REVIEW',
    reason: 'OUTSIDE_OFFICE_REVIEW (Needs admin review)'
  };
}

/**
 * Derive Phase 5 status label from any location or attendance record metadata.
 * Labels:
 * - IN_OFFICE (network verified)
 * - APPROXIMATE (accuracy in meters)
 * - OUTSIDE_OFFICE_REVIEW (needs admin review)
 * - NO_LOCATION (reason shown)
 */
function derivePhase5StatusLabel(meta = {}) {
  const explicit = meta.statusLabel || meta.status_label || '';
  if (['IN_OFFICE', 'APPROXIMATE', 'OUTSIDE_OFFICE_REVIEW', 'NO_LOCATION'].includes(explicit)) {
    return explicit;
  }
  if (meta.officeMatch || meta.office_match) {
    return 'IN_OFFICE';
  }
  const cls = String(meta.classification || '').toUpperCase();
  const ver = String(meta.verification || '').toLowerCase();
  const hasCoords = isValidCoordinates(meta.lat, meta.lng);
  const acc = Number(meta.accuracy);

  if (ver.includes('outside') || ver.includes('jump')) {
    return 'OUTSIDE_OFFICE_REVIEW';
  }
  if (cls === 'GPS_VERIFIED' && (!ver || ver === 'verified' || ver.includes('in_office'))) {
    return 'IN_OFFICE';
  }
  if (hasCoords) {
    if (Number.isFinite(acc) && acc > 0 && acc <= 5000 && cls !== 'IP_ESTIMATED') {
      return 'APPROXIMATE';
    }
    return 'OUTSIDE_OFFICE_REVIEW';
  }
  return 'NO_LOCATION';
}

/**
 * Render HTML badge for Phase 5 status label + Phase 6 anti-fake flags.
 */
function formatPhase5StatusBadgeHtml(meta = {}) {
  const esc = (s) => String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const label = derivePhase5StatusLabel(meta);
  const acc = Number(meta.accuracy);
  const hasAcc = Number.isFinite(acc) && acc > 0;
  const branch = meta.branchName || meta.branch_name || '';
  const errReason = meta.errorMessage || meta.error_message || meta.reason || '';

  let bg = '#F3F4F6';
  let fg = '#374151';
  let border = '#D1D5DB';
  let text = label;

  if (label === 'IN_OFFICE') {
    bg = '#DCFCE7';
    fg = '#166534';
    border = '#86EFAC';
    text = branch ? `IN_OFFICE (${branch} • network verified)` : 'IN_OFFICE (network verified)';
  } else if (label === 'APPROXIMATE') {
    bg = '#FEF3C7';
    fg = '#92400E';
    border = '#FDE68A';
    text = hasAcc ? `APPROXIMATE (±${Math.round(acc)}m)` : 'APPROXIMATE (Wi-Fi/IP estimate)';
  } else if (label === 'OUTSIDE_OFFICE_REVIEW') {
    bg = '#FFEDD5';
    fg = '#9A3412';
    border = '#FED7AA';
    text = hasAcc
      ? `OUTSIDE_OFFICE_REVIEW (±${Math.round(acc)}m • needs admin review)`
      : 'OUTSIDE_OFFICE_REVIEW (needs admin review)';
  } else {
    bg = '#FEE2E2';
    fg = '#991B1B';
    border = '#FECACA';
    const shortReason = errReason ? String(errReason).slice(0, 55) : 'browser permission / OS location off';
    text = `NO_LOCATION (${shortReason})`;
  }

  let flagsList = [];
  if (Array.isArray(meta.flags)) {
    flagsList = meta.flags.filter(Boolean);
  } else if (typeof meta.flags === 'string' && meta.flags.trim()) {
    try {
      const parsed = JSON.parse(meta.flags);
      if (Array.isArray(parsed)) flagsList = parsed.filter(Boolean);
    } catch (_) {
      flagsList = meta.flags.split(',').map((s) => s.trim()).filter(Boolean);
    }
  } else if (meta.verification && (String(meta.verification).toLowerCase().includes('flagged') || String(meta.verification).toLowerCase().includes('exception'))) {
    flagsList = [String(meta.verification)];
  } else if (label === 'OUTSIDE_OFFICE_REVIEW' || label === 'NO_LOCATION') {
    flagsList = ['NEEDS_REVIEW'];
  }

  const flagHtml = flagsList.length > 0
    ? ` <span style="display:inline-flex;align-items:center;gap:3px;padding:1px 6px;border-radius:4px;font-size:0.68rem;font-weight:700;background:#FEE2E2;color:#991B1B;border:1px solid #FCA5A5;margin-left:4px;" title="${esc('Flagged: ' + flagsList.join(', '))}">🚩 Flagged (${esc(flagsList.join(', '))})</span>`
    : '';

  return `<div style="margin-top:3px;display:flex;flex-wrap:wrap;align-items:center;gap:4px;"><span style="display:inline-block;padding:2px 7px;border-radius:4px;font-size:0.71rem;font-weight:700;background:${bg};color:${fg};border:1px solid ${border};">${esc(text)}</span>${flagHtml}</div>`;
}

/**
 * Sanitize legacy "Location unavailable" address strings from older Google Sheets rows
 * so the UI always displays Phase 5 status terminology.
 */
function sanitizeLegacyLocationAddress(rawAddr, meta = {}) {
  const s = String(rawAddr || '').trim();
  const isLegacyUnavail = !s || s.toLowerCase() === 'location unavailable' || s === '—';
  if (!isLegacyUnavail) {
    return s;
  }
  if (isValidCoordinates(meta.lat, meta.lng)) {
    return `${Number(meta.lat).toFixed(4)}, ${Number(meta.lng).toFixed(4)}`;
  }
  const label = derivePhase5StatusLabel(meta);
  if (label === 'IN_OFFICE') {
    const branch = meta.branchName || meta.branch_name || 'Office Network Verified';
    return `IN_OFFICE (${branch})`;
  }
  if (label === 'APPROXIMATE') {
    return 'APPROXIMATE (Desktop Wi-Fi)';
  }
  if (label === 'OUTSIDE_OFFICE_REVIEW') {
    return 'OUTSIDE_OFFICE_REVIEW (Needs Admin Review)';
  }
  return 'NO_LOCATION (Desktop browser location off)';
}

/**
 * Primary Attendance Location Acquisition Entry Point (Phase 3 Fast Capture).
 * Captures the best possible location within 2 seconds (2000 ms hard cap):
 * 1. Uses cached warm-up fix immediately if < 60 seconds old (source: "cached").
 * 2. Otherwise races browser getCurrentPosition (2000ms) against /api/location/ip-estimate (1500ms).
 * 3. Never blocks check-in/check-out if location fails.
 */
async function getCurrentLocation(argOrOptions = {}) {
  const opts = (typeof argOrOptions === 'boolean')
    ? { forceFresh: false }
    : (argOrOptions || {});

  const policy = { ..._locationPolicy, ...(opts.policy || {}) };
  const maxWaitMs = Math.min(2000, Number(opts.maxWaitMs) || 2000);

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent('techy:fast-location-start'));
    } catch (_) {}
  }

  try {
    // Prefer Phase 3 window.getLocationFast (registered by LocationProvider) when running in browser
    if (typeof window !== 'undefined' && typeof window.getLocationFast === 'function') {
      const fastRes = await window.getLocationFast();
      if (fastRes && isValidCoordinates(fastRes.latitude, fastRes.longitude)) {
        const lat = Number(fastRes.latitude);
        const lng = Number(fastRes.longitude);
        const accuracy = Number.isFinite(Number(fastRes.accuracy)) ? Number(fastRes.accuracy) : 100;
        const evalRes = classifyBrowserAccuracy(accuracy, policy);

        let classification = evalRes.classification;
        if (fastRes.source === 'ip_estimate') {
          classification = LOCATION_CLASSIFICATIONS.IP_ESTIMATED;
        }

        // Fast non-blocking reverse geocode capped at 900ms so total UX stays snappy
        const skipGeocode = Boolean(opts.skipReverseGeocode);
        const address = fastRes.address
          ? fastRes.address
          : (skipGeocode
              ? formatLocation(lat, lng)
              : await fetchWithTimeout(
                  `/api/reverse-geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`,
                  {},
                  900
                )
                  .then((r) => (r && r.ok ? r.json() : null))
                  .then((j) => (j && j.data && j.data.address ? j.data.address : formatLocation(lat, lng)))
                  .catch(() => formatLocation(lat, lng)));

        const statusLabel = fastRes.officeMatch
          ? 'IN_OFFICE'
          : (fastRes.source === 'ip_estimate'
              ? 'OUTSIDE_OFFICE_REVIEW'
              : 'APPROXIMATE');

        return {
          lat,
          lng,
          accuracy,
          address: address || formatLocation(lat, lng),
          classification,
          accuracyTier: evalRes.tier,
          verified: Boolean(fastRes.officeMatch || evalRes.verified),
          isEstimated: fastRes.source === 'ip_estimate' || !evalRes.verified,
          source: fastRes.source || 'gps_wifi',
          officeMatch: Boolean(fastRes.officeMatch),
          branchName: fastRes.branchName || null,
          statusLabel,
          ipLatitude: fastRes.ipLatitude || null,
          ipLongitude: fastRes.ipLongitude || null,
          gpsTimestamp: new Date(fastRes.timestamp || Date.now()).toISOString(),
          capturedAtMs: fastRes.timestamp || Date.now(),
          errorCode: null,
          errorMessage: fastRes.error || null
        };
      }

      // Even if coordinates failed, office IP may have matched
      if (fastRes) {
        const statusLabel = fastRes.officeMatch ? 'IN_OFFICE' : 'NO_LOCATION';
        const reason = fastRes.error || 'Browser permission denied or OS Location Services off';
        return {
          lat: null,
          lng: null,
          accuracy: null,
          address: fastRes.officeMatch
            ? `IN_OFFICE (${fastRes.branchName || 'Office Network Verified'})`
            : `NO_LOCATION (${reason})`,
          classification: LOCATION_CLASSIFICATIONS.LOCATION_UNAVAILABLE,
          accuracyTier: 'UNAVAILABLE',
          verified: Boolean(fastRes.officeMatch),
          isEstimated: true,
          source: fastRes.source || 'none',
          officeMatch: Boolean(fastRes.officeMatch),
          branchName: fastRes.branchName || null,
          statusLabel,
          ipLatitude: fastRes.ipLatitude || null,
          ipLongitude: fastRes.ipLongitude || null,
          gpsTimestamp: new Date().toISOString(),
          capturedAtMs: Date.now(),
          errorCode: 'NO_LOCATION',
          errorMessage: reason
        };
      }
    }

    // Fallback path (e.g. unit tests or before LocationProvider hydration): 2000ms cap
    const { position, errorCode, errorMessage } = await queryFastBrowserPosition(maxWaitMs, {
      policy,
      onProgress: opts.onProgress
    });

    if (position && position.coords && isValidCoordinates(position.coords.latitude, position.coords.longitude)) {
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      const accuracy = Number(position.coords.accuracy);
      const evalRes = classifyBrowserAccuracy(accuracy, policy);
      const gpsTs = position.timestamp && Number.isFinite(position.timestamp)
        ? new Date(position.timestamp).toISOString()
        : new Date().toISOString();

      const skipGeocode = Boolean(opts.skipReverseGeocode);
      const address = skipGeocode
        ? formatLocation(lat, lng)
        : await reverseGeocodeAddress(lat, lng).catch(() => formatLocation(lat, lng));

      const statusLabel = evalRes.verified ? 'IN_OFFICE' : 'APPROXIMATE';

      return {
        lat,
        lng,
        accuracy,
        address: address || formatLocation(lat, lng),
        classification: evalRes.classification,
        accuracyTier: evalRes.tier,
        verified: evalRes.verified,
        isEstimated: !evalRes.verified,
        source: 'gps_wifi',
        statusLabel,
        gpsTimestamp: gpsTs,
        capturedAtMs: position.timestamp || Date.now(),
        errorCode: evalRes.verified ? null : (errorCode || 'POOR_ACCURACY'),
        errorMessage: evalRes.verified
          ? null
          : (errorMessage || `APPROXIMATE (±${Math.round(accuracy)}m)`)
      };
    }

    const fallbackReason = errorMessage || 'Browser GPS unavailable (check permission & OS Location Services)';
    return {
      lat: null,
      lng: null,
      accuracy: null,
      address: `NO_LOCATION (${fallbackReason})`,
      classification: LOCATION_CLASSIFICATIONS.LOCATION_UNAVAILABLE,
      accuracyTier: 'UNAVAILABLE',
      verified: false,
      isEstimated: true,
      source: 'none',
      statusLabel: 'NO_LOCATION',
      gpsTimestamp: null,
      capturedAtMs: null,
      errorCode: errorCode || 'NO_LOCATION',
      errorMessage: fallbackReason
    };
  } finally {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new CustomEvent('techy:fast-location-end'));
      } catch (_) {}
    }
  }
}

/**
 * Format coordinates concisely for UI display.
 */
function formatLocation(lat, lng) {
  if (!isValidCoordinates(lat, lng)) return 'NO_LOCATION (Coordinates unavailable)';
  return `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
}

/**
 * Generate a clickable OpenStreetMap URL with a pin at the exact coordinates (no API key needed).
 */
function getLocationLink(lat, lng) {
  if (!isValidCoordinates(lat, lng)) return null;
  const nLat = Number(lat);
  const nLng = Number(lng);
  return `https://www.openstreetmap.org/?mlat=${encodeURIComponent(nLat)}&mlon=${encodeURIComponent(nLng)}#map=17/${encodeURIComponent(nLat)}/${encodeURIComponent(nLng)}`;
}

if (typeof window !== 'undefined') {
  window.derivePhase5StatusLabel = derivePhase5StatusLabel;
  window.formatPhase5StatusBadgeHtml = formatPhase5StatusBadgeHtml;
  window.sanitizeLegacyLocationAddress = sanitizeLegacyLocationAddress;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    LOCATION_CLASSIFICATIONS,
    LOCATION_POLICY_DEFAULTS,
    configureLocationPolicy,
    getLocationPolicy,
    isValidCoordinates,
    calculateDistanceMeters,
    classifyBrowserAccuracy,
    cancelPendingLocationAcquisition,
    initLocationWarmup,
    getProvisionalLocationHint,
    queryFastBrowserPosition,
    acquireBestPosition,
    checkLocationPermission,
    requestLocationPermission,
    reverseGeocodeAddress,
    getNetworkDiagnosticEstimate,
    createManualSelectedLocation,
    evaluateLocationPolicy,
    derivePhase5StatusLabel,
    formatPhase5StatusBadgeHtml,
    sanitizeLegacyLocationAddress,
    getCurrentLocation,
    formatLocation,
    getLocationLink
  };
}
