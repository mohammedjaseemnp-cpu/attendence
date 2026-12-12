import { NextRequest, NextResponse } from 'next/server';
import {
  fetchJsonWithTimeout,
  getGoogleMapsApiKey,
  googleReverseGeocode,
} from '@/lib/backend';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const rawLat = searchParams.get('lat');
  const rawLng = searchParams.get('lng') || searchParams.get('lon');
  let address: string | null = null;
  let provider = 'none';

  if (rawLat !== null || rawLng !== null) {
    const latNum = Number(rawLat);
    const lngNum = Number(rawLng);
    if (
      !rawLat ||
      !rawLng ||
      !Number.isFinite(latNum) ||
      !Number.isFinite(lngNum) ||
      latNum < -90 ||
      latNum > 90 ||
      lngNum < -180 ||
      lngNum > 180
    ) {
      return NextResponse.json(
        { success: false, statusCode: 400, message: 'Invalid latitude or longitude coordinates.' },
        { status: 400 }
      );
    }
  }

  const lat = rawLat;
  const lng = rawLng;

  if (lat && lng) {
    const gmapsKey = getGoogleMapsApiKey();
    if (gmapsKey) {
      address = await googleReverseGeocode(lat, lng, gmapsKey);
      if (address) provider = 'google_maps';
    }
    if (!address) {
      try {
        const nUrl = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(
          lat
        )}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1`;
        const { ok, text } = await fetchJsonWithTimeout(
          nUrl,
          {
            headers: {
              'User-Agent': 'TechythroneAcademy-Server/2.0 (contact: info@techythrone.com)',
            },
          },
          4000
        );
        if (ok) {
          const nData = JSON.parse(text);
          if (nData && nData.display_name) {
            address = nData.display_name;
            provider = 'nominatim';
          }
        }
      } catch (_) {}
    }
    if (!address) {
      try {
        const pUrl = `https://photon.komoot.io/reverse?lat=${encodeURIComponent(
          lat
        )}&lon=${encodeURIComponent(lng)}`;
        const { ok, text } = await fetchJsonWithTimeout(
          pUrl,
          { headers: { 'User-Agent': 'TechythroneAcademy-Server/2.0' } },
          4000
        );
        if (ok) {
          const pData = JSON.parse(text);
          const feats = pData.features || [];
          if (feats.length > 0) {
            const props = feats[0].properties || {};
            const pParts = [
              props.name,
              props.street,
              props.locality || props.city || props.district,
              props.state,
              props.postcode,
              props.country,
            ].filter(Boolean);
            const unique = [...new Set(pParts.map(String))];
            if (unique.length > 0) {
              address = unique.join(', ');
              provider = 'photon';
            }
          }
        }
      } catch (_) {}
    }
    if (!address) {
      try {
        const bUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
          lat
        )}&longitude=${encodeURIComponent(lng)}`;
        const { ok, text } = await fetchJsonWithTimeout(
          bUrl,
          { headers: { 'User-Agent': 'TechythroneAcademy-Server/2.0' } },
          4000
        );
        if (ok) {
          const bData = JSON.parse(text);
          const parts = [
            bData.locality || bData.city,
            bData.principalSubdivision,
            bData.postcode,
            bData.countryName,
          ].filter(Boolean);
          if (parts.length > 0) {
            address = parts.join(', ');
            provider = 'bigdatacloud';
          }
        }
      } catch (_) {}
    }
  }

  return NextResponse.json({
    success: Boolean(address),
    data: {
      address: address || (lat && lng ? `${lat}, ${lng}` : 'Unknown location'),
      lat: lat ? Number(lat) : null,
      lng: lng ? Number(lng) : null,
      provider,
    },
  });
}
