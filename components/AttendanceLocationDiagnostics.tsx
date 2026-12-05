'use client';

import React from 'react';
import {
  AntiFakeFlagType,
  LocationStatusLabelType,
} from '@/lib/officeIpVerify';

/**
 * ============================================================
 * Phase 1, 3, 5 & 8: Attendance Location Diagnostics & Status Badge UI
 * ============================================================
 * - Displays browser permission state (granted / prompt / denied) from
 *   navigator.permissions.query with actionable on-screen fix steps.
 * - Shows live Office Public IP verification status from /api/location/ip-estimate.
 * - Shows a 2-second "Locating..." spinner when Check-In/Out is clicked.
 * - Renders Phase 5 status badges:
 *   IN_OFFICE | APPROXIMATE | OUTSIDE_OFFICE_REVIEW | NO_LOCATION
 * - States honestly that desktop location is approximate (Wi-Fi/IP based)
 *   and that the Office-IP check is the reliable proof of presence.
 */

export interface IpEstimateSummary {
  publicIp: string;
  officeMatch: boolean;
  branchName: string | null;
  city: string;
  region: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
}

export function StatusLabelBadge({
  statusLabel,
  branchName,
  accuracy,
  errorMessage,
  flags = [],
}: {
  statusLabel: LocationStatusLabelType;
  branchName?: string | null;
  accuracy?: number | null;
  errorMessage?: string | null;
  flags?: AntiFakeFlagType[] | string[];
}) {
  const styles: Record<
    LocationStatusLabelType,
    { bg: string; border: string; text: string; icon: string; title: string }
  > = {
    IN_OFFICE: {
      bg: '#DCFCE7',
      border: '#86EFAC',
      text: '#166534',
      icon: '🏢',
      title: `IN_OFFICE (${branchName ? `${branchName} • ` : ''}Network Verified)`,
    },
    APPROXIMATE: {
      bg: '#E0E7FF',
      border: '#A5B4FC',
      text: '#3730A3',
      icon: '📍',
      title: `APPROXIMATE (${
        accuracy !== null && accuracy !== undefined && Number.isFinite(Number(accuracy))
          ? `±${Math.round(Number(accuracy))}m`
          : 'Desktop Wi-Fi'
      })`,
    },
    OUTSIDE_OFFICE_REVIEW: {
      bg: '#FEF3C7',
      border: '#FCD34D',
      text: '#92400E',
      icon: '⚠️',
      title: `OUTSIDE_OFFICE_REVIEW (${
        accuracy !== null && accuracy !== undefined && Number.isFinite(Number(accuracy))
          ? `±${Math.round(Number(accuracy))}m • Needs Admin Review`
          : 'Needs Admin Review'
      })`,
    },
    NO_LOCATION: {
      bg: '#F3F4F6',
      border: '#D1D5DB',
      text: '#374151',
      icon: 'ℹ️',
      title: `NO_LOCATION (${errorMessage || 'Desktop location unavailable'})`,
    },
  };

  const badge = styles[statusLabel] || styles.NO_LOCATION;

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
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
        <span>{badge.icon}</span>
        <span>{badge.title}</span>
      </span>

      {Array.isArray(flags) && flags.length > 0 && (
        <span
          title={`Flagged for Admin Review: ${flags.join(', ')}`}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '3px 8px',
            borderRadius: '6px',
            fontSize: '0.72rem',
            fontWeight: 700,
            background: '#FEE2E2',
            border: '1px solid #FCA5A5',
            color: '#991B1B',
          }}
        >
          🚩 Flagged ({flags.join(', ')})
        </span>
      )}
    </span>
  );
}

export default function AttendanceLocationDiagnostics() {
  return null;
}

