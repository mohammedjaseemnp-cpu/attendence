import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request as ExpressRequest, type Response as ExpressResponse } from 'express';

import * as apiRoot from './app/api/route.ts';
import * as checkInRoute from './app/api/attendance/check-in/route.ts';
import * as checkOutRoute from './app/api/attendance/check-out/route.ts';
import * as backendConfigRoute from './app/api/backend-config/route.ts';
import * as geolocationRoute from './app/api/geolocation/route.ts';
import * as mapsConfigRoute from './app/api/maps-config/route.ts';
import * as placeSearchRoute from './app/api/place-search/route.ts';
import * as reverseGeocodeRoute from './app/api/reverse-geocode/route.ts';
import { checkBurstRateLimit, extractClientIp } from './lib/rateLimit.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const distDir = path.resolve(__dirname, 'dist');
const isTsxRuntime =
  process.execArgv.some((arg) => arg.includes('tsx')) ||
  (process.argv[0] || '').includes('tsx');
const isDev =
  process.env.NODE_ENV === 'development' ||
  (process.env.NODE_ENV !== 'production' && isTsxRuntime);

type WebHandler = (req: Request) => Promise<Response>;

function readRawBody(req: ExpressRequest, limitBytes = 9 * 1024 * 1024): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      total += chunk.length;
      if (total > limitBytes) {
        settled = true;
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!settled) {
        settled = true;
        resolve(Buffer.concat(chunks));
      }
    });
    req.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
  });
}

function adaptWebHandler(handler: WebHandler) {
  return async (req: ExpressRequest, res: ExpressResponse) => {
    try {
      const protocol = req.protocol || 'http';
      const host = req.get('host') || `localhost:${PORT}`;
      const fullUrl = `${protocol}://${host}${req.originalUrl}`;

      const headers = new Headers();
      for (const [key, val] of Object.entries(req.headers)) {
        if (key.toLowerCase() === 'x-techy-client-ip') continue;
        if (typeof val === 'string') {
          headers.set(key, val);
        } else if (Array.isArray(val)) {
          headers.set(key, val.join(', '));
        }
      }
      const trustedIp = extractClientIp(req.headers as Record<string, string | string[] | undefined>, req.ip);
      headers.set('x-techy-client-ip', trustedIp);

      const method = req.method.toUpperCase();
      let body: BodyInit | undefined;
      if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
        const raw = await readRawBody(req);
        if (raw.length > 0) {
          body = new Uint8Array(raw);
        }
      }

      const webReq = new Request(fullUrl, { method, headers, body });
      const webRes = await handler(webReq);

      res.status(webRes.status);
      webRes.headers.forEach((value, key) => {
        res.setHeader(key, value);
      });

      const arrayBuf = await webRes.arrayBuffer();
      if (arrayBuf.byteLength > 0) {
        res.send(Buffer.from(arrayBuf));
      } else {
        res.end();
      }
    } catch (err: any) {
      if (err?.message === 'PAYLOAD_TOO_LARGE') {
        res.status(413).json({
          success: false,
          message: 'Payload Too Large: Maximum 8MB allowed.',
        });
        return;
      }
      res.status(500).json({
        success: false,
        message: 'Internal server error.',
      });
    }
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security & Permissions headers on all responses
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Permissions-Policy', 'geolocation=*, camera=*');
    next();
  });

  // Serve /favicon.ico cleanly so browsers never log a 404 console error
  app.get('/favicon.ico', (_req, res) => {
    const iconCandidates = [
      path.resolve(__dirname, 'public', 'assets', 'logo.png'),
      path.join(distDir, 'assets', 'logo.png'),
    ];
    for (const iconPath of iconCandidates) {
      if (fs.existsSync(iconPath)) {
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.sendFile(iconPath);
        return;
      }
    }
    res.status(204).end();
  });

  // Legacy route redirects matching previous rewrites (Express 5 compatible)
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    const p = req.path;
    if (p === '/index.html') return res.redirect(302, '/');
    if (p === '/admin/departments.html' || p === '/admin/employees.html') {
      return res.redirect(302, '/admin/users');
    }
    const adminHtml = /^\/admin\/([^/]+)\.html$/.exec(p);
    if (adminHtml) return res.redirect(302, `/admin/${adminHtml[1]}`);
    const studentHtml = /^\/student\/([^/]+)\.html$/.exec(p);
    if (studentHtml) return res.redirect(302, `/student/${studentHtml[1]}`);
    return next();
  });

  // Universal anti-flood burst protection for all /api/* routes before reading bodies
  app.use('/api', (req, res, next) => {
    if (req.method === 'OPTIONS') return next();
    // /api POST, /api/attendance/check-in, and /api/attendance/check-out run granular action-aware burst checks inside their handlers
    const p = req.path || '/';
    if (
      (req.method === 'POST' && (p === '/' || p === '' || p === '/attendance/check-in' || p === '/attendance/check-out'))
    ) {
      return next();
    }
    const clientIp = extractClientIp(req.headers as Record<string, string | string[] | undefined>, req.ip);
    const category = req.method === 'GET' || req.method === 'HEAD' ? 'read' : 'write';
    const check = checkBurstRateLimit(clientIp, category);
    res.setHeader('X-RateLimit-Limit', String(check.limit));
    res.setHeader('X-RateLimit-Remaining', String(check.remaining));
    res.setHeader('X-RateLimit-Reset', check.resetAt);
    if (!check.allowed) {
      res.setHeader('Retry-After', String(check.retryAfterSeconds));
      res.status(429).json({
        success: false,
        statusCode: 429,
        errorCode: 'RATE_LIMITED',
        message: check.message,
        data: {
          rateLimited: true,
          scope: check.scope,
          limit: check.limit,
          used: check.used,
          remaining: 0,
          resetAt: check.resetAt,
          retryAfterSeconds: check.retryAfterSeconds,
          waitLabel: check.waitLabel,
        },
      });
      return;
    }
    return next();
  });

  // API Endpoints
  app.get('/api', adaptWebHandler(() => apiRoot.GET()));
  app.post('/api', adaptWebHandler(apiRoot.POST));
  app.put('/api', adaptWebHandler(() => apiRoot.PUT()));
  app.patch('/api', adaptWebHandler(() => apiRoot.PATCH()));
  app.delete('/api', adaptWebHandler(() => apiRoot.DELETE()));
  app.options('/api', adaptWebHandler(() => apiRoot.OPTIONS()));

  app.post('/api/attendance/check-in', adaptWebHandler(checkInRoute.POST));
  app.post('/api/attendance/check-out', adaptWebHandler(checkOutRoute.POST));

  app.get('/api/backend-config', adaptWebHandler(backendConfigRoute.GET));
  app.post('/api/backend-config', adaptWebHandler(backendConfigRoute.POST));

  app.get('/api/geolocation', adaptWebHandler(() => geolocationRoute.GET()));
  app.get('/api/my-location', adaptWebHandler(() => geolocationRoute.GET()));

  app.post('/api/maps-config', adaptWebHandler(mapsConfigRoute.POST));
  app.get('/api/place-search', adaptWebHandler(placeSearchRoute.GET));
  app.get('/api/reverse-geocode', adaptWebHandler(reverseGeocodeRoute.GET));

  // Return clean JSON 404 for unknown /api/* routes in both dev and production
  app.use('/api', (_req, res) => {
    res.status(404).json({ success: false, message: 'API route not found.' });
  });

  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir, { index: false }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        next();
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT} (${isDev ? 'development' : 'production'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
