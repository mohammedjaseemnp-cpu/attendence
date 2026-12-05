'use client';

import React, { createContext, useContext, useEffect } from 'react';
import {
  useLocationWarmup,
  UseLocationWarmupReturn,
} from '@/hooks/useLocationWarmup';
import { getLocationFast } from '@/lib/getLocationFast';

/**
 * ============================================================
 * LocationProvider (components/LocationProvider.tsx)
 * ============================================================
 * Background location tracking and cached location warm-up are disabled.
 * Registers window.getLocationFast so Check In and Check Out always
 * invoke navigator.geolocation.getCurrentPosition({
 *   enableHighAccuracy: true,
 *   timeout: 10000,
 *   maximumAge: 0
 * }) freshly on every click.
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
}

export function LocationProvider({ children }: LocationProviderProps) {
  const state = useLocationWarmup(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      (window as any).getLocationFast = () => getLocationFast();
    }
  }, []);

  return (
    <LocationContext.Provider value={state}>
      {children}
    </LocationContext.Provider>
  );
}

export default LocationProvider;
