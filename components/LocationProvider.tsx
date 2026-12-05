'use client';

import React, { createContext, useContext, useEffect } from 'react';
import {
  useLocationWarmup,
  UseLocationWarmupReturn,
} from '@/hooks/useLocationWarmup';
import { getLocationFast } from '@/lib/getLocationFast';

/**
 * ============================================================
 * Phase 1 & Phase 2: LocationProvider Context & Non-HTTPS Banner
 * ============================================================
 * Wraps the dashboard / application in a client-only provider that:
 * 1. Warms up desktop location via watchPosition (enableHighAccuracy: false).
 * 2. Exposes latestFix, permissionState, isSecureContext, error, and fix steps.
 * 3. Displays a high-visibility warning banner if accessed over non-HTTPS.
 * 4. Registers window.getLocationFast for seamless interop with existing scripts.
 */

const LocationContext = createContext<UseLocationWarmupReturn | null>(null);

export function useLocationContext(): UseLocationWarmupReturn {
  const ctx = useContext(LocationContext);
  if (!ctx) {
    throw new Error('useLocationContext must be used inside <LocationProvider>');
  }
  return ctx;
}

interface LocationProviderProps {
  children: React.ReactNode;
  showDiagnosticsBanner?: boolean;
}

export function LocationProvider({
  children,
  showDiagnosticsBanner = true,
}: LocationProviderProps) {
  const warmup = useLocationWarmup(true);

  // Register getLocationFast globally so both React components & legacy JS modules can invoke it
  useEffect(() => {
    if (typeof window !== 'undefined') {
      (window as any).getLocationFast = () => getLocationFast(warmup.latestFixRef.current);
      (window as any).__LOCATION_WARMUP_STATE__ = {
        permissionState: warmup.permissionState,
        isSecureContext: warmup.isSecureContext,
        error: warmup.error,
        latestFix: warmup.latestFix,
      };
    }
  }, [warmup.latestFix, warmup.latestFixRef, warmup.permissionState, warmup.isSecureContext, warmup.error]);

  return (
    <LocationContext.Provider value={warmup}>
      {showDiagnosticsBanner && !warmup.isSecureContext && (
        <div
          role="alert"
          style={{
            background: '#FEF2F2',
            borderBottom: '2px solid #EF4444',
            color: '#991B1B',
            padding: '10px 18px',
            fontSize: '0.85rem',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            zIndex: 9999,
          }}
        >
          <span>
            ⚠️ Non-HTTPS Connection Detected: Browser geolocation is blocked by security policy on
            insecure HTTP origins. Please use HTTPS (or localhost in development) so Wi-Fi/browser
            location can function. Office IP verification will still run on the server.
          </span>
        </div>
      )}
      {children}
    </LocationContext.Provider>
  );
}

export default LocationProvider;
