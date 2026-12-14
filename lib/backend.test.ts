import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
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



