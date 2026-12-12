import {
  extractRequestToken,
  fetchJsonWithTimeout,
  getActiveAppsScriptUrl,
  resolveHttpStatusFromBackendPayload,
  stripSpoofableClientFields,
} from '../../lib/backend.ts';
import { sanitizeJsonPayload, validateApiActionPayload } from '../../lib/inputValidation.ts';

const MAX_REQUEST_BODY = 8 * 1024 * 1024;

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

  const token = extractRequestToken(
    req.headers.get('authorization'),
    parsedBody.token || (parsedBody.data && parsedBody.data.token)
  );

  // Fast-fail unauthenticated calls for every protected action at the API boundary
  if (action !== 'login' && !token) {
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
  const sanitizedTop = stripSpoofableClientFields(cleanBody);
  if (cleanBody.data && typeof cleanBody.data === 'object' && !Array.isArray(cleanBody.data)) {
    sanitizedTop.data = stripSpoofableClientFields(cleanBody.data);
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

    let httpStatus = 200;
    try {
      const parsedRes = JSON.parse(text);
      httpStatus = resolveHttpStatusFromBackendPayload(parsedRes);
    } catch (_) {
      httpStatus = 502;
    }

    return new Response(text, {
      status: httpStatus,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch (_) {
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
