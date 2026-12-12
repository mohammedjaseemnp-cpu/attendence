import { NextRequest, NextResponse } from 'next/server';
import {
  extractRequestToken,
  googleReverseGeocode,
  loadBackendConfig,
  saveBackendConfig,
  verifyAdminSessionToken,
} from '@/lib/backend';

export async function POST(req: NextRequest) {
  let body: any = {};
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, 'utf-8') > 16384) {
      return NextResponse.json({ success: false, message: 'Payload too large.' }, { status: 413 });
    }
    body = raw ? JSON.parse(raw) : {};
  } catch (_) {
    return NextResponse.json({ success: false, message: 'Invalid JSON payload.' }, { status: 400 });
  }

  const action = String(body.action || 'get').trim();
  const token = extractRequestToken(req.headers.get('authorization'), body.token);

  const authCheck = await verifyAdminSessionToken(token, false);
  if (!authCheck.ok) {
    return NextResponse.json(
      { success: false, statusCode: authCheck.status, message: authCheck.message },
      { status: authCheck.status, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const cfg = loadBackendConfig();

  if (action === 'get') {
    const curKey = cfg.googleMapsApiKey || '';
    const masked =
      curKey.length > 12
        ? `${curKey.slice(0, 8)}••••••••${curKey.slice(-4)}`
        : curKey
          ? '••••'
          : '';
    return NextResponse.json({
      success: true,
      data: {
        configured: Boolean(curKey),
        maskedKey: masked,
        remoteDeployment: true,
      },
    });
  }

  if (action === 'save') {
    const newKey = String(body.apiKey || '').trim();
    cfg.googleMapsApiKey = newKey;
    saveBackendConfig(cfg);
    return NextResponse.json({
      success: true,
      message: newKey ? 'Google Maps API Key saved!' : 'Google Maps API Key cleared.',
    });
  }

  if (action === 'test') {
    const testKey = String(body.apiKey || cfg.googleMapsApiKey || '').trim();
    if (!testKey) {
      return NextResponse.json(
        { success: false, message: 'Please enter a Google Maps API Key first.' },
        { status: 400 }
      );
    }
    const addr = await googleReverseGeocode(11.2588, 75.7804, testKey);
    return NextResponse.json({
      success: Boolean(addr),
      message: addr
        ? 'Google Maps Geocoding API verified!'
        : 'Google Geocoding API test failed.',
      data: {
        address: addr || '11.2588, 75.7804',
        lat: 11.2588,
        lng: 75.7804,
        remoteDeployment: true,
        geocodingWorking: Boolean(addr),
      },
    });
  }

  return NextResponse.json(
    { success: false, message: 'Unsupported maps-config action.' },
    { status: 400 }
  );
}
