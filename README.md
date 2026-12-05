# Techythrone Academy — Attendance Management System (Next.js)

Enterprise attendance, workforce, leave, task, and asset management platform for **Techythrone Academy**, built with **Next.js (App Router)**, **React**, **TypeScript**, and **Google Apps Script**.

## Architecture

- **Frontend Framework**: Next.js App Router (`app/`) with React & TypeScript, preserving the exact Purple (`#4C1D95`, `#7C3AED`), White (`#FFFFFF`), and Slate (`#111827`) visual design and legacy `.html` URL compatibility via `next.config.mjs` rewrites.
- **API Route Handlers (`app/api/*`)**:
  - `POST / GET /api`: Server-side proxy to the active Google Apps Script Web App deployment with mobile device User-Agent blocking and payload size enforcement.
  - `POST /api/backend-config`: Master Super Admin deployment switcher (`inspect`, `test`, `save`, `reset`) with rollback history.
  - `POST /api/maps-config`: Admin Google Maps Geocoding API key configuration (`get`, `save`, `test`).
  - `GET /api/reverse-geocode`: Server-side reverse geocoding cascade (Google Maps → Nominatim OpenStreetMap → Komoot Photon → BigDataCloud) with no API key required by default.
  - `GET /api/place-search`: Place search endpoint for branch geofence configuration.
  - `GET /api/geolocation`: Explicitly disabled server IP geolocation endpoint so datacenter IP addresses never produce fake employee locations.

## Commands

- **Development**: `npm run dev` (runs on `http://0.0.0.0:3000`)
- **Production Build**: `npm run build`
- **Production Server**: `npm run start`
- **Unit Tests**: `npx tsx --test lib/backend.test.ts`
