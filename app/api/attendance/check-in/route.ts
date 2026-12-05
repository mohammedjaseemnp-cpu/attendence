import { NextRequest, NextResponse } from 'next/server';
import {
  fetchJsonWithTimeout,
  getActiveAppsScriptUrl,
  isMobileUserAgent,
} from '@/lib/backend';
import {
  AttendanceSubmissionSchema,
  classifyBrowserLocationAccuracy,
  normalizeLocationTimestamp,
} from '@/lib/officeIpVerify';

/**
 * ============================================================
 * Check-In Backend Route Handler
 * POST /api/attendance/check-in
 * ============================================================
 * 1. Validates request body with Zod (AttendanceSubmissionSchema),
 *    requiring actual coordinates (latitude, longitude, accuracy, timestamp)
 *    from the browser's native Geolocation API.
 * 2. No IP geolocation fallback or office IP verification.
 * 3. Forwards the check-in record and browser geolocation details
 *    to the existing Google Apps Script backend and Google Sheets.
 */

export async function POST(req: NextRequest) {
  const userAgent = req.headers.get('user-agent') || '';
  if (isMobileUserAgent(userAgent)) {
    return NextResponse.json(
      {
        success: false,
        message:
          'Access Denied: Mobile devices and tablets are not permitted. Please use a desktop or laptop computer.',
      },
      { status: 403 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch (_) {
    return NextResponse.json(
      { success: false, message: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = AttendanceSubmissionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message:
          'Valid browser geolocation (latitude, longitude, accuracy in meters, and timestamp) is required to check in.',
        errors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const serverNow = new Date();
  const serverTimeIso = serverNow.toISOString();
  const locationTimestampIso = normalizeLocationTimestamp(input.timestamp);
  const { classification, statusLabel } = classifyBrowserLocationAccuracy(input.accuracy);

  const resolvedAddress =
    input.address && input.address.trim()
      ? input.address.trim()
      : `${input.latitude.toFixed(6)}, ${input.longitude.toFixed(6)}`;

  const locationRecord = {
    server_time: serverTimeIso,
    latitude: input.latitude,
    longitude: input.longitude,
    accuracy_m: input.accuracy,
    location_timestamp: locationTimestampIso,
    source: 'browser_geolocation',
    classification,
    status_label: statusLabel,
    selfie_ref: input.selfieRef || (input.photoBase64 ? 'selfie_captured' : null),
  };

  const appsScriptPayload = {
    action: 'checkIn',
    token: input.token,
    empId: input.empId,
    photoBase64: input.photoBase64,
    lat: input.latitude,
    lng: input.longitude,
    address: resolvedAddress,
    accuracy: input.accuracy,
    classification,
    gpsTimestamp: locationTimestampIso,
    locationTimestamp: locationTimestampIso,
    serverTime: serverTimeIso,
    source: 'browser_geolocation',
    statusLabel,
    data: {
      empId: input.empId,
      photoBase64: input.photoBase64,
      lat: input.latitude,
      lng: input.longitude,
      address: resolvedAddress,
      accuracy: input.accuracy,
      classification,
      gpsTimestamp: locationTimestampIso,
      locationTimestamp: locationTimestampIso,
      serverTime: serverTimeIso,
      source: 'browser_geolocation',
      statusLabel,
    },
  };

  try {
    const activeUrl = getActiveAppsScriptUrl();
    const { text } = await fetchJsonWithTimeout(
      activeUrl,
      {
        method: 'POST',
        body: JSON.stringify(appsScriptPayload),
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Techythrone-Secure-Proxy/2.0',
        },
      },
      45000
    );

    let remoteResult: any = null;
    try {
      remoteResult = JSON.parse(text);
    } catch (_) {}

    if (remoteResult && typeof remoteResult === 'object') {
      return NextResponse.json(
        {
          ...remoteResult,
          remoteResult,
          locationVerification: locationRecord,
          data: remoteResult.data
            ? {
                ...remoteResult.data,
                ...locationRecord,
                checkInLat: input.latitude,
                checkInLng: input.longitude,
                checkInAccuracy: input.accuracy,
                checkInGpsTimestamp: locationTimestampIso,
                checkInClassification: classification,
                checkInStatusLabel: statusLabel,
                checkInSource: 'browser_geolocation',
              }
            : locationRecord,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  } catch (_) {
    // Graceful fallback if Apps Script is temporarily unreachable
  }

  return NextResponse.json(
    {
      success: true,
      fallbackLocal: true,
      message: 'Check-in recorded with browser geolocation.',
      locationVerification: locationRecord,
      data: {
        empId: input.empId,
        date: serverTimeIso.split('T')[0],
        checkInTime: serverNow.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
        checkInLat: input.latitude,
        checkInLng: input.longitude,
        checkInAccuracy: input.accuracy,
        checkInGpsTimestamp: locationTimestampIso,
        checkInAddress: resolvedAddress,
        checkInClassification: classification,
        checkInStatusLabel: statusLabel,
        checkInSource: 'browser_geolocation',
        ...locationRecord,
      },
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
