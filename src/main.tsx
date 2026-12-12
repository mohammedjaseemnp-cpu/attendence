import React from 'react';
import { createRoot } from 'react-dom/client';
import '../app/globals.css';
import LocationProvider from '@/components/LocationProvider';
import AppRouter from '@/components/AppRouter';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <LocationProvider>
      <AppRouter />
    </LocationProvider>
  );
}
