import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';

import {
  BURST_LIMITS,
  DAILY_FORM_LIMIT,
  buildRateLimitResponse,
  checkBurstRateLimit,
  checkDailyFormLimit,
  clearDailyFailedLogins,
  extractClientIp,
  recordDailyFormSubmission,
  resetRateLimitStoresForTest,
  resolveBurstCategory,
  resolveDailyFormKeyForAction,
} from './rateLimit';
import * as apiProxyRoute from '../app/api/route';

// ============================================================
// Helper: Signed test bearer token (mirrors server token shape)
// ============================================================
function makeSignedTestToken(empId: string, role: string): string {
  const raw = `${empId}|${role}|${Date.now() + 3600_000}::testsig`;
  return Buffer.from(raw, 'utf-8').toString('base64');
}

// ============================================================
// SUITE 1: Core Rate Limit Engine (/lib/rateLimit.ts)
// ============================================================

test('rateLimit: universal burst limiter blocks flood and sets HTTP 429 + Retry-After headers', async () => {
  resetRateLimitStoresForTest();
  const ip = '203.0.113.10';
  const now = Date.now();

  for (let i = 0; i < BURST_LIMITS.login.max; i++) {
    const res = checkBurstRateLimit(ip, 'login', now + i);
    assert.equal(res.allowed, true, `Request ${i + 1} should be allowed`);
  }

  const blocked = checkBurstRateLimit(ip, 'login', now + 500);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.scope, 'burst');
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSeconds >= 1);

  const httpRes = buildRateLimitResponse(blocked);
  assert.equal(httpRes.status, 429);
  assert.ok(Number(httpRes.headers.get('Retry-After')) >= 1);
  assert.equal(httpRes.headers.get('X-RateLimit-Limit'), String(BURST_LIMITS.login.max));
  assert.equal(httpRes.headers.get('X-RateLimit-Remaining'), '0');
  assert.ok(httpRes.headers.get('X-RateLimit-Reset'));

  const body = await httpRes.json();
  assert.equal(body.success, false);
  assert.equal(body.errorCode, 'RATE_LIMITED');
  assert.equal(body.data.rateLimited, true);
  assert.equal(body.data.scope, 'burst');

  // After sliding window expires (61s later), requests are allowed again
  const afterWindow = checkBurstRateLimit(ip, 'login', now + 61_000);
  assert.equal(afterWindow.allowed, true);
});

test('rateLimit: daily 3/day form quota blocks 4th submission and resets next calendar day', () => {
  resetRateLimitStoresForTest();
  const day1 = new Date('2026-08-10T14:30:00.000Z').getTime();
  const day2 = new Date('2026-08-11T00:05:00.000Z').getTime();

  for (let i = 0; i < DAILY_FORM_LIMIT; i++) {
    const check = checkDailyFormLimit('submitLeave', 'EMP009', '198.51.100.7', day1);
    assert.equal(check.allowed, true);
    recordDailyFormSubmission('submitLeave', 'EMP009', '198.51.100.7', day1);
  }

  const blocked = checkDailyFormLimit('submitLeave', 'EMP009', '198.51.100.7', day1);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.used, 3);
  assert.equal(blocked.remaining, 0);
  assert.match(blocked.message, /3\/3/);
  assert.match(blocked.message, /12:00 AM/);

  // Different user on same day is unaffected
  const otherUser = checkDailyFormLimit('submitLeave', 'EMP010', '198.51.100.7', day1);
  assert.equal(otherUser.allowed, true);

  // Next calendar day resets automatically
  const nextDay = checkDailyFormLimit('submitLeave', 'EMP009', '198.51.100.7', day2);
  assert.equal(nextDay.allowed, true);
  assert.equal(nextDay.used, 0);
});

test('rateLimit: daily login failures isolate strictly per email on the same laptop/IP and clear cleanly on success', () => {
  resetRateLimitStoresForTest();
  const now = Date.now();
  const sharedLaptopIp = '198.51.100.99';

  for (let i = 0; i < DAILY_FORM_LIMIT; i++) {
    recordDailyFormSubmission('login', 'trainee@example.com', sharedLaptopIp, now);
  }

  // Locked email stays blocked regardless of IP
  assert.equal(checkDailyFormLimit('login', 'trainee@example.com', '198.51.100.55', now).allowed, false);
  // Another user on the EXACT SAME laptop/browser/IP (or local-client fallback) must NOT be locked out
  assert.equal(checkDailyFormLimit('login', 'other@example.com', sharedLaptopIp, now).allowed, true);
  assert.equal(checkDailyFormLimit('login', 'third@example.com', 'local-client', now).allowed, true);

  clearDailyFailedLogins('trainee@example.com', sharedLaptopIp);
  assert.equal(checkDailyFormLimit('login', 'trainee@example.com', sharedLaptopIp, now).allowed, true);
});

test('rateLimit: resolves 3/day scope for user forms and exempts Admins/Super Admins on management forms', () => {
  // User forms always have 3/day cap
  assert.equal(resolveDailyFormKeyForAction('login', 'trainee', 'EMP009'), 'login');
  assert.equal(resolveDailyFormKeyForAction('submitLeave', 'trainee', 'EMP009'), 'submitLeave');
  assert.equal(resolveDailyFormKeyForAction('submitLeave', 'admin', 'EMP002'), 'submitLeave');
  assert.equal(resolveDailyFormKeyForAction('changePassword', 'trainee', 'EMP009'), 'changePassword');
  assert.equal(resolveDailyFormKeyForAction('changePassword', 'superadmin', 'EMP001'), 'changePassword');

  // Non-admins are capped at 3/day on profile updates and task updates
  assert.equal(resolveDailyFormKeyForAction('updateEmployee', 'trainee', 'EMP009'), 'profileUpdate');
  assert.equal(resolveDailyFormKeyForAction('updateTaskStatus', 'trainee', 'EMP009'), 'taskUpdate');
  assert.equal(resolveDailyFormKeyForAction('updateTaskStatus', 'instructor', 'EMP005'), 'taskUpdate');

  // Admins & Super Admins are EXEMPT from 3/day cap on management forms
  assert.equal(resolveDailyFormKeyForAction('updateEmployee', 'admin', 'EMP002'), null);
  assert.equal(resolveDailyFormKeyForAction('updateEmployee', 'superadmin', 'EMP001'), null);
  assert.equal(resolveDailyFormKeyForAction('updateTaskStatus', 'admin', 'EMP002'), null);
  assert.equal(resolveDailyFormKeyForAction('updateTaskStatus', 'superadmin', 'EMP001'), null);
  assert.equal(resolveDailyFormKeyForAction('addEmployee', 'superadmin', 'EMP001'), null);
  assert.equal(resolveDailyFormKeyForAction('createTask', 'admin', 'EMP002'), null);
  assert.equal(resolveDailyFormKeyForAction('addAsset', 'admin', 'EMP002'), null);
  assert.equal(resolveDailyFormKeyForAction('addBranch', 'superadmin', 'EMP001'), null);
  assert.equal(resolveDailyFormKeyForAction('createRole', 'superadmin', 'EMP001'), null);
  assert.equal(resolveDailyFormKeyForAction('updateSettings', 'superadmin', 'EMP001'), null);

  // Burst category classification
  assert.equal(resolveBurstCategory('POST', '/api', 'login'), 'login');
  assert.equal(resolveBurstCategory('POST', '/api', 'getEmployees'), 'read');
  assert.equal(resolveBurstCategory('POST', '/api', 'submitLeave'), 'write');
  assert.equal(resolveBurstCategory('GET', '/api/health'), 'read');

  // IP extraction prefers trusted internal header
  const ip = extractClientIp({
    'x-techy-client-ip': '192.0.2.44',
    'x-forwarded-for': '198.51.100.1, 10.0.0.1',
  });
  assert.equal(ip, '192.0.2.44');
});

// ============================================================
// SUITE 2: API Proxy Route (/app/api/route.ts)
// ============================================================

test('POST /api: enforces 3/day failed logins and blocks 4th with HTTP 429 before upstream', async () => {
  resetRateLimitStoresForTest();
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;

  globalThis.fetch = (async () => {
    upstreamCalls += 1;
    return new Response(
      JSON.stringify({ success: false, statusCode: 401, message: 'Invalid email or password.' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const ip = '198.51.100.21';
    for (let i = 1; i <= 3; i++) {
      const req = new Request('http://localhost:3000/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-techy-client-ip': ip },
        body: JSON.stringify({
          action: 'login',
          data: { email: 'victim@techythrone.com', password: 'WrongPassword1' },
        }),
      });
      const res = await apiProxyRoute.POST(req);
      const body = await res.json();
      assert.equal(body.success, false);
      if (i === 3) {
        assert.ok(body.rateLimit?.rateLimited, '3rd failure should attach rateLimit metadata');
        assert.ok(body.rateLimit?.resetAt);
      }
    }
    assert.equal(upstreamCalls, 3);

    // 4th attempt must be blocked locally with HTTP 429 and zero upstream call
    const req4 = new Request('http://localhost:3000/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-techy-client-ip': ip },
      body: JSON.stringify({
        action: 'login',
        data: { email: 'victim@techythrone.com', password: 'WrongPassword1' },
      }),
    });
    const res4 = await apiProxyRoute.POST(req4);
    assert.equal(res4.status, 429);
    assert.equal(upstreamCalls, 3, '4th attempt must not reach upstream Apps Script');
    const body4 = await res4.json();
    assert.equal(body4.errorCode, 'RATE_LIMITED');
    assert.equal(body4.data.formKey, 'login');
    assert.ok(body4.data.resetAt);

    // Another user logging in from the EXACT SAME IP/laptop must NOT be blocked
    const statusOtherReq = new Request('http://localhost:3000/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-techy-client-ip': ip },
      body: JSON.stringify({
        action: 'checkFormRateLimitStatus',
        data: { formKey: 'login', subjectKey: 'coworker@techythrone.com' },
      }),
    });
    const statusOtherRes = await apiProxyRoute.POST(statusOtherReq);
    assert.equal(statusOtherRes.status, 200);
    const statusOtherBody = await statusOtherRes.json();
    assert.equal(statusOtherBody.data.locked, false, 'Coworker on same laptop/IP must remain unlocked');

    const otherLoginReq = new Request('http://localhost:3000/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-techy-client-ip': ip },
      body: JSON.stringify({
        action: 'login',
        data: { email: 'coworker@techythrone.com', password: 'WrongPassword1' },
      }),
    });
    const otherLoginRes = await apiProxyRoute.POST(otherLoginReq);
    assert.equal(otherLoginRes.status, 401, 'Coworker attempt must reach auth check instead of hitting 429 from User A');
    assert.equal(upstreamCalls, 5);
  } finally {
    globalThis.fetch = originalFetch;
    resetRateLimitStoresForTest();
  }
});

test('POST /api: enforces 3/day on submitLeave and exempts Admins on management updateTaskStatus', async () => {
  resetRateLimitStoresForTest();
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;

  globalThis.fetch = (async () => {
    upstreamCalls += 1;
    return new Response(
      JSON.stringify({ success: true, data: { ok: true } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const traineeToken = makeSignedTestToken('EMP009', 'trainee');
    const adminToken = makeSignedTestToken('EMP001', 'superadmin');

    // Trainee submits leave 3 times → succeeds, 4th → HTTP 429
    for (let i = 1; i <= 3; i++) {
      const req = new Request('http://localhost:3000/api', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${traineeToken}`,
          'x-techy-client-ip': '203.0.113.31',
        },
        body: JSON.stringify({
          action: 'submitLeave',
          data: { date: '2026-09-15', reason: `Medical appointment ${i}` },
        }),
      });
      const res = await apiProxyRoute.POST(req);
      assert.equal(res.status, 200);
    }

    const req4 = new Request('http://localhost:3000/api', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${traineeToken}`,
        'x-techy-client-ip': '203.0.113.31',
      },
      body: JSON.stringify({
        action: 'submitLeave',
        data: { date: '2026-09-16', reason: 'Fourth leave request today' },
      }),
    });
    const res4 = await apiProxyRoute.POST(req4);
    assert.equal(res4.status, 429);
    const body4 = await res4.json();
    assert.equal(body4.errorCode, 'RATE_LIMITED');
    assert.equal(body4.data.formKey, 'submitLeave');

    // Second trainee on the EXACT SAME IP/laptop can still submit leave (not affected by EMP009's 3/3 lock)
    const trainee2Token = makeSignedTestToken('EMP010', 'trainee');
    const otherLeaveReq = new Request('http://localhost:3000/api', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${trainee2Token}`,
        'x-techy-client-ip': '203.0.113.31',
      },
      body: JSON.stringify({
        action: 'submitLeave',
        data: { date: '2026-09-16', reason: 'Trainee 2 first leave request' },
      }),
    });
    const otherLeaveRes = await apiProxyRoute.POST(otherLeaveReq);
    assert.equal(otherLeaveRes.status, 200, 'Second user on same IP must keep their own 3/day quota');

    // Admin updates task status 5 times in a row → exempt from 3/day cap!
    const callsBeforeAdmin = upstreamCalls;
    for (let i = 1; i <= 5; i++) {
      const adminReq = new Request('http://localhost:3000/api', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'x-techy-client-ip': '203.0.113.32',
        },
        body: JSON.stringify({
          action: 'updateTaskStatus',
          data: { taskId: `TSK00${i}`, status: 'in_progress', progress: 50, adminReply: 'Keep going' },
        }),
      });
      const adminRes = await apiProxyRoute.POST(adminReq);
      assert.equal(adminRes.status, 200, `Admin management call ${i} should not hit 3/day cap`);
    }
    assert.equal(upstreamCalls - callsBeforeAdmin, 5);
  } finally {
    globalThis.fetch = originalFetch;
    resetRateLimitStoresForTest();
  }
});

// ============================================================
// SUITE 3: Google Apps Script Backend (/google-apps-script/Code.gs)
// ============================================================

class MockRange {
  private sheet: MockSheet;
  private row: number;
  private col: number;
  private numRows: number;
  private numCols: number;

  constructor(sheet: MockSheet, row: number, col: number, numRows = 1, numCols = 1) {
    this.sheet = sheet;
    this.row = row;
    this.col = col;
    this.numRows = numRows;
    this.numCols = numCols;
  }
  getValue() {
    const r = this.sheet.rows[this.row - 1];
    return r ? (r[this.col - 1] ?? '') : '';
  }
  getValues() {
    const out: any[][] = [];
    for (let r = 0; r < this.numRows; r++) {
      const rowData = this.sheet.rows[this.row - 1 + r] || [];
      const slice: any[] = [];
      for (let c = 0; c < this.numCols; c++) slice.push(rowData[this.col - 1 + c] ?? '');
      out.push(slice);
    }
    return out;
  }
  setValue(val: any) {
    while (this.sheet.rows.length < this.row) this.sheet.rows.push([]);
    const r = this.sheet.rows[this.row - 1];
    while (r.length < this.col) r.push('');
    r[this.col - 1] = val;
    return this;
  }
  setValues(vals: any[][]) {
    for (let r = 0; r < vals.length; r++) {
      while (this.sheet.rows.length < this.row + r) this.sheet.rows.push([]);
      const rowRef = this.sheet.rows[this.row - 1 + r];
      for (let c = 0; c < vals[r].length; c++) {
        while (rowRef.length < this.col + c) rowRef.push('');
        rowRef[this.col - 1 + c] = vals[r][c];
      }
    }
    return this;
  }
  setFontWeight() { return this; }
  setBackground() { return this; }
  setFontColor() { return this; }
  setFrozenRows() { return this; }
  autoResizeColumns() { return this; }
}

class MockSheet {
  name: string;
  rows: any[][] = [];
  constructor(name: string) { this.name = name; }
  getName() { return this.name; }
  getLastRow() { return this.rows.length; }
  getLastColumn() { return this.rows.reduce((max, r) => Math.max(max, r.length), 0); }
  getDataRange() { return new MockRange(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
  getRange(row: number, col: number, numRows = 1, numCols = 1) { return new MockRange(this, row, col, numRows, numCols); }
  appendRow(arr: any[]) { this.rows.push([...arr]); }
  deleteRow(rowNum: number) { if (rowNum >= 1 && rowNum <= this.rows.length) this.rows.splice(rowNum - 1, 1); }
  setFrozenRows() {}
  autoResizeColumns() {}
}

function createGasHarness() {
  const code = fs.readFileSync('./google-apps-script/Code.gs', 'utf-8');
  const sheets = new Map<string, MockSheet>();
  const cacheStore = new Map<string, string>();
  const propsStore: Record<string, string> = {
    SPREADSHEET_ID: 'TEST_SHEET_ID',
    SERVER_SECRET: 'Test_RateLimit_Secret_2026',
    SYSTEM_SALT: 'Test_RateLimit_Salt_2026',
  };

  const mockSpreadsheet = {
    getSheetByName(name: string) { return sheets.get(name) || null; },
    insertSheet(name: string) {
      const s = new MockSheet(name);
      sheets.set(name, s);
      return s;
    },
    getSpreadsheetTimeZone() { return 'UTC'; },
  };

  const sandbox: any = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    SpreadsheetApp: {
      openById: () => mockSpreadsheet,
      getActiveSpreadsheet: () => mockSpreadsheet,
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => propsStore[k] ?? null,
        setProperty: (k: string, v: string) => { propsStore[k] = String(v); },
        deleteProperty: (k: string) => { delete propsStore[k]; },
        getProperties: () => ({ ...propsStore }),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k: string) => cacheStore.get(k) ?? null,
        put: (k: string, v: string) => { cacheStore.set(k, String(v)); },
        remove: (k: string) => { cacheStore.delete(k); },
      }),
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        waitLock: () => {},
        releaseLock: () => {},
      }),
    },
    Session: { getScriptTimeZone: () => 'UTC' },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt: string) => ({
        _text: txt,
        setMimeType() { return this; },
        getContent() { return this._text; },
      }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (_alg: string, input: string) => Array.from(crypto.createHash('sha256').update(input, 'utf8').digest()),
      computeHmacSha256Signature: (input: string, key: string) =>
        Array.from(crypto.createHmac('sha256', key).update(input, 'utf8').digest()),
      base64Encode: (data: any) =>
        typeof data === 'string' ? Buffer.from(data, 'utf8').toString('base64') : Buffer.from(data).toString('base64'),
      base64EncodeWebSafe: (data: any) =>
        (typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data))
          .toString('base64')
          .replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/=+$/, ''),
      base64Decode: (str: string) => Array.from(Buffer.from(str, 'base64')),
      base64DecodeWebSafe: (str: string) => {
        const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
        return Array.from(Buffer.from(padded, 'base64'));
      },
      newBlob: (bytes: number[]) => ({ getDataAsString: () => Buffer.from(bytes).toString('utf8') }),
      formatDate: (date: Date, _tz: string, fmt: string) => {
        const d = new Date(date);
        const pad = (n: number) => String(n).padStart(2, '0');
        if (fmt === 'yyyy-MM-dd') return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
        if (fmt === 'yyyyMMdd') return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
        if (fmt === 'HH:mm:ss') return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
        return d.toISOString();
      },
    },
  };

  const ctx = vm.createContext(sandbox);
  vm.runInContext(code, ctx);
  ctx.setupSheets();

  // Seed deterministic Employees using exact setupSheets() headers
  const empSheet = mockSpreadsheet.getSheetByName('Employees')!;
  const empHeaders = empSheet.rows[0];
  const makeEmpRow = (obj: Record<string, any>) => empHeaders.map((h) => (h in obj ? obj[h] : ''));
  empSheet.rows = [empHeaders];
  empSheet.appendRow(makeEmpRow({
    id: 'EMP001',
    name: 'Super Admin',
    email: 'admin@techythrone.com',
    password: ctx.hashPassword('AdminPass123'),
    role: 'superadmin',
    department: 'Management',
    status: 'active',
    phone: '9999999999',
    branch: 'Main Campus',
    workMode: 'onsite',
    joiningDate: '2026-01-01',
    allowMultipleLogin: true,
    leaderId: '',
    maxDailyLogins: 0,
  }));
  empSheet.appendRow(makeEmpRow({
    id: 'EMP009',
    name: 'Trainee One',
    email: 'trainee@techythrone.com',
    password: ctx.hashPassword('TraineePass123'),
    role: 'trainee',
    department: 'Design',
    status: 'active',
    phone: '8888888888',
    branch: 'Main Campus',
    workMode: 'intern',
    joiningDate: '2026-01-01',
    allowMultipleLogin: false,
    leaderId: 'EMP001',
    maxDailyLogins: 0,
  }));
  empSheet.appendRow(makeEmpRow({
    id: 'EMP010',
    name: 'Trainee Two',
    email: 'trainee2@techythrone.com',
    password: ctx.hashPassword('TraineeTwo123'),
    role: 'trainee',
    department: 'Design',
    status: 'active',
    phone: '8888888889',
    branch: 'Main Campus',
    workMode: 'intern',
    joiningDate: '2026-01-01',
    allowMultipleLogin: false,
    leaderId: 'EMP001',
    maxDailyLogins: 0,
  }));

  const tasksSheet = mockSpreadsheet.getSheetByName('Tasks')!;
  const taskHeaders = tasksSheet.rows[0];
  const makeTaskRow = (obj: Record<string, any>) => taskHeaders.map((h) => (h in obj ? obj[h] : ''));
  tasksSheet.rows = [taskHeaders];
  tasksSheet.appendRow(makeTaskRow({
    taskId: 'TSK001',
    title: 'Weekly Deliverable',
    description: 'Complete UI module',
    assignedTo: 'EMP009',
    assignedToName: 'Trainee One',
    assignedBy: 'EMP001',
    assignedByName: 'Super Admin',
    priority: 'High',
    status: 'in_progress',
    progress: 20,
    dueDate: '2026-12-30',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    completionNotes: '',
    adminReply: '',
  }));

  const callAction = (action: string, data: Record<string, any>, token?: string) => {
    const payload: any = { action, token: token || '', data: { ...data } };
    const output = ctx.doPost({ postData: { contents: JSON.stringify(payload) } });
    return JSON.parse(output.getContent());
  };

  return { ctx, callAction };
}

test('Code.gs: enforces 3/day failed logins, submitLeave, changePassword, and non-admin task updates while exempting Admins', () => {
  const { callAction } = createGasHarness();

  // Obtain real HMAC-signed tokens for Super Admin and Trainee One
  const adminLogin = callAction('login', { email: 'admin@techythrone.com', password: 'AdminPass123' });
  assert.equal(adminLogin.success, true, `Admin login failed: ${adminLogin.message}`);
  const adminToken = adminLogin.data.token;

  const traineeLogin = callAction('login', { email: 'trainee@techythrone.com', password: 'TraineePass123' });
  assert.equal(traineeLogin.success, true, `Trainee login failed: ${traineeLogin.message}`);
  const traineeToken = traineeLogin.data.token;

  // 1. Login: 3 failed attempts on Trainee Two, 4th returns 429 RATE_LIMITED
  for (let i = 1; i <= 3; i++) {
    const r = callAction('login', { email: 'trainee2@techythrone.com', password: 'WrongPassword9' });
    assert.equal(r.success, false);
  }
  const login4 = callAction('login', { email: 'trainee2@techythrone.com', password: 'WrongPassword9' });
  assert.equal(login4.success, false);
  assert.equal(login4.statusCode, 429);
  assert.equal(login4.errorCode, 'RATE_LIMITED');
  assert.ok(login4.data.resetAt);

  // 2. Submit Leave: 3 submissions allowed, 4th blocked with 429
  for (let i = 1; i <= 3; i++) {
    const r = callAction(
      'submitLeave',
      { date: `2026-10-0${i}`, reason: `Personal leave request ${i}` },
      traineeToken
    );
    assert.equal(r.success, true, `Leave ${i} should succeed: ${r.message}`);
  }
  const leave4 = callAction(
    'submitLeave',
    { date: '2026-10-04', reason: 'Fourth leave request' },
    traineeToken
  );
  assert.equal(leave4.success, false);
  assert.equal(leave4.statusCode, 429);
  assert.equal(leave4.errorCode, 'RATE_LIMITED');
  assert.equal(leave4.data.formKey, 'submitLeave');

  // 3. Change Password: 3 allowed, 4th blocked with 429
  const pwChain = ['TraineePass123', 'TraineePass234', 'TraineePass345', 'TraineePass456', 'TraineePass567'];
  for (let i = 0; i < 3; i++) {
    const r = callAction(
      'changePassword',
      { currentPassword: pwChain[i], newPassword: pwChain[i + 1] },
      traineeToken
    );
    assert.equal(r.success, true, `Password change ${i + 1} should succeed: ${r.message}`);
  }
  const pw4 = callAction(
    'changePassword',
    { currentPassword: pwChain[3], newPassword: pwChain[4] },
    traineeToken
  );
  assert.equal(pw4.success, false);
  assert.equal(pw4.statusCode, 429);
  assert.equal(pw4.errorCode, 'RATE_LIMITED');

  // 4. Task status update: trainee capped at 3/day; Super Admin exempt (5 updates succeed)
  for (let i = 1; i <= 3; i++) {
    const r = callAction(
      'updateTaskStatus',
      { taskId: 'TSK001', status: 'in_progress', progress: i * 25, completionNotes: `Progress update ${i}` },
      traineeToken
    );
    assert.equal(r.success, true, `Trainee task update ${i} should succeed: ${r.message}`);
  }
  const task4 = callAction(
    'updateTaskStatus',
    { taskId: 'TSK001', status: 'completed', progress: 100, completionNotes: 'Fourth update' },
    traineeToken
  );
  assert.equal(task4.success, false);
  assert.equal(task4.statusCode, 429);
  assert.equal(task4.errorCode, 'RATE_LIMITED');

  for (let i = 1; i <= 5; i++) {
    const r = callAction(
      'updateTaskStatus',
      { taskId: 'TSK001', status: 'in_progress', progress: 50, adminReply: `Admin feedback ${i}` },
      adminToken
    );
    assert.equal(r.success, true, `Admin management task update ${i} must be exempt from 3/day cap`);
  }
});

// ============================================================
// SUITE 4: Client API & Local Demo Mode Parity (/public/js/api.js)
// ============================================================

test('public/js/api.js: local demo mode enforces 3/day on user forms and exposes UI lock helpers', () => {
  const apiSource = fs.readFileSync('./public/js/api.js', 'utf-8');
  const storageMap = new Map<string, string>();
  const makeStorage = () => ({
    getItem: (k: string) => storageMap.get(k) ?? null,
    setItem: (k: string, v: string) => { storageMap.set(k, String(v)); },
    removeItem: (k: string) => { storageMap.delete(k); },
    clear: () => { storageMap.clear(); },
  });

  const sandbox: any = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    Set,
    Map,
    Promise,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    localStorage: makeStorage(),
    sessionStorage: makeStorage(),
    window: { location: { protocol: 'http:', hostname: 'localhost', port: '3000' } },
  };
  sandbox.window.localStorage = sandbox.localStorage;
  sandbox.window.sessionStorage = sandbox.sessionStorage;

  const ctx = vm.createContext(sandbox);
  vm.runInContext(apiSource, ctx);

  // 1. Demo failed login cap (3/day)
  for (let i = 1; i <= 3; i++) {
    const res = ctx.handleLocalDemoCall('login', { email: 'locked@techythrone.com', password: 'BadPassword1' });
    assert.equal(res.success, false);
    if (i === 3) {
      assert.equal(ctx.isRateLimitResponse(res), true);
    }
  }
  const login4 = ctx.handleLocalDemoCall('login', { email: 'locked@techythrone.com', password: 'BadPassword1' });
  assert.equal(login4.statusCode, 429);
  assert.equal(login4.errorCode, 'RATE_LIMITED');
  assert.equal(ctx.isRateLimitResponse(login4), true);

  // 2. Helper lock persistence + retrieval + clearing
  const meta = ctx.extractRateLimitMeta(login4, 'login');
  assert.equal(meta.formKey, 'login');
  assert.ok(meta.resetAt);
  ctx.saveClientFormRateLimitLock('login', 'locked@techythrone.com', meta);
  const loaded = ctx.getClientFormRateLimitLock('login', 'locked@techythrone.com');
  assert.ok(loaded);
  assert.equal(loaded.formKey, 'login');
  ctx.clearClientFormRateLimitLock('login', 'locked@techythrone.com');
  assert.equal(ctx.getClientFormRateLimitLock('login', 'locked@techythrone.com'), null);

  // 3. Demo submitLeave 3/day cap for a seeded demo trainee
  ctx.initDemoDB();
  const demoEmps = JSON.parse(sandbox.localStorage.getItem('techy_employees') || '[]');
  const demoUser = demoEmps.find((e: any) => e && e.id && e.email && e.password && String(e.role || '').toLowerCase() !== 'superadmin') || demoEmps[0];
  assert.ok(demoUser, 'Demo DB should have seeded employees');
  const demoLoginRes = ctx.handleLocalDemoCall('login', { email: demoUser.email, password: demoUser.password });
  assert.equal(demoLoginRes.success, true, `Demo login should succeed: ${demoLoginRes.message}`);
  const demoToken = demoLoginRes.data.token;
  sandbox.sessionStorage.setItem('userId', demoUser.id);
  sandbox.sessionStorage.setItem('userRole', demoUser.role || 'trainee');
  sandbox.sessionStorage.setItem('userToken', demoToken);

  for (let i = 1; i <= 3; i++) {
    const r = ctx.handleLocalDemoCall('submitLeave', {
      empId: demoUser.id,
      date: `2026-11-0${i}`,
      reason: `Demo leave ${i}`,
      token: demoToken,
    });
    assert.equal(r.success, true, `Demo leave ${i} should succeed: ${r.message}`);
  }
  const leave4 = ctx.handleLocalDemoCall('submitLeave', {
    empId: demoUser.id,
    date: '2026-11-04',
    reason: 'Demo leave 4',
    token: demoToken,
  });
  assert.equal(leave4.success, false);
  assert.equal(leave4.statusCode, 429);
  assert.equal(leave4.errorCode, 'RATE_LIMITED');

  // 4. Same-browser multi-user isolation: another user on the same browser is NOT blocked
  const otherUserRes = ctx.handleLocalDemoCall('login', { email: 'otherbrowseruser@techythrone.com', password: 'BadPassword1' });
  assert.equal(otherUserRes.success, false);
  assert.notEqual(otherUserRes.statusCode, 429, 'Other user on same browser must not inherit User A 429 lock');
  assert.equal(ctx.getClientFormRateLimitLock('login', 'otherbrowseruser@techythrone.com'), null);
  assert.equal(ctx.getClientFormRateLimitLock('login', ''), null);
  ctx.saveClientFormRateLimitLock('login', '', meta);
  assert.equal(ctx.getClientFormRateLimitLock('login', ''), null, 'Empty subject must never store a shared default lock');
});
