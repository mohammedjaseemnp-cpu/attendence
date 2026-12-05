'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * ============================================================
 * Browser Geolocation Diagnostics Helper (hooks/useLocationWarmup.ts)
 * ============================================================
 * Background location tracking (watchPosition) and cached location warm-up
 * have been completely removed. Location is requested strictly on demand
 * via navigator.geolocation.getCurrentPosition({
 *   enableHighAccuracy: true,
 *   timeout: 10000,
 *   maximumAge: 0
 * }) when an employee clicks Check In or Check Out.
 */

export type GeoPermissionState = 'granted' | 'prompt' | 'denied' | 'checking' | 'unsupported';

export interface GeoDiagnosticError {
  code: number; // 1 = PERMISSION_DENIED, 2 = POSITION_UNAVAILABLE, 3 = TIMEOUT
  codeName: 'PERMISSION_DENIED' | 'POSITION_UNAVAILABLE' | 'TIMEOUT' | 'INSECURE_CONTEXT' | 'UNSUPPORTED';
  message: string;
  isSecureContext: boolean;
  timestamp: number;
}

export interface UseLocationWarmupReturn {
  latestFix: null;
  latestFixRef: React.MutableRefObject<null>;
  permissionState: GeoPermissionState;
  isSecureContext: boolean;
  error: GeoDiagnosticError | null;
  troubleshootingSteps: string[];
  refreshWarmup: () => void;
}

export function logGeolocationDiagnostic(params: {
  stage: string;
  code?: number | null;
  message?: string;
  accuracy?: number | null;
  latitude?: number | null;
  longitude?: number | null;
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
    `[Geolocation][${params.stage}] code=${codeLabel} | message="${
      params.message || 'OK'
    }" | accuracy=${
      params.accuracy !== undefined && params.accuracy !== null ? `${Math.round(params.accuracy)}m` : 'N/A'
    } | isSecureContext=${secure}`
  );
}

export function useLocationWarmup(_enabled = false): UseLocationWarmupReturn {
  const latestFixRef = useRef<null>(null);
  const [permissionState, setPermissionState] = useState<GeoPermissionState>('prompt');
  const [isSecureContext, setIsSecureContext] = useState<boolean>(true);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsSecureContext(Boolean(window.isSecureContext));
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setPermissionState('unsupported');
    }
  }, []);

  return {
    latestFix: null,
    latestFixRef,
    permissionState,
    isSecureContext,
    error: null,
    troubleshootingSteps: [],
    refreshWarmup: () => {},
  };
}
