import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';

import {
  DAILY_FORM_LIMIT,
  checkDailyFormLimit,
  getFormRateLimitUnlockVersion,
  getGatewayAuditLogs,
  getRateLimitAlerts,
  recordBlockedDailyAttempt,
  recordDailyFormSubmission,
  resetRateLimitStoresForTest,
  unlockDailyFormQuota,
  dismissRateLimitAlert,
} from './rateLimit';
import * as apiProxyRoute from '../app/api/route';

function makeSignedTestToken(empId: string, role: string): string {
  const raw = `${empId}|${role}|${Date.now() + 3600_000}::testsig`;
  return Buffer.from(raw, 'utf-8').toString('base64');
}

const ALL_EIGHT_ROLES = [
  'superadmin',
  'admin',
  'teamhead',
  'teammanager',
  'branchhead',
  'teamlead',
  'instructor',
  'trainee',
] as const;

function createGasHarnessAllRoles() {
  const code = fs.readFileSync('./google-apps-script/Code.gs', 'utf-8');
  const sheets = new Map<string, any>();

  class MockRange {
    constructor(
      public sheet: MockSheet,
      public row: number,
      public col: number,
      public numRows: number,
      public numCols: number
    ) {}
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
    rows: any[][] = [];
    constructor(public name: string) {}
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

  const mockSpreadsheet = {
    getSheetByName: (name: string) => sheets.get(name) || null,
    insertSheet: (name: string) => {
      const s = new MockSheet(name);
      sheets.set(name, s);
      return s;
    },
    getSpreadsheetTimeZone: () => 'UTC',
  };

  const propsStore: Record<string, string> = {
    SPREADSHEET_ID: 'TEST_SHEET_ID',
    SERVER_SECRET: 'Test_AuditAuthAlerts_Secret_2026',
    SYSTEM_SALT: 'Test_AuditAuthAlerts_Salt_2026',
  };
  const cacheStore = new Map<string, string>();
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
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    Logger: { log: () => {} },
    Session: { getScriptTimeZone: () => 'UTC' },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => propsStore[k] ?? null,
        setProperty: (k: string, v: string) => {
          propsStore[k] = String(v);
        },
        deleteProperty: (k: string) => {
          delete propsStore[k];
        },
        getProperties: () => ({ ...propsStore }),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k: string) => cacheStore.get(k) ?? null,
        put: (k: string, v: string) => {
          cacheStore.set(k, String(v));
        },
        remove: (k: string) => {
          cacheStore.delete(k);
        },
      }),
    },
    SpreadsheetApp: {
      openById: () => mockSpreadsheet,
      getActiveSpreadsheet: () => mockSpreadsheet,
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt: string) => ({
        _txt: txt,
        setMimeType() {
          return this;
        },
        getContent() {
          return this._txt;
        },
      }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (_alg: string, input: string) =>
        Array.from(crypto.createHash('sha256').update(input, 'utf8').digest()),
      computeHmacSha256Signature: (data: string, secret: string) =>
        Array.from(crypto.createHmac('sha256', secret).update(data, 'utf8').digest()),
      base64Encode: (inp: any) =>
        Buffer.from(typeof inp === 'string' ? inp : inp).toString('base64'),
      base64EncodeWebSafe: (inp: any) =>
        Buffer.from(typeof inp === 'string' ? inp : inp)
          .toString('base64')
          .replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/=+$/, ''),
      base64Decode: (str: string) => Array.from(Buffer.from(str, 'base64')),
      base64DecodeWebSafe: (str: string) => {
        const padded =
          str.replace(/-/g, '+').replace(/_/g, '/') +
          '='.repeat((4 - (str.length % 4)) % 4);
        return Array.from(Buffer.from(padded, 'base64'));
      },
      newBlob: (bytes: number[]) => ({
        getDataAsString: () => Buffer.from(bytes).toString('utf8'),
      }),
      formatDate: (date: Date, _tz: string, fmt: string) => {
        const d = new Date(date);
        const pad = (n: number) => String(n).padStart(2, '0');
        if (fmt === 'yyyy-MM-dd')
          return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
        if (fmt === 'yyyyMMdd')
          return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
        if (fmt === 'HH:mm:ss')
          return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
        return d.toISOString();
      },
    },
  };

  const ctx = vm.createContext(sandbox);
  vm.runInContext(code, ctx);
  ctx.setupSheets();

  const empSheet = mockSpreadsheet.getSheetByName('Employees')!;
  const empHeaders = empSheet.rows[0];
  const makeEmpRow = (obj: Record<string, any>) =>
    empHeaders.map((h: string) => (h in obj ? obj[h] : ''));
  empSheet.rows = [empHeaders];

  ALL_EIGHT_ROLES.forEach((role, idx) => {
    const id = `EMP00${idx + 1}`;
    empSheet.appendRow(
      makeEmpRow({
        id,
        name: `User ${role}`,
        email: `${role}@techythrone.com`,
        password: ctx.hashPassword(`Pass_${role}_123`),
        role,
        department: 'Engineering',
        status: 'active',
        phone: `900000000${idx}`,
        branch: 'Main Campus',
        workMode: 'onsite',
        joiningDate: '2026-01-01',
        allowMultipleLogin: true,
        leaderId: idx > 0 ? 'EMP001' : '',
        maxDailyLogins: 0,
      })
    );
  });

  const callAction = (action: string, data: Record<string, any> = {}, token = '') => {
    const output = ctx.doPost({
      postData: { contents: JSON.stringify({ action, token, data }) },
    });
    return JSON.parse(output.getContent());
  };

  return { ctx, mockSpreadsheet, callAction };
}

function createClientApiContext() {
  const apiSource = fs.readFileSync('./public/js/api.js', 'utf-8');
  const storageMap = new Map<string, string>();
  const sessionMap = new Map<string, string>();
  const dispatchedEvents: Array<{ type: string; detail: any }> = [];

  const makeStorage = (m: Map<string, string>) => ({
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      m.set(k, String(v));
    },
    removeItem: (k: string) => {
      m.delete(k);
    },
    clear: () => {
      m.clear();
    },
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
    localStorage: makeStorage(storageMap),
    sessionStorage: makeStorage(sessionMap),
    CustomEvent: class CustomEvent {
      type: string;
      detail: any;
      constructor(type: string, init?: { detail?: any }) {
        this.type = type;
        this.detail = init?.detail;
      }
    },
    window: {
      location: { protocol: 'http:', hostname: 'localhost', port: '3000', pathname: '/admin/audit-trail' },
      dispatchEvent: (ev: any) => {
        dispatchedEvents.push({ type: ev?.type, detail: ev?.detail });
      },
    },
  };
  sandbox.window.localStorage = sandbox.localStorage;
  sandbox.window.sessionStorage = sandbox.sessionStorage;

  const ctx = vm.createContext(sandbox);
  vm.runInContext(apiSource, ctx);
  ctx.initDemoDB();
  return { ctx, sandbox, storageMap, sessionMap, dispatchedEvents };
}

// ============================================================
// TEST 1: All 8 roles Login & Logout Audit Trail in Code.gs
// ============================================================

test('Code.gs: records USER_LOGIN and USER_LOGOUT in AuditLogs across all 8 roles', () => {
  const { callAction } = createGasHarnessAllRoles();

  let adminToken = '';
  const tokens: Array<{ id: string; role: string; token: string }> = [];

  for (const [idx, role] of ALL_EIGHT_ROLES.entries()) {
    const loginRes = callAction('login', {
      email: `${role}@techythrone.com`,
      password: `Pass_${role}_123`,
    });
    assert.equal(loginRes.success, true, `Login for ${role} should succeed: ${loginRes.message}`);
    assert.ok(loginRes.data.auditLogId, `Login for ${role} must return auditLogId`);
    if (role === 'superadmin') adminToken = loginRes.data.token;
    tokens.push({ id: `EMP00${idx + 1}`, role, token: loginRes.data.token });
  }

  // Every user logs out cleanly -> records USER_LOGOUT and revokes token
  for (const entry of tokens) {
    if (entry.role === 'superadmin') continue; // keep adminToken valid for reading audit logs first
    const outRes = callAction('logout', {}, entry.token);
    assert.equal(outRes.success, true, `Logout for ${entry.role} should succeed: ${outRes.message}`);
    assert.equal(outRes.data.loggedOut, true);
    assert.ok(outRes.data.auditLogId, `Logout for ${entry.role} must return auditLogId`);
  }

  const auditRes = callAction('getAuditLogs', { limit: 100 }, adminToken);
  assert.equal(auditRes.success, true);

  for (const [idx, role] of ALL_EIGHT_ROLES.entries()) {
    const empId = `EMP00${idx + 1}`;
    const loginEvent = auditRes.data.find(
      (l: any) => l.action === 'USER_LOGIN' && l.actorId === empId && l.module === 'Authentication'
    );
    assert.ok(loginEvent, `AuditLogs must contain USER_LOGIN for ${role} (${empId})`);
    assert.equal(loginEvent.actorRole, role);

    if (role !== 'superadmin') {
      const logoutEvent = auditRes.data.find(
        (l: any) => l.action === 'USER_LOGOUT' && l.actorId === empId && l.module === 'Authentication'
      );
      assert.ok(logoutEvent, `AuditLogs must contain USER_LOGOUT for ${role} (${empId})`);
    }
  }

  // Finally log out superadmin too
  const adminOut = callAction('logout', {}, adminToken);
  assert.equal(adminOut.success, true);
  assert.ok(adminOut.data.auditLogId);
});

// ============================================================
// TEST 2: Repeat-only Rate-Limit Alerts & Unlock Quota Reset in rateLimit.ts + POST /api
// ============================================================

test('rateLimit + POST /api: alerts only on repeat attempts after 3/day cap, enforces Admin RBAC, and resets today quota to 0/3', async () => {
  resetRateLimitStoresForTest();
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (_url: any, init: any) => {
    const body = JSON.parse(String(init?.body || '{}'));
    if (body.action === 'unlockRateLimit') {
      return new Response(
        JSON.stringify({
          success: true,
          message: 'Permission granted. User quota reset to 0/3 for today.',
          data: { unlocked: true, auditLogId: 'AUD-GAS-UNLOCK-1' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (body.action === 'dismissRateLimitAlert') {
      return new Response(
        JSON.stringify({
          success: true,
          message: 'Alert dismissed.',
          data: { dismissed: true, auditLogId: 'AUD-GAS-DISMISS-1' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (body.action === 'getRateLimitAlerts' || body.action === 'getAuditLogs') {
      return new Response(
        JSON.stringify({ success: true, data: [] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (body.action === 'checkFormRateLimitStatus') {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            locked: false,
            formKey: body.data?.formKey || 'submitLeave',
            used: 0,
            remaining: 3,
            unlockVersion: 0,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({ success: true, data: { leaveId: 'LEV-OK' } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const traineeToken = makeSignedTestToken('EMP009', 'trainee');
    const teamheadToken = makeSignedTestToken('EMP003', 'teamhead');
    const adminToken = makeSignedTestToken('EMP002', 'admin');
    const ip = '198.51.100.77';

    // 1. Submit 3 allowed leave requests -> zero alerts
    for (let i = 1; i <= DAILY_FORM_LIMIT; i++) {
      const r = await apiProxyRoute.POST(
        new Request('http://localhost:3000/api', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${traineeToken}`,
            'x-techy-client-ip': ip,
          },
          body: JSON.stringify({
            action: 'submitLeave',
            data: { date: `2026-12-0${i}`, reason: `Leave request ${i}` },
          }),
        })
      );
      assert.equal(r.status, 200);
    }
    assert.equal(getRateLimitAlerts(true).length, 0, 'Zero alerts after 3 allowed requests');

    // 2. First blocked attempt (4th submit) -> 429, NOT an admin alert yet
    const blocked1 = await apiProxyRoute.POST(
      new Request('http://localhost:3000/api', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${traineeToken}`,
          'x-techy-client-ip': ip,
        },
        body: JSON.stringify({
          action: 'submitLeave',
          data: { date: '2026-12-04', reason: 'Fourth request' },
        }),
      })
    );
    assert.equal(blocked1.status, 429);
    const b1Body = await blocked1.json();
    assert.equal(b1Body.data.repeatCount, 0);
    assert.equal(b1Body.data.alertTriggered, false);
    assert.equal(getRateLimitAlerts(true).length, 0, '1st block must NOT alert admins');

    // 3. Repeat blocked attempt (5th submit) -> 429 AND triggers admin alert!
    const blocked2 = await apiProxyRoute.POST(
      new Request('http://localhost:3000/api', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${traineeToken}`,
          'x-techy-client-ip': ip,
        },
        body: JSON.stringify({
          action: 'submitLeave',
          data: { date: '2026-12-05', reason: 'Repeat blocked request' },
        }),
      })
    );
    assert.equal(blocked2.status, 429);
    const b2Body = await blocked2.json();
    assert.equal(b2Body.data.repeatCount, 1);
    assert.equal(b2Body.data.alertTriggered, true);

    // Gateway getRateLimitAlerts returns the active alert
    const alertsListRes = await apiProxyRoute.POST(
      new Request('http://localhost:3000/api', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'x-techy-client-ip': ip,
        },
        body: JSON.stringify({ action: 'getRateLimitAlerts', data: { includeResolved: false } }),
      })
    );
    assert.equal(alertsListRes.status, 200);
    const alertsJson = await alertsListRes.json();
    assert.equal(alertsJson.data.length, 1);
    assert.equal(alertsJson.data[0].formKey, 'submitLeave');
    assert.equal(alertsJson.data[0].subjectKey, 'emp009');
    assert.equal(alertsJson.data[0].status, 'active');

    // Gateway audit log recorded RATE_LIMIT_REPEAT_BLOCKED
    const gwAudits = getGatewayAuditLogs();
    assert.ok(gwAudits.some((a) => a.action === 'RATE_LIMIT_REPEAT_BLOCKED'));

    // 4. RBAC: Trainee & TeamHead MUST get 403 Forbidden trying to unlock
    for (const nonAdminTok of [traineeToken, teamheadToken]) {
      const denyRes = await apiProxyRoute.POST(
        new Request('http://localhost:3000/api', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${nonAdminTok}`,
            'x-techy-client-ip': ip,
          },
          body: JSON.stringify({
            action: 'unlockRateLimit',
            data: { formKey: 'submitLeave', subjectKey: 'EMP009' },
          }),
        })
      );
      assert.equal(denyRes.status, 403);
    }

    // 5. Admin calls unlockRateLimit -> resets quota (0/3), marks alert unlocked, bumps unlockVersion
    const unlockRes = await apiProxyRoute.POST(
      new Request('http://localhost:3000/api', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'x-techy-client-ip': ip,
        },
        body: JSON.stringify({
          action: 'unlockRateLimit',
          data: { formKey: 'submitLeave', subjectKey: 'EMP009' },
        }),
      })
    );
    assert.equal(unlockRes.status, 200);
    const unlockBody = await unlockRes.json();
    assert.equal(unlockBody.success, true);
    assert.ok(unlockBody.data.unlockVersion > 0);
    assert.equal(getRateLimitAlerts(false).length, 0, 'Active alert cleared after unlock');
    assert.equal(getRateLimitAlerts(true)[0].status, 'unlocked');

    // Status check reflects unlocked state and unlockVersion
    const statusRes = await apiProxyRoute.POST(
      new Request('http://localhost:3000/api', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${traineeToken}`,
          'x-techy-client-ip': ip,
        },
        body: JSON.stringify({
          action: 'checkFormRateLimitStatus',
          data: { formKey: 'submitLeave', subjectKey: 'EMP009' },
        }),
      })
    );
    assert.equal(statusRes.status, 200);
    const statusBody = await statusRes.json();
    assert.equal(statusBody.data.locked, false);
    assert.equal(statusBody.data.used, 0);
    assert.ok(statusBody.data.unlockVersion > 0);

    // 6. Trainee immediately gets 3 fresh leave requests today, then 4th is blocked again!
    for (let i = 1; i <= DAILY_FORM_LIMIT; i++) {
      const r = await apiProxyRoute.POST(
        new Request('http://localhost:3000/api', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${traineeToken}`,
            'x-techy-client-ip': ip,
          },
          body: JSON.stringify({
            action: 'submitLeave',
            data: { date: `2026-12-1${i}`, reason: `Fresh leave ${i}` },
          }),
        })
      );
      assert.equal(r.status, 200, `Fresh attempt ${i}/3 after unlock should succeed`);
    }

    const blockedAgain = await apiProxyRoute.POST(
      new Request('http://localhost:3000/api', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${traineeToken}`,
          'x-techy-client-ip': ip,
        },
        body: JSON.stringify({
          action: 'submitLeave',
          data: { date: '2026-12-19', reason: '4th fresh attempt' },
        }),
      })
    );
    assert.equal(blockedAgain.status, 429);
  } finally {
    globalThis.fetch = originalFetch;
    resetRateLimitStoresForTest();
  }
});

// ============================================================
// TEST 3: Code.gs Repeat Alerts, Unlock, Dismiss & RBAC
// ============================================================

test('Code.gs: repeat rate-limit alerts, Admin unlock/dismiss, RBAC 403, and 3 fresh tries', () => {
  const { callAction } = createGasHarnessAllRoles();

  const adminToken = callAction('login', {
    email: 'superadmin@techythrone.com',
    password: 'Pass_superadmin_123',
  }).data.token;
  const traineeToken = callAction('login', {
    email: 'trainee@techythrone.com',
    password: 'Pass_trainee_123',
  }).data.token;
  const instructorToken = callAction('login', {
    email: 'instructor@techythrone.com',
    password: 'Pass_instructor_123',
  }).data.token;

  // 3 allowed leaves -> 0 alerts
  for (let i = 1; i <= 3; i++) {
    const r = callAction('submitLeave', { date: `2026-12-0${i}`, reason: `Leave ${i}` }, traineeToken);
    assert.equal(r.success, true);
  }
  assert.equal(callAction('getRateLimitAlerts', { includeResolved: true }, adminToken).data.length, 0);

  // 1st block -> 429, no alert yet
  const b1 = callAction('submitLeave', { date: '2026-12-04', reason: 'Block 1' }, traineeToken);
  assert.equal(b1.statusCode, 429);
  assert.equal(b1.data.repeatCount, 0);
  assert.equal(b1.data.alertTriggered, false);
  assert.equal(callAction('getRateLimitAlerts', { includeResolved: true }, adminToken).data.length, 0);

  // 2nd block (repeat) -> 429 + active alert
  const b2 = callAction('submitLeave', { date: '2026-12-05', reason: 'Block 2' }, traineeToken);
  assert.equal(b2.statusCode, 429);
  assert.equal(b2.data.repeatCount, 1);
  assert.equal(b2.data.alertTriggered, true);

  const alerts = callAction('getRateLimitAlerts', { includeResolved: false }, adminToken);
  assert.equal(alerts.success, true);
  assert.equal(alerts.data.length, 1);
  assert.equal(alerts.data[0].formKey, 'submitLeave');
  assert.equal(alerts.data[0].subjectKey, 'emp008');

  // Non-admins blocked from unlockRateLimit & getRateLimitAlerts (without audit_trail perm)
  const deniedGet = callAction('getRateLimitAlerts', { includeResolved: false }, traineeToken);
  assert.equal(deniedGet.statusCode, 403);
  const deniedUnlock = callAction(
    'unlockRateLimit',
    { formKey: 'submitLeave', subjectKey: 'EMP008' },
    instructorToken
  );
  assert.equal(deniedUnlock.statusCode, 403);

  // Admin unlocks -> resets quota to 0/3 & logs RATE_LIMIT_OVERRIDE_GRANTED
  const unlock = callAction(
    'unlockRateLimit',
    { formKey: 'submitLeave', subjectKey: 'EMP008' },
    adminToken
  );
  assert.equal(unlock.success, true);
  assert.equal(unlock.data.unlocked, true);
  assert.ok(unlock.data.unlockVersion > 0);
  assert.ok(unlock.data.auditLogId);

  // Status check confirms unlocked
  const status = callAction('checkFormRateLimitStatus', { formKey: 'submitLeave' }, traineeToken);
  assert.equal(status.success, true);
  assert.equal(status.data.locked, false);
  assert.equal(status.data.used, 0);

  // Trainee can submit 3 fresh leaves, 4th blocks again
  for (let i = 1; i <= 3; i++) {
    const r = callAction('submitLeave', { date: `2026-12-1${i}`, reason: `Fresh ${i}` }, traineeToken);
    assert.equal(r.success, true, `Fresh leave ${i} after unlock should succeed`);
  }
  const bFresh = callAction('submitLeave', { date: '2026-12-19', reason: 'Fresh 4' }, traineeToken);
  assert.equal(bFresh.statusCode, 429);

  // Trigger another repeat alert on login & dismiss it
  for (let i = 1; i <= 3; i++) {
    callAction('login', { email: 'trainee@techythrone.com', password: 'WrongPassword1' });
  }
  callAction('login', { email: 'trainee@techythrone.com', password: 'WrongPassword1' });
  const repeatLogin = callAction('login', { email: 'trainee@techythrone.com', password: 'WrongPassword1' });
  assert.equal(repeatLogin.statusCode, 429);
  assert.equal(repeatLogin.data.alertTriggered, true);

  const dismissRes = callAction(
    'dismissRateLimitAlert',
    { formKey: 'login', subjectKey: 'trainee@techythrone.com' },
    adminToken
  );
  assert.equal(dismissRes.success, true);
  assert.equal(dismissRes.data.dismissed, true);
  assert.equal(callAction('getRateLimitAlerts', { includeResolved: false }, adminToken).data.length, 0);
});

// ============================================================
// TEST 4: public/js/api.js Demo Mode Login/Logout Audit + Repeat Alerts + Unlock Sync
// ============================================================

test('public/js/api.js: demo mode logs login/logout for all roles, triggers repeat alerts, unlocks & clears client lock', async () => {
  const { ctx, sessionMap } = createClientApiContext();
  sessionMap.set('userToken', 'demo-token-guest');

  // 1. Login & Logout in demo mode for a trainee/student and an admin
  const emps = JSON.parse(ctx.localStorage.getItem('techy_employees') || '[]');
  const superAdmin = emps.find((e: any) => ['superadmin', 'admin'].includes(String(e.role || '').toLowerCase()) || e.id === 'EMP001');
  const trainee = emps.find((e: any) => !['superadmin', 'admin'].includes(String(e.role || '').toLowerCase()) && e.id !== superAdmin?.id);
  assert.ok(superAdmin && trainee);

  const loginRes = await ctx.apiCall('login', { email: trainee.email, password: trainee.password });
  assert.equal(loginRes.success, true);

  sessionMap.set('userId', trainee.id);
  sessionMap.set('userName', trainee.name);
  sessionMap.set('userRole', trainee.role);
  sessionMap.set('userToken', loginRes.data.token);

  const logoutRes = await ctx.apiCall('logout', {});
  assert.equal(logoutRes.success, true);

  const logsAfterAuth = JSON.parse(ctx.localStorage.getItem('techy_audit_logs') || '[]');
  assert.ok(logsAfterAuth.some((l: any) => l.action === 'USER_LOGIN' && l.actorId === trainee.id));
  assert.ok(logsAfterAuth.some((l: any) => l.action === 'USER_LOGOUT' && l.actorId === trainee.id));

  // 2. Hit 3/day submitLeave + 1st block (no alert) + 2nd block (triggers alert)
  for (let i = 1; i <= 3; i++) {
    const ok = await ctx.apiCall('submitLeave', { date: `2026-12-0${i}`, reason: `Demo leave ${i}` });
    assert.equal(ok.success, true);
  }
  const block1 = await ctx.apiCall('submitLeave', { date: '2026-12-04', reason: 'Block 1' });
  assert.equal(block1.statusCode, 429);
  assert.equal(block1.data.alertTriggered, false);

  const block2 = await ctx.apiCall('submitLeave', { date: '2026-12-05', reason: 'Block 2 repeat' });
  assert.equal(block2.statusCode, 429);
  assert.equal(block2.data.alertTriggered, true);

  // Simulate persisted client form lock banner state
  ctx.saveClientFormRateLimitLock('submitLeave', trainee.id, block2.data);
  assert.ok(ctx.getClientFormRateLimitLock('submitLeave', trainee.id));

  // Non-admin blocked from unlockRateLimit
  const deny = await ctx.apiCall('unlockRateLimit', { formKey: 'submitLeave', subjectKey: trainee.id });
  assert.equal(deny.statusCode, 403);

  // Switch to superadmin session and unlock
  sessionMap.set('userId', superAdmin.id);
  sessionMap.set('userName', superAdmin.name);
  sessionMap.set('userRole', superAdmin.role);
  sessionMap.set('userToken', 'demo-token-admin');

  const activeAlerts = await ctx.getRateLimitAlerts(false);
  assert.equal(activeAlerts.success, true);
  assert.equal(activeAlerts.data.length, 1);

  const unlock = await ctx.unlockRateLimit('submitLeave', trainee.id);
  assert.equal(unlock.success, true);
  assert.equal(ctx.getClientFormRateLimitLock('submitLeave', trainee.id), null);

  // Simulate another browser tab/device that still has the old lock cached before syncing with server
  ctx.saveClientFormRateLimitLock('submitLeave', trainee.id, block2.data);
  sessionMap.set('userId', trainee.id);
  sessionMap.set('userName', trainee.name);
  sessionMap.set('userRole', trainee.role);
  sessionMap.set('userToken', loginRes.data.token);

  const syncRes = await ctx.syncFormRateLimitLock('submitLeave', trainee.id, null, null);
  assert.equal(syncRes.locked, false);
  assert.equal(syncRes.unlocked, true);
  assert.equal(ctx.getClientFormRateLimitLock('submitLeave', trainee.id), null);

  for (let i = 1; i <= 3; i++) {
    const fresh = await ctx.apiCall('submitLeave', { date: `2026-12-2${i}`, reason: `Fresh demo ${i}` });
    assert.equal(fresh.success, true);
  }
});

// ============================================================
// TEST 5: Dismiss utility directly on rateLimit.ts
// ============================================================

test('rateLimit: dismissRateLimitAlert clears active alert without unlocking user quota', () => {
  resetRateLimitStoresForTest();
  const now = Date.now();
  for (let i = 0; i < DAILY_FORM_LIMIT; i++) {
    recordDailyFormSubmission('changePassword', 'EMP005', '198.51.100.8', now);
  }
  recordBlockedDailyAttempt({ formKey: 'changePassword', subjectId: 'EMP005', userId: 'EMP005', userName: 'Instructor', userRole: 'instructor', nowMs: now });
  const repeat = recordBlockedDailyAttempt({ formKey: 'changePassword', subjectId: 'EMP005', userId: 'EMP005', userName: 'Instructor', userRole: 'instructor', nowMs: now });
  assert.equal(repeat.alertTriggered, true);
  assert.equal(getRateLimitAlerts(false).length, 1);

  const dismissed = dismissRateLimitAlert({
    alertId: repeat.alert?.alertId,
    formKey: 'changePassword',
    subjectKey: 'EMP005',
    adminId: 'EMP001',
    adminName: 'Super Admin',
    adminRole: 'superadmin',
    nowMs: now + 1000,
  });
  assert.equal(dismissed.dismissed, true);
  assert.equal(getRateLimitAlerts(false).length, 0);
  // Quota remains locked until admin clicks Allow Request Again or midnight reset
  assert.equal(checkDailyFormLimit('changePassword', 'EMP005', '198.51.100.8', now + 2000).allowed, false);
  assert.equal(getFormRateLimitUnlockVersion('changePassword', 'EMP005', now + 2000), 0);

  // Unlocking clears quota & sets unlock version
  const unlocked = unlockDailyFormQuota({
    formKey: 'changePassword',
    subjectKey: 'EMP005',
    adminId: 'EMP001',
    adminName: 'Super Admin',
    adminRole: 'superadmin',
    nowMs: now + 3000,
  });
  assert.equal(unlocked.unlocked, true);
  assert.equal(checkDailyFormLimit('changePassword', 'EMP005', '198.51.100.8', now + 4000).allowed, true);
  assert.ok(getFormRateLimitUnlockVersion('changePassword', 'EMP005', now + 4000) > 0);
  resetRateLimitStoresForTest();
});

// ============================================================
// TEST 6: Login ID Visibility in 429s, Alerts, Audit Logs & Undeployed GAS Fallback
// ============================================================

test('rateLimit + POST /api: exposes Login ID on 429/alerts/audits and falls back gracefully if upstream returns Unknown action or throws', async () => {
  resetRateLimitStoresForTest();
  const originalFetch = globalThis.fetch;

  let failMode: 'unknown_action' | 'network_error' = 'unknown_action';
  globalThis.fetch = (async (_url: any, init: any) => {
    const body = JSON.parse(String(init?.body || '{}'));
    if (body.action === 'login') {
      return new Response(
        JSON.stringify({ success: false, statusCode: 401, message: 'Invalid email or password.' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (failMode === 'network_error') {
      throw new Error('Upstream network timeout');
    }
    if (
      body.action === 'getRateLimitAlerts' ||
      body.action === 'getAuditLogs' ||
      body.action === 'unlockRateLimit' ||
      body.action === 'dismissRateLimitAlert'
    ) {
      return new Response(
        JSON.stringify({ success: false, statusCode: 400, message: `Unknown action: ${body.action}` }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({ success: true, data: {} }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const adminToken = makeSignedTestToken('EMP001', 'superadmin');
    const loginEmail = 'locked.trainee@techythrone.com';
    const ip = '198.51.100.88';

    // 1. 3 failed logins -> 3rd attaches subjectKey + email + alertTriggered:true and immediately creates active Admin alert
    for (let i = 1; i <= DAILY_FORM_LIMIT; i++) {
      const res = await apiProxyRoute.POST(
        new Request('http://localhost:3000/api', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-techy-client-ip': ip },
          body: JSON.stringify({ action: 'login', data: { email: loginEmail, password: 'WrongPassword1' } }),
        })
      );
      const body = await res.json();
      if (i === DAILY_FORM_LIMIT) {
        assert.equal(body.rateLimit.subjectKey, loginEmail);
        assert.equal(body.rateLimit.email, loginEmail);
        assert.equal(body.rateLimit.alertTriggered, true);
      }
    }

    assert.equal(getRateLimitAlerts(false).length, 1, '3/3 login lock must immediately notify Admin');
    assert.equal(getRateLimitAlerts(false)[0].email, loginEmail);

    // 2. 4th (1st block) -> 429 with Login ID in message & data + alertTriggered: true for login
    const block1 = await apiProxyRoute.POST(
      new Request('http://localhost:3000/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-techy-client-ip': ip },
        body: JSON.stringify({ action: 'login', data: { email: loginEmail, password: 'WrongPassword1' } }),
      })
    );
    assert.equal(block1.status, 429);
    const b1Body = await block1.json();
    assert.equal(b1Body.data.subjectKey, loginEmail);
    assert.equal(b1Body.data.email, loginEmail);
    assert.ok(String(b1Body.message).includes(loginEmail), '429 login message must display the Login ID');
    assert.equal(b1Body.data.alertTriggered, true);
    assert.equal(b1Body.data.repeatCount, 1);

    const gwAudits = getGatewayAuditLogs();
    const lockAudit = gwAudits.find((a) => a.action === 'RATE_LIMIT_LOGIN_LOCKED');
    assert.ok(lockAudit, 'Gateway audit log must record RATE_LIMIT_LOGIN_LOCKED at 3/3');
    assert.equal(lockAudit.details.loginId, loginEmail);

    const repeatAudit = gwAudits.find((a) => a.action === 'RATE_LIMIT_REPEAT_BLOCKED');
    assert.ok(repeatAudit, 'Gateway audit log must record RATE_LIMIT_REPEAT_BLOCKED');
    assert.equal(repeatAudit.details.loginId, loginEmail);
    assert.equal(repeatAudit.details.email, loginEmail);
    assert.ok(repeatAudit.summary.includes(loginEmail), 'Audit summary must include attempted Login ID');

    // 4. Even when upstream GAS returns Unknown action, Admin getRateLimitAlerts & getAuditLogs fall back to gateway
    const alertsRes1 = await apiProxyRoute.POST(
      new Request('http://localhost:3000/api', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'x-techy-client-ip': ip,
        },
        body: JSON.stringify({ action: 'getRateLimitAlerts', data: { includeResolved: false } }),
      })
    );
    assert.equal(alertsRes1.status, 200);
    const alertsJson1 = await alertsRes1.json();
    assert.equal(alertsJson1.success, true);
    assert.equal(alertsJson1.data.length, 1);
    assert.equal(alertsJson1.data[0].subjectKey, loginEmail);

    const logsRes1 = await apiProxyRoute.POST(
      new Request('http://localhost:3000/api', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'x-techy-client-ip': ip,
        },
        body: JSON.stringify({ action: 'getAuditLogs', data: { limit: 50 } }),
      })
    );
    assert.equal(logsRes1.status, 200);
    const logsJson1 = await logsRes1.json();
    assert.ok(logsJson1.data.some((l: any) => l.action === 'RATE_LIMIT_REPEAT_BLOCKED' && l.details?.loginId === loginEmail));

    // 5. Even when upstream GAS throws a network error, Admin getRateLimitAlerts & getAuditLogs fall back to gateway
    failMode = 'network_error';
    const alertsRes2 = await apiProxyRoute.POST(
      new Request('http://localhost:3000/api', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'x-techy-client-ip': ip,
        },
        body: JSON.stringify({ action: 'getRateLimitAlerts', data: { includeResolved: false } }),
      })
    );
    assert.equal(alertsRes2.status, 200);
    const alertsJson2 = await alertsRes2.json();
    assert.equal(alertsJson2.data.length, 1);

    // 6. When upstream returns Unknown action, unlockRateLimit still applies gateway unlock for admin
    failMode = 'unknown_action';
    const unlockRes = await apiProxyRoute.POST(
      new Request('http://localhost:3000/api', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'x-techy-client-ip': ip,
        },
        body: JSON.stringify({ action: 'unlockRateLimit', data: { formKey: 'login', subjectKey: loginEmail } }),
      })
    );
    assert.equal(unlockRes.status, 200);
    const unlockJson = await unlockRes.json();
    assert.equal(unlockJson.success, true);
    assert.equal(unlockJson.data.unlocked, true);
    assert.equal(getRateLimitAlerts(false).length, 0);

    // 7. Admin can reset another Admin's locked account (formKey: 'all' + altSubjectKey)
    const targetAdminEmail = 'locked.admin@techythrone.com';
    const peerAdminToken = makeSignedTestToken('EMP002', 'admin');
    for (let i = 1; i <= DAILY_FORM_LIMIT; i++) {
      await apiProxyRoute.POST(
        new Request('http://localhost:3000/api', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-techy-client-ip': ip },
          body: JSON.stringify({ action: 'login', data: { email: targetAdminEmail, password: 'WrongPassword1' } }),
        })
      );
    }
    assert.equal(getRateLimitAlerts(false).length, 1);
    const adminUnlockRes = await apiProxyRoute.POST(
      new Request('http://localhost:3000/api', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${peerAdminToken}`,
          'x-techy-client-ip': ip,
        },
        body: JSON.stringify({
          action: 'unlockRateLimit',
          data: { formKey: 'all', subjectKey: targetAdminEmail, altSubjectKey: 'EMP009' },
        }),
      })
    );
    assert.equal(adminUnlockRes.status, 200);
    const adminUnlockJson = await adminUnlockRes.json();
    assert.equal(adminUnlockJson.success, true);
    assert.equal(getRateLimitAlerts(false).length, 0);
  } finally {
    globalThis.fetch = originalFetch;
    resetRateLimitStoresForTest();
  }
});

// ============================================================
// TEST 7: Code.gs & public/js/api.js Login ID + Immediate 3/3 Alert + Admin Reset Admin
// ============================================================

test('Code.gs & public/js/api.js: alert immediately on 3/3 login limit, expose Login ID, and allow Admin resetting an Admin', async () => {
  // 1. Code.gs Login ID in 3/3 alert, 429 & RATE_LIMIT_REPEAT_BLOCKED + Admin resetting Admin
  const { callAction } = createGasHarnessAllRoles();
  const superAdminLogin = callAction('login', {
    email: 'superadmin@techythrone.com',
    password: 'Pass_superadmin_123',
  });
  const superAdminToken = superAdminLogin.data.token;

  const targetAdminEmail = 'admin@techythrone.com';
  for (let i = 1; i <= 3; i++) {
    const r = callAction('login', { email: targetAdminEmail, password: 'WrongPassword1' });
    if (i === 3) {
      assert.equal(r.rateLimit.alertTriggered, true);
      assert.equal(r.rateLimit.email, targetAdminEmail);
    }
  }

  const gasAlertsImmediate = callAction('getRateLimitAlerts', { includeResolved: false }, superAdminToken);
  assert.equal(gasAlertsImmediate.success, true);
  assert.equal(gasAlertsImmediate.data.length, 1);
  assert.equal(gasAlertsImmediate.data[0].email, targetAdminEmail);

  const gasBlock1 = callAction('login', { email: targetAdminEmail, password: 'WrongPassword1' });
  assert.equal(gasBlock1.statusCode, 429);
  assert.equal(gasBlock1.data.subjectKey, targetAdminEmail);
  assert.equal(gasBlock1.data.email, targetAdminEmail);
  assert.equal(gasBlock1.data.alertTriggered, true);
  assert.ok(String(gasBlock1.message).includes(targetAdminEmail));

  const gasAudits = callAction('getAuditLogs', { limit: 50 }, superAdminToken);
  const gasRepeat = gasAudits.data.find((l: any) => l.action === 'RATE_LIMIT_REPEAT_BLOCKED');
  assert.ok(gasRepeat);
  assert.equal(gasRepeat.details.loginId, targetAdminEmail);
  assert.equal(gasRepeat.details.email, targetAdminEmail);
  assert.ok(String(gasRepeat.summary).includes(targetAdminEmail));

  // Reset the locked Admin account using formKey 'all'
  const gasUnlockAdmin = callAction(
    'unlockRateLimit',
    { formKey: 'all', subjectKey: targetAdminEmail, altSubjectKey: 'EMP002' },
    superAdminToken
  );
  assert.equal(gasUnlockAdmin.success, true);
  assert.equal(callAction('getRateLimitAlerts', { includeResolved: false }, superAdminToken).data.length, 0);

  // Admin can now log in cleanly
  const adminReLogin = callAction('login', {
    email: targetAdminEmail,
    password: 'Pass_admin_123',
  });
  assert.equal(adminReLogin.success, true);

  // 2. Demo mode api.js preserves Login ID, triggers alert on 3/3 login, emits event, and lets Admin reset an Admin
  const { ctx, sessionMap, dispatchedEvents } = createClientApiContext();
  const demoAdminEmail = 'admin@techythrone.com';
  for (let i = 1; i <= 3; i++) {
    const r = await ctx.apiCall('login', { email: demoAdminEmail, password: 'WrongPassword1' });
    if (i === 3) {
      assert.equal(r.rateLimit.alertTriggered, true);
      assert.equal(r.rateLimit.email, demoAdminEmail);
    }
  }
  assert.ok(
    dispatchedEvents.some((ev) => ev.type === 'techy_rate_alerts_updated'),
    '3rd failed login must dispatch techy_rate_alerts_updated'
  );

  const dBlock1 = await ctx.apiCall('login', { email: demoAdminEmail, password: 'WrongPassword1' });
  assert.equal(dBlock1.statusCode, 429);
  assert.equal(dBlock1.data.subjectKey, demoAdminEmail);
  assert.equal(dBlock1.data.email, demoAdminEmail);
  assert.equal(dBlock1.data.alertTriggered, true);
  assert.ok(String(dBlock1.message).includes(demoAdminEmail));

  const dMeta = ctx.extractRateLimitMeta(dBlock1, 'login');
  assert.equal(dMeta.subjectKey, demoAdminEmail);
  assert.equal(dMeta.email, demoAdminEmail);

  const demoAudits = JSON.parse(ctx.localStorage.getItem('techy_audit_logs') || '[]');
  const demoRepeat = demoAudits.find((l: any) => l.action === 'RATE_LIMIT_REPEAT_BLOCKED');
  assert.ok(demoRepeat);
  assert.equal(demoRepeat.details.loginId, demoAdminEmail);
  assert.equal(demoRepeat.details.email, demoAdminEmail);

  // Super Admin resets locked Admin in demo mode
  const emps = JSON.parse(ctx.localStorage.getItem('techy_employees') || '[]');
  const sa = emps.find((e: any) => e.id === 'EMP001' || String(e.role || '').toLowerCase() === 'superadmin');
  sessionMap.set('userId', sa.id);
  sessionMap.set('userName', sa.name);
  sessionMap.set('userRole', sa.role);
  sessionMap.set('userToken', 'demo-token-sa');

  const demoAlertsBefore = await ctx.getRateLimitAlerts(false);
  assert.equal(demoAlertsBefore.data.length, 1);

  const demoResetAdmin = await ctx.unlockRateLimit('all', demoAdminEmail, { altSubjectKey: 'EMP002' });
  assert.equal(demoResetAdmin.success, true);

  const demoAlertsAfter = await ctx.getRateLimitAlerts(false);
  assert.equal(demoAlertsAfter.data.length, 0);
});


