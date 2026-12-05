import { logGeolocationDiagnostic } from '@/hooks/useLocationWarmup';

/**
 * ============================================================
 * Strict Browser Geolocation Capture (lib/getLocationFast.ts)
 * ============================================================
 * Uses ONLY the browser's native Geolocation API:
 *   navigator.geolocation.getCurrentPosition(success, error, {
 *     enableHighAccuracy: true,
 *     timeout: 10000,
 *     maximumAge: 0,
 *   })
 *
 * - No IP geolocation fallbacks
 * - No office IP verification
 * - No cached location fallbacks
 * - No background location tracking
 * - No hardcoded or simulated coordinates
 */

export interface NativeBrowserLocationResult {
  ok: boolean;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  timestamp: number | null;
  isoTimestamp: string | null;
  source: 'browser_geolocation' | 'none';
  error: string | null;
  errorCode: number | null;
}

export const GEOLOCATION_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 10000,
  maximumAge: 0,
};

export function isValidLatLng(lat: unknown, lng: unknown): boolean {
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return false;
  if (nLat < -90 || nLat > 90 || nLng < -180 || nLng > 180) return false;
  if (Math.abs(nLat) < 1e-6 && Math.abs(nLng) < 1e-6) return false;
  return true;
}

export function formatGeolocationErrorMessage(code: number | null | undefined, rawMessage?: string): string {
  if (code === 1) {
    return 'Location permission was denied. Please allow location access in your browser settings and click Retry.';
  }
  if (code === 2) {
    return 'Your current location is unavailable. Please ensure your device location services and Wi-Fi are turned on, then click Retry.';
  }
  if (code === 3) {
    return 'Location request timed out after 10 seconds. Please check your device location services and click Retry.';
  }
  return rawMessage || 'Unable to fetch your current location from the browser. Please click Retry.';
}

/**
 * Requests a fresh location directly from navigator.geolocation.getCurrentPosition
 * with { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }.
 */
export function getLocationFast(): Promise<NativeBrowserLocationResult> {
  return new Promise((resolve) => {
    if (
      typeof window === 'undefined' ||
      typeof navigator === 'undefined' ||
      !('geolocation' in navigator)
    ) {
      const msg = 'Browser Geolocation API is not supported on this browser.';
      resolve({
        ok: false,
        latitude: null,
        longitude: null,
        accuracy: null,
        timestamp: null,
        isoTimestamp: null,
        source: 'none',
        error: msg,
        errorCode: 2,
      });
      return;
    }

    if (!window.isSecureContext) {
      const msg = 'Browser Geolocation requires an HTTPS connection (or localhost).';
      resolve({
        ok: false,
        latitude: null,
        longitude: null,
        accuracy: null,
        timestamp: null,
        isoTimestamp: null,
        source: 'none',
        error: msg,
        errorCode: 1,
      });
      return;
    }

    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos?.coords?.latitude;
          const lng = pos?.coords?.longitude;
          const acc = pos?.coords?.accuracy;
          const posTimestamp =
            typeof pos?.timestamp === 'number' && Number.isFinite(pos.timestamp)
              ? pos.timestamp
              : Date.now();

          if (!isValidLatLng(lat, lng) || !Number.isFinite(Number(acc)) || Number(acc) <= 0) {
            const msg = 'Browser returned invalid coordinates. Please click Retry.';
            logGeolocationDiagnostic({
              stage: 'GetCurrentPositionInvalidCoords',
              code: 2,
              message: msg,
            });
            resolve({
              ok: false,
              latitude: null,
              longitude: null,
              accuracy: null,
              timestamp: null,
              isoTimestamp: null,
              source: 'none',
              error: msg,
              errorCode: 2,
            });
            return;
          }

          const isoTs = new Date(posTimestamp).toISOString();

          logGeolocationDiagnostic({
            stage: 'GetCurrentPositionSuccess',
            code: null,
            message: 'Fetched fresh browser geolocation coordinates',
            accuracy: Number(acc),
            latitude: Number(lat),
            longitude: Number(lng),
          });

          resolve({
            ok: true,
            latitude: Number(lat),
            longitude: Number(lng),
            accuracy: Number(acc),
            timestamp: posTimestamp,
            isoTimestamp: isoTs,
            source: 'browser_geolocation',
            error: null,
            errorCode: null,
          });
        },
        (geoErr) => {
          const code = geoErr?.code ?? 2;
          const msg = formatGeolocationErrorMessage(code, geoErr?.message);

          logGeolocationDiagnostic({
            stage: 'GetCurrentPositionError',
            code,
            message: msg,
          });

          resolve({
            ok: false,
            latitude: null,
            longitude: null,
            accuracy: null,
            timestamp: null,
            isoTimestamp: null,
            source: 'none',
            error: msg,
            errorCode: code,
          });
        },
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 0,
        }
      );
    } catch (err: any) {
      const msg = formatGeolocationErrorMessage(2, err?.message);
      resolve({
        ok: false,
        latitude: null,
        longitude: null,
        accuracy: null,
        timestamp: null,
        isoTimestamp: null,
        source: 'none',
        error: msg,
        errorCode: 2,
      });
    }
  });
}
