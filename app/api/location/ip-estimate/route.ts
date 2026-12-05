import { NextRequest, NextResponse } from 'next/server';
import {
  extractClientIp,
  getMergedOfficeIpAllowlist,
  verifyOfficeIp,
} from '@/lib/officeIpVerify';

/**
 * ============================================================
 * Phase 4.2: Server-Side IP Location Estimate Route Handler
 * GET /api/location/ip-estimate
 * ============================================================
 * - Reads client public IP from x-forwarded-for / x-real-ip (strips "::ffff:").
 * - Checks office IP allowlist (multiple branches with names).
 * - Queries ipapi.co or ip-api.com with a strict 1500 ms timeout and
 *   optional server-only IP_GEOLOCATION_API_KEY.
 * - Fails gracefully so attendance check-in is never blocked.
 */

const IP_LOOKUP_TIMEOUT_MS = 1500;

async function lookupPublicIpCoordinates(
  clientIp: string,
  isLocalhost: boolean
): Promise<{
  latitude: number | null;
  longitude: number | null;
  city: string;
  region: string;
  country: string;
  isp: string;
  accuracy: number;
  provider: string;
  error: string | null;
}> {
  const apiKey = (process.env.IP_GEOLOCATION_API_KEY || '').trim();
  const targetIpSegment = isLocalhost ? '' : encodeURIComponent(clientIp);

  // Provider 1: ipapi.co (HTTPS, supports optional server-only API key)
  try {
    const ctrl1 = new AbortController();
    const timer1 = setTimeout(() => ctrl1.abort(), IP_LOOKUP_TIMEOUT_MS);
    const url1 = targetIpSegment
      ? `https://ipapi.co/${targetIpSegment}/json/${apiKey ? `?key=${encodeURIComponent(apiKey)}` : ''}`
      : `https://ipapi.co/json/${apiKey ? `?key=${encodeURIComponent(apiKey)}` : ''}`;

    try {
      const res1 = await fetch(url1, {
        headers: {
          'User-Agent': 'Techythrone-Attendance-NextJS/2.0',
          Accept: 'application/json',
        },
        signal: ctrl1.signal,
        cache: 'no-store',
      });
      if (res1.ok) {
        const d1 = await res1.json();
        const lat = Number(d1.latitude);
        const lng = Number(d1.longitude);
        if (
          !d1.error &&
          Number.isFinite(lat) &&
          Number.isFinite(lng) &&
          !(Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6)
        ) {
          return {
            latitude: lat,
            longitude: lng,
            city: d1.city || '',
            region: d1.region || '',
            country: d1.country_name || d1.country || '',
            isp: d1.org || '',
            accuracy: 5000,
            provider: 'ipapi.co',
            error: null,
          };
        }
      }
    } finally {
      clearTimeout(timer1);
    }
  } catch (_) {}

  // Provider 2: ip-api.com fallback within 1500ms budget
  try {
    const ctrl2 = new AbortController();
    const timer2 = setTimeout(() => ctrl2.abort(), IP_LOOKUP_TIMEOUT_MS);
    const url2 = targetIpSegment
      ? `http://ip-api.com/json/${targetIpSegment}?fields=status,message,country,regionName,city,lat,lon,isp,query`
      : `http://ip-api.com/json/?fields=status,message,country,regionName,city,lat,lon,isp,query`;

    try {
      const res2 = await fetch(url2, {
        headers: {
          'User-Agent': 'Techythrone-Attendance-NextJS/2.0',
          Accept: 'application/json',
        },
        signal: ctrl2.signal,
        cache: 'no-store',
      });
      if (res2.ok) {
        const d2 = await res2.json();
        const lat = Number(d2.lat);
        const lng = Number(d2.lon);
        if (
          d2.status === 'success' &&
          Number.isFinite(lat) &&
          Number.isFinite(lng) &&
          !(Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6)
        ) {
          return {
            latitude: lat,
            longitude: lng,
            city: d2.city || '',
            region: d2.regionName || '',
            country: d2.country || '',
            isp: d2.isp || '',
            accuracy: 5000,
            provider: 'ip-api.com',
            error: null,
          };
        }
      }
    } finally {
      clearTimeout(timer2);
    }
  } catch (_) {}

  return {
    latitude: null,
    longitude: null,
    city: '',
    region: '',
    country: '',
    isp: '',
    accuracy: 5000,
    provider: 'none',
    error: 'IP geolocation lookup unavailable or timed out (1500ms)',
  };
}

export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req.headers);
  const allowlist = getMergedOfficeIpAllowlist();
  const officeCheck = verifyOfficeIp(clientIp, allowlist);

  const geo = await lookupPublicIpCoordinates(
    officeCheck.publicIp,
    officeCheck.isLocalhost
  );

  const addressParts = [geo.city, geo.region, geo.country].filter(Boolean);
  const address = officeCheck.officeMatch
    ? `${officeCheck.branchName || 'Techythrone Office'}${
        addressParts.length ? ` (${addressParts.join(', ')})` : ''
      }`
    : addressParts.length
    ? `${addressParts.join(', ')} (IP Estimate)`
    : '';

  return NextResponse.json(
    {
      success: Boolean(geo.latitude !== null || officeCheck.officeMatch),
      publicIp: officeCheck.publicIp,
      officeMatch: officeCheck.officeMatch,
      branchName: officeCheck.branchName,
      isLocalhost: officeCheck.isLocalhost,
      latitude: geo.latitude,
      longitude: geo.longitude,
      accuracy: geo.accuracy,
      city: geo.city,
      region: geo.region,
      country: geo.country,
      isp: geo.isp,
      address,
      provider: geo.provider,
      source: 'ip_estimate',
      serverTime: new Date().toISOString(),
      error: geo.error,
    },
    {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    }
  );
}
