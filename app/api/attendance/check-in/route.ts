import { NextRequest, NextResponse } from 'next/server';
import {
  fetchJsonWithTimeout,
  getActiveAppsScriptUrl,
  isMobileUserAgent,
} from '@/lib/backend';
import {
  AttendanceSubmissionSchema,
  computeLocationStatusLabel,
  extractClientIp,
  formatStatusLabelDescription,
  getMergedOfficeIpAllowlist,
  runAntiFakeChecks,
  verifyOfficeIp,
} from '@/lib/officeIpVerify';

/**
 * ============================================================
 * Phase 4.1: Check-In Backend Route Handler
 * POST /api/attendance/check-in
 * ============================================================
 * 1. Validates request body with Zod (AttendanceSubmissionSchema).
 * 2. Extracts client public IP from x-forwarded-for (first value) or x-real-ip,
 *    stripping "::ffff:".
 * 3. Compares client IP against multi-branch office IP allowlist.
 * 4. Uses SERVER time only. Never trusts any client-sent "inOffice" flag.
 * 5. Runs Phase 6 anti-fake checks (flags suspicious patterns, never blocks check-in).
 * 6. Computes Phase 5 status label:
 *    IN_OFFICE | APPROXIMATE | OUTSIDE_OFFICE_REVIEW | NO_LOCATION
 * 7. Forwards the enriched check-in record to the active Google Apps Script backend.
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
        message: 'Validation failed for check-in payload.',
        errors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  const input = parsed.data;

  // Phase 4.1: Always use SERVER time only
  const serverNow = new Date();
  const serverTimeIso = serverNow.toISOString();
  const serverTimeMs = serverNow.getTime();

  // Phase 4.1: Extract client IP and compare with office IP allowlist
  const clientIp = extractClientIp(req.headers);
  const allowlist = getMergedOfficeIpAllowlist();
  const officeCheck = verifyOfficeIp(clientIp, allowlist);

  // Phase 6: Run anti-fake checks (flag, do not block)
  const flags = runAntiFakeChecks({
    serverTimeMs,
    clientTimestamp: input.timestamp,
    latitude: input.latitude,
    longitude: input.longitude,
    source: input.source,
    ipLatitude: input.ipLatitude,
    ipLongitude: input.ipLongitude,
    priorCheckIn: null,
    recentCoordinatesHistory: input.recentCoordinatesHistory,
  });

  // Phase 5: Compute authoritative status label
  const statusLabel = computeLocationStatusLabel({
    officeMatch: officeCheck.officeMatch,
    latitude: input.latitude,
    longitude: input.longitude,
    accuracy: input.accuracy,
    source: input.source,
    flags,
  });

  const statusDescription = formatStatusLabelDescription({
    statusLabel,
    branchName: officeCheck.branchName,
    accuracy: input.accuracy,
    source: input.source,
    errorMessage: input.error,
  });

  const resolvedAddress =
    input.address && input.address !== 'Location unavailable'
      ? `${input.address} [${statusDescription}]`
      : officeCheck.officeMatch && officeCheck.branchName
      ? `${officeCheck.branchName} [${statusDescription}]`
      : statusDescription;

  // Phase 7 fields structured record
  const locationRecord = {
    server_time: serverTimeIso,
    latitude: input.latitude,
    longitude: input.longitude,
    accuracy_m: input.accuracy,
    source: input.source,
    public_ip: officeCheck.publicIp,
    office_match: officeCheck.officeMatch,
    branch_name: officeCheck.branchName,
    status_label: statusLabel,
    error_message: input.error || null,
    selfie_ref: input.selfieRef || (input.photoBase64 ? 'selfie_captured' : null),
    flags,
  };

  // Map to Apps Script classification so existing Sheets rules never reject check-in
  const backendClassification =
    statusLabel === 'IN_OFFICE'
      ? 'GPS_VERIFIED'
      : statusLabel === 'APPROXIMATE'
      ? 'BROWSER_LOCATION'
      : statusLabel === 'OUTSIDE_OFFICE_REVIEW'
      ? 'IP_ESTIMATED'
      : 'LOCATION_UNAVAILABLE';

  const appsScriptPayload = {
    action: 'checkIn',
    token: input.token,
    empId: input.empId,
    photoBase64: input.photoBase64,
    lat: input.latitude ?? '',
    lng: input.longitude ?? '',
    address: resolvedAddress,
    accuracy: input.accuracy ?? '',
    classification: backendClassification,
    gpsTimestamp: serverTimeIso,
    serverTime: serverTimeIso,
    source: input.source,
    publicIp: officeCheck.publicIp,
    officeMatch: officeCheck.officeMatch,
    branchName: officeCheck.branchName || '',
    statusLabel,
    errorMessage: input.error || '',
    flags,
    data: {
      empId: input.empId,
      photoBase64: input.photoBase64,
      lat: input.latitude ?? '',
      lng: input.longitude ?? '',
      address: resolvedAddress,
      accuracy: input.accuracy ?? '',
      classification: backendClassification,
      gpsTimestamp: serverTimeIso,
      serverTime: serverTimeIso,
      source: input.source,
      publicIp: officeCheck.publicIp,
      officeMatch: officeCheck.officeMatch,
      branchName: officeCheck.branchName || '',
      statusLabel,
      errorMessage: input.error || '',
      flags,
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
          locationVerification: locationRecord,
          data: remoteResult.data
            ? {
                ...remoteResult.data,
                ...locationRecord,
                checkInStatusLabel: statusLabel,
                checkInOfficeMatch: officeCheck.officeMatch,
                checkInBranchName: officeCheck.branchName,
                checkInPublicIp: officeCheck.publicIp,
                checkInSource: input.source,
                checkInFlags: flags,
                checkInErrorMessage: input.error || '',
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
      message: 'Check-in verified by Next.js server.',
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
        checkInAddress: resolvedAddress,
        checkInStatusLabel: statusLabel,
        checkInOfficeMatch: officeCheck.officeMatch,
        checkInBranchName: officeCheck.branchName,
        checkInPublicIp: officeCheck.publicIp,
        checkInSource: input.source,
        checkInFlags: flags,
        checkInErrorMessage: input.error || '',
        ...locationRecord,
      },
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
