import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

import {
  sanitizeJsonPayload,
  sanitizeSpreadsheetFormula,
  validateApiActionPayload,
  validateImageBase64,
} from './inputValidation';
import { AttendanceSubmissionSchema } from './officeIpVerify';

// Helper buffers with real magic bytes (16 bytes each)
const VALID_JPEG_B64 = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48,
]).toString('base64');

const VALID_PNG_B64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]).toString('base64');

const VALID_WEBP_B64 = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]).toString('base64');

const FAKE_RIFF_AVI_B64 = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x41, 0x56, 0x49, 0x20, 0x4c, 0x49, 0x53, 0x54,
]).toString('base64');

const HTML_DISGUISED_B64 = Buffer.from('<script>alert("xss")</script>').toString('base64');
const SVG_XSS_B64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>').toString('base64');

function loadClientApiSandbox() {
  const storage = new Map<string, string>();
  const ctx: Record<string, any> = {
    console,
    Date,
    Math,
    JSON,
    Buffer,
    atob: (b64: string) => Buffer.from(b64, 'base64').toString('binary'),
    window: { location: { protocol: 'http:', hostname: 'localhost', port: '3000' } },
    localStorage: {
      getItem: (k: string) => (storage.has(k) ? storage.get(k)! : null),
      setItem: (k: string, v: string) => storage.set(k, String(v)),
      removeItem: (k: string) => storage.delete(k),
      clear: () => storage.clear(),
    },
    sessionStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    },
    navigator: { onLine: true },
  };
  ctx.window.localStorage = ctx.localStorage;
  ctx.window.sessionStorage = ctx.sessionStorage;
  vm.createContext(ctx);
  const apiCode = fs.readFileSync(path.join(process.cwd(), 'public/js/api.js'), 'utf-8');
  vm.runInContext(apiCode, ctx);
  return ctx;
}

function loadCodeGsSandbox() {
  const ctx: Record<string, any> = {
    console,
    Date,
    Math,
    JSON,
    Logger: { log: () => {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put: () => {} }) },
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
      base64Decode: (b64: string) => {
        const buf = Buffer.from(b64, 'base64');
        // Apps Script returns signed byte array (-128..127)
        return Array.from(buf, (b) => (b > 127 ? b - 256 : b));
      },
      getUuid: () => 'test-uuid-1234',
      newBlob: (bytes: number[], mime: string, name: string) => ({ bytes, mime, name }),
    },
    DriveApp: {
      getFoldersByName: () => ({ hasNext: () => false }),
      createFolder: () => ({
        getFoldersByName: () => ({ hasNext: () => false }),
        createFolder: () => ({
          createFile: () => ({
            setSharing: () => {},
            getId: () => 'DRIVE_FILE_ID_12345',
          }),
        }),
      }),
    },
    DriveAppAccess: {},
    DriveAppPermission: {},
  };
  (ctx as any).DriveApp.Access = { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' };
  (ctx as any).DriveApp.Permission = { VIEW: 'VIEW' };
  vm.createContext(ctx);
  const gasCode = fs.readFileSync(path.join(process.cwd(), 'google-apps-script/Code.gs'), 'utf-8');
  vm.runInContext(gasCode, ctx);
  return ctx;
}

// ── 1. XSS & Unsafe HTML/URL Rendering Tests ────────────────

test('XSS: global escapeHtml, escapeJsAttr, sanitizeImageUrl & formatSafeCoord block malicious payloads', () => {
  const ctx = loadClientApiSandbox();

  // HTML escaping
  const xssHtml = '"><img src=x onerror=alert(1)><script>evil()</script>';
  const escaped = ctx.escapeHtml(xssHtml);
  assert.ok(!escaped.includes('<script>'));
  assert.ok(!escaped.includes('<img'));
  assert.ok(escaped.includes('&lt;script&gt;'));
  assert.ok(escaped.includes('&quot;'));

  // JS-inside-HTML attribute escaping
  const breakout = `O'Brien"); alert(1); // </script>`;
  const escapedAttr = ctx.escapeJsAttr(breakout);
  assert.ok(!escapedAttr.includes('"</script>'));
  assert.ok(!escapedAttr.includes('"'));
  assert.ok(escapedAttr.includes("\\'"));
  assert.ok(escapedAttr.includes('\\x3c/script\\x3e'));

  // URL sanitization blocks javascript:, SVG data URI, HTML data URI, control chars
  assert.equal(ctx.sanitizeImageUrl('javascript:alert(1)'), '');
  assert.equal(ctx.sanitizeImageUrl(`data:image/svg+xml;base64,${SVG_XSS_B64}`), '');
  assert.equal(ctx.sanitizeImageUrl(`data:text/html;base64,${HTML_DISGUISED_B64}`), '');
  assert.equal(ctx.sanitizeImageUrl('https://example.com/a.jpg\r\nSet-Cookie: x=1'), '');

  // Allows valid HTTPS & raster image data URIs
  assert.equal(
    ctx.sanitizeImageUrl(`data:image/jpeg;base64,${VALID_JPEG_B64}`),
    `data:image/jpeg;base64,${VALID_JPEG_B64}`
  );
  assert.equal(
    ctx.sanitizeImageUrl('https://drive.google.com/uc?id=1234567890abcd'),
    'https://drive.google.com/uc?id=1234567890abcd'
  );

  // Coordinate validation blocks JS/HTML injection in map links
  assert.equal(ctx.formatSafeCoord('10.5" onclick="alert(1)', 90), null);
  assert.equal(ctx.formatSafeCoord(999, 90), null);
  assert.equal(ctx.formatSafeCoord(12.9716, 90), 12.9716);
});

test('XSS: showToast in admin.js & student.js uses textContent (never innerHTML)', () => {
  const adminSrc = fs.readFileSync(path.join(process.cwd(), 'public/js/admin.js'), 'utf-8');
  const studentSrc = fs.readFileSync(path.join(process.cwd(), 'public/js/student.js'), 'utf-8');

  assert.ok(!adminSrc.includes('toast.innerHTML'), 'admin.js showToast must not use innerHTML');
  assert.ok(!studentSrc.includes('toast.innerHTML'), 'student.js showToast must not use innerHTML');
  assert.ok(adminSrc.includes('toastText.textContent'), 'admin.js showToast must use textContent');
  assert.ok(studentSrc.includes('toastText.textContent'), 'student.js showToast must use textContent');
});

test('XSS: assets.js escapes malicious brand, model, serial, and textarea specs in edit forms', () => {
  const ctx = loadClientApiSandbox();
  ctx.document = { getElementById: () => null };
  const assetsCode = fs.readFileSync(path.join(process.cwd(), 'public/js/assets.js'), 'utf-8');
  vm.runInContext(assetsCode, ctx);

  const maliciousAsset = {
    categoryId: 'CAT_HARDWARE',
    brand: '"><img src=x onerror=alert(1)>',
    model: '"><svg onload=alert(2)>',
    serialNumber: 'SN" onmouseover="alert(3)',
    specifications: '</textarea><script>alert(4)</script>',
  };

  const rendered = ctx.renderDynamicAssetFormFields('CAT_HARDWARE', maliciousAsset);
  assert.ok(!rendered.includes('<img src=x'), 'Unescaped <img> found in asset input');
  assert.ok(!rendered.includes('<svg onload'), 'Unescaped <svg> found in asset input');
  assert.ok(!rendered.includes('</textarea><script>'), 'Unescaped </textarea><script> breakout found');
  assert.ok(rendered.includes('&lt;/textarea&gt;&lt;script&gt;'));
  assert.ok(rendered.includes('&quot;&gt;&lt;img'));
});

// ── 2. Spreadsheet & CSV Formula Injection Tests ────────────

test('Formula Injection: Code.gs sanitizeSheetCell & lib sanitizeSpreadsheetFormula neutralize all triggers', () => {
  const gas = loadCodeGsSandbox();
  const dangerousPayloads = [
    "=CMD|' /C calc'!A0",
    '=HYPERLINK("http://evil.example","Click")',
    '+1+1',
    '-2+3+cmd|\' /C calc\'!A0',
    '@SUM(1+1)*cmd|\' /C calc\'!A0',
    '|calc',
    '\t=1+1',
    '\r=1+1',
    '\n+1+1',
    '  =1+1',
  ];

  for (const p of dangerousPayloads) {
    const gasOut = gas.sanitizeSheetCell(p);
    const libOut = sanitizeSpreadsheetFormula(p);
    assert.ok(gasOut.startsWith("'"), `Code.gs failed to neutralize formula payload: ${JSON.stringify(p)}`);
    assert.ok(libOut.startsWith("'"), `lib failed to neutralize formula payload: ${JSON.stringify(p)}`);
  }

  // NUL bytes stripped, safe text untouched
  assert.equal(gas.sanitizeSheetCell('Normal Name\u0000'), 'Normal Name');
  assert.equal(gas.sanitizeSheetCell('Techythrone Academy'), 'Techythrone Academy');
});

test('Formula Injection: audit-trail.js CSV export neutralizes leading formula characters', () => {
  const auditSrc = fs.readFileSync(path.join(process.cwd(), 'public/js/audit-trail.js'), 'utf-8');
  assert.ok(
    auditSrc.includes("str = \"'\" + str;"),
    'audit-trail.js csvCell must prepend single quote to formula-triggering cells'
  );
  assert.ok(
    auditSrc.includes('[=+\\-@|]'),
    'audit-trail.js csvCell must guard =, +, -, @, and | triggers'
  );
});

// ── 3. File / Image Upload Security Tests ───────────────────

test('Upload Security: validates JPEG/PNG/WebP magic bytes and rejects SVG, HTML, AVI-RIFF, MIME spoof, and >5MB', () => {
  const gas = loadCodeGsSandbox();
  const client = loadClientApiSandbox();

  // Valid images pass across all 3 layers (Next.js, Code.gs, Client/Demo)
  const validUploads = [
    `data:image/jpeg;base64,${VALID_JPEG_B64}`,
    `data:image/png;base64,${VALID_PNG_B64}`,
    `data:image/webp;base64,${VALID_WEBP_B64}`,
  ];
  for (const img of validUploads) {
    assert.equal(validateImageBase64(img).valid, true, 'Next.js validator should accept valid image');
    assert.equal(gas.validateImagePayloadServer(img), null, 'Code.gs validator should accept valid image');
    assert.equal(client.validateImageDataUrlClient(img), null, 'Client validator should accept valid image');
  }

  // Malicious / spoofed uploads rejected across all 3 layers
  const maliciousUploads = [
    `data:image/svg+xml;base64,${SVG_XSS_B64}`,
    `data:text/html;base64,${HTML_DISGUISED_B64}`,
    `data:image/png;base64,${HTML_DISGUISED_B64}`, // HTML disguised as PNG
    `data:image/webp;base64,${FAKE_RIFF_AVI_B64}`, // RIFF/AVI disguised as WebP
    `data:image/png;base64,${VALID_JPEG_B64}`, // MIME mismatch (JPEG bytes claiming PNG)
    `data:image/jpeg;base64,${'A'.repeat(7_300_000)}`, // Oversized >5MB
  ];
  for (const bad of maliciousUploads) {
    assert.equal(validateImageBase64(bad).valid, false, `Next.js must reject: ${bad.slice(0, 40)}`);
    assert.notEqual(gas.validateImagePayloadServer(bad), null, `Code.gs must reject: ${bad.slice(0, 40)}`);
    assert.notEqual(client.validateImageDataUrlClient(bad), null, `Client must reject: ${bad.slice(0, 40)}`);
  }

  // AttendanceSubmissionSchema rejects SVG/spoofed photoBase64 at Next.js route boundary
  const badCheckIn = AttendanceSubmissionSchema.safeParse({
    empId: 'EMP002',
    latitude: 12.9716,
    longitude: 77.5946,
    accuracy: 15,
    timestamp: Date.now(),
    photoBase64: `data:image/svg+xml;base64,${SVG_XSS_B64}`,
  });
  assert.equal(badCheckIn.success, false, 'AttendanceSubmissionSchema must reject SVG uploads');
});

// ── 4. Multi-Module Server & Client Input Validation Tests ──

test('Input Validation: prototype-pollution keys and NUL bytes stripped recursively', () => {
  const raw = JSON.parse('{"name":"Alice\\u0000","__proto__":{"isAdmin":true},"nested":{"constructor":{"polluted":1},"ok":"yes"}}');
  const cleaned = sanitizeJsonPayload(raw) as Record<string, any>;
  assert.equal(cleaned.name, 'Alice');
  assert.equal(Object.prototype.hasOwnProperty.call(cleaned, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(cleaned.nested, 'constructor'), false);
  assert.equal(cleaned.nested.ok, 'yes');
});

test('Input Validation: rejects invalid inputs across Employees, Leaves, Assets, Tasks, Attendance & Settings', () => {
  const gas = loadCodeGsSandbox();
  const client = loadClientApiSandbox();

  const invalidCases: Array<[string, Record<string, unknown>, string]> = [
    ['addEmployee', { name: 'Bob', email: 'not-an-email', password: 'password123' }, 'invalid email'],
    ['addEmployee', { name: 'Bob', email: 'bob@example.com', password: '123' }, 'short password'],
    ['addEmployee', { name: 'Bob', email: 'bob@example.com', password: 'password123', workMode: 'hacked' }, 'invalid workMode'],
    ['submitLeave', { date: '2026-02-31', reason: 'Sick leave' }, 'nonexistent calendar date'],
    ['submitLeave', { date: '2026-05-10', reason: 'no' }, 'too short leave reason'],
    ['updateLeave', { leaveId: 'LV001', status: 'HackedStatus' }, 'invalid leave status'],
    ['addAsset', { name: 'Laptop', categoryId: 'CAT01', purchaseCost: -500 }, 'negative asset cost'],
    ['addAsset', { name: 'Laptop', categoryId: 'CAT01', status: 'stolen_hacked' }, 'invalid asset status'],
    ['createTask', { title: 'Audit', priority: 'super_critical' }, 'invalid task priority'],
    ['updateTaskStatus', { taskId: 'T1', progress: 180 }, 'out-of-range task progress'],
    ['checkIn', { lat: 199, lng: 77.5 }, 'out-of-range latitude'],
    ['updateSettings', { evilInjectedKey: 'malicious' }, 'disallowed setting key'],
    ['updateSettings', { officeStartTime: '99:99' }, 'invalid HH:MM time'],
    ['createRole', { roleName: 'Custom', color: 'javascript:alert(1)' }, 'invalid hex color'],
    ['updateBranchStatus', { branchId: 'BR1', status: '=1+1' }, 'formula in branch status'],
  ];

  for (const [action, payload, label] of invalidCases) {
    assert.equal(
      validateApiActionPayload(action, payload).valid,
      false,
      `Next.js validator must reject ${action} (${label})`
    );
    assert.notEqual(
      gas.validateActionInputServer(action, payload),
      null,
      `Code.gs validator must reject ${action} (${label})`
    );
    assert.notEqual(
      client.validateClientActionInput(action, payload),
      null,
      `Client validator must reject ${action} (${label})`
    );
  }

  // Valid payloads pass cleanly across all 3 layers
  const validCases: Array<[string, Record<string, unknown>]> = [
    ['addEmployee', { name: 'Jane Doe', email: 'jane@techythrone.com', password: 'Password123!', workMode: 'hybrid', status: 'active' }],
    ['submitLeave', { date: '2026-06-15', reason: 'Medical appointment' }],
    ['addAsset', { name: 'MacBook Pro 14', categoryId: 'CAT_HW', purchaseCost: 145000, status: 'available' }],
    ['createTask', { title: 'Prepare quarterly report', priority: 'high', progress: 25, dueDate: '2026-07-01' }],
    ['updateSettings', { officeStartTime: '09:00', lateThreshold: '15', geofenceMode: 'flag', officeLat: '12.9716', officeLng: '77.5946' }],
    ['updateBranchStatus', { branchId: 'BR1', status: 'active' }],
  ];
  for (const [action, payload] of validCases) {
    assert.equal(validateApiActionPayload(action, payload).valid, true, `Next.js must allow valid ${action}`);
    assert.equal(gas.validateActionInputServer(action, payload), null, `Code.gs must allow valid ${action}`);
    assert.equal(client.validateClientActionInput(action, payload), null, `Client must allow valid ${action}`);
  }
});

// ── 5. Form Symbol Restrictions & Password Character Policy ─

test('Form Symbol Policy: real-time FormInputGuard sanitizer enforces allowed symbols per field type', async () => {
  const { sanitizeFieldValue } = await import('../components/FormInputGuard');

  // General form fields: only letters, numbers, spaces, and - . /
  assert.equal(
    sanitizeFieldValue('Hello*@}[}][[]!#$%^&*()_+=;:"\'<>?\\|~`, - . / 123', 'general', false),
    'Hello - . / 123'
  );
  assert.equal(
    sanitizeFieldValue('Line 1 - Block-A/2.1\nLine 2 *@}[}][[]', 'general', true),
    'Line 1 - Block-A/2.1\nLine 2 '
  );
  assert.equal(
    sanitizeFieldValue('Single\nLine', 'general', false),
    'SingleLine'
  );

  // Password fields: disallow ONLY - , " ' while allowing other standard password symbols
  assert.equal(
    sanitizeFieldValue(`Pass@2026!#$%*_+./-,"'`, 'password', false),
    'Pass@2026!#$%*_+./'
  );

  // Email fields: allow letters, numbers, @ . - _ and strip invalid symbols
  assert.equal(
    sanitizeFieldValue('user.name_1-a@company.co*@}[}][[]', 'email', false),
    'user.name_1-a@company.co'
  );

  // Skipped/exempt fields remain untouched
  assert.equal(
    sanitizeFieldValue('https://script.google.com/macros/s/AKfycb?a=1&b=2', 'skip', false),
    'https://script.google.com/macros/s/AKfycb?a=1&b=2'
  );
});

test('Form Symbol Policy: server, Code.gs, and client APIs block disallowed symbols in all forms and - , " \' in passwords', () => {
  const gas = loadCodeGsSandbox();
  const client = loadClientApiSandbox();

  const disallowedGeneralCases: Array<[string, Record<string, unknown>, string]> = [
    ['addEmployee', { name: 'John*@}[}][[]', email: 'john@example.com', password: 'Password123!' }, 'employee name symbols'],
    ['addEmployee', { name: 'John Doe', email: 'john@example.com', password: 'Password123!', department: 'R&D [Core]' }, 'employee department symbols'],
    ['addEmployee', { name: 'John Doe', email: 'john@example.com', password: 'Password123!', branch: 'HQ@1' }, 'employee branch symbols'],
    ['addEmployee', { name: 'John Doe', email: 'john@example.com', password: 'Password123!', phone: '+91 (987) 654' }, 'employee phone disallowed symbols'],
    ['updateEmployee', { empId: 'EMP002', name: 'Alice$Admin' }, 'updateEmployee name symbols'],
    ['submitLeave', { date: '2026-06-15', reason: 'Medical leave *@}[}][[]' }, 'leave reason symbols'],
    ['updateLeave', { leaveId: 'LV001', status: 'Approved', adminNotes: 'Approved! #1' }, 'leave adminNotes symbols'],
    ['addAsset', { name: 'Laptop [Pro]*', categoryId: 'CAT_HW' }, 'asset name symbols'],
    ['addAsset', { name: 'Laptop Pro', categoryId: 'CAT_HW', serialNumber: 'SN@123}[' }, 'asset serialNumber symbols'],
    ['updateAsset', { assetId: 'AST001', notes: 'Check *screen* & battery' }, 'updateAsset notes symbols'],
    ['assignAsset', { assetId: 'AST001', empId: 'EMP002', notes: 'Issued @ desk #4' }, 'assignAsset notes symbols'],
    ['addAssetCategory', { name: 'Hardware & Gear' }, 'asset category name symbols'],
    ['updateAssetCategory', { categoryId: 'CAT01', description: 'Monitors, laptops!' }, 'asset category description symbols'],
    ['createTask', { title: 'Design poster *@}[}][[]' }, 'task title symbols'],
    ['updateTask', { taskId: 'TSK001', description: 'Fix layout [urgent]!' }, 'task description symbols'],
    ['updateTaskStatus', { taskId: 'TSK001', completionNotes: 'Done 100%!' }, 'task completionNotes symbols'],
    ['updateTaskStatus', { taskId: 'TSK001', adminReply: 'Great job, approved!' }, 'task adminReply symbols'],
    ['updateSettings', { companyName: 'Techythrone *Labs*' }, 'settings companyName symbols'],
    ['createRole', { roleName: 'Lead [Ops]', color: '#7C3AED' }, 'role name symbols'],
    ['updateRole', { roleId: 'ROLE_1', description: 'Manages team #1' }, 'role description symbols'],
    ['addBranch', { name: 'North @ Hub', code: 'NH01' }, 'branch name symbols'],
    ['addBranch', { name: 'North Hub', code: 'NH_01' }, 'branch code underscore'],
    ['saveCalendarEvent', { date: '2026-08-15', title: 'Townhall *All*' }, 'calendar title symbols'],
    ['saveCalendarEvent', { date: '2026-08-15', title: 'Townhall', notes: 'Join @ 10:00' }, 'calendar notes symbols'],
    ['saveCalendarBatch', { events: [{ date: '2026-08-15', title: 'Holiday [National]' }] }, 'calendar batch title symbols'],
  ];

  for (const [action, payload, label] of disallowedGeneralCases) {
    assert.equal(
      validateApiActionPayload(action, payload).valid,
      false,
      `Server validator must reject disallowed symbols in ${action} (${label})`
    );
    assert.notEqual(
      gas.validateActionInputServer(action, payload),
      null,
      `Code.gs validator must reject disallowed symbols in ${action} (${label})`
    );
    assert.notEqual(
      client.validateClientActionInput(action, payload),
      null,
      `Client validator must reject disallowed symbols in ${action} (${label})`
    );
  }

  // Allowed general form inputs containing letters, numbers, spaces, and - . /
  const allowedGeneralCases: Array<[string, Record<string, unknown>]> = [
    ['addEmployee', { name: 'Dr. Jane-Doe', email: 'jane.doe@techythrone.com', password: 'Pass@2026!#$*', department: 'Design / UI-UX', branch: 'Block-A / Floor 2.1', phone: '91-98765.43210/1' }],
    ['submitLeave', { date: '2026-06-15', reason: 'Medical check-up at St. Mary / Ward 2.1' }],
    ['addAsset', { name: 'MacBook Pro 14.2 - M3/Max', categoryId: 'CAT_HW', serialNumber: 'SN-2026/04.01', notes: 'Issued 12/06/2026 - Desk 4.2' }],
    ['assignAsset', { assetId: 'AST001', empId: 'EMP002', notes: 'Assigned on 12/06/2026 - Room 3.1' }],
    ['createTask', { title: 'Poster v2.1 - Final/Review', description: 'Deliver assets for Q3 - Phase 1.2 / Web' }],
    ['updateSettings', { companyName: 'Techythrone - Ops / Div 2.0' }],
    ['createRole', { roleName: 'Lead - Ops/QA', description: 'Handles QA v2.0 - Team A/B', color: '#7C3AED' }],
    ['addBranch', { name: 'Main Campus - Wing A/2.0', code: 'MC-A/2.0' }],
    ['saveCalendarEvent', { date: '2026-08-15', title: 'Release v2.5 - Go/No-Go', notes: 'Room 1.2 - Team A/B' }],
  ];

  for (const [action, payload] of allowedGeneralCases) {
    assert.equal(
      validateApiActionPayload(action, payload).valid,
      true,
      `Server validator must allow - . / in ${action}`
    );
    assert.equal(
      gas.validateActionInputServer(action, payload),
      null,
      `Code.gs validator must allow - . / in ${action}`
    );
    assert.equal(
      client.validateClientActionInput(action, payload),
      null,
      `Client validator must allow - . / in ${action}`
    );
  }

  // Passwords must reject - , " ' across login, addEmployee, updateEmployee, changePassword
  const forbiddenPasswords = ['Pass-1234', 'Pass,1234', 'Pass"1234', "Pass'1234"];
  for (const badPw of forbiddenPasswords) {
    const pwPayloads: Array<[string, Record<string, unknown>]> = [
      ['login', { email: 'user@example.com', password: badPw }],
      ['addEmployee', { name: 'Jane Doe', email: 'jane@example.com', password: badPw }],
      ['updateEmployee', { empId: 'EMP002', password: badPw }],
      ['changePassword', { oldPassword: 'OldPass@123', newPassword: badPw }],
    ];
    for (const [action, payload] of pwPayloads) {
      assert.equal(
        validateApiActionPayload(action, payload).valid,
        false,
        `Server validator must reject forbidden password char (${badPw}) in ${action}`
      );
      assert.notEqual(
        gas.validateActionInputServer(action, payload),
        null,
        `Code.gs validator must reject forbidden password char (${badPw}) in ${action}`
      );
      assert.notEqual(
        client.validateClientActionInput(action, payload),
        null,
        `Client validator must reject forbidden password char (${badPw}) in ${action}`
      );
    }
  }

  // Passwords with other symbols (@ ! # $ % ^ & * _ + . /) are allowed
  const validPw = 'Sec@re!#$%*_+./9';
  const validPwPayloads: Array<[string, Record<string, unknown>]> = [
    ['login', { email: 'user@example.com', password: validPw }],
    ['addEmployee', { name: 'Jane Doe', email: 'jane@example.com', password: validPw }],
    ['updateEmployee', { empId: 'EMP002', password: validPw }],
    ['changePassword', { oldPassword: 'OldPass@123!', newPassword: validPw }],
  ];
  for (const [action, payload] of validPwPayloads) {
    assert.equal(validateApiActionPayload(action, payload).valid, true, `Server validator must allow valid password in ${action}`);
    assert.equal(gas.validateActionInputServer(action, payload), null, `Code.gs validator must allow valid password in ${action}`);
    assert.equal(client.validateClientActionInput(action, payload), null, `Client validator must allow valid password in ${action}`);
  }
});

