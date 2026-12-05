import { NextRequest, NextResponse } from 'next/server';
import {
  DEVICE_BLOCKED_HTML,
  fetchJsonWithTimeout,
  getActiveAppsScriptUrl,
  isMobileUserAgent,
} from '@/lib/backend';

const MAX_REQUEST_BODY = 8 * 1024 * 1024;

export async function GET(req: NextRequest) {
  const userAgent = req.headers.get('user-agent') || '';
  if (isMobileUserAgent(userAgent)) {
    return new NextResponse(DEVICE_BLOCKED_HTML, {
      status: 403,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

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
  const userAgent = req.headers.get('user-agent') || '';
  if (isMobileUserAgent(userAgent)) {
    return NextResponse.json(
      {
        success: false,
        message:
          'Access Denied: Mobile devices and tablets are not permitted. Please access this system through a laptop or PC.',
      },
      { status: 403 }
    );
  }

  let postData = '';
  try {
    postData = await req.text();
    if (Buffer.byteLength(postData, 'utf-8') > MAX_REQUEST_BODY) {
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

  try {
    const activeUrl = getActiveAppsScriptUrl();
    const { text } = await fetchJsonWithTimeout(
      activeUrl,
      {
        method: 'POST',
        body: postData,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Techythrone-Secure-Proxy/2.0',
        },
      },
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
      {
        success: false,
        message: 'Backend communication error. Please try again.',
      },
      { status: 502 }
    );
  }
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
