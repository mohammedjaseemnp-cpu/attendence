'use client';

import React from 'react';
import { AlertTriangle, MapPin } from 'lucide-react';
import { BrowserLocationClassification } from '@/lib/officeIpVerify';

/**
 * Browser Geolocation Status Badge Component
 * Renders accuracy-aware badges based strictly on coordinates returned by the
 * browser's native Geolocation API. Never claims GPS accuracy when accuracy is coarse.
 */
export function StatusLabelBadge({
  classification,
  accuracy,
  errorMessage,
}: {
  classification: BrowserLocationClassification;
  accuracy?: number | null;
  errorMessage?: string | null;
}) {
  const accNum =
    accuracy !== null && accuracy !== undefined && Number.isFinite(Number(accuracy))
      ? Math.round(Number(accuracy))
      : null;

  const styles: Record<
    BrowserLocationClassification,
    { bg: string; border: string; text: string; icon: React.ReactNode; title: string }
  > = {
    GPS_VERIFIED: {
      bg: '#DCFCE7',
      border: '#86EFAC',
      text: '#166534',
      icon: <MapPin size={13} strokeWidth={2.2} aria-hidden="true" />,
      title: `Browser Location${accNum !== null ? ` (±${accNum}m)` : ''}`,
    },
    BROWSER_LOCATION: {
      bg: '#E0E7FF',
      border: '#A5B4FC',
      text: '#3730A3',
      icon: <MapPin size={13} strokeWidth={2.2} aria-hidden="true" />,
      title: `Browser Location${accNum !== null ? ` (±${accNum}m • Approximate)` : ' (Approximate)'}`,
    },
    LOCATION_UNAVAILABLE: {
      bg: '#FEE2E2',
      border: '#FCA5A5',
      text: '#991B1B',
      icon: <AlertTriangle size={13} strokeWidth={2.2} aria-hidden="true" />,
      title: errorMessage || 'Location unavailable',
    },
  };

  const badge = styles[classification] || styles.LOCATION_UNAVAILABLE;

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        padding: '3px 9px',
        borderRadius: '6px',
        fontSize: '0.73rem',
        fontWeight: 700,
        background: badge.bg,
        border: `1px solid ${badge.border}`,
        color: badge.text,
        letterSpacing: '0.01em',
      }}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center' }}>{badge.icon}</span>
      <span>{badge.title}</span>
    </span>
  );
}

export default function AttendanceLocationDiagnostics() {
  return null;
}
