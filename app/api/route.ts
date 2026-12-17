import {
  decodeTokenClaims,
  extractRequestToken,
  fetchJsonWithTimeout,
  getActiveAppsScriptUrl,
  resolveHttpStatusFromBackendPayload,
  stripSpoofableClientFields,
} from '../../lib/backend.ts';
import { sanitizeJsonPayload, validateApiActionPayload } from '../../lib/inputValidation.ts';
import {
  type DailyFormKey,
  type RateLimitAlertRecord,
  buildRateLimitHeaders,
  buildRateLimitResponse,
  checkBurstRateLimit,
  checkDailyFormLimit,
  clearDailyFailedLogins,
  dismissRateLimitAlert,
  extractClientIp,
  getFormRateLimitUnlockVersion,
  getGatewayAuditLogs,
  getRateLimitAlerts,
  isAdminRoleName,
  recordBlockedDailyAttempt,
  recordDailyFormSubmission,
  recordLoginLimitReached,
  resolveBurstCategory,
  resolveDailyFormKeyForAction,
  unlockDailyFormQuota,
} from '../../lib/rateLimit.ts';

const MAX_REQUEST_BODY = 8 * 1024 * 1024;

function mergeAlerts(
  upstreamAlerts: RateLimitAlertRecord[],
  gatewayAlerts: RateLimitAlertRecord[],
  includeResolved: boolean
): RateLimitAlertRecord[] {
  const byKey = new Map<string, RateLimitAlertRecord>();
  const makeKey = (a: Partial<RateLimitAlertRecord>) =>
    `${String(a.dateKey || '')}:${String(a.formKey || '')}:${String(a.subjectKey || a.alertId || '').toLowerCase()}`;

  for (const item of [...upstreamAlerts, ...gatewayAlerts]) {
    if (!item || typeof item !== 'object') continue;
    const key = makeKey(item);
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { ...item });
      continue;
    }
    const itemVer = Number(item.unlockVersion || 0);
    const prevVer = Number(prev.unlockVersion || 0);
    const resolvedFirst =
      itemVer > prevVer
        ? item
        : prevVer > itemVer
          ? prev
          : String(item.lastBlockedAt || '') >= String(prev.lastBlockedAt || '')
            ? item
            : prev;
    byKey.set(key, {
      ...prev,
      ...item,
      status: resolvedFirst.status || prev.status || item.status,
      blockedAttempts: Math.max(Number(prev.blockedAttempts || 0), Number(item.blockedAttempts || 0)),
      repeatCount: Math.max(Number(prev.repeatCount || 0), Number(item.repeatCount || 0)),
      unlockVersion: Math.max(itemVer, prevVer),
      resolvedBy: resolvedFirst.resolvedBy || prev.resolvedBy || item.resolvedBy || '',
      resolvedByName: resolvedFirst.resolvedByName || prev.resolvedByName || item.resolvedByName || '',
      resolvedAt: resolvedFirst.resolvedAt || prev.resolvedAt || item.resolvedAt || '',
    });
  }

  return Array.from(byKey.values())
    .filter((a) => includeResolved || a.status === 'active')
    .sort((a, b) => {
      if (a.status === 'active' && b.status !== 'active') return -1;
      if (a.status !== 'active' && b.status === 'active') return 1;
      return String(b.lastBlockedAt || '').localeCompare(String(a.lastBlockedAt || ''));
    });
}

function mergeAuditLogs(upstreamLogs: any[], gatewayLogs: any[]): any[] {
  const byId = new Map<string, any>();
  for (const row of [...gatewayLogs, ...upstreamLogs]) {
    if (!row || typeof row !== 'object') continue;
    const id = String(row.logId || '').trim();
    if (id && !byId.has(id)) {
      byId.set(id, row);
    } else if (!id) {
      byId.set(`${row.timestamp || ''}-${byId.size}`, row);
    }
  }
  return Array.from(byId.values()).sort((a, b) =>
    String(b.timestamp || '').localeCompare(String(a.timestamp || ''))
  );
}

export async function GET() {
  try {
    const activeUrl = getActiveAppsScriptUrl();
    const { text } = await fetchJsonWithTimeout(
      activeUrl,
      { headers: { 'User-Agent': 'Techythrone-Secure-Proxy/2.0' } },
      45000
    );
    return new Response(text, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch (_) {
    return Response.json(
      { success: false, message: 'Backend communication error.' },
      { status: 502 }
    );
  }
}

export async function POST(req: Request) {
  const clientIp = extractClientIp(req);

  let rawText = '';
  try {
    rawText = await req.text();
    if (Buffer.byteLength(rawText, 'utf-8') > MAX_REQUEST_BODY) {
      return Response.json(
        { success: false, message: 'Payload Too Large: Maximum 8MB allowed.' },
        { status: 413 }
      );
    }
  } catch (_) {
    return Response.json(
      { success: false, message: 'Failed to read request body.' },
      { status: 400 }
    );
  }

  let parsedBody: Record<string, any>;
  try {
    parsedBody = rawText ? JSON.parse(rawText) : {};
    if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
      return Response.json(
        { success: false, message: 'Invalid JSON object payload.' },
        { status: 400 }
      );
    }
  } catch (_) {
    return Response.json(
      { success: false, message: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const action = String(parsedBody.action || '').trim();
  if (!action) {
    return Response.json(
      { success: false, message: 'Action is required.' },
      { status: 400 }
    );
  }

  // 1. Universal anti-flood burst guard (protects server against rapid request floods)
  const burstCategory = resolveBurstCategory('POST', '/api', action);
  const burstCheck = checkBurstRateLimit(clientIp, burstCategory);
  if (!burstCheck.allowed) {
    return buildRateLimitResponse(burstCheck);
  }

  const token = extractRequestToken(
    req.headers.get('authorization'),
    parsedBody.token || (parsedBody.data && parsedBody.data.token)
  );

  const requestedStatusFormKey = String(
    parsedBody.formKey || parsedBody.data?.formKey || ''
  ).trim();
  const isPublicStatusCheck =
    action === 'checkFormRateLimitStatus' && requestedStatusFormKey === 'login';

  // Fast-fail unauthenticated calls for every protected action at the API boundary
  if (action !== 'login' && !isPublicStatusCheck && !token) {
    return Response.json(
      {
        success: false,
        statusCode: 401,
        errorCode: 'UNAUTHORIZED',
        message: 'Unauthorized: Missing session token. Please log in.',
      },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Strip prototype-pollution keys and NUL bytes recursively, then strip spoofable identity fields
  const cleanBody = sanitizeJsonPayload(parsedBody);
  const sanitizedTop = stripSpoofableClientFields(cleanBody, action);
  if (cleanBody.data && typeof cleanBody.data === 'object' && !Array.isArray(cleanBody.data)) {
    sanitizedTop.data = stripSpoofableClientFields(cleanBody.data, action);
  }
  sanitizedTop.action = action;
  if (token) {
    sanitizedTop.token = token;
  }

  // Server-side input & upload validation before forwarding to Apps Script
  const validation = validateApiActionPayload(action, sanitizedTop);
  if (!validation.valid) {
    return Response.json(
      {
        success: false,
        statusCode: 400,
        errorCode: 'INVALID_INPUT',
        message: validation.message || 'Invalid request input.',
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // 2. Enforce Admin RBAC on Rate-Limit Override actions at gateway boundary (verified cryptographically upstream too)
  const [tokenUid, tokenRole] = token ? decodeTokenClaims(token) : ['', ''];
  if (action === 'unlockRateLimit' || action === 'dismissRateLimitAlert') {
    if (!isAdminRoleName(tokenRole, tokenUid)) {
      return Response.json(
        {
          success: false,
          statusCode: 403,
          errorCode: 'FORBIDDEN',
          message: 'Forbidden: Administrator privileges required to manage rate-limit permissions.',
        },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }

  // 3. Lightweight status check for locked forms so admin unlocks take effect immediately on clients
  if (action === 'checkFormRateLimitStatus') {
    const formKey = String(sanitizedTop.formKey || sanitizedTop.data?.formKey || '').trim() as DailyFormKey;
    const rawSubj = String(sanitizedTop.subjectKey || sanitizedTop.data?.subjectKey || '').trim();
    const boundSubject =
      formKey === 'login' ? rawSubj.toLowerCase() : String(tokenUid || '').trim().toUpperCase();

    if (!boundSubject) {
      return Response.json(
        {
          success: true,
          data: {
            locked: false,
            formKey,
            scope: 'daily',
            limit: 3,
            used: 0,
            remaining: 3,
            resetAt: '',
            retryAfterSeconds: 0,
            waitLabel: '',
            unlockVersion: 0,
          },
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const gatewayStatus = checkDailyFormLimit(formKey, boundSubject);
    const gatewayUnlockVer = getFormRateLimitUnlockVersion(formKey, boundSubject);

    if (!gatewayStatus.allowed) {
      return Response.json(
        {
          success: true,
          data: {
            locked: true,
            formKey,
            subjectKey: boundSubject,
            ...(formKey === 'login' && boundSubject ? { email: boundSubject } : {}),
            scope: 'daily',
            limit: gatewayStatus.limit,
            used: gatewayStatus.used,
            remaining: 0,
            resetAt: gatewayStatus.resetAt,
            retryAfterSeconds: gatewayStatus.retryAfterSeconds,
            waitLabel: gatewayStatus.waitLabel,
            message: gatewayStatus.message,
            unlockVersion: gatewayUnlockVer,
          },
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // Also query upstream Apps Script in case quota was consumed on another instance
    try {
      const activeUrl = getActiveAppsScriptUrl();
      const upstreamBody = {
        action: 'checkFormRateLimitStatus',
        token: token || '',
        data: { formKey, subjectKey: boundSubject },
      };
      const { text } = await fetchJsonWithTimeout(
        activeUrl,
        {
          method: 'POST',
          body: JSON.stringify(upstreamBody),
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'Techythrone-Secure-Proxy/2.0',
          },
        },
        15000
      );
      const parsedUpstream = JSON.parse(text);
      if (parsedUpstream && parsedUpstream.success === true && parsedUpstream.data) {
        const upUnlockVer = Number(parsedUpstream.data.unlockVersion || 0);
        return Response.json(
          {
            success: true,
            data: {
              ...parsedUpstream.data,
              unlockVersion: Math.max(gatewayUnlockVer, upUnlockVer),
            },
          },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }
    } catch (_) {
      // Fall back safely to gateway status if upstream does not yet support this action
    }

    return Response.json(
      {
        success: true,
        data: {
          locked: false,
          formKey,
          subjectKey: boundSubject,
          ...(formKey === 'login' && boundSubject ? { email: boundSubject } : {}),
          scope: 'daily',
          limit: gatewayStatus.limit,
          used: gatewayStatus.used,
          remaining: gatewayStatus.remaining,
          resetAt: gatewayStatus.resetAt,
          retryAfterSeconds: 0,
          waitLabel: '',
          unlockVersion: gatewayUnlockVer,
        },
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // 4. Strict 3-per-day quota check for required user forms (Admins exempt on management forms)
  const dailyFormKey = resolveDailyFormKeyForAction(action, tokenRole, tokenUid);
  const loginEmail =
    action === 'login'
      ? String(sanitizedTop.email || sanitizedTop.data?.email || '')
          .trim()
          .toLowerCase()
      : '';
  const dailySubject = action === 'login' ? loginEmail : String(tokenUid || '').trim().toUpperCase();

  if (dailyFormKey) {
    const dailyCheck = checkDailyFormLimit(dailyFormKey, dailySubject, clientIp);
    if (!dailyCheck.allowed) {
      const repeatInfo = recordBlockedDailyAttempt({
        formKey: dailyFormKey,
        subjectId: dailySubject,
        clientIp,
        userId: tokenUid || undefined,
        userRole: tokenRole || undefined,
        email: loginEmail || undefined,
      });
      return buildRateLimitResponse(dailyCheck, repeatInfo);
    }
  }

  try {
    const activeUrl = getActiveAppsScriptUrl();
    const { text } = await fetchJsonWithTimeout(
      activeUrl,
      {
        method: 'POST',
        body: JSON.stringify(sanitizedTop),
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Techythrone-Secure-Proxy/2.0',
        },
      },
      45000
    );

    let parsedRes: any;
    let httpStatus = 200;
    try {
      parsedRes = JSON.parse(text);
      httpStatus = resolveHttpStatusFromBackendPayload(parsedRes);
    } catch (_) {
      return Response.json(
        {
          success: false,
          statusCode: 502,
          errorCode: 'UPSTREAM_INVALID_JSON',
          message: 'Upstream backend returned an invalid response.',
        },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const extraHeaders: Record<string, string> = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    };

    // Update daily form counters based on authoritative backend result
    if (dailyFormKey === 'login') {
      if (parsedRes && parsedRes.success === true) {
        clearDailyFailedLogins(loginEmail, clientIp);
      } else if (httpStatus !== 429) {
        const updated = recordDailyFormSubmission('login', loginEmail, clientIp);
        Object.assign(extraHeaders, buildRateLimitHeaders(updated));
        if (updated.remaining === 0) {
          const reachedAlert = recordLoginLimitReached({
            email: loginEmail,
            clientIp,
          });
          extraHeaders['Retry-After'] = String(updated.retryAfterSeconds);
          parsedRes.rateLimit = {
            rateLimited: true,
            scope: 'daily',
            formKey: 'login',
            subjectKey: loginEmail,
            email: loginEmail,
            limit: updated.limit,
            used: updated.used,
            remaining: 0,
            resetAt: updated.resetAt,
            retryAfterSeconds: updated.retryAfterSeconds,
            waitLabel: updated.waitLabel,
            alertTriggered: true,
            alertId: reachedAlert.alertId,
          };
          parsedRes.message = `${parsedRes.message || 'Invalid email or password.'} Daily login attempt limit reached for ${loginEmail} (${updated.used}/${updated.limit} today). Try again at 12:00 AM (in ${updated.waitLabel}).`;
          return new Response(JSON.stringify(parsedRes), {
            status: httpStatus,
            headers: extraHeaders,
          });
        }
      }
    } else if (dailyFormKey && parsedRes && parsedRes.success === true) {
      const updated = recordDailyFormSubmission(dailyFormKey, dailySubject, clientIp);
      Object.assign(extraHeaders, buildRateLimitHeaders(updated));
    }

    const upstreamUnknownAction =
      httpStatus !== 401 &&
      httpStatus !== 403 &&
      String(parsedRes?.message || '').toLowerCase().includes('unknown action');

    // Apply gateway unlock/dismiss AFTER upstream Apps Script verifies admin token (or when older GAS lacks the action)
    if (action === 'unlockRateLimit' && ((parsedRes && parsedRes.success === true) || upstreamUnknownAction)) {
      const formKey = String(sanitizedTop.formKey || sanitizedTop.data?.formKey || '').trim() as DailyFormKey | 'all';
      const subjectKey = String(sanitizedTop.subjectKey || sanitizedTop.data?.subjectKey || '').trim();
      const altSubjectKey = String(sanitizedTop.altSubjectKey || sanitizedTop.data?.altSubjectKey || '').trim();
      const gatewayUnlock = unlockDailyFormQuota({
        formKey,
        subjectKey,
        altSubjectKey: altSubjectKey || undefined,
        adminId: tokenUid || 'ADMIN',
        adminName: parsedRes?.data?.resolvedByName || tokenUid || 'Admin',
        adminRole: tokenRole || 'admin',
        skipAuditLog: Boolean(parsedRes?.data?.auditLogId),
      });
      return Response.json(
        {
          success: true,
          message: parsedRes?.message || 'Permission granted. User quota reset to 0/3 for today.',
          data: {
            ...(parsedRes?.data || {}),
            unlocked: true,
            formKey,
            subjectKey,
            ...(altSubjectKey ? { altSubjectKey } : {}),
            unlockVersion: Math.max(
              Number(parsedRes?.data?.unlockVersion || 0),
              gatewayUnlock.unlockVersion
            ),
          },
        },
        { status: 200, headers: extraHeaders }
      );
    }

    if (action === 'dismissRateLimitAlert' && ((parsedRes && parsedRes.success === true) || upstreamUnknownAction)) {
      const alertId = String(sanitizedTop.alertId || sanitizedTop.data?.alertId || '').trim();
      const formKey = String(sanitizedTop.formKey || sanitizedTop.data?.formKey || '').trim() as DailyFormKey;
      const subjectKey = String(sanitizedTop.subjectKey || sanitizedTop.data?.subjectKey || '').trim();
      dismissRateLimitAlert({
        alertId,
        formKey: formKey || undefined,
        subjectKey: subjectKey || undefined,
        adminId: tokenUid || 'ADMIN',
        adminName: parsedRes?.data?.resolvedByName || tokenUid || 'Admin',
        adminRole: tokenRole || 'admin',
        skipAuditLog: Boolean(parsedRes?.data?.auditLogId),
      });
      return Response.json(
        {
          success: true,
          message: parsedRes?.message || 'Rate-limit alert dismissed.',
          data: {
            ...(parsedRes?.data || {}),
            dismissed: true,
            alertId,
            formKey,
            subjectKey,
          },
        },
        { status: 200, headers: extraHeaders }
      );
    }

    if (action === 'getRateLimitAlerts') {
      const includeResolved = Boolean(sanitizedTop.includeResolved ?? sanitizedTop.data?.includeResolved);
      if (parsedRes && parsedRes.success === true) {
        const upstreamAlerts = Array.isArray(parsedRes.data) ? parsedRes.data : [];
        parsedRes.data = mergeAlerts(
          upstreamAlerts,
          getRateLimitAlerts(includeResolved),
          includeResolved
        );
        return new Response(JSON.stringify(parsedRes), { status: 200, headers: extraHeaders });
      }
      // If upstream is an older GAS deployment or failed non-auth check, serve gateway alerts for authenticated admins
      if (
        httpStatus !== 401 &&
        httpStatus !== 403 &&
        (isAdminRoleName(tokenRole, tokenUid) || upstreamUnknownAction)
      ) {
        return Response.json(
          { success: true, data: getRateLimitAlerts(includeResolved) },
          { status: 200, headers: extraHeaders }
        );
      }
    }

    if (action === 'getAuditLogs') {
      if (parsedRes && parsedRes.success === true) {
        const upstreamLogs = Array.isArray(parsedRes.data) ? parsedRes.data : [];
        parsedRes.data = mergeAuditLogs(upstreamLogs, getGatewayAuditLogs());
        return new Response(JSON.stringify(parsedRes), { status: 200, headers: extraHeaders });
      }
      if (
        httpStatus !== 401 &&
        httpStatus !== 403 &&
        (isAdminRoleName(tokenRole, tokenUid) || upstreamUnknownAction)
      ) {
        return Response.json(
          { success: true, data: getGatewayAuditLogs() },
          { status: 200, headers: extraHeaders }
        );
      }
    }

    if (httpStatus === 429 && parsedRes?.data?.retryAfterSeconds) {
      extraHeaders['Retry-After'] = String(parsedRes.data.retryAfterSeconds);
    }

    return new Response(text, {
      status: httpStatus,
      headers: extraHeaders,
    });
  } catch (_) {
    if (action === 'getRateLimitAlerts' && isAdminRoleName(tokenRole, tokenUid)) {
      const includeResolved = Boolean(sanitizedTop.includeResolved ?? sanitizedTop.data?.includeResolved);
      return Response.json(
        { success: true, data: getRateLimitAlerts(includeResolved) },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (action === 'getAuditLogs' && isAdminRoleName(tokenRole, tokenUid)) {
      return Response.json(
        { success: true, data: getGatewayAuditLogs() },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return Response.json(
      {
        success: false,
        message: 'Backend communication error. Please try again.',
      },
      { status: 502 }
    );
  }
}

export async function PUT() {
  return Response.json({ success: false, message: 'Method Not Allowed.' }, { status: 405 });
}

export async function PATCH() {
  return Response.json({ success: false, message: 'Method Not Allowed.' }, { status: 405 });
}

export async function DELETE() {
  return Response.json({ success: false, message: 'Method Not Allowed.' }, { status: 405 });
}

export async function OPTIONS() {
  return new Response(null, {
    status: 200,
    headers: {
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
