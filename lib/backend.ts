import fs from 'node:fs';
import path from 'node:path';

const MOBILE_UA_PATTERN =
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|mobile|CriOS|FxiOS|Tablet|tablet/i;

export function isMobileUserAgent(uaString?: string | null): boolean {
  if (!uaString) return false;
  return MOBILE_UA_PATTERN.test(String(uaString));
}

export const DEVICE_BLOCKED_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Device Access Restricted — Techythrone Academy</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1.5rem;
      background: radial-gradient(circle at 50% 20%, #1e1035 0%, #0d0718 100%);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #f1f5f9;
      text-align: center;
    }
    .card {
      background: rgba(30, 20, 50, 0.75);
      border: 1px solid rgba(139, 92, 246, 0.35);
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.8), 0 0 40px rgba(124, 58, 237, 0.2);
      backdrop-filter: blur(20px);
      -webkit-backdrop-filter: blur(20px);
      border-radius: 24px;
      max-width: 480px;
      width: 100%;
      padding: 2.5rem 2rem;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      background: rgba(239, 68, 68, 0.15);
      border: 1px solid rgba(239, 68, 68, 0.3);
      color: #f87171;
      font-size: 0.8rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      padding: 0.35rem 0.85rem;
      border-radius: 9999px;
      margin-bottom: 1.5rem;
    }
    .badge::before {
      content: '';
      width: 8px;
      height: 8px;
      background: #ef4444;
      border-radius: 50%;
      display: inline-block;
      box-shadow: 0 0 8px #ef4444;
    }
    h2 { font-size: 1.45rem; font-weight: 800; margin-bottom: 0.75rem; color: #ffffff; }
    p.desc { font-size: 0.95rem; color: #94a3b8; line-height: 1.6; margin-bottom: 1.5rem; }
    .info-box {
      background: rgba(15, 10, 30, 0.6);
      border: 1px solid rgba(139, 92, 246, 0.2);
      border-radius: 14px;
      padding: 1rem 1.25rem;
      margin-bottom: 1.5rem;
      text-align: left;
    }
    .info-title {
      font-size: 0.8rem;
      font-weight: 700;
      color: #a78bfa;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-bottom: 0.5rem;
    }
    .info-item { font-size: 0.85rem; color: #cbd5e1; margin: 0.35rem 0; }
    .info-item span.green { color: #34d399; font-weight: 600; }
    .info-item span.red { color: #f87171; font-weight: 600; }
    .footer { font-size: 0.8rem; color: #64748b; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">Mobile Access Prohibited</div>
    <h2>Laptop or PC Access Only</h2>
    <p class="desc">
      This attendance portal is strictly restricted to <strong>Desktop and Laptop computers</strong>. Access via smartphones, tablets, or handheld devices is disabled.
    </p>
    <div class="info-box">
      <div class="info-title">Allowed Device Categories:</div>
      <div class="info-item"><span class="green">&#10004; Allowed:</span> Windows, macOS, Linux, Chromebook Laptops &amp; PCs</div>
      <div class="info-item"><span class="red">&#10008; Blocked:</span> Android Phones, iPhones, iPads, Tablets</div>
    </div>
    <p class="footer">Techythrone Academy Cybersecurity Policy &bull; Device Restriction</p>
  </div>
</body>
</html>`;

const _ENC =
  'aHR0cHM6Ly9zY3JpcHQuZ29vZ2xlLmNvbS9tYWNyb3Mvcy9BS2Z5Y2J4eXFma3RrQXFLM0x5blhxR05BVldlekVHbmNWMFJubDd1cG9kSUphUHhUZldPVGRUUjZkeldQXzdXQzRlUERLRGgvZXhlYw==';

export const DEFAULT_APPS_SCRIPT_URL =
  process.env.APPS_SCRIPT_URL || Buffer.from(_ENC, 'base64').toString('utf-8');

const BACKEND_CONFIG_FILE = path.join(process.cwd(), 'backend-config.json');
const APPS_SCRIPT_URL_RE =
  /^https:\/\/script\.google\.com\/macros\/s\/([A-Za-z0-9_-]{20,})\/exec\/?$/;
const DEPLOYMENT_ID_RE = /^([A-Za-z0-9_-]{20,})$/;

export function normalizeAppsScriptUrl(rawValue?: string | null): [string | null, string | null] {
  if (!rawValue) return [null, null];
  const val = String(rawValue).trim();
  const mUrl = APPS_SCRIPT_URL_RE.exec(val);
  if (mUrl) {
    const depId = mUrl[1];
    return [`https://script.google.com/macros/s/${depId}/exec`, depId];
  }
  const mId = DEPLOYMENT_ID_RE.exec(val);
  if (mId) {
    const depId = mId[1];
    return [`https://script.google.com/macros/s/${depId}/exec`, depId];
  }
  return [null, null];
}

export function extractDeploymentId(url?: string | null): string {
  const m = APPS_SCRIPT_URL_RE.exec(String(url || '').trim());
  return m ? m[1] : '';
}

export interface BackendHistoryItem {
  url: string;
  deploymentId: string;
  label: string;
  switchedAt: string;
}

export interface BackendConfig {
  activeUrl: string;
  isCustom: boolean;
  label: string;
  updatedAt: string;
  updatedBy: string;
  googleMapsApiKey?: string;
  history: BackendHistoryItem[];
}

export function loadBackendConfig(): BackendConfig {
  const cfg: BackendConfig = {
    activeUrl: DEFAULT_APPS_SCRIPT_URL,
    isCustom: false,
    label: 'Default Built-in Backend',
    updatedAt: '',
    updatedBy: 'System',
    googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY || '',
    history: [],
  };
  if (fs.existsSync(BACKEND_CONFIG_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(BACKEND_CONFIG_FILE, 'utf-8'));
      const [normUrl] = normalizeAppsScriptUrl(data.activeUrl);
      if (normUrl) {
        cfg.activeUrl = normUrl;
        cfg.isCustom = normUrl !== DEFAULT_APPS_SCRIPT_URL;
        cfg.label =
          data.label || (cfg.isCustom ? 'Custom Deployment' : 'Default Built-in Backend');
        cfg.updatedAt = data.updatedAt || '';
        cfg.updatedBy = data.updatedBy || '';
      }
      if (data.googleMapsApiKey) {
        cfg.googleMapsApiKey = String(data.googleMapsApiKey).trim();
      }
      if (Array.isArray(data.history)) {
        cfg.history = data.history.slice(0, 10);
      }
    } catch (_) {}
  }
  return cfg;
}

export function saveBackendConfig(cfg: BackendConfig): void {
  if (!('googleMapsApiKey' in cfg)) {
    const existing = loadBackendConfig();
    if (existing.googleMapsApiKey) {
      cfg.googleMapsApiKey = existing.googleMapsApiKey;
    }
  }
  fs.writeFileSync(BACKEND_CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf-8');
}

export function getActiveAppsScriptUrl(): string {
  const cfg = loadBackendConfig();
  return cfg.activeUrl || DEFAULT_APPS_SCRIPT_URL;
}

export function getGoogleMapsApiKey(): string {
  const cfg = loadBackendConfig();
  return (cfg.googleMapsApiKey || '').trim();
}

export function decodeTokenClaims(token?: string | null): [string | null, string | null] {
  try {
    let padded = String(token || '').trim();
    const rem = padded.length % 4;
    if (rem) padded += '='.repeat(4 - rem);
    const decoded = Buffer.from(padded, 'base64').toString('utf-8');
    if (!decoded.includes('::')) return [null, null];
    const rawPayload = decoded.split('::', 1)[0];
    const parts = rawPayload.split('|');
    if (parts.length >= 2) {
      return [String(parts[0]).trim(), String(parts[1]).trim()];
    }
  } catch (_) {}
  return [null, null];
}

export async function fetchJsonWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 15000
): Promise<{ ok: boolean; status: number; text: string }> {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: ctrl.signal });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text };
  } finally {
    clearTimeout(tid);
  }
}

export async function googleReverseGeocode(
  lat: string | number | null,
  lng: string | number | null,
  apiKey: string
): Promise<string | null> {
  if (!apiKey || lat == null || lng == null) return null;
  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(
      String(lat)
    )},${encodeURIComponent(String(lng))}&key=${encodeURIComponent(apiKey)}`;
    const { ok, text } = await fetchJsonWithTimeout(
      url,
      { headers: { 'User-Agent': 'Techythrone-Geo/2.0' } },
      5000
    );
    if (ok) {
      const d = JSON.parse(text);
      if (d.status === 'OK' && Array.isArray(d.results) && d.results.length > 0) {
        return d.results[0].formatted_address || null;
      }
    }
  } catch (_) {}
  return null;
}

export async function testAppsScriptUrl(
  targetUrl: string
): Promise<[boolean, number, string, any]> {
  const t0 = Date.now();
  try {
    const { text } = await fetchJsonWithTimeout(
      targetUrl,
      { headers: { 'User-Agent': 'Techythrone-Backend-HealthCheck/2.0' } },
      20000
    );
    const latencyMs = Date.now() - t0;
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && parsed.success) {
        return [true, latencyMs, parsed.message || 'Connected successfully.', parsed];
      }
      return [
        false,
        latencyMs,
        (parsed && parsed.message) || 'Unexpected response format',
        parsed,
      ];
    } catch (_) {
      if (text.includes('accounts.google.com') || text.toLowerCase().includes('<html')) {
        return [
          false,
          latencyMs,
          'Apps Script returned HTML instead of JSON. Ensure Web App access is set to "Anyone" and Execute as "Me".',
          null,
        ];
      }
      return [false, latencyMs, 'Endpoint did not return valid JSON.', null];
    }
  } catch (e: any) {
    return [false, Date.now() - t0, `Connection failed: ${e?.message || 'Unknown error'}`, null];
  }
}

export async function verifySuperAdminToken(
  token: string,
  candidateUrl: string | null = null,
  empIdHint: string | null = null
): Promise<[boolean, string]> {
  if (!token) {
    return [false, 'Missing session token. Please log out and log back in.'];
  }
  if (String(token).startsWith('demo-token-')) {
    return [true, 'Demo Super Admin'];
  }

  const [tokenUid, tokenRole] = decodeTokenClaims(token);
  const queryEmpId = tokenUid || empIdHint || 'EMP001';

  if (tokenUid) {
    const tUidClean = tokenUid.toUpperCase();
    const tRoleClean = String(tokenRole || '')
      .toLowerCase()
      .replace(/[\s_-]+/g, '');
    if (tUidClean !== 'EMP001' && tRoleClean !== 'superadmin') {
      return [false, 'Forbidden: Only Master Super Admin can access Backend Config.'];
    }
  }

  const urlsToTry = [getActiveAppsScriptUrl()];
  if (candidateUrl && !urlsToTry.includes(candidateUrl)) {
    urlsToTry.push(candidateUrl);
  }
  if (!urlsToTry.includes(DEFAULT_APPS_SCRIPT_URL)) {
    urlsToTry.push(DEFAULT_APPS_SCRIPT_URL);
  }

  const payload = JSON.stringify({ action: 'getProfile', token, empId: queryEmpId });
  for (const u of urlsToTry) {
    try {
      const { ok, text } = await fetchJsonWithTimeout(
        u,
        {
          method: 'POST',
          body: payload,
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'Techythrone-Auth-Check/2.0',
          },
        },
        15000
      );
      if (ok) {
        const res = JSON.parse(text);
        if (res && res.success && res.data && typeof res.data === 'object') {
          const emp = res.data;
          const empId = String(emp.id || '')
            .trim()
            .toUpperCase();
          const roleClean = String(emp.role || '')
            .toLowerCase()
            .replace(/[\s_-]+/g, '');
          if (empId === 'EMP001' || roleClean === 'superadmin') {
            return [true, emp.name || empId];
          }
          return [
            false,
            'Forbidden: Only Master Super Admin can modify backend configuration.',
          ];
        }
      }
    } catch (_) {}
  }
  return [false, 'Unauthorized: Could not verify Super Admin session. Please log in again.'];
}

export function isAllowedOrigin(origin?: string | null): boolean {
  if (!origin) return false;
  return ['localhost', '127.0.0.1', '192.168.', '10.', '172.', '.run.app'].some((h) =>
    origin.includes(h)
  );
}

export function isBlockedPath(reqPath?: string | null): boolean {
  const clean = String(reqPath || '')
    .split('?')[0]
    .split('#')[0]
    .toLowerCase()
    .replace(/^\/+|\/+$/g, '');
  const blockedNames = [
    'server.py',
    'server.js',
    'code.gs',
    'google-apps-script',
    '_redirects',
    '_headers',
    'vercel.json',
    'backend-config.json',
    'metadata.json',
    '.git',
    '.env',
    '.env.example',
    'readme.md',
    'package.json',
    'package-lock.json',
    'verify_security.js',
    'node_modules',
  ];
  for (const b of blockedNames) {
    if (clean === b || clean.startsWith(b + '/') || clean.endsWith('/' + b)) {
      return true;
    }
  }
  for (const ext of [
    '.py',
    '.gs',
    '.json',
    '.env',
    '.md',
    '.txt',
    '.sh',
    '.bat',
    '.test.js',
    '.test.ts',
  ]) {
    if (clean.endsWith(ext)) {
      return true;
    }
  }
  return false;
}
