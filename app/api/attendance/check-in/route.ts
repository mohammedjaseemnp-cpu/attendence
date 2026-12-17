import {
  decodeTokenClaims,
  extractRequestToken,
  fetchJsonWithTimeout,
  getActiveAppsScriptUrl,
  resolveHttpStatusFromBackendPayload,
} from '../../../../lib/backend.ts';
import {
  AttendanceSubmissionSchema,
  classifyBrowserLocationAccuracy,
  normalizeLocationTimestamp,
} from '../../../../lib/officeIpVerify.ts';
import {
  buildRateLimitResponse,
  checkBurstRateLimit,
  extractClientIp,
} from '../../../../lib/rateLimit.ts';

/**
 * ============================================================
 * Check-In Backend Route Handler
 * POST /api/attendance/check-in
 * ============================================================
 * 1. Enforces anti-flood burst protection before parsing payloads.
 * 2. Validates request body with Zod (AttendanceSubmissionSchema).
 * 3. Requires a session token and blocks non-admin empId spoofing.
 * 4. Forwards the check-in record to Google Apps Script and maps
 *    authoritative HTTP 401/403/404/429/200 status codes back to client.
 */

export async function POST(req: Request) {
  const burstCheck = checkBurstRateLimit(extractClientIp(req), 'write');
  if (!burstCheck.allowed) {
    return buildRateLimitResponse(burstCheck);
  }

  let rawBody: unknown;
  try {
    const rawText = await req.text();
    if (Buffer.byteLength(rawText, 'utf-8') > 8 * 1024 * 1024) {
      return Response.json(
        { success: false, message: 'Payload Too Large: Maximum 8MB allowed.' },
        { status: 413 }
      );
    }
    rawBody = rawText ? JSON.parse(rawText) : {};
  } catch (_) {
    return Response.json(
      { success: false, message: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = AttendanceSubmissionSchema.safeParse(rawBody);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    const firstPhotoErr = fieldErrors.photoBase64?.[0];
    return Response.json(
      {
        success: false,
        message:
          firstPhotoErr ||
          'Valid browser geolocation (latitude, longitude, accuracy in meters, and timestamp) is required to check in.',
        errors: fieldErrors,
      },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const token = extractRequestToken(req.headers.get('authorization'), input.token);
  if (!token) {
    return Response.json(
      {
        success: false,
        statusCode: 401,
        errorCode: 'UNAUTHORIZED',
        message: 'Unauthorized: Session token is required to check in.',
      },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (token.startsWith('demo-token-')) {
    return Response.json(
      {
        success: false,
        statusCode: 401,
        errorCode: 'UNAUTHORIZED',
        message: 'Unauthorized: Demo tokens cannot submit server attendance check-ins.',
      },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Fast-block non-admin identity spoofing (authoritative HMAC verification still occurs in Apps Script)
  const [tokenUid, tokenRole] = decodeTokenClaims(token);
  if (!tokenUid) {
    return Response.json(
      {
        success: false,
        statusCode: 401,
        errorCode: 'UNAUTHORIZED',
        message: 'Unauthorized: Invalid session token format.',
      },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  const cleanRole = String(tokenRole || '')
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
  const isTokenAdmin =
    tokenUid.toUpperCase() === 'EMP001' ||
    ['superadmin', 'admin', 'administrator'].includes(cleanRole);
  if (
    !isTokenAdmin &&
    input.empId &&
    String(input.empId).trim().toUpperCase() !== tokenUid.toUpperCase()
  ) {
    return Response.json(
      {
        success: false,
        statusCode: 403,
        errorCode: 'FORBIDDEN',
        message: 'Forbidden: You can only check in for your own account.',
      },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const authoritativeEmpId = isTokenAdmin && input.empId ? input.empId : tokenUid;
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
    token,
    empId: authoritativeEmpId,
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
      empId: authoritativeEmpId,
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
      const httpStatus = resolveHttpStatusFromBackendPayload(remoteResult);
      if (!remoteResult.success) {
        return Response.json(
          {
            success: false,
            statusCode: httpStatus,
            errorCode: remoteResult.errorCode,
            message: remoteResult.message || 'Check-in rejected by server.',
            data: remoteResult.data ?? null,
            remoteResult,
            locationVerification: locationRecord,
          },
          { status: httpStatus, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      return Response.json(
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
  } catch (_) {}

  return Response.json(
    {
      success: false,
      message: 'Attendance service temporarily unreachable. Please try again.',
    },
    { status: 502, headers: { 'Cache-Control': 'no-store' } }
  );
}
