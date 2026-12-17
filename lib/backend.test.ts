import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import {
  isMobileUserAgent,
  normalizeAppsScriptUrl,
  extractDeploymentId,
  decodeTokenClaims,
  isBlockedPath,
} from './backend';
import {
  AttendanceSubmissionSchema,
  classifyBrowserLocationAccuracy,
  normalizeLocationTimestamp,
} from './officeIpVerify';
import {
  normalizeLegacyRoute,
  getAdminPageKeyFromPath,
  getAdminPageTitle,
  getStudentPageTitle,
  isManagementRoute,
} from './routeUtils';

test('normalizeAppsScriptUrl validates Deployment IDs and full URLs', () => {
  const depId = 'AKfycbxyqfktkAqK3LynXqGNAVWezEGncV0Rnl7upodIJaPxTfWOTdTR6dzWP_7WC4ePDKDh';
  const fullUrl = `https://script.google.com/macros/s/${depId}/exec`;

  const [url1, id1] = normalizeAppsScriptUrl(depId);
  assert.equal(url1, fullUrl);
  assert.equal(id1, depId);

  const [url2, id2] = normalizeAppsScriptUrl(fullUrl + '/');
  assert.equal(url2, fullUrl);
  assert.equal(id2, depId);

  const [badUrl, badId] = normalizeAppsScriptUrl('https://evil.com/exec');
  assert.equal(badUrl, null);
  assert.equal(badId, null);
});

test('extractDeploymentId extracts deployment ID from Apps Script URL', () => {
  const depId = 'AKfycbxyqfktkAqK3LynXqGNAVWezEGncV0Rnl7upodIJaPxTfWOTdTR6dzWP_7WC4ePDKDh';
  const fullUrl = `https://script.google.com/macros/s/${depId}/exec`;
  assert.equal(extractDeploymentId(fullUrl), depId);
  assert.equal(extractDeploymentId('invalid'), '');
});

test('decodeTokenClaims parses base64 encoded Apps Script tokens', () => {
  const token = Buffer.from('EMP001|superadmin|1700000000::signature').toString('base64');
  const [uid, role] = decodeTokenClaims(token);
  assert.equal(uid, 'EMP001');
  assert.equal(role, 'superadmin');
});

test('isMobileUserAgent detects mobile and allows desktop', () => {
  assert.equal(isMobileUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X)'), true);
  assert.equal(
    isMobileUserAgent(
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36'
    ),
    false
  );
});

test('isBlockedPath blocks sensitive files and allows public routes', () => {
  assert.equal(isBlockedPath('/server.js'), true);
  assert.equal(isBlockedPath('/package.json'), true);
  assert.equal(isBlockedPath('/google-apps-script/Code.gs'), true);
  assert.equal(isBlockedPath('/index.html'), false);
  assert.equal(isBlockedPath('/admin/dashboard'), false);
  assert.equal(isBlockedPath('/js/api.js?v=46.0'), false);
});

test('public/js/location.js uses ONLY native browser Geolocation API with enableHighAccuracy:true, timeout:10000, maximumAge:0', async () => {
  const code = fs.readFileSync('./public/js/location.js', 'utf-8');
  assert.equal(code.includes('/api/location/ip-estimate'), false);
  assert.equal(code.includes('navigator.geolocation.watchPosition'), false);

  let capturedOptions: Record<string, any> | null = null;
  let mockBehavior: 'success' | 'denied' | 'timeout' = 'success';

  const sandbox: Record<string, any> = {
    module: { exports: {} },
    Object,
    Number,
    Math,
    String,
    Boolean,
    Date,
    Promise,
    Set,
    setTimeout,
    clearTimeout,
    console,
    navigator: {
      geolocation: {
        getCurrentPosition: (
          onSuccess: (pos: any) => void,
          onError: (err: any) => void,
          options: Record<string, any>
        ) => {
          capturedOptions = options;
          if (mockBehavior === 'success') {
            onSuccess({
              coords: {
                latitude: 11.2588,
                longitude: 75.7804,
                accuracy: 42,
              },
              timestamp: 1733385600000,
            });
          } else if (mockBehavior === 'denied') {
            onError({ code: 1, message: 'User denied Geolocation' });
          } else {
            onError({ code: 3, message: 'Timeout expired' });
          }
        },
      },
    },
  };
  vm.runInNewContext(code, sandbox);
  const locMod = sandbox.module.exports;

  assert.deepEqual({ ...locMod.NATIVE_GEOLOCATION_OPTIONS }, {
    enableHighAccuracy: true,
    timeout: 10000,
    maximumAge: 0,
  });

  assert.equal(locMod.isValidCoordinates(11.2588, 75.7804), true);
  assert.equal(locMod.isValidCoordinates(0, 0), false);
  assert.equal(locMod.isValidCoordinates(null, null), false);

  // Never claims GPS accuracy when accuracy is coarse (> 50m)
  const highAcc = locMod.classifyBrowserAccuracy(18);
  assert.equal(highAcc.classification, 'GPS_VERIFIED');
  assert.equal(highAcc.verified, true);

  const coarseAcc = locMod.classifyBrowserAccuracy(250);
  assert.equal(coarseAcc.classification, 'BROWSER_LOCATION');
  assert.equal(coarseAcc.verified, false);

  // Success case: fetches latitude, longitude, accuracy in meters, and timestamp
  mockBehavior = 'success';
  const locResult = await locMod.getCurrentLocation({ skipReverseGeocode: true });
  assert.deepEqual({ ...(capturedOptions || {}) }, {
    enableHighAccuracy: true,
    timeout: 10000,
    maximumAge: 0,
  });
  assert.equal(locResult.ok, true);
  assert.equal(locResult.lat, 11.2588);
  assert.equal(locResult.lng, 75.7804);
  assert.equal(locResult.accuracy, 42);
  assert.equal(locResult.timestamp, 1733385600000);
  assert.equal(locResult.source, 'browser_geolocation');

  const okPolicyCheck = locMod.evaluateLocationPolicy(locResult);
  assert.equal(okPolicyCheck.allowed, true);

  // Failure case (permission denied): returns ok: false with clear error message and does NOT allow silent substitution
  mockBehavior = 'denied';
  const deniedResult = await locMod.getCurrentLocation();
  assert.equal(deniedResult.ok, false);
  assert.equal(deniedResult.lat, null);
  assert.equal(deniedResult.lng, null);
  assert.equal(deniedResult.errorCode, 'PERMISSION_DENIED');
  assert.equal(deniedResult.errorMessage.includes('Location permission was denied'), true);

  const deniedPolicyCheck = locMod.evaluateLocationPolicy(deniedResult);
  assert.equal(deniedPolicyCheck.allowed, false);

  // Failure case (timeout): returns ok: false with clear timeout error message
  mockBehavior = 'timeout';
  const timeoutResult = await locMod.getCurrentLocation();
  assert.equal(timeoutResult.ok, false);
  assert.equal(timeoutResult.errorCode, 'TIMEOUT');
  assert.equal(timeoutResult.errorMessage.includes('timed out'), true);
});

test('AttendanceSubmissionSchema, classifyBrowserLocationAccuracy, and normalizeLocationTimestamp validate browser geolocation payloads', () => {
  const parsed = AttendanceSubmissionSchema.safeParse({
    empId: 'EMP001',
    latitude: 11.2588,
    longitude: 75.7804,
    accuracy: 42,
    timestamp: 1733385600000,
  });
  assert.equal(parsed.success, true);

  const high = classifyBrowserLocationAccuracy(20);
  assert.equal(high.classification, 'GPS_VERIFIED');
  assert.equal(high.statusLabel, 'Browser Location (±20m)');

  const low = classifyBrowserLocationAccuracy(450);
  assert.equal(low.classification, 'BROWSER_LOCATION');
  assert.equal(low.statusLabel.includes('GPS'), false);
  assert.equal(low.statusLabel, 'Browser Location (±450m • Approximate)');

  const tsIso = normalizeLocationTimestamp(1733385600000);
  assert.equal(tsIso, new Date(1733385600000).toISOString());
});

test('React Router DOM: normalizeLegacyRoute converts legacy .html and relative links to canonical routes', () => {
  assert.equal(normalizeLegacyRoute('../index.html', '/admin/dashboard'), '/');
  assert.equal(normalizeLegacyRoute('index.html', '/student/dashboard'), '/');
  assert.equal(normalizeLegacyRoute('dashboard.html', '/admin/users'), '/admin/dashboard');
  assert.equal(
    normalizeLegacyRoute('attendance.html?tab=my', '/admin/dashboard'),
    '/admin/attendance?tab=my'
  );
  assert.equal(
    normalizeLegacyRoute('leaves.html?tab=review', '/admin/dashboard'),
    '/admin/leaves?tab=review'
  );
  assert.equal(
    normalizeLegacyRoute('../student/dashboard.html', '/admin/dashboard'),
    '/student/dashboard'
  );
  assert.equal(
    normalizeLegacyRoute('../admin/dashboard.html', '/student/dashboard'),
    '/admin/dashboard'
  );
  assert.equal(normalizeLegacyRoute('tasks.html', '/student/dashboard'), '/student/tasks');
  assert.equal(normalizeLegacyRoute('employees.html', '/admin/dashboard'), '/admin/users');
  assert.equal(normalizeLegacyRoute('departments.html', '/admin/dashboard'), '/admin/users');
});

test('React Router DOM: getAdminPageKeyFromPath, isManagementRoute, and page title helpers return expected values', () => {
  assert.equal(getAdminPageKeyFromPath('/admin/users'), 'users');
  assert.equal(getAdminPageKeyFromPath('/admin/employees'), 'users');
  assert.equal(getAdminPageKeyFromPath('/admin/backend'), 'backend');
  assert.equal(isManagementRoute('users'), true);
  assert.equal(isManagementRoute('roles'), true);
  assert.equal(isManagementRoute('dashboard'), false);

  assert.equal(getAdminPageTitle('/admin/dashboard'), 'Executive Control Centre');
  assert.equal(
    getAdminPageTitle('/admin/leaves', '?tab=review'),
    'Review Staff Leave Applications'
  );
  assert.equal(getAdminPageTitle('/admin/leaves', '?tab=my'), 'Leave Management');
  assert.equal(getStudentPageTitle('/student/attendance'), 'My Attendance History');
  assert.equal(getStudentPageTitle('/student/tasks'), '🎯 My Assigned Tasks');
});

test('Multiple Daily Logins: blocks second check-in when disabled and allows multi-session check-in/out when enabled', () => {
  const code = fs.readFileSync('./public/js/api.js', 'utf-8');
  const store: Record<string, string> = {};
  const mockStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => { store[k] = String(v); },
    removeItem: (k: string) => { delete store[k]; }
  };
  const sandbox: Record<string, any> = {
    localStorage: mockStorage,
    sessionStorage: mockStorage,
    window: { location: { origin: 'https://attendance.techythrone.com', hostname: 'attendance.techythrone.com' } },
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
    Promise,
    setTimeout,
    clearTimeout
  };
  vm.runInNewContext(code, sandbox);
  const apiMod = sandbox;

  // Seed EMP901 and authenticate as EMP901 before calling attendance actions
  apiMod.initDemoDB();
  const emps = JSON.parse(mockStorage.getItem('techy_employees') || '[]');
  emps.push({
    id: 'EMP901',
    name: 'Test Multi User',
    email: 'emp901@techythrone.com',
    password: 'pass901',
    department: 'Engineering',
    role: 'student',
    status: 'active'
  });
  mockStorage.setItem('techy_employees', JSON.stringify(emps));
  const loginRes = apiMod.handleLocalDemoCall('login', {
    email: 'emp901@techythrone.com',
    password: 'pass901'
  });
  assert.equal(loginRes.success, true);
  const empToken = loginRes.data.token;

  // Default: multi-login is disabled for EMP901
  assert.equal(apiMod.isUserMultiLoginAllowed('EMP901'), false);

  // First check-in succeeds
  const ci1 = apiMod.handleLocalDemoCall('checkIn', {
    token: empToken,
    empId: 'EMP901',
    lat: 11.2588,
    lng: 75.7804,
    accuracy: 18,
    address: 'Kozhikode, Kerala',
    timestamp: Date.now()
  });
  assert.equal(ci1.success, true);
  assert.equal(ci1.data.sessionNumber, 1);

  // Check-out for session 1 succeeds
  const co1 = apiMod.handleLocalDemoCall('checkOut', {
    token: empToken,
    empId: 'EMP901',
    lat: 11.2588,
    lng: 75.7804,
    accuracy: 18,
    address: 'Kozhikode, Kerala',
    timestamp: Date.now()
  });
  assert.equal(co1.success, true);

  // Second check-in while allowMultipleLogin is disabled should be blocked
  const ciBlocked = apiMod.handleLocalDemoCall('checkIn', {
    token: empToken,
    empId: 'EMP901',
    lat: 11.2588,
    lng: 75.7804,
    accuracy: 18,
    address: 'Kozhikode, Kerala',
    timestamp: Date.now()
  });
  assert.equal(ciBlocked.success, false);
  assert.equal(ciBlocked.message, 'You have already checked in today.');

  // Enable allowMultipleLogin via admin updateEmployee or setUserMultiLoginPermission
  apiMod.setUserMultiLoginPermission('EMP901', true);
  assert.equal(apiMod.isUserMultiLoginAllowed('EMP901'), true);

  // Second check-in now succeeds as Session #2
  const ci2 = apiMod.handleLocalDemoCall('checkIn', {
    token: empToken,
    empId: 'EMP901',
    lat: 11.2588,
    lng: 75.7804,
    accuracy: 15,
    address: 'Kozhikode, Kerala',
    timestamp: Date.now()
  });
  assert.equal(ci2.success, true);
  assert.equal(ci2.data.sessionNumber, 2);

  // getTodayAttendance returns latest open session #2
  const todayOpen = apiMod.handleLocalDemoCall('getTodayAttendance', { token: empToken, empId: 'EMP901' });
  assert.equal(todayOpen.success, true);
  assert.equal(todayOpen.data.sessionCount, 2);
  assert.equal(todayOpen.data.checkOutTime, '');

  // Second check-out closes session #2
  const co2 = apiMod.handleLocalDemoCall('checkOut', {
    token: empToken,
    empId: 'EMP901',
    lat: 11.2588,
    lng: 75.7804,
    accuracy: 15,
    address: 'Kozhikode, Kerala',
    timestamp: Date.now()
  });
  assert.equal(co2.success, true);
  assert.ok(co2.data.checkOutTime);
});

test('Role Deletion: deletes editable roles, reassigns members to trainee, filters deleted roles, and protects superadmin', () => {
  const code = fs.readFileSync('./public/js/api.js', 'utf-8');
  const store: Record<string, string> = {};
  const mockStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => { store[k] = String(v); },
    removeItem: (k: string) => { delete store[k]; }
  };
  const sandbox: Record<string, any> = {
    localStorage: mockStorage,
    sessionStorage: mockStorage,
    window: { location: { origin: 'https://attendance.techythrone.com', hostname: 'attendance.techythrone.com' } },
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
    Promise,
    setTimeout,
    clearTimeout
  };
  vm.runInNewContext(code, sandbox);
  const apiMod = sandbox;

  // Authenticate as Super Admin (EMP001) before role management calls
  const adminLogin = apiMod.handleLocalDemoCall('login', {
    email: 'admin@techythrone.com',
    password: 'admin123'
  });
  assert.equal(adminLogin.success, true);
  const adminToken = adminLogin.data.token;

  // Super Admin (Tier 1 Fixed) cannot be deleted
  const delSuper = apiMod.handleLocalDemoCall('deleteRole', { token: adminToken, roleId: 'superadmin' });
  assert.equal(delSuper.success, false);

  // Create an employee with 'instructor' role
  apiMod.handleLocalDemoCall('addEmployee', {
    token: adminToken,
    empId: 'EMP777',
    name: 'Test Instructor',
    email: 'instructor@techythrone.com',
    role: 'instructor',
    status: 'Active'
  });

  // Delete the editable 'instructor' role
  const delInst = apiMod.handleLocalDemoCall('deleteRole', { token: adminToken, roleId: 'instructor' });
  assert.equal(delInst.success, true);

  // Verify 'instructor' is removed from roles list and marked deleted locally
  const rolesAfter = apiMod.handleLocalDemoCall('getRoles', { token: adminToken });
  assert.equal(rolesAfter.success, true);
  assert.equal(rolesAfter.data.some((r: any) => r.roleId === 'instructor'), false);
  assert.equal(apiMod.getDeletedRoleIds().includes('instructor'), true);

  // Verify employee was reassigned to 'trainee'
  const empsAfter = apiMod.handleLocalDemoCall('getEmployees', { token: adminToken });
  const emp777 = empsAfter.data.find((e: any) => e.email === 'instructor@techythrone.com');
  assert.equal(emp777.role, 'trainee');

  // Re-creating the role unmarks it from deleted roles
  const recreated = apiMod.handleLocalDemoCall('createRole', {
    token: adminToken,
    roleName: 'Instructor',
    tier: 7,
    icon: '👨‍🏫',
    color: '#db2777',
    permissions: ['dashboard', 'attendance']
  });
  assert.equal(recreated.success, true);
  assert.equal(apiMod.getDeletedRoleIds().includes('instructor'), false);
});

test('Code.gs handleGetTodayAttendance returns valid non-circular JSON and prefers open session', () => {
  const gsCode = fs.readFileSync('./google-apps-script/Code.gs', 'utf-8');
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  const attendanceRows = [
    ['recordId', 'empId', 'date', 'checkInTime', 'checkOutTime', 'totalHours', 'status'],
    ['ATT001', 'EMP001', todayStr, '09:00:00', '', '', 'Present'],
    ['ATT002', 'EMP001', todayStr, '13:00:00', '14:00:00', '1.00', 'Present'],
  ];

  const makeSheet = (rows: any[][]) => ({
    getDataRange: () => ({ getValues: () => rows }),
    getLastRow: () => rows.length,
    getLastColumn: () => rows[0].length,
  });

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
    parseFloat,
    parseInt,
    isNaN,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: () => null,
        setProperty: () => {},
      }),
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt: string) => ({
        _text: txt,
        setMimeType() { return this; },
        getContent() { return this._text; },
      }),
    },
    SpreadsheetApp: {
      openById: () => ({
        getSheetByName: (name: string) => {
          if (name === 'Attendance') return makeSheet(attendanceRows);
          if (name === 'Employees') {
            return makeSheet([
              ['id', 'name', 'email', 'role', 'status', 'allowMultipleLogin'],
              ['EMP001', 'Super Admin', 'admin@techythrone.com', 'superadmin', 'active', true],
            ]);
          }
          return makeSheet([['key', 'value']]);
        },
      }),
      getActiveSpreadsheet: () => ({
        getSheetByName: (name: string) => {
          if (name === 'Attendance') return makeSheet(attendanceRows);
          if (name === 'Employees') {
            return makeSheet([
              ['id', 'name', 'email', 'role', 'status', 'allowMultipleLogin'],
              ['EMP001', 'Super Admin', 'admin@techythrone.com', 'superadmin', 'active', true],
            ]);
          }
          return makeSheet([['key', 'value']]);
        },
      }),
    },
  };

  vm.runInNewContext(gsCode, sandbox);
  const res = sandbox.handleGetTodayAttendance({
    empId: 'EMP001',
    _auth: { userId: 'EMP001', role: 'superadmin' },
  });
  const parsed = JSON.parse(res.getContent());
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.recordId, 'ATT001'); // prefers open session without checkOutTime
  assert.equal(parsed.data.checkOutTime, '');
  assert.equal(parsed.data.sessionCount, 2);
  assert.equal(parsed.data.checkOutCount, 1);
  assert.equal(Array.isArray(parsed.data.todaySessions), true);
  assert.equal(parsed.data.todaySessions.length, 2);
  assert.equal(parsed.data.todaySessions[0].todaySessions, undefined);
});

test('api.js getTodayAttendance recovers open session via getAttendance when remote getTodayAttendance fails (502) and checkIn does not double-submit on rejection', async () => {
  const code = fs.readFileSync('./public/js/api.js', 'utf-8');
  const store: Record<string, string> = {};
  const mockStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => { store[k] = String(v); },
    removeItem: (k: string) => { delete store[k]; },
  };

  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const liveToken = Buffer.from('EMP001|superadmin|1900000000::fakesig').toString('base64');
  mockStorage.setItem('userToken', liveToken);
  mockStorage.setItem('userId', 'EMP001');
  mockStorage.setItem('userRole', 'superadmin');

  const fetchCalls: string[] = [];
  const mockFetch = async (url: string, opts: any = {}) => {
    const body = opts.body ? JSON.parse(opts.body) : {};
    const tag = `${url}:${body.action || 'route'}`;
    fetchCalls.push(tag);

    if (url === '/api/attendance/check-in') {
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({
          success: false,
          statusCode: 200,
          message: 'You have an active session open today. Please check out before checking in again.',
          data: {
            recordId: 'ATT100',
            empId: 'EMP001',
            date: todayStr,
            checkInTime: '09:15:00',
            checkOutTime: '',
            status: 'Present',
          },
          remoteResult: {
            success: false,
            message: 'You have an active session open today. Please check out before checking in again.',
            data: {
              recordId: 'ATT100',
              empId: 'EMP001',
              date: todayStr,
              checkInTime: '09:15:00',
              checkOutTime: '',
              status: 'Present',
            },
          },
        }),
      };
    }

    if (body.action === 'getTodayAttendance') {
      // Simulate older Apps Script circular JSON crash -> 502
      return {
        ok: false,
        status: 502,
        headers: { get: () => 'application/json' },
        json: async () => ({ success: false, message: 'TypeError: Converting circular structure to JSON' }),
      };
    }

    if (body.action === 'getAttendance') {
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({
          success: true,
          data: [
            {
              recordId: 'ATT100',
              empId: 'EMP001',
              date: todayStr,
              checkInTime: '09:15:00',
              checkOutTime: '',
              checkInAddress: 'Tech Park Office',
              status: 'Present',
            },
          ],
        }),
      };
    }

    return {
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({ success: true, data: null }),
    };
  };

  const sandbox: Record<string, any> = {
    localStorage: mockStorage,
    sessionStorage: mockStorage,
    fetch: mockFetch,
    window: { location: { origin: 'https://attendance.techythrone.com', hostname: 'attendance.techythrone.com', pathname: '/admin/dashboard' } },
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
    Promise,
    Set,
    Map,
    setTimeout,
    clearTimeout,
  };
  vm.runInNewContext(code, sandbox);

  // 1) getTodayAttendance must recover the open session via getAttendance when remote getTodayAttendance returns 502
  const recovered = await sandbox.getTodayAttendance('EMP001');
  assert.equal(recovered.success, true);
  assert.equal(recovered.recoveredFromHistory, true);
  assert.equal(recovered.data.recordId, 'ATT100');
  assert.equal(recovered.data.checkInTime, '09:15:00');
  assert.equal(recovered.data.checkOutTime, '');

  // 2) checkIn rejection from /api/attendance/check-in must return cleanly WITHOUT double-calling /api
  fetchCalls.length = 0;
  const dupRes = await sandbox.checkIn('EMP001', '', 11.2588, 75.7804, 'Tech Park Office', {
    accuracy: 20,
    timestamp: Date.now(),
  });
  assert.equal(dupRes.success, false);
  assert.equal(dupRes.message, 'You have an active session open today. Please check out before checking in again.');
  assert.equal(fetchCalls.filter((c) => c.includes('/api/attendance/check-in')).length, 1);
  assert.equal(fetchCalls.filter((c) => c.endsWith(':checkIn')).length, 0);
});

test('Code.gs end-to-end: ID generation, ISO timestamps, allowMultipleLogin admin toggle, aliases, calendar events, and clean responses', () => {
  const gsCode = fs.readFileSync('./google-apps-script/Code.gs', 'utf-8');

  class MemRange {
    constructor(private sh: MemSheet, private r: number, private c: number, private nr = 1, private nc = 1) {}
    getValue() {
      const row = this.sh.rows[this.r - 1];
      return row ? (row[this.c - 1] ?? '') : '';
    }
    getValues() {
      const out: any[][] = [];
      for (let i = 0; i < this.nr; i++) {
        const src = this.sh.rows[this.r - 1 + i] || [];
        const slice: any[] = [];
        for (let j = 0; j < this.nc; j++) slice.push(src[this.c - 1 + j] ?? '');
        out.push(slice);
      }
      return out;
    }
    setValue(v: any) {
      while (this.sh.rows.length < this.r) this.sh.rows.push([]);
      const row = this.sh.rows[this.r - 1];
      while (row.length < this.c) row.push('');
      row[this.c - 1] = v;
      return this;
    }
    setValues(vals: any[][]) {
      for (let i = 0; i < vals.length; i++) {
        while (this.sh.rows.length < this.r + i) this.sh.rows.push([]);
        const row = this.sh.rows[this.r - 1 + i];
        for (let j = 0; j < vals[i].length; j++) {
          while (row.length < this.c + j) row.push('');
          row[this.c - 1 + j] = vals[i][j];
        }
      }
      return this;
    }
    setFontWeight() { return this; }
  }

  class MemSheet {
    rows: any[][] = [];
    constructor(public name: string) {}
    getLastRow() { return this.rows.length; }
    getLastColumn() { return this.rows.reduce((m, r) => Math.max(m, r.length), 0); }
    getDataRange() { return new MemRange(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
    getRange(r: number, c: number, nr = 1, nc = 1) { return new MemRange(this, r, c, nr, nc); }
    appendRow(arr: any[]) { this.rows.push([...arr]); }
    deleteRow(r: number) { if (r >= 1 && r <= this.rows.length) this.rows.splice(r - 1, 1); }
  }

  const sheets = new Map<string, MemSheet>();
  let lockAcquired = 0;
  let lockReleased = 0;
  const mockSpreadsheet = {
    getSheetByName: (name: string) => sheets.get(name) || null,
    insertSheet: (name: string) => { const s = new MemSheet(name); sheets.set(name, s); return s; },
    getSpreadsheetTimeZone: () => 'UTC',
  };

  const sandbox: Record<string, any> = {
    console, Date, Math, Number, String, Boolean, Array, Object, JSON, RegExp, Error, parseInt, parseFloat, isNaN, isFinite,
    Logger: { log: () => {} },
    Session: { getScriptTimeZone: () => 'UTC' },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => { lockAcquired++; },
        releaseLock: () => { lockReleased++; },
      }),
    },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: () => null }),
    },
    CacheService: {
      getScriptCache: () => ({ get: () => null, put: () => {}, remove: () => {} }),
    },
    SpreadsheetApp: { openById: () => mockSpreadsheet },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt: string) => ({ _t: txt, setMimeType() { return this; }, getContent() { return this._t; } }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      computeHmacSha256Signature: (d: string, s: string) =>
        Array.from(crypto.createHmac('sha256', s).update(d, 'utf8').digest()).map((b: any) => (b > 127 ? b - 256 : b)),
      computeDigest: (_a: string, str: string) =>
        Array.from(crypto.createHash('sha256').update(str, 'utf8').digest()).map((b: any) => (b > 127 ? b - 256 : b)),
      base64Encode: (inp: string | number[]) =>
        typeof inp === 'string' ? Buffer.from(inp, 'utf8').toString('base64') : Buffer.from(inp.map((b) => (b < 0 ? b + 256 : b))).toString('base64'),
      base64Decode: (b64: string) => Array.from(Buffer.from(b64, 'base64')),
      newBlob: (bytes: number[]) => ({ getDataAsString: () => Buffer.from(bytes.map((b) => (b < 0 ? b + 256 : b))).toString('utf8') }),
      formatDate: (d: Date, _tz: string, fmt: string) => {
        const dt = d instanceof Date ? d : new Date(d);
        const iso = dt.toISOString();
        if (fmt === 'yyyy-MM-dd') return iso.slice(0, 10);
        if (fmt === 'HH:mm') return iso.slice(11, 16);
        if (fmt === 'HH:mm:ss') return iso.slice(11, 19);
        return iso.slice(11, 16);
      },
    },
  };

  vm.runInNewContext(gsCode, sandbox);
  sandbox.setupSheets();

  const callPost = (action: string, data: Record<string, any> = {}, token = '') =>
    JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({ action, token, data }) } }).getContent());

  const adminLogin = callPost('login', { email: 'admin@techythrone.com', password: 'admin123' });
  assert.equal(adminLogin.success, true);
  const adminToken = adminLogin.data.token;

  // 1. Mixed prefix (STU001) + blank row in Employees must NOT break getNextId('EMP') or login
  const empSheet = mockSpreadsheet.getSheetByName('Employees')!;
  empSheet.appendRow(['STU001', 'Student One', 'stu1@test.com', sandbox.hashPassword('pass123'), 'CS', '9876543210', 'trainee', '2026-01-01', 'active', '', 'HQ', 'onsite', false, 'EMP001']);
  empSheet.appendRow(['', '', '', '', '', '', '', '', '', '', '', '', '', '']); // blank row
  assert.equal(sandbox.getNextId(empSheet, 'EMP'), 'EMP002');
  const addedEmp = callPost('addEmployee', {
    name: 'Dev Two',
    email: 'dev2@test.com',
    password: 'password123',
    department: 'Engineering',
    role: 'trainee',
    allowMultipleLogin: false,
  }, adminToken);
  assert.equal(addedEmp.success, true);
  assert.equal(addedEmp.data.id, 'EMP002');

  // 2. Admin can toggle allowMultipleLogin: true via updateEmployee (previously stripped by doPost!)
  const toggled = callPost('updateEmployee', { id: 'EMP002', allowMultipleLogin: true }, adminToken);
  assert.equal(toggled.success, true);
  assert.equal(toggled.data.allowMultipleLogin, true);
  const emp2Login = callPost('login', { email: 'dev2@test.com', password: 'password123' });
  assert.equal(emp2Login.success, true);
  assert.equal(emp2Login.data.allowMultipleLogin, true);
  const emp2Token = emp2Login.data.token;

  // 3. Full checkIn -> getTodayAttendance -> checkOut -> second checkIn -> toggle OFF -> third checkIn blocked
  const ci1 = callPost('checkIn', { lat: 11.2588, lng: 75.7804, accuracy: 20, timestamp: Date.now() }, emp2Token);
  assert.equal(ci1.success, true);
  assert.equal(ci1.data.allowMultipleLogin, true);
  const today1 = callPost('getTodayAttendance', {}, emp2Token);
  assert.equal(today1.success, true);
  assert.equal(today1.data.recordId, ci1.data.recordId);
  assert.equal(today1.data.allowMultipleLogin, true);
  assert.equal(today1.data.todaySessions[0].allowMultipleLogin, true);
  const co1 = callPost('checkOut', { lat: 11.2588, lng: 75.7804, accuracy: 20, timestamp: Date.now() }, emp2Token);
  assert.equal(co1.success, true);
  assert.equal(co1.data.allowMultipleLogin, true);
  const ci2 = callPost('checkIn', { lat: 11.2588, lng: 75.7804, accuracy: 20, timestamp: Date.now() }, emp2Token);
  assert.equal(ci2.success, true);
  assert.equal(ci2.data.sessionNumber, 2);
  const co2 = callPost('checkOut', { lat: 11.2588, lng: 75.7804, accuracy: 20, timestamp: Date.now() }, emp2Token);
  assert.equal(co2.success, true);

  // Admin disables allowMultipleLogin (even with string 'false') -> server enforces single-login and getTodayAttendance reflects false
  const disableMulti = callPost('updateEmployee', { id: 'EMP002', allowMultipleLogin: 'false' }, adminToken);
  assert.equal(disableMulti.success, true);
  assert.equal(disableMulti.data.allowMultipleLogin, false);
  const todayAfterDisable = callPost('getTodayAttendance', {}, emp2Token);
  assert.equal(todayAfterDisable.success, true);
  assert.equal(todayAfterDisable.data.allowMultipleLogin, false);
  const ci3Blocked = callPost('checkIn', { lat: 11.2588, lng: 75.7804, accuracy: 20, timestamp: Date.now() }, emp2Token);
  assert.equal(ci3Blocked.success, false);
  assert.equal(ci3Blocked.message, 'You have already checked in today.');
  assert.equal(ci3Blocked.data.allowMultipleLogin, false);

  // 4. changePassword accepts oldPass / newPass aliases
  const chPw = callPost('changePassword', { oldPass: 'password123', newPass: 'newpass456' }, emp2Token);
  assert.equal(chPw.success, true);
  assert.equal(callPost('login', { email: 'dev2@test.com', password: 'newpass456' }).success, true);

  // 5. updateLeave accepts lowercase status & syncs adminReply + adminNotes
  const lv = callPost('submitLeave', { date: '2026-12-28', reason: 'Family event' }, emp2Token);
  assert.equal(lv.success, true);
  const lvUpd = callPost('updateLeave', { requestId: lv.data.requestId, status: 'approved', adminReply: 'Enjoy your day' }, adminToken);
  assert.equal(lvUpd.success, true);
  assert.equal(lvUpd.data.status, 'Approved');
  assert.equal(lvUpd.data.adminNotes, 'Enjoy your day');
  assert.equal(lvUpd.data.adminReply, 'Enjoy your day');

  // 6. addBranch accepts branchName / branchCode aliases
  const br = callPost('addBranch', { branchName: 'Kochi Hub', branchCode: 'KCH' }, adminToken);
  assert.equal(br.success, true);
  assert.equal(br.data.branchName, 'Kochi Hub');
  assert.equal(br.data.branchCode, 'KCH');

  // 7. saveCalendarBatch accepts events[] array
  const calBatch = callPost('saveCalendarBatch', {
    events: [
      { date: '2026-12-25', type: 'holiday', title: 'Christmas Day' },
      { date: '2026-12-26', type: 'half_day', title: 'Boxing Day Half' },
    ],
  }, adminToken);
  assert.equal(calBatch.success, true);
  assert.equal(calBatch.data.length, 2);

  // 8. updateAsset & updateAssetCategory must not leak _auth
  const catUpd = callPost('updateAssetCategory', { categoryId: 'CAT001', name: 'Laptops Pro' }, adminToken);
  assert.equal(catUpd.success, true);
  assert.equal('_auth' in catUpd.data, false);
  const astUpd = callPost('updateAsset', { assetId: 'AST0001', name: 'MacBook Pro 14 M3' }, adminToken);
  assert.equal(astUpd.success, true);
  assert.equal('_auth' in astUpd.data, false);

  // 9. createRole accepts tier alias & updateTaskStatus returns resolved 'completed' status at 100%
  const roleRes = callPost('createRole', { roleName: 'QA Mentor', tier: 7 }, adminToken);
  assert.equal(roleRes.success, true);
  assert.equal(roleRes.data.hierarchy, 7);
  const taskRes = callPost('createTask', { title: 'Finish QA', assignedTo: 'EMP002', dueDate: '2026-12-29' }, adminToken);
  assert.equal(taskRes.success, true);
  const taskDone = callPost('updateTaskStatus', { taskId: taskRes.data.taskId, progress: 100 }, emp2Token);
  assert.equal(taskDone.success, true);
  assert.equal(taskDone.data.status, 'completed');

  // 10. sheetDataToObjects preserves full ISO timestamp for AuditLogs.timestamp and skips blank rows
  const auditSheet = mockSpreadsheet.getSheetByName('AuditLogs')!;
  const beforeAuditCount = sandbox.sheetDataToObjects(auditSheet).length;
  assert.ok(beforeAuditCount >= 3, 'Logins earlier in this test should record USER_LOGIN audit rows');
  const isoTs = new Date('2026-12-14T09:30:00.000Z');
  auditSheet.appendRow(['AUD-1', isoTs, 'EMP001', 'Super Admin', 'superadmin', 'Auth', 'LOGIN', 'Login', 'info', 'User', 'EMP001', 'Super Admin', 'Signed in', '{}']);
  auditSheet.appendRow(['', '', '', '', '', '', '', '', '', '', '', '', '', '']);
  const auditRows = sandbox.sheetDataToObjects(auditSheet);
  assert.equal(auditRows.length, beforeAuditCount + 1);
  const aud1 = auditRows.find((r: any) => r.logId === 'AUD-1');
  assert.ok(aud1);
  assert.equal(aud1.timestamp, '2026-12-14T09:30:00.000Z');

  // 11. LockService acquired & released symmetrically for write actions
  assert.ok(lockAcquired > 0);
  assert.equal(lockAcquired, lockReleased);
});

test('Multiple Daily Logins: server-authoritative cross-device sync and stale localStorage protection in api.js', async () => {
  const code = fs.readFileSync('./public/js/api.js', 'utf-8');
  const store: Record<string, string> = {};
  const mockStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => { store[k] = String(v); },
    removeItem: (k: string) => { delete store[k]; },
  };
  const sessionStore: Record<string, string> = {
    userId: 'EMP200',
    userRole: 'student',
    userToken: 'live-signed-token.abc',
  };
  const mockSessionStorage = {
    getItem: (k: string) => (k in sessionStore ? sessionStore[k] : null),
    setItem: (k: string, v: string) => { sessionStore[k] = String(v); },
    removeItem: (k: string) => { delete sessionStore[k]; },
  };

  let fetchResponder: (url: string, opts: any) => any = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => 'application/json' },
    json: async () => ({ success: true, data: null }),
  });

  const sandbox: Record<string, any> = {
    localStorage: mockStorage,
    sessionStorage: mockSessionStorage,
    window: { location: { hostname: 'app.example.com', origin: 'https://app.example.com' } },
    document: { createElement: () => ({}) },
    console,
    Date,
    Math,
    JSON,
    URL,
    Set,
    Map,
    Promise,
    setTimeout,
    clearTimeout,
    fetch: (url: string, opts: any) => fetchResponder(url, opts),
  };
  vm.createContext(sandbox);
  vm.runInContext(
    code + '\nthis.__exports = { isUserMultiLoginAllowed, setUserMultiLoginPermission, buildTodayAttendancePayload, checkIn, checkOut, apiCall };',
    sandbox
  );
  const api = sandbox.__exports;

  // 1. Stale localStorage=true must NOT override explicit server object allowMultipleLogin=false
  api.setUserMultiLoginPermission('EMP200', true);
  assert.equal(api.isUserMultiLoginAllowed('emp200'), true);
  assert.equal(api.isUserMultiLoginAllowed({ id: 'EMP200', allowMultipleLogin: false }), false);
  assert.equal(api.isUserMultiLoginAllowed({ id: 'EMP200', allowMultipleLogin: 'false' }), false);

  // 2. buildTodayAttendancePayload respects explicit server boolean over stale localStorage
  const builtFalse = api.buildTodayAttendancePayload(
    [{ recordId: 'ATT1', empId: 'EMP200', date: '2026-12-14', checkInTime: '09:00 AM', checkOutTime: '05:00 PM' }],
    'EMP200',
    false
  );
  assert.equal(builtFalse.allowMultipleLogin, false);

  // 3. Cross-device live checkIn/checkOut preserves server allowMultipleLogin=true even when browser localStorage is empty
  delete store['techy_multi_login_perms'];
  delete store['techy_employees'];
  assert.equal(api.isUserMultiLoginAllowed('EMP200'), false);

  fetchResponder = async (url: string) => {
    if (url === '/api/attendance/check-in') {
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({
          success: true,
          remoteResult: {
            success: true,
            data: { recordId: 'ATT10', empId: 'EMP200', date: '2026-12-14', checkInTime: '09:05 AM', allowMultipleLogin: true },
          },
        }),
      };
    }
    if (url === '/api/attendance/check-out') {
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({
          success: true,
          remoteResult: {
            success: true,
            data: { recordId: 'ATT10', empId: 'EMP200', date: '2026-12-14', checkInTime: '09:05 AM', checkOutTime: '01:00 PM', allowMultipleLogin: true },
          },
        }),
      };
    }
    throw new Error('Unexpected fetch url: ' + url);
  };

  const liveIn = await api.checkIn('EMP200', '', 11.2588, 75.7804, 'Office', { accuracy: 15 });
  assert.equal(liveIn.success, true);
  assert.equal(liveIn.data.allowMultipleLogin, true);
  assert.equal(api.isUserMultiLoginAllowed('EMP200'), true);

  const liveOut = await api.checkOut('EMP200', '', 11.2588, 75.7804, 'Office', { accuracy: 15 });
  assert.equal(liveOut.success, true);
  assert.equal(liveOut.data.allowMultipleLogin, true);

  // 4. When live server rejects 2nd checkIn with "already checked in" (admin disabled multi-login remotely),
  //    client MUST NOT fake a local extra session and MUST sync localStorage back to false
  fetchResponder = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => 'application/json' },
    json: async () => ({
      success: false,
      remoteResult: {
        success: false,
        message: 'You have already checked in today.',
        data: { recordId: 'ATT10', empId: 'EMP200', date: '2026-12-14', checkInTime: '09:05 AM', checkOutTime: '01:00 PM', allowMultipleLogin: false },
      },
    }),
  });

  const liveBlocked = await api.checkIn('EMP200', '', 11.2588, 75.7804, 'Office', { accuracy: 15 });
  assert.equal(liveBlocked.success, false);
  assert.equal(liveBlocked.message, 'You have already checked in today.');
  assert.equal(liveBlocked.data.allowMultipleLogin, false);
  assert.equal(api.isUserMultiLoginAllowed('EMP200'), false);

  // 5. Remote getEmployees overwrites stale localStorage true with authoritative server false
  api.setUserMultiLoginPermission('EMP200', true);
  fetchResponder = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => 'application/json' },
    json: async () => ({
      success: true,
      data: [{ id: 'EMP200', name: 'Test Dev', role: 'student', allowMultipleLogin: false }],
    }),
  });
  const empsRes = await api.apiCall('getEmployees');
  assert.equal(empsRes.success, true);
  assert.equal(empsRes.data[0].allowMultipleLogin, false);
  assert.equal(api.isUserMultiLoginAllowed('EMP200'), false);
});

test('Code.gs maxDailyLogins: enforces daily check-in cap, allows unlimited (0), validates range, and blocks non-admin tampering', () => {
  const gsCode = fs.readFileSync('./google-apps-script/Code.gs', 'utf-8');

  class MemSheet {
    name: string;
    rows: any[][];
    constructor(name: string) {
      this.name = name;
      this.rows = [];
    }
    getLastRow() { return this.rows.length; }
    getLastColumn() { return this.rows[0] ? this.rows[0].length : 0; }
    appendRow(r: any[]) { this.rows.push([...r]); }
    getDataRange() { return { getValues: () => this.rows.map((r) => [...r]) }; }
    getRange(row: number, col: number, numRows = 1, numCols = 1) {
      const self = this;
      return {
        getValues() {
          const out: any[][] = [];
          for (let r = row - 1; r < row - 1 + numRows; r++) {
            const line: any[] = [];
            for (let c = col - 1; c < col - 1 + numCols; c++) {
              line.push(self.rows[r]?.[c] ?? '');
            }
            out.push(line);
          }
          return out;
        },
        setValue(val: any) {
          while (self.rows.length < row) self.rows.push([]);
          while (self.rows[row - 1].length < col) self.rows[row - 1].push('');
          self.rows[row - 1][col - 1] = val;
        },
        setValues(vals: any[][]) {
          for (let r = 0; r < vals.length; r++) {
            const targetR = row - 1 + r;
            while (self.rows.length <= targetR) self.rows.push([]);
            for (let c = 0; c < vals[r].length; c++) {
              const targetC = col - 1 + c;
              while (self.rows[targetR].length <= targetC) self.rows[targetR].push('');
              self.rows[targetR][targetC] = vals[r][c];
            }
          }
        },
        setFontWeight() { return this; },
        setBackground() { return this; },
        setFontColor() { return this; },
      };
    }
    deleteRow(rowIdx: number) { this.rows.splice(rowIdx - 1, 1); }
    setFrozenRows() {}
  }

  const sheets = new Map<string, MemSheet>();
  const mockSpreadsheet = {
    getSheetByName: (name: string) => sheets.get(name) || null,
    insertSheet: (name: string) => { const s = new MemSheet(name); sheets.set(name, s); return s; },
    getSpreadsheetTimeZone: () => 'UTC',
  };

  const sandbox: Record<string, any> = {
    console, Date, Math, Number, String, Boolean, Array, Object, JSON, RegExp, Error, parseInt, parseFloat, isNaN, isFinite,
    Logger: { log: () => {} },
    Session: { getScriptTimeZone: () => 'UTC' },
    LockService: {
      getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }),
    },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: () => null }),
    },
    CacheService: {
      getScriptCache: () => ({ get: () => null, put: () => {}, remove: () => {} }),
    },
    SpreadsheetApp: { openById: () => mockSpreadsheet },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt: string) => ({ _t: txt, setMimeType() { return this; }, getContent() { return this._t; } }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      computeHmacSha256Signature: (d: string, s: string) =>
        Array.from(crypto.createHmac('sha256', s).update(d, 'utf8').digest()).map((b: any) => (b > 127 ? b - 256 : b)),
      computeDigest: (_a: string, str: string) =>
        Array.from(crypto.createHash('sha256').update(str, 'utf8').digest()).map((b: any) => (b > 127 ? b - 256 : b)),
      base64Encode: (inp: string | number[]) =>
        typeof inp === 'string' ? Buffer.from(inp, 'utf8').toString('base64') : Buffer.from(inp.map((b) => (b < 0 ? b + 256 : b))).toString('base64'),
      base64Decode: (b64: string) => Array.from(Buffer.from(b64, 'base64')),
      newBlob: (bytes: number[]) => ({ getDataAsString: () => Buffer.from(bytes.map((b) => (b < 0 ? b + 256 : b))).toString('utf8') }),
      formatDate: (d: Date, _tz: string, fmt: string) => {
        const dt = d instanceof Date ? d : new Date(d);
        const iso = dt.toISOString();
        if (fmt === 'yyyy-MM-dd') return iso.slice(0, 10);
        if (fmt === 'HH:mm') return iso.slice(11, 16);
        if (fmt === 'HH:mm:ss') return iso.slice(11, 19);
        return iso.slice(11, 16);
      },
    },
  };

  vm.runInNewContext(gsCode, sandbox);
  sandbox.setupSheets();

  const callPost = (action: string, data: Record<string, any> = {}, token = '') =>
    JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({ action, token, data }) } }).getContent());

  const adminToken = callPost('login', { email: 'admin@techythrone.com', password: 'admin123' }).data.token;

  // 1. Add user with allowMultipleLogin=true and maxDailyLogins=2
  const addRes = callPost('addEmployee', {
    name: 'Capped User',
    email: 'capped@test.com',
    password: 'password123',
    department: 'Engineering',
    role: 'trainee',
    allowMultipleLogin: true,
    maxDailyLogins: 2,
  }, adminToken);
  assert.equal(addRes.success, true);
  assert.equal(addRes.data.allowMultipleLogin, true);
  assert.equal(addRes.data.maxDailyLogins, 2);

  // 2. Reject invalid maxDailyLogins values (1, -1, 25, non-numeric)
  assert.equal(callPost('updateEmployee', { id: addRes.data.id, maxDailyLogins: 1 }, adminToken).success, false);
  assert.equal(callPost('updateEmployee', { id: addRes.data.id, maxDailyLogins: -2 }, adminToken).success, false);
  assert.equal(callPost('updateEmployee', { id: addRes.data.id, maxDailyLogins: 25 }, adminToken).success, false);
  assert.equal(callPost('updateEmployee', { id: addRes.data.id, maxDailyLogins: 'abc' }, adminToken).success, false);

  // 3. Login returns maxDailyLogins=2; non-admin cannot raise their own cap
  const userLogin = callPost('login', { email: 'capped@test.com', password: 'password123' });
  assert.equal(userLogin.success, true);
  assert.equal(userLogin.data.maxDailyLogins, 2);
  const userToken = userLogin.data.token;

  const selfTamper = callPost('updateEmployee', { id: addRes.data.id, maxDailyLogins: 0 }, userToken);
  assert.equal(selfTamper.success, false);
  const profileAfterTamper = callPost('getProfile', {}, userToken);
  assert.equal(profileAfterTamper.success, true);
  assert.equal(profileAfterTamper.data.maxDailyLogins, 2);

  // 4. Session 1 checkIn + checkOut -> remainingLogins: 1, dailyLimitReached: false
  const ci1 = callPost('checkIn', { lat: 11.2588, lng: 75.7804, accuracy: 20, timestamp: Date.now(), maxDailyLogins: 0 }, userToken);
  assert.equal(ci1.success, true);
  assert.equal(ci1.data.maxDailyLogins, 2);
  assert.equal(ci1.data.remainingLogins, 1);
  assert.equal(ci1.data.dailyLimitReached, false);

  const co1 = callPost('checkOut', { lat: 11.2588, lng: 75.7804, accuracy: 20, timestamp: Date.now() }, userToken);
  assert.equal(co1.success, true);
  assert.equal(co1.data.maxDailyLogins, 2);
  assert.equal(co1.data.remainingLogins, 1);
  assert.equal(co1.data.dailyLimitReached, false);

  // 5. Session 2 checkIn + checkOut -> remainingLogins: 0, dailyLimitReached: true
  const ci2 = callPost('checkIn', { lat: 11.2588, lng: 75.7804, accuracy: 20, timestamp: Date.now() }, userToken);
  assert.equal(ci2.success, true);
  assert.equal(ci2.data.sessionNumber, 2);
  assert.equal(ci2.data.remainingLogins, 0);

  const co2 = callPost('checkOut', { lat: 11.2588, lng: 75.7804, accuracy: 20, timestamp: Date.now() }, userToken);
  assert.equal(co2.success, true);
  assert.equal(co2.data.maxDailyLogins, 2);
  assert.equal(co2.data.remainingLogins, 0);
  assert.equal(co2.data.dailyLimitReached, true);

  const todayAtCap = callPost('getTodayAttendance', {}, userToken);
  assert.equal(todayAtCap.success, true);
  assert.equal(todayAtCap.data.maxDailyLogins, 2);
  assert.equal(todayAtCap.data.remainingLogins, 0);
  assert.equal(todayAtCap.data.dailyLimitReached, true);

  // 6. Session 3 MUST be hard-blocked with clear limit message
  const ci3Blocked = callPost('checkIn', { lat: 11.2588, lng: 75.7804, accuracy: 20, timestamp: Date.now() }, userToken);
  assert.equal(ci3Blocked.success, false);
  assert.equal(ci3Blocked.message, 'Daily check-in limit reached (2/2 sessions completed today).');
  assert.equal(ci3Blocked.data.dailyLimitReached, true);
  assert.equal(ci3Blocked.data.remainingLogins, 0);

  // 7. Admin changes cap to 0 (Unlimited) -> Session 3 now succeeds!
  const uncap = callPost('updateEmployee', { id: addRes.data.id, maxDailyLogins: 0 }, adminToken);
  assert.equal(uncap.success, true);
  assert.equal(uncap.data.maxDailyLogins, 0);

  const ci3Allowed = callPost('checkIn', { lat: 11.2588, lng: 75.7804, accuracy: 20, timestamp: Date.now() }, userToken);
  assert.equal(ci3Allowed.success, true);
  assert.equal(ci3Allowed.data.sessionNumber, 3);
  assert.equal(ci3Allowed.data.maxDailyLogins, 0);
  assert.equal(ci3Allowed.data.remainingLogins, null);
  assert.equal(ci3Allowed.data.dailyLimitReached, false);
});

test('api.js & inputValidation: maxDailyLogins bounds validation, server sync, and local demo hard block', async () => {
  const { validateApiActionPayload } = await import('./inputValidation.ts');

  assert.equal(validateApiActionPayload('updateEmployee', { id: 'EMP002', maxDailyLogins: 0 }).valid, true);
  assert.equal(validateApiActionPayload('updateEmployee', { id: 'EMP002', maxDailyLogins: 2 }).valid, true);
  assert.equal(validateApiActionPayload('updateEmployee', { id: 'EMP002', maxDailyLogins: 20 }).valid, true);
  assert.equal(validateApiActionPayload('updateEmployee', { id: 'EMP002', maxDailyLogins: '' }).valid, true);
  assert.equal(validateApiActionPayload('updateEmployee', { id: 'EMP002', maxDailyLogins: 1 }).valid, false);
  assert.equal(validateApiActionPayload('updateEmployee', { id: 'EMP002', maxDailyLogins: 21 }).valid, false);
  assert.equal(validateApiActionPayload('addEmployee', { name: 'Valid Name', email: 'v@test.com', maxDailyLogins: -1 }).valid, false);

  const code = fs.readFileSync('./public/js/api.js', 'utf-8');
  const store: Record<string, string> = {};
  const mockStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => { store[k] = String(v); },
    removeItem: (k: string) => { delete store[k]; },
  };
  const sessionStore: Record<string, string> = {};
  const mockSessionStorage = {
    getItem: (k: string) => (k in sessionStore ? sessionStore[k] : null),
    setItem: (k: string, v: string) => { sessionStore[k] = String(v); },
    removeItem: (k: string) => { delete sessionStore[k]; },
  };

  const sandbox: Record<string, any> = {
    localStorage: mockStorage,
    sessionStorage: mockSessionStorage,
    window: { location: { hostname: 'localhost', origin: 'http://localhost:3000' } },
    document: { createElement: () => ({}) },
    console,
    Date,
    Math,
    JSON,
    URL,
    Set,
    Map,
    Promise,
    setTimeout,
    clearTimeout,
    fetch: async () => { throw new Error('local demo only'); },
  };
  vm.createContext(sandbox);
  vm.runInContext(
    code + '\nthis.__exports = { handleLocalDemoCall, getUserMaxDailyLogins, setUserMaxDailyLogins, buildTodayAttendancePayload };',
    sandbox
  );
  const api = sandbox.__exports;

  // Admin creates user with allowMultipleLogin=true, maxDailyLogins=2 in local demo mode
  const adminLogin = api.handleLocalDemoCall('login', { email: 'admin@techythrone.com', password: 'admin123' });
  const adminToken = adminLogin.data.token;
  const added = api.handleLocalDemoCall('addEmployee', {
    token: adminToken,
    name: 'Local Capped',
    email: 'localcap@test.com',
    password: 'password123',
    department: 'Tech',
    role: 'trainee',
    allowMultipleLogin: true,
    maxDailyLogins: 2,
  });
  assert.equal(added.success, true);
  assert.equal(added.data.maxDailyLogins, 2);
  assert.equal(api.getUserMaxDailyLogins(added.data.id), 2);

  const userLogin = api.handleLocalDemoCall('login', { email: 'localcap@test.com', password: 'password123' });
  const userToken = userLogin.data.token;
  const uid = added.data.id;

  // 2 sessions succeed, 3rd is blocked
  assert.equal(api.handleLocalDemoCall('checkIn', { token: userToken, empId: uid, lat: 11.2588, lng: 75.7804 }).success, true);
  assert.equal(api.handleLocalDemoCall('checkOut', { token: userToken, empId: uid, lat: 11.2588, lng: 75.7804 }).success, true);
  assert.equal(api.handleLocalDemoCall('checkIn', { token: userToken, empId: uid, lat: 11.2588, lng: 75.7804 }).success, true);
  const out2 = api.handleLocalDemoCall('checkOut', { token: userToken, empId: uid, lat: 11.2588, lng: 75.7804 });
  assert.equal(out2.success, true);
  assert.equal(out2.data.dailyLimitReached, true);
  assert.equal(out2.data.remainingLogins, 0);

  const thirdBlocked = api.handleLocalDemoCall('checkIn', { token: userToken, empId: uid, lat: 11.2588, lng: 75.7804 });
  assert.equal(thirdBlocked.success, false);
  assert.equal(thirdBlocked.message, 'Daily check-in limit reached (2/2 sessions completed today).');
  assert.equal(thirdBlocked.data.dailyLimitReached, true);

  // Stale localStorage cap must not override fresh server object cap=0
  api.setUserMaxDailyLogins(uid, 2);
  assert.equal(api.getUserMaxDailyLogins({ id: uid, maxDailyLogins: 0 }), 0);
});





