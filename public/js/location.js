/**
 * Techythrone Academy — Native Browser Geolocation Module (public/js/location.js)
 *
 * Strict Geolocation Requirements:
 * 1. When an employee clicks Check In or Check Out, immediately request their current
 *    location using navigator.geolocation.getCurrentPosition().
 * 2. Exact Geolocation settings:
 *      - enableHighAccuracy: true
 *      - timeout: 10000
 *      - maximumAge: 0
 * 3. Fetch:
 *      - Latitude
 *      - Longitude
 *      - Accuracy in meters
 *      - Location timestamp
 * 4. No IP geolocation fallbacks, no office IP verification, no cached location
 *    fallbacks, no background location tracking (watchPosition), and no hardcoded
 *    or simulated locations.
 * 5. Never claim that a location is GPS-accurate if the device cannot provide
 *    that accuracy.
 */

const LOCATION_CLASSIFICATIONS = Object.freeze({
  GPS_VERIFIED: 'GPS_VERIFIED',
  BROWSER_LOCATION: 'BROWSER_LOCATION',
  LOCATION_UNAVAILABLE: 'LOCATION_UNAVAILABLE'
});

const NATIVE_GEOLOCATION_OPTIONS = Object.freeze({
  enableHighAccuracy: true,
  timeout: 10000,
  maximumAge: 0
});

const LOCATION_POLICY_DEFAULTS = {
  goodMaxMeters: 20,
  acceptableMaxMeters: 50,
  retryMaxMeters: 100,
  maxWaitMs: 10000,
  reverseGeocodeTimeoutMs: 1500,
  allowUnverifiedGps: true,
  allowManualSelection: false,
  officeLat: null,
  officeLng: null,
  officeRadiusMeters: 0,
  geofenceMode: 'flag',
  maxJumpSpeedKmh: 150
};

let _locationPolicy = { ...LOCATION_POLICY_DEFAULTS };
let _activeRequestSeq = 0;

function configureLocationPolicy(settings) {
  if (!settings || typeof settings !== 'object') return { ..._locationPolicy };

  const num = (val, fallback, minVal) => {
    const n = Number(val);
    return Number.isFinite(n) && n >= minVal ? n : fallback;
  };

  _locationPolicy = {
    ...LOCATION_POLICY_DEFAULTS,
    goodMaxMeters: num(settings.gpsGoodMeters, LOCATION_POLICY_DEFAULTS.goodMaxMeters, 5),
    acceptableMaxMeters: num(settings.gpsAcceptableMeters, LOCATION_POLICY_DEFAULTS.acceptableMaxMeters, 10),
    retryMaxMeters: num(settings.gpsRetryMeters, LOCATION_POLICY_DEFAULTS.retryMaxMeters, 20),
    maxWaitMs: 10000,
    allowUnverifiedGps: true,
    allowManualSelection: false
  };

  return { ..._locationPolicy };
}

function getLocationPolicy() {
  return { ..._locationPolicy };
}

function getNativeGeolocationOptions() {
  return {
    enableHighAccuracy: true,
    timeout: 10000,
    maximumAge: 0
  };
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
 * Classify browser geolocation accuracy honestly.
 * Never claims GPS accuracy if the device cannot provide that accuracy.
 */
function classifyBrowserAccuracy(accuracyMeters, policy = _locationPolicy) {
  const acc = Number(accuracyMeters);
  if (!Number.isFinite(acc) || acc <= 0) {
    return {
      tier: 'APPROXIMATE',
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
  return {
    tier: 'APPROXIMATE',
    classification: LOCATION_CLASSIFICATIONS.BROWSER_LOCATION,
    verified: false
  };
}

function cancelPendingLocationAcquisition() {
  _activeRequestSeq += 1;
}

/**
 * Format human-readable geolocation error message from GeolocationPositionError.
 */
function formatGeolocationError(err) {
  const code = err && typeof err.code === 'number' ? err.code : 2;
  if (code === 1) {
    return {
      errorCode: 'PERMISSION_DENIED',
      errorMessage: 'Location permission was denied. Please allow location access in your browser settings and click Retry.'
    };
  }
  if (code === 2) {
    return {
      errorCode: 'POSITION_UNAVAILABLE',
      errorMessage: 'Your current location is unavailable. Please ensure device location services and Wi-Fi are enabled, then click Retry.'
    };
  }
  if (code === 3) {
    return {
      errorCode: 'TIMEOUT',
      errorMessage: 'Location request timed out after 10 seconds. Please check your location settings and click Retry.'
    };
  }
  return {
    errorCode: 'LOCATION_UNAVAILABLE',
    errorMessage: (err && err.message) || 'Unable to fetch your current location from the browser. Please click Retry.'
  };
}

/**
 * Request current position strictly from navigator.geolocation.getCurrentPosition()
 * using { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }.
 */
function queryFastBrowserPosition() {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
      resolve({
        position: null,
        errorCode: 'GEOLOCATION_UNSUPPORTED',
        errorMessage: 'Browser Geolocation API is not supported by this browser.'
      });
      return;
    }

    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      resolve({
        position: null,
        errorCode: 'INSECURE_CONTEXT',
        errorMessage: 'Browser Geolocation requires a secure HTTPS connection (or localhost).'
      });
      return;
    }

    const mySeq = ++_activeRequestSeq;

    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (mySeq !== _activeRequestSeq) return;
          if (!pos || !pos.coords || !isValidCoordinates(pos.coords.latitude, pos.coords.longitude)) {
            resolve({
              position: null,
              errorCode: 'POSITION_UNAVAILABLE',
              errorMessage: 'Browser returned invalid coordinates. Please click Retry.'
            });
            return;
          }
          resolve({
            position: pos,
            errorCode: null,
            errorMessage: null
          });
        },
        (err) => {
          if (mySeq !== _activeRequestSeq) return;
          const formatted = formatGeolocationError(err);
          resolve({
            position: null,
            errorCode: formatted.errorCode,
            errorMessage: formatted.errorMessage
          });
        },
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 0
        }
      );
    } catch (ex) {
      resolve({
        position: null,
        errorCode: 'POSITION_UNAVAILABLE',
        errorMessage: 'Failed to request browser geolocation: ' + (ex && ex.message ? ex.message : 'Unknown error')
      });
    }
  });
}

async function acquireBestPosition() {
  const res = await queryFastBrowserPosition();
  if (!res || !res.position) {
    const err = new Error((res && res.errorMessage) || 'Location unavailable');
    err.code = (res && res.errorCode) || 'LOCATION_UNAVAILABLE';
    throw err;
  }
  return res.position;
}

async function checkLocationPermission() {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return 'unsupported';
  if (navigator.permissions && navigator.permissions.query) {
    try {
      const status = await navigator.permissions.query({ name: 'geolocation' });
      return status.state;
    } catch (_) {}
  }
  return 'unknown';
}

async function requestLocationPermission() {
  return checkLocationPermission();
}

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
 * Reverse geocode coordinates into a readable address for display.
 * Coordinates remain the authoritative location data.
 */
async function reverseGeocodeAddress(lat, lng) {
  if (!isValidCoordinates(lat, lng)) {
    return 'Coordinates unavailable';
  }
  const latStr = Number(lat).toFixed(6);
  const lngStr = Number(lng).toFixed(6);
  const timeoutMs = _locationPolicy.reverseGeocodeTimeoutMs || 1500;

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

  try {
    if (typeof Promise.any === 'function') {
      return await Promise.any([tryProxy(), tryNominatim()]);
    }
    return await tryProxy();
  } catch (_) {
    return `${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)}`;
  }
}

/**
 * Evaluate whether fetched location has valid browser coordinates.
 * Requires actual coordinates from the browser Geolocation API; does not allow
 * attendance submission if location failed.
 */
function evaluateLocationPolicy(loc) {
  if (!loc || !loc.ok || !isValidCoordinates(loc.lat, loc.lng)) {
    return {
      allowed: false,
      requiresException: false,
      statusLabel: 'LOCATION_ERROR',
      reason: (loc && loc.errorMessage) || 'Browser location is required. Please allow location access and retry.'
    };
  }
  const acc = Number(loc.accuracy);
  const accText = Number.isFinite(acc) && acc > 0 ? `±${Math.round(acc)}m` : '';
  return {
    allowed: true,
    requiresException: false,
    statusLabel: 'BROWSER_LOCATION',
    reason: `Browser Location (${accText})`
  };
}

/**
 * Derive honest location status label without claiming GPS accuracy when accuracy is coarse.
 */
function derivePhase5StatusLabel(meta = {}) {
  const hasCoords = isValidCoordinates(meta.lat, meta.lng);
  if (!hasCoords) {
    return 'NO_LOCATION';
  }
  const acc = Number(meta.accuracy);
  if (Number.isFinite(acc) && acc > 0 && acc <= (_locationPolicy.acceptableMaxMeters || 50)) {
    return 'HIGH_ACCURACY';
  }
  return 'BROWSER_LOCATION';
}

/**
 * Render HTML badge showing actual browser geolocation accuracy in meters.
 * Never claims GPS accuracy if the device provides coarse accuracy.
 */
function formatPhase5StatusBadgeHtml(meta = {}) {
  const esc = (s) => String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const hasCoords = isValidCoordinates(meta.lat, meta.lng);
  const acc = Number(meta.accuracy);
  const hasAcc = Number.isFinite(acc) && acc > 0;

  if (!hasCoords) {
    if (!hasAcc) return '';
  }

  let bg = '#EEF2FF';
  let fg = '#3730A3';
  let border = '#C7D2FE';
  let text = hasAcc
    ? `Browser Location (±${Math.round(acc)}m)`
    : 'Browser Location';

  if (hasAcc && acc <= (_locationPolicy.acceptableMaxMeters || 50)) {
    bg = '#DCFCE7';
    fg = '#166534';
    border = '#86EFAC';
    text = `Browser Location (±${Math.round(acc)}m)`;
  } else if (hasAcc) {
    bg = '#FEF3C7';
    fg = '#92400E';
    border = '#FDE68A';
    text = `Browser Location (±${Math.round(acc)}m • Approximate)`;
  }

  return `<div style="margin-top:3px;display:flex;flex-wrap:wrap;align-items:center;gap:4px;"><span style="display:inline-block;padding:2px 7px;border-radius:4px;font-size:0.71rem;font-weight:700;background:${bg};color:${fg};border:1px solid ${border};">${esc(text)}</span></div>`;
}

function sanitizeLegacyLocationAddress(rawAddr, meta = {}) {
  const s = String(rawAddr || '').trim();
  const isLegacyUnavail = !s || s.toLowerCase() === 'location unavailable' || s === '—';
  if (!isLegacyUnavail) {
    return s;
  }
  if (isValidCoordinates(meta.lat, meta.lng)) {
    return `${Number(meta.lat).toFixed(6)}, ${Number(meta.lng).toFixed(6)}`;
  }
  return 'Location not recorded';
}

/**
 * Primary Attendance Location Acquisition Entry Point.
 * Always requests a fresh reading from navigator.geolocation.getCurrentPosition()
 * with:
 *   - enableHighAccuracy: true
 *   - timeout: 10000
 *   - maximumAge: 0
 * Never uses cached locations, IP fallbacks, or background watchPosition.
 */
async function getCurrentLocation(options = {}) {
  const opts = (typeof options === 'object' && options !== null) ? options : {};

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent('techy:location-fetch-start'));
    } catch (_) {}
  }

  try {
    const { position, errorCode, errorMessage } = await queryFastBrowserPosition();

    if (position && position.coords && isValidCoordinates(position.coords.latitude, position.coords.longitude)) {
      const lat = Number(position.coords.latitude);
      const lng = Number(position.coords.longitude);
      const accuracy = Number.isFinite(Number(position.coords.accuracy)) && Number(position.coords.accuracy) > 0
        ? Number(position.coords.accuracy)
        : null;
      const posTimestampMs = (typeof position.timestamp === 'number' && Number.isFinite(position.timestamp))
        ? position.timestamp
        : Date.now();
      const gpsTimestamp = new Date(posTimestampMs).toISOString();

      const evalRes = classifyBrowserAccuracy(accuracy, _locationPolicy);
      const skipGeocode = Boolean(opts.skipReverseGeocode);
      const address = skipGeocode
        ? formatLocation(lat, lng)
        : await reverseGeocodeAddress(lat, lng).catch(() => formatLocation(lat, lng));

      const accLabel = accuracy !== null ? `±${Math.round(accuracy)}m` : '';
      const statusLabel = evalRes.verified
        ? `Browser Location (${accLabel})`
        : `Browser Location (${accLabel ? accLabel + ' • ' : ''}Approximate)`;

      return {
        ok: true,
        lat,
        lng,
        latitude: lat,
        longitude: lng,
        accuracy,
        timestamp: posTimestampMs,
        gpsTimestamp,
        capturedAtMs: posTimestampMs,
        address: address || formatLocation(lat, lng),
        classification: evalRes.classification,
        accuracyTier: evalRes.tier,
        verified: evalRes.verified,
        isEstimated: !evalRes.verified,
        source: 'browser_geolocation',
        statusLabel,
        errorCode: null,
        errorMessage: null
      };
    }

    const reason = errorMessage || 'Unable to fetch your current location from the browser. Please allow location access and click Retry.';
    return {
      ok: false,
      lat: null,
      lng: null,
      latitude: null,
      longitude: null,
      accuracy: null,
      timestamp: null,
      gpsTimestamp: null,
      capturedAtMs: null,
      address: '',
      classification: LOCATION_CLASSIFICATIONS.LOCATION_UNAVAILABLE,
      accuracyTier: 'UNAVAILABLE',
      verified: false,
      isEstimated: false,
      source: 'none',
      statusLabel: 'LOCATION_ERROR',
      errorCode: errorCode || 'LOCATION_UNAVAILABLE',
      errorMessage: reason
    };
  } finally {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new CustomEvent('techy:location-fetch-end'));
      } catch (_) {}
    }
  }
}

function formatLocation(lat, lng) {
  if (!isValidCoordinates(lat, lng)) return 'Coordinates unavailable';
  return `${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)}`;
}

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
    NATIVE_GEOLOCATION_OPTIONS,
    LOCATION_POLICY_DEFAULTS,
    configureLocationPolicy,
    getLocationPolicy,
    getNativeGeolocationOptions,
    isValidCoordinates,
    calculateDistanceMeters,
    classifyBrowserAccuracy,
    cancelPendingLocationAcquisition,
    formatGeolocationError,
    queryFastBrowserPosition,
    acquireBestPosition,
    checkLocationPermission,
    requestLocationPermission,
    reverseGeocodeAddress,
    evaluateLocationPolicy,
    derivePhase5StatusLabel,
    formatPhase5StatusBadgeHtml,
    sanitizeLegacyLocationAddress,
    getCurrentLocation,
    formatLocation,
    getLocationLink
  };
}
