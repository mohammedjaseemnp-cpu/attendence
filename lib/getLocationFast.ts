import {
  logGeolocationDiagnostic,
  WarmedLocationFix,
} from '@/hooks/useLocationWarmup';

/**
 * ============================================================
 * Phase 3: Fast Capture on Click (lib/getLocationFast.ts)
 * ============================================================
 * Captures the best possible desktop/laptop location within 2000 ms
 * of clicking Check In / Check Out, and NEVER blocks attendance marking
 * if location fails.
 *
 * Rules:
 * 1. If a cached/warmed fix is under 60 seconds old, return it immediately
 *    with source: "cached" (0 ms wait).
 * 2. Otherwise race navigator.geolocation.getCurrentPosition (timeout: 2000 ms)
 *    against /api/location/ip-estimate (timeout: 1500 ms).
 * 3. Hard stop at 2000 ms.
 * 4. Return { latitude, longitude, accuracy, source, timestamp, error }
 *    where source is "gps_wifi" | "cached" | "ip_estimate" | "none".
 */

export type FastLocationSource = 'gps_wifi' | 'cached' | 'ip_estimate' | 'none';

export interface FastLocationResult {
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  source: FastLocationSource;
  timestamp: string;
  address?: string;
  publicIp?: string;
  officeMatch?: boolean;
  branchName?: string | null;
  ipLatitude?: number | null;
  ipLongitude?: number | null;
  error: string | null;
}

const CACHED_FIX_MAX_AGE_MS = 60_000; // 60 seconds
const HARD_STOP_TIMEOUT_MS = 2_000;   // 2 seconds maximum wait

function isValidLatLng(lat: unknown, lng: unknown): boolean {
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return false;
  if (nLat < -90 || nLat > 90 || nLng < -180 || nLng > 180) return false;
  if (Math.abs(nLat) < 1e-6 && Math.abs(nLng) < 1e-6) return false;
  return true;
}

/**
 * Fetches server-side IP location estimate + Office IP allowlist check
 * from /api/location/ip-estimate with a 1500 ms abort timeout.
 */
async function fetchIpLocationEstimate(timeoutMs = 1500): Promise<{
  ok: boolean;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  address: string;
  publicIp: string;
  officeMatch: boolean;
  branchName: string | null;
  error: string | null;
}> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch('/api/location/ip-estimate', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: ctrl.signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        latitude: null,
        longitude: null,
        accuracy: null,
        address: '',
        publicIp: '',
        officeMatch: false,
        branchName: null,
        error: `IP estimate HTTP ${res.status}`,
      };
    }
    const data = await res.json();
    const hasCoords = isValidLatLng(data.latitude, data.longitude);
    return {
      ok: Boolean(data.success && (hasCoords || data.officeMatch)),
      latitude: hasCoords ? Number(data.latitude) : null,
      longitude: hasCoords ? Number(data.longitude) : null,
      accuracy: Number.isFinite(Number(data.accuracy)) ? Number(data.accuracy) : 5000,
      address: data.address || [data.city, data.region, data.country].filter(Boolean).join(', '),
      publicIp: data.publicIp || '',
      officeMatch: Boolean(data.officeMatch),
      branchName: data.branchName || null,
      error: data.error || null,
    };
  } catch (err: any) {
    return {
      ok: false,
      latitude: null,
      longitude: null,
      accuracy: null,
      address: '',
      publicIp: '',
      officeMatch: false,
      branchName: null,
      error: err?.name === 'AbortError' ? 'IP estimate timed out (1500ms)' : err?.message || 'IP estimate failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Promises a browser getCurrentPosition fix within 2000 ms.
 */
function requestBrowserPosition(timeoutMs = 2000): Promise<{
  ok: boolean;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  timestamp: string;
  error: string | null;
  errorCode: number | null;
}> {
  return new Promise((resolve) => {
    if (
      typeof window === 'undefined' ||
      typeof navigator === 'undefined' ||
      !('geolocation' in navigator)
    ) {
      resolve({
        ok: false,
        latitude: null,
        longitude: null,
        accuracy: null,
        timestamp: new Date().toISOString(),
        error: 'Browser geolocation API unavailable',
        errorCode: 2,
      });
      return;
    }

    if (!window.isSecureContext) {
      resolve({
        ok: false,
        latitude: null,
        longitude: null,
        accuracy: null,
        timestamp: new Date().toISOString(),
        error: 'Non-HTTPS context blocked browser geolocation',
        errorCode: 1,
      });
      return;
    }

    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      logGeolocationDiagnostic({
        stage: 'FastCaptureBrowserTimeout',
        code: 3,
        message: `Browser getCurrentPosition exceeded ${timeoutMs}ms`,
      });
      resolve({
        ok: false,
        latitude: null,
        longitude: null,
        accuracy: null,
        timestamp: new Date().toISOString(),
        error: `Browser geolocation timed out after ${timeoutMs}ms`,
        errorCode: 3,
      });
    }, timeoutMs);

    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);

          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const acc = Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : 500;

          if (!isValidLatLng(lat, lng)) {
            resolve({
              ok: false,
              latitude: null,
              longitude: null,
              accuracy: null,
              timestamp: new Date().toISOString(),
              error: 'Browser returned invalid (0,0) coordinates',
              errorCode: 2,
            });
            return;
          }

          const isoTs = new Date(pos.timestamp || Date.now()).toISOString();

          // Cache onto window for subsequent clicks within 60s
          (window as any).__WARMED_LOCATION_FIX__ = {
            latitude: lat,
            longitude: lng,
            accuracy: acc,
            timestamp: Date.now(),
            isoTimestamp: isoTs,
            source: 'gps_wifi',
          } satisfies WarmedLocationFix;

          logGeolocationDiagnostic({
            stage: 'FastCaptureBrowserSuccess',
            code: null,
            message: 'Acquired fast browser Wi-Fi/GPS fix',
            accuracy: acc,
            latitude: lat,
            longitude: lng,
            source: 'gps_wifi',
          });

          resolve({
            ok: true,
            latitude: lat,
            longitude: lng,
            accuracy: acc,
            timestamp: isoTs,
            error: null,
            errorCode: null,
          });
        },
        (geoErr) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);

          const code = geoErr?.code || 2;
          const msg =
            code === 1
              ? 'Location permission denied (code 1)'
              : code === 2
              ? 'Position unavailable on desktop Wi-Fi/OS (code 2)'
              : code === 3
              ? 'Location request timed out (code 3)'
              : geoErr?.message || 'Geolocation error';

          logGeolocationDiagnostic({
            stage: 'FastCaptureBrowserError',
            code,
            message: msg,
          });

          resolve({
            ok: false,
            latitude: null,
            longitude: null,
            accuracy: null,
            timestamp: new Date().toISOString(),
            error: msg,
            errorCode: code,
          });
        },
        {
          enableHighAccuracy: false,
          timeout: timeoutMs,
          maximumAge: 60000,
        }
      );
    } catch (err: any) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        ok: false,
        latitude: null,
        longitude: null,
        accuracy: null,
        timestamp: new Date().toISOString(),
        error: err?.message || 'Exception calling getCurrentPosition',
        errorCode: 2,
      });
    }
  });
}

/**
 * Phase 3 Entry Point: getLocationFast
 * Guarantees completion within <= 2000 ms and never throws.
 */
export async function getLocationFast(
  explicitCachedFix?: WarmedLocationFix | null
): Promise<FastLocationResult> {
  const now = Date.now();
  const globalWarmed: WarmedLocationFix | null =
    explicitCachedFix ||
    (typeof window !== 'undefined' ? (window as any).__WARMED_LOCATION_FIX__ || null : null);

  // Start background IP estimate immediately so we also capture IP metadata / fallback
  const ipPromise = fetchIpLocationEstimate(1500);

  // Phase 3.2: If cached fix is under 60 seconds old, use it immediately (source: "cached")
  if (
    globalWarmed &&
    isValidLatLng(globalWarmed.latitude, globalWarmed.longitude) &&
    now - globalWarmed.timestamp < CACHED_FIX_MAX_AGE_MS
  ) {
    logGeolocationDiagnostic({
      stage: 'FastCaptureCachedHit',
      code: null,
      message: `Using warmed fix (${Math.round((now - globalWarmed.timestamp) / 1000)}s old)`,
      accuracy: globalWarmed.accuracy,
      latitude: globalWarmed.latitude,
      longitude: globalWarmed.longitude,
      source: 'cached',
    });

    return {
      latitude: globalWarmed.latitude,
      longitude: globalWarmed.longitude,
      accuracy: globalWarmed.accuracy,
      source: 'cached',
      timestamp: globalWarmed.isoTimestamp || new Date(globalWarmed.timestamp).toISOString(),
      error: null,
    };
  }

  // Phase 3.3: Race getCurrentPosition (2000ms) against /api/location/ip-estimate (1500ms)
  // with a strict 2000ms hard stop.
  const browserPromise = requestBrowserPosition(HARD_STOP_TIMEOUT_MS);

  const hardStopPromise = new Promise<'HARD_STOP'>((resolve) => {
    setTimeout(() => resolve('HARD_STOP'), HARD_STOP_TIMEOUT_MS);
  });

  // Wait for either browser position to succeed or hard stop at 2000ms
  const firstOutcome = await Promise.race([
    browserPromise.then((b) => ({ type: 'browser' as const, b })),
    ipPromise.then((ip) => ({ type: 'ip' as const, ip })),
    hardStopPromise.then(() => ({ type: 'timeout' as const })),
  ]);

  // If browser responded first and succeeded, return gps_wifi immediately!
  if (firstOutcome.type === 'browser' && firstOutcome.b.ok) {
    return {
      latitude: firstOutcome.b.latitude,
      longitude: firstOutcome.b.longitude,
      accuracy: firstOutcome.b.accuracy,
      source: 'gps_wifi',
      timestamp: firstOutcome.b.timestamp,
      error: null,
    };
  }

  // If IP responded first with valid coordinates while browser is still pending,
  // give browser up to the remaining 2000ms budget (or if browser already failed, use IP immediately)
  const [browserRes, ipRes] = await Promise.race([
    Promise.all([browserPromise, ipPromise]),
    hardStopPromise.then(async () => {
      // At 2000ms hard stop, harvest whichever resolved
      const bFallback = await Promise.race([
        browserPromise,
        Promise.resolve({
          ok: false,
          latitude: null,
          longitude: null,
          accuracy: null,
          timestamp: new Date().toISOString(),
          error: 'Timed out at 2000ms hard stop',
          errorCode: 3,
        }),
      ]);
      const ipFallback = await Promise.race([
        ipPromise,
        Promise.resolve({
          ok: false,
          latitude: null,
          longitude: null,
          accuracy: null,
          address: '',
          publicIp: '',
          officeMatch: false,
          branchName: null,
          error: 'IP lookup timed out',
        }),
      ]);
      return [bFallback, ipFallback] as const;
    }),
  ]);

  if (browserRes.ok && isValidLatLng(browserRes.latitude, browserRes.longitude)) {
    return {
      latitude: browserRes.latitude,
      longitude: browserRes.longitude,
      accuracy: browserRes.accuracy,
      source: 'gps_wifi',
      timestamp: browserRes.timestamp,
      publicIp: ipRes.publicIp || undefined,
      officeMatch: ipRes.officeMatch,
      branchName: ipRes.branchName,
      ipLatitude: ipRes.latitude,
      ipLongitude: ipRes.longitude,
      error: null,
    };
  }

  if (ipRes.ok && (isValidLatLng(ipRes.latitude, ipRes.longitude) || ipRes.officeMatch)) {
    logGeolocationDiagnostic({
      stage: 'FastCaptureIpFallback',
      code: browserRes.errorCode,
      message: `Using IP estimate fallback (${ipRes.address || ipRes.publicIp || 'Office IP'})`,
      accuracy: ipRes.accuracy,
      latitude: ipRes.latitude,
      longitude: ipRes.longitude,
      source: 'ip_estimate',
    });

    return {
      latitude: ipRes.latitude,
      longitude: ipRes.longitude,
      accuracy: ipRes.accuracy ?? 5000,
      source: 'ip_estimate',
      timestamp: new Date().toISOString(),
      address: ipRes.address || undefined,
      publicIp: ipRes.publicIp || undefined,
      officeMatch: ipRes.officeMatch,
      branchName: ipRes.branchName,
      ipLatitude: ipRes.latitude,
      ipLongitude: ipRes.longitude,
      error: browserRes.error,
    };
  }

  // Phase 3.4: Neither browser nor IP returned coordinates within 2000ms — return source: "none"
  // Never block check-in!
  const reason =
    browserRes.error || ipRes.error || 'No desktop Wi-Fi or IP location response within 2000ms';

  logGeolocationDiagnostic({
    stage: 'FastCaptureNone',
    code: browserRes.errorCode || 2,
    message: reason,
    source: 'none',
  });

  return {
    latitude: null,
    longitude: null,
    accuracy: null,
    source: 'none',
    timestamp: new Date().toISOString(),
    publicIp: ipRes.publicIp || undefined,
    officeMatch: ipRes.officeMatch,
    branchName: ipRes.branchName,
    error: reason,
  };
}
