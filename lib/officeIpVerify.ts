import { z } from 'zod';
import { loadBackendConfig } from '@/lib/backend';

/**
 * ============================================================
 * Phase 4, 5 & 6: Office IP Verification, Status Labels & Anti-Fake Checks
 * ============================================================
 * - Extracts client public IP from x-forwarded-for (first value) or x-real-ip
 *   and strips "::ffff:".
 * - Compares against multi-branch office IP allowlist (env OFFICE_IPS or config).
 * - Uses SERVER time exclusively and never trusts any client-sent "inOffice" flag.
 * - Computes Phase 5 status labels:
 *   IN_OFFICE | APPROXIMATE | OUTSIDE_OFFICE_REVIEW | NO_LOCATION
 * - Runs Phase 6 Anti-Fake Checks (flags records for admin review, never blocks check-in):
 *   STALE_TIMESTAMP | REPEATED_COORDINATES | IP_BROWSER_GAP | CHECKIN_CHECKOUT_JUMP
 */

export type LocationSourceType = 'gps_wifi' | 'cached' | 'ip_estimate' | 'none';

export type LocationStatusLabelType =
  | 'IN_OFFICE'
  | 'APPROXIMATE'
  | 'OUTSIDE_OFFICE_REVIEW'
  | 'NO_LOCATION';

export type AntiFakeFlagType =
  | 'STALE_TIMESTAMP'
  | 'REPEATED_COORDINATES'
  | 'IP_BROWSER_GAP'
  | 'CHECKIN_CHECKOUT_JUMP';

export interface OfficeBranchEntry {
  branchName: string;
  ips: string[];
}

export interface OfficeIpCheckResult {
  publicIp: string;
  officeMatch: boolean;
  branchName: string | null;
  isLocalhost: boolean;
}

/**
 * Phase 4.1: Zod validation schema for Check-In and Check-Out payloads.
 * Note: Any client-sent "inOffice" or "officeMatch" field is intentionally
 * omitted/ignored so the server always computes office_match independently.
 */
export const AttendanceSubmissionSchema = z.object({
  empId: z.string().min(1, 'Employee ID is required'),
  token: z.string().optional().default(''),
  photoBase64: z.string().optional().default(''),
  selfieRef: z.string().optional().default(''),
  latitude: z.number().min(-90).max(90).nullable().optional().default(null),
  longitude: z.number().min(-180).max(180).nullable().optional().default(null),
  accuracy: z.number().nonnegative().nullable().optional().default(null),
  source: z
    .enum(['gps_wifi', 'cached', 'ip_estimate', 'none'])
    .optional()
    .default('none'),
  timestamp: z.union([z.string(), z.number()]).optional().default(''),
  address: z.string().optional().default(''),
  error: z.string().nullable().optional().default(null),
  ipLatitude: z.number().min(-90).max(90).nullable().optional().default(null),
  ipLongitude: z.number().min(-180).max(180).nullable().optional().default(null),
  priorCheckIn: z
    .object({
      latitude: z.number().nullable().optional(),
      longitude: z.number().nullable().optional(),
      serverTime: z.string().optional(),
    })
    .nullable()
    .optional()
    .default(null),
  recentCoordinatesHistory: z
    .array(
      z.object({
        date: z.string(),
        latitude: z.number(),
        longitude: z.number(),
      })
    )
    .optional()
    .default([]),
});

export type AttendanceSubmissionInput = z.infer<typeof AttendanceSubmissionSchema>;

/**
 * Phase 4.1: Read client IP from x-forwarded-for (first value), fallback x-real-ip,
 * and strip "::ffff:".
 */
export function extractClientIp(
  headers: Headers | Record<string, string | null | undefined>
): string {
  const getHeader = (name: string): string => {
    if (typeof (headers as Headers).get === 'function') {
      return ((headers as Headers).get(name) || '').trim();
    }
    const rec = headers as Record<string, string | null | undefined>;
    return String(rec[name] || rec[name.toLowerCase()] || '').trim();
  };

  const xff = getHeader('x-forwarded-for');
  const xRealIp = getHeader('x-real-ip');

  let rawIp = '';
  if (xff) {
    rawIp = xff.split(',')[0].trim();
  } else if (xRealIp) {
    rawIp = xRealIp.trim();
  } else {
    rawIp = '127.0.0.1';
  }

  // Strip IPv4-mapped IPv6 prefix "::ffff:"
  if (rawIp.toLowerCase().startsWith('::ffff:')) {
    rawIp = rawIp.slice(7);
  }

  // Strip port suffix for IPv4 (e.g., "203.0.113.10:54321")
  if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(rawIp)) {
    rawIp = rawIp.split(':')[0];
  }

  return rawIp || '127.0.0.1';
}

/**
 * Parses OFFICE_IPS from environment variable or backend configuration.
 * Supports:
 * 1. JSON array: '[{"branchName":"Kozhikode Main Campus","ips":["203.0.113.10"]}]'
 * 2. Semicolon-separated pairs: 'Kozhikode Main Campus=203.0.113.10,203.0.113.11;Kochi Lab=198.51.100.42'
 */
export function parseOfficeIpAllowlist(rawValue?: string | null): OfficeBranchEntry[] {
  const raw =
    rawValue !== undefined && rawValue !== null
      ? String(rawValue).trim()
      : String(process.env.OFFICE_IPS || '').trim();

  if (!raw) return [];

  if (raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((item) => item && typeof item.branchName === 'string' && Array.isArray(item.ips))
          .map((item) => ({
            branchName: String(item.branchName).trim(),
            ips: item.ips
              .map((ip: unknown) => String(ip || '').trim().replace(/^::ffff:/i, ''))
              .filter(Boolean),
          }));
      }
    } catch (_) {}
  }

  const entries: OfficeBranchEntry[] = [];
  for (const segment of raw.split(';')) {
    const trimmed = segment.trim();
    if (!trimmed) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx !== -1) {
      const branchName = trimmed.slice(0, eqIdx).trim();
      const ips = trimmed
        .slice(eqIdx + 1)
        .split(',')
        .map((ip) => ip.trim().replace(/^::ffff:/i, ''))
        .filter(Boolean);
      if (branchName && ips.length > 0) {
        entries.push({ branchName, ips });
      }
    } else {
      const ips = trimmed
        .split(',')
        .map((ip) => ip.trim().replace(/^::ffff:/i, ''))
        .filter(Boolean);
      if (ips.length > 0) {
        entries.push({ branchName: 'Techythrone Main Office', ips });
      }
    }
  }
  return entries;
}

/**
 * Matches a client IP against a target IP or simple /24 CIDR prefix.
 */
function ipMatchesAllowEntry(clientIp: string, allowedEntry: string): boolean {
  const cleanClient = clientIp.trim().replace(/^::ffff:/i, '');
  const cleanAllowed = allowedEntry.trim().replace(/^::ffff:/i, '');
  if (!cleanClient || !cleanAllowed) return false;
  if (cleanClient === cleanAllowed) return true;

  // Support /24 subnet CIDR notation for office routers (e.g. 203.0.113.0/24)
  if (cleanAllowed.endsWith('/24')) {
    const base = cleanAllowed.slice(0, -3);
    const baseParts = base.split('.');
    const clientParts = cleanClient.split('.');
    if (baseParts.length === 4 && clientParts.length === 4) {
      return (
        baseParts[0] === clientParts[0] &&
        baseParts[1] === clientParts[1] &&
        baseParts[2] === clientParts[2]
      );
    }
  }
  return false;
}

/**
 * Phase 4.1 & Phase 8: Verify whether clientIp belongs to any configured office branch.
 */
export function verifyOfficeIp(
  clientIp: string,
  customAllowlist?: OfficeBranchEntry[],
  forceDevMatch?: boolean
): OfficeIpCheckResult {
  const cleanIp = (clientIp || '127.0.0.1').trim().replace(/^::ffff:/i, '');
  const isLocalhost =
    cleanIp === '127.0.0.1' ||
    cleanIp === '::1' ||
    cleanIp === 'localhost' ||
    cleanIp.startsWith('192.168.') ||
    cleanIp.startsWith('10.');

  const allowlist = customAllowlist ?? parseOfficeIpAllowlist();

  for (const branch of allowlist) {
    for (const ip of branch.ips) {
      if (ipMatchesAllowEntry(cleanIp, ip)) {
        return {
          publicIp: cleanIp,
          officeMatch: true,
          branchName: branch.branchName,
          isLocalhost,
        };
      }
    }
  }

  // Phase 8: Dev-mode override when running on localhost
  const devOverrideEnabled =
    forceDevMatch !== undefined
      ? forceDevMatch
      : String(process.env.DEV_FORCE_OFFICE_IP_MATCH || '').toLowerCase() === 'true';

  if (isLocalhost && devOverrideEnabled) {
    return {
      publicIp: cleanIp,
      officeMatch: true,
      branchName: process.env.DEV_OFFICE_BRANCH_NAME || 'Kozhikode Main Campus (Dev Localhost)',
      isLocalhost: true,
    };
  }

  return {
    publicIp: cleanIp,
    officeMatch: false,
    branchName: null,
    isLocalhost,
  };
}

/**
 * Calculates Haversine distance in meters between two coordinate pairs.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function isValidCoordinatePair(lat: unknown, lng: unknown): boolean {
  if (lat === null || lat === undefined || lng === null || lng === undefined) return false;
  if (lat === '' || lng === '') return false;
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return false;
  if (nLat < -90 || nLat > 90 || nLng < -180 || nLng > 180) return false;
  if (Math.abs(nLat) < 1e-6 && Math.abs(nLng) < 1e-6) return false;
  return true;
}

/**
 * Phase 6: Anti-Fake Checks (Flag only, never block attendance marking).
 * - STALE_TIMESTAMP: position timestamp > 5 minutes old vs server time
 * - REPEATED_COORDINATES: identical 6-decimal coordinates repeated across prior days
 * - IP_BROWSER_GAP: > 80 km gap between server IP location and browser location
 * - CHECKIN_CHECKOUT_JUMP: > 5 km jump between check-in and check-out location
 */
export function runAntiFakeChecks(params: {
  serverTimeMs: number;
  clientTimestamp?: string | number | null;
  clientTimestampMs?: number | null;
  latitude: number | null;
  longitude: number | null;
  source?: LocationSourceType;
  ipLatitude?: number | null;
  ipLongitude?: number | null;
  priorCheckIn?: {
    latitude?: number | null;
    longitude?: number | null;
    serverTime?: string | null;
  } | null;
  recentCoordinatesHistory?: Array<{
    date: string;
    latitude: number;
    longitude: number;
  }>;
}): AntiFakeFlagType[] {
  const flags: AntiFakeFlagType[] = [];

  // 1. Stale position timestamp check (> 5 minutes skew from server time)
  const rawTs = params.clientTimestampMs !== undefined && params.clientTimestampMs !== null
    ? params.clientTimestampMs
    : params.clientTimestamp;
  if (rawTs !== undefined && rawTs !== null && rawTs !== '') {
    const clientMs = typeof rawTs === 'number' ? rawTs : (Number.isFinite(Number(rawTs)) ? Number(rawTs) : Date.parse(String(rawTs)));
    if (Number.isFinite(clientMs)) {
      const skewMs = Math.abs(params.serverTimeMs - clientMs);
      if (skewMs > 5 * 60 * 1000) {
        flags.push('STALE_TIMESTAMP');
      }
    }
  }

  const hasValidCoords = isValidCoordinatePair(params.latitude, params.longitude);
  if (!hasValidCoords) {
    return flags;
  }

  const lat = Number(params.latitude);
  const lng = Number(params.longitude);

  // 2. Identical coordinates repeated across days (exact match to 6 decimal places ~0.11m)
  if (
    params.source !== 'ip_estimate' &&
    Array.isArray(params.recentCoordinatesHistory) &&
    params.recentCoordinatesHistory.length > 0
  ) {
    const todayDate = new Date(params.serverTimeMs).toISOString().split('T')[0];
    const latKey = lat.toFixed(6);
    const lngKey = lng.toFixed(6);
    const repeatedOnOtherDay = params.recentCoordinatesHistory.some(
      (item) =>
        item &&
        item.date &&
        item.date !== todayDate &&
        isValidCoordinatePair(item.latitude, item.longitude) &&
        Number(item.latitude).toFixed(6) === latKey &&
        Number(item.longitude).toFixed(6) === lngKey
    );
    if (repeatedOnOtherDay) {
      flags.push('REPEATED_COORDINATES');
    }
  }

  // 3. Large gap between IP location and browser location (> 80 km)
  if (
    params.source !== 'ip_estimate' &&
    isValidCoordinatePair(params.ipLatitude, params.ipLongitude)
  ) {
    const gapMeters = haversineDistanceMeters(
      lat,
      lng,
      Number(params.ipLatitude),
      Number(params.ipLongitude)
    );
    if (gapMeters > 80_000) {
      flags.push('IP_BROWSER_GAP');
    }
  }

  // 4. Big jump between check-in and check-out location (> 5 km)
  if (
    params.priorCheckIn &&
    isValidCoordinatePair(params.priorCheckIn.latitude, params.priorCheckIn.longitude)
  ) {
    const jumpMeters = haversineDistanceMeters(
      Number(params.priorCheckIn.latitude),
      Number(params.priorCheckIn.longitude),
      lat,
      lng
    );
    if (jumpMeters > 5_000) {
      flags.push('CHECKIN_CHECKOUT_JUMP');
    }
  }

  return flags;
}

/**
 * Phase 5: Compute Status Label
 * Replaces "Location unavailable" with:
 * - IN_OFFICE (network verified via office IP allowlist)
 * - APPROXIMATE (accuracy in meters, within reasonable desktop Wi-Fi range)
 * - OUTSIDE_OFFICE_REVIEW (needs admin review)
 * - NO_LOCATION (reason shown)
 */
export function computeLocationStatusLabel(params: {
  officeMatch: boolean;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  source: LocationSourceType;
  flags?: AntiFakeFlagType[];
}): LocationStatusLabelType {
  // 1. Office Public IP match is the authoritative desktop proof of presence
  if (params.officeMatch) {
    return 'IN_OFFICE';
  }

  const hasCoords = isValidCoordinatePair(params.latitude, params.longitude);
  if (!hasCoords || params.source === 'none') {
    return 'NO_LOCATION';
  }

  const flags = Array.isArray(params.flags) ? params.flags : [];
  const acc = params.accuracy !== null && Number.isFinite(params.accuracy) ? params.accuracy : 5000;
  if (flags.length > 0 || params.source === 'ip_estimate' || acc > 3000) {
    return 'OUTSIDE_OFFICE_REVIEW';
  }

  return 'APPROXIMATE';
}

/**
 * Human-readable display badge helper for Phase 5 UI & Google Sheets storage.
 */
export function formatStatusLabelDescription(params: {
  statusLabel: LocationStatusLabelType;
  branchName?: string | null;
  accuracy?: number | null;
  source?: LocationSourceType;
  errorMessage?: string | null;
}): string {
  switch (params.statusLabel) {
    case 'IN_OFFICE':
      return `IN_OFFICE (${params.branchName ? `${params.branchName} • ` : ''}Network Verified)`;
    case 'APPROXIMATE': {
      const accText =
        params.accuracy !== null && params.accuracy !== undefined && Number.isFinite(Number(params.accuracy))
          ? `±${Math.round(Number(params.accuracy))}m`
          : 'Wi-Fi';
      return `APPROXIMATE (${accText})`;
    }
    case 'OUTSIDE_OFFICE_REVIEW': {
      const accText =
        params.accuracy !== null && params.accuracy !== undefined && Number.isFinite(Number(params.accuracy))
          ? `±${Math.round(Number(params.accuracy))}m`
          : params.source === 'ip_estimate'
          ? 'IP Estimate'
          : 'Needs Admin Review';
      return `OUTSIDE_OFFICE_REVIEW (${accText})`;
    }
    case 'NO_LOCATION':
    default:
      return `NO_LOCATION (${params.errorMessage || 'Desktop location unavailable'})`;
  }
}

/**
 * Helper to load any additional branch office IPs saved in backend-config.json
 * merged with process.env.OFFICE_IPS.
 */
export function getMergedOfficeIpAllowlist(): OfficeBranchEntry[] {
  const envEntries = parseOfficeIpAllowlist(process.env.OFFICE_IPS || '');
  try {
    const cfg = loadBackendConfig() as any;
    if (Array.isArray(cfg.officeIps)) {
      return [...envEntries, ...cfg.officeIps];
    }
  } catch (_) {}
  return envEntries;
}
