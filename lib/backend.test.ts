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

test('public/js/location.js classifies accuracy tiers, disables server IP fallback, and has no DISABLE_SERVER_WIFI_SCAN', () => {
  const code = fs.readFileSync('./public/js/location.js', 'utf-8');
  assert.equal(code.includes('DISABLE_SERVER_WIFI_SCAN'), false);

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
  };
  vm.runInNewContext(code, sandbox);
  const locMod = sandbox.module.exports;

  assert.equal(locMod.isValidCoordinates(11.2588, 75.7804), true);
  assert.equal(locMod.isValidCoordinates(0, 0), false);
  assert.equal(locMod.isValidCoordinates(null, null), false);

  const good = locMod.classifyBrowserAccuracy(15);
  assert.equal(good.classification, 'GPS_VERIFIED');
  assert.equal(good.verified, true);

  const coarse = locMod.classifyBrowserAccuracy(250);
  assert.equal(coarse.classification, 'BROWSER_LOCATION');
  assert.equal(coarse.verified, false);

  const policy = locMod.getLocationPolicy();
  assert.equal(policy.maxWaitMs, 2000);

  // Never block check-in when location fails
  const noLocCheck = locMod.evaluateLocationPolicy({
    lat: null,
    lng: null,
    classification: 'LOCATION_UNAVAILABLE',
    errorMessage: 'Permission denied',
  });
  assert.equal(noLocCheck.allowed, true);
  assert.equal(noLocCheck.statusLabel, 'NO_LOCATION');

  // Phase 5 status badge HTML generation
  const inOfficeBadge = locMod.formatPhase5StatusBadgeHtml({
    statusLabel: 'IN_OFFICE',
    officeMatch: true,
    branchName: 'Kozhikode Main Branch',
  });
  assert.equal(inOfficeBadge.includes('IN_OFFICE'), true);
  assert.equal(inOfficeBadge.includes('Kozhikode Main Branch'), true);

  const flaggedBadge = locMod.formatPhase5StatusBadgeHtml({
    statusLabel: 'OUTSIDE_OFFICE_REVIEW',
    accuracy: 420,
    flags: ['STALE_TIMESTAMP', 'IP_BROWSER_GAP'],
  });
  assert.equal(flaggedBadge.includes('OUTSIDE_OFFICE_REVIEW'), true);
  assert.equal(flaggedBadge.includes('Flagged'), true);
});

import {
  extractClientIp,
  parseOfficeIpAllowlist,
  verifyOfficeIp,
  computeLocationStatusLabel,
  runAntiFakeChecks,
  AttendanceSubmissionSchema,
} from './officeIpVerify';

test('Phase 4: extractClientIp reads x-forwarded-for first IP and strips ::ffff:', () => {
  const headers1 = new Headers({
    'x-forwarded-for': '::ffff:103.42.196.10, 172.16.0.1',
    'x-real-ip': '10.0.0.1',
  });
  assert.equal(extractClientIp(headers1), '103.42.196.10');

  const headers2 = new Headers({
    'x-real-ip': '::ffff:117.201.48.22',
  });
  assert.equal(extractClientIp(headers2), '117.201.48.22');
});

test('Phase 4: parseOfficeIpAllowlist and verifyOfficeIp match multi-branch IPs and CIDR', () => {
  const branches = parseOfficeIpAllowlist(
    'Kozhikode Main Branch=103.42.196.10,103.42.196.11;Kochi Branch=117.201.48.22;Trivandrum Campus=49.15.64.0/24'
  );
  assert.equal(branches.length, 3);

  const match1 = verifyOfficeIp('103.42.196.10', branches, false);
  assert.equal(match1.officeMatch, true);
  assert.equal(match1.branchName, 'Kozhikode Main Branch');

  const matchCidr = verifyOfficeIp('49.15.64.199', branches, false);
  assert.equal(matchCidr.officeMatch, true);
  assert.equal(matchCidr.branchName, 'Trivandrum Campus');

  const noMatch = verifyOfficeIp('8.8.8.8', branches, false);
  assert.equal(noMatch.officeMatch, false);
  assert.equal(noMatch.branchName, null);
});

test('Phase 5: computeLocationStatusLabel maps officeMatch, accuracy, and missing coords', () => {
  assert.equal(
    computeLocationStatusLabel({
      officeMatch: true,
      latitude: null,
      longitude: null,
      accuracy: null,
      source: 'none',
    }),
    'IN_OFFICE'
  );

  assert.equal(
    computeLocationStatusLabel({
      officeMatch: false,
      latitude: 11.2588,
      longitude: 75.7804,
      accuracy: 85,
      source: 'gps_wifi',
    }),
    'APPROXIMATE'
  );

  assert.equal(
    computeLocationStatusLabel({
      officeMatch: false,
      latitude: 11.2588,
      longitude: 75.7804,
      accuracy: 5000,
      source: 'ip_estimate',
    }),
    'OUTSIDE_OFFICE_REVIEW'
  );

  assert.equal(
    computeLocationStatusLabel({
      officeMatch: false,
      latitude: null,
      longitude: null,
      accuracy: null,
      source: 'none',
    }),
    'NO_LOCATION'
  );
});

test('Phase 6: runAntiFakeChecks flags stale timestamps, repeated coordinates, IP-browser gap, and check-in/out jump without blocking', () => {
  const nowMs = Date.now();
  const flags = runAntiFakeChecks({
    serverTimeMs: nowMs,
    clientTimestampMs: nowMs - 10 * 60 * 1000, // 10 minutes stale
    latitude: 11.2588,
    longitude: 75.7804,
    source: 'gps_wifi',
    ipLatitude: 8.5241, // Trivandrum (~370km from Kozhikode)
    ipLongitude: 76.9366,
    priorCheckIn: {
      latitude: 9.9312, // Kochi (~155km jump)
      longitude: 76.2673,
      serverTime: new Date(nowMs - 3600000).toISOString(),
    },
    recentCoordinatesHistory: [
      { date: '2026-12-03', latitude: 11.2588, longitude: 75.7804 },
    ],
  });

  assert.equal(flags.includes('STALE_TIMESTAMP'), true);
  assert.equal(flags.includes('REPEATED_COORDINATES'), true);
  assert.equal(flags.includes('IP_BROWSER_GAP'), true);
  assert.equal(flags.includes('CHECKIN_CHECKOUT_JUMP'), true);
});

test('Phase 4: AttendanceSubmissionSchema validates check-in payload with zod', () => {
  const parsed = AttendanceSubmissionSchema.safeParse({
    empId: 'EMP001',
    latitude: 11.2588,
    longitude: 75.7804,
    accuracy: 42,
    source: 'cached',
    timestamp: Date.now(),
  });
  assert.equal(parsed.success, true);
});

import {
  normalizeLegacyRoute,
  getAdminPageKeyFromPath,
  getAdminPageTitle,
  getStudentPageTitle,
  isManagementRoute,
} from './routeUtils';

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
