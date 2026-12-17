 /**
 * ============================================================
 *  Techythrone Academy — Attendance Management System
 *  Google Apps Script Backend (Web App)
 * ============================================================
 *
 *  Deploy as:  Web App  →  Execute as "Me"  →  Access "Anyone"
 *  Replace SPREADSHEET_ID with your Google Sheets ID.
 * ============================================================
 */

// ─── Configuration & Secure Properties ──────────────────────
var _scriptProps = PropertiesService.getScriptProperties();
const SPREADSHEET_ID = _scriptProps.getProperty('SPREADSHEET_ID') || '1vg9E6jd2CcUNFO3_hhzwFajrlOYk8Z8JyC8PdNtWC6Q';
const DRIVE_FOLDER_NAME = _scriptProps.getProperty('DRIVE_FOLDER_NAME') || 'TechythroneAttendance';

// ─── Cybersecurity & Access Control Configuration ────────────
// Server-side cryptographic secret for HMAC-SHA256 tokens (Never share or expose to frontend!)
const SERVER_SECRET = _scriptProps.getProperty('SERVER_SECRET') || 'Techythrone_Attendance_SecKey_2026_!@#$9911';
// System salt for password hashing (Defends against rainbow table attacks)
const SYSTEM_SALT = _scriptProps.getProperty('SYSTEM_SALT') || 'T3chythr0n3_S@lt_2026_xYz99';

// Role Hierarchy Tiers (Tier 1 = Master Super Admin, Tier 8 = Trainee/Student)
var ROLE_TIERS = {
  superadmin: 1,
  admin: 2,
  teamhead: 3,
  teammanager: 4,
  branchhead: 5,
  teamlead: 6,
  instructor: 7,
  trainee: 8
};

// ─── Entry Points ───────────────────────────────────────────

/**
 * GET handler — simple health-check endpoint.
 */
function doGet(e) {
  return ContentService
    .createTextOutput(JSON.stringify({
      success: true,
      message: 'Techythrone Academy Attendance API is running (Protected by HMAC & Server RBAC).',
      timestamp: new Date().toISOString()
    }))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * POST handler — parses the JSON body, verifies session token,
 * validates server-side role permissions, routes to handler, and returns JSON.
 */
function doPost(e) {
  var scriptLock = null;
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse(false, null, 'Empty request body.', 400, 'BAD_REQUEST');
    }
    var body = JSON.parse(e.postData.contents);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse(false, null, 'Invalid JSON object payload.', 400, 'BAD_REQUEST');
    }
    var action = String(body.action || '').trim();
    if (!action) {
      return jsonResponse(false, null, 'Action is required.', 400, 'BAD_REQUEST');
    }
    // Clone payload into a clean object (merging top-level & nested body.data) and strip spoofable & prototype-pollution keys
    var data = {};
    var allowMultiField = (action === 'addEmployee' || action === 'updateEmployee');
    var blockedKeys = { _auth: 1, callerId: 1, callerRole: 1, __proto__: 1, constructor: 1, prototype: 1 };
    if (!allowMultiField) {
      blockedKeys.allowMultipleLogin = 1;
      blockedKeys.maxDailyLogins = 1;
    }
    var copyCleanFields = function (src) {
      if (!src || typeof src !== 'object' || Array.isArray(src)) return;
      Object.keys(src).forEach(function (k) {
        if (k === 'data' || k === 'action' || k === 'token' || blockedKeys[k]) return;
        var v = src[k];
        data[k] = typeof v === 'string' ? v.replace(/\u0000/g, '') : v;
      });
    };
    copyCleanFields(body);
    if (body.data && typeof body.data === 'object' && !Array.isArray(body.data)) {
      copyCleanFields(body.data);
    }
    var token = body.token || (body.data && typeof body.data === 'object' ? body.data.token : '');

    // ── 1. Public Endpoint: Login & Login Rate-Limit Status ──
    if (action === 'login') {
      var loginCheck = validateActionInputServer('login', data);
      if (loginCheck) return jsonResponse(false, null, loginCheck, 400, 'INVALID_INPUT');
      return handleLogin(data);
    }
    if (action === 'checkFormRateLimitStatus' && String(data.formKey || '').trim() === 'login') {
      return handleCheckFormRateLimitStatusServer(data);
    }

    // ── 2. Authenticate Session Token & Re-Verify Live Account Status/Role ──
    var auth = resolveVerifiedUserServer(token);
    if (!auth) {
      return unauthorizedResponse('Unauthorized: Invalid, expired, or inactive session. Please log in.');
    }

    // Normalize authoritative user role and ID strictly from verified session + Employees sheet
    var userRole = (auth.role || '').toLowerCase().replace(/[\s_-]+/g, '');
    var userId = String(auth.userId || '').trim();
    data._auth = auth;

    // Define Authoritative Role Privilege Groups
    var roleTier = getRoleTier(userRole);
    var isSuperAdmin = (userRole === 'superadmin') || (userId.toUpperCase() === 'EMP001') || (roleTier === 1);
    var isAdmin = isSuperAdmin || (userRole === 'admin') || (userRole === 'administrator') || (roleTier <= 2);
    var isSupervisor = isAdmin || (roleTier >= 3 && roleTier <= 6);
    var isStaffMember = isAdmin || (roleTier >= 3 && roleTier <= 7);

    // ── 3. Server-Side Role-Based Access Control (RBAC — HTTP 403) ──

    // Helper: check if caller role has a specific module permission in Roles sheet
    var callerHasPerm = function(permId) {
      if (isAdmin) return true;
      if (roleTier >= 8) return false; // Employees/Trainees never hold admin module permissions
      try {
        var rSheet = getSheet('Roles');
        if (!rSheet) return false;
        var rObjs = sheetDataToObjects(rSheet);
        for (var ri = 0; ri < rObjs.length; ri++) {
          var rClean = String(rObjs[ri].roleId || '').toLowerCase().replace(/[\s_-]+/g, '');
          if (rClean === userRole) {
            var pList = typeof rObjs[ri].permissions === 'string' ? JSON.parse(rObjs[ri].permissions) : rObjs[ri].permissions;
            return Array.isArray(pList) && pList.indexOf(permId) !== -1;
          }
        }
      } catch (e) {}
      return false;
    };

    // A. Module-Aware Administrative Operations (403 Forbidden on role denial)
    var userMgmtActions = ['addEmployee', 'updateEmployee', 'deleteEmployee'];
    if (userMgmtActions.indexOf(action) !== -1 && !isAdmin && !callerHasPerm('user_management')) {
      return forbiddenResponse('Forbidden: User Management privileges required.');
    }

    if (action === 'assignTeamMembers' && !isAdmin && !callerHasPerm('user_management') && !callerHasPerm('team_management')) {
      return forbiddenResponse('Forbidden: Team Management privileges required.');
    }

    var roleMgmtActions = ['createRole', 'updateRole', 'deleteRole', 'updateRolePermissions', 'assignUserRole'];
    if (roleMgmtActions.indexOf(action) !== -1 && !isAdmin && !callerHasPerm('system_configuration') && !callerHasPerm('user_management')) {
      return forbiddenResponse('Forbidden: Role Management privileges required.');
    }

    var branchMgmtActions = ['addBranch', 'updateBranchStatus', 'deleteBranch'];
    if (branchMgmtActions.indexOf(action) !== -1 && !isAdmin && !callerHasPerm('branches_classes')) {
      return forbiddenResponse('Forbidden: Branch Management privileges required.');
    }

    var assetMgmtActions = [
      'addAssetCategory', 'updateAssetCategory', 'deleteAssetCategory',
      'addAsset', 'updateAsset', 'deleteAsset', 'assignAsset', 'returnAsset'
    ];
    if (assetMgmtActions.indexOf(action) !== -1) {
      var assetCallerScope = resolveTeamScopeServer(auth);
      if (assetCallerScope.isScoped || !isAdmin) {
        return forbiddenResponse('Forbidden: Company-wide Asset Management privileges required.');
      }
    }

    if (action === 'updateSettings' && !isAdmin && !callerHasPerm('settings') && !callerHasPerm('system_configuration')) {
      return forbiddenResponse('Forbidden: System Settings privileges required.');
    }

    if ((action === 'getAuditLogs' || action === 'getRateLimitAlerts') && !isAdmin && !callerHasPerm('audit_trail')) {
      return forbiddenResponse('Forbidden: Audit Trail privileges required.');
    }

    if ((action === 'unlockRateLimit' || action === 'dismissRateLimitAlert') && !isAdmin) {
      return forbiddenResponse('Forbidden: Administrator privileges required to manage rate-limit permissions.');
    }

    if (action === 'checkFormRateLimitStatus') {
      if (String(data.formKey || '').trim() !== 'login') {
        data.subjectKey = userId; // Always bind status lookup to authenticated caller
      }
    }

    var calendarWriteActions = ['saveCalendarEvent', 'saveCalendarBatch', 'deleteCalendarEvent', 'saveCalendarConfig'];
    if (calendarWriteActions.indexOf(action) !== -1 && !isAdmin && !callerHasPerm('calendar_management')) {
      return forbiddenResponse('Forbidden: Calendar Management privileges required to modify company working or leave days.');
    }

    // B. Leave Review & Approval Operations (Admin or Team Leaders only; Employees get 403)
    if (action === 'updateLeave' && !isSupervisor && !isStaffMember && !callerHasPerm('leave_applications')) {
      return forbiddenResponse('Forbidden: Supervisory permissions required to review or update leave requests.');
    }

    // C. Supervisory & Staff Overview Operations (Employees get 403)
    var staffOverviewActions = [
      'getAllAttendance', 'getAttendanceRatios', 'getDashboardStats',
      'getAllLeaves'
    ];
    if (staffOverviewActions.indexOf(action) !== -1 && !isStaffMember) {
      return forbiddenResponse('Forbidden: Staff permissions required.');
    }

    // D. Employees Directory Access (Employees get 403; Leaders get team-scoped list)
    if (action === 'getEmployees' && !isStaffMember) {
      return forbiddenResponse('Forbidden: Restricted to team leaders and administrators.');
    }

    // E. Task Creation / Editing / Deletion Role Gate (Employees get 403)
    if ((action === 'createTask' || action === 'updateTask' || action === 'deleteTask') && !isStaffMember) {
      return forbiddenResponse('Forbidden: Only team leaders and administrators can create, edit, or delete tasks.');
    }

    // F. Self-Identity Protections (Defends against IDOR and Impersonation)
    if (action === 'checkIn' || action === 'checkOut') {
      if (!isAdmin && data.empId && String(data.empId).trim().toUpperCase() !== userId.toUpperCase()) {
        return forbiddenResponse('Forbidden: You can only check in/out for your own account.');
      }
      data.empId = userId; // Always force check-in/out identity to verified token owner
    }

    if (action === 'submitLeave') {
      if (!isAdmin && data.empId && String(data.empId).trim().toUpperCase() !== userId.toUpperCase()) {
        return forbiddenResponse('Forbidden: You can only submit leave requests for yourself.');
      }
      data.empId = userId; // Always force leave identity to verified token owner
    }

    if (action === 'getProfile' || action === 'getLeaves' || action === 'getTodayAttendance' || action === 'getAttendance') {
      var requestedEmpId = String(data.empId || data.id || '').trim();
      if (!requestedEmpId) {
        data.empId = userId;
        if (action === 'getProfile') data.id = userId;
      } else {
        var readScope = resolveTeamScopeServer(auth);
        if (!canAccessEmployeeRecordServer(readScope, requestedEmpId)) {
          return notFoundResponse('Record not found.');
        }
      }
    }

    if (action === 'changePassword') {
      var targetPwEmpId = String(data.empId || userId).trim();
      if (!isSuperAdmin && targetPwEmpId.toUpperCase() !== userId.toUpperCase()) {
        return forbiddenResponse('Forbidden: You can only change your own password.');
      }
      data.empId = targetPwEmpId;
    }

    // ── 3.5 Server-Side Input & Upload Validation (HTTP 400) ──
    var inputErr = validateActionInputServer(action, data);
    if (inputErr) {
      return jsonResponse(false, null, inputErr, 400, 'INVALID_INPUT');
    }

    // ── 3.75 Concurrency Lock for Write Actions (prevents duplicate IDs / row races) ──
    var readOnlyActions = {
      getEmployees: 1, getProfile: 1, getTodayAttendance: 1, getAttendance: 1,
      getAllAttendance: 1, getAttendanceRatios: 1, getDashboardStats: 1,
      getLeaves: 1, getAllLeaves: 1, getRoles: 1, getBranches: 1,
      getAssetCategories: 1, getAssets: 1, getAssetAssignments: 1,
      getTasks: 1, getAuditLogs: 1, getRateLimitAlerts: 1,
      checkFormRateLimitStatus: 1, getCalendarEvents: 1, getCalendarConfig: 1,
      getSettings: 1
    };
    if (!readOnlyActions[action] && typeof LockService !== 'undefined' && LockService && typeof LockService.getScriptLock === 'function') {
      try {
        scriptLock = LockService.getScriptLock();
        scriptLock.waitLock(10000);
      } catch (lockErr) {
        scriptLock = null;
      }
    }

    // ── 4. Route to Action Handlers ──
    switch (action) {
      // ── Auth ──
      case 'login':                return handleLogin(data);
      case 'logout':               return handleLogout(token, data._auth);

      // ── Employees & Teams ──
      case 'getEmployees':         return handleGetEmployees(data);
      case 'addEmployee':          return handleAddEmployee(data);
      case 'updateEmployee':       return handleUpdateEmployee(data);
      case 'deleteEmployee':       return handleDeleteEmployee(data);
      case 'assignTeamMembers':    return handleAssignTeamMembers(data);
      case 'getProfile':           return handleGetProfile(data);
      case 'changePassword':       return handleChangePassword(data);

      // ── Attendance ──
      case 'checkIn':              return handleCheckIn(data);
      case 'checkOut':             return handleCheckOut(data);
      case 'getTodayAttendance':   return handleGetTodayAttendance(data);
      case 'getAttendance':        return handleGetAttendance(data);
      case 'getAllAttendance':      return handleGetAllAttendance(data);
      case 'getAttendanceRatios':  return handleGetAttendanceRatios(data);
      case 'getDashboardStats':    return handleGetDashboardStats(data);

      // ── Leave ──
      case 'submitLeave':          return handleSubmitLeave(data);
      case 'getLeaves':            return handleGetLeaves(data);
      case 'getAllLeaves':          return handleGetAllLeaves(data);
      case 'updateLeave':          return handleUpdateLeave(data);

      // ── Roles & Permissions (Management) ──
      case 'getRoles':              return handleGetRoles();
      case 'createRole':            return handleCreateRole(data);
      case 'updateRole':            return handleUpdateRole(data);
      case 'deleteRole':            return handleDeleteRole(data);
      case 'updateRolePermissions': return handleUpdateRolePermissions(data);
      case 'assignUserRole':        return handleAssignUserRole(data);

      // ── Branches (Management) ──
      case 'getBranches':           return handleGetBranches();
      case 'addBranch':             return handleAddBranch(data);
      case 'updateBranchStatus':    return handleUpdateBranchStatus(data);
      case 'deleteBranch':          return handleDeleteBranch(data);

      // ── Assets (Management) ──
      case 'getAssetCategories':    return handleGetAssetCategories();
      case 'addAssetCategory':      return handleAddAssetCategory(data);
      case 'updateAssetCategory':   return handleUpdateAssetCategory(data);
      case 'deleteAssetCategory':   return handleDeleteAssetCategory(data);
      case 'getAssets':             return handleGetAssets(data);
      case 'addAsset':              return handleAddAsset(data);
      case 'updateAsset':           return handleUpdateAsset(data);
      case 'deleteAsset':           return handleDeleteAsset(data);
      case 'getAssetAssignments':   return handleGetAssetAssignments(data);
      case 'assignAsset':           return handleAssignAsset(data);
      case 'returnAsset':           return handleReturnAsset(data);

      // ── Tasks (Employee Task Management & Tracking) ──
      case 'getTasks':             return handleGetTasks(data);
      case 'createTask':           return handleCreateTask(data);
      case 'updateTask':           return handleUpdateTask(data);
      case 'updateTaskStatus':     return handleUpdateTaskStatus(data);
      case 'deleteTask':           return handleDeleteTask(data);

      // ── Audit Trail & Rate-Limit Alerts ──
      case 'getAuditLogs':               return handleGetAuditLogs(data);
      case 'logAuditEvent':              return handleLogAuditEvent(data);
      case 'getRateLimitAlerts':         return handleGetRateLimitAlerts(data);
      case 'unlockRateLimit':            return handleUnlockRateLimit(data);
      case 'dismissRateLimitAlert':      return handleDismissRateLimitAlert(data);
      case 'checkFormRateLimitStatus':   return handleCheckFormRateLimitStatusServer(data);

      // ── Company Calendar ──
      case 'getCalendarEvents':    return handleGetCalendarEvents(data);
      case 'saveCalendarEvent':    return handleSaveCalendarEvent(data);
      case 'saveCalendarBatch':    return handleSaveCalendarBatch(data);
      case 'deleteCalendarEvent':  return handleDeleteCalendarEvent(data);
      case 'getCalendarConfig':    return handleGetCalendarConfig();
      case 'saveCalendarConfig':   return handleSaveCalendarConfig(data);

      // ── Settings ──
      case 'getSettings':          return handleGetSettings();
      case 'updateSettings':       return handleUpdateSettings(data);

      default:
        return jsonResponse(false, null, 'Unknown action: ' + action, 400, 'BAD_REQUEST');
    }
  } catch (err) {
    return jsonResponse(false, null, 'Server error: ' + (err && err.message ? err.message : String(err)), 500, 'INTERNAL_ERROR');
  } finally {
    if (scriptLock) {
      try { scriptLock.releaseLock(); } catch (lockReleaseErr) {}
    }
  }
}

// ─── Response Helpers ───────────────────────────────────────

/**
 * Build a standard JSON response with structured HTTP status code metadata
 * so API proxies can map 401/403/404 responses accurately.
 */
function jsonResponse(success, data, message, statusCode, errorCode) {
  var code = statusCode || (success ? 200 : 400);
  var payload = {
    success: success,
    data: data,
    message: message || '',
    statusCode: code
  };
  if (!success && errorCode) {
    payload.errorCode = errorCode;
  }
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function unauthorizedResponse(message) {
  return jsonResponse(false, null, message || 'Unauthorized: Authentication required.', 401, 'UNAUTHORIZED');
}

function forbiddenResponse(message) {
  return jsonResponse(false, null, message || 'Forbidden: You do not have permission to perform this action.', 403, 'FORBIDDEN');
}

function notFoundResponse(message) {
  return jsonResponse(false, null, message || 'Record not found.', 404, 'NOT_FOUND');
}

// ─── Sheet Setup ────────────────────────────────────────────

/**
 * Run once to bootstrap every sheet and seed default data.
 * Safe to run again — skips sheets that already exist.
 */
function setupSheets() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);

  // ── Employees ──
  var empHeaders = [
    'id', 'name', 'email', 'password', 'department',
    'phone', 'role', 'joiningDate', 'status', 'profilePhotoUrl', 'branch', 'workMode', 'allowMultipleLogin', 'maxDailyLogins', 'leaderId'
  ];
  var empSheet = createSheetIfMissing(ss, 'Employees', empHeaders);

  // If Employees sheet already existed without newer columns, append them
  if (empSheet.getLastColumn() > 0) {
    var curEmpHeaders = empSheet.getRange(1, 1, 1, empSheet.getLastColumn()).getValues()[0];
    if (curEmpHeaders.indexOf('branch') === -1) {
      empSheet.getRange(1, empSheet.getLastColumn() + 1).setValue('branch').setFontWeight('bold');
    }
    if (curEmpHeaders.indexOf('workMode') === -1) {
      empSheet.getRange(1, empSheet.getLastColumn() + 1).setValue('workMode').setFontWeight('bold');
    }
    if (curEmpHeaders.indexOf('allowMultipleLogin') === -1) {
      empSheet.getRange(1, empSheet.getLastColumn() + 1).setValue('allowMultipleLogin').setFontWeight('bold');
    }
    if (curEmpHeaders.indexOf('maxDailyLogins') === -1) {
      empSheet.getRange(1, empSheet.getLastColumn() + 1).setValue('maxDailyLogins').setFontWeight('bold');
    }
    if (curEmpHeaders.indexOf('leaderId') === -1) {
      empSheet.getRange(1, empSheet.getLastColumn() + 1).setValue('leaderId').setFontWeight('bold');
    }
  }

  // Ensure primary admin EMP001 has role 'superadmin'
  if (empSheet.getLastRow() > 1) {
    var empData = empSheet.getDataRange().getValues();
    var hRow = empData[0];
    var rCol = hRow.indexOf('role');
    var idCol = hRow.indexOf('id');
    if (rCol !== -1 && idCol !== -1) {
      for (var er = 1; er < empData.length; er++) {
        if (empData[er][idCol] === 'EMP001' && empData[er][rCol] !== 'superadmin') {
          empSheet.getRange(er + 1, rCol + 1).setValue('superadmin');
          break;
        }
      }
    }
  }

  // ── Roles ──
  var rolesHeaders = ['roleId', 'roleName', 'hierarchy', 'permissions', 'description', 'icon', 'color', 'dataScope'];
  var rolesSheet = createSheetIfMissing(ss, 'Roles', rolesHeaders);
  if (rolesSheet.getLastColumn() > 0) {
    var curRoleHeaders = rolesSheet.getRange(1, 1, 1, rolesSheet.getLastColumn()).getValues()[0];
    if (curRoleHeaders.indexOf('icon') === -1) {
      rolesSheet.getRange(1, rolesSheet.getLastColumn() + 1).setValue('icon').setFontWeight('bold');
    }
    if (curRoleHeaders.indexOf('color') === -1) {
      rolesSheet.getRange(1, rolesSheet.getLastColumn() + 1).setValue('color').setFontWeight('bold');
    }
    if (curRoleHeaders.indexOf('dataScope') === -1) {
      rolesSheet.getRange(1, rolesSheet.getLastColumn() + 1).setValue('dataScope').setFontWeight('bold');
    }
  }
  if (rolesSheet && rolesSheet.getLastRow() <= 1) {
    var defaultRoles = [
      ['superadmin', 'Super Admin', 1, JSON.stringify(['dashboard', 'user_management', 'team_management', 'calendar_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management', 'audit_trail', 'branches_classes', 'settings', 'system_configuration']), 'Unrestricted master access to all platform features.', 'crown', '#6D28D9', 'all'],
      ['admin', 'Admin', 2, JSON.stringify(['dashboard', 'user_management', 'team_management', 'calendar_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management', 'audit_trail', 'branches_classes', 'settings']), 'Administrative access across users, logs, and settings.', 'shield', '#6D28D9', 'all'],
      ['teamhead', 'Team Head', 3, JSON.stringify(['dashboard', 'user_management', 'team_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management']), 'Supervises department heads and operational teams.', 'users', '#6D28D9', 'all'],
      ['teammanager', 'Team Manager', 4, JSON.stringify(['dashboard', 'team_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'task_management']), 'Supervises daily operations and leave requests.', 'bar-chart', '#6D28D9', 'all'],
      ['branchhead', 'Branch Head', 5, JSON.stringify(['dashboard', 'attendance_logs', 'leave_applications', 'task_management', 'branches_classes']), 'Head of branch operations and branch classes.', 'building', '#6D28D9', 'all'],
      ['teamlead', 'Team Lead', 6, JSON.stringify(['dashboard', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management']), 'Leads project pods and monitors assigned team members.', 'target', '#6D28D9', 'team'],
      ['instructor', 'Instructor', 7, JSON.stringify(['dashboard', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management']), 'Conducts sessions and monitors assigned team attendance, tasks, and leaves.', 'book-open', '#6D28D9', 'team'],
      ['trainee', 'Trainee', 8, JSON.stringify(['dashboard', 'task_management']), 'Standard student/trainee account with attendance check-in.', 'graduation-cap', '#6D28D9', 'all']
    ];
    defaultRoles.forEach(function(r) { rolesSheet.appendRow(r); });
  } else if (rolesSheet && rolesSheet.getLastRow() > 1) {
    // If Roles sheet already exists, ensure roles have required permissions and default dataScope
    var rData = rolesSheet.getDataRange().getValues();
    var rHeaders = rData[0];
    var permCol = rHeaders.indexOf('permissions');
    var idCol = rHeaders.indexOf('roleId');
    var scopeCol = rHeaders.indexOf('dataScope');
    if (permCol !== -1 && idCol !== -1) {
      for (var rIdx = 1; rIdx < rData.length; rIdx++) {
        var rId = String(rData[rIdx][idCol]).toLowerCase();
        if (scopeCol !== -1) {
          var existingScope = String(rData[rIdx][scopeCol] || '').trim().toLowerCase();
          if (existingScope !== 'all' && existingScope !== 'team') {
            rolesSheet.getRange(rIdx + 1, scopeCol + 1).setValue(getDefaultRoleDataScopeServer(rId));
          }
        }
        try {
          var curPerms = JSON.parse(rData[rIdx][permCol]);
          if (Array.isArray(curPerms)) {
            var changed = false;
            if ((rId === 'superadmin' || rId === 'admin') && curPerms.indexOf('asset_management') === -1) {
              curPerms.push('asset_management');
              changed = true;
            }
            if ((rId === 'superadmin' || rId === 'admin') && curPerms.indexOf('audit_trail') === -1) {
              curPerms.push('audit_trail');
              changed = true;
            }
            if ((rId === 'superadmin' || rId === 'admin') && curPerms.indexOf('calendar_management') === -1) {
              curPerms.push('calendar_management');
              changed = true;
            }
            if ((rId === 'superadmin' || rId === 'admin' || rId === 'teamhead' || rId === 'teammanager') && curPerms.indexOf('team_management') === -1) {
              curPerms.push('team_management');
              changed = true;
            }
            if (rId === 'teamlead' || rId === 'instructor') {
              ['attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'].forEach(function (tp) {
                if (curPerms.indexOf(tp) === -1) {
                  curPerms.push(tp);
                  changed = true;
                }
              });
            }
            if (curPerms.indexOf('task_management') === -1) {
              curPerms.push('task_management');
              changed = true;
            }
            if (changed) {
              rolesSheet.getRange(rIdx + 1, permCol + 1).setValue(JSON.stringify(curPerms));
            }
          }
        } catch(e) {}
      }
    }
  }

  // ── AuditLogs ──
  var auditHeaders = [
    'logId', 'timestamp', 'actorId', 'actorName', 'actorRole',
    'module', 'action', 'actionLabel', 'severity',
    'targetType', 'targetId', 'targetName', 'summary', 'details'
  ];
  createSheetIfMissing(ss, 'AuditLogs', auditHeaders);

  // ── RateLimitAlerts ──
  createSheetIfMissing(ss, 'RateLimitAlerts', RATE_LIMIT_ALERTS_HEADERS);

  // ── Asset Categories ──
  var catHeaders = ['categoryId', 'name', 'icon', 'description'];
  var catSheet = createSheetIfMissing(ss, 'AssetCategories', catHeaders);
  if (catSheet && catSheet.getLastRow() <= 1) {
    var defaultCats = [
      ['CAT001', 'Laptop', 'laptop', 'Company laptops and notebooks'],
      ['CAT002', 'Mobile Phone', 'smartphone', 'Company-issued mobile phones'],
      ['CAT003', 'SIM Card', 'wifi', 'Company SIM cards and cellular plans'],
      ['CAT004', 'Software Subscription', 'key', 'Premium software licenses (ChatGPT, Canva, Adobe, etc.)'],
      ['CAT005', 'Tablet', 'tablet', 'Company tablets and iPads'],
      ['CAT006', 'Monitor', 'monitor', 'External monitors and displays'],
      ['CAT007', 'Accessories', 'headphones', 'Keyboards, mice, headsets, adapters'],
      ['CAT008', 'ID Card / Access', 'id-card', 'Security access cards and badges'],
      ['CAT009', 'Other', 'package', 'Miscellaneous organizational assets']
    ];
    defaultCats.forEach(function(c) { catSheet.appendRow(c); });
  }

  // ── Assets ──
  var assetHeaders = ['assetId', 'name', 'categoryId', 'brand', 'model', 'serialNumber', 'licenseKey', 'purchaseDate', 'purchaseCost', 'warrantyExpiry', 'status', 'notes', 'createdAt', 'createdBy', 'specifications'];
  var assetSheet = createSheetIfMissing(ss, 'Assets', assetHeaders);
  if (assetSheet && assetSheet.getLastRow() <= 1) {
    var today = getTodayDateString();
    var defaultAssets = [
      ['AST0001', 'MacBook Pro 14"', 'CAT001', 'Apple', 'M3 Pro / 18GB / 512GB', 'C02GK9P8MD6R', '', '2026-01-15', 199900, '2027-01-15', 'assigned', 'Assigned with charger and laptop bag', today, 'EMP001', 'Apple M3 Pro chip, 18GB unified memory, 512GB SSD'],
      ['AST0002', 'iPhone 15', 'CAT002', 'Apple', '128GB Black', 'DN6L9P2MXR1', '', '2026-02-01', 79900, '2027-02-01', 'assigned', 'Company official phone for business calls', today, 'EMP001', '128GB Storage, 5G Capable'],
      ['AST0003', 'Airtel Business 5G SIM', 'CAT003', 'Airtel', 'Unlimited Calling + 100GB/mo', '+91 98765 00112', '', '2026-02-01', 999, '', 'assigned', 'Corporate postpaid SIM card', today, 'EMP001', 'Airtel Corporate Postpaid 5G Plan'],
      ['AST0004', 'ChatGPT Plus Premium', 'CAT004', 'OpenAI', 'Team / Plus License', '', 'OPENAI-TEAM-TT-2026-A49X', '2026-01-01', 2000, '2026-12-31', 'assigned', 'Assigned for curriculum & code development', today, 'EMP001', 'GPT-4o / Team Workspace Subscription'],
      ['AST0005', 'Canva Pro Enterprise', 'CAT004', 'Canva', 'Enterprise Seat', '', 'CANVA-SEAT-DESIGN-004', '2026-01-10', 4000, '2027-01-10', 'available', 'Seat available for marketing / UI team', today, 'EMP001', 'Brand Kit & Pro Templates Access'],
      ['AST0006', 'Dell UltraSharp 27" 4K', 'CAT006', 'Dell', 'U2723QE', 'CN-0Y8K2P-74261-39B', '', '2026-01-20', 48000, '2029-01-20', 'available', 'Workstation 4 display', today, 'EMP001', '27-inch 4K UHD IPS Black USB-C Hub Monitor']
    ];
    defaultAssets.forEach(function(a) { assetSheet.appendRow(a); });
  }

  // ── Asset Assignments ──
  var asgnHeaders = ['assignmentId', 'assetId', 'empId', 'assignedDate', 'returnDate', 'status', 'notes', 'assignedBy'];
  var asgnSheet = createSheetIfMissing(ss, 'AssetAssignments', asgnHeaders);
  if (asgnSheet && asgnSheet.getLastRow() <= 1) {
    var defaultAsgns = [
      ['ASGN0001', 'AST0001', 'EMP006', '2026-02-10', '', 'active', 'Assigned for administrative operations', 'EMP001'],
      ['ASGN0002', 'AST0002', 'EMP006', '2026-02-10', '', 'active', 'Official mobile phone', 'EMP001'],
      ['ASGN0003', 'AST0003', 'EMP006', '2026-02-10', '', 'active', 'SIM inserted in iPhone 15', 'EMP001'],
      ['ASGN0004', 'AST0004', 'EMP004', '2026-01-20', '', 'active', 'Granted to UI/UX lead', 'EMP001']
    ];
    defaultAsgns.forEach(function(a) { asgnSheet.appendRow(a); });
  }

  // ── Branches ──
  var branchHeaders = ['branchId', 'branchName', 'branchCode', 'status', 'createdAt'];
  var branchSheet = createSheetIfMissing(ss, 'Branches', branchHeaders);
  if (branchSheet && branchSheet.getLastRow() <= 1) {
    var defaultBranches = [
      ['BR001', 'Cyber Defense Academy', 'CDA', 'active', getTodayDateString()],
      ['BR002', 'AI & Robotics Lab', 'ARL', 'active', getTodayDateString()],
      ['BR003', 'Main Campus - Calicut', 'MCC', 'active', getTodayDateString()]
    ];
    defaultBranches.forEach(function(b) { branchSheet.appendRow(b); });
  }

  // ── Tasks (Employee Task Management & Tracking) ──
  var taskHeaders = [
    'taskId', 'title', 'description', 'assignedTo', 'assignedBy',
    'department', 'priority', 'dueDate', 'status', 'progress',
    'completionNotes', 'adminReply', 'createdAt', 'updatedAt'
  ];
  createSheetIfMissing(ss, 'Tasks', taskHeaders);

  // ── Attendance ──
  var attHeaders = [
    'recordId', 'empId', 'date',
    'checkInTime', 'checkInPhotoUrl', 'checkInLat', 'checkInLng', 'checkInAddress',
    'checkOutTime', 'checkOutPhotoUrl', 'checkOutLat', 'checkOutLng', 'checkOutAddress',
    'totalHours', 'status',
    'checkInAccuracy', 'checkInClassification', 'checkInGpsTime', 'checkInServerTime', 'checkInVerification',
    'checkOutAccuracy', 'checkOutClassification', 'checkOutGpsTime', 'checkOutServerTime', 'checkOutVerification'
  ];
  var attSheet = createSheetIfMissing(ss, 'Attendance', attHeaders);
  ensureAttendanceLocationColumns(attSheet);

  // ── LeaveRequests ──
  var leaveHeaders = [
    'requestId', 'empId', 'date', 'reason',
    'status', 'adminNotes', 'requestedAt', 'respondedAt'
  ];
  createSheetIfMissing(ss, 'LeaveRequests', leaveHeaders);

  // ── CompanyCalendar ──
  createSheetIfMissing(ss, 'CompanyCalendar', COMPANY_CALENDAR_HEADERS);

  // ── Settings ──
  var settingsHeaders = ['key', 'value'];
  var settingsSheet = createSheetIfMissing(ss, 'Settings', settingsHeaders);

  // Seed default settings if the sheet was just created (only header row)
  if (settingsSheet && settingsSheet.getLastRow() <= 1) {
    settingsSheet.appendRow(['officeStartTime', '09:00']);
    settingsSheet.appendRow(['officeEndTime', '18:00']);
    settingsSheet.appendRow(['lateThreshold', '15']);
    settingsSheet.appendRow(['remoteStartTime', '09:30']);
    settingsSheet.appendRow(['remoteEndTime', '18:30']);
    settingsSheet.appendRow(['remoteLateThreshold', '15']);
    settingsSheet.appendRow(['hybridStartTime', '09:30']);
    settingsSheet.appendRow(['hybridEndTime', '18:30']);
    settingsSheet.appendRow(['hybridLateThreshold', '15']);
    settingsSheet.appendRow(['internStartTime', '10:00']);
    settingsSheet.appendRow(['internEndTime', '17:00']);
    settingsSheet.appendRow(['internLateThreshold', '15']);
    settingsSheet.appendRow(['companyName', 'Techythrone Academy']);
    settingsSheet.appendRow(['gpsGoodMeters', '20']);
    settingsSheet.appendRow(['gpsAcceptableMeters', '50']);
    settingsSheet.appendRow(['gpsRetryMeters', '100']);
    settingsSheet.appendRow(['gpsMaxWaitSec', '30']);
    settingsSheet.appendRow(['allowUnverifiedGps', 'true']);
    settingsSheet.appendRow(['allowManualSelection', 'true']);
    settingsSheet.appendRow(['officeLat', '']);
    settingsSheet.appendRow(['officeLng', '']);
    settingsSheet.appendRow(['officeRadiusMeters', '0']);
    settingsSheet.appendRow(['geofenceMode', 'flag']);
    settingsSheet.appendRow(['maxJumpSpeedKmh', '150']);
    settingsSheet.appendRow(['calendarWeekendDays', '[0,6]']);
  } else if (settingsSheet && settingsSheet.getLastRow() > 1) {
    var existingSettings = settingsSheet.getDataRange().getValues();
    var hasCalWeekend = false;
    for (var sIdx = 1; sIdx < existingSettings.length; sIdx++) {
      if (String(existingSettings[sIdx][0]) === 'calendarWeekendDays') {
        hasCalWeekend = true;
        break;
      }
    }
    if (!hasCalWeekend) {
      settingsSheet.appendRow(['calendarWeekendDays', '[0,6]']);
    }
  }

  // Seed default Super Admin if Employees sheet is empty
  var empSheet = ss.getSheetByName('Employees');
  if (empSheet.getLastRow() <= 1) {
    empSheet.appendRow([
      'EMP001',                        // id
      'Super Admin',                   // name
      'admin@techythrone.com',         // email
      hashPassword('admin123'),        // password (SHA-256 hex)
      'Administration',                // department
      '',                              // phone
      'superadmin',                    // role
      getTodayDateString(),            // joiningDate
      'active',                        // status
      '',                              // profilePhotoUrl
      'Main Campus - Calicut',         // branch
      'onsite',                        // workMode
      true,                            // allowMultipleLogin
      0,                               // maxDailyLogins (0 = Unlimited)
      ''                               // leaderId
    ]);
  }

  return jsonResponse(true, null, 'Sheets initialised successfully.');
}

/**
 * Creates a sheet with headers if it doesn't already exist.
 * Returns the sheet reference.
 */
function createSheetIfMissing(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    // Bold the header row
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sheet;
}

// ═══════════════════════════════════════════════════════════
//  AUTHENTICATION
// ═══════════════════════════════════════════════════════════

/**
 * Authenticate a user by email + password.
 * Protected against brute-force attacks via CacheService rate-limiting.
 * Returns a cryptographically signed HMAC-SHA256 session token.
 */
function handleLogin(data) {
  if (!data.email || !data.password) {
    return jsonResponse(false, null, 'Email and password are required.');
  }

  var email = data.email.trim().toLowerCase();

  // 1. Defend against brute force login attacks (3 failed attempts per calendar day)
  var loginLimitState = checkDailyFormRateLimitServer('login', email, DAILY_FORM_RATE_LIMIT);
  if (!loginLimitState.allowed) {
    return rateLimitedResponse('login', loginLimitState, { subjectKey: email, email: email });
  }

  var sheet = getSheet('Employees');
  var rows = sheetDataToObjects(sheet);
  var saltedPw = hashPassword(data.password);
  var legacyPw = legacyHashPassword(data.password);

  for (var i = 0; i < rows.length; i++) {
    var rowEmail = String(rows[i].email || '').trim().toLowerCase();
    if (rowEmail === email) {
      // Check status first
      if (String(rows[i].status || '').trim().toLowerCase() !== 'active') {
        return jsonResponse(false, null, 'Account is inactive. Contact admin.');
      }

      // Check password (supports salted SHA-256, legacy plain SHA-256, and initial raw password)
      var storedPw = String(rows[i].password || '');
      var isMatch = (storedPw === saltedPw) || (storedPw === legacyPw) || (storedPw === data.password);
      if (!isMatch) {
        var failedState = recordFailedLogin(email);
        if (failedState && failedState.remaining === 0) {
          return loginLimitReachedJsonResponse(email, failedState, 'Invalid email or password.');
        }
        return jsonResponse(false, null, 'Invalid email or password.');
      }

      // Automatically upgrade password to salted SHA-256 in Google Sheets if it was legacy/raw
      if (storedPw !== saltedPw) {
        var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
        var pwCol = headers.indexOf('password') + 1;
        var empRowIdx = findRowIndex(sheet, 1, rows[i].id);
        if (pwCol > 0 && empRowIdx !== -1) {
          sheet.getRange(empRowIdx, pwCol).setValue(saltedPw);
        }
      }

      // Clear failed login attempts counter on successful login
      clearFailedLogin(email);

      // Issue cryptographically signed tamper-proof HMAC session token
      var resolvedRole = (rows[i].id === 'EMP001') ? 'superadmin' : (rows[i].role || 'trainee');
      var signedToken = generateSignedToken(rows[i].id, resolvedRole);

      // Record sign-in in AuditLogs for every user across all roles
      var loginAudit = appendAuditLogServer({
        actorId: String(rows[i].id || ''),
        actorName: String(rows[i].name || rows[i].id || ''),
        actorRole: resolvedRole,
        module: 'Authentication',
        action: 'USER_LOGIN',
        actionLabel: 'User Logged In',
        severity: 'success',
        targetType: 'Session',
        targetId: String(rows[i].id || ''),
        targetName: String(rows[i].name || rows[i].id || ''),
        summary: String(rows[i].name || rows[i].id) + ' (' + rows[i].id + ') logged in (' + resolvedRole + ').',
        details: {
          userId: String(rows[i].id || ''),
          email: String(rows[i].email || ''),
          role: resolvedRole,
          department: String(rows[i].department || ''),
          branch: String(rows[i].branch || '')
        }
      });

      // Success — build safe user object (no password)
      var user = {
        id: rows[i].id,
        name: rows[i].name,
        email: rows[i].email,
        department: rows[i].department,
        phone: rows[i].phone,
        role: resolvedRole,
        dataScope: getRoleDataScopeServer(resolvedRole),
        leaderId: String(rows[i].leaderId || '').trim(),
        branch: rows[i].branch || '',
        workMode: rows[i].workMode || 'onsite',
        allowMultipleLogin: resolveEmployeeAllowMultipleLoginServer(rows[i], rows[i].id),
        maxDailyLogins: resolveEmployeeMaxDailyLoginsServer(rows[i]),
        joiningDate: rows[i].joiningDate,
        status: rows[i].status,
        profilePhotoUrl: rows[i].profilePhotoUrl,
        token: signedToken,
        auditLogId: loginAudit.logId
      };
      return jsonResponse(true, user, 'Login successful.');
    }
  }

  var failedUnknownState = recordFailedLogin(email);
  if (failedUnknownState && failedUnknownState.remaining === 0) {
    return loginLimitReachedJsonResponse(email, failedUnknownState, 'Invalid email or password.');
  }
  return jsonResponse(false, null, 'Invalid email or password.');
}

/**
 * Generate a cryptographically signed HMAC-SHA256 session token.
 * Payload: userId|role|expiry
 */
function generateSignedToken(userId, role) {
  var now = new Date().getTime();
  var expiry = now + (24 * 60 * 60 * 1000); // 24 hours validity
  var rawPayload = String(userId) + '|' + String(role) + '|' + expiry;

  var signatureBytes = Utilities.computeHmacSha256Signature(rawPayload, SERVER_SECRET);
  var sigHex = '';
  for (var i = 0; i < signatureBytes.length; i++) {
    var b = signatureBytes[i];
    if (b < 0) b += 256;
    var h = b.toString(16);
    if (h.length === 1) h = '0' + h;
    sigHex += h;
  }

  return Utilities.base64Encode(rawPayload + '::' + sigHex);
}

/**
 * Verify HMAC signature, expiry, revocation status, and return decoded user info.
 * Returns { userId: string, role: string } or null if invalid, revoked, or tampered.
 */
function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  var cleanToken = token.trim();
  if (!cleanToken || cleanToken !== token) return null;
  if (!/^[A-Za-z0-9+/]+=*$/.test(cleanToken) || (cleanToken.length % 4 !== 0)) {
    return null;
  }
  try {
    // 0. Token Revocation / Blacklist check (Immediate server-side invalidation upon logout)
    var cache = CacheService.getScriptCache();
    if (cache && cache.get('revoked_' + cleanToken)) {
      return null; // Token was explicitly invalidated upon logout
    }

    var decodedBytes = Utilities.base64Decode(cleanToken);
    // Reject non-canonical Base64 (e.g., trailing characters after '=' padding)
    if (Utilities.base64Encode(decodedBytes) !== cleanToken) {
      return null;
    }

    var decoded = Utilities.newBlob(decodedBytes).getDataAsString();
    var parts = decoded.split('::');
    if (parts.length !== 2) return null;

    var rawPayload = parts[0];
    var sentSig = parts[1];

    if (cache && cache.get('revoked_sig_' + sentSig)) {
      return null;
    }

    // Recompute HMAC signature using server-only secret
    var signatureBytes = Utilities.computeHmacSha256Signature(rawPayload, SERVER_SECRET);
    var expectedSig = '';
    for (var i = 0; i < signatureBytes.length; i++) {
      var b = signatureBytes[i];
      if (b < 0) b += 256;
      var h = b.toString(16);
      if (h.length === 1) h = '0' + h;
      expectedSig += h;
    }

    // Constant-time comparison to prevent timing side channels
    if (sentSig.length !== expectedSig.length) return null;
    var diff = 0;
    for (var j = 0; j < expectedSig.length; j++) {
      diff |= sentSig.charCodeAt(j) ^ expectedSig.charCodeAt(j);
    }
    if (diff !== 0) return null; // Signature mismatch (tampering detected!)

    var pParts = rawPayload.split('|');
    if (pParts.length < 3) return null;

    var userId = pParts[0];
    var role = pParts[1];
    var expiry = parseInt(pParts[2], 10);

    if (isNaN(expiry) || new Date().getTime() > expiry) return null; // Expired session token!

    return { userId: userId, role: role };
  } catch (err) {
    return null;
  }
}

/**
 * Verify HMAC session token AND confirm the account still exists and is active
 * in the Employees sheet, resolving the caller's live authoritative role.
 * Never trusts stale roles after demotion or deactivation.
 */
function resolveVerifiedUserServer(token) {
  var claims = verifyToken(token);
  if (!claims || !claims.userId) return null;

  var targetId = String(claims.userId).trim().toUpperCase();
  try {
    var sheet = getSheet('Employees');
    if (sheet) {
      var rows = sheetDataToObjects(sheet);
      for (var i = 0; i < rows.length; i++) {
        var rId = String(rows[i].id || '').trim().toUpperCase();
        if (rId === targetId) {
          if (String(rows[i].status || 'active').toLowerCase().trim() !== 'active') {
            return null; // Account deactivated -> immediately invalidate access
          }
          var liveRole = (rId === 'EMP001') ? 'superadmin' : String(rows[i].role || 'trainee').trim();
          return {
            userId: String(rows[i].id || '').trim(),
            role: liveRole,
            name: String(rows[i].name || rows[i].id || '').trim(),
            department: String(rows[i].department || '').trim(),
            leaderId: String(rows[i].leaderId || '').trim()
          };
        }
      }
      return null; // User record no longer exists
    }
  } catch (e) {}

  return {
    userId: String(claims.userId).trim(),
    role: String(claims.role || 'trainee').trim(),
    name: String(claims.userId).trim(),
    department: '',
    leaderId: ''
  };
}

/**
 * Invalidate session token server-side upon logout and log USER_LOGOUT in AuditLogs.
 * Caches token and signature in revoked blacklist for 24 hours.
 */
function handleLogout(token, auth) {
  var actor = auth || (token ? resolveVerifiedUserServer(token) : null);
  if (token) {
    try {
      var cache = CacheService.getScriptCache();
      if (cache) {
        cache.put('revoked_' + token, '1', 86400); // Revoke for 24 hours
        try {
          var dec = Utilities.newBlob(Utilities.base64Decode(token)).getDataAsString();
          var pts = dec.split('::');
          if (pts.length === 2 && pts[1]) {
            cache.put('revoked_sig_' + pts[1], '1', 86400);
          }
        } catch (ignore) {}
      }
    } catch (e) {
      Logger.log('Logout cache error: ' + e);
    }
  }
  var logoutAuditId = '';
  if (actor && actor.userId) {
    var logoutAudit = appendAuditLogServer({
      actorId: String(actor.userId || ''),
      actorName: String(actor.name || actor.userId || ''),
      actorRole: String(actor.role || 'trainee'),
      module: 'Authentication',
      action: 'USER_LOGOUT',
      actionLabel: 'User Logged Out',
      severity: 'info',
      targetType: 'Session',
      targetId: String(actor.userId || ''),
      targetName: String(actor.name || actor.userId || ''),
      summary: String(actor.name || actor.userId) + ' (' + actor.userId + ') logged out (' + String(actor.role || 'trainee') + ').',
      details: {
        userId: String(actor.userId || ''),
        role: String(actor.role || 'trainee'),
        department: String(actor.department || '')
      }
    });
    logoutAuditId = logoutAudit.logId;
  }
  return jsonResponse(true, { loggedOut: true, auditLogId: logoutAuditId }, 'Logged out successfully. Session invalidated.');
}

/**
 * Sanitize cell value against CSV / Google Sheets Formula Injection.
 * Strips NUL bytes and prepends a single quote (') if value starts with
 * '=', '+', '-', '@', '|', or leading tab/CR/LF control characters.
 */
function sanitizeSheetCell(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') {
    var clean = val.replace(/\u0000/g, '');
    if (/^[\t\r\n]/.test(clean) || /^[\s\t\r\n]*[=+\-@|]/.test(clean)) {
      return "'" + clean;
    }
    return clean;
  }
  return val;
}

/**
 * Sanitize an array of row values for safe sheet insertion.
 */
function sanitizeSheetRow(rowArray) {
  if (!Array.isArray(rowArray)) return rowArray;
  return rowArray.map(function(cell) {
    return sanitizeSheetCell(cell);
  });
}

var ALLOWED_SETTING_KEYS_SERVER = {
  officeStartTime: 1, officeEndTime: 1, lateThreshold: 1,
  remoteStartTime: 1, remoteEndTime: 1, remoteLateThreshold: 1,
  hybridStartTime: 1, hybridEndTime: 1, hybridLateThreshold: 1,
  internStartTime: 1, internEndTime: 1, internLateThreshold: 1,
  companyName: 1, gpsGoodMeters: 1, gpsAcceptableMeters: 1,
  gpsRetryMeters: 1, gpsMaxWaitSec: 1, allowUnverifiedGps: 1,
  allowManualSelection: 1, officeLat: 1, officeLng: 1,
  officeRadiusMeters: 1, geofenceMode: 1, maxJumpSpeedKmh: 1,
  calendarWeekendDays: 1
};

function isValidIsoDateServer(val) {
  if (typeof val !== 'string') return false;
  var s = val.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var parts = s.split('-');
  var y = Number(parts[0]), m = Number(parts[1]), d = Number(parts[2]);
  var dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && (dt.getUTCMonth() + 1) === m && dt.getUTCDate() === d;
}

function validateImagePayloadServer(photoBase64) {
  if (photoBase64 === undefined || photoBase64 === null || photoBase64 === '') return null;
  if (typeof photoBase64 !== 'string') return 'Invalid image payload format.';
  var trimmed = photoBase64.trim();
  if (!trimmed) return null;
  if (trimmed.length > 7200000) return 'Uploaded photo exceeds the 5MB maximum size limit.';

  var declaredMime = null;
  var raw = trimmed;
  if (trimmed.indexOf(',') !== -1) {
    var commaIdx = trimmed.indexOf(',');
    var header = trimmed.substring(0, commaIdx).trim().toLowerCase();
    raw = trimmed.substring(commaIdx + 1).replace(/\s+/g, '');
    if (header === 'data:image/jpeg;base64' || header === 'data:image/jpg;base64') declaredMime = 'image/jpeg';
    else if (header === 'data:image/png;base64') declaredMime = 'image/png';
    else if (header === 'data:image/webp;base64') declaredMime = 'image/webp';
    else return 'Unsupported image format. Only JPEG, PNG, and WebP photos are allowed.';
  } else {
    raw = trimmed.replace(/\s+/g, '');
  }

  if (!raw || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) return 'Invalid base64 image data.';
  var decoded;
  try {
    decoded = Utilities.base64Decode(raw);
  } catch (err) {
    return 'Unable to decode uploaded image.';
  }
  if (!decoded || decoded.length < 12 || decoded.length > 5 * 1024 * 1024) {
    return 'Uploaded photo size is invalid (must be under 5MB).';
  }
  var u = function(i) { return decoded[i] < 0 ? decoded[i] + 256 : decoded[i]; };
  var isJpeg = u(0) === 0xFF && u(1) === 0xD8 && u(2) === 0xFF;
  var isPng = u(0) === 0x89 && u(1) === 0x50 && u(2) === 0x4E && u(3) === 0x47 && u(4) === 0x0D && u(5) === 0x0A && u(6) === 0x1A && u(7) === 0x0A;
  var isWebp = u(0) === 0x52 && u(1) === 0x49 && u(2) === 0x46 && u(3) === 0x46 && u(8) === 0x57 && u(9) === 0x45 && u(10) === 0x42 && u(11) === 0x50;
  var detectedMime = isJpeg ? 'image/jpeg' : (isPng ? 'image/png' : (isWebp ? 'image/webp' : null));
  if (!detectedMime) return 'File content does not match a valid JPEG, PNG, or WebP image signature.';
  if (declaredMime && declaredMime !== detectedMime) return 'Image MIME type does not match the actual file content.';
  return null;
}

/**
 * Centralized server-side input validation across all modules.
 * Returns an error string if invalid, or null if valid.
 */
function validateActionInputServer(action, d) {
  d = d || {};
  var emailRe = /^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
  var phoneRe = /^[0-9\s.\-/]{5,25}$/;
  var timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;
  var hexRe = /^#[0-9a-fA-F]{6}$/;
  var passwordDisallowedRe = /[-,"']/;
  var generalTextAllowedRe = /^[A-Za-z0-9\s.\-/]*$/;
  var maxLen = function(v, n, lbl) {
    if (v !== undefined && v !== null && String(v).length > n) return lbl + ' must be ' + n + ' characters or fewer.';
    return null;
  };
  var checkPwChars = function(v, lbl) {
    if (v !== undefined && v !== null && passwordDisallowedRe.test(String(v))) {
      return (lbl || 'Password') + ' cannot contain -, ,, ", or \' symbols.';
    }
    return null;
  };
  var checkTextChars = function(v, lbl) {
    if (v !== undefined && v !== null && String(v) !== '' && !generalTextAllowedRe.test(String(v))) {
      return lbl + ' can only contain letters, numbers, spaces, and - . / symbols.';
    }
    return null;
  };
  var checkText = function(v, n, lbl) {
    return maxLen(v, n, lbl) || checkTextChars(v, lbl);
  };

  if (action === 'login') {
    var em = String(d.email || '').trim();
    var pw = String(d.password || '');
    if (!em || em.length > 254 || !emailRe.test(em)) return 'Please enter a valid email address.';
    if (!pw || pw.length > 128) return 'Password is required (max 128 characters).';
    return checkPwChars(pw, 'Password');
  }

  if (action === 'addEmployee' || action === 'updateEmployee') {
    var isAdd = action === 'addEmployee';
    if (isAdd || d.name !== undefined) {
      var nm = String(d.name || '').trim();
      if (!nm || nm.length > 120) return 'Employee name is required (1-120 characters).';
      var nmErr = checkTextChars(nm, 'Employee name');
      if (nmErr) return nmErr;
    }
    if (isAdd || d.email !== undefined) {
      var eVal = String(d.email || '').trim();
      if (!eVal || eVal.length > 254 || !emailRe.test(eVal)) return 'A valid email address is required.';
    }
    if (d.phone !== undefined && String(d.phone).trim() !== '' && !phoneRe.test(String(d.phone).trim())) {
      return 'Phone number can only contain digits, spaces, and - . / symbols.';
    }
    if (d.password !== undefined && String(d.password) !== '') {
      var pVal = String(d.password || '');
      if (pVal.length < 6 || pVal.length > 128) return 'Password must be between 6 and 128 characters.';
      var pwErr = checkPwChars(pVal, 'Password');
      if (pwErr) return pwErr;
    }
    if (d.workMode !== undefined && String(d.workMode).trim() !== '') {
      var wm = String(d.workMode).trim().toLowerCase();
      if (['onsite', 'remote', 'hybrid', 'intern'].indexOf(wm) === -1) return 'Invalid work mode.';
    }
    if (d.status !== undefined && String(d.status).trim() !== '') {
      var st = String(d.status).trim().toLowerCase();
      if (st !== 'active' && st !== 'inactive') return 'Status must be active or inactive.';
    }
    if (d.joiningDate !== undefined && String(d.joiningDate).trim() !== '' && !isValidIsoDateServer(String(d.joiningDate).trim())) {
      return 'Joining date must be a valid YYYY-MM-DD date.';
    }
    if (!isValidMaxDailyLoginsInputServer(d.maxDailyLogins)) {
      return 'Max daily check-ins must be Unlimited (0) or a whole number between 2 and 20.';
    }
    return checkText(d.department, 100, 'Department') || checkText(d.branch, 100, 'Branch') || maxLen(d.role, 60, 'Role');
  }

  if (action === 'changePassword') {
    var npw = String(d.newPassword !== undefined ? d.newPassword : (d.newPass || ''));
    if (npw.length < 6 || npw.length > 128) return 'New password must be between 6 and 128 characters.';
    var curPwVal = d.currentPassword !== undefined ? d.currentPassword : (d.oldPassword !== undefined ? d.oldPassword : d.oldPass);
    return checkPwChars(npw, 'New password') || checkPwChars(curPwVal, 'Current password');
  }

  if (action === 'checkIn' || action === 'checkOut') {
    if (d.lat !== undefined && d.lat !== '' && d.lat !== null) {
      var lat = Number(d.lat);
      if (isNaN(lat) || lat < -90 || lat > 90) return 'Invalid latitude coordinate.';
    }
    if (d.lng !== undefined && d.lng !== '' && d.lng !== null) {
      var lng = Number(d.lng);
      if (isNaN(lng) || lng < -180 || lng > 180) return 'Invalid longitude coordinate.';
    }
    var addrErr = maxLen(d.address, 500, 'Location address');
    if (addrErr) return addrErr;
    return validateImagePayloadServer(d.photoBase64);
  }

  if (action === 'submitLeave') {
    if (!isValidIsoDateServer(String(d.date || '').trim())) return 'A valid leave date (YYYY-MM-DD) is required.';
    var rsn = String(d.reason || '').trim();
    if (rsn.length < 3 || rsn.length > 1000) return 'Leave reason must be between 3 and 1000 characters.';
    return checkTextChars(rsn, 'Leave reason');
  }

  if (action === 'updateLeave') {
    var lst = String(d.status || '').trim().toLowerCase();
    if (['approved', 'rejected', 'pending'].indexOf(lst) === -1) return 'Leave status must be Approved, Rejected, or Pending.';
    var lNotesVal = d.adminNotes !== undefined ? d.adminNotes : (d.adminReply !== undefined ? d.adminReply : d.notes);
    return checkText(lNotesVal, 1000, 'Admin notes');
  }

  if (action === 'addAsset' || action === 'updateAsset') {
    var isAddA = action === 'addAsset';
    if (isAddA || d.name !== undefined) {
      var anm = String(d.name || '').trim();
      if (!anm || anm.length > 150) return 'Asset name is required (1-150 characters).';
      var anmErr = checkTextChars(anm, 'Asset name');
      if (anmErr) return anmErr;
    }
    if (d.purchaseCost !== undefined && d.purchaseCost !== '' && d.purchaseCost !== null) {
      var cost = Number(d.purchaseCost);
      if (isNaN(cost) || cost < 0 || cost > 100000000) return 'Purchase cost must be a valid non-negative number.';
    }
    if (d.status !== undefined && String(d.status).trim() !== '') {
      var ast = String(d.status).trim().toLowerCase();
      if (['available', 'assigned', 'damaged', 'lost', 'returned'].indexOf(ast) === -1) return 'Invalid asset status.';
    }
    if (d.purchaseDate !== undefined && String(d.purchaseDate).trim() !== '' && !isValidIsoDateServer(String(d.purchaseDate).trim())) {
      return 'Purchase date must be a valid YYYY-MM-DD date.';
    }
    if (d.warrantyExpiry !== undefined && String(d.warrantyExpiry).trim() !== '' && !isValidIsoDateServer(String(d.warrantyExpiry).trim())) {
      return 'Warranty expiry must be a valid YYYY-MM-DD date.';
    }
    return checkText(d.brand, 120, 'Brand') || checkText(d.model, 120, 'Model') || checkText(d.serialNumber, 150, 'Serial number') || checkText(d.licenseKey, 150, 'License key') || checkText(d.specifications, 2000, 'Specifications') || checkText(d.notes, 2000, 'Notes');
  }

  if (action === 'assignAsset') {
    return checkText(d.notes, 1000, 'Assignment notes');
  }

  if (action === 'addAssetCategory' || action === 'updateAssetCategory') {
    var cnm = String(d.name || '').trim();
    if (!cnm || cnm.length > 100) return 'Category name is required (1-100 characters).';
    return checkTextChars(cnm, 'Category name') || checkText(d.description, 500, 'Category description');
  }

  if (action === 'createTask' || action === 'updateTask' || action === 'updateTaskStatus') {
    if (action === 'createTask' || d.title !== undefined) {
      var ttl = String(d.title || '').trim();
      if (!ttl || ttl.length > 200) return 'Task title is required (1-200 characters).';
      var ttlErr = checkTextChars(ttl, 'Task title');
      if (ttlErr) return ttlErr;
    }
    if (d.priority !== undefined && String(d.priority).trim() !== '') {
      if (['low', 'medium', 'high', 'urgent'].indexOf(String(d.priority).trim().toLowerCase()) === -1) return 'Invalid task priority.';
    }
    if (d.status !== undefined && String(d.status).trim() !== '') {
      if (['pending', 'in_progress', 'review', 'completed'].indexOf(String(d.status).trim().toLowerCase()) === -1) return 'Invalid task status.';
    }
    if (d.progress !== undefined && d.progress !== '' && d.progress !== null) {
      var prg = Number(d.progress);
      if (isNaN(prg) || prg < 0 || prg > 100) return 'Task progress must be between 0 and 100.';
    }
    if (d.dueDate !== undefined && String(d.dueDate).trim() !== '' && !isValidIsoDateServer(String(d.dueDate).trim())) {
      return 'Due date must be a valid YYYY-MM-DD date.';
    }
    return checkText(d.department, 100, 'Department') || checkText(d.description, 2000, 'Task description') || checkText(d.completionNotes, 2000, 'Completion notes') || checkText(d.adminReply, 2000, 'Admin reply');
  }

  if (action === 'updateSettings') {
    var ignore = { action: 1, token: 1, _auth: 1, data: 1 };
    var skeys = Object.keys(d).filter(function(k) { return !ignore[k]; });
    for (var si = 0; si < skeys.length; si++) {
      var k = skeys[si];
      if (!ALLOWED_SETTING_KEYS_SERVER[k]) return 'Unsupported setting key: ' + k;
      var sv = String(d[k] === undefined || d[k] === null ? '' : d[k]).trim();
      if ((k.indexOf('StartTime') !== -1 || k.indexOf('EndTime') !== -1) && sv && !timeRe.test(sv)) {
        return k + ' must be in HH:MM (24-hour) format.';
      }
      if (k.indexOf('Threshold') !== -1) {
        var tn = Number(sv);
        if (isNaN(tn) || tn < 0 || tn > 240) return k + ' must be between 0 and 240 minutes.';
      }
      if (k === 'companyName') {
        if (sv.length > 120) return 'Company name must be 120 characters or fewer.';
        var cnErr = checkTextChars(sv, 'Company name');
        if (cnErr) return cnErr;
      }
      if (k === 'geofenceMode' && sv && ['flag', 'block', 'enforce', 'off'].indexOf(sv.toLowerCase()) === -1) return 'Invalid geofence mode.';
      if (k === 'officeLat' && sv !== '') {
        var olat = Number(sv);
        if (isNaN(olat) || olat < -90 || olat > 90) return 'Office latitude must be between -90 and 90.';
      }
      if (k === 'officeLng' && sv !== '') {
        var olng = Number(sv);
        if (isNaN(olng) || olng < -180 || olng > 180) return 'Office longitude must be between -180 and 180.';
      }
    }
    return null;
  }

  if (action === 'createRole' || action === 'updateRole') {
    if (action === 'createRole' || d.roleName !== undefined) {
      var rn = String(d.roleName || '').trim();
      if (!rn || rn.length > 80) return 'Role name is required (1-80 characters).';
      var rnErr = checkTextChars(rn, 'Role name');
      if (rnErr) return rnErr;
    }
    if (d.color !== undefined && String(d.color).trim() !== '' && !hexRe.test(String(d.color).trim())) {
      return 'Role color must be a valid 6-digit hex color.';
    }
    return checkText(d.description, 300, 'Role description');
  }

  if (action === 'addBranch') {
    var bnm = String(d.name || d.branchName || '').trim();
    var bcd = String(d.code || d.branchCode || '').trim();
    if (!bnm || bnm.length > 100) return 'Branch name is required (1-100 characters).';
    var bnmErr = checkTextChars(bnm, 'Branch name');
    if (bnmErr) return bnmErr;
    if (bcd && !/^[A-Za-z0-9.\-/]{1,20}$/.test(bcd)) return 'Branch code can only contain letters, numbers, and - . / symbols (max 20 characters).';
    return null;
  }

  if (action === 'updateBranchStatus') {
    var bst = String(d.status || '').trim().toLowerCase();
    if (bst !== 'active' && bst !== 'inactive') return 'Branch status must be active or inactive.';
    return null;
  }

  if (action === 'saveCalendarEvent' || action === 'saveCalendarBatch') {
    var calErr = checkText(d.title, 120, 'Event title') || checkText(d.notes, 500, 'Event notes');
    if (calErr) return calErr;
    if (Array.isArray(d.events)) {
      for (var ci = 0; ci < d.events.length; ci++) {
        var ev = d.events[ci];
        if (ev && typeof ev === 'object') {
          calErr = checkText(ev.title, 120, 'Event title') || checkText(ev.notes, 500, 'Event notes');
          if (calErr) return calErr;
        }
      }
    }
    return null;
  }

  return null;
}

var DAILY_FORM_RATE_LIMIT = 3;

var DAILY_FORM_RATE_LABELS = {
  login: 'Failed login attempts',
  submitLeave: 'Leave requests',
  changePassword: 'Password changes',
  profileUpdate: 'Profile updates',
  taskUpdate: 'Task updates'
};

function getDailyRateLimitBoundsServer() {
  var now = new Date();
  var dateKey = getTodayDateString();
  var nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  var retryAfterSeconds = Math.max(1, Math.ceil((nextMidnight.getTime() - now.getTime()) / 1000));
  return {
    dateKey: dateKey,
    resetAt: nextMidnight.toISOString(),
    retryAfterSeconds: retryAfterSeconds,
    waitLabel: formatWaitDurationServer(retryAfterSeconds)
  };
}

function formatWaitDurationServer(secs) {
  var s = Math.max(1, Math.ceil(Number(secs) || 1));
  if (s < 60) return s + ' second' + (s === 1 ? '' : 's');
  var mins = Math.ceil(s / 60);
  if (mins < 60) return mins + ' minute' + (mins === 1 ? '' : 's');
  var h = Math.floor(mins / 60);
  var m = mins % 60;
  return m === 0 ? (h + 'h') : (h + 'h ' + m + 'm');
}

function buildDailyRateKeyServer(formKey, subjectKey, dateKey) {
  var cleanSubj = String(subjectKey || 'anon').toLowerCase().trim().replace(/[^a-z0-9@._-]/g, '_').slice(0, 80);
  return 'rl_' + dateKey + '_' + String(formKey || 'form') + '_' + cleanSubj;
}

function readDailyRateCountServer(storageKey) {
  var count = 0;
  try {
    var cache = CacheService.getScriptCache();
    var cVal = cache && cache.get ? cache.get(storageKey) : null;
    if (cVal !== null && cVal !== undefined && String(cVal).trim() !== '') {
      var parsed = parseInt(String(cVal), 10);
      if (!isNaN(parsed) && parsed > count) count = parsed;
    }
  } catch (e) {}
  try {
    var props = PropertiesService.getScriptProperties();
    var pVal = props && props.getProperty ? props.getProperty(storageKey) : null;
    if (pVal !== null && pVal !== undefined && String(pVal).trim() !== '') {
      var parsedP = parseInt(String(pVal), 10);
      if (!isNaN(parsedP) && parsedP > count) count = parsedP;
    }
  } catch (e) {}
  return count;
}

function writeDailyRateCountServer(storageKey, count) {
  try {
    var cache = CacheService.getScriptCache();
    if (cache && cache.put) {
      cache.put(storageKey, String(count), 21600); // 6h max CacheService TTL
    }
  } catch (e) {}
  try {
    var props = PropertiesService.getScriptProperties();
    if (props && props.setProperty) {
      props.setProperty(storageKey, String(count));
    }
  } catch (e) {}
}

function clearDailyRateCountServer(storageKey) {
  try {
    var cache = CacheService.getScriptCache();
    if (cache && cache.remove) cache.remove(storageKey);
  } catch (e) {}
  try {
    var props = PropertiesService.getScriptProperties();
    if (props && props.deleteProperty) props.deleteProperty(storageKey);
  } catch (e) {}
}

function checkDailyFormRateLimitServer(formKey, subjectKey, maxLimit) {
  var limit = maxLimit || DAILY_FORM_RATE_LIMIT;
  var bounds = getDailyRateLimitBoundsServer();
  var key = buildDailyRateKeyServer(formKey, subjectKey, bounds.dateKey);
  var used = readDailyRateCountServer(key);
  return {
    allowed: used < limit,
    formKey: formKey,
    limit: limit,
    used: used,
    remaining: Math.max(0, limit - used),
    resetAt: bounds.resetAt,
    retryAfterSeconds: bounds.retryAfterSeconds,
    waitLabel: bounds.waitLabel
  };
}

function recordDailyFormRateLimitServer(formKey, subjectKey, maxLimit) {
  var limit = maxLimit || DAILY_FORM_RATE_LIMIT;
  var bounds = getDailyRateLimitBoundsServer();
  var key = buildDailyRateKeyServer(formKey, subjectKey, bounds.dateKey);
  var nextCount = readDailyRateCountServer(key) + 1;
  writeDailyRateCountServer(key, nextCount);
  return {
    allowed: nextCount <= limit,
    formKey: formKey,
    limit: limit,
    used: nextCount,
    remaining: Math.max(0, limit - nextCount),
    resetAt: bounds.resetAt,
    retryAfterSeconds: bounds.retryAfterSeconds,
    waitLabel: bounds.waitLabel
  };
}

function buildDailyBlockTrackerKeyServer(formKey, subjectKey, dateKey) {
  var cleanSubj = String(subjectKey || 'anon').toLowerCase().trim().replace(/[^a-z0-9@._-]/g, '_').slice(0, 80);
  return 'rl_blk_' + dateKey + '_' + String(formKey || 'form') + '_' + cleanSubj;
}

function buildDailyUnlockVerKeyServer(formKey, subjectKey, dateKey) {
  var cleanSubj = String(subjectKey || 'anon').toLowerCase().trim().replace(/[^a-z0-9@._-]/g, '_').slice(0, 80);
  return 'rl_uv_' + dateKey + '_' + String(formKey || 'form') + '_' + cleanSubj;
}

function getDailyUnlockVersionServer(formKey, subjectKey, dateKey) {
  var key = buildDailyUnlockVerKeyServer(formKey, subjectKey, dateKey);
  return readDailyRateCountServer(key);
}

function lookupEmployeeDetailsServer(subjectOrId) {
  var clean = String(subjectOrId || '').trim().toLowerCase();
  if (!clean) return { userId: '', userName: '', userRole: '', email: '' };
  try {
    var sheet = getSheet('Employees');
    if (!sheet) return { userId: '', userName: '', userRole: '', email: '' };
    var rows = sheetDataToObjects(sheet);
    for (var i = 0; i < rows.length; i++) {
      var rId = String(rows[i].id || '').trim().toLowerCase();
      var rEmail = String(rows[i].email || '').trim().toLowerCase();
      if (rId === clean || rEmail === clean) {
        return {
          userId: String(rows[i].id || '').trim(),
          userName: String(rows[i].name || rows[i].id || '').trim(),
          userRole: (String(rows[i].id || '').trim().toUpperCase() === 'EMP001') ? 'superadmin' : String(rows[i].role || 'trainee').trim(),
          email: String(rows[i].email || '').trim()
        };
      }
    }
  } catch (e) {}
  return { userId: '', userName: '', userRole: '', email: '' };
}

function recordLoginLimitReachedServer(email, meta) {
  var m = meta || {};
  var bounds = getDailyRateLimitBoundsServer();
  var subj = String(email || m.email || m.subjectKey || 'anon').trim().toLowerCase();
  var formLabel = DAILY_FORM_RATE_LABELS['login'] || 'Failed login attempts';
  var empInfo = lookupEmployeeDetailsServer(m.userId || subj);
  var userId = String(m.userId || empInfo.userId || '').trim();
  var userName = String(m.userName || empInfo.userName || subj).trim();
  var userRole = String(m.userRole || empInfo.userRole || 'guest').trim();
  var cleanEmail = String(empInfo.email || subj).trim().toLowerCase();
  var nowIso = new Date().toISOString();
  var unlockVer = getDailyUnlockVersionServer('login', subj, bounds.dateKey);

  var alertSheet = getOrCreateSheetWithHeaders('RateLimitAlerts', RATE_LIMIT_ALERTS_HEADERS);
  var rows = sheetDataToObjects(alertSheet);
  var alertId = 'RLA-' + bounds.dateKey.replace(/-/g, '') + '-LOGIN-' + subj.replace(/[^a-z0-9]/gi, '').slice(0, 12).toUpperCase();
  var existingRowIdx = -1;
  var firstBlockedAt = nowIso;
  var prevBlocked = 0;
  var prevRepeat = 0;
  var wasActive = false;

  for (var ri = 0; ri < rows.length; ri++) {
    var rowDate = String(rows[ri].dateKey || '').trim();
    var rowForm = String(rows[ri].formKey || '').trim();
    var rowSubj = String(rows[ri].subjectKey || '').trim().toLowerCase();
    if (rowDate === bounds.dateKey && rowForm === 'login' && rowSubj === subj) {
      existingRowIdx = ri + 2;
      alertId = String(rows[ri].alertId || alertId);
      firstBlockedAt = String(rows[ri].firstBlockedAt || nowIso);
      prevBlocked = Number(rows[ri].blockedAttempts || 0);
      prevRepeat = Number(rows[ri].repeatCount || 0);
      wasActive = String(rows[ri].status || '').trim().toLowerCase() === 'active';
      break;
    }
  }

  var rowValues = [
    sanitizeSheetCell(alertId),
    sanitizeSheetCell(bounds.dateKey),
    sanitizeSheetCell('login'),
    sanitizeSheetCell(formLabel),
    sanitizeSheetCell(subj),
    sanitizeSheetCell(userId),
    sanitizeSheetCell(userName),
    sanitizeSheetCell(userRole),
    sanitizeSheetCell(cleanEmail),
    prevBlocked,
    prevRepeat,
    sanitizeSheetCell(firstBlockedAt),
    sanitizeSheetCell(nowIso),
    'active',
    '',
    '',
    '',
    unlockVer
  ];

  if (existingRowIdx > 1) {
    alertSheet.getRange(existingRowIdx, 1, 1, RATE_LIMIT_ALERTS_HEADERS.length).setValues([rowValues]);
  } else {
    alertSheet.appendRow(rowValues);
  }

  if (!wasActive) {
    var displayActor = (userName && cleanEmail && userName.toLowerCase() !== cleanEmail.toLowerCase())
      ? (userName + ' (Login ID: ' + cleanEmail + ')')
      : ('Login ID "' + cleanEmail + '"');
    var auditDetails = {
      alertId: alertId,
      formKey: 'login',
      formLabel: formLabel,
      subjectKey: subj,
      loginId: cleanEmail,
      email: cleanEmail,
      limit: DAILY_FORM_RATE_LIMIT,
      used: DAILY_FORM_RATE_LIMIT
    };
    if (userId) auditDetails.userId = userId;
    if (userRole) auditDetails.userRole = userRole;

    appendAuditLogServer({
      actorId: userId || subj,
      actorName: userName || subj,
      actorRole: userRole,
      module: 'Rate Limits',
      action: 'RATE_LIMIT_LOGIN_LOCKED',
      actionLabel: 'Login Limit Reached (3/3)',
      severity: 'warning',
      targetType: 'RateLimit',
      targetId: subj,
      targetName: formLabel + ' (' + cleanEmail + ')',
      summary: displayActor + ' reached 3/3 failed login attempts today and is now locked until reset.',
      details: auditDetails
    });
  }

  return alertId;
}

function loginLimitReachedJsonResponse(email, state, baseMsg) {
  var subj = String(email || '').trim().toLowerCase();
  var alertId = recordLoginLimitReachedServer(subj);
  var msg = (baseMsg || 'Invalid email or password.') + ' Daily login attempt limit reached for ' + subj + ' (' + state.used + '/' + state.limit + ' today). Try again at 12:00 AM (in ' + state.waitLabel + ').';
  var payload = {
    success: false,
    data: null,
    message: msg,
    statusCode: 401,
    rateLimit: {
      rateLimited: true,
      scope: 'daily',
      formKey: 'login',
      subjectKey: subj,
      email: subj,
      limit: state.limit,
      used: state.used,
      remaining: 0,
      resetAt: state.resetAt,
      retryAfterSeconds: state.retryAfterSeconds,
      waitLabel: state.waitLabel,
      alertTriggered: true,
      alertId: alertId
    }
  };
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function recordBlockedDailyAttemptServer(formKey, meta) {
  var m = meta || {};
  var bounds = getDailyRateLimitBoundsServer();
  var subj = String(m.subjectKey || m.email || m.userId || 'anon').trim().toLowerCase();
  var blkKey = buildDailyBlockTrackerKeyServer(formKey, subj, bounds.dateKey);
  var blockedAttempts = readDailyRateCountServer(blkKey) + 1;
  writeDailyRateCountServer(blkKey, blockedAttempts);

  var isLoginForm = (formKey === 'login');
  var repeatCount = isLoginForm ? blockedAttempts : Math.max(0, blockedAttempts - 1);
  if (!isLoginForm && blockedAttempts < 2) {
    return { blockedAttempts: blockedAttempts, repeatCount: 0, alertTriggered: false };
  }

  var formLabel = DAILY_FORM_RATE_LABELS[formKey] || formKey;
  var empInfo = lookupEmployeeDetailsServer(m.userId || m.email || subj);
  var userId = String(m.userId || empInfo.userId || (!isLoginForm ? subj.toUpperCase() : '')).trim();
  var userName = String(m.userName || empInfo.userName || m.email || subj).trim();
  var userRole = String(m.userRole || empInfo.userRole || (isLoginForm ? 'guest' : 'user')).trim();
  var email = String(m.email || empInfo.email || (isLoginForm ? subj : '')).trim();
  var nowIso = new Date().toISOString();
  var unlockVer = getDailyUnlockVersionServer(formKey, subj, bounds.dateKey);

  var alertSheet = getOrCreateSheetWithHeaders('RateLimitAlerts', RATE_LIMIT_ALERTS_HEADERS);
  var rows = sheetDataToObjects(alertSheet);
  var alertId = 'RLA-' + bounds.dateKey.replace(/-/g, '') + '-' + String(formKey).toUpperCase() + '-' + subj.replace(/[^a-z0-9]/gi, '').slice(0, 12).toUpperCase();
  var existingRowIdx = -1;
  var firstBlockedAt = nowIso;

  for (var ri = 0; ri < rows.length; ri++) {
    var rowDate = String(rows[ri].dateKey || '').trim();
    var rowForm = String(rows[ri].formKey || '').trim();
    var rowSubj = String(rows[ri].subjectKey || '').trim().toLowerCase();
    if (rowDate === bounds.dateKey && rowForm === formKey && rowSubj === subj) {
      existingRowIdx = ri + 2;
      alertId = String(rows[ri].alertId || alertId);
      firstBlockedAt = String(rows[ri].firstBlockedAt || nowIso);
      break;
    }
  }

  var rowValues = [
    sanitizeSheetCell(alertId),
    sanitizeSheetCell(bounds.dateKey),
    sanitizeSheetCell(formKey),
    sanitizeSheetCell(formLabel),
    sanitizeSheetCell(subj),
    sanitizeSheetCell(userId),
    sanitizeSheetCell(userName),
    sanitizeSheetCell(userRole),
    sanitizeSheetCell(email),
    blockedAttempts,
    repeatCount,
    sanitizeSheetCell(firstBlockedAt),
    sanitizeSheetCell(nowIso),
    'active',
    '',
    '',
    '',
    unlockVer
  ];

  if (existingRowIdx > 1) {
    alertSheet.getRange(existingRowIdx, 1, 1, RATE_LIMIT_ALERTS_HEADERS.length).setValues([rowValues]);
  } else {
    alertSheet.appendRow(rowValues);
  }

  var shouldAuditMilestone = isLoginForm
    ? (blockedAttempts === 1 || blockedAttempts === 3 || blockedAttempts === 5 || blockedAttempts === 10 || blockedAttempts === 25)
    : (blockedAttempts === 2 || blockedAttempts === 5 || blockedAttempts === 10 || blockedAttempts === 25);

  if (shouldAuditMilestone) {
    var loginId = isLoginForm ? (email || subj) : '';
    var displayActor = isLoginForm
      ? ((userName && loginId && userName.toLowerCase() !== loginId.toLowerCase()) ? (userName + ' (Login ID: ' + loginId + ')') : ('Login ID "' + loginId + '"'))
      : ((userName || subj) + (userId && userName !== userId ? (' (' + userId + ')') : ''));
    var auditDetails = {
      alertId: alertId,
      formKey: formKey,
      formLabel: formLabel,
      subjectKey: subj,
      blockedAttempts: blockedAttempts,
      repeatCount: repeatCount
    };
    if (loginId) auditDetails.loginId = loginId;
    if (email) auditDetails.email = email;
    if (userId) auditDetails.userId = userId;
    if (userRole) auditDetails.userRole = userRole;

    appendAuditLogServer({
      actorId: userId || subj,
      actorName: userName || subj,
      actorRole: userRole,
      module: 'Rate Limits',
      action: 'RATE_LIMIT_REPEAT_BLOCKED',
      actionLabel: 'Repeat Limit Violation',
      severity: repeatCount >= 5 ? 'danger' : 'warning',
      targetType: 'RateLimit',
      targetId: subj,
      targetName: formLabel + ' (' + (loginId || userName || subj) + ')',
      summary: displayActor + ' repeatedly attempted ' + formLabel + ' after reaching the 3/day limit (' + repeatCount + ' blocked ' + (repeatCount === 1 ? 'retry' : 'retries') + ' today).',
      details: auditDetails
    });
  }

  return { blockedAttempts: blockedAttempts, repeatCount: repeatCount, alertTriggered: true, alertId: alertId };
}

function rateLimitedResponse(formKey, state, meta) {
  var repeatInfo = recordBlockedDailyAttemptServer(formKey, meta || { subjectKey: state && state.subjectKey });
  var subj = String((meta && (meta.subjectKey || meta.email || meta.userId)) || (state && state.subjectKey) || '').trim().toLowerCase();
  var label = DAILY_FORM_RATE_LABELS[formKey] || 'Form submissions';
  var msg = formKey === 'login'
    ? ('Daily login attempt limit reached' + (subj ? (' for ' + subj) : '') + ' (' + state.limit + '/' + state.limit + ' failed attempts today). Try again at 12:00 AM (in ' + state.waitLabel + ').')
    : ('Daily submission limit reached for ' + label + ' (' + state.limit + '/' + state.limit + ' used today). You can submit again at 12:00 AM (in ' + state.waitLabel + ').');
  var payloadData = {
    rateLimited: true,
    scope: 'daily',
    formKey: formKey,
    subjectKey: subj,
    limit: state.limit,
    used: state.used,
    remaining: 0,
    resetAt: state.resetAt,
    retryAfterSeconds: state.retryAfterSeconds,
    waitLabel: state.waitLabel,
    blockedAttempts: repeatInfo.blockedAttempts,
    repeatCount: repeatInfo.repeatCount,
    alertTriggered: repeatInfo.alertTriggered
  };
  if (formKey === 'login' && subj) {
    payloadData.email = subj;
  }
  return jsonResponse(false, payloadData, msg, 429, 'RATE_LIMITED');
}

/**
 * Check if the email has reached the 3/day failed login limit.
 */
function checkLoginRateLimit(email) {
  var st = checkDailyFormRateLimitServer('login', email, DAILY_FORM_RATE_LIMIT);
  return !st.allowed;
}

/**
 * Record a failed login attempt (blocks after 3 failures per calendar day).
 */
function recordFailedLogin(email) {
  var res = recordDailyFormRateLimitServer('login', email, DAILY_FORM_RATE_LIMIT);
  if (res && res.remaining === 0) {
    recordLoginLimitReachedServer(email);
  }
  return res;
}

/**
 * Clear failed login count upon successful login.
 */
function clearFailedLogin(email) {
  var bounds = getDailyRateLimitBoundsServer();
  var key = buildDailyRateKeyServer('login', email, bounds.dateKey);
  clearDailyRateCountServer(key);
  var blkKey = buildDailyBlockTrackerKeyServer('login', email, bounds.dateKey);
  clearDailyRateCountServer(blkKey);
}

/**
 * Salted SHA-256 password hash (Immune to rainbow table attacks).
 */
function hashPassword(password) {
  var salted = SYSTEM_SALT + password + SYSTEM_SALT;
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salted);
  var hex = '';
  for (var i = 0; i < digest.length; i++) {
    var byte = digest[i];
    if (byte < 0) byte += 256; // signed → unsigned
    var h = byte.toString(16);
    if (h.length === 1) h = '0' + h;
    hex += h;
  }
  return hex;
}

/**
 * Legacy plain SHA-256 for backward-compatibility checks.
 */
function legacyHashPassword(password) {
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, password);
  var hex = '';
  for (var i = 0; i < digest.length; i++) {
    var byte = digest[i];
    if (byte < 0) byte += 256;
    var h = byte.toString(16);
    if (h.length === 1) h = '0' + h;
    hex += h;
  }
  return hex;
}

/**
 * Generate a legacy session token (fallback).
 */
function generateToken(userId) {
  return generateSignedToken(userId, 'staff');
}

// ═══════════════════════════════════════════════════════════
//  EMPLOYEE CRUD
// ═══════════════════════════════════════════════════════════

/**
 * Return employees (without password field), scoped to caller's assigned team when role has dataScope = 'team'.
 */
function handleGetEmployees(data) {
  var sheet = getSheet('Employees');
  var rows = sheetDataToObjects(sheet);
  var scope = resolveTeamScopeServer(data && data._auth, rows);
  var filtered = rows;
  if (scope.isScoped) {
    filtered = rows.filter(function (r) {
      return Boolean(scope.allowedMap[String(r.id || '').trim().toUpperCase()]);
    });
  }
  var result = filtered.map(function (r) {
    return stripPassword(r);
  });
  return jsonResponse(true, result, 'Employees retrieved.');
}

/**
 * Add a new employee.
 */
function handleAddEmployee(data) {
  // Validate required fields
  var required = ['name', 'email', 'password', 'department', 'role'];
  for (var i = 0; i < required.length; i++) {
    if (!data[required[i]]) {
      return jsonResponse(false, null, 'Missing required field: ' + required[i]);
    }
  }

  // Enforce password length policy matching frontend validation (at least 6 characters)
  var pw = String(data.password);
  if (pw.length < 6) {
    return jsonResponse(false, null, 'Password must be at least 6 characters long.');
  }

  // Privilege Escalation Prevention: Only Super Admin can create Super Admin or Admin accounts
  var targetRole = String(data.role || '').toLowerCase().replace(/[\s_-]+/g, '');
  var callerAuth = data._auth || {};
  var callerRole = (callerAuth.role || '').toLowerCase().replace(/[\s_-]+/g, '');
  var callerId = String(callerAuth.userId || '');
  var callerIsSuperAdmin = (callerRole === 'superadmin') || (callerId === 'EMP001');

  if ((targetRole === 'superadmin' || targetRole === 'admin') && !callerIsSuperAdmin) {
    return jsonResponse(false, null, 'Forbidden: Only a Super Admin can create Admin or Super Admin accounts.');
  }

  var sheet = getSheet('Employees');
  if (sheet.getLastColumn() > 0) {
    var curHeaders = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    if (curHeaders.indexOf('leaderId') === -1) {
      sheet.getRange(1, sheet.getLastColumn() + 1).setValue('leaderId').setFontWeight('bold');
    }
  }

  // Check for duplicate email
  var existing = sheetDataToObjects(sheet);
  var newEmailLower = String(data.email || '').trim().toLowerCase();
  for (var j = 0; j < existing.length; j++) {
    if (String(existing[j].email || '').trim().toLowerCase() === newEmailLower) {
      return jsonResponse(false, null, 'An employee with this email already exists.');
    }
  }

  var cleanLeaderId = String(data.leaderId || '').trim();
  if (cleanLeaderId) {
    var leaderExists = existing.some(function (e) {
      return String(e.id || '').trim().toUpperCase() === cleanLeaderId.toUpperCase();
    });
    if (!leaderExists) {
      return jsonResponse(false, null, 'Selected reporting leader does not exist.');
    }
  }

  var newId = getNextId(sheet, 'EMP');

  var empWorkMode = data.workMode || 'onsite';
  var allowMulti = parseStrictBooleanServer(data.allowMultipleLogin);
  var maxDaily = parseMaxDailyLoginsServer(data.maxDailyLogins);
  var empObj = {
    id: newId,
    name: data.name,
    email: data.email.trim().toLowerCase(),
    password: hashPassword(pw),
    department: data.department,
    phone: data.phone || '',
    role: data.role,
    joiningDate: data.joiningDate || getTodayDateString(),
    status: 'active',
    profilePhotoUrl: data.profilePhotoUrl || '',
    branch: data.branch || '',
    workMode: empWorkMode,
    allowMultipleLogin: allowMulti,
    maxDailyLogins: maxDaily,
    leaderId: cleanLeaderId
  };

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  if (headers.indexOf('allowMultipleLogin') === -1) {
    sheet.getRange(1, headers.length + 1).setValue('allowMultipleLogin').setFontWeight('bold');
    headers.push('allowMultipleLogin');
  }
  if (headers.indexOf('maxDailyLogins') === -1) {
    sheet.getRange(1, headers.length + 1).setValue('maxDailyLogins').setFontWeight('bold');
    headers.push('maxDailyLogins');
  }
  if (headers.indexOf('leaderId') === -1) {
    sheet.getRange(1, headers.length + 1).setValue('leaderId').setFontWeight('bold');
    headers.push('leaderId');
  }
  var row = headers.map(function (h) {
    return empObj[h] !== undefined ? empObj[h] : '';
  });

  // Sanitize row against CSV/Formula Injection
  sheet.appendRow(sanitizeSheetRow(row));

  var emp = {
    id: newId,
    name: data.name,
    email: data.email.trim().toLowerCase(),
    department: data.department,
    phone: data.phone || '',
    role: data.role,
    joiningDate: data.joiningDate || getTodayDateString(),
    status: 'active',
    profilePhotoUrl: data.profilePhotoUrl || '',
    branch: data.branch || '',
    workMode: empWorkMode,
    allowMultipleLogin: allowMulti,
    maxDailyLogins: maxDaily,
    leaderId: cleanLeaderId
  };

  return jsonResponse(true, emp, 'Employee added successfully.');
}

/**
 * Update an existing employee (not password — use changePassword).
 */
function handleUpdateEmployee(data) {
  if (!data.id) {
    return jsonResponse(false, null, 'Employee ID is required.');
  }

  var callerAuth = data._auth || {};
  var callerRole = (callerAuth.role || '').toLowerCase().replace(/[\s_-]+/g, '');
  var callerId = String(callerAuth.userId || '').trim();
  var callerTier = getRoleTier(callerRole);
  var callerIsSuperAdmin = (callerRole === 'superadmin') || (callerId.toUpperCase() === 'EMP001') || (callerTier === 1);
  var callerIsAdmin = callerIsSuperAdmin || (callerRole === 'admin') || (callerRole === 'administrator') || (callerTier <= 2);

  // Immutability Guard: Primary Super Admin EMP001 cannot be demoted or deactivated
  if (String(data.id).trim().toUpperCase() === 'EMP001') {
    if (!callerIsSuperAdmin) {
      return forbiddenResponse('Forbidden: Only the primary Super Admin can update EMP001.');
    }
    if (data.role && String(data.role).toLowerCase().replace(/[\s_-]+/g, '') !== 'superadmin') {
      return forbiddenResponse('Security Violation: Cannot change the role of the primary Super Admin.');
    }
    if (data.status && data.status !== 'active') {
      return forbiddenResponse('Security Violation: Cannot deactivate the primary Super Admin.');
    }
  }

  // Privilege Escalation Guard: Only Super Admin can promote accounts to Super Admin or Admin
  if (data.role) {
    var targetRole = String(data.role).toLowerCase().replace(/[\s_-]+/g, '');
    var newRoleTier = getRoleTier(targetRole);
    if ((targetRole === 'superadmin' || targetRole === 'admin' || targetRole === 'administrator') && !callerIsSuperAdmin) {
      return forbiddenResponse('Forbidden: Only a Super Admin can promote accounts to Admin or Super Admin.');
    }
    if (!callerIsSuperAdmin && newRoleTier <= callerTier) {
      return forbiddenResponse('Forbidden: You cannot assign a role at or above your own level.');
    }
  }

  var sheet = getSheet('Employees');
  var allEmps = sheetDataToObjects(sheet);
  var scope = resolveTeamScopeServer(callerAuth, allEmps);
  if (!canAccessEmployeeRecordServer(scope, data.id)) {
    return notFoundResponse('Employee not found.');
  }

  var rowIdx = findRowIndex(sheet, 1, data.id); // col 1 = id
  if (rowIdx === -1) {
    return notFoundResponse('Employee not found.');
  }

  // Enforce hierarchy check against target employee's EXISTING role
  var existingTarget = null;
  for (var ei = 0; ei < allEmps.length; ei++) {
    if (String(allEmps[ei].id || '').trim().toUpperCase() === String(data.id).trim().toUpperCase()) {
      existingTarget = allEmps[ei];
      break;
    }
  }
  if (existingTarget && !callerIsSuperAdmin) {
    var existingTargetTier = getRoleTier(existingTarget.role);
    var isSelfEdit = String(existingTarget.id || '').trim().toUpperCase() === callerId.toUpperCase();
    if (!isSelfEdit && existingTargetTier <= callerTier) {
      return forbiddenResponse('Forbidden: You cannot modify an employee at or above your own role level.');
    }
    if (scope.isScoped && data.leaderId !== undefined && data.leaderId !== null) {
      var reqLeader = String(data.leaderId || '').trim().toUpperCase();
      if (reqLeader && reqLeader !== callerId.toUpperCase()) {
        return forbiddenResponse('Forbidden: Team leaders cannot reassign employees to another leader.');
      }
    }
  }

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  if (headers.indexOf('allowMultipleLogin') === -1) {
    sheet.getRange(1, headers.length + 1).setValue('allowMultipleLogin').setFontWeight('bold');
    headers.push('allowMultipleLogin');
  }
  if (headers.indexOf('maxDailyLogins') === -1) {
    sheet.getRange(1, headers.length + 1).setValue('maxDailyLogins').setFontWeight('bold');
    headers.push('maxDailyLogins');
  }
  if (headers.indexOf('leaderId') === -1) {
    sheet.getRange(1, headers.length + 1).setValue('leaderId').setFontWeight('bold');
    headers.push('leaderId');
  }

  // Validate Reporting Leader assignment (prevent self-assignment, missing leader, or circular chain)
  if (data.leaderId !== undefined && data.leaderId !== null) {
    var nextLeaderId = String(data.leaderId || '').trim();
    if (nextLeaderId) {
      var leaderFound = allEmps.some(function (e) {
        return String(e.id || '').trim().toUpperCase() === nextLeaderId.toUpperCase();
      });
      if (!leaderFound) {
        return jsonResponse(false, null, 'Selected reporting leader does not exist.');
      }
      if (wouldCreateLeaderCycleServer(data.id, nextLeaderId, allEmps)) {
        return jsonResponse(false, null, 'Invalid reporting leader: cannot assign self or create a circular reporting loop.');
      }
    }
    data.leaderId = nextLeaderId;
  }

  var row = sheet.getRange(rowIdx, 1, 1, headers.length).getValues()[0];

  // Map header → column index for quick lookup
  var colMap = {};
  headers.forEach(function (h, i) { colMap[h] = i; });

  // Updatable fields (password excluded; scoped leaders cannot toggle multi-login, daily cap, or role escalation)
  var updatable = callerIsAdmin
    ? ['name', 'email', 'department', 'phone', 'role', 'joiningDate', 'status', 'profilePhotoUrl', 'branch', 'workMode', 'allowMultipleLogin', 'maxDailyLogins', 'leaderId']
    : ['name', 'email', 'department', 'phone', 'joiningDate', 'profilePhotoUrl', 'branch', 'workMode'];
  updatable.forEach(function (field) {
    if (data[field] !== undefined && data[field] !== null && colMap[field] !== undefined) {
      var valToWrite = field === 'allowMultipleLogin'
        ? parseStrictBooleanServer(data[field])
        : (field === 'maxDailyLogins' ? parseMaxDailyLoginsServer(data[field]) : sanitizeSheetCell(data[field]));
      row[colMap[field]] = valToWrite;
    }
  });

  // Daily rate limit (3/day) for non-admin profile updates (Admins / Super Admins exempt on management forms)
  if (!callerIsAdmin) {
    var profileRateState = checkDailyFormRateLimitServer('profileUpdate', callerId || data.id, DAILY_FORM_RATE_LIMIT);
    if (!profileRateState.allowed) {
      return rateLimitedResponse('profileUpdate', profileRateState, {
        subjectKey: callerId || data.id,
        userId: callerId || data.id,
        userName: data._auth && data._auth.name ? data._auth.name : '',
        userRole: data._auth && data._auth.role ? data._auth.role : ''
      });
    }
  }

  sheet.getRange(rowIdx, 1, 1, headers.length).setValues([row]);
  if (!callerIsAdmin) {
    recordDailyFormRateLimitServer('profileUpdate', callerId || data.id, DAILY_FORM_RATE_LIMIT);
  }

  // Build response object
  var emp = {};
  headers.forEach(function (h, i) {
    if (h !== 'password') emp[h] = row[i];
  });
  emp.allowMultipleLogin = resolveEmployeeAllowMultipleLoginServer(emp, emp.id);
  emp.maxDailyLogins = resolveEmployeeMaxDailyLoginsServer(emp);

  return jsonResponse(true, emp, 'Employee updated successfully.');
}

/**
 * Bulk assign or remove team members under a Leader / Instructor.
 */
function handleAssignTeamMembers(data) {
  var callerAuth = data._auth || {};
  var callerRole = (callerAuth.role || '').toLowerCase().replace(/[\s_-]+/g, '');
  var callerId = String(callerAuth.userId || '').trim();
  var callerTier = getRoleTier(callerRole);
  var callerIsAdmin = (callerRole === 'superadmin') || (callerRole === 'admin') || (callerRole === 'administrator') || (callerId.toUpperCase() === 'EMP001') || (callerTier <= 2);

  var leaderId = String(data.leaderId || '').trim();
  if (!leaderId) {
    return jsonResponse(false, null, 'leaderId is required.');
  }

  // Non-admin scoped leaders can NEVER modify another leader's team roster
  if (!callerIsAdmin && leaderId.toUpperCase() !== callerId.toUpperCase()) {
    return forbiddenResponse('Forbidden: You can only manage your own team roster.');
  }

  var addList = Array.isArray(data.addMemberIds) ? data.addMemberIds : [];
  var removeList = Array.isArray(data.removeMemberIds) ? data.removeMemberIds : [];

  var sheet = getSheet('Employees');
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  if (headers.indexOf('leaderId') === -1) {
    sheet.getRange(1, headers.length + 1).setValue('leaderId').setFontWeight('bold');
    headers.push('leaderId');
  }
  var leaderCol = headers.indexOf('leaderId') + 1;
  var idColIdx = headers.indexOf('id');

  var allEmps = sheetDataToObjects(sheet);
  var empLookup = {};
  allEmps.forEach(function (e) {
    empLookup[String(e.id || '').trim().toUpperCase()] = e;
  });

  var leaderObj = empLookup[leaderId.toUpperCase()] || null;
  if (!leaderObj) {
    return notFoundResponse('Selected team leader was not found.');
  }
  leaderId = String(leaderObj.id || '').trim();

  // Validate additions against circular leadership chains AND prevent cross-team member hijacking
  for (var a = 0; a < addList.length; a++) {
    var candidateId = String(addList[a] || '').trim();
    if (!candidateId) continue;
    var candObj = empLookup[candidateId.toUpperCase()];
    if (!candObj) {
      return notFoundResponse('Employee not found.');
    }
    if (!callerIsAdmin) {
      var candExistingLeader = String(candObj.leaderId || '').trim().toUpperCase();
      if (candExistingLeader && candExistingLeader !== callerId.toUpperCase()) {
        return notFoundResponse('Employee not found.');
      }
      if (getRoleTier(candObj.role) <= callerTier) {
        return forbiddenResponse('Forbidden: Cannot assign a higher-ranking employee to your team.');
      }
    }
    if (wouldCreateLeaderCycleServer(candidateId, leaderId, allEmps)) {
      return jsonResponse(false, null, 'Cannot assign ' + candidateId + ' under ' + leaderId + ': circular reporting chain detected.');
    }
  }

  if (!callerIsAdmin) {
    for (var rm = 0; rm < removeList.length; rm++) {
      var remId = String(removeList[rm] || '').trim().toUpperCase();
      if (!remId) continue;
      var remObj = empLookup[remId];
      if (!remObj || String(remObj.leaderId || '').trim().toUpperCase() !== callerId.toUpperCase()) {
        return notFoundResponse('Employee not found.');
      }
    }
  }

  var addSet = {};
  addList.forEach(function (id) {
    var clean = String(id || '').trim().toUpperCase();
    if (clean && clean !== leaderId.toUpperCase()) addSet[clean] = true;
  });
  var removeSet = {};
  removeList.forEach(function (id) {
    var clean = String(id || '').trim().toUpperCase();
    if (clean) removeSet[clean] = true;
  });

  var allValues = sheet.getDataRange().getValues();
  var addedCount = 0;
  var removedCount = 0;

  for (var r = 1; r < allValues.length; r++) {
    var rowEmpId = String(allValues[r][idColIdx] || '').trim().toUpperCase();
    if (!rowEmpId) continue;
    if (addSet[rowEmpId]) {
      sheet.getRange(r + 1, leaderCol).setValue(sanitizeSheetCell(leaderId));
      addedCount++;
    } else if (removeSet[rowEmpId]) {
      var curLeader = String(allValues[r][leaderCol - 1] || '').trim().toUpperCase();
      if (!curLeader || curLeader === leaderId.toUpperCase()) {
        sheet.getRange(r + 1, leaderCol).setValue('');
        removedCount++;
      }
    }
  }

  return jsonResponse(true, {
    leaderId: leaderId,
    leaderName: leaderObj.name,
    addedCount: addedCount,
    removedCount: removedCount
  }, 'Team assignments updated.');
}

/**
 * Permanently delete an employee row (restricted to Admin/Super Admin or authorized scoped scope with hierarchy check).
 */
function handleDeleteEmployee(data) {
  if (!data.id) {
    return jsonResponse(false, null, 'Employee ID is required.');
  }

  var targetUpper = String(data.id).trim().toUpperCase();
  if (targetUpper === 'EMP001') {
    return forbiddenResponse('Cannot delete the primary administrator account.');
  }

  var callerAuth = data._auth || {};
  var callerRole = (callerAuth.role || '').toLowerCase().replace(/[\s_-]+/g, '');
  var callerId = String(callerAuth.userId || '').trim();
  var callerTier = getRoleTier(callerRole);
  var callerIsSuperAdmin = (callerRole === 'superadmin') || (callerId.toUpperCase() === 'EMP001') || (callerTier === 1);

  if (targetUpper === callerId.toUpperCase()) {
    return forbiddenResponse('Forbidden: You cannot delete your own account.');
  }

  var sheet = getSheet('Employees');
  var allEmps = sheetDataToObjects(sheet);
  var scope = resolveTeamScopeServer(callerAuth, allEmps);
  if (!canAccessEmployeeRecordServer(scope, data.id)) {
    return notFoundResponse('Employee not found.');
  }

  var rowIdx = findRowIndex(sheet, 1, data.id);
  if (rowIdx === -1) {
    return notFoundResponse('Employee not found.');
  }

  if (!callerIsSuperAdmin) {
    for (var i = 0; i < allEmps.length; i++) {
      if (String(allEmps[i].id || '').trim().toUpperCase() === targetUpper) {
        if (getRoleTier(allEmps[i].role) <= callerTier) {
          return forbiddenResponse('Forbidden: You cannot delete an account at or above your own level.');
        }
        break;
      }
    }
  }

  // Permanently delete the employee row from Google Sheets
  sheet.deleteRow(rowIdx);

  return jsonResponse(true, { id: data.id }, 'Employee permanently deleted.');
}

/**
 * Get a single employee's profile (no password). Enforces strict object-level authorization.
 */
function handleGetProfile(data) {
  var callerAuth = data && data._auth ? data._auth : {};
  var empId = String(data.empId || data.id || callerAuth.userId || '').trim();
  if (!empId) {
    return jsonResponse(false, null, 'Employee ID is required.');
  }

  var sheet = getSheet('Employees');
  var rows = sheetDataToObjects(sheet);
  var scope = resolveTeamScopeServer(callerAuth, rows);
  if (!canAccessEmployeeRecordServer(scope, empId)) {
    return notFoundResponse('Employee not found.');
  }

  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].id || '').trim().toUpperCase() === empId.toUpperCase()) {
      var prof = stripPassword(rows[i]);
      if (prof.leaderId) {
        var lidUpper = String(prof.leaderId).trim().toUpperCase();
        for (var j = 0; j < rows.length; j++) {
          if (String(rows[j].id || '').trim().toUpperCase() === lidUpper) {
            prof.leaderName = rows[j].name || prof.leaderId;
            break;
          }
        }
      }
      return jsonResponse(true, prof, 'Profile retrieved.');
    }
  }

  return notFoundResponse('Employee not found.');
}

/**
 * Change an employee's password after verifying the old one.
 */
function handleChangePassword(data) {
  var oldPw = data.oldPassword !== undefined ? data.oldPassword : (data.oldPass !== undefined ? data.oldPass : data.currentPassword);
  var newPwRaw = data.newPassword !== undefined ? data.newPassword : data.newPass;
  if (!data.empId || !oldPw || !newPwRaw) {
    return jsonResponse(false, null, 'empId, oldPassword, and newPassword are required.');
  }

  // Enforce password length policy matching frontend validation (at least 6 characters)
  var newPw = String(newPwRaw);
  if (newPw.length < 6) {
    return jsonResponse(false, null, 'New password must be at least 6 characters long.');
  }

  var sheet = getSheet('Employees');
  var rowIdx = findRowIndex(sheet, 1, data.empId);
  if (rowIdx === -1) {
    return notFoundResponse('Employee not found.');
  }

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var pwCol = headers.indexOf('password') + 1;
  var currentHash = String(sheet.getRange(rowIdx, pwCol).getValue() || '');
  var oldPwStr = String(oldPw);
  var isMatch = (currentHash === hashPassword(oldPwStr)) ||
                (currentHash === legacyHashPassword(oldPwStr)) ||
                (currentHash === oldPwStr);

  if (!isMatch) {
    return jsonResponse(false, null, 'Current password is incorrect.');
  }

  // Enforce 3/day rate limit on password changes
  var pwRateSubject = (data._auth && data._auth.userId) ? String(data._auth.userId) : String(data.empId);
  var pwRateState = checkDailyFormRateLimitServer('changePassword', pwRateSubject, DAILY_FORM_RATE_LIMIT);
  if (!pwRateState.allowed) {
    return rateLimitedResponse('changePassword', pwRateState, {
      subjectKey: pwRateSubject,
      userId: pwRateSubject,
      userName: data._auth && data._auth.name ? data._auth.name : '',
      userRole: data._auth && data._auth.role ? data._auth.role : ''
    });
  }

  // Update with cryptographic salted SHA-256 hash
  sheet.getRange(rowIdx, pwCol).setValue(hashPassword(newPw));
  recordDailyFormRateLimitServer('changePassword', pwRateSubject, DAILY_FORM_RATE_LIMIT);

  return jsonResponse(true, null, 'Password changed successfully.');
}

// ═══════════════════════════════════════════════════════════
//  ATTENDANCE
// ═══════════════════════════════════════════════════════════

/**
 * Safely migrate existing Attendance sheets to include location audit columns.
 */
function ensureAttendanceLocationColumns(sheet) {
  if (!sheet) return {};
  var requiredCols = [
    'checkInAccuracy', 'checkInClassification', 'checkInGpsTime', 'checkInServerTime', 'checkInVerification',
    'checkOutAccuracy', 'checkOutClassification', 'checkOutGpsTime', 'checkOutServerTime', 'checkOutVerification'
  ];
  var lastCol = sheet.getLastColumn();
  var headers = lastCol > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : [];
  requiredCols.forEach(function (colName) {
    if (headers.indexOf(colName) === -1) {
      lastCol += 1;
      sheet.getRange(1, lastCol).setValue(colName).setFontWeight('bold');
      headers.push(colName);
    }
  });
  var map = {};
  headers.forEach(function (h, i) { map[h] = i; });
  return map;
}

/**
 * Haversine distance in meters between two WGS-84 coordinates.
 */
function calculateHaversineMeters(lat1, lng1, lat2, lng2) {
  var R = 6371000;
  var toRad = function (d) { return (d * Math.PI) / 180; };
  var dLat = toRad(lat2 - lat1);
  var dLng = toRad(lng2 - lng1);
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Server-side location validation, geofence, anti-jump, and policy enforcement.
 * Never trusts frontend "verified" booleans.
 */
function validateAttendanceLocation(data, empWorkMode, settings, priorCheckIn) {
  var allowedClasses = ['GPS_VERIFIED', 'BROWSER_LOCATION', 'IP_ESTIMATED', 'USER_SELECTED', 'LOCATION_UNAVAILABLE'];
  var classification = allowedClasses.indexOf(data.classification) !== -1 ? data.classification : 'LOCATION_UNAVAILABLE';

  var rawLat = data.lat;
  var rawLng = data.lng;
  var hasRawLat = rawLat !== undefined && rawLat !== null && String(rawLat).trim() !== '';
  var hasRawLng = rawLng !== undefined && rawLng !== null && String(rawLng).trim() !== '';
  var lat = hasRawLat ? Number(rawLat) : null;
  var lng = hasRawLng ? Number(rawLng) : null;

  var validCoords = (
    lat !== null && lng !== null &&
    !isNaN(lat) && !isNaN(lng) &&
    isFinite(lat) && isFinite(lng) &&
    lat >= -90 && lat <= 90 &&
    lng >= -180 && lng <= 180 &&
    !(Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6)
  );

  if ((hasRawLat || hasRawLng) && !validCoords) {
    return { valid: false, message: 'Invalid GPS coordinates submitted.' };
  }
  if (!validCoords) {
    classification = 'LOCATION_UNAVAILABLE';
  }

  var rawAcc = data.accuracy;
  var hasAcc = rawAcc !== undefined && rawAcc !== null && String(rawAcc).trim() !== '';
  var accuracy = (hasAcc && !isNaN(Number(rawAcc)) && Number(rawAcc) > 0) ? Number(rawAcc) : null;

  var acceptableMax = Number(settings.gpsAcceptableMeters) > 0 ? Number(settings.gpsAcceptableMeters) : 50;
  var allowUnverified = (settings.allowUnverifiedGps === undefined || settings.allowUnverifiedGps === '')
    ? true
    : String(settings.allowUnverifiedGps).toLowerCase() === 'true';
  var allowManual = (settings.allowManualSelection === undefined || settings.allowManualSelection === '')
    ? allowUnverified
    : String(settings.allowManualSelection).toLowerCase() === 'true';

  // Authoritative recomputation of GPS_VERIFIED status (frontend flags ignored)
  if (classification === 'GPS_VERIFIED' && (!validCoords || accuracy === null || accuracy > acceptableMax)) {
    classification = validCoords ? 'BROWSER_LOCATION' : 'LOCATION_UNAVAILABLE';
  }

  // Reject stale or future-dated browser GPS timestamps (>15m old or >10m future)
  if (data.gpsTimestamp && (classification === 'GPS_VERIFIED' || classification === 'BROWSER_LOCATION')) {
    var gpsMs = new Date(data.gpsTimestamp).getTime();
    if (!isNaN(gpsMs)) {
      var skewMs = new Date().getTime() - gpsMs;
      if (skewMs < -10 * 60 * 1000 || skewMs > 15 * 60 * 1000) {
        return { valid: false, message: 'Stale or invalid GPS timestamp. Please capture a fresh location.' };
      }
    }
  }

  var verificationStatus = 'Verified';
  if (classification !== 'GPS_VERIFIED') {
    var manualAllowed = (classification === 'USER_SELECTED' && allowManual);
    if (!allowUnverified && !manualAllowed) {
      return {
        valid: false,
        message: 'Attendance rejected: Verified GPS location (<= ' + acceptableMax + 'm accuracy) is required.'
      };
    }
    verificationStatus = 'Unverified (Exception)';
  }

  // Office geofence check for non-remote staff when configured
  var offLat = Number(settings.officeLat);
  var offLng = Number(settings.officeLng);
  var offRad = Number(settings.officeRadiusMeters) || 0;
  if (validCoords && empWorkMode !== 'remote' && !isNaN(offLat) && !isNaN(offLng) && Math.abs(offLat) > 1e-6 && offRad > 0) {
    var distMeters = calculateHaversineMeters(lat, lng, offLat, offLng);
    var gfMode = String(settings.geofenceMode || 'flag').trim().toLowerCase();
    if (gfMode !== 'off' && distMeters > offRad) {
      if ((gfMode === 'enforce' || gfMode === 'block') && !allowUnverified) {
        return { valid: false, message: 'Outside office geofence (' + Math.round(distMeters) + 'm away; allowed radius: ' + Math.round(offRad) + 'm).' };
      }
      verificationStatus = 'Flagged (Outside Geofence)';
    }
  }

  // Suspicious velocity jump detection between Check-In and Check-Out
  if (priorCheckIn && validCoords && priorCheckIn.checkInLat && priorCheckIn.checkInLng) {
    var inLat = Number(priorCheckIn.checkInLat);
    var inLng = Number(priorCheckIn.checkInLng);
    if (!isNaN(inLat) && !isNaN(inLng) && Math.abs(inLat) > 1e-6) {
      var jumpDist = calculateHaversineMeters(inLat, inLng, lat, lng);
      var inTimeMs = priorCheckIn.checkInServerTime ? new Date(priorCheckIn.checkInServerTime).getTime() : NaN;
      var elapsedHrs = (!isNaN(inTimeMs))
        ? Math.max(0.01, (new Date().getTime() - inTimeMs) / 3600000)
        : 1.0;
      var impliedKmh = (jumpDist / 1000) / elapsedHrs;
      var maxKmh = Number(settings.maxJumpSpeedKmh) > 0 ? Number(settings.maxJumpSpeedKmh) : 150;
      if (jumpDist > 5000 && impliedKmh > maxKmh) {
        verificationStatus = 'Flagged (Suspicious Jump)';
      }
    }
  }

  return {
    valid: true,
    lat: validCoords ? lat : '',
    lng: validCoords ? lng : '',
    accuracy: accuracy !== null ? Math.round(accuracy) : '',
    classification: classification,
    gpsTimestamp: data.gpsTimestamp || '',
    serverTimestamp: new Date().toISOString(),
    verificationStatus: verificationStatus
  };
}

/**
 * Record a check-in for today.
 */
function handleCheckIn(data) {
  if (!data.empId) {
    return jsonResponse(false, null, 'Employee ID is required.');
  }

  var sheet = getSheet('Attendance');
  var attColMap = ensureAttendanceLocationColumns(sheet);
  var today = getTodayDateString();

  // ── Determine Employee Work Mode, Multi-Login Permission & Settings (Server-Authoritative) ──
  var settings = getSettingsObject();
  var empWorkMode = 'onsite';
  var targetEmpIdUpper = String(data.empId || '').trim().toUpperCase();
  var empAllowMultipleLogin = (targetEmpIdUpper === 'EMP001');
  var empMaxDailyLogins = 0;
  try {
    var empSheet = getSheet('Employees');
    var empRows = sheetDataToObjects(empSheet);
    var empObj = empRows.find(function (e) { return String(e.id || '').trim().toUpperCase() === targetEmpIdUpper; });
    if (empObj) {
      if (empObj.workMode) {
        empWorkMode = String(empObj.workMode).toLowerCase().trim();
      } else {
        var rLower = String(empObj.role || '').toLowerCase();
        if (rLower === 'intern' || rLower === 'trainee' || rLower === 'student') {
          empWorkMode = 'intern';
        }
      }
      empAllowMultipleLogin = resolveEmployeeAllowMultipleLoginServer(empObj, targetEmpIdUpper);
      empMaxDailyLogins = resolveEmployeeMaxDailyLoginsServer(empObj);
    }
  } catch (e) {}

  // ── Check for duplicate check-in & daily login limit ──
  var rows = sheetDataToObjects(sheet);
  var todaySessionsCount = 0;
  var latestTodayRowObj = null;
  for (var i = 0; i < rows.length; i++) {
    var rDate = normalizeDateString(rows[i].date);
    if (String(rows[i].empId || '').trim().toUpperCase() === targetEmpIdUpper && rDate === today) {
      todaySessionsCount++;
      latestTodayRowObj = rows[i];
      var hasCheckedOut = rows[i].checkOutTime && String(rows[i].checkOutTime).trim() !== '';
      if (!empAllowMultipleLogin) {
        var existingCopy = {};
        Object.keys(rows[i]).forEach(function (k) { existingCopy[k] = rows[i][k]; });
        existingCopy.date = rDate;
        existingCopy.allowMultipleLogin = false;
        existingCopy.maxDailyLogins = empMaxDailyLogins;
        existingCopy.sessionCount = todaySessionsCount;
        existingCopy.checkInCount = todaySessionsCount;
        return jsonResponse(false, existingCopy, 'You have already checked in today.');
      }
      if (!hasCheckedOut) {
        var openCopy = {};
        Object.keys(rows[i]).forEach(function (k) { openCopy[k] = rows[i][k]; });
        openCopy.date = rDate;
        openCopy.allowMultipleLogin = empAllowMultipleLogin;
        openCopy.maxDailyLogins = empMaxDailyLogins;
        openCopy.sessionCount = todaySessionsCount;
        openCopy.checkInCount = todaySessionsCount;
        return jsonResponse(false, openCopy, 'You have an active session open today. Please check out before checking in again.');
      }
    }
  }

  // Enforce per-user daily check-in limit when Multiple Daily Logins is enabled
  if (empAllowMultipleLogin && empMaxDailyLogins >= 2 && todaySessionsCount >= empMaxDailyLogins) {
    var limitCopy = {};
    if (latestTodayRowObj) {
      Object.keys(latestTodayRowObj).forEach(function (k) { limitCopy[k] = latestTodayRowObj[k]; });
    }
    limitCopy.empId = data.empId;
    limitCopy.date = today;
    limitCopy.sessionCount = todaySessionsCount;
    limitCopy.checkInCount = todaySessionsCount;
    limitCopy.checkOutCount = todaySessionsCount;
    limitCopy.allowMultipleLogin = true;
    limitCopy.maxDailyLogins = empMaxDailyLogins;
    limitCopy.remainingLogins = 0;
    limitCopy.dailyLimitReached = true;
    return jsonResponse(
      false,
      limitCopy,
      'Daily check-in limit reached (' + todaySessionsCount + '/' + empMaxDailyLogins + ' sessions completed today).'
    );
  }

  // ── Validate coordinates, accuracy thresholds, geofence & policy on backend ──
  var locCheck = validateAttendanceLocation(data, empWorkMode, settings, null);
  if (!locCheck.valid) {
    return jsonResponse(false, null, locCheck.message);
  }

  // ── Save photo to Drive ──
  var photoUrl = '';
  if (data.photoBase64) {
    photoUrl = savePhotoToDrive(data.photoBase64, 'checkin_' + data.empId + '_' + today);
  }

  // ── Determine status (Present / Late) based on Employee Work Mode ──
  var now = new Date();
  var status = 'Present';

  var timeStr = settings.officeStartTime;
  var thresholdRaw = settings.lateThreshold;
  if (empWorkMode === 'remote') {
    timeStr = settings.remoteStartTime || settings.officeStartTime;
    thresholdRaw = settings.remoteLateThreshold !== undefined ? settings.remoteLateThreshold : settings.lateThreshold;
  } else if (empWorkMode === 'hybrid') {
    timeStr = settings.hybridStartTime || settings.officeStartTime;
    thresholdRaw = settings.hybridLateThreshold !== undefined ? settings.hybridLateThreshold : settings.lateThreshold;
  } else if (empWorkMode === 'intern') {
    timeStr = settings.internStartTime || settings.officeStartTime;
    thresholdRaw = settings.internLateThreshold !== undefined ? settings.internLateThreshold : settings.lateThreshold;
  }

  if (timeStr instanceof Date) {
    timeStr = formatDateInScriptTz(timeStr, 'HH:mm');
  }
  var startParts = String(timeStr || '09:00').split(':');
  var startMinutes = parseInt(startParts[0], 10) * 60 + parseInt(startParts[1], 10);
  var threshold = parseInt(thresholdRaw || '15', 10);
  var nowTimeStr = formatDateInScriptTz(now, 'HH:mm');
  var nowTimeParts = nowTimeStr.split(':');
  var currentMinutes = (parseInt(nowTimeParts[0], 10) || 0) * 60 + (parseInt(nowTimeParts[1], 10) || 0);

  if (todaySessionsCount === 0 && !isNaN(startMinutes) && currentMinutes > startMinutes + threshold) {
    status = 'Late';
  }

  var recordId = getNextId(sheet, 'ATT');
  var currentTime = getCurrentTimeString();
  var safeAddr = data.address || (locCheck.lat !== '' ? (locCheck.lat + ', ' + locCheck.lng) : 'Location unavailable');
  var sessionNum = todaySessionsCount + 1;

  var totalCols = sheet.getLastColumn();
  var newRow = [];
  for (var c = 0; c < totalCols; c++) newRow.push('');
  var setCol = function (name, val) {
    if (attColMap[name] !== undefined) newRow[attColMap[name]] = val;
  };
  setCol('recordId', recordId);
  setCol('empId', data.empId);
  setCol('date', today);
  setCol('checkInTime', currentTime);
  setCol('checkInPhotoUrl', photoUrl);
  setCol('checkInLat', locCheck.lat);
  setCol('checkInLng', locCheck.lng);
  setCol('checkInAddress', safeAddr);
  setCol('status', status);
  setCol('checkInAccuracy', locCheck.accuracy);
  setCol('checkInClassification', locCheck.classification);
  setCol('checkInGpsTime', locCheck.gpsTimestamp);
  setCol('checkInServerTime', locCheck.serverTimestamp);
  setCol('checkInVerification', locCheck.verificationStatus);

  sheet.appendRow(sanitizeSheetRow(newRow));

  var record = {
    recordId: recordId,
    empId: data.empId,
    date: today,
    sessionNumber: sessionNum,
    sessionCount: sessionNum,
    checkInCount: sessionNum,
    allowMultipleLogin: empAllowMultipleLogin,
    maxDailyLogins: empMaxDailyLogins,
    remainingLogins: (empAllowMultipleLogin && empMaxDailyLogins >= 2) ? Math.max(0, empMaxDailyLogins - sessionNum) : null,
    dailyLimitReached: false,
    checkInTime: currentTime,
    checkInPhotoUrl: photoUrl,
    checkInLat: locCheck.lat,
    checkInLng: locCheck.lng,
    checkInAddress: safeAddr,
    checkInAccuracy: locCheck.accuracy,
    checkInClassification: locCheck.classification,
    checkInGpsTime: locCheck.gpsTimestamp,
    checkInServerTime: locCheck.serverTimestamp,
    checkInVerification: locCheck.verificationStatus,
    status: status
  };

  return jsonResponse(true, record, 'Checked in successfully (Session #' + sessionNum + '). Status: ' + status);
}

/**
 * Record a check-out for today.
 */
function handleCheckOut(data) {
  if (!data.empId) {
    return jsonResponse(false, null, 'Employee ID is required.');
  }

  var sheet = getSheet('Attendance');
  var colMap = ensureAttendanceLocationColumns(sheet);
  var today = getTodayDateString();

  // ── Find today's latest record (prefer open session without checkOutTime) ──
  var targetEmpIdUpper = String(data.empId || '').trim().toUpperCase();
  var allData = sheet.getDataRange().getValues();
  var targetRow = -1;
  var latestTodayRow = -1;
  var todayCount = 0;
  var targetSessionNumber = 0;
  for (var r = 1; r < allData.length; r++) { // skip header
    var cellDate = normalizeDateString(allData[r][colMap['date']]);
    if (String(allData[r][colMap['empId']] || '').trim().toUpperCase() === targetEmpIdUpper && cellDate === today) {
      todayCount++;
      latestTodayRow = r + 1;
      var rowCheckOut = allData[r][colMap['checkOutTime']];
      if (!rowCheckOut || String(rowCheckOut).trim() === '') {
        targetRow = r + 1; // 1-based for Sheet API
        targetSessionNumber = todayCount;
      }
    }
  }
  if (targetRow === -1 && latestTodayRow !== -1) {
    targetRow = latestTodayRow;
    targetSessionNumber = todayCount;
  }

  if (targetRow === -1) {
    return jsonResponse(false, null, 'No check-in record found for today.');
  }

  // Already checked out?
  var existingCheckOut = allData[targetRow - 1][colMap['checkOutTime']];
  if (existingCheckOut && String(existingCheckOut).trim() !== '') {
    var completedSummary = {
      recordId: colMap['recordId'] !== undefined ? allData[targetRow - 1][colMap['recordId']] : '',
      empId: data.empId,
      date: today,
      checkInTime: colMap['checkInTime'] !== undefined ? allData[targetRow - 1][colMap['checkInTime']] : '',
      checkOutTime: existingCheckOut,
      totalHours: colMap['totalHours'] !== undefined ? allData[targetRow - 1][colMap['totalHours']] : '',
      status: colMap['status'] !== undefined ? allData[targetRow - 1][colMap['status']] : 'Present'
    };
    return jsonResponse(false, completedSummary, 'You have already checked out today.');
  }

  // Look up employee workMode and settings for validation (Server-Authoritative)
  var settings = getSettingsObject();
  var empWorkMode = 'onsite';
  var empAllowMultipleLogin = (targetEmpIdUpper === 'EMP001');
  var empMaxDailyLogins = 0;
  try {
    var empSheet = getSheet('Employees');
    var empRows = sheetDataToObjects(empSheet);
    var empObj = empRows.find(function (e) { return String(e.id || '').trim().toUpperCase() === targetEmpIdUpper; });
    if (empObj) {
      if (empObj.workMode) empWorkMode = String(empObj.workMode).toLowerCase().trim();
      empAllowMultipleLogin = resolveEmployeeAllowMultipleLoginServer(empObj, targetEmpIdUpper);
      empMaxDailyLogins = resolveEmployeeMaxDailyLoginsServer(empObj);
    }
  } catch (e) {}

  var priorCheckIn = {
    checkInLat: colMap['checkInLat'] !== undefined ? allData[targetRow - 1][colMap['checkInLat']] : '',
    checkInLng: colMap['checkInLng'] !== undefined ? allData[targetRow - 1][colMap['checkInLng']] : '',
    checkInServerTime: colMap['checkInServerTime'] !== undefined ? allData[targetRow - 1][colMap['checkInServerTime']] : ''
  };
  var locCheck = validateAttendanceLocation(data, empWorkMode, settings, priorCheckIn);
  if (!locCheck.valid) {
    return jsonResponse(false, null, locCheck.message);
  }

  // ── Save photo ──
  var photoUrl = '';
  if (data.photoBase64) {
    photoUrl = savePhotoToDrive(data.photoBase64, 'checkout_' + data.empId + '_' + today);
  }

  var checkOutTime = getCurrentTimeString();

  // ── Calculate total hours ──
  var checkInTime = allData[targetRow - 1][colMap['checkInTime']];
  var totalHours = calculateTotalHours(checkInTime, checkOutTime);
  var safeAddr = data.address || (locCheck.lat !== '' ? (locCheck.lat + ', ' + locCheck.lng) : 'Location unavailable');

  // ── Update the row safely against formula injection ──
  var writeCol = function (name, val) {
    if (colMap[name] !== undefined) {
      sheet.getRange(targetRow, colMap[name] + 1).setValue(sanitizeSheetCell(val));
    }
  };
  writeCol('checkOutTime', checkOutTime);
  writeCol('checkOutPhotoUrl', photoUrl);
  writeCol('checkOutLat', locCheck.lat);
  writeCol('checkOutLng', locCheck.lng);
  writeCol('checkOutAddress', safeAddr);
  writeCol('totalHours', totalHours);
  writeCol('checkOutAccuracy', locCheck.accuracy);
  writeCol('checkOutClassification', locCheck.classification);
  writeCol('checkOutGpsTime', locCheck.gpsTimestamp);
  writeCol('checkOutServerTime', locCheck.serverTimestamp);
  writeCol('checkOutVerification', locCheck.verificationStatus);

  var record = {
    recordId: allData[targetRow - 1][colMap['recordId']],
    empId: data.empId,
    date: today,
    sessionNumber: targetSessionNumber || todayCount || 1,
    sessionCount: todayCount || 1,
    checkInCount: todayCount || 1,
    checkOutCount: todayCount || 1,
    allowMultipleLogin: empAllowMultipleLogin,
    maxDailyLogins: empMaxDailyLogins,
    remainingLogins: (empAllowMultipleLogin && empMaxDailyLogins >= 2) ? Math.max(0, empMaxDailyLogins - (todayCount || 1)) : null,
    dailyLimitReached: Boolean(empAllowMultipleLogin && empMaxDailyLogins >= 2 && (todayCount || 1) >= empMaxDailyLogins),
    checkInTime: checkInTime,
    checkOutTime: checkOutTime,
    checkOutPhotoUrl: photoUrl,
    checkOutLat: locCheck.lat,
    checkOutLng: locCheck.lng,
    checkOutAddress: safeAddr,
    checkOutAccuracy: locCheck.accuracy,
    checkOutClassification: locCheck.classification,
    checkOutGpsTime: locCheck.gpsTimestamp,
    checkOutServerTime: locCheck.serverTimestamp,
    checkOutVerification: locCheck.verificationStatus,
    totalHours: totalHours,
    status: allData[targetRow - 1][colMap['status']]
  };

  return jsonResponse(true, record, 'Checked out successfully (Session #' + record.sessionNumber + '). Session hours: ' + totalHours);
}

/**
 * Helper: attach 1-based sessionNumber, totalSessions, checkInCount, and checkOutCount
 * to a list of attendance rows grouped by (empId, date).
 */
function attachSessionNumbersToRecords(records) {
  var groupMap = {};
  for (var i = 0; i < records.length; i++) {
    var rec = records[i];
    var key = String(rec.empId || '').trim().toUpperCase() + '|' + normalizeDateString(rec.date);
    if (!groupMap[key]) groupMap[key] = [];
    groupMap[key].push(rec);
  }
  Object.keys(groupMap).forEach(function (key) {
    var list = groupMap[key];
    var outCount = 0;
    for (var j = 0; j < list.length; j++) {
      if (list[j].checkOutTime && String(list[j].checkOutTime).trim() !== '') outCount++;
    }
    for (var k = 0; k < list.length; k++) {
      list[k].sessionNumber = k + 1;
      list[k].totalSessions = list.length;
      list[k].checkInCount = list.length;
      list[k].checkOutCount = outCount;
    }
  });
  return records;
}

/**
 * Get today's attendance record (and all sessions for today) for a specific employee.
 */
function handleGetTodayAttendance(data) {
  var callerAuth = data && data._auth ? data._auth : {};
  var targetEmpId = String(data.empId || callerAuth.userId || '').trim();
  if (!targetEmpId) {
    return jsonResponse(false, null, 'Employee ID is required.');
  }

  var scope = resolveTeamScopeServer(callerAuth);
  if (!canAccessEmployeeRecordServer(scope, targetEmpId)) {
    return notFoundResponse('Attendance record not found.');
  }

  // Look up server-authoritative allowMultipleLogin & maxDailyLogins from Employees sheet
  var targetEmpIdUpper = targetEmpId.toUpperCase();
  var empAllowMultipleLogin = (targetEmpIdUpper === 'EMP001');
  var empMaxDailyLogins = 0;
  try {
    var empSheet = getSheet('Employees');
    var empRows = sheetDataToObjects(empSheet);
    var empObj = empRows.find(function (e) { return String(e.id || '').trim().toUpperCase() === targetEmpIdUpper; });
    if (empObj) {
      empAllowMultipleLogin = resolveEmployeeAllowMultipleLoginServer(empObj, targetEmpIdUpper);
      empMaxDailyLogins = resolveEmployeeMaxDailyLoginsServer(empObj);
    }
  } catch (e) {}

  var sheet = getSheet('Attendance');
  var today = getTodayDateString();
  var rows = sheetDataToObjects(sheet);

  var todayRecords = [];
  for (var i = 0; i < rows.length; i++) {
    var rDate = normalizeDateString(rows[i].date);
    if (String(rows[i].empId).trim().toUpperCase() === targetEmpIdUpper && rDate === today) {
      rows[i].date = rDate;
      todayRecords.push(rows[i]);
    }
  }

  if (todayRecords.length > 0) {
    var checkOutCount = 0;
    var sumHours = 0;
    var sessionsCopy = [];
    var preferredRec = null;
    for (var j = 0; j < todayRecords.length; j++) {
      var sessionObj = {};
      Object.keys(todayRecords[j]).forEach(function (key) {
        if (key !== 'todaySessions') {
          sessionObj[key] = todayRecords[j][key];
        }
      });
      sessionObj.sessionNumber = j + 1;
      sessionObj.totalSessions = todayRecords.length;
      sessionObj.allowMultipleLogin = empAllowMultipleLogin;
      sessionObj.maxDailyLogins = empMaxDailyLogins;
      sessionsCopy.push(sessionObj);

      var hasOut = sessionObj.checkOutTime && String(sessionObj.checkOutTime).trim() !== '';
      if (hasOut) {
        checkOutCount++;
      } else {
        preferredRec = sessionObj;
      }
      var hVal = parseFloat(sessionObj.totalHours);
      if (!isNaN(hVal) && hVal > 0) sumHours += hVal;
    }
    if (!preferredRec) {
      preferredRec = sessionsCopy[sessionsCopy.length - 1];
    }

    var resultRec = {};
    Object.keys(preferredRec).forEach(function (key) {
      resultRec[key] = preferredRec[key];
    });
    resultRec.sessionNumber = preferredRec.sessionNumber || todayRecords.length;
    resultRec.sessionCount = todayRecords.length;
    resultRec.checkInCount = todayRecords.length;
    resultRec.checkOutCount = checkOutCount;
    resultRec.totalDailyHours = Math.round(sumHours * 100) / 100;
    resultRec.allowMultipleLogin = empAllowMultipleLogin;
    resultRec.maxDailyLogins = empMaxDailyLogins;
    resultRec.remainingLogins = (empAllowMultipleLogin && empMaxDailyLogins >= 2) ? Math.max(0, empMaxDailyLogins - todayRecords.length) : null;
    resultRec.dailyLimitReached = Boolean(empAllowMultipleLogin && empMaxDailyLogins >= 2 && todayRecords.length >= empMaxDailyLogins && checkOutCount >= todayRecords.length);
    resultRec.todaySessions = sessionsCopy;
    return jsonResponse(true, resultRec, 'Today\'s record found.');
  }

  return jsonResponse(true, null, 'No attendance record for today.');
}

/**
 * Get attendance records for an employee filtered by month/year (includes all multi-login sessions).
 */
function handleGetAttendance(data) {
  var callerAuth = data && data._auth ? data._auth : {};
  var targetEmpId = String(data.empId || callerAuth.userId || '').trim();
  if (!targetEmpId) {
    return jsonResponse(false, null, 'Employee ID is required.');
  }

  var scope = resolveTeamScopeServer(callerAuth);
  if (!canAccessEmployeeRecordServer(scope, targetEmpId)) {
    return notFoundResponse('Attendance records not found.');
  }

  var sheet = getSheet('Attendance');
  var rows = sheetDataToObjects(sheet);

  var month = data.month; // 1-12
  var year = data.year;

  var filtered = rows.filter(function (r) {
    if (String(r.empId || '').trim().toUpperCase() !== targetEmpId.toUpperCase()) return false;
    var normDate = normalizeDateString(r.date);
    r.date = normDate;
    if (month && year) {
      if (!normDate) return false;
      var parts = String(normDate).split('-');
      if (parts.length < 2) return false;
      return parseInt(parts[0], 10) === parseInt(year, 10) &&
             parseInt(parts[1], 10) === parseInt(month, 10);
    }
    return true;
  });

  attachSessionNumbersToRecords(filtered);

  return jsonResponse(true, filtered, 'Attendance records retrieved.');
}

/**
 * Get ALL attendance records for a specific date (admin / scoped team leader view, includes all multi-login sessions).
 */
function handleGetAllAttendance(data) {
  var targetDate = normalizeDateString(data.date || getTodayDateString());

  var empSheet = getSheet('Employees');
  var allEmps = sheetDataToObjects(empSheet);
  var scope = resolveTeamScopeServer(data && data._auth, allEmps);

  var sheet = getSheet('Attendance');
  var rows = sheetDataToObjects(sheet);

  var filtered = rows.filter(function (r) {
    var normDate = normalizeDateString(r.date);
    r.date = normDate;
    if (normDate !== targetDate) return false;
    if (scope.isScoped && !scope.allowedMap[String(r.empId || '').trim().toUpperCase()]) return false;
    return true;
  });

  // Enrich with employee details (name, department, role)
  var empMap = {};
  allEmps.forEach(function (e) { empMap[String(e.id || '').trim().toUpperCase()] = e; });

  filtered.forEach(function (r) {
    var emp = empMap[String(r.empId || '').trim().toUpperCase()];
    if (emp) {
      r.name = emp.name;
      r.department = emp.department;
      r.role = emp.role;
    }
  });

  attachSessionNumbersToRecords(filtered);

  return jsonResponse(true, filtered, 'Attendance for ' + targetDate + ' retrieved.');
}

/**
 * Calculate attendance ratios for each active employee (or assigned team) for a given month/year.
 * Deduplicates multi-login sessions so multiple check-ins on the same day count as 1 attendance day.
 */
function handleGetAttendanceRatios(data) {
  var month = parseInt(data.month || (new Date().getMonth() + 1), 10);
  var year = parseInt(data.year || new Date().getFullYear(), 10);

  // ── Get active employees (scoped when caller role has dataScope = 'team') ──
  var empSheet = getSheet('Employees');
  var allEmps = sheetDataToObjects(empSheet);
  var scope = resolveTeamScopeServer(data && data._auth, allEmps);
  var employees = allEmps.filter(function (e) {
    if (e.status !== 'active') return false;
    if (scope.isScoped && !scope.allowedMap[String(e.id || '').trim().toUpperCase()]) return false;
    return true;
  });

  // ── Count working days (Mon–Fri, honoring company calendar holidays) in the month ──
  var workingDays = countWorkingDays(year, month);

  // ── Load attendance & leave data for the month ──
  var attSheet = getSheet('Attendance');
  var attRows = sheetDataToObjects(attSheet);

  var leaveSheet = getSheet('LeaveRequests');
  var leaveRows = sheetDataToObjects(leaveSheet);

  var ratios = employees.map(function (emp) {
    var dayStatusMap = {};
    var totalSessionsCount = 0;
    var leaveDays = 0;

    var empIdUpper = String(emp.id || '').trim().toUpperCase();

    // Count unique attendance days (first session determines Present vs Late for the day)
    attRows.forEach(function (a) {
      if (String(a.empId || '').trim().toUpperCase() !== empIdUpper || !a.date) return;
      var normDate = normalizeDateString(a.date);
      var parts = String(normDate).split('-');
      if (parts.length >= 2 && parseInt(parts[0], 10) === year && parseInt(parts[1], 10) === month) {
        totalSessionsCount++;
        if (!dayStatusMap[normDate]) {
          dayStatusMap[normDate] = String(a.status || 'Present').toLowerCase() === 'late' ? 'Late' : 'Present';
        }
      }
    });

    var present = 0;
    var late = 0;
    Object.keys(dayStatusMap).forEach(function (dKey) {
      if (dayStatusMap[dKey] === 'Late') late++;
      else present++;
    });

    // Count approved leaves (deduplicated by date)
    var leaveDateMap = {};
    leaveRows.forEach(function (l) {
      if (String(l.empId || '').trim().toUpperCase() !== empIdUpper || String(l.status || '').toLowerCase() !== 'approved' || !l.date) return;
      var normDate = normalizeDateString(l.date);
      var parts = String(normDate).split('-');
      if (parts.length >= 2 && parseInt(parts[0], 10) === year && parseInt(parts[1], 10) === month) {
        if (!dayStatusMap[normDate] && !leaveDateMap[normDate]) {
          leaveDateMap[normDate] = true;
          leaveDays++;
        }
      }
    });

    var absent = workingDays - present - late - leaveDays;
    if (absent < 0) absent = 0;

    var ratio = workingDays > 0
      ? Math.min(100, Math.round(((present + late) / workingDays) * 10000) / 100)
      : 0;

    return {
      empId: emp.id,
      name: emp.name,
      department: emp.department,
      workingDays: workingDays,
      present: present,
      late: late,
      absent: absent,
      leaveDays: leaveDays,
      leaves: leaveDays,
      totalSessions: totalSessionsCount,
      ratio: ratio
    };
  });

  return jsonResponse(true, ratios, 'Attendance ratios calculated.');
}

/**
 * Dashboard summary: today's totals + today's attendance records (scoped to caller's team when applicable).
 * Deduplicates Present/Late headcount by unique employee while preserving all multi-login sessions in todayRecords.
 */
function handleGetDashboardStats(data) {
  var today = getTodayDateString();

  // Total active employees (scoped when caller role has dataScope = 'team')
  var empSheet = getSheet('Employees');
  var allEmps = sheetDataToObjects(empSheet);
  var scope = resolveTeamScopeServer(data && data._auth, allEmps);
  var employees = allEmps.filter(function (e) {
    if (e.status !== 'active') return false;
    if (scope.isScoped && !scope.allowedMap[String(e.id || '').trim().toUpperCase()]) return false;
    return true;
  });
  var totalEmployees = employees.length;

  // Today's attendance
  var attSheet = getSheet('Attendance');
  var attRows = sheetDataToObjects(attSheet);
  var todayRecords = attRows.filter(function (a) {
    var normDate = normalizeDateString(a.date);
    a.date = normDate;
    if (normDate !== String(today).trim()) return false;
    if (scope.isScoped && !scope.allowedMap[String(a.empId || '').trim().toUpperCase()]) return false;
    return true;
  });

  // Map employee details (name, department, role) to today's attendance records
  var empMap = {};
  allEmps.forEach(function (e) { empMap[String(e.id || '').trim().toUpperCase()] = e; });

  var empDayStatus = {};
  todayRecords.forEach(function (r) {
    var eidKey = String(r.empId || '').trim().toUpperCase();
    var emp = empMap[eidKey];
    if (emp) {
      r.name = emp.name;
      r.department = emp.department;
      r.role = emp.role;
    }
    if (eidKey && !empDayStatus[eidKey]) {
      empDayStatus[eidKey] = String(r.status || 'Present').toLowerCase() === 'late' ? 'Late' : 'Present';
    }
  });

  attachSessionNumbersToRecords(todayRecords);

  var presentCount = 0;
  var lateCount = 0;
  Object.keys(empDayStatus).forEach(function (eid) {
    if (empDayStatus[eid] === 'Late') lateCount++;
    else presentCount++;
  });

  // Today's approved leaves
  var leaveSheet = getSheet('LeaveRequests');
  var leaveRows = sheetDataToObjects(leaveSheet);
  var onLeave = leaveRows.filter(function (l) {
    var lDate = normalizeDateString(l.date);
    var lStatus = String(l.status || '').trim().toLowerCase();
    if (lDate !== String(today).trim() || lStatus !== 'approved') return false;
    if (scope.isScoped && !scope.allowedMap[String(l.empId || '').trim().toUpperCase()]) return false;
    return true;
  }).length;

  var todayCalInfo = getCompanyDayStatusServer(today);
  var absent = todayCalInfo.isWorkingDay ? (totalEmployees - presentCount - lateCount - onLeave) : 0;
  if (absent < 0) absent = 0;

  var stats = {
    totalEmployees: totalEmployees,
    present: presentCount,
    late: lateCount,
    absent: absent,
    onLeave: onLeave,
    totalSessionsToday: todayRecords.length,
    todayRecords: todayRecords,
    isTeamScoped: scope.isScoped,
    isWorkingDay: todayCalInfo.isWorkingDay,
    todayCalendarEvent: todayCalInfo.event
  };

  return jsonResponse(true, stats, 'Dashboard stats retrieved.');
}

// ═══════════════════════════════════════════════════════════
//  LEAVE MANAGEMENT
// ═══════════════════════════════════════════════════════════

/**
 * Submit a new leave request (status = Pending).
 */
function handleSubmitLeave(data) {
  if (!data.empId || !data.date || !data.reason) {
    return jsonResponse(false, null, 'empId, date, and reason are required.');
  }

  // Enforce 3/day rate limit on leave request submissions
  var leaveRateSubject = (data._auth && data._auth.userId) ? String(data._auth.userId) : String(data.empId);
  var leaveRateState = checkDailyFormRateLimitServer('submitLeave', leaveRateSubject, DAILY_FORM_RATE_LIMIT);
  if (!leaveRateState.allowed) {
    return rateLimitedResponse('submitLeave', leaveRateState, {
      subjectKey: leaveRateSubject,
      userId: leaveRateSubject,
      userName: data._auth && data._auth.name ? data._auth.name : '',
      userRole: data._auth && data._auth.role ? data._auth.role : ''
    });
  }

  var sheet = getSheet('LeaveRequests');
  var requestId = getNextId(sheet, 'LR');
  var dateStr = String(data.date).trim();
  var reqAt = new Date().toISOString();

  var row = [
    requestId,
    data.empId,
    dateStr,
    data.reason,
    'Pending',
    '',                            // adminNotes
    reqAt,                         // requestedAt
    ''                             // respondedAt
  ];

  sheet.appendRow(sanitizeSheetRow(row));
  recordDailyFormRateLimitServer('submitLeave', leaveRateSubject, DAILY_FORM_RATE_LIMIT);

  var leave = {
    requestId: requestId,
    empId: data.empId,
    date: dateStr,
    reason: data.reason,
    status: 'Pending',
    adminNotes: '',
    requestedAt: reqAt
  };

  return jsonResponse(true, leave, 'Leave request submitted.');
}

/**
 * Get leave requests for a specific employee.
 */
function handleGetLeaves(data) {
  var callerAuth = data && data._auth ? data._auth : {};
  var targetEmpId = String(data.empId || callerAuth.userId || '').trim();
  if (!targetEmpId) {
    return jsonResponse(false, null, 'Employee ID is required.');
  }

  var scope = resolveTeamScopeServer(callerAuth);
  if (!canAccessEmployeeRecordServer(scope, targetEmpId)) {
    return notFoundResponse('Leave records not found.');
  }

  try {
    var sheet = getSheet('LeaveRequests');
    var rows = sheetDataToObjects(sheet) || [];

    var filtered = rows.filter(function (r) {
      return String(r.empId || '').trim().toUpperCase() === targetEmpId.toUpperCase();
    });

    filtered.forEach(function (l) {
      if (l.date) {
        l.date = normalizeDateString(l.date);
      }
    });

    return jsonResponse(true, filtered, 'Leave requests retrieved.');
  } catch (err) {
    Logger.log('handleGetLeaves error: ' + err.toString());
    return jsonResponse(true, [], 'No leave requests found.');
  }
}

/**
 * Get all leave requests with employee name joined (scoped to caller's team when applicable).
 */
function handleGetAllLeaves(data) {
  try {
    var leaveSheet = getSheet('LeaveRequests');
    if (!leaveSheet) {
      return jsonResponse(true, [], 'No leave requests found.');
    }
    var leaves = sheetDataToObjects(leaveSheet) || [];

    // Build a name lookup from Employees
    var empSheet = getSheet('Employees');
    var emps = empSheet ? (sheetDataToObjects(empSheet) || []) : [];
    var scope = resolveTeamScopeServer(data && data._auth, emps);

    if (scope.isScoped) {
      leaves = leaves.filter(function (l) {
        return Boolean(l && canAccessEmployeeRecordServer(scope, l.empId));
      });
    }

    var nameMap = {};
    emps.forEach(function (e) {
      if (e && e.id) nameMap[String(e.id).trim().toUpperCase()] = e.name;
    });

    leaves.forEach(function (l) {
      if (!l) return;
      var empKey = String(l.empId || '').trim().toUpperCase();
      var empName = (empKey && nameMap[empKey]) ? nameMap[empKey] : (l.employeeName || l.name || 'Unknown');
      l.employeeName = empName;
      l.name = empName; // Support both .name and .employeeName
      if (l.date) {
        l.date = normalizeDateString(l.date);
      }
    });

    return jsonResponse(true, leaves, 'All leave requests retrieved.');
  } catch (err) {
    Logger.log('handleGetAllLeaves error: ' + err.toString());
    return jsonResponse(true, [], 'Failed to load leaves: ' + err.toString());
  }
}

/**
 * Update a leave request's status and admin notes.
 */
function handleUpdateLeave(data) {
  var reqId = data.requestId || data.leaveId;
  if (!reqId || !data.status) {
    return jsonResponse(false, null, 'requestId and status are required.');
  }

  var statusMap = { approved: 'Approved', rejected: 'Rejected', pending: 'Pending' };
  var statusKey = String(data.status || '').trim().toLowerCase();
  var cleanStatus = statusMap[statusKey] || '';
  if (!cleanStatus) {
    return jsonResponse(false, null, 'Invalid leave status. Must be Approved, Rejected, or Pending.');
  }

  var sheet = getSheet('LeaveRequests');
  var rowIdx = findRowIndex(sheet, 1, reqId);
  if (rowIdx === -1) {
    return notFoundResponse('Leave request not found.');
  }

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  if (headers.indexOf('adminReply') === -1) {
    var nextCol = sheet.getLastColumn() + 1;
    sheet.getRange(1, nextCol).setValue('adminReply').setFontWeight('bold');
    headers.push('adminReply');
  }
  var colMap = {};
  headers.forEach(function (h, i) { colMap[h] = i + 1; }); // 1-based cols

  // Enforce Team Scope (404 on cross-team) & Self-Approval Prevention (403) for scoped leaders
  var scope = resolveTeamScopeServer(data && data._auth);
  if (scope.isScoped) {
    var targetEmpId = colMap['empId'] ? String(sheet.getRange(rowIdx, colMap['empId']).getValue() || '').trim().toUpperCase() : '';
    if (!targetEmpId || !canAccessEmployeeRecordServer(scope, targetEmpId)) {
      return notFoundResponse('Leave request not found.');
    }
    if (targetEmpId === scope.callerId) {
      return forbiddenResponse('Forbidden: You cannot approve or reject your own leave request.');
    }
  }

  var notes = data.adminNotes !== undefined
    ? data.adminNotes
    : (data.adminReply !== undefined ? data.adminReply : (data.notes || ''));

  if (colMap['status']) sheet.getRange(rowIdx, colMap['status']).setValue(sanitizeSheetCell(cleanStatus));
  if (colMap['adminNotes']) sheet.getRange(rowIdx, colMap['adminNotes']).setValue(sanitizeSheetCell(notes));
  if (colMap['adminReply']) sheet.getRange(rowIdx, colMap['adminReply']).setValue(sanitizeSheetCell(notes));
  if (colMap['respondedAt']) sheet.getRange(rowIdx, colMap['respondedAt']).setValue(new Date().toISOString());

  return jsonResponse(true, {
    requestId: reqId,
    status: cleanStatus,
    adminNotes: notes,
    adminReply: notes
  }, 'Leave request updated.');
}

// ═══════════════════════════════════════════════════════════
//  SETTINGS
// ═══════════════════════════════════════════════════════════

/**
 * Return all settings as a key-value object.
 */
function handleGetSettings() {
  var obj = getSettingsObject();
  return jsonResponse(true, obj, 'Settings retrieved.');
}

/**
 * Update settings — data is a key-value map, e.g. { officeStartTime: "09:30" }.
 */
function handleUpdateSettings(data) {
  var sheet = getSheet('Settings');
  var allData = sheet.getDataRange().getValues();

  var keys = Object.keys(data);
  // Filter out internal metadata keys and enforce setting key allowlist
  var ignoreKeys = ['action', 'token', 'callerRole', 'callerId', '_auth', 'data'];
  keys = keys.filter(function (k) {
    return ignoreKeys.indexOf(k) === -1 && Boolean(ALLOWED_SETTING_KEYS_SERVER[k]);
  });

  keys.forEach(function (key) {
    var safeVal = sanitizeSheetCell(data[key]);
    var found = false;
    for (var r = 1; r < allData.length; r++) {
      if (String(allData[r][0] || '').trim() === key) {
        sheet.getRange(r + 1, 2).setValue(safeVal); // 1-based row
        found = true;
        break;
      }
    }
    // If the key doesn't exist yet, append it
    if (!found) {
      sheet.appendRow(sanitizeSheetRow([key, data[key]]));
    }
  });

  return jsonResponse(true, null, 'Settings updated successfully.');
}

// ═══════════════════════════════════════════════════════════
//  DRIVE PHOTO STORAGE
// ═══════════════════════════════════════════════════════════

/**
 * Save a base64-encoded image to Google Drive and return its shareable URL.
 *
 * Folder structure: My Drive / TechythroneAttendance / yyyy-MM-dd / <file>.jpg
 */
function savePhotoToDrive(base64Data, fileName) {
  if (!base64Data || typeof base64Data !== 'string') return '';
  try {
    var raw = base64Data.trim();
    var declaredMime = null;
    var mimeType = 'image/jpeg';
    var fileExt = '.jpg';

    // 1. Strict MIME Type Validation (rejects SVG, HTML, JS, and unknown types)
    if (raw.indexOf(',') !== -1) {
      var commaIdx = raw.indexOf(',');
      var prefix = raw.substring(0, commaIdx).trim().toLowerCase();
      if (prefix === 'data:image/png;base64') {
        declaredMime = 'image/png';
      } else if (prefix === 'data:image/jpeg;base64' || prefix === 'data:image/jpg;base64') {
        declaredMime = 'image/jpeg';
      } else if (prefix === 'data:image/webp;base64') {
        declaredMime = 'image/webp';
      } else {
        Logger.log('Security violation: Rejected unsupported file upload MIME: ' + prefix);
        return '';
      }
      raw = raw.substring(commaIdx + 1).replace(/\s+/g, '');
    } else {
      raw = raw.replace(/\s+/g, '');
    }

    if (!raw || raw.length > 7200000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) {
      Logger.log('Rejected file upload: malformed or oversized base64 payload.');
      return '';
    }

    var decoded = Utilities.base64Decode(raw);

    // 2. Strict File Size Limit (12 bytes minimum header, Max 5MB)
    if (!decoded || decoded.length < 12 || decoded.length > 5 * 1024 * 1024) {
      Logger.log('Rejected file upload: invalid size (' + (decoded ? decoded.length : 0) + ' bytes)');
      return '';
    }

    // 3. Full File Signature / Magic Bytes Verification + MIME Cross-Check
    var u = function(i) { return decoded[i] < 0 ? decoded[i] + 256 : decoded[i]; };
    var isJpeg = (u(0) === 0xFF && u(1) === 0xD8 && u(2) === 0xFF);
    var isPng = (u(0) === 0x89 && u(1) === 0x50 && u(2) === 0x4E && u(3) === 0x47 &&
                 u(4) === 0x0D && u(5) === 0x0A && u(6) === 0x1A && u(7) === 0x0A);
    var isWebp = (u(0) === 0x52 && u(1) === 0x49 && u(2) === 0x46 && u(3) === 0x46 &&
                  u(8) === 0x57 && u(9) === 0x45 && u(10) === 0x42 && u(11) === 0x50);

    var detectedMime = null;
    if (isJpeg) { detectedMime = 'image/jpeg'; fileExt = '.jpg'; }
    else if (isPng) { detectedMime = 'image/png'; fileExt = '.png'; }
    else if (isWebp) { detectedMime = 'image/webp'; fileExt = '.webp'; }

    if (!detectedMime) {
      Logger.log('Security violation: File signature mismatch. Detected bytes: ' + [u(0), u(1), u(2), u(3)].join(','));
      return '';
    }
    if (declaredMime && declaredMime !== detectedMime) {
      Logger.log('Security violation: Declared MIME (' + declaredMime + ') does not match detected signature (' + detectedMime + ').');
      return '';
    }
    mimeType = detectedMime;

    // 4. Safe server-side randomized filename to prevent directory traversal
    var safeFileName = 'photo_' + Utilities.getUuid() + fileExt;
    var blob = Utilities.newBlob(decoded, mimeType, safeFileName);

    // ── Get or create the root folder ──
    var rootFolders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
    var rootFolder;
    if (rootFolders.hasNext()) {
      rootFolder = rootFolders.next();
    } else {
      rootFolder = DriveApp.createFolder(DRIVE_FOLDER_NAME);
    }

    // ── Get or create today's date subfolder ──
    var today = getTodayDateString();
    var dateFolders = rootFolder.getFoldersByName(today);
    var dateFolder;
    if (dateFolders.hasNext()) {
      dateFolder = dateFolders.next();
    } else {
      dateFolder = rootFolder.createFolder(today);
    }

    // ── Save file ──
    var file = dateFolder.createFile(blob);

    // ── Make viewable by anyone with the link ──
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    // Return a direct thumbnail-embeddable Google Drive URL
    return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1000';
  } catch (err) {
    Logger.log('savePhotoToDrive error: ' + err.toString());
    return '';
  }
}

// ═══════════════════════════════════════════════════════════
//  UTILITY FUNCTIONS
// ═══════════════════════════════════════════════════════════

/**
 * Open a named sheet from the configured spreadsheet.
 */
function getSheet(name) {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    setupSheets();
    sheet = ss.getSheetByName(name);
  }
  return sheet;
}

/**
 * Safe helper to resolve the spreadsheet/script timezone.
 */
function getScriptTz() {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    if (ss && typeof ss.getSpreadsheetTimeZone === 'function') {
      var ssTz = ss.getSpreadsheetTimeZone();
      if (ssTz) return ssTz;
    }
  } catch (e) {}
  try {
    if (typeof Session !== 'undefined' && Session && typeof Session.getScriptTimeZone === 'function') {
      var sTz = Session.getScriptTimeZone();
      if (sTz) return sTz;
    }
  } catch (e) {}
  return 'UTC';
}

/**
 * Format a Date object consistently in the script/spreadsheet timezone.
 */
function formatDateInScriptTz(d, pattern) {
  var dt = d instanceof Date ? d : new Date(d);
  if (isNaN(dt.getTime())) return '';
  try {
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function') {
      return Utilities.formatDate(dt, getScriptTz(), pattern);
    }
  } catch (e) {}
  var yyyy = dt.getFullYear();
  var mm = ('0' + (dt.getMonth() + 1)).slice(-2);
  var dd = ('0' + dt.getDate()).slice(-2);
  var hh = ('0' + dt.getHours()).slice(-2);
  var min = ('0' + dt.getMinutes()).slice(-2);
  var sec = ('0' + dt.getSeconds()).slice(-2);
  if (pattern === 'yyyy-MM-dd') return yyyy + '-' + mm + '-' + dd;
  if (pattern === 'HH:mm') return hh + ':' + min;
  if (pattern === 'HH:mm:ss') return hh + ':' + min + ':' + sec;
  var h12 = dt.getHours() % 12 || 12;
  var ampm = dt.getHours() >= 12 ? 'PM' : 'AM';
  return ('0' + h12).slice(-2) + ':' + min + ' ' + ampm;
}

/**
 * Generate the next sequential ID for a sheet.
 * Scans all existing IDs matching the given prefix so deleted rows,
 * blank rows, or mixed prefixes (e.g., STU001 alongside EMP001) never cause NaN.
 *
 * Example output: EMP003, ATT00042, LR00007
 */
function getNextId(sheet, prefix) {
  var defaultPad = (prefix === 'EMP' || prefix === 'CAT' || prefix === 'BR') ? 3 :
                   (prefix === 'AST' || prefix === 'ASGN' || prefix === 'TSK') ? 4 : 5;
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) {
    return prefix + padNumber(1, defaultPad);
  }

  var colValues = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  var escapedPrefix = String(prefix).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  var re = new RegExp('^' + escapedPrefix + '(\\d+)$', 'i');
  var maxNum = 0;
  var maxPad = defaultPad;

  for (var i = 0; i < colValues.length; i++) {
    var cellStr = String(colValues[i][0] || '').trim();
    var m = cellStr.match(re);
    if (m) {
      var n = parseInt(m[1], 10);
      if (!isNaN(n) && n > maxNum) {
        maxNum = n;
      }
      if (m[1].length > maxPad) {
        maxPad = m[1].length;
      }
    }
  }

  return prefix + padNumber(maxNum + 1, maxPad);
}

/**
 * Pad a number with leading zeros to reach the given length.
 */
function padNumber(num, length) {
  var s = num.toString();
  while (s.length < length) s = '0' + s;
  return s;
}

/**
 * Search a column for a value (null-safe, trimmed, case-insensitive) and return the 1-based row index, or -1.
 */
function findRowIndex(sheet, colIndex, value) {
  var target = String(value === undefined || value === null ? '' : value).trim().toUpperCase();
  if (!target) return -1;
  var data = sheet.getDataRange().getValues();
  for (var r = 1; r < data.length; r++) { // skip header
    var cell = data[r][colIndex - 1];
    if (cell !== undefined && cell !== null && String(cell).trim().toUpperCase() === target) {
      return r + 1; // 1-based
    }
  }
  return -1;
}

/**
 * Convert all non-empty sheet rows to an array of objects keyed by header names.
 * Preserves full ISO timestamps for timestamp/audit columns and formats clock/date cells cleanly.
 */
function sheetDataToObjects(sheet) {
  var data = sheet.getDataRange().getValues();
  if (data.length <= 1) return []; // only header or empty

  var headers = data[0];
  var result = [];
  for (var r = 1; r < data.length; r++) {
    var isBlankRow = true;
    for (var b = 0; b < headers.length; b++) {
      var bVal = data[r][b];
      if (bVal !== '' && bVal !== null && bVal !== undefined) {
        isBlankRow = false;
        break;
      }
    }
    if (isBlankRow) continue;

    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      var headerKey = String(headers[c] || '').trim();
      if (!headerKey) continue;
      var val = data[r][c];
      if (val instanceof Date) {
        var hName = headerKey.toLowerCase();
        if (
          hName === 'timestamp' ||
          hName.indexOf('servertime') !== -1 ||
          hName.indexOf('gpstime') !== -1 ||
          hName === 'requestedat' ||
          hName === 'respondedat'
        ) {
          val = val.toISOString();
        } else if (hName.indexOf('time') !== -1) {
          val = formatDateInScriptTz(val, 'hh:mm a');
        } else {
          val = formatDateInScriptTz(val, 'yyyy-MM-dd');
        }
      }
      obj[headerKey] = val;
    }
    result.push(obj);
  }
  return result;
}

/**
 * Today's date as yyyy-MM-dd in the spreadsheet/script timezone.
 */
function getTodayDateString() {
  return formatDateInScriptTz(new Date(), 'yyyy-MM-dd');
}

/**
 * Current time as HH:mm:ss in the spreadsheet/script timezone.
 */
function getCurrentTimeString() {
  return formatDateInScriptTz(new Date(), 'HH:mm:ss');
}

/**
 * Safely parse any date value into "yyyy-MM-dd" consistently in the spreadsheet/script timezone.
 */
function normalizeDateString(d) {
  if (!d) return '';
  if (d instanceof Date) {
    return formatDateInScriptTz(d, 'yyyy-MM-dd');
  }
  var s = String(d).trim();
  if (s.indexOf('T') !== -1) return s.split('T')[0];
  return s;
}

/**
 * Parse any time representation (Date, 24-hr, 12-hr AM/PM) into total minutes from midnight.
 */
function parseTimeToMinutes(timeVal) {
  if (!timeVal) return null;
  if (timeVal instanceof Date) {
    var tzParts = formatDateInScriptTz(timeVal, 'HH:mm').split(':');
    var tzH = parseInt(tzParts[0], 10);
    var tzM = parseInt(tzParts[1], 10);
    return (!isNaN(tzH) && !isNaN(tzM)) ? (tzH * 60 + tzM) : null;
  }
  var s = String(timeVal).trim();
  if (s.indexOf('T') !== -1 && s.indexOf('Z') !== -1) {
    var d = new Date(s);
    if (!isNaN(d.getTime())) {
      var isoParts = formatDateInScriptTz(d, 'HH:mm').split(':');
      var isoH = parseInt(isoParts[0], 10);
      var isoM = parseInt(isoParts[1], 10);
      return (!isNaN(isoH) && !isNaN(isoM)) ? (isoH * 60 + isoM) : null;
    }
  }
  var isPM = /pm/i.test(s);
  var isAM = /am/i.test(s);
  var clean = s.replace(/[^0-9:]/g, '');
  var parts = clean.split(':');
  if (parts.length < 2) return null;
  var h = parseInt(parts[0], 10);
  var m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m)) return null;

  if (isPM && h < 12) h += 12;
  if (isAM && h === 12) h = 0;

  return h * 60 + m;
}

/**
 * Calculate accurate working hours between check-in and check-out.
 * Robust against 12-hr AM/PM strings, 24-hr strings, Date objects, and midnight wrap.
 * Returns a string like "8.50" or "0.15".
 */
function calculateTotalHours(startTime, endTime) {
  var startMins = parseTimeToMinutes(startTime);
  var endMins = parseTimeToMinutes(endTime);
  if (startMins === null || endMins === null) return '0.00';
  var diff = endMins - startMins;
  if (diff < 0) diff += 1440; // handle overnight shifts
  return (diff / 60).toFixed(2);
}

/**
 * Read CompanyCalendar event map + configured weekly off days from the target spreadsheet.
 */
function getCompanyCalendarLookupServer() {
  var weekendDays = [0, 6];
  try {
    var settingsObj = getSettingsObject();
    if (settingsObj && settingsObj.calendarWeekendDays) {
      var parsed = JSON.parse(settingsObj.calendarWeekendDays);
      if (Array.isArray(parsed)) weekendDays = parsed;
    }
  } catch (e) {}

  var calMap = {};
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var calSheet = ss.getSheetByName('CompanyCalendar');
    if (calSheet && calSheet.getLastRow() > 1) {
      var calRows = sheetDataToObjects(calSheet);
      calRows.forEach(function (ev) {
        var dStr = normalizeDateString(ev.date);
        if (dStr) {
          calMap[dStr] = {
            id: String(ev.id || ''),
            date: dStr,
            type: String(ev.type || '').toLowerCase(),
            title: String(ev.title || ''),
            notes: String(ev.notes || '')
          };
        }
      });
    }
  } catch (e) {}

  return { weekendDays: weekendDays, calMap: calMap };
}

/**
 * Determine if a given YYYY-MM-DD date is a required company working day.
 */
function getCompanyDayStatusServer(dateStr) {
  var norm = normalizeDateString(dateStr);
  var lookup = getCompanyCalendarLookupServer();
  var ev = lookup.calMap[norm] || null;
  if (ev) {
    if (ev.type === 'holiday') return { isWorkingDay: false, event: ev };
    if (ev.type === 'working' || ev.type === 'half_day') return { isWorkingDay: true, event: ev };
  }
  var parts = String(norm).split('-').map(Number);
  if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
    var dow = new Date(parts[0], parts[1] - 1, parts[2]).getDay();
    return { isWorkingDay: lookup.weekendDays.indexOf(dow) === -1, event: ev };
  }
  return { isWorkingDay: true, event: ev };
}

/**
 * Count working days in a given month, accounting for CompanyCalendar
 * marked holidays (excluded) and working-day overrides (included).
 */
function countWorkingDays(year, month) {
  var lookup = getCompanyCalendarLookupServer();
  var weekendDays = lookup.weekendDays;
  var calMap = lookup.calMap;

  var count = 0;
  var daysInMonth = new Date(year, month, 0).getDate(); // month is 1-based here
  var moPad = String(month).length < 2 ? '0' + month : String(month);
  for (var d = 1; d <= daysInMonth; d++) {
    var dPad = String(d).length < 2 ? '0' + d : String(d);
    var dateStr = year + '-' + moPad + '-' + dPad;
    var mark = calMap[dateStr];
    var markType = mark ? mark.type : '';
    if (markType === 'holiday') continue;
    if (markType === 'working' || markType === 'half_day') {
      count++;
      continue;
    }
    var dow = new Date(year, month - 1, d).getDay();
    if (weekendDays.indexOf(dow) === -1) count++;
  }
  return count;
}

/**
 * Read the Settings sheet into a simple key→value object.
 */
function getSettingsObject() {
  var sheet = getSheet('Settings');
  var data = sheet.getDataRange().getValues();
  var obj = {};
  for (var r = 1; r < data.length; r++) {
    var keyStr = String(data[r][0] || '').trim();
    if (!keyStr) continue;
    var val = data[r][1];
    if (val instanceof Date) {
      val = formatDateInScriptTz(val, 'HH:mm');
    }
    obj[keyStr] = val;
  }
  return obj;
}

function parseStrictBooleanServer(val) {
  return val === true || String(val).trim().toLowerCase() === 'true';
}

function isValidMaxDailyLoginsInputServer(val) {
  if (val === undefined || val === null || String(val).trim() === '') return true;
  var rawStr = String(val).trim();
  if (!/^\d+$/.test(rawStr)) return false;
  var n = parseInt(rawStr, 10);
  return n === 0 || (n >= 2 && n <= 20);
}

function parseMaxDailyLoginsServer(val) {
  if (val === undefined || val === null || String(val).trim() === '') return 0;
  var n = parseInt(String(val).trim(), 10);
  if (isNaN(n) || n < 2) return 0;
  if (n > 20) return 20;
  return n;
}

function resolveEmployeeMaxDailyLoginsServer(empObj) {
  if (empObj && empObj.maxDailyLogins !== undefined && empObj.maxDailyLogins !== null && String(empObj.maxDailyLogins).trim() !== '') {
    return parseMaxDailyLoginsServer(empObj.maxDailyLogins);
  }
  return 0;
}

function resolveEmployeeAllowMultipleLoginServer(empObj, empId) {
  var idUpper = String((empObj && empObj.id) || empId || '').trim().toUpperCase();
  if (empObj && empObj.allowMultipleLogin !== undefined && empObj.allowMultipleLogin !== null && String(empObj.allowMultipleLogin).trim() !== '') {
    return parseStrictBooleanServer(empObj.allowMultipleLogin);
  }
  return idUpper === 'EMP001';
}

/**
 * Remove the password field from an employee object and normalize fields.
 */
function stripPassword(emp) {
  var copy = {};
  for (var key in emp) {
    if (key !== 'password') {
      copy[key] = emp[key];
    }
  }
  if (copy.id === 'EMP001') {
    copy.role = 'superadmin';
  }
  copy.workMode = copy.workMode || 'onsite';
  copy.leaderId = String(copy.leaderId || '').trim();
  copy.allowMultipleLogin = resolveEmployeeAllowMultipleLoginServer(copy, copy.id);
  copy.maxDailyLogins = resolveEmployeeMaxDailyLoginsServer(copy);
  return copy;
}

// ═══════════════════════════════════════════════════════════
//  TEAM SCOPE & REPORTING LEADER HELPERS
// ═══════════════════════════════════════════════════════════

function getDefaultRoleDataScopeServer(roleId) {
  var clean = String(roleId || '').toLowerCase().replace(/[\s_-]+/g, '');
  if (clean === 'superadmin' || clean === 'admin' || clean === 'administrator') return 'all';
  var tier = getRoleTier(clean);
  if (tier <= 2) return 'all';
  if (tier >= 8 || clean === 'trainee' || clean === 'student') return 'self';
  // All non-admin leadership tiers (Team Head, Manager, Branch Head, Team Lead, Instructor) default to strict team scope
  return 'team';
}

function normalizeRoleDataScopeServer(rawScope, roleId) {
  var cleanRole = String(roleId || '').toLowerCase().replace(/[\s_-]+/g, '');
  var tier = getRoleTier(cleanRole);
  if (cleanRole === 'superadmin' || cleanRole === 'admin' || cleanRole === 'administrator' || tier <= 2) return 'all';
  if (tier >= 8 || cleanRole === 'trainee' || cleanRole === 'student') return 'self';
  var s = String(rawScope || '').trim().toLowerCase();
  if (s === 'team' || s === 'self') return s;
  // Non-admin leaders default strictly to 'team' scope to prevent cross-team IDOR
  return 'team';
}

function getRoleDataScopeServer(roleId) {
  var cleanRole = String(roleId || '').toLowerCase().replace(/[\s_-]+/g, '');
  if (!cleanRole) return 'self';
  var tier = getRoleTier(cleanRole);
  if (cleanRole === 'superadmin' || cleanRole === 'admin' || cleanRole === 'administrator' || tier <= 2) return 'all';
  if (tier >= 8 || cleanRole === 'trainee' || cleanRole === 'student') return 'self';
  try {
    var sheet = getSheet('Roles');
    if (sheet && sheet.getLastRow() > 1) {
      ensureRoleColumns(sheet);
      var rows = sheetDataToObjects(sheet);
      for (var i = 0; i < rows.length; i++) {
        var rowRole = String(rows[i].roleId || '').toLowerCase().replace(/[\s_-]+/g, '');
        if (rowRole === cleanRole) {
          return normalizeRoleDataScopeServer(rows[i].dataScope, cleanRole);
        }
      }
    }
  } catch (e) {}
  return getDefaultRoleDataScopeServer(cleanRole);
}

/**
 * Resolve authoritative data scope from verified session (`data._auth`).
 * Returns { isScoped: boolean, scopeType: 'all'|'team'|'self', callerId: string, allowedMap: Object|null }.
 * - Admin / Super Admin (Tier 1-2): scopeType = 'all', isScoped = false
 * - All Non-Admin Leaders (Tier 3-7): scopeType = 'team', isScoped = true, allowedMap = self + direct reports
 * - Employees / Trainees (Tier 8+): scopeType = 'self', isScoped = true, allowedMap = self ONLY
 */
function resolveTeamScopeServer(auth, preloadedEmployees) {
  if (!auth || !auth.userId) {
    return { isScoped: true, scopeType: 'self', callerId: '', allowedMap: {} };
  }
  var callerId = String(auth.userId || '').trim().toUpperCase();
  var callerRole = String(auth.role || '').toLowerCase().replace(/[\s_-]+/g, '');
  var callerTier = getRoleTier(callerRole);
  if (callerId === 'EMP001' || callerRole === 'superadmin' || callerRole === 'admin' || callerRole === 'administrator' || callerTier <= 2) {
    return { isScoped: false, scopeType: 'all', callerId: callerId, allowedMap: null };
  }

  var scope = getRoleDataScopeServer(callerRole);
  if (scope === 'self' || callerTier >= 8) {
    var selfMap = {};
    selfMap[callerId] = true;
    return { isScoped: true, scopeType: 'self', callerId: callerId, allowedMap: selfMap };
  }

  var emps = Array.isArray(preloadedEmployees) ? preloadedEmployees : sheetDataToObjects(getSheet('Employees'));
  var allowedMap = {};
  allowedMap[callerId] = true;
  emps.forEach(function (e) {
    var empLeader = String(e.leaderId || '').trim().toUpperCase();
    var empId = String(e.id || '').trim().toUpperCase();
    if (empId && empLeader === callerId) {
      allowedMap[empId] = true;
    }
  });
  return { isScoped: true, scopeType: 'team', callerId: callerId, allowedMap: allowedMap };
}

/**
 * Authoritative object-level helper: returns true iff caller's resolved scope
 * permits accessing records belonging to targetEmpId.
 */
function canAccessEmployeeRecordServer(scope, targetEmpId) {
  if (!scope) return false;
  if (!scope.isScoped) return true;
  var cleanTarget = String(targetEmpId || '').trim().toUpperCase();
  if (!cleanTarget || !scope.allowedMap) return false;
  return Boolean(scope.allowedMap[cleanTarget]);
}

/**
 * Prevent circular reporting chains (e.g. A -> B -> A or A -> A).
 */
function wouldCreateLeaderCycleServer(empId, candidateLeaderId, employees) {
  var target = String(empId || '').trim().toUpperCase();
  var next = String(candidateLeaderId || '').trim().toUpperCase();
  if (!next) return false;
  if (target === next) return true;
  var leaderLookup = {};
  (employees || []).forEach(function (e) {
    var id = String(e.id || '').trim().toUpperCase();
    if (id) leaderLookup[id] = String(e.leaderId || '').trim().toUpperCase();
  });
  var visited = {};
  visited[target] = true;
  var cursor = next;
  while (cursor) {
    if (visited[cursor]) return true;
    visited[cursor] = true;
    cursor = leaderLookup[cursor] || '';
  }
  return false;
}

// ═══════════════════════════════════════════════════════════
//  ROLES & PERMISSIONS MANAGEMENT
// ═══════════════════════════════════════════════════════════

function normalizeRoleIconName(rawIcon, roleId) {
  var defaultMap = {
    superadmin: 'crown',
    admin: 'shield',
    teamhead: 'users',
    teammanager: 'bar-chart',
    branchhead: 'building',
    teamlead: 'target',
    instructor: 'book-open',
    trainee: 'graduation-cap'
  };
  var cleanId = String(roleId || '').toLowerCase().replace(/[\s_-]+/g, '');
  if (!rawIcon) return defaultMap[cleanId] || 'briefcase';
  var s = String(rawIcon).trim();
  var emojiMap = {
    '👑': 'crown',
    '🛡️': 'shield',
    '🛡': 'shield',
    '👥': 'users',
    '📊': 'bar-chart',
    '🏢': 'building',
    '🎯': 'target',
    '📖': 'book-open',
    '🎓': 'graduation-cap',
    '💼': 'briefcase'
  };
  if (emojiMap[s]) return emojiMap[s];
  if (/^[a-z0-9-]+$/i.test(s)) return s.toLowerCase();
  return defaultMap[cleanId] || 'briefcase';
}

function ensureRoleColumns(sheet) {
  if (!sheet || sheet.getLastColumn() <= 0) return;
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  if (headers.indexOf('icon') === -1) {
    sheet.getRange(1, sheet.getLastColumn() + 1).setValue('icon').setFontWeight('bold');
  }
  if (headers.indexOf('color') === -1) {
    sheet.getRange(1, sheet.getLastColumn() + 1).setValue('color').setFontWeight('bold');
  }
  if (headers.indexOf('dataScope') === -1) {
    sheet.getRange(1, sheet.getLastColumn() + 1).setValue('dataScope').setFontWeight('bold');
  }
}

/**
 * Get all configured roles and their permissions.
 */
function handleGetRoles() {
  var sheet = getSheet('Roles');
  if (!sheet) {
    return jsonResponse(true, [], 'No roles sheet found.');
  }
  ensureRoleColumns(sheet);
  var rows = sheetDataToObjects(sheet);
  rows.forEach(function(r) {
    if (typeof r.permissions === 'string') {
      try {
        r.permissions = JSON.parse(r.permissions);
      } catch (e) {
        r.permissions = [];
      }
    }
    r.icon = normalizeRoleIconName(r.icon, r.roleId);
    r.color = r.color || '#6D28D9';
    r.dataScope = normalizeRoleDataScopeServer(r.dataScope, r.roleId);
  });
  // Sort by hierarchy ascending (1: Super Admin down to 8: Trainee)
  rows.sort(function(a, b) { return (Number(a.hierarchy) || 99) - (Number(b.hierarchy) || 99); });
  return jsonResponse(true, rows, 'Roles retrieved.');
}

/**
 * Create a new custom role.
 */
function handleCreateRole(data) {
  if (!data.roleName) {
    return jsonResponse(false, null, 'Role Name is required.');
  }

  var callerAuth = data._auth || {};
  var callerRole = callerAuth.role || '';
  var callerTier = getRoleTier(callerRole);
  var callerIsSuperAdmin = (callerRole === 'superadmin') || (callerAuth.userId === 'EMP001');
  var rawHierarchy = data.hierarchy !== undefined ? data.hierarchy : data.tier;
  var targetHierarchy = Number(rawHierarchy) || 8;

  if (callerTier && targetHierarchy <= callerTier && !callerIsSuperAdmin) {
    return jsonResponse(false, null, 'Hierarchy violation: You cannot create a role at or above your level.');
  }
  if (targetHierarchy < 2) {
    return jsonResponse(false, null, 'Tier 1 is reserved exclusively for Super Admin.');
  }

  var roleId = (data.roleId || data.roleName).toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!roleId) return jsonResponse(false, null, 'Invalid role identifier.');

  var sheet = getSheet('Roles');
  ensureRoleColumns(sheet);
  var existingIdx = findRowIndex(sheet, 1, roleId);
  if (existingIdx !== -1) {
    return jsonResponse(false, null, 'A role with identifier "' + roleId + '" already exists.');
  }

  var iconVal = normalizeRoleIconName(data.icon, roleId);
  var colorVal = data.color || '#6D28D9';
  var scopeVal = normalizeRoleDataScopeServer(data.dataScope, roleId);
  var permsArr = Array.isArray(data.permissions) ? data.permissions : ['dashboard', 'task_management'];

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var newRow = [];
  for (var c = 0; c < headers.length; c++) {
    var h = headers[c];
    if (h === 'roleId') newRow.push(roleId);
    else if (h === 'roleName') newRow.push(data.roleName.trim());
    else if (h === 'hierarchy') newRow.push(targetHierarchy);
    else if (h === 'permissions') newRow.push(JSON.stringify(permsArr));
    else if (h === 'description') newRow.push(data.description || '');
    else if (h === 'icon') newRow.push(iconVal);
    else if (h === 'color') newRow.push(colorVal);
    else if (h === 'dataScope') newRow.push(scopeVal);
    else newRow.push('');
  }
  sheet.appendRow(sanitizeSheetRow(newRow));

  return jsonResponse(true, {
    roleId: roleId,
    roleName: data.roleName.trim(),
    hierarchy: targetHierarchy,
    permissions: permsArr,
    description: data.description || '',
    icon: iconVal,
    color: colorVal,
    dataScope: scopeVal
  }, 'Role created successfully.');
}

/**
 * Update an existing role's name, hierarchy, icon, color, dataScope, or description.
 */
function handleUpdateRole(data) {
  if (!data.roleId) return jsonResponse(false, null, 'roleId is required.');
  if (data.roleId === 'superadmin') {
    return jsonResponse(false, null, 'Super Admin role cannot be modified.');
  }

  var callerAuth = data._auth || {};
  var callerRole = callerAuth.role || '';
  var callerTier = getRoleTier(callerRole);
  var currentTier = getRoleTier(data.roleId);
  var callerIsSuperAdmin = (callerRole === 'superadmin') || (callerAuth.userId === 'EMP001');

  if (callerTier && currentTier <= callerTier && !callerIsSuperAdmin) {
    return jsonResponse(false, null, 'Hierarchy violation: You cannot edit a role at or above your level.');
  }

  var sheet = getSheet('Roles');
  ensureRoleColumns(sheet);
  var rowIdx = findRowIndex(sheet, 1, data.roleId);
  if (rowIdx === -1) return jsonResponse(false, null, 'Role not found.');

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var nameCol = headers.indexOf('roleName') + 1;
  var hCol = headers.indexOf('hierarchy') + 1;
  var descCol = headers.indexOf('description') + 1;
  var iconCol = headers.indexOf('icon') + 1;
  var colorCol = headers.indexOf('color') + 1;
  var scopeCol = headers.indexOf('dataScope') + 1;

  if (data.roleName && nameCol > 0) {
    sheet.getRange(rowIdx, nameCol).setValue(sanitizeSheetCell(data.roleName.trim()));
  }
  var nextHierarchyRaw = data.hierarchy !== undefined ? data.hierarchy : data.tier;
  if (nextHierarchyRaw !== undefined && nextHierarchyRaw !== '' && hCol > 0) {
    var newH = Number(nextHierarchyRaw);
    if (!isNaN(newH) && (!callerTier || newH > callerTier || callerIsSuperAdmin)) {
      sheet.getRange(rowIdx, hCol).setValue(newH);
    }
  }
  if (data.description !== undefined && descCol > 0) {
    sheet.getRange(rowIdx, descCol).setValue(sanitizeSheetCell(String(data.description).trim()));
  }
  if (data.icon !== undefined && iconCol > 0) {
    sheet.getRange(rowIdx, iconCol).setValue(sanitizeSheetCell(normalizeRoleIconName(data.icon, data.roleId)));
  }
  if (data.color !== undefined && colorCol > 0) {
    sheet.getRange(rowIdx, colorCol).setValue(sanitizeSheetCell(data.color || '#6D28D9'));
  }
  var resolvedScope = data.dataScope !== undefined
    ? normalizeRoleDataScopeServer(data.dataScope, data.roleId)
    : undefined;
  if (resolvedScope !== undefined && scopeCol > 0) {
    sheet.getRange(rowIdx, scopeCol).setValue(resolvedScope);
  }

  return jsonResponse(true, {
    roleId: data.roleId,
    roleName: data.roleName,
    hierarchy: nextHierarchyRaw !== undefined ? Number(nextHierarchyRaw) : undefined,
    icon: data.icon,
    color: data.color || '#6D28D9',
    description: data.description,
    dataScope: resolvedScope
  }, 'Role updated successfully.');
}

/**
 * Delete a custom role and reassign any affected users to 'trainee'.
 */
function handleDeleteRole(data) {
  if (!data.roleId) return jsonResponse(false, null, 'roleId is required.');
  var targetId = String(data.roleId || '').trim();
  var targetClean = targetId.toLowerCase().replace(/[\s_-]+/g, '');
  if (targetClean === 'superadmin') {
    return jsonResponse(false, null, 'Super Admin (Tier 1) is a fixed master role and cannot be deleted.');
  }

  var callerAuth = data._auth || {};
  var callerRole = callerAuth.role || '';
  var callerTier = getRoleTier(callerRole);
  var roleTier = getRoleTier(data.roleId);
  var callerIsSuperAdmin = (callerRole === 'superadmin') || (callerAuth.userId === 'EMP001');

  if (callerTier && roleTier <= callerTier && !callerIsSuperAdmin) {
    return jsonResponse(false, null, 'Hierarchy violation: You cannot delete a role at or above your level.');
  }

  var sheet = getSheet('Roles');
  var rowIdx = -1;
  var dataRows = sheet.getDataRange().getValues();
  for (var r = 1; r < dataRows.length; r++) {
    var rawCell = String(dataRows[r][0] || '').trim();
    var cleanCell = rawCell.toLowerCase().replace(/[\s_-]+/g, '');
    if (rawCell === targetId || cleanCell === targetClean) {
      rowIdx = r + 1;
      break;
    }
  }

  if (rowIdx !== -1) {
    sheet.deleteRow(rowIdx);
  }

  // Reassign any employees holding the deleted role back to 'trainee'
  try {
    var empSheet = getSheet('Employees');
    if (empSheet && empSheet.getLastRow() > 1) {
      var empData = empSheet.getDataRange().getValues();
      var empHeaders = empData[0];
      var roleCol = empHeaders.indexOf('role');
      var idCol = empHeaders.indexOf('id');
      if (roleCol !== -1) {
        for (var er = 1; er < empData.length; er++) {
          var empIdVal = idCol !== -1 ? String(empData[er][idCol]) : '';
          if (empIdVal === 'EMP001') continue;
          var empRoleClean = String(empData[er][roleCol] || '').toLowerCase().replace(/[\s_-]+/g, '');
          if (empRoleClean === targetClean) {
            empSheet.getRange(er + 1, roleCol + 1).setValue('trainee');
          }
        }
      }
    }
  } catch (e) {}

  return jsonResponse(true, { roleId: data.roleId }, 'Role deleted successfully.');
}

function getRoleTier(role) {
  if (!role) return 99;
  var clean = String(role).toLowerCase().replace(/[\s_-]+/g, '');
  if (clean === 'student') return 8;
  if (ROLE_TIERS[clean] !== undefined) return ROLE_TIERS[clean];
  if (clean.indexOf('super') !== -1) return 1;
  if (clean.indexOf('manager') !== -1) return 4;
  if (clean.indexOf('branch') !== -1) return 5;
  if (clean.indexOf('head') !== -1) return 3;
  if (clean.indexOf('lead') !== -1) return 6;
  if (clean.indexOf('instruct') !== -1) return 7;
  if (clean.indexOf('admin') !== -1) return 2;
  return 8;
}

/**
 * Update permission module array and dataScope for a specific role.
 */
function handleUpdateRolePermissions(data) {
  if (!data.roleId || !Array.isArray(data.permissions)) {
    return jsonResponse(false, null, 'roleId and permissions array are required.');
  }
  if (data.roleId === 'superadmin') {
    return forbiddenResponse('Super Admin permissions are fixed and cannot be modified.');
  }

  var callerAuth = data._auth || {};
  var callerRole = String(callerAuth.role || '').trim();
  var callerIsSuperAdmin = (callerRole.toLowerCase().replace(/[\s_-]+/g, '') === 'superadmin') || (String(callerAuth.userId || '').toUpperCase() === 'EMP001');

  var sheet = getSheet('Roles');
  ensureRoleColumns(sheet);
  var rowIdx = findRowIndex(sheet, 1, data.roleId); // col 1 = roleId
  if (rowIdx === -1) {
    return notFoundResponse('Role not found.');
  }

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var permCol = headers.indexOf('permissions') + 1;
  var scopeCol = headers.indexOf('dataScope') + 1;

  if (callerRole && !callerIsSuperAdmin) {
    var callerTier = getRoleTier(callerRole);
    var targetTier = getRoleTier(data.roleId);
    if (callerTier && targetTier <= callerTier) {
      return forbiddenResponse('Hierarchy violation: You cannot modify permissions for roles at or above your level.');
    }

    var callerRow = findRowIndex(sheet, 1, callerRole);
    if (callerRow !== -1) {
      var rawPerms = sheet.getRange(callerRow, permCol).getValue();
      try {
        var callerPerms = JSON.parse(rawPerms);
        if (Array.isArray(callerPerms)) {
          var hasSysConfig = callerPerms.indexOf('system_configuration') !== -1;
          var callerClean = String(callerRole || '').toLowerCase().replace(/[\s_-]+/g, '');
          var isAdminDelegator = (callerClean === 'admin' || callerTier === 2) && callerPerms.indexOf('calendar_management') !== -1;

          // Check whether the only change is toggling calendar_management (allowed for Admin delegators)
          var isCalendarOnlyToggle = false;
          if (!hasSysConfig && isAdminDelegator && data.dataScope === undefined) {
            var existingTargetPerms = [];
            try {
              var parsedTarget = JSON.parse(sheet.getRange(rowIdx, permCol).getValue());
              if (Array.isArray(parsedTarget)) existingTargetPerms = parsedTarget;
            } catch (te) {}
            var prevWithoutCal = existingTargetPerms.filter(function (p) { return p !== 'calendar_management'; }).sort().join(',');
            var nextWithoutCal = data.permissions.filter(function (p) { return p !== 'calendar_management'; }).sort().join(',');
            isCalendarOnlyToggle = (prevWithoutCal === nextWithoutCal);
          }

          if (!hasSysConfig && !isCalendarOnlyToggle) {
            return forbiddenResponse('Access Denied: Your role does not have System Configuration permission.');
          }
          if (!isCalendarOnlyToggle) {
            for (var i = 0; i < data.permissions.length; i++) {
              if (callerPerms.indexOf(data.permissions[i]) === -1) {
                return forbiddenResponse('Permission ceiling violation: You cannot grant "' + data.permissions[i] + '" because your own role does not have this permission.');
              }
            }
          }
        }
      } catch (e) {}
    }
  }

  sheet.getRange(rowIdx, permCol).setValue(JSON.stringify(data.permissions));

  var resolvedScope = data.dataScope !== undefined
    ? normalizeRoleDataScopeServer(data.dataScope, data.roleId)
    : undefined;
  if (resolvedScope !== undefined && scopeCol > 0) {
    sheet.getRange(rowIdx, scopeCol).setValue(resolvedScope);
  }

  return jsonResponse(true, {
    roleId: data.roleId,
    permissions: data.permissions,
    dataScope: resolvedScope
  }, 'Role permissions updated successfully.');
}

/**
 * Assign / change role for a specific employee.
 */
function handleAssignUserRole(data) {
  var empId = data.userId || data.empId;
  var role = data.roleId || data.role;
  if (!empId || !role) {
    return jsonResponse(false, null, 'userId and role are required.');
  }
  if (String(empId).trim().toUpperCase() === 'EMP001' && String(role).toLowerCase().replace(/[\s_-]+/g, '') !== 'superadmin') {
    return forbiddenResponse('The primary administrator must remain Super Admin.');
  }

  var callerAuth = data._auth || {};
  var callerRole = String(callerAuth.role || '').trim();
  var callerTier = getRoleTier(callerRole);
  var targetRoleTier = getRoleTier(role);
  var callerIsSuperAdmin = (callerRole.toLowerCase().replace(/[\s_-]+/g, '') === 'superadmin') || (String(callerAuth.userId || '').toUpperCase() === 'EMP001');

  if (callerTier && targetRoleTier <= callerTier && !callerIsSuperAdmin) {
    return forbiddenResponse('Hierarchy violation: You cannot assign users to a role at or above your level.');
  }

  var sheet = getSheet('Employees');
  var allEmps = sheetDataToObjects(sheet);
  var scope = resolveTeamScopeServer(callerAuth, allEmps);
  if (!canAccessEmployeeRecordServer(scope, empId)) {
    return notFoundResponse('User not found.');
  }

  var rowIdx = findRowIndex(sheet, 1, empId);
  if (rowIdx === -1) {
    return notFoundResponse('User not found.');
  }

  if (!callerIsSuperAdmin) {
    for (var ei = 0; ei < allEmps.length; ei++) {
      if (String(allEmps[ei].id || '').trim().toUpperCase() === String(empId).trim().toUpperCase()) {
        if (getRoleTier(allEmps[ei].role) <= callerTier) {
          return forbiddenResponse('Hierarchy violation: You cannot change the role of a user at or above your level.');
        }
        break;
      }
    }
  }

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var roleCol = headers.indexOf('role') + 1;
  sheet.getRange(rowIdx, roleCol).setValue(sanitizeSheetCell(role));

  return jsonResponse(true, { id: empId, role: role }, 'User role updated successfully.');
}

// ═══════════════════════════════════════════════════════════
//  BRANCH MANAGEMENT
// ═══════════════════════════════════════════════════════════

/**
 * Get all configured branches.
 */
function handleGetBranches() {
  var sheet = getSheet('Branches');
  if (!sheet) {
    return jsonResponse(true, [], 'No branches sheet found.');
  }
  var rows = sheetDataToObjects(sheet);
  return jsonResponse(true, rows, 'Branches retrieved.');
}

/**
 * Add a new branch.
 */
function handleAddBranch(data) {
  var branchName = String(data.name || data.branchName || '').trim();
  var branchCode = String(data.code || data.branchCode || '').trim().toUpperCase();
  var branchStatus = String(data.status || 'active').trim().toLowerCase();
  if (branchStatus !== 'active' && branchStatus !== 'inactive') branchStatus = 'active';
  if (!branchName) {
    return jsonResponse(false, null, 'Branch name is required.');
  }

  var sheet = getSheet('Branches');
  var newId = getNextId(sheet, 'BR');
  var createdAt = getTodayDateString();
  var row = [
    newId,
    branchName,
    branchCode,
    branchStatus,
    createdAt
  ];
  sheet.appendRow(sanitizeSheetRow(row));

  var branch = {
    branchId: newId,
    branchName: branchName,
    branchCode: branchCode,
    status: branchStatus,
    createdAt: createdAt
  };

  return jsonResponse(true, branch, 'Branch created successfully.');
}

/**
 * Toggle branch active / inactive status.
 */
function handleUpdateBranchStatus(data) {
  var bId = data.branchId || data.id;
  if (!bId || !data.status) {
    return jsonResponse(false, null, 'branchId and status are required.');
  }

  var sheet = getSheet('Branches');
  var rowIdx = findRowIndex(sheet, 1, bId);
  if (rowIdx === -1) {
    return jsonResponse(false, null, 'Branch not found.');
  }

  var cleanStatus = String(data.status || '').trim().toLowerCase();
  if (cleanStatus !== 'active' && cleanStatus !== 'inactive') {
    return jsonResponse(false, null, 'Branch status must be active or inactive.', 400, 'INVALID_INPUT');
  }
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var stCol = headers.indexOf('status') + 1;
  sheet.getRange(rowIdx, stCol).setValue(sanitizeSheetCell(cleanStatus));

  return jsonResponse(true, { branchId: bId, status: cleanStatus }, 'Branch status updated.');
}

/**
 * Delete a branch.
 */
function handleDeleteBranch(data) {
  var bId = data.branchId || data.id;
  if (!bId) {
    return jsonResponse(false, null, 'branchId is required.');
  }

  var sheet = getSheet('Branches');
  var rowIdx = findRowIndex(sheet, 1, bId);
  if (rowIdx === -1) {
    return jsonResponse(false, null, 'Branch not found.');
  }

  sheet.deleteRow(rowIdx);
  return jsonResponse(true, { branchId: bId }, 'Branch deleted successfully.');
}

// ═══════════════════════════════════════════════════════════
//  ASSET MANAGEMENT
// ═══════════════════════════════════════════════════════════

function getOrCreateSheetWithHeaders(sheetName, headers) {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sheet;
}

function normalizeAssetCatIcon(rawIcon) {
  if (!rawIcon) return 'package';
  var s = String(rawIcon).trim();
  var emojiToLucide = {
    '💻': 'laptop',
    '📱': 'smartphone',
    '📶': 'wifi',
    '🔑': 'key',
    '📟': 'tablet',
    '🖥️': 'monitor',
    '🖥': 'monitor',
    '🎧': 'headphones',
    '🪪': 'id-card',
    '📦': 'package'
  };
  if (emojiToLucide[s]) return emojiToLucide[s];
  if (/^[a-z0-9-]+$/i.test(s)) return s.toLowerCase();
  return 'package';
}

function handleGetAssetCategories() {
  var sheet = getOrCreateSheetWithHeaders('AssetCategories', ['categoryId', 'name', 'icon', 'description']);
  if (sheet.getLastRow() <= 1) {
    var defaultCats = [
      ['CAT001', 'Laptop', 'laptop', 'Company laptops and notebooks'],
      ['CAT002', 'Mobile Phone', 'smartphone', 'Company-issued mobile phones'],
      ['CAT003', 'SIM Card', 'wifi', 'Company SIM cards and cellular plans'],
      ['CAT004', 'Software Subscription', 'key', 'Premium software licenses (ChatGPT, Canva, Adobe, etc.)'],
      ['CAT005', 'Tablet', 'tablet', 'Company tablets and iPads'],
      ['CAT006', 'Monitor', 'monitor', 'External monitors and displays'],
      ['CAT007', 'Accessories', 'headphones', 'Keyboards, mice, headsets, adapters'],
      ['CAT008', 'ID Card / Access', 'id-card', 'Security access cards and badges'],
      ['CAT009', 'Other', 'package', 'Miscellaneous organizational assets']
    ];
    defaultCats.forEach(function(c) { sheet.appendRow(c); });
  }
  var rows = sheetDataToObjects(sheet);
  rows.forEach(function(r) {
    r.icon = normalizeAssetCatIcon(r.icon);
  });
  return jsonResponse(true, rows, 'Categories retrieved.');
}

function handleAddAssetCategory(data) {
  if (!data.name) return jsonResponse(false, null, 'Category name is required.');
  var sheet = getOrCreateSheetWithHeaders('AssetCategories', ['categoryId', 'name', 'icon', 'description']);
  var catId = data.categoryId || getNextId(sheet, 'CAT');
  var newCat = {
    categoryId: catId,
    name: data.name,
    icon: normalizeAssetCatIcon(data.icon),
    description: data.description || ''
  };
  sheet.appendRow(sanitizeSheetRow([newCat.categoryId, newCat.name, newCat.icon, newCat.description]));
  return jsonResponse(true, newCat, 'Category added.');
}

function handleUpdateAssetCategory(data) {
  if (!data.categoryId || !data.name) return jsonResponse(false, null, 'categoryId and name required.');
  var sheet = getOrCreateSheetWithHeaders('AssetCategories', ['categoryId', 'name', 'icon', 'description']);
  var rowIdx = findRowIndex(sheet, 1, data.categoryId);
  if (rowIdx === -1) return notFoundResponse('Category not found.');
  var cleanIcon = data.icon ? normalizeAssetCatIcon(data.icon) : undefined;
  sheet.getRange(rowIdx, 2).setValue(sanitizeSheetCell(data.name));
  if (cleanIcon) sheet.getRange(rowIdx, 3).setValue(sanitizeSheetCell(cleanIcon));
  if (data.description !== undefined) sheet.getRange(rowIdx, 4).setValue(sanitizeSheetCell(data.description));
  var updated = {
    categoryId: data.categoryId,
    name: data.name,
    icon: cleanIcon,
    description: data.description
  };
  return jsonResponse(true, updated, 'Category updated.');
}

function handleDeleteAssetCategory(data) {
  if (!data.categoryId) return jsonResponse(false, null, 'categoryId required.');
  var sheet = getOrCreateSheetWithHeaders('AssetCategories', ['categoryId', 'name', 'icon', 'description']);
  var rowIdx = findRowIndex(sheet, 1, data.categoryId);
  if (rowIdx === -1) return jsonResponse(false, null, 'Category not found.');
  sheet.deleteRow(rowIdx);
  return jsonResponse(true, { categoryId: data.categoryId }, 'Category deleted.');
}

function handleGetAssets(data) {
  var sheet = getOrCreateSheetWithHeaders('Assets', ['assetId', 'name', 'categoryId', 'brand', 'model', 'serialNumber', 'licenseKey', 'purchaseDate', 'purchaseCost', 'warrantyExpiry', 'status', 'notes', 'createdAt', 'createdBy', 'specifications']);
  if (sheet.getLastRow() <= 1) {
    var today = getTodayDateString();
    var defaultAssets = [
      ['AST0001', 'MacBook Pro 14"', 'CAT001', 'Apple', 'M3 Pro / 18GB / 512GB', 'C02GK9P8MD6R', '', '2026-01-15', 199900, '2027-01-15', 'assigned', 'Assigned with charger and laptop bag', today, 'EMP001', 'Apple M3 Pro chip, 18GB unified memory, 512GB SSD'],
      ['AST0002', 'iPhone 15', 'CAT002', 'Apple', '128GB Black', 'DN6L9P2MXR1', '', '2026-02-01', 79900, '2027-02-01', 'assigned', 'Company official phone for business calls', today, 'EMP001', '128GB Storage, 5G Capable'],
      ['AST0003', 'Airtel Business 5G SIM', 'CAT003', 'Airtel', 'Unlimited Calling + 100GB/mo', '+91 98765 00112', '', '2026-02-01', 999, '', 'assigned', 'Corporate postpaid SIM card', today, 'EMP001', 'Airtel Corporate Postpaid 5G Plan'],
      ['AST0004', 'ChatGPT Plus Premium', 'CAT004', 'OpenAI', 'Team / Plus License', '', 'OPENAI-TEAM-TT-2026-A49X', '2026-01-01', 2000, '2026-12-31', 'assigned', 'Assigned for curriculum & code development', today, 'EMP001', 'GPT-4o / Team Workspace Subscription'],
      ['AST0005', 'Canva Pro Enterprise', 'CAT004', 'Canva', 'Enterprise Seat', '', 'CANVA-SEAT-DESIGN-004', '2026-01-10', 4000, '2027-01-10', 'available', 'Seat available for marketing / UI team', today, 'EMP001', 'Brand Kit & Pro Templates Access'],
      ['AST0006', 'Dell UltraSharp 27" 4K', 'CAT006', 'Dell', 'U2723QE', 'CN-0Y8K2P-74261-39B', '', '2026-01-20', 48000, '2029-01-20', 'available', 'Workstation 4 display', today, 'EMP001', '27-inch 4K UHD IPS Black USB-C Hub Monitor']
    ];
    defaultAssets.forEach(function(a) { sheet.appendRow(a); });
  }
  var rows = sheetDataToObjects(sheet);
  var scope = resolveTeamScopeServer(data && data._auth);
  if (scope.isScoped) {
    var asgnSheet = getOrCreateSheetWithHeaders('AssetAssignments', ['assignmentId', 'assetId', 'empId', 'assignedDate', 'returnDate', 'status', 'notes', 'assignedBy']);
    var asgns = sheetDataToObjects(asgnSheet);
    var teamAssetIds = {};
    asgns.forEach(function (a) {
      if (String(a.status || '').toLowerCase() === 'active' && canAccessEmployeeRecordServer(scope, a.empId)) {
        teamAssetIds[String(a.assetId || '').trim()] = true;
      }
    });
    rows = rows.filter(function (asset) {
      return Boolean(teamAssetIds[String(asset.assetId || '').trim()]);
    }).map(function (asset) {
      // Minimize sensitive asset secrets/financial metadata for non-admin callers
      var safeAsset = {};
      Object.keys(asset).forEach(function (k) {
        if (k !== 'licenseKey' && k !== 'purchaseCost') {
          safeAsset[k] = asset[k];
        }
      });
      return safeAsset;
    });
  }
  return jsonResponse(true, rows, 'Assets retrieved.');
}

function handleAddAsset(data) {
  if (!data.name || !data.categoryId) return jsonResponse(false, null, 'Asset name and category required.');
  var sheet = getOrCreateSheetWithHeaders('Assets', ['assetId', 'name', 'categoryId', 'brand', 'model', 'serialNumber', 'licenseKey', 'purchaseDate', 'purchaseCost', 'warrantyExpiry', 'status', 'notes', 'createdAt', 'createdBy', 'specifications']);
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  if (headers.indexOf('specifications') === -1) {
    var nextCol = sheet.getLastColumn() + 1;
    sheet.getRange(1, nextCol).setValue('specifications').setFontWeight('bold');
    headers.push('specifications');
  }
  var assetId = data.assetId || getNextId(sheet, 'AST');
  var today = getTodayDateString();
  var assetObj = {
    assetId: assetId,
    name: data.name,
    categoryId: data.categoryId,
    brand: data.brand || '',
    model: data.model || '',
    specifications: data.specifications || data.description || '',
    serialNumber: data.serialNumber || '',
    licenseKey: data.licenseKey || '',
    purchaseDate: data.purchaseDate || '',
    purchaseCost: data.purchaseCost ? Number(data.purchaseCost) : 0,
    warrantyExpiry: data.warrantyExpiry || '',
    status: data.status || 'available',
    notes: data.notes || '',
    createdAt: data.createdAt || today,
    createdBy: data.createdBy || ''
  };

  var newRow = [];
  for (var c = 0; c < headers.length; c++) {
    var h = headers[c];
    newRow.push(assetObj[h] !== undefined ? assetObj[h] : '');
  }
  sheet.appendRow(sanitizeSheetRow(newRow));
  return jsonResponse(true, assetObj, 'Asset added.');
}

function handleUpdateAsset(data) {
  if (!data.assetId) return jsonResponse(false, null, 'assetId required.');
  var sheet = getOrCreateSheetWithHeaders('Assets', ['assetId', 'name', 'categoryId', 'brand', 'model', 'serialNumber', 'licenseKey', 'purchaseDate', 'purchaseCost', 'warrantyExpiry', 'status', 'notes', 'createdAt', 'createdBy', 'specifications']);
  var rowIdx = findRowIndex(sheet, 1, data.assetId);
  if (rowIdx === -1) return notFoundResponse('Asset not found.');
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  if (headers.indexOf('specifications') === -1) {
    var nextCol = sheet.getLastColumn() + 1;
    sheet.getRange(1, nextCol).setValue('specifications').setFontWeight('bold');
    headers.push('specifications');
  }
  var colMap = {};
  headers.forEach(function (h, i) { colMap[h] = i + 1; });
  var updated = { assetId: data.assetId };
  ['name', 'categoryId', 'brand', 'model', 'specifications', 'serialNumber', 'licenseKey', 'purchaseDate', 'purchaseCost', 'warrantyExpiry', 'status', 'notes'].forEach(function(k) {
    if (data[k] !== undefined && colMap[k]) {
      sheet.getRange(rowIdx, colMap[k]).setValue(sanitizeSheetCell(data[k]));
      updated[k] = data[k];
    }
  });
  return jsonResponse(true, updated, 'Asset updated.');
}

function handleDeleteAsset(data) {
  if (!data.assetId) return jsonResponse(false, null, 'assetId required.');
  var sheet = getOrCreateSheetWithHeaders('Assets', ['assetId', 'name', 'categoryId', 'brand', 'model', 'serialNumber', 'licenseKey', 'purchaseDate', 'purchaseCost', 'warrantyExpiry', 'status', 'notes', 'createdAt', 'createdBy', 'specifications']);
  var rowIdx = findRowIndex(sheet, 1, data.assetId);
  if (rowIdx === -1) return jsonResponse(false, null, 'Asset not found.');
  sheet.deleteRow(rowIdx);
  return jsonResponse(true, { assetId: data.assetId }, 'Asset deleted.');
}

function handleGetAssetAssignments(data) {
  var sheet = getOrCreateSheetWithHeaders('AssetAssignments', ['assignmentId', 'assetId', 'empId', 'assignedDate', 'returnDate', 'status', 'notes', 'assignedBy']);
  if (sheet.getLastRow() <= 1) {
    var defaultAsgns = [
      ['ASGN0001', 'AST0001', 'EMP006', '2026-02-10', '', 'active', 'Assigned for administrative operations', 'EMP001'],
      ['ASGN0002', 'AST0002', 'EMP006', '2026-02-10', '', 'active', 'Official mobile phone', 'EMP001'],
      ['ASGN0003', 'AST0003', 'EMP006', '2026-02-10', '', 'active', 'SIM inserted in iPhone 15', 'EMP001'],
      ['ASGN0004', 'AST0004', 'EMP004', '2026-01-20', '', 'active', 'Granted to UI/UX lead', 'EMP001']
    ];
    defaultAsgns.forEach(function(a) { sheet.appendRow(a); });
  }
  var rows = sheetDataToObjects(sheet);
  var scope = resolveTeamScopeServer(data && data._auth);
  if (scope.isScoped) {
    rows = rows.filter(function (a) {
      return canAccessEmployeeRecordServer(scope, a.empId);
    });
  }
  if (data && data.empId) {
    if (!canAccessEmployeeRecordServer(scope, data.empId)) {
      return notFoundResponse('Asset assignments not found.');
    }
    var reqTarget = String(data.empId).trim().toUpperCase();
    rows = rows.filter(function (a) {
      return String(a.empId || '').trim().toUpperCase() === reqTarget;
    });
  }
  return jsonResponse(true, rows, 'Assignments retrieved.');
}

function handleAssignAsset(data) {
  if (!data.assetId || !data.empId) return jsonResponse(false, null, 'assetId and empId required.');
  var sheet = getOrCreateSheetWithHeaders('AssetAssignments', ['assignmentId', 'assetId', 'empId', 'assignedDate', 'returnDate', 'status', 'notes', 'assignedBy']);
  var asgnId = data.assignmentId || getNextId(sheet, 'ASGN');
  var today = getTodayDateString();
  var asgnObj = {
    assignmentId: asgnId,
    assetId: data.assetId,
    empId: data.empId,
    assignedDate: data.assignedDate || today,
    returnDate: '',
    status: 'active',
    notes: data.notes || '',
    assignedBy: data.assignedBy || ''
  };

  var row = [
    asgnObj.assignmentId,
    asgnObj.assetId,
    asgnObj.empId,
    asgnObj.assignedDate,
    asgnObj.returnDate,
    asgnObj.status,
    asgnObj.notes,
    asgnObj.assignedBy
  ];
  sheet.appendRow(sanitizeSheetRow(row));

  // Mark asset as assigned in Assets sheet
  var aSheet = getOrCreateSheetWithHeaders('Assets', ['assetId', 'name', 'categoryId', 'brand', 'model', 'serialNumber', 'licenseKey', 'purchaseDate', 'purchaseCost', 'warrantyExpiry', 'status', 'notes', 'createdAt', 'createdBy', 'specifications']);
  var aRow = findRowIndex(aSheet, 1, data.assetId);
  if (aRow !== -1) {
    var aHeaders = aSheet.getRange(1, 1, 1, aSheet.getLastColumn()).getValues()[0];
    var stCol = aHeaders.indexOf('status') + 1;
    if (stCol > 0) aSheet.getRange(aRow, stCol).setValue('assigned');
  }

  return jsonResponse(true, asgnObj, 'Asset assigned.');
}

function handleReturnAsset(data) {
  if (!data.assignmentId && !data.assetId) {
    return jsonResponse(false, null, 'assignmentId or assetId required.');
  }
  var sheet = getOrCreateSheetWithHeaders('AssetAssignments', ['assignmentId', 'assetId', 'empId', 'assignedDate', 'returnDate', 'status', 'notes', 'assignedBy']);
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var colMap = {};
  headers.forEach(function (h, i) { colMap[h] = i + 1; });

  var rowIdx = -1;
  if (data.assignmentId) {
    rowIdx = findRowIndex(sheet, 1, data.assignmentId);
  }
  // If assignmentId was not found (or if caller passed assetId as assignmentId / only passed assetId), locate active assignment by assetId
  if (rowIdx === -1) {
    var lookupAssetId = data.assetId || data.assignmentId;
    var allValues = sheet.getDataRange().getValues();
    var assetColIdx = (colMap['assetId'] || 2) - 1;
    var statusColIdx = (colMap['status'] || 6) - 1;
    for (var r = 1; r < allValues.length; r++) {
      if (String(allValues[r][assetColIdx]) === String(lookupAssetId) && String(allValues[r][statusColIdx]).toLowerCase() === 'active') {
        rowIdx = r + 1;
        break;
      }
    }
  }
  if (rowIdx === -1) return jsonResponse(false, null, 'Active assignment not found.');

  var today = getTodayDateString();
  var retDate = data.returnDate || today;
  if (colMap['status']) sheet.getRange(rowIdx, colMap['status']).setValue('returned');
  if (colMap['returnDate']) sheet.getRange(rowIdx, colMap['returnDate']).setValue(retDate);

  var resolvedAssignmentId = colMap['assignmentId'] ? sheet.getRange(rowIdx, colMap['assignmentId']).getValue() : data.assignmentId;
  var assetId = data.assetId || (colMap['assetId'] ? sheet.getRange(rowIdx, colMap['assetId']).getValue() : '');
  if (assetId) {
    var aSheet = getOrCreateSheetWithHeaders('Assets', ['assetId', 'name', 'categoryId', 'brand', 'model', 'serialNumber', 'licenseKey', 'purchaseDate', 'purchaseCost', 'warrantyExpiry', 'status', 'notes', 'createdAt', 'createdBy', 'specifications']);
    var aRow = findRowIndex(aSheet, 1, assetId);
    if (aRow !== -1) {
      var aHeaders = aSheet.getRange(1, 1, 1, aSheet.getLastColumn()).getValues()[0];
      var stCol = aHeaders.indexOf('status') + 1;
      if (stCol > 0) aSheet.getRange(aRow, stCol).setValue('available');
    }
  }

  return jsonResponse(true, { assignmentId: resolvedAssignmentId, assetId: assetId, status: 'returned', returnDate: retDate }, 'Asset returned.');
}

// ═══════════════════════════════════════════════════════════
//  EMPLOYEE TASK MANAGEMENT & TRACKING
// ═══════════════════════════════════════════════════════════

/**
 * Retrieve tasks based on caller authorization & filters.
 * Super Admin & Admin: See all company tasks.
 * Supervisors (Tier 3-6): See tasks assigned to them, created by them, or within their department.
 * Staff/Trainees (Tier 7-8): See tasks assigned to them.
 */
function handleGetTasks(data) {
  var auth = data._auth || {};
  var userRole = (auth.role || '').toLowerCase().replace(/[\s_-]+/g, '');
  var userId = String(auth.userId || '').trim();
  var roleTier = getRoleTier(userRole);
  var isSuperAdmin = (userRole === 'superadmin') || (userId.toUpperCase() === 'EMP001') || (roleTier === 1);
  var isAdmin = isSuperAdmin || (userRole === 'admin') || (userRole === 'administrator') || (roleTier <= 2);

  var taskHeaders = [
    'taskId', 'title', 'description', 'assignedTo', 'assignedBy',
    'department', 'priority', 'dueDate', 'status', 'progress',
    'completionNotes', 'adminReply', 'createdAt', 'updatedAt'
  ];
  var sheet = getOrCreateSheetWithHeaders('Tasks', taskHeaders);
  var allTasks = sheetDataToObjects(sheet);

  // Map employee details for display
  var empSheet = getSheet('Employees');
  var emps = sheetDataToObjects(empSheet);
  var empMap = {};
  emps.forEach(function (e) { empMap[String(e.id || '').trim().toUpperCase()] = e; });

  var scope = resolveTeamScopeServer(auth, emps);

  // If caller explicitly filters by an employee ID outside their authorized scope, return 404
  if (data && data.empId && !canAccessEmployeeRecordServer(scope, data.empId)) {
    return notFoundResponse('Tasks not found.');
  }

  // Strictly enforce three-tier object-level scope (Admin = all, Leader = assigned team, Employee = self)
  var filtered = allTasks;
  if (scope.isScoped) {
    filtered = allTasks.filter(function (t) {
      return canAccessEmployeeRecordServer(scope, t.assignedTo);
    });
  }

  // Optional query filters
  if (data && data.empId) {
    var reqEmpUpper = String(data.empId).trim().toUpperCase();
    filtered = filtered.filter(function (t) { return String(t.assignedTo || '').trim().toUpperCase() === reqEmpUpper; });
  }
  if (data && data.status) {
    var sFilter = String(data.status).toLowerCase();
    filtered = filtered.filter(function (t) { return String(t.status).toLowerCase() === sFilter; });
  }
  if (data && data.priority) {
    var pFilter = String(data.priority).toLowerCase();
    filtered = filtered.filter(function (t) { return String(t.priority).toLowerCase() === pFilter; });
  }

  // Enrich with names and roles (minimize sensitive email exposure for non-admin callers)
  var enriched = filtered.map(function (t) {
    var assignee = empMap[String(t.assignedTo || '').trim().toUpperCase()];
    var assigner = empMap[String(t.assignedBy || '').trim().toUpperCase()];
    var item = {
      taskId: t.taskId,
      title: t.title,
      description: t.description || '',
      assignedTo: t.assignedTo,
      assignedToName: assignee ? assignee.name : t.assignedTo,
      assignedToRole: assignee ? assignee.role : '',
      assignedBy: t.assignedBy,
      assignedByName: assigner ? assigner.name : t.assignedBy,
      department: t.department || (assignee ? assignee.department : 'General'),
      priority: t.priority || 'medium',
      dueDate: t.dueDate || '',
      status: t.status || 'pending',
      progress: Number(t.progress || 0),
      completionNotes: t.completionNotes || '',
      adminReply: t.adminReply || '',
      createdAt: t.createdAt || '',
      updatedAt: t.updatedAt || ''
    };
    if (isAdmin && assignee && assignee.email) {
      item.assignedToEmail = assignee.email;
    }
    return item;
  });

  return jsonResponse(true, enriched, 'Tasks retrieved successfully.');
}

/**
 * Create and assign a new task to an employee.
 * Protected by hierarchical role and strict team scope validation.
 */
function handleCreateTask(data) {
  var auth = data._auth || {};
  var userRole = (auth.role || '').toLowerCase().replace(/[\s_-]+/g, '');
  var userId = String(auth.userId || '').trim();
  var roleTier = getRoleTier(userRole);

  // Only Tier 1-7 can assign tasks
  if (roleTier > 7) {
    return forbiddenResponse('Forbidden: You do not have authority to assign tasks.');
  }

  var assignees = [];
  if (Array.isArray(data.assignedToList) && data.assignedToList.length > 0) {
    assignees = data.assignedToList;
  } else if (data.assignedTo) {
    assignees = String(data.assignedTo).split(',');
  }
  // Clean and deduplicate employee IDs
  var seenIds = {};
  assignees = assignees.map(function (x) { return String(x || '').trim(); }).filter(function (x) {
    if (!x || seenIds[x]) return false;
    seenIds[x] = true;
    return true;
  });

  if (!data.title || assignees.length === 0) {
    return jsonResponse(false, null, 'Task title and at least one assigned employee are required.');
  }

  var empSheet = getSheet('Employees');
  var emps = sheetDataToObjects(empSheet);
  var empMap = {};
  emps.forEach(function (e) { empMap[String(e.id || '').trim().toUpperCase()] = e; });

  var scope = resolveTeamScopeServer(auth, emps);
  var isSuperAdmin = (userRole === 'superadmin') || (userId.toUpperCase() === 'EMP001') || (roleTier === 1);
  for (var i = 0; i < assignees.length; i++) {
    var targetKey = String(assignees[i]).trim().toUpperCase();
    var targetEmp = empMap[targetKey];
    if (!targetEmp || !canAccessEmployeeRecordServer(scope, targetKey)) {
      return notFoundResponse('Assigned employee was not found.');
    }
    var targetRole = (targetEmp.role || '').toLowerCase().replace(/[\s_-]+/g, '');
    var targetTier = getRoleTier(targetRole);
    if (!isSuperAdmin && targetTier < roleTier) {
      return forbiddenResponse('Hierarchy violation: You cannot assign tasks to a higher-ranking role.');
    }
  }

  var taskHeaders = [
    'taskId', 'title', 'description', 'assignedTo', 'assignedBy',
    'department', 'priority', 'dueDate', 'status', 'progress',
    'completionNotes', 'adminReply', 'createdAt', 'updatedAt'
  ];
  var sheet = getOrCreateSheetWithHeaders('Tasks', taskHeaders);
  var actualHeaders = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  if (actualHeaders.indexOf('adminReply') === -1) {
    sheet.getRange(1, actualHeaders.length + 1).setValue('adminReply').setFontWeight('bold');
    actualHeaders.push('adminReply');
  }

  // Determine next sequential TSK number
  var existingTasks = sheetDataToObjects(sheet);
  var maxNum = 0;
  existingTasks.forEach(function (t) {
    var m = String(t.taskId || '').match(/^TSK(\d+)$/i);
    if (m) {
      var n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  });
  if (maxNum < existingTasks.length) maxNum = existingTasks.length;

  var now = getTodayDateString();
  var priority = (data.priority || 'medium').toLowerCase();
  var dueDate = data.dueDate || '';
  var createdTasks = [];

  assignees.forEach(function (empId) {
    maxNum += 1;
    var padded = String(maxNum);
    while (padded.length < 4) padded = '0' + padded;
    var taskId = 'TSK' + padded;

    var targetEmp = empMap[String(empId).trim().toUpperCase()];
    var canonicalEmpId = String(targetEmp.id || empId).trim();
    var dept = (data.department && data.department !== 'Multi-Department')
      ? data.department
      : (targetEmp.department || 'General');

    var taskRecord = {
      taskId: taskId,
      title: data.title,
      description: data.description || '',
      assignedTo: canonicalEmpId,
      assignedBy: userId,
      department: dept,
      priority: priority,
      dueDate: dueDate,
      status: 'pending',
      progress: 0,
      completionNotes: '',
      adminReply: '',
      createdAt: now,
      updatedAt: now
    };
    var newRow = actualHeaders.map(function (h) {
      return taskRecord[h] !== undefined ? taskRecord[h] : '';
    });
    sheet.appendRow(sanitizeSheetRow(newRow));

    createdTasks.push({
      taskId: taskId,
      title: data.title,
      description: data.description || '',
      assignedTo: canonicalEmpId,
      assignedToName: targetEmp.name,
      assignedToRole: targetEmp.role,
      assignedBy: userId,
      department: dept,
      priority: priority,
      dueDate: dueDate,
      status: 'pending',
      progress: 0,
      completionNotes: '',
      adminReply: '',
      createdAt: now,
      updatedAt: now
    });
  });

  return jsonResponse(
    true,
    createdTasks.length === 1 ? createdTasks[0] : createdTasks,
    createdTasks.length > 1
      ? ('Task assigned to ' + createdTasks.length + ' employees successfully.')
      : 'Task assigned successfully.'
  );
}

/**
 * Update task progress, status, and completion deliverables/notes.
 * Strictly enforced: Admin (all), Team Leader (assigned team only), Employee (own assigned task only; cannot edit adminReply).
 */
function handleUpdateTaskStatus(data) {
  var auth = data._auth || {};
  var userId = String(auth.userId || '').trim();
  var userRole = (auth.role || '').toLowerCase().replace(/[\s_-]+/g, '');
  var roleTier = getRoleTier(userRole);
  var isAdmin = (userRole === 'superadmin') || (userRole === 'admin') || (userRole === 'administrator') || (userId.toUpperCase() === 'EMP001') || (roleTier <= 2);

  if (!data.taskId) {
    return jsonResponse(false, null, 'taskId is required.');
  }

  var taskHeaders = [
    'taskId', 'title', 'description', 'assignedTo', 'assignedBy',
    'department', 'priority', 'dueDate', 'status', 'progress',
    'completionNotes', 'adminReply', 'createdAt', 'updatedAt'
  ];
  var sheet = getOrCreateSheetWithHeaders('Tasks', taskHeaders);
  var rowIdx = findRowIndex(sheet, 1, data.taskId);
  if (rowIdx === -1) {
    return notFoundResponse('Task not found.');
  }

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  if (headers.indexOf('adminReply') === -1) {
    var nextCol = sheet.getLastColumn() + 1;
    sheet.getRange(1, nextCol).setValue('adminReply').setFontWeight('bold');
    headers.push('adminReply');
  }
  var colMap = {};
  headers.forEach(function (h, i) { colMap[h] = i + 1; });

  var assignedTo = String(sheet.getRange(rowIdx, colMap['assignedTo']).getValue() || '').trim().toUpperCase();
  var normUserId = userId.toUpperCase();

  var scope = resolveTeamScopeServer(auth);
  if (!canAccessEmployeeRecordServer(scope, assignedTo)) {
    return notFoundResponse('Task not found.');
  }

  var canWriteAdminReply = isAdmin || (scope.scopeType === 'team' && assignedTo !== normUserId);

  // Daily rate limit (3/day) for non-admin task status form updates (Admins exempt on management forms)
  if (!isAdmin) {
    var taskRateState = checkDailyFormRateLimitServer('taskUpdate', normUserId, DAILY_FORM_RATE_LIMIT);
    if (!taskRateState.allowed) {
      return rateLimitedResponse('taskUpdate', taskRateState, {
        subjectKey: normUserId,
        userId: normUserId,
        userName: auth && auth.name ? auth.name : '',
        userRole: auth && auth.role ? auth.role : ''
      });
    }
  }

  var now = getTodayDateString();
  var resolvedStatus = data.status ? String(data.status).toLowerCase() : undefined;
  var resolvedProg = data.progress;
  if (resolvedStatus) {
    sheet.getRange(rowIdx, colMap['status']).setValue(sanitizeSheetCell(resolvedStatus));
  }
  if (data.progress !== undefined && data.progress !== null) {
    var prog = Math.min(100, Math.max(0, parseInt(data.progress, 10) || 0));
    resolvedProg = prog;
    sheet.getRange(rowIdx, colMap['progress']).setValue(prog);
    if (prog === 100 && !resolvedStatus) {
      resolvedStatus = 'completed';
      sheet.getRange(rowIdx, colMap['status']).setValue('completed');
    }
  }
  if (data.completionNotes !== undefined) {
    sheet.getRange(rowIdx, colMap['completionNotes']).setValue(sanitizeSheetCell(data.completionNotes));
  }
  if (data.adminReply !== undefined && colMap['adminReply'] && canWriteAdminReply) {
    sheet.getRange(rowIdx, colMap['adminReply']).setValue(sanitizeSheetCell(data.adminReply));
  }
  sheet.getRange(rowIdx, colMap['updatedAt']).setValue(now);
  if (!isAdmin) {
    recordDailyFormRateLimitServer('taskUpdate', normUserId, DAILY_FORM_RATE_LIMIT);
  }

  return jsonResponse(true, {
    taskId: data.taskId,
    status: resolvedStatus,
    progress: resolvedProg,
    completionNotes: data.completionNotes !== undefined ? data.completionNotes : undefined,
    adminReply: (data.adminReply !== undefined && canWriteAdminReply) ? data.adminReply : undefined
  }, 'Task status updated.');
}

/**
 * Edit task details (title, description, priority, dueDate, assignee).
 * Restricted strictly to Admin (all) or scoped Team Leader (assigned team tasks only).
 */
function handleUpdateTask(data) {
  var auth = data._auth || {};
  var userId = String(auth.userId || '').trim();
  var userRole = (auth.role || '').toLowerCase().replace(/[\s_-]+/g, '');
  var roleTier = getRoleTier(userRole);
  if (roleTier > 7) {
    return forbiddenResponse('Forbidden: Employees cannot edit task definitions.');
  }

  if (!data.taskId) {
    return jsonResponse(false, null, 'taskId is required.');
  }

  var taskHeaders = [
    'taskId', 'title', 'description', 'assignedTo', 'assignedBy',
    'department', 'priority', 'dueDate', 'status', 'progress',
    'completionNotes', 'adminReply', 'createdAt', 'updatedAt'
  ];
  var sheet = getOrCreateSheetWithHeaders('Tasks', taskHeaders);
  var rowIdx = findRowIndex(sheet, 1, data.taskId);
  if (rowIdx === -1) {
    return notFoundResponse('Task not found.');
  }

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  if (headers.indexOf('adminReply') === -1) {
    var nextCol = sheet.getLastColumn() + 1;
    sheet.getRange(1, nextCol).setValue('adminReply').setFontWeight('bold');
    headers.push('adminReply');
  }
  var colMap = {};
  headers.forEach(function (h, i) { colMap[h] = i + 1; });

  var assignedTo = String(sheet.getRange(rowIdx, colMap['assignedTo']).getValue() || '').trim().toUpperCase();

  var scope = resolveTeamScopeServer(auth);
  if (!canAccessEmployeeRecordServer(scope, assignedTo)) {
    return notFoundResponse('Task not found.');
  }
  if (data.assignedTo !== undefined && !canAccessEmployeeRecordServer(scope, data.assignedTo)) {
    return notFoundResponse('Target assignee not found.');
  }

  var updatable = ['title', 'description', 'assignedTo', 'department', 'priority', 'dueDate', 'status', 'progress', 'completionNotes', 'adminReply'];
  updatable.forEach(function (f) {
    if (data[f] !== undefined && colMap[f]) {
      sheet.getRange(rowIdx, colMap[f]).setValue(sanitizeSheetCell(data[f]));
    }
  });
  sheet.getRange(rowIdx, colMap['updatedAt']).setValue(getTodayDateString());

  return jsonResponse(true, { taskId: data.taskId }, 'Task updated successfully.');
}

/**
 * Delete a task from the system (Admin = all, Team Leader = assigned team tasks only, Employee = 403).
 */
function handleDeleteTask(data) {
  var auth = data._auth || {};
  var userRole = (auth.role || '').toLowerCase().replace(/[\s_-]+/g, '');
  var roleTier = getRoleTier(userRole);
  if (roleTier > 7) {
    return forbiddenResponse('Forbidden: Employees cannot delete tasks.');
  }

  if (!data.taskId) {
    return jsonResponse(false, null, 'taskId is required.');
  }

  var taskHeaders = [
    'taskId', 'title', 'description', 'assignedTo', 'assignedBy',
    'department', 'priority', 'dueDate', 'status', 'progress',
    'completionNotes', 'adminReply', 'createdAt', 'updatedAt'
  ];
  var sheet = getOrCreateSheetWithHeaders('Tasks', taskHeaders);
  var rowIdx = findRowIndex(sheet, 1, data.taskId);
  if (rowIdx === -1) {
    return notFoundResponse('Task not found.');
  }

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var colMap = {};
  headers.forEach(function (h, i) { colMap[h] = i + 1; });

  var assignedTo = String(sheet.getRange(rowIdx, colMap['assignedTo']).getValue() || '').trim().toUpperCase();

  var scope = resolveTeamScopeServer(auth);
  if (!canAccessEmployeeRecordServer(scope, assignedTo)) {
    return notFoundResponse('Task not found.');
  }

  sheet.deleteRow(rowIdx);
  return jsonResponse(true, { taskId: data.taskId }, 'Task deleted successfully.');
}

// ─── Audit Trail Handlers ───────────────────────────────────

var AUDIT_LOG_HEADERS = [
  'logId', 'timestamp', 'actorId', 'actorName', 'actorRole',
  'module', 'action', 'actionLabel', 'severity',
  'targetType', 'targetId', 'targetName', 'summary', 'details'
];

var RATE_LIMIT_ALERTS_HEADERS = [
  'alertId', 'dateKey', 'formKey', 'formLabel', 'subjectKey',
  'userId', 'userName', 'userRole', 'email',
  'blockedAttempts', 'repeatCount', 'firstBlockedAt', 'lastBlockedAt',
  'status', 'resolvedBy', 'resolvedByName', 'resolvedAt', 'unlockVersion'
];

/**
 * Internal helper to write an immutable Audit Trail entry directly from backend handlers.
 */
function appendAuditLogServer(entry) {
  var sheet = getOrCreateSheetWithHeaders('AuditLogs', AUDIT_LOG_HEADERS);
  var actorId = String(entry.actorId || 'SYSTEM').trim();
  var actorName = String(entry.actorName || '').trim();
  var actorRole = String(entry.actorRole || 'trainee').trim();

  if (!actorName && actorId && actorId !== 'SYSTEM') {
    var lookedUp = lookupEmployeeDetailsServer(actorId);
    actorName = lookedUp.userName || actorId;
  }
  if (!actorName) actorName = actorId;

  var logId = 'AUD-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000);
  var timestamp = new Date().toISOString();
  var detailsStr = typeof entry.details === 'string'
    ? entry.details
    : JSON.stringify(entry.details || {});

  var row = [
    sanitizeSheetCell(logId),
    sanitizeSheetCell(timestamp),
    sanitizeSheetCell(actorId),
    sanitizeSheetCell(actorName),
    sanitizeSheetCell(actorRole),
    sanitizeSheetCell(String(entry.module || 'System')),
    sanitizeSheetCell(String(entry.action || 'SYSTEM_EVENT')),
    sanitizeSheetCell(String(entry.actionLabel || entry.action || 'Activity')),
    sanitizeSheetCell(String(entry.severity || 'info')),
    sanitizeSheetCell(String(entry.targetType || 'Record')),
    sanitizeSheetCell(String(entry.targetId || '')),
    sanitizeSheetCell(String(entry.targetName || '')),
    sanitizeSheetCell(String(entry.summary || '')),
    sanitizeSheetCell(detailsStr)
  ];

  sheet.appendRow(row);
  return {
    logId: logId,
    timestamp: timestamp,
    actorId: actorId,
    actorName: actorName,
    actorRole: actorRole
  };
}

/**
 * Record an immutable Audit Trail event into the AuditLogs sheet.
 */
function handleLogAuditEvent(data) {
  var auth = data._auth || {};
  // Always derive actor identity strictly from verified session (never trust client actorId/actorName/actorRole)
  var recorded = appendAuditLogServer({
    actorId: String(auth.userId || 'SYSTEM').trim(),
    actorName: String(auth.name || '').trim(),
    actorRole: String(auth.role || 'trainee').trim(),
    module: data.module,
    action: data.action,
    actionLabel: data.actionLabel,
    severity: data.severity,
    targetType: data.targetType,
    targetId: data.targetId,
    targetName: data.targetName,
    summary: data.summary,
    details: data.details
  });
  return jsonResponse(true, recorded, 'Audit event recorded.');
}

/**
 * Retrieve Audit Trail events (newest first, up to 1000 records; scoped if caller is team-scoped).
 */
function handleGetAuditLogs(data) {
  var sheet = getOrCreateSheetWithHeaders('AuditLogs', AUDIT_LOG_HEADERS);
  var rows = sheetDataToObjects(sheet);
  var scope = resolveTeamScopeServer(data && data._auth);

  var logs = rows.map(function (r) {
    var parsedDetails = {};
    try {
      parsedDetails = typeof r.details === 'string' && r.details ? JSON.parse(r.details) : (r.details || {});
    } catch (e) {
      parsedDetails = { raw: String(r.details || '') };
    }
    return {
      logId: String(r.logId || ''),
      timestamp: r.timestamp instanceof Date ? r.timestamp.toISOString() : String(r.timestamp || ''),
      actorId: String(r.actorId || ''),
      actorName: String(r.actorName || ''),
      actorRole: String(r.actorRole || ''),
      module: String(r.module || 'System'),
      action: String(r.action || ''),
      actionLabel: String(r.actionLabel || r.action || ''),
      severity: String(r.severity || 'info'),
      targetType: String(r.targetType || ''),
      targetId: String(r.targetId || ''),
      targetName: String(r.targetName || ''),
      summary: String(r.summary || ''),
      details: parsedDetails
    };
  });

  if (scope.isScoped) {
    logs = logs.filter(function (item) {
      return canAccessEmployeeRecordServer(scope, item.actorId) || canAccessEmployeeRecordServer(scope, item.targetId);
    });
  }

  logs.sort(function (a, b) {
    return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
  });

  var limit = (data && Number(data.limit) > 0) ? Math.min(1000, Number(data.limit)) : 500;
  return jsonResponse(true, logs.slice(0, limit));
}

function handleGetRateLimitAlerts(data) {
  var sheet = getOrCreateSheetWithHeaders('RateLimitAlerts', RATE_LIMIT_ALERTS_HEADERS);
  var rows = sheetDataToObjects(sheet);
  var includeResolved = Boolean(data && data.includeResolved);
  var todayKey = getDailyRateLimitBoundsServer().dateKey;

  var alerts = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var dateKey = String(r.dateKey || '').trim();
    var status = String(r.status || 'active').trim().toLowerCase();
    if (dateKey !== todayKey && status !== 'active') continue;
    if (!includeResolved && status !== 'active') continue;
    alerts.push({
      alertId: String(r.alertId || ''),
      dateKey: dateKey,
      formKey: String(r.formKey || ''),
      formLabel: String(r.formLabel || DAILY_FORM_RATE_LABELS[r.formKey] || ''),
      subjectKey: String(r.subjectKey || ''),
      userId: String(r.userId || ''),
      userName: String(r.userName || ''),
      userRole: String(r.userRole || ''),
      email: String(r.email || ''),
      blockedAttempts: Number(r.blockedAttempts || 0),
      repeatCount: Number(r.repeatCount || 0),
      firstBlockedAt: r.firstBlockedAt instanceof Date ? r.firstBlockedAt.toISOString() : String(r.firstBlockedAt || ''),
      lastBlockedAt: r.lastBlockedAt instanceof Date ? r.lastBlockedAt.toISOString() : String(r.lastBlockedAt || ''),
      status: status,
      resolvedBy: String(r.resolvedBy || ''),
      resolvedByName: String(r.resolvedByName || ''),
      resolvedAt: r.resolvedAt instanceof Date ? r.resolvedAt.toISOString() : String(r.resolvedAt || ''),
      unlockVersion: Number(r.unlockVersion || 0)
    });
  }

  alerts.sort(function (a, b) {
    if (a.status === 'active' && b.status !== 'active') return -1;
    if (a.status !== 'active' && b.status === 'active') return 1;
    return String(b.lastBlockedAt || '').localeCompare(String(a.lastBlockedAt || ''));
  });

  return jsonResponse(true, alerts);
}

function handleUnlockRateLimit(data) {
  var auth = data._auth || {};
  var formKey = String(data.formKey || '').trim();
  var subjectKey = String(data.subjectKey || '').trim().toLowerCase();
  var altSubjectKey = String(data.altSubjectKey || '').trim().toLowerCase();
  var isAllForms = (formKey === 'all');
  if ((!isAllForms && !DAILY_FORM_RATE_LABELS[formKey]) || !subjectKey) {
    return jsonResponse(false, null, 'Valid formKey and subjectKey are required.', 400, 'INVALID_INPUT');
  }

  var bounds = getDailyRateLimitBoundsServer();
  var formsToClear = isAllForms
    ? ['login', 'submitLeave', 'changePassword', 'profileUpdate', 'taskUpdate']
    : [formKey];
  var candidateSubjects = [subjectKey];
  if (altSubjectKey && candidateSubjects.indexOf(altSubjectKey) === -1) {
    candidateSubjects.push(altSubjectKey);
  }

  var unlockVersion = new Date().getTime();
  function clearPair(fk, subj) {
    clearDailyRateCountServer(buildDailyRateKeyServer(fk, subj, bounds.dateKey));
    clearDailyRateCountServer(buildDailyBlockTrackerKeyServer(fk, subj, bounds.dateKey));
    writeDailyRateCountServer(buildDailyUnlockVerKeyServer(fk, subj, bounds.dateKey), unlockVersion);
  }

  for (var fi = 0; fi < formsToClear.length; fi++) {
    for (var si = 0; si < candidateSubjects.length; si++) {
      clearPair(formsToClear[fi], candidateSubjects[si]);
    }
  }

  var nowIso = new Date(unlockVersion).toISOString();
  var adminId = String(auth.userId || 'ADMIN').trim();
  var adminName = String(auth.name || adminId).trim();
  var targetDisplay = subjectKey;

  var alertSheet = getOrCreateSheetWithHeaders('RateLimitAlerts', RATE_LIMIT_ALERTS_HEADERS);
  var rows = sheetDataToObjects(alertSheet);
  var colMap = {};
  RATE_LIMIT_ALERTS_HEADERS.forEach(function (h, idx) { colMap[h] = idx + 1; });

  for (var i = 0; i < rows.length; i++) {
    var rowDate = String(rows[i].dateKey || '').trim();
    var rowForm = String(rows[i].formKey || '').trim();
    var rowSubj = String(rows[i].subjectKey || '').trim().toLowerCase();
    var rowEmail = String(rows[i].email || '').trim().toLowerCase();
    var rowUid = String(rows[i].userId || '').trim().toLowerCase();
    var formMatches = formsToClear.indexOf(rowForm) !== -1;
    var subjMatches = candidateSubjects.indexOf(rowSubj) !== -1 ||
      (rowEmail && candidateSubjects.indexOf(rowEmail) !== -1) ||
      (rowUid && candidateSubjects.indexOf(rowUid) !== -1);

    if ((rowDate === bounds.dateKey || String(rows[i].status || '').toLowerCase() === 'active') && formMatches && subjMatches) {
      clearPair(rowForm, rowSubj);
      targetDisplay = String(rows[i].userName || rows[i].email || rows[i].userId || subjectKey);
      var rNum = i + 2;
      alertSheet.getRange(rNum, colMap['status']).setValue('unlocked');
      alertSheet.getRange(rNum, colMap['resolvedBy']).setValue(sanitizeSheetCell(adminId));
      alertSheet.getRange(rNum, colMap['resolvedByName']).setValue(sanitizeSheetCell(adminName));
      alertSheet.getRange(rNum, colMap['resolvedAt']).setValue(sanitizeSheetCell(nowIso));
      alertSheet.getRange(rNum, colMap['unlockVersion']).setValue(unlockVersion);
    }
  }

  var formLabel = isAllForms ? 'All Login & Form Quotas' : (DAILY_FORM_RATE_LABELS[formKey] || formKey);
  var empLookup = lookupEmployeeDetailsServer(subjectKey);
  if (!empLookup.userId && altSubjectKey) {
    empLookup = lookupEmployeeDetailsServer(altSubjectKey);
  }
  if (empLookup.userName) targetDisplay = empLookup.userName;
  var resolvedEmail = empLookup.email || (subjectKey.indexOf('@') !== -1 ? subjectKey : (altSubjectKey.indexOf('@') !== -1 ? altSubjectKey : ''));
  var resolvedUserId = empLookup.userId || '';

  var auditDetails = {
    formKey: formKey,
    formLabel: formLabel,
    subjectKey: subjectKey,
    unlockVersion: unlockVersion
  };
  if (resolvedEmail) {
    auditDetails.loginId = resolvedEmail;
    auditDetails.email = resolvedEmail;
  }
  if (resolvedUserId) auditDetails.userId = resolvedUserId;
  if (empLookup.userRole) auditDetails.userRole = empLookup.userRole;

  var overrideAudit = appendAuditLogServer({
    actorId: adminId,
    actorName: adminName,
    actorRole: String(auth.role || 'admin'),
    module: 'Rate Limits',
    action: 'RATE_LIMIT_OVERRIDE_GRANTED',
    actionLabel: 'Request Permission Granted',
    severity: 'success',
    targetType: 'RateLimit',
    targetId: subjectKey,
    targetName: formLabel + ' (' + targetDisplay + ')',
    summary: adminName + " reset today's " + formLabel + ' quota (0/3) for ' + targetDisplay + ' to allow requesting again.',
    details: auditDetails
  });

  return jsonResponse(true, {
    unlocked: true,
    formKey: formKey,
    subjectKey: subjectKey,
    unlockVersion: unlockVersion,
    resolvedBy: adminId,
    resolvedByName: adminName,
    resolvedAt: nowIso,
    auditLogId: overrideAudit.logId
  }, 'Permission granted. User quota reset to 0/3 for today.');
}

function handleDismissRateLimitAlert(data) {
  var auth = data._auth || {};
  var alertId = String(data.alertId || '').trim();
  var formKey = String(data.formKey || '').trim();
  var subjectKey = String(data.subjectKey || '').trim().toLowerCase();
  var bounds = getDailyRateLimitBoundsServer();
  var nowIso = new Date().toISOString();
  var adminId = String(auth.userId || 'ADMIN').trim();
  var adminName = String(auth.name || adminId).trim();

  var alertSheet = getOrCreateSheetWithHeaders('RateLimitAlerts', RATE_LIMIT_ALERTS_HEADERS);
  var rows = sheetDataToObjects(alertSheet);
  var colMap = {};
  RATE_LIMIT_ALERTS_HEADERS.forEach(function (h, idx) { colMap[h] = idx + 1; });

  var dismissedTarget = null;
  for (var i = 0; i < rows.length; i++) {
    var rowAlertId = String(rows[i].alertId || '').trim();
    var rowDate = String(rows[i].dateKey || '').trim();
    var rowForm = String(rows[i].formKey || '').trim();
    var rowSubj = String(rows[i].subjectKey || '').trim().toLowerCase();
    var matchById = alertId && rowAlertId === alertId;
    var matchByKey = formKey && subjectKey && rowDate === bounds.dateKey && rowForm === formKey && rowSubj === subjectKey;
    if (matchById || matchByKey) {
      var rNum = i + 2;
      alertSheet.getRange(rNum, colMap['status']).setValue('dismissed');
      alertSheet.getRange(rNum, colMap['resolvedBy']).setValue(sanitizeSheetCell(adminId));
      alertSheet.getRange(rNum, colMap['resolvedByName']).setValue(sanitizeSheetCell(adminName));
      alertSheet.getRange(rNum, colMap['resolvedAt']).setValue(sanitizeSheetCell(nowIso));
      dismissedTarget = rows[i];
      break;
    }
  }

  var dismissAuditId = '';
  if (dismissedTarget) {
    var auditRes = appendAuditLogServer({
      actorId: adminId,
      actorName: adminName,
      actorRole: String(auth.role || 'admin'),
      module: 'Rate Limits',
      action: 'RATE_LIMIT_ALERT_DISMISSED',
      actionLabel: 'Rate-Limit Alert Dismissed',
      severity: 'info',
      targetType: 'RateLimit',
      targetId: String(dismissedTarget.subjectKey || subjectKey),
      targetName: String(dismissedTarget.formLabel || formKey) + ' (' + String(dismissedTarget.userName || subjectKey) + ')',
      summary: adminName + ' dismissed rate-limit alert for ' + String(dismissedTarget.userName || subjectKey) + '.',
      details: { alertId: String(dismissedTarget.alertId || alertId), formKey: String(dismissedTarget.formKey || formKey) }
    });
    dismissAuditId = auditRes.logId;
  }

  return jsonResponse(true, {
    dismissed: Boolean(dismissedTarget),
    resolvedBy: adminId,
    resolvedByName: adminName,
    resolvedAt: nowIso,
    auditLogId: dismissAuditId
  }, 'Alert dismissed.');
}

function handleCheckFormRateLimitStatusServer(data) {
  var formKey = String(data.formKey || '').trim();
  if (!DAILY_FORM_RATE_LABELS[formKey]) {
    return jsonResponse(false, null, 'Invalid rate-limit formKey.', 400, 'INVALID_INPUT');
  }
  var subjectKey = (formKey === 'login')
    ? String(data.subjectKey || '').trim().toLowerCase()
    : ((data._auth && data._auth.userId) ? String(data._auth.userId).trim() : String(data.subjectKey || '').trim());
  var state = checkDailyFormRateLimitServer(formKey, subjectKey, DAILY_FORM_RATE_LIMIT);
  var bounds = getDailyRateLimitBoundsServer();
  var unlockVersion = getDailyUnlockVersionServer(formKey, subjectKey, bounds.dateKey);

  return jsonResponse(true, {
    locked: !state.allowed,
    formKey: formKey,
    scope: 'daily',
    limit: state.limit,
    used: state.used,
    remaining: state.remaining,
    resetAt: state.resetAt,
    retryAfterSeconds: state.allowed ? 0 : state.retryAfterSeconds,
    waitLabel: state.allowed ? '' : state.waitLabel,
    unlockVersion: unlockVersion
  });
}

// ============================================================
// COMPANY CALENDAR MANAGEMENT (Super Admin, Admin & Delegated Roles)
// ============================================================

var COMPANY_CALENDAR_HEADERS = [
  'id', 'date', 'type', 'title', 'notes', 'updatedBy', 'updatedByRole', 'updatedAt'
];

function handleGetCalendarEvents(data) {
  var sheet = getOrCreateSheetWithHeaders('CompanyCalendar', COMPANY_CALENDAR_HEADERS);
  var rows = sheetDataToObjects(sheet);
  var yearFilter = data && data.year ? String(data.year) : '';
  var monthFilter = data && data.month ? String(data.month).padStart(2, '0') : '';

  var events = rows.map(function (r) {
    return {
      id: String(r.id || ''),
      date: normalizeDateString(r.date),
      type: String(r.type || 'holiday').toLowerCase(),
      title: String(r.title || ''),
      notes: String(r.notes || ''),
      updatedBy: String(r.updatedBy || ''),
      updatedByRole: String(r.updatedByRole || ''),
      updatedAt: r.updatedAt instanceof Date ? r.updatedAt.toISOString() : String(r.updatedAt || '')
    };
  }).filter(function (ev) {
    if (!ev.date) return false;
    if (yearFilter && monthFilter) return ev.date.indexOf(yearFilter + '-' + monthFilter + '-') === 0;
    if (yearFilter) return ev.date.indexOf(yearFilter + '-') === 0;
    return true;
  });

  events.sort(function (a, b) {
    return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0);
  });

  return jsonResponse(true, events);
}

function upsertCalendarEventRow(sheet, record) {
  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var dateCol = headers.indexOf('date');
  var existingRowIdx = -1;
  for (var i = 1; i < values.length; i++) {
    if (normalizeDateString(values[i][dateCol]) === record.date) {
      existingRowIdx = i + 1;
      break;
    }
  }
  var row = sanitizeSheetRow([
    record.id,
    record.date,
    record.type,
    record.title,
    record.notes,
    record.updatedBy,
    record.updatedByRole,
    record.updatedAt
  ]);
  if (existingRowIdx > 0) {
    sheet.getRange(existingRowIdx, 1, 1, row.length).setValues([row]);
  } else {
    sheet.appendRow(row);
  }
}

function handleSaveCalendarEvent(data) {
  var dateStr = normalizeDateString(data.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return jsonResponse(false, null, 'Valid date (YYYY-MM-DD) is required.');
  }
  var validTypes = ['holiday', 'working', 'half_day', 'event'];
  var type = String(data.type || 'holiday').toLowerCase();
  if (validTypes.indexOf(type) === -1) type = 'holiday';
  var title = String(data.title || '').trim() || (
    type === 'holiday' ? 'Company Holiday' :
    type === 'working' ? 'Special Working Day' :
    type === 'half_day' ? 'Half-Day Schedule' : 'Company Event'
  );
  var notes = String(data.notes || '').trim();
  var auth = data._auth || {};
  var record = {
    id: 'CAL_' + dateStr.replace(/-/g, '_'),
    date: dateStr,
    type: type,
    title: title,
    notes: notes,
    updatedBy: String(auth.name || auth.userId || 'Admin'),
    updatedByRole: String(auth.role || 'admin'),
    updatedAt: new Date().toISOString()
  };

  var sheet = getOrCreateSheetWithHeaders('CompanyCalendar', COMPANY_CALENDAR_HEADERS);
  upsertCalendarEventRow(sheet, record);
  return jsonResponse(true, record, 'Calendar day updated.');
}

function handleSaveCalendarBatch(data) {
  var validTypes = ['holiday', 'working', 'half_day', 'event'];
  var auth = data._auth || {};
  var sheet = getOrCreateSheetWithHeaders('CompanyCalendar', COMPANY_CALENDAR_HEADERS);
  var saved = [];

  // Mode A: Explicit array of calendar events ({ events: [{ date, type, title, notes }, ...] })
  if (Array.isArray(data.events) && data.events.length > 0 && !data.startDate) {
    if (data.events.length > 31) {
      return jsonResponse(false, null, 'You can update up to 31 days in a single batch.');
    }
    for (var eIdx = 0; eIdx < data.events.length; eIdx++) {
      var item = data.events[eIdx];
      if (!item || typeof item !== 'object') {
        return jsonResponse(false, null, 'Invalid calendar event item.');
      }
      var evDate = normalizeDateString(item.date);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(evDate)) {
        return jsonResponse(false, null, 'Valid calendar date (YYYY-MM-DD) is required for every event.');
      }
      var evType = String(item.type || data.type || 'holiday').toLowerCase();
      if (validTypes.indexOf(evType) === -1) evType = 'holiday';
      var evTitle = String(item.title || data.title || '').trim() || (
        evType === 'holiday' ? 'Company Holiday' :
        evType === 'working' ? 'Special Working Day' :
        evType === 'half_day' ? 'Half-Day Schedule' : 'Company Event'
      );
      var evRecord = {
        id: 'CAL_' + evDate.replace(/-/g, '_'),
        date: evDate,
        type: evType,
        title: evTitle,
        notes: String(item.notes !== undefined ? item.notes : (data.notes || '')).trim(),
        updatedBy: String(auth.name || auth.userId || 'Admin'),
        updatedByRole: String(auth.role || 'admin'),
        updatedAt: new Date().toISOString()
      };
      upsertCalendarEventRow(sheet, evRecord);
      saved.push(evRecord);
    }
    return jsonResponse(true, saved, 'Updated ' + saved.length + ' calendar day(s).');
  }

  // Mode B: Date range batch ({ startDate, endDate, type, title, notes })
  var startStr = normalizeDateString(data.startDate);
  var endStr = normalizeDateString(data.endDate || data.startDate);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startStr) || !/^\d{4}-\d{2}-\d{2}$/.test(endStr)) {
    return jsonResponse(false, null, 'Valid startDate and endDate (YYYY-MM-DD) are required.');
  }
  var startParts = startStr.split('-').map(Number);
  var endParts = endStr.split('-').map(Number);
  var startD = new Date(startParts[0], startParts[1] - 1, startParts[2]);
  var endD = new Date(endParts[0], endParts[1] - 1, endParts[2]);
  if (endD < startD) {
    return jsonResponse(false, null, 'End date must be on or after start date.');
  }
  var diffDays = Math.round((endD.getTime() - startD.getTime()) / 86400000) + 1;
  if (diffDays > 31) {
    return jsonResponse(false, null, 'You can update up to 31 days in a single batch.');
  }
  var type = String(data.type || 'holiday').toLowerCase();
  if (validTypes.indexOf(type) === -1) type = 'holiday';
  var title = String(data.title || '').trim() || (
    type === 'holiday' ? 'Company Holiday' :
    type === 'working' ? 'Special Working Day' :
    type === 'half_day' ? 'Half-Day Schedule' : 'Company Event'
  );
  var notes = String(data.notes || '').trim();

  for (var i = 0; i < diffDays; i++) {
    var cur = new Date(startD.getTime());
    cur.setDate(startD.getDate() + i);
    var yr = cur.getFullYear();
    var mo = String(cur.getMonth() + 1);
    if (mo.length < 2) mo = '0' + mo;
    var dy = String(cur.getDate());
    if (dy.length < 2) dy = '0' + dy;
    var curStr = yr + '-' + mo + '-' + dy;
    var record = {
      id: 'CAL_' + curStr.replace(/-/g, '_'),
      date: curStr,
      type: type,
      title: title,
      notes: notes,
      updatedBy: String(auth.name || auth.userId || 'Admin'),
      updatedByRole: String(auth.role || 'admin'),
      updatedAt: new Date().toISOString()
    };
    upsertCalendarEventRow(sheet, record);
    saved.push(record);
  }

  return jsonResponse(true, saved, 'Updated ' + saved.length + ' calendar day(s).');
}

function handleDeleteCalendarEvent(data) {
  var sheet = getOrCreateSheetWithHeaders('CompanyCalendar', COMPANY_CALENDAR_HEADERS);
  var targetDate = normalizeDateString(data.date || '');
  var targetId = String(data.id || '').trim();
  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var idCol = headers.indexOf('id');
  var dateCol = headers.indexOf('date');

  for (var i = values.length - 1; i >= 1; i--) {
    var rowDate = normalizeDateString(values[i][dateCol]);
    var rowId = String(values[i][idCol] || '').trim();
    if ((targetDate && rowDate === targetDate) || (targetId && rowId === targetId)) {
      sheet.deleteRow(i + 1);
    }
  }
  return jsonResponse(true, null, 'Calendar day reset to default schedule.');
}

function handleGetCalendarConfig() {
  var weekendDays = [0, 6];
  try {
    var settingsObj = getSettingsObject();
    if (settingsObj && settingsObj.calendarWeekendDays) {
      var parsed = JSON.parse(settingsObj.calendarWeekendDays);
      if (Array.isArray(parsed)) weekendDays = parsed;
    }
  } catch (e) {}
  return jsonResponse(true, { defaultWeekendDays: weekendDays });
}

function handleSaveCalendarConfig(data) {
  var days = Array.isArray(data.defaultWeekendDays)
    ? data.defaultWeekendDays.map(function (n) { return parseInt(n, 10); }).filter(function (n) { return !isNaN(n) && n >= 0 && n <= 6; })
    : [0, 6];
  var sheet = getSheet('Settings');
  var values = sheet.getDataRange().getValues();
  var foundRow = -1;
  for (var r = 1; r < values.length; r++) {
    if (String(values[r][0]) === 'calendarWeekendDays') {
      foundRow = r + 1;
      break;
    }
  }
  var serialized = JSON.stringify(days);
  if (foundRow > 0) {
    sheet.getRange(foundRow, 2).setValue(serialized);
  } else {
    sheet.appendRow(['calendarWeekendDays', serialized]);
  }
  return jsonResponse(true, { defaultWeekendDays: days }, 'Weekly off schedule saved.');
}

