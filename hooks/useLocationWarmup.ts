'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * ============================================================
 * Phase 1 & Phase 2: Location Diagnostics & Background Warm-up Hook
 * ============================================================
 * - Guards all browser APIs (no window/navigator access during SSR).
 * - Prints diagnostic logs with geolocation error code (1, 2, 3),
 *   message, accuracy (meters), and window.isSecureContext.
 * - Tracks navigator.permissions.query({ name: 'geolocation' }) for
 *   granted / prompt / denied states with on-screen fix steps.
 * - Runs watchPosition (enableHighAccuracy: false, maximumAge: 30000)
 *   on mount to keep a fresh location fix ready in a ref before the
 *   employee clicks Check In or Check Out.
 */

export type GeoPermissionState = 'granted' | 'prompt' | 'denied' | 'checking' | 'unsupported';

export interface WarmedLocationFix {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
  isoTimestamp: string;
  source: 'gps_wifi' | 'cached';
}

export interface GeoDiagnosticError {
  code: number; // 1 = PERMISSION_DENIED, 2 = POSITION_UNAVAILABLE, 3 = TIMEOUT, 0 = OTHER
  codeName: 'PERMISSION_DENIED' | 'POSITION_UNAVAILABLE' | 'TIMEOUT' | 'INSECURE_CONTEXT' | 'UNSUPPORTED';
  message: string;
  isSecureContext: boolean;
  timestamp: number;
}

export interface UseLocationWarmupReturn {
  latestFix: WarmedLocationFix | null;
  latestFixRef: React.MutableRefObject<WarmedLocationFix | null>;
  permissionState: GeoPermissionState;
  isSecureContext: boolean;
  error: GeoDiagnosticError | null;
  troubleshootingSteps: string[];
  refreshWarmup: () => void;
}

const ERROR_CODE_NAMES: Record<number, GeoDiagnosticError['codeName']> = {
  1: 'PERMISSION_DENIED',
  2: 'POSITION_UNAVAILABLE',
  3: 'TIMEOUT',
};

/**
 * Phase 1.1: Structured debug logger for browser geolocation outcomes.
 */
export function logGeolocationDiagnostic(params: {
  stage: string;
  code?: number | null;
  message?: string;
  accuracy?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  source?: string;
}): void {
  if (typeof window === 'undefined') return;
  const secure = Boolean(window.isSecureContext);
  const codeLabel =
    params.code === 1
      ? '1 (PERMISSION_DENIED)'
      : params.code === 2
      ? '2 (POSITION_UNAVAILABLE)'
      : params.code === 3
      ? '3 (TIMEOUT)'
      : params.code !== undefined && params.code !== null
      ? String(params.code)
      : 'NONE (OK)';

  console.info(
    `[LocationDiag][${params.stage}] code=${codeLabel} | message="${
      params.message || 'OK'
    }" | accuracy=${
      params.accuracy !== undefined && params.accuracy !== null ? `${Math.round(params.accuracy)}m` : 'N/A'
    } | isSecureContext=${secure} | source=${params.source || 'browser'}`
  );
}

/**
 * Phase 1.3: Returns actionable on-screen troubleshooting steps for desktop/laptop users.
 */
export function getDesktopLocationFixSteps(
  permissionState: GeoPermissionState,
  error: GeoDiagnosticError | null,
  isSecureContext: boolean
): string[] {
  const steps: string[] = [];

  if (!isSecureContext) {
    steps.push(
      'HTTPS Required: Browser geolocation is blocked on insecure HTTP URLs (except localhost). Access the portal via HTTPS.'
    );
  }

  if (permissionState === 'denied' || error?.code === 1) {
    steps.push(
      'Browser Site Permission: Click the lock/tune icon next to the URL bar → Site settings → Location → set to "Allow", then reload.'
    );
    steps.push(
      'Windows OS Location: Open Windows Settings → Privacy & security → Location → turn "Location services" and "Let desktop apps access your location" ON.'
    );
    steps.push(
      'macOS Location: Open System Settings → Privacy & Security → Location Services → enable Location Services for your browser.'
    );
  } else if (error?.code === 2 || error?.code === 3) {
    steps.push(
      'Connect Laptop to Wi-Fi: Desktops/laptops without GPS chips estimate location by scanning nearby Wi-Fi access points. Enable Wi-Fi even if using Ethernet.'
    );
    steps.push(
      'Windows Location Services: Ensure Windows Settings → Privacy & security → Location is turned ON.'
    );
    steps.push(
      'Disable VPN / Proxy: Turn off any active VPN so your office public IP and regional Wi-Fi positioning work accurately.'
    );
  } else if (permissionState === 'prompt') {
    steps.push(
      'Click "Allow" when your browser prompts for location access. Note: Desktop location is approximate (Wi-Fi/IP based); your Office Public IP is verified automatically on the server.'
    );
  }

  return steps;
}

export function useLocationWarmup(enabled = true): UseLocationWarmupReturn {
  const latestFixRef = useRef<WarmedLocationFix | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const [latestFix, setLatestFix] = useState<WarmedLocationFix | null>(null);
  const [permissionState, setPermissionState] = useState<GeoPermissionState>('checking');
  const [isSecureContext, setIsSecureContext] = useState<boolean>(true);
  const [error, setError] = useState<GeoDiagnosticError | null>(null);

  const startWatch = useCallback(() => {
    // Phase 1.4: Strictly guard browser APIs against SSR execution
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;

    const secure = Boolean(window.isSecureContext);
    setIsSecureContext(secure);

    if (!secure) {
      const diagErr: GeoDiagnosticError = {
        code: 1,
        codeName: 'INSECURE_CONTEXT',
        message: 'Geolocation requires an HTTPS secure context (or localhost).',
        isSecureContext: false,
        timestamp: Date.now(),
      };
      setError(diagErr);
      logGeolocationDiagnostic({
        stage: 'WarmupBlockedInsecureContext',
        code: 1,
        message: diagErr.message,
        accuracy: null,
      });
      return;
    }

    if (!('geolocation' in navigator)) {
      setPermissionState('unsupported');
      const diagErr: GeoDiagnosticError = {
        code: 2,
        codeName: 'UNSUPPORTED',
        message: 'navigator.geolocation is not supported in this browser.',
        isSecureContext: secure,
        timestamp: Date.now(),
      };
      setError(diagErr);
      logGeolocationDiagnostic({
        stage: 'WarmupUnsupported',
        code: 2,
        message: diagErr.message,
      });
      return;
    }

    // Clear existing watch before starting a fresh one
    if (watchIdRef.current !== null) {
      try {
        navigator.geolocation.clearWatch(watchIdRef.current);
      } catch (_) {}
      watchIdRef.current = null;
    }

    try {
      // Phase 2.2: Start watchPosition with enableHighAccuracy: false & maximumAge: 30000
      // (On desktop/laptops without GPS hardware, enableHighAccuracy: false resolves
      // much faster via Wi-Fi / network triangulation without timing out waiting for satellites).
      const id = navigator.geolocation.watchPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const acc = Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : 500;

          if (
            Number.isFinite(lat) &&
            Number.isFinite(lng) &&
            !(Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6)
          ) {
            const nowMs = Date.now();
            const fix: WarmedLocationFix = {
              latitude: lat,
              longitude: lng,
              accuracy: acc,
              timestamp: nowMs,
              isoTimestamp: new Date(pos.timestamp || nowMs).toISOString(),
              source: 'gps_wifi',
            };
            latestFixRef.current = fix;
            setLatestFix(fix);
            setError(null);
            setPermissionState('granted');

            // Bridge warmed fix to window so legacy scripts & getLocationFast share it
            (window as any).__WARMED_LOCATION_FIX__ = fix;

            logGeolocationDiagnostic({
              stage: 'WarmupWatchSuccess',
              code: null,
              message: 'Warmed position fix acquired',
              accuracy: acc,
              latitude: lat,
              longitude: lng,
              source: 'gps_wifi',
            });
          }
        },
        (geoErr) => {
          const code = geoErr?.code || 2;
          const diagErr: GeoDiagnosticError = {
            code,
            codeName: ERROR_CODE_NAMES[code] || 'POSITION_UNAVAILABLE',
            message: geoErr?.message || 'Unable to acquire desktop browser location.',
            isSecureContext: Boolean(window.isSecureContext),
            timestamp: Date.now(),
          };
          setError(diagErr);
          if (code === 1) {
            setPermissionState('denied');
          }
          logGeolocationDiagnostic({
            stage: 'WarmupWatchError',
            code,
            message: diagErr.message,
            accuracy: null,
          });
        },
        {
          enableHighAccuracy: false,
          maximumAge: 30000,
          timeout: 10000,
        }
      );

      watchIdRef.current = id;
    } catch (err: any) {
      logGeolocationDiagnostic({
        stage: 'WarmupWatchException',
        code: 2,
        message: err?.message || 'Exception starting watchPosition',
      });
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;

    setIsSecureContext(Boolean(window.isSecureContext));

    let permStatus: PermissionStatus | null = null;
    const handlePermChange = () => {
      if (!permStatus) return;
      const state = permStatus.state as GeoPermissionState;
      setPermissionState(state);
      logGeolocationDiagnostic({
        stage: 'PermissionStateChanged',
        code: state === 'denied' ? 1 : null,
        message: `Geolocation permission is now "${state}"`,
      });
      if (state === 'granted') {
        startWatch();
      }
    };

    // Phase 1.3: Query navigator.permissions.query({ name: 'geolocation' })
    if (navigator.permissions && typeof navigator.permissions.query === 'function') {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((status) => {
          permStatus = status;
          setPermissionState(status.state as GeoPermissionState);
          logGeolocationDiagnostic({
            stage: 'PermissionQueryInit',
            code: status.state === 'denied' ? 1 : null,
            message: `Initial geolocation permission state: "${status.state}"`,
          });
          status.addEventListener?.('change', handlePermChange);
        })
        .catch(() => {
          setPermissionState('prompt');
        });
    } else {
      setPermissionState('prompt');
    }

    startWatch();

    // Phase 2.3: Clear watchPosition on unmount
    return () => {
      if (permStatus) {
        permStatus.removeEventListener?.('change', handlePermChange);
      }
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        try {
          navigator.geolocation.clearWatch(watchIdRef.current);
        } catch (_) {}
        watchIdRef.current = null;
      }
    };
  }, [enabled, startWatch]);

  const troubleshootingSteps = getDesktopLocationFixSteps(
    permissionState,
    error,
    isSecureContext
  );

  return {
    latestFix,
    latestFixRef,
    permissionState,
    isSecureContext,
    error,
    troubleshootingSteps,
    refreshWarmup: startWatch,
  };
}
