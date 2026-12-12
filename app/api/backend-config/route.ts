import fs from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import {
  DEFAULT_APPS_SCRIPT_URL,
  extractDeploymentId,
  extractRequestToken,
  loadBackendConfig,
  normalizeAppsScriptUrl,
  saveBackendConfig,
  testAppsScriptUrl,
  verifySuperAdminToken,
} from '@/lib/backend';

function readCodeGsFile(): { code: string; lineCount: number } {
  try {
    const filePath = path.join(process.cwd(), 'google-apps-script', 'Code.gs');
    const code = fs.readFileSync(filePath, 'utf-8');
    const lineCount = code.split('\n').length;
    return { code, lineCount };
  } catch (err: any) {
    return { code: '// Error reading Code.gs: ' + (err?.message || 'File not found'), lineCount: 1 };
  }
}

export async function GET(req: NextRequest) {
  const token = extractRequestToken(req.headers.get('authorization'));
  const [isOk, authMsg, authStatus] = await verifySuperAdminToken(token);
  if (!isOk) {
    return NextResponse.json(
      { success: false, statusCode: authStatus, message: authMsg },
      { status: authStatus, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  const { code, lineCount } = readCodeGsFile();
  return NextResponse.json(
    {
      success: true,
      data: { code, lineCount },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  let body: any = {};
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, 'utf-8') > 65536) {
      return NextResponse.json({ success: false, message: 'Payload too large.' }, { status: 413 });
    }
    body = raw ? JSON.parse(raw) : {};
  } catch (_) {
    return NextResponse.json({ success: false, message: 'Invalid JSON payload.' }, { status: 400 });
  }

  const action = String(body.action || 'get').trim();
  const token = extractRequestToken(req.headers.get('authorization'), body.token);
  const candidateRaw = body.url || body.deploymentId || '';
  const [normCandidate] = normalizeAppsScriptUrl(candidateRaw);

  // Enforce verified Super Admin session for EVERY action, including getCodeGs
  const [isOk, authMsg, authStatus] = await verifySuperAdminToken(
    token,
    action === 'save' ? normCandidate : null
  );
  if (!isOk) {
    return NextResponse.json(
      { success: false, statusCode: authStatus, message: authMsg },
      { status: authStatus, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (action === 'getCodeGs') {
    const { code, lineCount } = readCodeGsFile();
    return NextResponse.json(
      {
        success: true,
        data: { code, lineCount },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const cfg = loadBackendConfig();

  if (action === 'get') {
    const activeUrl = cfg.activeUrl || DEFAULT_APPS_SCRIPT_URL;
    const [ok, latencyMs, healthMsg] = await testAppsScriptUrl(activeUrl);
    return NextResponse.json({
      success: true,
      data: {
        activeUrl,
        deploymentId: extractDeploymentId(activeUrl),
        defaultDeploymentId: extractDeploymentId(DEFAULT_APPS_SCRIPT_URL),
        isCustom: Boolean(cfg.isCustom),
        label: cfg.label || '',
        updatedAt: cfg.updatedAt || '',
        updatedBy: cfg.updatedBy || '',
        history: cfg.history || [],
        health: {
          connected: ok,
          latencyMs,
          message: healthMsg,
        },
      },
    });
  }

  if (action === 'test') {
    if (!normCandidate) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Invalid format. Enter a valid Apps Script Deployment ID (AKfycb...) or full https://script.google.com/macros/s/.../exec URL.',
        },
        { status: 400 }
      );
    }
    const [ok, latencyMs, msg, details] = await testAppsScriptUrl(normCandidate);
    return NextResponse.json({
      success: ok,
      message: msg,
      data: {
        url: normCandidate,
        deploymentId: extractDeploymentId(normCandidate),
        latencyMs,
        details,
      },
    });
  }

  if (action === 'save') {
    if (!normCandidate) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Invalid Apps Script Deployment ID or Web App URL. Only https://script.google.com/macros/s/.../exec URLs are allowed.',
        },
        { status: 400 }
      );
    }
    if (!body.force) {
      const [ok, , msg] = await testAppsScriptUrl(normCandidate);
      if (!ok) {
        return NextResponse.json(
          {
            success: false,
            message: `Connection check failed (${msg}). Fix deployment access or use Test Connection first.`,
          },
          { status: 400 }
        );
      }
    }

    const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
    const prevUrl = cfg.activeUrl || DEFAULT_APPS_SCRIPT_URL;
    let history = Array.isArray(cfg.history) ? [...cfg.history] : [];
    if (prevUrl && prevUrl !== normCandidate) {
      history.unshift({
        url: prevUrl,
        deploymentId: extractDeploymentId(prevUrl),
        label: cfg.label || 'Previous Backend',
        switchedAt: nowIso,
      });
      const seen = new Set<string>();
      history = history
        .filter((h) => {
          if (!h.url || seen.has(h.url)) return false;
          seen.add(h.url);
          return true;
        })
        .slice(0, 10);
    }

    const newCfg = {
      activeUrl: normCandidate,
      isCustom: normCandidate !== DEFAULT_APPS_SCRIPT_URL,
      label: String(body.label || 'Custom Apps Script Deployment')
        .trim()
        .slice(0, 80),
      updatedAt: nowIso,
      updatedBy: authMsg,
      history,
    };
    saveBackendConfig(newCfg);
    return NextResponse.json({
      success: true,
      message:
        'Backend switched successfully! All requests now route to the new Apps Script deployment.',
      data: newCfg,
    });
  }

  if (action === 'reset') {
    const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
    const prevUrl = cfg.activeUrl;
    let history = Array.isArray(cfg.history) ? [...cfg.history] : [];
    if (prevUrl && prevUrl !== DEFAULT_APPS_SCRIPT_URL) {
      history.unshift({
        url: prevUrl,
        deploymentId: extractDeploymentId(prevUrl),
        label: cfg.label || 'Previous Custom Backend',
        switchedAt: nowIso,
      });
      history = history.slice(0, 10);
    }

    const newCfg = {
      activeUrl: DEFAULT_APPS_SCRIPT_URL,
      isCustom: false,
      label: 'Default Built-in Backend',
      updatedAt: nowIso,
      updatedBy: authMsg,
      history,
    };
    saveBackendConfig(newCfg);
    return NextResponse.json({
      success: true,
      message: 'Backend restored to default built-in deployment.',
      data: newCfg,
    });
  }

  return NextResponse.json(
    { success: false, message: 'Unsupported backend-config action.' },
    { status: 400 }
  );
}
