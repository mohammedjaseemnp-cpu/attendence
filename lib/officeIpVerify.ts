import { z } from 'zod';

/**
 * ============================================================
 * Native Browser Geolocation Attendance Validation Schema
 * (lib/officeIpVerify.ts)
 * ============================================================
 * - Requires real coordinates returned by navigator.geolocation.getCurrentPosition:
 *   - latitude (-90..90, non-zero)
 *   - longitude (-180..180, non-zero)
 *   - accuracy (meters, > 0)
 *   - timestamp (location timestamp from Geolocation API)
 * - No IP geolocation fallbacks or office IP verification.
 * - Never claims GPS accuracy when the device accuracy is coarse.
 */

export type BrowserLocationClassification =
  | 'GPS_VERIFIED'
  | 'BROWSER_LOCATION'
  | 'LOCATION_UNAVAILABLE';

import { validateImageBase64 } from './inputValidation.ts';

export const AttendanceSubmissionSchema = z
  .object({
    empId: z.string().trim().min(1, 'Employee ID is required').max(64, 'Employee ID is too long'),
    token: z.string().max(4096).optional().default(''),
    photoBase64: z
      .string()
      .max(7_200_000, 'Photo exceeds maximum allowed size (5MB)')
      .optional()
      .default('')
      .refine((v) => validateImageBase64(v).valid, {
        message: 'Invalid photo upload. Only valid JPEG, PNG, or WebP images under 5MB are accepted.',
      }),
    latitude: z
      .number()
      .min(-90)
      .max(90)
      .refine((v) => Math.abs(v) > 1e-6, 'Invalid latitude (0)'),
    longitude: z
      .number()
      .min(-180)
      .max(180)
      .refine((v) => Math.abs(v) > 1e-6, 'Invalid longitude (0)'),
    accuracy: z
      .number()
      .positive('Accuracy must be greater than 0 meters')
      .max(500_000, 'Accuracy value out of range'),
    timestamp: z.union([z.number(), z.string().max(64)]),
    address: z.string().max(500, 'Address must be 500 characters or fewer').optional().default(''),
    selfieRef: z.string().max(255).nullable().optional().default(null),
  })
  .passthrough();

export type AttendanceSubmissionInput = z.infer<typeof AttendanceSubmissionSchema>;

/**
 * Classifies browser geolocation accuracy honestly without claiming GPS accuracy
 * when the device only provides coarse accuracy.
 * - accuracy <= 50m -> 'GPS_VERIFIED' (High-accuracy browser fix)
 * - accuracy > 50m  -> 'BROWSER_LOCATION' (Standard/approximate browser fix)
 */
export function classifyBrowserLocationAccuracy(
  accuracyMeters: number,
  acceptableMaxMeters = 50
): {
  classification: 'GPS_VERIFIED' | 'BROWSER_LOCATION';
  statusLabel: string;
} {
  const roundedAcc = Math.round(accuracyMeters);
  if (accuracyMeters <= acceptableMaxMeters) {
    return {
      classification: 'GPS_VERIFIED',
      statusLabel: `Browser Location (±${roundedAcc}m)`,
    };
  }
  return {
    classification: 'BROWSER_LOCATION',
    statusLabel: `Browser Location (±${roundedAcc}m • Approximate)`,
  };
}

/**
 * Normalizes a numeric or ISO location timestamp into an ISO-8601 string.
 */
export function normalizeLocationTimestamp(rawTimestamp: number | string): string {
  if (typeof rawTimestamp === 'number' && Number.isFinite(rawTimestamp)) {
    return new Date(rawTimestamp).toISOString();
  }
  const parsed = Date.parse(String(rawTimestamp));
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toISOString();
  }
  const asNum = Number(rawTimestamp);
  if (Number.isFinite(asNum) && asNum > 0) {
    return new Date(asNum).toISOString();
  }
  return new Date().toISOString();
}
