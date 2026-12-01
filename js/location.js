/**
 * Techythrone Academy — Hardened Location Acquisition & Geocoding Engine
 *
 * Design principles:
 * 1. Check-In / Check-Out ALWAYS request a fresh browser geolocation reading (maximumAge: 0).
 * 2. Page-load warmup (initLocationWarmup) is strictly provisional and NEVER reused for attendance.
 * 3. Accuracy thresholds (configurable):
 *      0 - 20m   : Good (GPS_VERIFIED — resolves immediately)
 *      21 - 50m  : Acceptable (GPS_VERIFIED — brief settle to catch sharper fix)
 *      51 - 100m : Retry (keeps watching within 30s window; if window expires -> BROWSER_LOCATION unverified)
 *      > 100m    : Rejected for verified attendance (BROWSER_LOCATION unverified)
 * 4. Coordinates remain the primary data; reverse geocoding resolves the label only
 *    and NEVER upgrades verification status or accuracy classification.
 * 5. No silent IP or remote-server Wi-Fi substitution on GPS failure.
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
  maxWaitMs: 30000,
  acceptableSettleMs: 1500,
  coarseSettleMs: 5000,
  unavailableGraceMs: 4000,
  staleReadingAgeMs: 15000,
  reverseGeocodeTimeoutMs: 2500,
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
    maxWaitMs: num(settings.gpsMaxWaitSec, LOCATION_POLICY_DEFAULTS.maxWaitMs / 1000, 5) * 1000,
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
    }, 6000);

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
        { enableHighAccuracy: true, timeout: 5500, maximumAge: 0 }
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
 * Fresh browser geolocation acquisition using watchPosition with maximumAge: 0.
 * Evaluates incoming fixes up to maxWaitMs (default 30s), prevents race conditions,
 * rejects stale cached readings, and always picks the lowest-accuracy reading.
 *
 * Legacy name preserved for compatibility; never reads browser cache.
 */
function queryFastBrowserPosition(maxWaitMs = _locationPolicy.maxWaitMs, options = {}) {
  const policy = { ..._locationPolicy, ...(options.policy || {}) };
  const waitMs = Math.max(1000, Number(maxWaitMs) || policy.maxWaitMs);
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
    let unavailableTimer = null;
    let bestPos = null;
    let bestAcc = Infinity;
    let lastError = null;
    let sawPermissionDenied = false;

    const cleanup = () => {
      if (hardTimer) { clearTimeout(hardTimer); hardTimer = null; }
      if (acceptableSettleTimer) { clearTimeout(acceptableSettleTimer); acceptableSettleTimer = null; }
      if (coarseSettleTimer) { clearTimeout(coarseSettleTimer); coarseSettleTimer = null; }
      if (unavailableTimer) { clearTimeout(unavailableTimer); unavailableTimer = null; }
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
            ? `GPS accuracy is ±${Math.round(bestAcc)}m (needs ≤${policy.acceptableMaxMeters}m). Move outdoors/near a window and retry, or enable Admin Exception Policy in Settings.`
            : `Location accuracy ±${Math.round(bestAcc)}m exceeds verified limit (≤${policy.acceptableMaxMeters}m). Enable Admin Exception Policy in Settings for desktop/Wi-Fi check-in, or retry with GPS.`;
          finish(bestPos, 'POOR_ACCURACY', msg);
        } else {
          finish(bestPos, null, null);
        }
      } else if (sawPermissionDenied || (lastError && lastError.code === 1)) {
        finish(null, 'PERMISSION_DENIED', 'Location permission denied. Enable browser & OS location access and retry.');
      } else if (lastError && lastError.code === 2) {
        finish(null, 'POSITION_UNAVAILABLE', 'Device location is currently unavailable. Check Windows Location Services / GPS toggle and retry.');
      } else {
        finish(null, 'GPS_TIMEOUT', `GPS acquisition timed out after ${Math.round(waitMs / 1000)}s without a position lock. Please retry.`);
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

      if (unavailableTimer) {
        clearTimeout(unavailableTimer);
        unavailableTimer = null;
      }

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

      // 0 - 20m (Good): resolve immediately, no unnecessary waiting
      if (bestAcc <= policy.goodMaxMeters) {
        finish(bestPos, null, null);
        return;
      }

      // 21 - 50m (Acceptable): brief settle window to let any incoming <=20m fix arrive
      if (bestAcc <= policy.acceptableMaxMeters) {
        if (coarseSettleTimer) { clearTimeout(coarseSettleTimer); coarseSettleTimer = null; }
        if (!acceptableSettleTimer) {
          acceptableSettleTimer = setTimeout(() => {
            finish(bestPos, null, null);
          }, policy.acceptableSettleMs);
        }
        return;
      }

      // 51 - 100m (Retry) & >100m (Rejected): wait briefly for sharper fix,
      // but don't stall for 30s if the device stops emitting better readings (e.g. desktop Wi-Fi).
      if (improved || !coarseSettleTimer) {
        if (coarseSettleTimer) clearTimeout(coarseSettleTimer);
        const coarseMs = Math.min(waitMs, policy.coarseSettleMs || 5000);
        coarseSettleTimer = setTimeout(() => {
          finishWithBest();
        }, coarseMs);
      }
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
      if (!bestPos && !unavailableTimer) {
        const graceMs = Math.min(waitMs, policy.unavailableGraceMs || 4000);
        unavailableTimer = setTimeout(() => {
          if (bestPos || settled || mySeq !== _activeRequestSeq) return;
          // Desktop/Laptop fallback: probe OS Wi-Fi / network location (enableHighAccuracy: false)
          try {
            navigator.geolocation.getCurrentPosition(
              (lowPos) => {
                if (settled || mySeq !== _activeRequestSeq) return;
                handleReading(lowPos);
                if (!settled) finishWithBest();
              },
              () => {
                if (!settled && !bestPos) finishWithBest();
              },
              { enableHighAccuracy: false, maximumAge: 30000, timeout: 8000 }
            );
          } catch (_) {
            finishWithBest();
          }
        }, graceMs);
      }
    };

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
            timeout: waitMs
          }
        );
      } else {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            handleReading(pos);
            if (!settled && bestPos && bestAcc > policy.goodMaxMeters) {
              const evalBest = classifyBrowserAccuracy(bestAcc, policy);
              if (evalBest.verified) {
                finish(bestPos, null, null);
              } else {
                finish(bestPos, 'POOR_ACCURACY', `Location accuracy too poor (±${Math.round(bestAcc)}m; needs ≤${policy.acceptableMaxMeters}m).`);
              }
            } else if (!settled && !bestPos) {
              finish(null, 'POSITION_UNAVAILABLE', 'Device location is unavailable.');
            }
          },
          handleError,
          { enableHighAccuracy: true, maximumAge: 0, timeout: waitMs }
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
 * Trigger the browser's geolocation permission prompt cleanly before opening
 * the camera modal so GPS and Camera permission prompts never collide.
 */
async function requestLocationPermission() {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return 'unsupported';
  const perm = await checkLocationPermission();
  if (perm === 'granted' || perm === 'denied') return perm;

  return new Promise((resolve) => {
    let done = false;
    const finish = (state) => {
      if (done) return;
      done = true;
      resolve(state);
    };
    const timer = setTimeout(() => finish('prompt'), 10000);
    try {
      navigator.geolocation.getCurrentPosition(
        () => { clearTimeout(timer); finish('granted'); },
        (err) => {
          clearTimeout(timer);
          finish(err && err.code === 1 ? 'denied' : 'granted');
        },
        { enableHighAccuracy: false, maximumAge: 60000, timeout: 9000 }
      );
    } catch (_) {
      clearTimeout(timer);
      finish('unknown');
    }
  });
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
 * Reverse geocode coordinates into a readable address.
 * NOTE: Coordinates remain the primary data; address lookup failures never fail
 * check-in, and successful address lookup NEVER upgrades GPS accuracy or verification.
 */
async function reverseGeocodeAddress(lat, lng) {
  if (!isValidCoordinates(lat, lng)) {
    return 'Coordinates unavailable';
  }
  const latStr = Number(lat).toFixed(6);
  const lngStr = Number(lng).toFixed(6);
  const timeoutMs = _locationPolicy.reverseGeocodeTimeoutMs || 5000;

  // Provider 1: Local proxy (Google Maps Geocoding -> OSM)
  try {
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
  } catch (_) { }

  // Provider 2: OpenStreetMap Nominatim
  try {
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
  } catch (_) { }

  // Provider 3: Komoot Photon
  try {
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
  } catch (_) { }

  // Provider 4: BigDataCloud
  try {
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
  } catch (_) { }

  return `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
}

/**
 * Explicit diagnostic IP location lookup (NEVER used silently to verify attendance).
 */
async function getNetworkDiagnosticEstimate() {
  try {
    const sRes = await fetchWithTimeout('/api/geolocation', {}, 8000);
    if (sRes && sRes.ok) {
      const j = await sRes.json();
      if (j && j.success && j.data && isValidCoordinates(j.data.lat, j.data.lng)) {
        const isWinLoc = j.data.source === 'windows_location_service';
        const acc = Number.isFinite(Number(j.data.accuracy)) ? Number(j.data.accuracy) : null;
        const winVerified = isWinLoc && Boolean(j.data.isExact);
        return {
          lat: Number(j.data.lat),
          lng: Number(j.data.lng),
          accuracy: acc,
          address: j.data.address || formatLocation(j.data.lat, j.data.lng),
          classification: isWinLoc
            ? (j.data.classification || LOCATION_CLASSIFICATIONS.BROWSER_LOCATION)
            : LOCATION_CLASSIFICATIONS.IP_ESTIMATED,
          accuracyTier: winVerified ? 'ACCEPTABLE' : (isWinLoc ? 'OS' : 'IP'),
          verified: winVerified,
          isEstimated: !winVerified,
          source: j.data.source || 'ip_fallback',
          gpsTimestamp: new Date().toISOString(),
          capturedAtMs: Date.now(),
          errorCode: winVerified ? null : (isWinLoc ? 'POOR_ACCURACY' : 'IP_ONLY'),
          errorMessage: winVerified
            ? null
            : (isWinLoc
                ? 'Acquired from Windows Location Services.'
                : 'Estimated from network/IP only (unverified for strict GPS attendance).')
        };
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
    errorMessage: 'Manually selected place — unverified (requires admin exception policy).'
  };
}

/**
 * Evaluate whether a location satisfies submission policy on the client before POST.
 * Note: the backend independently re-validates coordinates, accuracy, geofence, and policy.
 */
function evaluateLocationPolicy(loc, policy = _locationPolicy, workMode = 'onsite') {
  const mode = String(workMode || 'onsite').toLowerCase().trim();
  const isExceptionEnabled = Boolean(policy && policy.allowUnverifiedGps);

  if (!loc || loc.classification === LOCATION_CLASSIFICATIONS.LOCATION_UNAVAILABLE || !isValidCoordinates(loc.lat, loc.lng)) {
    if (isExceptionEnabled) {
      return {
        allowed: true,
        requiresException: true,
        reason: 'Location unavailable — permitted under administrator exception policy.'
      };
    }
    return {
      allowed: false,
      requiresException: false,
      reason: (loc && loc.errorMessage) || 'Verified GPS location is required for attendance. Please enable Location Services and retry.'
    };
  }

  // Strictly verified reading (0 - 50m browser geolocation)
  if (loc.classification === LOCATION_CLASSIFICATIONS.GPS_VERIFIED && Number.isFinite(Number(loc.accuracy)) && Number(loc.accuracy) <= policy.acceptableMaxMeters) {
    // Check optional client-side geofence preview (backend performs authoritative check too)
    if (mode !== 'remote' && isValidCoordinates(policy.officeLat, policy.officeLng) && Number(policy.officeRadiusMeters) > 0) {
      const dist = calculateDistanceMeters(loc.lat, loc.lng, policy.officeLat, policy.officeLng);
      if (dist !== null && dist > Number(policy.officeRadiusMeters) && policy.geofenceMode === 'enforce' && !isExceptionEnabled) {
        return {
          allowed: false,
          requiresException: false,
          distanceMeters: Math.round(dist),
          reason: `You appear to be ${Math.round(dist)}m from the configured office (allowed radius: ${Math.round(policy.officeRadiusMeters)}m).`
        };
      }
    }
    return { allowed: true, requiresException: false, reason: 'GPS location verified.' };
  }

  // Manual place selection
  if (loc.classification === LOCATION_CLASSIFICATIONS.USER_SELECTED) {
    if (policy.allowManualSelection || isExceptionEnabled) {
      return {
        allowed: true,
        requiresException: true,
        reason: 'Manual place selection permitted as an unverified exception.'
      };
    }
    return {
      allowed: false,
      requiresException: false,
      reason: 'Manual place selection is unverified and blocked unless administrator exception policy is enabled.'
    };
  }

  // Coarse browser location (>50m) or IP estimate
  if (isExceptionEnabled) {
    return {
      allowed: true,
      requiresException: true,
      reason: `Unverified location (${loc.classification}) permitted under administrator exception policy.`
    };
  }

  const accText = Number.isFinite(Number(loc.accuracy)) ? ` (±${Math.round(Number(loc.accuracy))}m)` : '';
  return {
    allowed: false,
    requiresException: false,
    reason: (loc && loc.errorMessage) || `Location accuracy${accText} does not meet verified threshold (≤${policy.acceptableMaxMeters}m). Please retry.`
  };
}

/**
 * Primary Attendance Location Acquisition Entry Point.
 * Always triggers a fresh browser geolocation watch with maximumAge: 0.
 * Never returns warmup/cached coordinates and never silently substitutes IP coordinates.
 */
async function getCurrentLocation(argOrOptions = {}) {
  const opts = (typeof argOrOptions === 'boolean')
    ? { forceFresh: true }
    : (argOrOptions || {});

  const policy = { ..._locationPolicy, ...(opts.policy || {}) };
  const maxWaitMs = Number(opts.maxWaitMs) || policy.maxWaitMs;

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

    return {
      lat,
      lng,
      accuracy,
      address: address || formatLocation(lat, lng),
      classification: evalRes.classification,
      accuracyTier: evalRes.tier,
      verified: evalRes.verified,
      isEstimated: !evalRes.verified,
      source: 'browser_geolocation',
      gpsTimestamp: gpsTs,
      capturedAtMs: position.timestamp || Date.now(),
      errorCode: evalRes.verified ? null : (errorCode || 'POOR_ACCURACY'),
      errorMessage: evalRes.verified
        ? null
        : (errorMessage || `Reported accuracy ±${Math.round(accuracy)}m exceeds verified threshold (≤${policy.acceptableMaxMeters}m).`)
    };
  }

  // Fallback for desktops/devices without GPS hardware (or when browser GPS is blocked)
  // when Admin Exception Policy is enabled: queries /api/geolocation (Windows Location Services -> IP)
  if (policy.allowUnverifiedGps && opts.allowNetworkFallback !== false) {
    const netEst = await getNetworkDiagnosticEstimate().catch(() => null);
    if (netEst && isValidCoordinates(netEst.lat, netEst.lng)) {
      return {
        ...netEst,
        errorMessage: netEst.source === 'windows_location_service'
          ? 'Acquired automatically from Windows Location Services.'
          : (errorMessage
              ? `${errorMessage} (Using system network location fallback)`
              : 'GPS unavailable — using system network location fallback.')
      };
    }
  }

  return {
    lat: null,
    lng: null,
    accuracy: null,
    address: 'Location unavailable',
    classification: LOCATION_CLASSIFICATIONS.LOCATION_UNAVAILABLE,
    accuracyTier: 'UNAVAILABLE',
    verified: false,
    isEstimated: true,
    source: 'none',
    gpsTimestamp: null,
    capturedAtMs: null,
    errorCode: errorCode || 'LOCATION_UNAVAILABLE',
    errorMessage: errorMessage || 'Unable to acquire verified GPS coordinates.'
  };
}

/**
 * Format coordinates concisely for UI display.
 */
function formatLocation(lat, lng) {
  if (!isValidCoordinates(lat, lng)) return 'Location Unavailable';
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
    reverseGeocodeAddress,
    getNetworkDiagnosticEstimate,
    createManualSelectedLocation,
    evaluateLocationPolicy,
    getCurrentLocation,
    formatLocation,
    getLocationLink
  };
}
