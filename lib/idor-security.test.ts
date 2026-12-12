import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { NextRequest } from 'next/server';

import * as apiProxyRoute from '../app/api/route';
import * as backendConfigRoute from '../app/api/backend-config/route';
import * as mapsConfigRoute from '../app/api/maps-config/route';
import * as checkInRoute from '../app/api/attendance/check-in/route';
import * as checkOutRoute from '../app/api/attendance/check-out/route';
import * as reverseGeocodeRoute from '../app/api/reverse-geocode/route';

// ============================================================
// SUITE 1: Google Apps Script (Code.gs) In-Memory Harness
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
      for (let c = 0; c < this.numCols; c++) {
        slice.push(rowData[this.col - 1 + c] ?? '');
      }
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

  constructor(name: string) {
    this.name = name;
  }

  getName() { return this.name; }
  getLastRow() { return this.rows.length; }
  getLastColumn() {
    return this.rows.reduce((max, r) => Math.max(max, r.length), 0);
  }
  getDataRange() {
    const numRows = Math.max(1, this.getLastRow());
    const numCols = Math.max(1, this.getLastColumn());
    return new MockRange(this, 1, 1, numRows, numCols);
  }
  getRange(row: number, col: number, numRows = 1, numCols = 1) {
    return new MockRange(this, row, col, numRows, numCols);
  }
  appendRow(arr: any[]) {
    this.rows.push([...arr]);
  }
  deleteRow(rowNum: number) {
    if (rowNum >= 1 && rowNum <= this.rows.length) {
      this.rows.splice(rowNum - 1, 1);
    }
  }
  setFrozenRows() {}
  autoResizeColumns() {}
}

function createGasHarness() {
  const code = fs.readFileSync('./google-apps-script/Code.gs', 'utf-8');
  const sheets = new Map<string, MockSheet>();
  const cacheStore = new Map<string, string>();
  const propsStore: Record<string, string> = {
    SPREADSHEET_ID: 'TEST_SHEET_ID',
    SERVER_SECRET: 'Test_Unit_HMAC_Secret_2026',
    SYSTEM_SALT: 'Test_Unit_Salt_2026',
  };

  const mockSpreadsheet = {
    getSheetByName: (name: string) => sheets.get(name) || null,
    insertSheet: (name: string) => {
      const sh = new MockSheet(name);
      sheets.set(name, sh);
      return sh;
    },
    getSpreadsheetTimeZone: () => 'UTC',
  };

  const sandbox: Record<string, any> = {
    console,
    Date,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    JSON,
    RegExp,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    Logger: { log: () => {} },
    Session: { getScriptTimeZone: () => 'UTC' },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => (k in propsStore ? propsStore[k] : null),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k: string) => (cacheStore.has(k) ? cacheStore.get(k)! : null),
        put: (k: string, v: string) => { cacheStore.set(k, v); },
        remove: (k: string) => { cacheStore.delete(k); },
      }),
    },
    SpreadsheetApp: {
      openById: () => mockSpreadsheet,
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt: string) => ({
        _txt: txt,
        setMimeType() { return this; },
        getContent() { return this._txt; },
      }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF-8' },
      computeHmacSha256Signature: (data: string, secret: string) => {
        const buf = crypto.createHmac('sha256', secret).update(data, 'utf8').digest();
        return Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
      },
      computeDigest: (_alg: string, str: string) => {
        const buf = crypto.createHash('sha256').update(str, 'utf8').digest();
        return Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
      },
      base64Encode: (input: string | number[]) => {
        if (typeof input === 'string') return Buffer.from(input, 'utf8').toString('base64');
        const bytes = input.map((b) => (b < 0 ? b + 256 : b));
        return Buffer.from(bytes).toString('base64');
      },
      base64Decode: (b64: string) => {
        return Array.from(Buffer.from(b64, 'base64'));
      },
      newBlob: (bytes: number[]) => ({
        getDataAsString: () => Buffer.from(bytes.map((b) => (b < 0 ? b + 256 : b))).toString('utf8'),
      }),
      formatDate: (d: Date, _tz: string, fmt: string) => {
        const dt = d instanceof Date ? d : new Date(d);
        if (fmt === 'yyyy-MM-dd') return dt.toISOString().slice(0, 10);
        return dt.toISOString().slice(11, 16);
      },
    },
  };

  vm.runInNewContext(code, sandbox);
  sandbox.setupSheets();

  // Seed a realistic multi-team organization:
  // EMP001: Super Admin
  // EMP002: Admin
  // EMP010: Team Lead Alpha (Team Alpha: EMP020, EMP021)
  // EMP011: Team Manager Beta (Team Beta: EMP030, EMP031)
  // EMP020: Employee Alpha 1 (trainee, leaderId = EMP010)
  // EMP021: Employee Alpha 2 (trainee, leaderId = EMP010)
  // EMP030: Employee Beta 1 (trainee, leaderId = EMP011)
  // EMP099: Inactive Employee (status = inactive)
  const empSheet = mockSpreadsheet.getSheetByName('Employees')!;
  const headers = empSheet.rows[0];
  const makeRow = (obj: Record<string, any>) => headers.map((h) => (h in obj ? obj[h] : ''));
  // Keep header row, replace default rows with deterministic multi-team fixtures
  empSheet.rows = [headers];
  const hp = (pw: string) => sandbox.hashPassword(pw);

  const fixtures = [
    { id: 'EMP001', name: 'Super Admin', email: 'super@test.com', password: hp('super123'), department: 'Executive', phone: '9000000001', role: 'superadmin', joiningDate: '2026-01-01', status: 'active', workMode: 'onsite', branch: 'HQ', allowMultipleLogin: true, leaderId: '' },
    { id: 'EMP002', name: 'Company Admin', email: 'admin@test.com', password: hp('admin123'), department: 'HR', phone: '9000000002', role: 'admin', joiningDate: '2026-01-02', status: 'active', workMode: 'onsite', branch: 'HQ', allowMultipleLogin: false, leaderId: 'EMP001' },
    { id: 'EMP010', name: 'Leader Alpha', email: 'leaderA@test.com', password: hp('leadA123'), department: 'Engineering', phone: '9000000010', role: 'teamlead', joiningDate: '2026-01-10', status: 'active', workMode: 'onsite', branch: 'HQ', allowMultipleLogin: false, leaderId: 'EMP002' },
    { id: 'EMP011', name: 'Manager Beta', email: 'managerB@test.com', password: hp('mgrB123'), department: 'Engineering', phone: '9000000011', role: 'teammanager', joiningDate: '2026-01-11', status: 'active', workMode: 'onsite', branch: 'HQ', allowMultipleLogin: false, leaderId: 'EMP002' },
    { id: 'EMP020', name: 'Emp Alpha One', email: 'empA1@test.com', password: hp('empA123'), department: 'Engineering', phone: '9000000020', role: 'trainee', joiningDate: '2026-02-01', status: 'active', workMode: 'onsite', branch: 'HQ', allowMultipleLogin: false, leaderId: 'EMP010' },
    { id: 'EMP021', name: 'Emp Alpha Two', email: 'empA2@test.com', password: hp('empA223'), department: 'Engineering', phone: '9000000021', role: 'trainee', joiningDate: '2026-02-02', status: 'active', workMode: 'onsite', branch: 'HQ', allowMultipleLogin: false, leaderId: 'EMP010' },
    { id: 'EMP030', name: 'Emp Beta One', email: 'empB1@test.com', password: hp('empB123'), department: 'Engineering', phone: '9000000030', role: 'trainee', joiningDate: '2026-02-03', status: 'active', workMode: 'onsite', branch: 'HQ', allowMultipleLogin: false, leaderId: 'EMP011' },
    { id: 'EMP099', name: 'Inactive User', email: 'inactive@test.com', password: hp('inact123'), department: 'Engineering', phone: '9000000099', role: 'trainee', joiningDate: '2026-02-09', status: 'inactive', workMode: 'onsite', branch: 'HQ', allowMultipleLogin: false, leaderId: 'EMP010' },
  ];
  fixtures.forEach((f) => empSheet.appendRow(makeRow(f)));

  const callPost = (action: string, data: Record<string, any> = {}, token?: string) => {
    const body = { action, token: token || '', data };
    const out = sandbox.doPost({ postData: { contents: JSON.stringify(body) } });
    return JSON.parse(out.getContent());
  };

  return { sandbox, mockSpreadsheet, callPost };
}

test('Suite 1 (Code.gs): Multi-user, multi-team IDOR & RBAC enforcement across all modules', () => {
  const { sandbox, mockSpreadsheet, callPost } = createGasHarness();

  // 1. Login all accounts
  const superLogin = callPost('login', { email: 'super@test.com', password: 'super123' });
  const adminLogin = callPost('login', { email: 'admin@test.com', password: 'admin123' });
  const leadALogin = callPost('login', { email: 'leaderA@test.com', password: 'leadA123' });
  const mgrBLogin = callPost('login', { email: 'managerB@test.com', password: 'mgrB123' });
  const empA1Login = callPost('login', { email: 'empA1@test.com', password: 'empA123' });
  const empB1Login = callPost('login', { email: 'empB1@test.com', password: 'empB123' });
  const inactiveLogin = callPost('login', { email: 'inactive@test.com', password: 'inact123' });

  assert.equal(superLogin.success, true);
  assert.equal(adminLogin.success, true);
  assert.equal(leadALogin.success, true);
  assert.equal(mgrBLogin.success, true);
  assert.equal(empA1Login.success, true);
  assert.equal(empB1Login.success, true);
  assert.equal(inactiveLogin.success, false);

  const superToken = superLogin.data.token;
  const adminToken = adminLogin.data.token;
  const leadAToken = leadALogin.data.token;
  const mgrBToken = mgrBLogin.data.token;
  const empA1Token = empA1Login.data.token;
  const empB1Token = empB1Login.data.token;

  // 2. Authentication integrity: missing, forged, tampered, and demo tokens get 401
  assert.equal(callPost('getProfile', { empId: 'EMP020' }).statusCode, 401);
  assert.equal(callPost('getProfile', { empId: 'EMP020' }, 'demo-token-12345').statusCode, 401);
  assert.equal(callPost('getProfile', { empId: 'EMP020' }, empA1Token + 'TAMPER').statusCode, 401);

  // Seed records across Team Alpha (EMP020) and Team Beta (EMP030)
  // Attendance check-ins
  assert.equal(
    callPost('checkIn', { empId: 'EMP020', lat: 11.2588, lng: 75.7804, accuracy: 20, timestamp: Date.now() }, empA1Token).success,
    true
  );
  assert.equal(
    callPost('checkIn', { empId: 'EMP030', lat: 11.2588, lng: 75.7804, accuracy: 20, timestamp: Date.now() }, empB1Token).success,
    true
  );
  // Leaves
  const leaveA1 = callPost('submitLeave', { date: '2026-12-20', reason: 'Medical' }, empA1Token);
  const leaveB1 = callPost('submitLeave', { date: '2026-12-21', reason: 'Personal' }, empB1Token);
  const leaveLeadA = callPost('submitLeave', { date: '2026-12-22', reason: 'Vacation' }, leadAToken);
  assert.equal(leaveA1.success, true);
  assert.equal(leaveB1.success, true);
  assert.equal(leaveLeadA.success, true);
  const leaveA1Id = leaveA1.data.requestId;
  const leaveB1Id = leaveB1.data.requestId;
  const leaveLeadAId = leaveLeadA.data.requestId;

  // Assets & assignments (with sensitive licenseKey + purchaseCost)
  const assetA = callPost('addAsset', {
    name: 'MacBook Pro Alpha',
    categoryId: 'CAT001',
    serialNumber: 'SN-ALPHA-1',
    licenseKey: 'SECRET-KEY-ALPHA-9999',
    purchaseCost: 2499
  }, adminToken);
  const assetB = callPost('addAsset', {
    name: 'ThinkPad Beta',
    categoryId: 'CAT001',
    serialNumber: 'SN-BETA-1',
    licenseKey: 'SECRET-KEY-BETA-8888',
    purchaseCost: 1899
  }, adminToken);
  assert.equal(assetA.success, true);
  assert.equal(assetB.success, true);
  assert.equal(callPost('assignAsset', { assetId: assetA.data.assetId, empId: 'EMP020' }, adminToken).success, true);
  assert.equal(callPost('assignAsset', { assetId: assetB.data.assetId, empId: 'EMP030' }, adminToken).success, true);

  // Tasks (assigned to Team Alpha vs Team Beta)
  const taskA = callPost('createTask', { title: 'Alpha Task', assignedTo: 'EMP020', dueDate: '2026-12-25' }, leadAToken);
  const taskB = callPost('createTask', { title: 'Beta Task', assignedTo: 'EMP030', dueDate: '2026-12-25' }, mgrBToken);
  assert.equal(taskA.success, true);
  assert.equal(taskB.success, true);
  const taskAId = taskA.data.taskId;
  const taskBId = taskB.data.taskId;

  // ── 3. EMPLOYEE (EMP020) ISOLATION TESTS ──
  // Can view own profile/attendance/leaves/assets/tasks
  const empSelfProfile = callPost('getProfile', { empId: 'EMP020' }, empA1Token);
  assert.equal(empSelfProfile.success, true);
  assert.equal(empSelfProfile.data.id, 'EMP020');
  assert.equal('password' in empSelfProfile.data, false);

  // Cross-employee IDOR blocked with 404
  assert.equal(callPost('getProfile', { empId: 'EMP030' }, empA1Token).statusCode, 404);
  assert.equal(callPost('getProfile', { empId: 'EMP021' }, empA1Token).statusCode, 404);
  assert.equal(callPost('getAttendance', { empId: 'EMP030' }, empA1Token).statusCode, 404);
  assert.equal(callPost('getTodayAttendance', { empId: 'EMP030' }, empA1Token).statusCode, 404);
  assert.equal(callPost('getLeaves', { empId: 'EMP030' }, empA1Token).statusCode, 404);
  assert.equal(callPost('getTasks', { empId: 'EMP030' }, empA1Token).statusCode, 404);
  assert.equal(callPost('getAssetAssignments', { empId: 'EMP030' }, empA1Token).statusCode, 404);

  // Employee assets strictly self-only AND sensitive fields (licenseKey, purchaseCost) stripped
  const empAssets = callPost('getAssets', {}, empA1Token);
  assert.equal(empAssets.success, true);
  assert.equal(empAssets.data.length, 1);
  assert.equal(empAssets.data[0].assetId, assetA.data.assetId);
  assert.equal('licenseKey' in empAssets.data[0], false);
  assert.equal('purchaseCost' in empAssets.data[0], false);

  // Employee tasks strictly self-only; cannot update another user's task (404); cannot write adminReply
  const empTasks = callPost('getTasks', {}, empA1Token);
  assert.equal(empTasks.success, true);
  assert.equal(empTasks.data.every((t: any) => t.assignedTo === 'EMP020'), true);
  assert.equal(callPost('updateTaskStatus', { taskId: taskBId, status: 'completed' }, empA1Token).statusCode, 404);
  const empSelfTaskUpdate = callPost('updateTaskStatus', {
    taskId: taskAId,
    status: 'in_progress',
    progress: 50,
    adminReply: 'SPOOFED_SUPERVISOR_NOTE'
  }, empA1Token);
  assert.equal(empSelfTaskUpdate.success, true);
  assert.notEqual(empSelfTaskUpdate.data.adminReply, 'SPOOFED_SUPERVISOR_NOTE');

  // Employee role denials return 403 (even when spoofing callerRole: 'superadmin')
  assert.equal(callPost('getEmployees', { callerRole: 'superadmin' }, empA1Token).statusCode, 403);
  assert.equal(callPost('getAllAttendance', { callerRole: 'superadmin' }, empA1Token).statusCode, 403);
  assert.equal(callPost('getDashboardStats', {}, empA1Token).statusCode, 403);
  assert.equal(callPost('getAllLeaves', {}, empA1Token).statusCode, 403);
  assert.equal(callPost('updateLeave', { requestId: leaveA1Id, status: 'Approved' }, empA1Token).statusCode, 403);
  assert.equal(callPost('createTask', { title: 'Spoof', assignedTo: 'EMP021' }, empA1Token).statusCode, 403);
  assert.equal(callPost('deleteTask', { taskId: taskAId }, empA1Token).statusCode, 403);
  assert.equal(callPost('addAsset', { name: 'Hack' }, empA1Token).statusCode, 403);
  assert.equal(callPost('updateSettings', { officeStartTime: '12:00' }, empA1Token).statusCode, 403);
  assert.equal(callPost('getAuditLogs', {}, empA1Token).statusCode, 403);

  // Employee impersonation attempts return 403
  assert.equal(
    callPost('checkIn', { empId: 'EMP030', lat: 11.2588, lng: 75.7804, accuracy: 20, timestamp: Date.now() }, empA1Token).statusCode,
    403
  );
  assert.equal(callPost('submitLeave', { empId: 'EMP030', date: '2026-12-28', reason: 'Spoof' }, empA1Token).statusCode, 403);
  assert.equal(callPost('changePassword', { empId: 'EMP030', newPassword: 'hacked' }, empA1Token).statusCode, 403);

  // Employee cannot bypass single-login rule by injecting allowMultipleLogin: true
  assert.equal(
    callPost('checkOut', { empId: 'EMP020', lat: 11.2588, lng: 75.7804, accuracy: 20, timestamp: Date.now() }, empA1Token).success,
    true
  );
  const spoofMultiCheckIn = callPost('checkIn', {
    empId: 'EMP020',
    allowMultipleLogin: true,
    lat: 11.2588,
    lng: 75.7804,
    accuracy: 20,
    timestamp: Date.now()
  }, empA1Token);
  assert.equal(spoofMultiCheckIn.success, false);

  // ── 4. TEAM LEADER ALPHA (EMP010, Tier 6) & TEAM MANAGER BETA (EMP011, Tier 4) ISOLATION ──
  // Both non-admin leaders MUST be strictly team-scoped!
  const leadAEmps = callPost('getEmployees', {}, leadAToken);
  assert.equal(leadAEmps.success, true);
  const leadAEmpIds = leadAEmps.data.map((e: any) => e.id).sort();
  assert.deepEqual(leadAEmpIds, ['EMP010', 'EMP020', 'EMP021', 'EMP099']);
  assert.equal(leadAEmpIds.includes('EMP030'), false);
  assert.equal(leadAEmpIds.includes('EMP011'), false);

  // Even higher-tier non-admin leader (Team Manager Beta, Tier 4) MUST NOT see Team Alpha!
  const mgrBEmps = callPost('getEmployees', {}, mgrBToken);
  assert.equal(mgrBEmps.success, true);
  const mgrBEmpIds = mgrBEmps.data.map((e: any) => e.id).sort();
  assert.deepEqual(mgrBEmpIds, ['EMP011', 'EMP030']);
  assert.equal(mgrBEmpIds.includes('EMP020'), false);
  assert.equal(mgrBEmpIds.includes('EMP010'), false);

  // Leader Alpha CAN view & manage Team Alpha records
  assert.equal(callPost('getProfile', { empId: 'EMP020' }, leadAToken).success, true);
  assert.equal(callPost('getAttendance', { empId: 'EMP020' }, leadAToken).success, true);
  assert.equal(callPost('getLeaves', { empId: 'EMP020' }, leadAToken).success, true);
  assert.equal(callPost('updateLeave', { requestId: leaveA1Id, status: 'Approved' }, leadAToken).success, true);

  // Leader Alpha CANNOT access Team Beta records (returns 404 Not Found!)
  assert.equal(callPost('getProfile', { empId: 'EMP030' }, leadAToken).statusCode, 404);
  assert.equal(callPost('getAttendance', { empId: 'EMP030' }, leadAToken).statusCode, 404);
  assert.equal(callPost('getTodayAttendance', { empId: 'EMP030' }, leadAToken).statusCode, 404);
  assert.equal(callPost('getLeaves', { empId: 'EMP030' }, leadAToken).statusCode, 404);
  assert.equal(callPost('updateLeave', { requestId: leaveB1Id, status: 'Rejected' }, leadAToken).statusCode, 404);
  assert.equal(callPost('createTask', { title: 'Cross-team', assignedTo: 'EMP030' }, leadAToken).statusCode, 404);
  assert.equal(callPost('updateTask', { taskId: taskBId, title: 'Tampered' }, leadAToken).statusCode, 404);
  assert.equal(callPost('updateTaskStatus', { taskId: taskBId, status: 'completed' }, leadAToken).statusCode, 404);
  assert.equal(callPost('deleteTask', { taskId: taskBId }, leadAToken).statusCode, 404);

  // Same for Team Manager Beta trying to read Team Alpha (even though same department 'Engineering'!)
  assert.equal(callPost('getProfile', { empId: 'EMP020' }, mgrBToken).statusCode, 404);
  const mgrBTasks = callPost('getTasks', {}, mgrBToken);
  assert.equal(mgrBTasks.success, true);
  assert.equal(mgrBTasks.data.some((t: any) => t.assignedTo === 'EMP020'), false);
  assert.equal(mgrBTasks.data.some((t: any) => t.assignedTo === 'EMP030'), true);

  // Leader Alpha cannot approve their own leave (403)
  assert.equal(callPost('updateLeave', { requestId: leaveLeadAId, status: 'Approved' }, leadAToken).statusCode, 403);

  // Leader Alpha gets only Team Alpha assets without sensitive licenseKey/purchaseCost, and cannot mutate assets (403)
  const leadAAssets = callPost('getAssets', {}, leadAToken);
  assert.equal(leadAAssets.success, true);
  assert.equal(leadAAssets.data.every((a: any) => a.assetId === assetA.data.assetId), true);
  assert.equal('licenseKey' in leadAAssets.data[0], false);
  assert.equal(callPost('assignAsset', { assetId: assetA.data.assetId, empId: 'EMP021' }, leadAToken).statusCode, 403);

  // ── 5. ADMIN & SUPER ADMIN COMPANY-WIDE ACCESS ──
  const adminEmps = callPost('getEmployees', {}, adminToken);
  assert.equal(adminEmps.success, true);
  assert.equal(adminEmps.data.length, 8);
  assert.equal(callPost('getProfile', { empId: 'EMP020' }, adminToken).success, true);
  assert.equal(callPost('getProfile', { empId: 'EMP030' }, adminToken).success, true);
  const adminAssets = callPost('getAssets', {}, superToken);
  assert.equal(adminAssets.success, true);
  assert.equal(adminAssets.data.length >= 2, true);
  assert.equal(adminAssets.data.some((a: any) => a.assetId === assetA.data.assetId && a.licenseKey === 'SECRET-KEY-ALPHA-9999'), true);
  assert.equal(adminAssets.data.some((a: any) => a.assetId === assetB.data.assetId && a.licenseKey === 'SECRET-KEY-BETA-8888'), true);

  // ── 6. LIVE REVOCATION & DEACTIVATION CHECK ──
  // Deactivate EMP020 after login — existing valid HMAC token MUST immediately return 401!
  const empSheet = mockSpreadsheet.getSheetByName('Employees')!;
  const statusCol = empSheet.rows[0].indexOf('status');
  const empA1Row = empSheet.rows.find((r) => r[0] === 'EMP020')!;
  empA1Row[statusCol] = 'inactive';
  assert.equal(callPost('getProfile', { empId: 'EMP020' }, empA1Token).statusCode, 401);

  // Audit log actor integrity: caller cannot spoof actorId/actorRole
  const auditRes = callPost('logAuditEvent', {
    action: 'TEST_ACTION',
    actorId: 'EMP001',
    actorRole: 'superadmin',
    summary: 'Spoof attempt'
  }, leadAToken);
  assert.equal(auditRes.success, true);
  assert.equal(auditRes.data.actorId, 'EMP010');
  assert.equal(auditRes.data.actorRole, 'teamlead');

  // Logout revokes token immediately
  assert.equal(callPost('logout', {}, empB1Token).success, true);
  assert.equal(callPost('getProfile', { empId: 'EMP030' }, empB1Token).statusCode, 401);

  // Keep reference used
  assert.ok(sandbox.verifyToken);
});

// ============================================================
// SUITE 2: Next.js API Route Handlers Security Tests
// ============================================================

test('Suite 2 (Next.js APIs): Enforces 401/403/404/405 and blocks unauthenticated & spoofed requests', async () => {
  const originalFetch = globalThis.fetch;

  try {
    // 1. /api proxy: rejects missing token with 401 before hitting upstream
    let upstreamCalled = false;
    globalThis.fetch = (async () => {
      upstreamCalled = true;
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    }) as any;

    const noAuthReq = new NextRequest('http://localhost:3000/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getEmployees' }),
    });
    const noAuthRes = await apiProxyRoute.POST(noAuthReq);
    assert.equal(noAuthRes.status, 401);
    assert.equal(upstreamCalled, false);

    // 2. /api proxy: blocks PUT/PATCH/DELETE with 405
    assert.equal((await apiProxyRoute.PUT()).status, 405);
    assert.equal((await apiProxyRoute.PATCH()).status, 405);
    assert.equal((await apiProxyRoute.DELETE()).status, 405);

    // 3. /api proxy: strips spoofable callerRole/callerId/allowMultipleLogin & maps 404/403 from Apps Script
    let forwardedBody: any = null;
    globalThis.fetch = (async (_url: any, init: any) => {
      forwardedBody = JSON.parse(String(init.body));
      return new Response(
        JSON.stringify({ success: false, statusCode: 404, errorCode: 'NOT_FOUND', message: 'Record not found.' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as any;

    const validToken = Buffer.from('EMP010|teamlead|9999999999::fakesig').toString('base64');
    const spoofReq = new NextRequest('http://localhost:3000/api', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${validToken}`,
      },
      body: JSON.stringify({
        action: 'getProfile',
        empId: 'EMP030',
        callerRole: 'superadmin',
        callerId: 'EMP001',
        allowMultipleLogin: true,
        data: { empId: 'EMP030', callerRole: 'superadmin', _auth: { userId: 'EMP001' } },
      }),
    });
    const spoofRes = await apiProxyRoute.POST(spoofReq);
    assert.equal(spoofRes.status, 404);
    assert.equal('callerRole' in forwardedBody, false);
    assert.equal('callerId' in forwardedBody, false);
    assert.equal('allowMultipleLogin' in forwardedBody, false);
    assert.equal('callerRole' in forwardedBody.data, false);
    assert.equal('_auth' in forwardedBody.data, false);

    // 4. /api/backend-config: blocks unauthenticated GET and POST getCodeGs (previously leaked Code.gs!)
    const unauthGetCfg = await backendConfigRoute.GET(new NextRequest('http://localhost:3000/api/backend-config'));
    assert.equal(unauthGetCfg.status, 401);

    const demoGetCfg = await backendConfigRoute.GET(
      new NextRequest('http://localhost:3000/api/backend-config', {
        headers: { Authorization: 'Bearer demo-token-99999' },
      })
    );
    assert.equal(demoGetCfg.status, 401);

    const unauthCodeGs = await backendConfigRoute.POST(
      new NextRequest('http://localhost:3000/api/backend-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'getCodeGs' }),
      })
    );
    assert.equal(unauthCodeGs.status, 401);

    // Non-Super-Admin (e.g. regular employee verified via upstream getProfile) gets 403 on backend-config
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ success: true, data: { id: 'EMP020', role: 'trainee', status: 'active' } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as any;

    const empToken = Buffer.from('EMP020|trainee|9999999999::sig').toString('base64');
    const empCfgRes = await backendConfigRoute.GET(
      new NextRequest('http://localhost:3000/api/backend-config', {
        headers: { Authorization: `Bearer ${empToken}` },
      })
    );
    assert.equal(empCfgRes.status, 403);

    // 5. /api/maps-config: rejects demo-token bypass (401) and non-admin (403)
    const demoMapsRes = await mapsConfigRoute.POST(
      new NextRequest('http://localhost:3000/api/maps-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: 'demo-token-bypass', apiKey: 'AIzaTestKey1234567890' }),
      })
    );
    assert.equal(demoMapsRes.status, 401);

    const empMapsRes = await mapsConfigRoute.POST(
      new NextRequest('http://localhost:3000/api/maps-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${empToken}` },
        body: JSON.stringify({ apiKey: 'AIzaTestKey1234567890' }),
      })
    );
    assert.equal(empMapsRes.status, 403);

    // 6. /api/attendance/check-in & check-out: reject missing token (401) & cross-user empId spoofing (403)
    const noTokenCheckIn = await checkInRoute.POST(
      new NextRequest('http://localhost:3000/api/attendance/check-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          empId: 'EMP030',
          latitude: 11.2588,
          longitude: 75.7804,
          accuracy: 25,
          timestamp: Date.now(),
        }),
      })
    );
    assert.equal(noTokenCheckIn.status, 401);

    const spoofCheckIn = await checkInRoute.POST(
      new NextRequest('http://localhost:3000/api/attendance/check-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${empToken}` },
        body: JSON.stringify({
          empId: 'EMP030', // EMP020 trying to check in as EMP030!
          latitude: 11.2588,
          longitude: 75.7804,
          accuracy: 25,
          timestamp: Date.now(),
        }),
      })
    );
    assert.equal(spoofCheckIn.status, 403);

    const spoofCheckOut = await checkOutRoute.POST(
      new NextRequest('http://localhost:3000/api/attendance/check-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${empToken}` },
        body: JSON.stringify({
          empId: 'EMP030',
          latitude: 11.2588,
          longitude: 75.7804,
          accuracy: 25,
          timestamp: Date.now(),
        }),
      })
    );
    assert.equal(spoofCheckOut.status, 403);

    // 7. /api/reverse-geocode: rejects out-of-range coordinates with 400
    const badGeo = await reverseGeocodeRoute.GET(
      new NextRequest('http://localhost:3000/api/reverse-geocode?lat=999&lng=75')
    );
    assert.equal(badGeo.status, 400);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// ============================================================
// SUITE 3: Local Demo Mode (public/js/api.js) Multi-Team IDOR Tests
// ============================================================

test('Suite 3 (Local Demo Mode): Multi-user, multi-team IDOR & RBAC isolation in public/js/api.js', () => {
  const code = fs.readFileSync('./public/js/api.js', 'utf-8');
  const store: Record<string, string> = {};
  const mockStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => { store[k] = String(v); },
    removeItem: (k: string) => { delete store[k]; },
  };
  const sandbox: Record<string, any> = {
    localStorage: mockStorage,
    sessionStorage: mockStorage,
    window: {
      location: { origin: 'http://localhost:3000', hostname: 'localhost', pathname: '/' },
      dispatchEvent: () => {},
    },
    CustomEvent: class CustomEvent { constructor(public type: string, public detail?: any) {} },
    document: { querySelector: () => null },
    console,
    Date,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    JSON,
    Set,
    Map,
    Promise,
    setTimeout,
    clearTimeout,
  };

  vm.runInNewContext(code, sandbox);
  const api = sandbox;
  api.initDemoDB();

  // Seed multi-team demo database
  const demoEmployees = [
    { id: 'EMP001', name: 'Super Admin', email: 'super@demo.com', password: 'pw1', role: 'superadmin', department: 'Exec', status: 'active', leaderId: '' },
    { id: 'EMP010', name: 'Leader Alpha', email: 'leadA@demo.com', password: 'pw2', role: 'teamlead', department: 'Eng', status: 'active', leaderId: 'EMP001' },
    { id: 'EMP011', name: 'Manager Beta', email: 'mgrB@demo.com', password: 'pw3', role: 'teammanager', department: 'Eng', status: 'active', leaderId: 'EMP001' },
    { id: 'EMP020', name: 'Emp Alpha 1', email: 'empA1@demo.com', password: 'pw4', role: 'trainee', department: 'Eng', status: 'active', leaderId: 'EMP010' },
    { id: 'EMP030', name: 'Emp Beta 1', email: 'empB1@demo.com', password: 'pw5', role: 'trainee', department: 'Eng', status: 'active', leaderId: 'EMP011' },
  ];
  mockStorage.setItem('techy_employees', JSON.stringify(demoEmployees));
  mockStorage.setItem('techy_assets', JSON.stringify([
    { assetId: 'AST0001', name: 'Laptop Alpha', licenseKey: 'KEY-A', purchaseCost: 2000, status: 'assigned' },
    { assetId: 'AST0002', name: 'Laptop Beta', licenseKey: 'KEY-B', purchaseCost: 1900, status: 'assigned' },
  ]));
  mockStorage.setItem('techy_asset_assignments', JSON.stringify([
    { assignmentId: 'ASGN1', assetId: 'AST0001', empId: 'EMP020', status: 'active' },
    { assignmentId: 'ASGN2', assetId: 'AST0002', empId: 'EMP030', status: 'active' },
  ]));
  mockStorage.setItem('techy_leaves', JSON.stringify([
    { requestId: 'LR001', empId: 'EMP020', date: '2026-12-20', reason: 'Sick', status: 'Pending' },
    { requestId: 'LR002', empId: 'EMP030', date: '2026-12-21', reason: 'Travel', status: 'Pending' },
    { requestId: 'LR003', empId: 'EMP010', date: '2026-12-22', reason: 'Off', status: 'Pending' },
  ]));
  mockStorage.setItem('techy_tasks', JSON.stringify([
    { taskId: 'TSK0001', title: 'Alpha Task', assignedTo: 'EMP020', status: 'pending' },
    { taskId: 'TSK0002', title: 'Beta Task', assignedTo: 'EMP030', status: 'pending' },
  ]));

  const superTok = api.handleLocalDemoCall('login', { email: 'super@demo.com', password: 'pw1' }).data.token;
  const leadATok = api.handleLocalDemoCall('login', { email: 'leadA@demo.com', password: 'pw2' }).data.token;
  const mgrBTok = api.handleLocalDemoCall('login', { email: 'mgrB@demo.com', password: 'pw3' }).data.token;
  const empA1Tok = api.handleLocalDemoCall('login', { email: 'empA1@demo.com', password: 'pw4' }).data.token;

  // Unauthenticated / forged token rejected with 401
  assert.equal(api.handleLocalDemoCall('getProfile', { empId: 'EMP020', token: '' }).statusCode, 401);
  assert.equal(api.handleLocalDemoCall('getProfile', { empId: 'EMP020', token: 'forged-token' }).statusCode, 401);

  // Employee A1 isolation
  const empSelf = api.handleLocalDemoCall('getProfile', { empId: 'EMP020', token: empA1Tok });
  assert.equal(empSelf.success, true);
  assert.equal('password' in empSelf.data, false);
  assert.equal(api.handleLocalDemoCall('getProfile', { empId: 'EMP030', token: empA1Tok }).statusCode, 404);
  assert.equal(api.handleLocalDemoCall('getLeaves', { empId: 'EMP030', token: empA1Tok }).statusCode, 404);
  assert.equal(api.handleLocalDemoCall('getEmployees', { token: empA1Tok, callerRole: 'superadmin' }).statusCode, 403);
  assert.equal(api.handleLocalDemoCall('updateLeave', { requestId: 'LR001', status: 'Approved', token: empA1Tok }).statusCode, 403);
  assert.equal(api.handleLocalDemoCall('createTask', { title: 'X', assignedTo: 'EMP020', token: empA1Tok }).statusCode, 403);
  assert.equal(api.handleLocalDemoCall('updateTaskStatus', { taskId: 'TSK0002', status: 'completed', token: empA1Tok }).statusCode, 404);

  // Employee assets stripped of sensitive fields
  const empDemoAssets = api.handleLocalDemoCall('getAssets', { token: empA1Tok });
  assert.equal(empDemoAssets.success, true);
  assert.equal(empDemoAssets.data.length, 1);
  assert.equal('licenseKey' in empDemoAssets.data[0], false);
  assert.equal('purchaseCost' in empDemoAssets.data[0], false);

  // Team Leader A vs Team Beta isolation
  const leadAEmps = api.handleLocalDemoCall('getEmployees', { token: leadATok });
  assert.deepEqual(leadAEmps.data.map((e: any) => e.id).sort(), ['EMP010', 'EMP020']);
  assert.equal(api.handleLocalDemoCall('getProfile', { empId: 'EMP030', token: leadATok }).statusCode, 404);
  assert.equal(api.handleLocalDemoCall('updateLeave', { requestId: 'LR002', status: 'Approved', token: leadATok }).statusCode, 404);
  assert.equal(api.handleLocalDemoCall('updateLeave', { requestId: 'LR003', status: 'Approved', token: leadATok }).statusCode, 403);
  assert.equal(api.handleLocalDemoCall('updateLeave', { requestId: 'LR001', status: 'Approved', token: leadATok }).success, true);
  assert.equal(api.handleLocalDemoCall('deleteTask', { taskId: 'TSK0002', token: leadATok }).statusCode, 404);

  // Team Manager B (Tier 4) is ALSO strictly team-scoped to Team Beta
  const mgrBEmps = api.handleLocalDemoCall('getEmployees', { token: mgrBTok });
  assert.deepEqual(mgrBEmps.data.map((e: any) => e.id).sort(), ['EMP011', 'EMP030']);
  assert.equal(api.handleLocalDemoCall('getProfile', { empId: 'EMP020', token: mgrBTok }).statusCode, 404);

  // Super Admin has full visibility
  const superEmps = api.handleLocalDemoCall('getEmployees', { token: superTok });
  assert.equal(superEmps.success, true);
  assert.equal(superEmps.data.length, 5);
  assert.equal(superEmps.data.every((e: any) => !('password' in e)), true);
  const superAssets = api.handleLocalDemoCall('getAssets', { token: superTok });
  assert.equal(superAssets.data.length, 2);
  assert.equal(superAssets.data[0].licenseKey, 'KEY-A');
});
