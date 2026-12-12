import { NextRequest, NextResponse } from 'next/server';
import {
  extractRequestToken,
  fetchJsonWithTimeout,
  getActiveAppsScriptUrl,
  resolveHttpStatusFromBackendPayload,
  stripSpoofableClientFields,
} from '@/lib/backend';

const MAX_REQUEST_BODY = 8 * 1024 * 1024;

export async function GET() {
  try {
    const activeUrl = getActiveAppsScriptUrl();
    const { text } = await fetchJsonWithTimeout(
      activeUrl,
      { headers: { 'User-Agent': 'Techythrone-Secure-Proxy/2.0' } },
      45000
    );
    return new NextResponse(text, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch (_) {
    return NextResponse.json(
      { success: false, message: 'Backend communication error.' },
      { status: 502 }
    );
  }
}

export async function POST(req: NextRequest) {
  let rawText = '';
  try {
    rawText = await req.text();
    if (Buffer.byteLength(rawText, 'utf-8') > MAX_REQUEST_BODY) {
      return NextResponse.json(
        { success: false, message: 'Payload Too Large: Maximum 8MB allowed.' },
        { status: 413 }
      );
    }
  } catch (_) {
    return NextResponse.json(
      { success: false, message: 'Failed to read request body.' },
      { status: 400 }
    );
  }

  let parsedBody: Record<string, any>;
  try {
    parsedBody = rawText ? JSON.parse(rawText) : {};
    if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
      return NextResponse.json(
        { success: false, message: 'Invalid JSON object payload.' },
        { status: 400 }
      );
    }
  } catch (_) {
    return NextResponse.json(
      { success: false, message: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const action = String(parsedBody.action || '').trim();
  if (!action) {
    return NextResponse.json(
      { success: false, message: 'Action is required.' },
      { status: 400 }
    );
  }

  const token = extractRequestToken(
    req.headers.get('authorization'),
    parsedBody.token || (parsedBody.data && parsedBody.data.token)
  );

  // Fast-fail unauthenticated calls for every protected action at the Next.js boundary
  if (action !== 'login' && !token) {
    return NextResponse.json(
      {
        success: false,
        statusCode: 401,
        errorCode: 'UNAUTHORIZED',
        message: 'Unauthorized: Missing session token. Please log in.',
      },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Strip client-spoofable callerId, callerRole, _auth, allowMultipleLogin before forwarding
  const sanitizedTop = stripSpoofableClientFields(parsedBody);
  if (parsedBody.data && typeof parsedBody.data === 'object' && !Array.isArray(parsedBody.data)) {
    sanitizedTop.data = stripSpoofableClientFields(parsedBody.data);
  }
  sanitizedTop.action = action;
  if (token) {
    sanitizedTop.token = token;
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

    return new NextResponse(text, {
      status: httpStatus,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch (_) {
    return NextResponse.json(
      {
        success: false,
        message: 'Backend communication error. Please try again.',
      },
      { status: 502 }
    );
  }
}

export async function PUT() {
  return NextResponse.json({ success: false, message: 'Method Not Allowed.' }, { status: 405 });
}

export async function PATCH() {
  return NextResponse.json({ success: false, message: 'Method Not Allowed.' }, { status: 405 });
}

export async function DELETE() {
  return NextResponse.json({ success: false, message: 'Method Not Allowed.' }, { status: 405 });
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: {
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
