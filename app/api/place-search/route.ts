import { NextRequest, NextResponse } from 'next/server';
import { fetchJsonWithTimeout, getGoogleMapsApiKey } from '@/lib/backend';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const query = (searchParams.get('q') || '').trim();
  const results: Array<{ address: string; lat: number; lng: number }> = [];

  if (query.length > 200) {
    return NextResponse.json(
      { success: false, statusCode: 400, message: 'Search query must be 200 characters or fewer.' },
      { status: 400 }
    );
  }

  if (query) {
    const gmapsKey = getGoogleMapsApiKey();
    if (gmapsKey) {
      try {
        const u = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
          query
        )}&key=${encodeURIComponent(gmapsKey)}`;
        const { ok, text } = await fetchJsonWithTimeout(
          u,
          { headers: { 'User-Agent': 'Techythrone-Geo/2.0' } },
          5000
        );
        if (ok) {
          const d = JSON.parse(text);
          for (const item of (d.results || []).slice(0, 5)) {
            const loc = (item.geometry || {}).location || {};
            if (loc.lat != null) {
              results.push({
                address: item.formatted_address,
                lat: Number(loc.lat),
                lng: Number(loc.lng),
              });
            }
          }
        }
      } catch (_) {}
    }

    if (results.length === 0) {
      try {
        const u = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(
          query
        )}`;
        const { ok, text } = await fetchJsonWithTimeout(
          u,
          {
            headers: {
              'User-Agent': 'TechythroneAcademy-Server/2.0 (contact: info@techythrone.com)',
            },
          },
          4000
        );
        if (ok) {
          const arr = JSON.parse(text);
          for (const item of (arr || []).slice(0, 5)) {
            results.push({
              address: item.display_name,
              lat: Number(item.lat),
              lng: Number(item.lon),
            });
          }
        }
      } catch (_) {}
    }

    if (results.length === 0) {
      try {
        const pUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=5`;
        const { ok, text } = await fetchJsonWithTimeout(
          pUrl,
          { headers: { 'User-Agent': 'TechythroneAcademy-Server/2.0' } },
          4000
        );
        if (ok) {
          const pData = JSON.parse(text);
          for (const f of (pData.features || []).slice(0, 5)) {
            const p = f.properties || {};
            const coords = (f.geometry && f.geometry.coordinates) || [];
            const label = [
              p.name,
              p.street,
              p.city || p.locality || p.district,
              p.state,
              p.country,
            ]
              .filter(Boolean)
              .join(', ');
            if (label && coords.length >= 2) {
              results.push({
                address: label,
                lat: Number(coords[1]),
                lng: Number(coords[0]),
              });
            }
          }
        }
      } catch (_) {}
    }
  }

  return NextResponse.json({ success: true, data: results });
}
