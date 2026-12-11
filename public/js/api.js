/**
 * ============================================================
 * Techythrone Academy — Attendance Management System
 * API Module (api.js) with Local Demo & Google Sheets Sync
 * ============================================================
 */

// ── Secure Multi-Environment API Endpoint ──
const DEFAULT_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxyqfktkAqK3LynXqGNAVWezEGncV0Rnl7upodIJaPxTfWOTdTR6dzWP_7WC4ePDKDh/exec';
const DIRECT_APPS_SCRIPT_URL = DEFAULT_APPS_SCRIPT_URL;

function normalizeAppsScriptUrl(rawValue) {
  if (!rawValue) return null;
  const val = String(rawValue).trim();
  const urlMatch = val.match(/^https:\/\/script\.google\.com\/macros\/s\/([A-Za-z0-9_-]{20,})\/exec\/?$/);
  if (urlMatch) {
    const depId = urlMatch[1];
    return { url: `https://script.google.com/macros/s/${depId}/exec`, deploymentId: depId };
  }
  const idMatch = val.match(/^([A-Za-z0-9_-]{20,})$/);
  if (idMatch) {
    const depId = idMatch[1];
    return { url: `https://script.google.com/macros/s/${depId}/exec`, deploymentId: depId };
  }
  return null;
}

function getActiveDirectUrl() {
  try {
    if (typeof localStorage !== 'undefined') {
      const custom = localStorage.getItem('techy_custom_backend_url');
      const norm = normalizeAppsScriptUrl(custom);
      if (norm) return norm.url;
    }
  } catch (_) {}
  return DEFAULT_APPS_SCRIPT_URL;
}

const API_URL = (function() {
  if (typeof window !== 'undefined' && window.location) {
    // 1. Direct file:// protocol
    if (window.location.protocol === 'file:') {
      return getActiveDirectUrl();
    }
    // 2. Running on alternate port like Live Server (e.g. 5500)
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
      if (window.location.port && window.location.port !== '8000' && window.location.port !== '3000') {
        return 'http://localhost:8000/api';
      }
    }
  }
  return '/api';
})();

// ── HTML Escaping Utility (Globally available for all pages) ──
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
if (typeof window !== 'undefined') {
  window.escapeHtml = escapeHtml;
}

// ── Hierarchy Tier Definitions (Tier 1 is highest, Tier 8 is lowest) ──
const ROLE_TIERS = {
  superadmin: 1,
  admin: 2,
  teamhead: 3,
  teammanager: 4,
  branchhead: 5,
  teamlead: 6,
  instructor: 7,
  trainee: 8
};

function getRoleTier(role) {
  if (!role) return 99;
  const clean = String(role).toLowerCase().replace(/[\s_-]+/g, '');
  if (clean === 'student') return 8;

  // Check dynamically registered roles first
  try {
    const stored = (typeof allRolesList !== 'undefined' && Array.isArray(allRolesList) && allRolesList.length > 0)
      ? allRolesList
      : JSON.parse(localStorage.getItem('techy_roles') || '[]');
    const match = stored.find(r => (r.roleId || '').toLowerCase() === clean);
    if (match && match.hierarchy) return Number(match.hierarchy);
  } catch (e) { }

  if (ROLE_TIERS[clean] !== undefined) return ROLE_TIERS[clean];
  if (clean.includes('super')) return 1;
  if (clean.includes('manager')) return 4;
  if (clean.includes('branch')) return 5;
  if (clean.includes('head')) return 3;
  if (clean.includes('lead')) return 6;
  if (clean.includes('instruct')) return 7;
  if (clean.includes('admin')) return 2;
  return 8;
}

function cleanRoleId(roleId) {
  if (!roleId) return '';
  const clean = String(roleId).toLowerCase().replace(/[\s_-]+/g, '');
  return (clean === 'student') ? 'trainee' : clean;
}

function getDeletedRoleIds() {
  try {
    const raw = (typeof localStorage !== 'undefined') ? localStorage.getItem('techy_deleted_roles') : null;
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.map(x => cleanRoleId(x)).filter(Boolean) : [];
  } catch (e) {
    return [];
  }
}

function markRoleDeletedLocally(roleId) {
  const cid = cleanRoleId(roleId);
  if (!cid || cid === 'superadmin') return;
  try {
    const current = getDeletedRoleIds();
    if (!current.includes(cid)) {
      current.push(cid);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('techy_deleted_roles', JSON.stringify(current));
      }
    }
  } catch (e) {}
}

function unmarkRoleDeletedLocally(roleId) {
  const cid = cleanRoleId(roleId);
  if (!cid) return;
  try {
    const current = getDeletedRoleIds().filter(x => x !== cid);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('techy_deleted_roles', JSON.stringify(current));
    }
  } catch (e) {}
}

function deduplicateRoles(roles) {
  if (!Array.isArray(roles)) return [];
  const deletedSet = new Set(getDeletedRoleIds());
  const seenClean = new Set();
  const result = [];

  for (const r of roles) {
    if (!r || !r.roleId) continue;
    const cid = cleanRoleId(r.roleId);
    if (!cid) continue;

    // Skip roles that have been explicitly deleted (except superadmin)
    if (cid !== 'superadmin' && deletedSet.has(cid)) continue;

    // Discard any duplicate demo roles (superadmin, teammanager, branchhead, student)
    if (seenClean.has(cid)) continue;

    seenClean.add(cid);
    result.push(r);
  }
  return result;
}

function normalizeRoleDataScope(roleId, rawScope) {
  const cid = cleanRoleId(roleId);
  if (cid === 'superadmin') return 'all';
  if (rawScope === 'team' || rawScope === 'all') return rawScope;
  if (typeof getDefaultRoleDataScope === 'function') {
    return getDefaultRoleDataScope(cid);
  }
  return (cid === 'teamlead' || cid === 'instructor') ? 'team' : 'all';
}

function getRoleScopesMap() {
  if (typeof localStorage === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem('techy_role_scopes') || '{}') || {};
  } catch (_) {
    return {};
  }
}

function setRoleScopeLocal(roleId, dataScope) {
  const cid = cleanRoleId(roleId);
  if (!cid || typeof localStorage === 'undefined') return;
  const norm = normalizeRoleDataScope(cid, dataScope);
  try {
    const map = getRoleScopesMap();
    map[cid] = norm;
    localStorage.setItem('techy_role_scopes', JSON.stringify(map));
    const roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');
    const r = roles.find(x => cleanRoleId(x.roleId) === cid);
    if (r) {
      r.dataScope = norm;
      localStorage.setItem('techy_roles', JSON.stringify(roles));
    }
    const session = (typeof getSession === 'function') ? getSession() : null;
    if (session && cleanRoleId(session.userRole) === cid) {
      sessionStorage.setItem('userDataScope', norm);
      localStorage.setItem('userDataScope', norm);
    }
  } catch (_) {}
}

function getLeaderAssignmentsMap() {
  if (typeof localStorage === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem('techy_leader_map') || '{}') || {};
  } catch (_) {
    return {};
  }
}

function setEmployeeLeaderLocal(empId, leaderId) {
  if (!empId || typeof localStorage === 'undefined') return;
  const cleanEmpId = String(empId).trim();
  const cleanLeader = String(leaderId || '').trim();
  try {
    const map = getLeaderAssignmentsMap();
    map[cleanEmpId] = cleanLeader;
    localStorage.setItem('techy_leader_map', JSON.stringify(map));
    const emps = JSON.parse(localStorage.getItem('techy_employees') || '[]');
    const target = emps.find(e => String(e.id) === cleanEmpId);
    if (target) {
      target.leaderId = cleanLeader;
      localStorage.setItem('techy_employees', JSON.stringify(emps));
    }
  } catch (_) {}
}

function wouldCreateLeaderCycle(empId, candidateLeaderId, employeesList) {
  const target = String(empId || '').trim().toUpperCase();
  const cand = String(candidateLeaderId || '').trim().toUpperCase();
  if (!cand) return false;
  if (target === cand) return true;
  const list = Array.isArray(employeesList) ? employeesList : [];
  const leaderMap = getLeaderAssignmentsMap();
  const parentOf = {};
  list.forEach(e => {
    if (!e || !e.id) return;
    const idU = String(e.id).trim().toUpperCase();
    const lid = (leaderMap[e.id] !== undefined ? leaderMap[e.id] : e.leaderId) || '';
    if (lid) parentOf[idU] = String(lid).trim().toUpperCase();
  });
  let cursor = cand;
  const visited = new Set([target]);
  while (cursor) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = parentOf[cursor] || '';
  }
  return false;
}

function resolveCallerTeamScope(enrichedData, employeesOverride) {
  const session = (typeof getSession === 'function') ? getSession() : null;
  const callerId = String(
    (session && session.userId) ||
    (enrichedData && enrichedData.callerId) ||
    (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userId')) ||
    (typeof localStorage !== 'undefined' && localStorage.getItem('userId')) ||
    ''
  ).trim();
  const callerRole = String(
    (session && session.userRole) ||
    (enrichedData && enrichedData.callerRole) ||
    (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userRole')) ||
    (typeof localStorage !== 'undefined' && localStorage.getItem('userRole')) ||
    ''
  ).trim();

  const cleanRole = cleanRoleId(callerRole);
  const tier = getRoleTier(callerRole);
  if (!callerId || callerId.toUpperCase() === 'EMP001' || cleanRole === 'superadmin' || tier === 1) {
    return { isScoped: false, callerId, callerRole, allowedIds: null };
  }

  const scope = (typeof getRoleDataScope === 'function')
    ? getRoleDataScope(callerRole)
    : normalizeRoleDataScope(callerRole, getRoleScopesMap()[cleanRole]);

  if (scope !== 'team') {
    return { isScoped: false, callerId, callerRole, allowedIds: null };
  }

  const allowedIds = (typeof getScopedEmployeeIdsForUser === 'function')
    ? getScopedEmployeeIdsForUser(callerId, employeesOverride)
    : new Set([callerId.toUpperCase()]);

  return { isScoped: true, callerId, callerRole, allowedIds };
}

function applyTeamScopeToReadResult(action, result, enrichedData) {
  if (!result || !result.success) return result;
  const empsSource = (action === 'getEmployees' && Array.isArray(result.data)) ? result.data : undefined;
  const scopeInfo = resolveCallerTeamScope(enrichedData, empsSource);
  if (!scopeInfo.isScoped || !scopeInfo.allowedIds) return result;

  const allowed = scopeInfo.allowedIds;
  const hasId = (id) => Boolean(id) && allowed.has(String(id).trim().toUpperCase());

  if (action === 'getEmployees' && Array.isArray(result.data)) {
    result.data = result.data.filter(e => e && hasId(e.id));
  } else if (action === 'getAllAttendance' && Array.isArray(result.data)) {
    result.data = result.data.filter(r => r && hasId(r.empId));
  } else if (action === 'getAttendanceRatios' && Array.isArray(result.data)) {
    result.data = result.data.filter(r => r && hasId(r.empId || r.id));
  } else if (action === 'getAllLeaves' && Array.isArray(result.data)) {
    result.data = result.data.filter(l => l && hasId(l.empId));
  } else if (action === 'getTasks' && Array.isArray(result.data)) {
    result.data = result.data.filter(t => t && hasId(t.assignedTo));
  } else if (action === 'getAssetAssignments' && Array.isArray(result.data)) {
    result.data = result.data.filter(a => a && hasId(a.empId));
  } else if (action === 'getAssets' && Array.isArray(result.data)) {
    const asgns = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
    const teamAssetIds = new Set(
      asgns
        .filter(a => a && a.status === 'active' && hasId(a.empId))
        .map(a => String(a.assetId))
    );
    result.data = result.data.filter(a => a && (teamAssetIds.has(String(a.assetId)) || hasId(a.assignedTo)));
  } else if (action === 'getDashboardStats' && result.data && typeof result.data === 'object') {
    const emps = JSON.parse(localStorage.getItem('techy_employees') || '[]');
    const scopedEmps = emps.filter(e => e && hasId(e.id) && e.status !== 'inactive');
    const todayRecords = Array.isArray(result.data.todayRecords)
      ? result.data.todayRecords.filter(r => r && hasId(r.empId))
      : [];
    const uniquePresentIds = new Set();
    const uniqueLateIds = new Set();
    todayRecords.forEach(r => {
      const st = String(r.status || '').toLowerCase();
      const idU = String(r.empId || '').trim().toUpperCase();
      if (st === 'late') uniqueLateIds.add(idU);
      else if (st === 'present') uniquePresentIds.add(idU);
    });
    const present = uniquePresentIds.size;
    const late = uniqueLateIds.size;
    const totalEmployees = scopedEmps.length || allowed.size;
    const leaves = JSON.parse(localStorage.getItem('techy_leaves') || '[]');
    const todayStr = new Date().toISOString().split('T')[0];
    const onLeave = leaves.filter(l => l && hasId(l.empId) && l.date === todayStr && String(l.status || '').toLowerCase() === 'approved').length;
    const absent = Math.max(0, totalEmployees - (present + late + onLeave));
    result.data = {
      ...result.data,
      totalEmployees,
      present,
      late,
      absent,
      onLeave,
      todayRecords
    };
  }
  return result;
}

function syncRolePermissionsToLocal(roleId, permissions, dataScope) {
  try {
    const roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');
    const cleanId = String(roleId || '').toLowerCase().replace(/[\s_-]/g, '');
    let r = roles.find(x => (x.roleId || '').toLowerCase().replace(/[\s_-]/g, '') === cleanId);
    const resolvedScope = dataScope !== undefined
      ? normalizeRoleDataScope(cleanId, dataScope)
      : (r ? normalizeRoleDataScope(cleanId, r.dataScope) : normalizeRoleDataScope(cleanId));
    if (r) {
      r.permissions = Array.isArray(permissions) ? [...permissions] : [];
      r.dataScope = resolvedScope;
    } else {
      roles.push({
        roleId: roleId,
        roleName: roleId.charAt(0).toUpperCase() + roleId.slice(1),
        hierarchy: getRoleTier(roleId),
        permissions: Array.isArray(permissions) ? [...permissions] : [],
        dataScope: resolvedScope
      });
    }
    localStorage.setItem('techy_roles', JSON.stringify(roles));
    if (dataScope !== undefined) {
      setRoleScopeLocal(roleId, resolvedScope);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('techy_roles_updated', { detail: { roleId, permissions, dataScope: resolvedScope } }));
    }
  } catch (e) {
    console.warn('Error syncing role permissions locally:', e);
  }
}

// ─────────────────────────────────────────────────────────────
// Demo Local Database (Pre-seeded with Sample Employee & Admin)
// ─────────────────────────────────────────────────────────────
function initDemoDB() {
  if (!localStorage.getItem('techy_db_initialized')) {
    const defaultEmployees = [
      {
        id: 'EMP001',
        name: 'Academy Admin',
        email: 'admin@techythrone.com',
        password: 'admin123',
        department: 'HR & Management',
        phone: '+91 98765 43210',
        role: 'admin',
        joiningDate: '2026-01-10',
        status: 'active'
      },
      {
        id: 'STU001',
        name: 'Rahul Sharma',
        email: 'student@techythrone.com',
        password: 'student123',
        department: 'Software Development',
        phone: '+91 91234 56789',
        role: 'student',
        joiningDate: '2026-02-01',
        status: 'active'
      },
      {
        id: 'STU002',
        name: 'Ananya Verma',
        email: 'ananya@techythrone.com',
        password: 'student123',
        department: 'UI/UX Design',
        phone: '+91 98765 12345',
        role: 'student',
        joiningDate: '2026-02-05',
        status: 'active'
      }
    ];

    const todayStr = new Date().toISOString().split('T')[0];
    const defaultAttendance = [
      {
        recordId: 'ATT001',
        empId: 'STU001',
        name: 'Rahul Sharma',
        department: 'Software Development',
        date: todayStr,
        checkInTime: '09:05 AM',
        checkInAddress: 'Techythrone Academy Campus, Tech Park',
        checkInPhotoUrl: '',
        checkOutTime: '',
        checkOutAddress: '',
        totalHours: '',
        status: 'Present'
      },
      {
        recordId: 'ATT002',
        empId: 'STU002',
        name: 'Ananya Verma',
        department: 'UI/UX Design',
        date: todayStr,
        checkInTime: '09:35 AM',
        checkInAddress: 'Techythrone Academy Campus, Tech Park',
        checkInPhotoUrl: '',
        checkOutTime: '',
        checkOutAddress: '',
        totalHours: '',
        status: 'Late'
      }
    ];

    const defaultLeaves = [
      {
        requestId: 'LR001',
        empId: 'STU001',
        name: 'Rahul Sharma',
        date: '2026-11-20',
        reason: 'College Examination',
        status: 'Pending',
        adminNotes: '',
        requestedAt: todayStr
      }
    ];

    localStorage.setItem('techy_employees', JSON.stringify(defaultEmployees));
    localStorage.setItem('techy_attendance', JSON.stringify(defaultAttendance));
    localStorage.setItem('techy_leaves', JSON.stringify(defaultLeaves));
    localStorage.setItem('techy_settings', JSON.stringify({
      companyName: 'Techythrone Academy',
      officeStartTime: '09:00',
      officeEndTime: '18:00',
      lateThreshold: 15
    }));

    const defaultRoles = [
      { roleId: 'superadmin', roleName: 'Super Admin', hierarchy: 1, dataScope: 'all', permissions: ['dashboard', 'user_management', 'team_management', 'calendar_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management', 'audit_trail', 'branches_classes', 'settings', 'system_configuration'], description: 'Master administrator with full permissions' },
      { roleId: 'admin', roleName: 'Admin', hierarchy: 2, dataScope: 'all', permissions: ['dashboard', 'user_management', 'team_management', 'calendar_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management', 'audit_trail', 'branches_classes', 'settings'], description: 'Platform admin managing users, logs, and settings' },
      { roleId: 'teamhead', roleName: 'Team Head', hierarchy: 3, dataScope: 'all', permissions: ['dashboard', 'user_management', 'team_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'], description: 'Supervises department heads and operational teams' },
      { roleId: 'teammanager', roleName: 'Team Manager', hierarchy: 4, dataScope: 'all', permissions: ['dashboard', 'team_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'task_management'], description: 'Manages team assignments, schedules, and leaves' },
      { roleId: 'branchhead', roleName: 'Branch Head', hierarchy: 5, dataScope: 'all', permissions: ['dashboard', 'attendance_logs', 'leave_applications', 'branches_classes', 'task_management'], description: 'Oversees campus branch operations' },
      { roleId: 'teamlead', roleName: 'Team Lead', hierarchy: 6, dataScope: 'team', permissions: ['dashboard', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'], description: 'Leads assigned team members and monitors attendance, tasks, assets, and leaves' },
      { roleId: 'instructor', roleName: 'Instructor', hierarchy: 7, dataScope: 'team', permissions: ['dashboard', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'], description: 'Mentors assigned cohort and views only their team attendance, tasks, assets, and leaves' },
      { roleId: 'trainee', roleName: 'Trainee', hierarchy: 8, dataScope: 'all', permissions: ['dashboard', 'task_management'], description: 'Standard student / trainee with personal dashboard' }
    ];
    localStorage.setItem('techy_roles', JSON.stringify(defaultRoles));

    const defaultBranches = [
      { branchId: 'BR001', branchName: 'Cyber Defense Academy', branchCode: 'CDA', status: 'active', createdAt: todayStr },
      { branchId: 'BR002', branchName: 'AI & Robotics Lab', branchCode: 'ARL', status: 'active', createdAt: todayStr },
      { branchId: 'BR003', branchName: 'Main Campus - Calicut', branchCode: 'MCC', status: 'active', createdAt: todayStr }
    ];
    localStorage.setItem('techy_branches', JSON.stringify(defaultBranches));

    localStorage.setItem('techy_db_initialized', 'true');
  }

  // Ensure roles and branches exist even if initialized before
  if (!localStorage.getItem('techy_roles')) {
    const defaultRoles = [
      { roleId: 'superadmin', roleName: 'Super Admin', hierarchy: 1, dataScope: 'all', permissions: ['dashboard', 'user_management', 'team_management', 'calendar_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management', 'audit_trail', 'branches_classes', 'settings', 'system_configuration'], description: 'Master administrator with full permissions' },
      { roleId: 'admin', roleName: 'Admin', hierarchy: 2, dataScope: 'all', permissions: ['dashboard', 'user_management', 'team_management', 'calendar_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management', 'audit_trail', 'branches_classes', 'settings'], description: 'Platform admin managing users, logs, and settings' },
      { roleId: 'teamhead', roleName: 'Team Head', hierarchy: 3, dataScope: 'all', permissions: ['dashboard', 'user_management', 'team_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'], description: 'Supervises department heads and operational teams' },
      { roleId: 'teammanager', roleName: 'Team Manager', hierarchy: 4, dataScope: 'all', permissions: ['dashboard', 'team_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'task_management'], description: 'Manages team assignments, schedules, and leaves' },
      { roleId: 'branchhead', roleName: 'Branch Head', hierarchy: 5, dataScope: 'all', permissions: ['dashboard', 'attendance_logs', 'leave_applications', 'branches_classes', 'task_management'], description: 'Oversees campus branch operations' },
      { roleId: 'teamlead', roleName: 'Team Lead', hierarchy: 6, dataScope: 'team', permissions: ['dashboard', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'], description: 'Leads assigned team members and monitors attendance, tasks, assets, and leaves' },
      { roleId: 'instructor', roleName: 'Instructor', hierarchy: 7, dataScope: 'team', permissions: ['dashboard', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'], description: 'Mentors assigned cohort and views only their team attendance, tasks, assets, and leaves' },
      { roleId: 'trainee', roleName: 'Trainee', hierarchy: 8, dataScope: 'all', permissions: ['dashboard', 'task_management'], description: 'Standard student / trainee with personal dashboard' }
    ];
    localStorage.setItem('techy_roles', JSON.stringify(defaultRoles));
  }

  // Ensure Company Calendar storage exists with sensible initial entries
  if (!localStorage.getItem('techy_calendar_config')) {
    localStorage.setItem('techy_calendar_config', JSON.stringify({
      defaultWeekendDays: [0, 6],
      updatedBy: 'System',
      updatedAt: new Date().toISOString()
    }));
  }
  if (!localStorage.getItem('techy_calendar_events')) {
    const now = new Date();
    const yr = now.getFullYear();
    const mo = String(now.getMonth() + 1).padStart(2, '0');
    const nextMoDate = new Date(yr, now.getMonth() + 1, 1);
    const nextYr = nextMoDate.getFullYear();
    const nextMo = String(nextMoDate.getMonth() + 1).padStart(2, '0');
    // Pick a Saturday in the current month for a sample Working Day override
    let sampleSatDay = 12;
    for (let d = 10; d <= 20; d++) {
      if (new Date(yr, now.getMonth(), d).getDay() === 6) { sampleSatDay = d; break; }
    }
    const sampleEvents = [
      {
        id: `CAL_${yr}_${mo}_25`,
        date: `${yr}-${mo}-25`,
        type: 'holiday',
        title: 'Company Holiday',
        notes: 'All offices and campuses closed. Excluded from attendance absence counts.',
        updatedBy: 'Super Admin',
        updatedByRole: 'superadmin',
        updatedAt: new Date().toISOString()
      },
      {
        id: `CAL_${yr}_${mo}_${String(sampleSatDay).padStart(2, '0')}`,
        date: `${yr}-${mo}-${String(sampleSatDay).padStart(2, '0')}`,
        type: 'working',
        title: 'Special Working Saturday',
        notes: 'Project review & sprint showcase day — standard office hours apply.',
        updatedBy: 'Super Admin',
        updatedByRole: 'superadmin',
        updatedAt: new Date().toISOString()
      },
      {
        id: `CAL_${nextYr}_${nextMo}_01`,
        date: `${nextYr}-${nextMo}-01`,
        type: 'event',
        title: 'Monthly All-Hands Townhall',
        notes: 'Academy roadmap & team milestones briefing at 10:30 AM.',
        updatedBy: 'Admin',
        updatedByRole: 'admin',
        updatedAt: new Date().toISOString()
      }
    ];
    localStorage.setItem('techy_calendar_events', JSON.stringify(sampleEvents));
  }
  if (!localStorage.getItem('techy_branches')) {
    const defaultBranches = [
      { branchId: 'BR001', branchName: 'Cyber Defense Academy', branchCode: 'CDA', status: 'active', createdAt: new Date().toISOString().split('T')[0] },
      { branchId: 'BR002', branchName: 'AI & Robotics Lab', branchCode: 'ARL', status: 'active', createdAt: new Date().toISOString().split('T')[0] },
      { branchId: 'BR003', branchName: 'Main Campus - Calicut', branchCode: 'MCC', status: 'active', createdAt: new Date().toISOString().split('T')[0] }
    ];
    localStorage.setItem('techy_branches', JSON.stringify(defaultBranches));
  }

  // Ensure asset categories & sample assets exist
  if (!localStorage.getItem('techy_asset_categories')) {
    const defaultCategories = [
      { categoryId: 'CAT001', name: 'Laptop', icon: 'laptop', description: 'Company laptops and notebooks' },
      { categoryId: 'CAT002', name: 'Mobile Phone', icon: 'smartphone', description: 'Company-issued mobile phones' },
      { categoryId: 'CAT003', name: 'SIM Card', icon: 'wifi', description: 'Company SIM cards and cellular plans' },
      { categoryId: 'CAT004', name: 'Software Subscription', icon: 'key', description: 'Premium AI & design software licenses' },
      { categoryId: 'CAT005', name: 'Tablet', icon: 'tablet', description: 'Company tablets and iPads' },
      { categoryId: 'CAT006', name: 'Monitor', icon: 'monitor', description: 'External monitors and displays' },
      { categoryId: 'CAT007', name: 'Accessories', icon: 'headphones', description: 'Keyboards, mice, headsets, adapters' },
      { categoryId: 'CAT008', name: 'ID Card / Access', icon: 'id-card', description: 'Security access cards and badges' },
      { categoryId: 'CAT009', name: 'Other', icon: 'package', description: 'Miscellaneous organizational assets' }
    ];
    localStorage.setItem('techy_asset_categories', JSON.stringify(defaultCategories));
  }

  if (!localStorage.getItem('techy_assets')) {
    const today = new Date().toISOString().split('T')[0];
    const defaultAssets = [
      {
        assetId: 'AST0001',
        name: 'MacBook Pro 14"',
        categoryId: 'CAT001',
        brand: 'Apple',
        model: 'M3 Pro / 18GB / 512GB',
        serialNumber: 'C02GK9P8MD6R',
        licenseKey: '',
        purchaseDate: '2026-01-15',
        purchaseCost: 199900,
        warrantyExpiry: '2027-01-15',
        status: 'assigned',
        notes: 'Assigned with charger and laptop bag',
        createdAt: today,
        createdBy: 'EMP001'
      },
      {
        assetId: 'AST0002',
        name: 'iPhone 15',
        categoryId: 'CAT002',
        brand: 'Apple',
        model: '128GB Black',
        serialNumber: 'DN6L9P2MXR1',
        licenseKey: '',
        purchaseDate: '2026-02-01',
        purchaseCost: 79900,
        warrantyExpiry: '2027-02-01',
        status: 'assigned',
        notes: 'Company official phone for business calls',
        createdAt: today,
        createdBy: 'EMP001'
      },
      {
        assetId: 'AST0003',
        name: 'Airtel Business 5G SIM',
        categoryId: 'CAT003',
        brand: 'Airtel',
        model: 'Unlimited Calling + 100GB/mo',
        serialNumber: '+91 98765 00112',
        licenseKey: '',
        purchaseDate: '2026-02-01',
        purchaseCost: 999,
        warrantyExpiry: '',
        status: 'assigned',
        notes: 'Corporate postpaid SIM card',
        createdAt: today,
        createdBy: 'EMP001'
      },
      {
        assetId: 'AST0004',
        name: 'ChatGPT Plus Premium',
        categoryId: 'CAT004',
        brand: 'OpenAI',
        model: 'Team / Plus License',
        serialNumber: '',
        licenseKey: 'OPENAI-TEAM-TT-2026-A49X',
        purchaseDate: '2026-01-01',
        purchaseCost: 2000,
        warrantyExpiry: '2026-12-31',
        status: 'assigned',
        notes: 'Assigned for curriculum & code development',
        createdAt: today,
        createdBy: 'EMP001'
      },
      {
        assetId: 'AST0005',
        name: 'Canva Pro Enterprise',
        categoryId: 'CAT004',
        brand: 'Canva',
        model: 'Enterprise Seat',
        serialNumber: '',
        licenseKey: 'CANVA-SEAT-DESIGN-004',
        purchaseDate: '2026-01-10',
        purchaseCost: 4000,
        warrantyExpiry: '2027-01-10',
        status: 'available',
        notes: 'Seat available for marketing / UI team',
        createdAt: today,
        createdBy: 'EMP001'
      },
      {
        assetId: 'AST0006',
        name: 'Dell UltraSharp 27" 4K',
        categoryId: 'CAT006',
        brand: 'Dell',
        model: 'U2723QE',
        serialNumber: 'CN-0Y8K2P-74261-39B',
        licenseKey: '',
        purchaseDate: '2026-01-20',
        purchaseCost: 48000,
        warrantyExpiry: '2029-01-20',
        status: 'available',
        notes: 'Available at Calicut campus workstation 4',
        createdAt: today,
        createdBy: 'EMP001'
      }
    ];
    localStorage.setItem('techy_assets', JSON.stringify(defaultAssets));
  }

  if (!localStorage.getItem('techy_asset_assignments')) {
    const today = new Date().toISOString().split('T')[0];
    const defaultAssignments = [
      {
        assignmentId: 'ASGN0001',
        assetId: 'AST0001',
        empId: 'EMP006',
        assignedDate: '2026-02-10',
        returnDate: '',
        status: 'active',
        notes: 'Assigned for administrative operations',
        assignedBy: 'EMP001'
      },
      {
        assignmentId: 'ASGN0002',
        assetId: 'AST0002',
        empId: 'EMP006',
        assignedDate: '2026-02-10',
        returnDate: '',
        status: 'active',
        notes: 'Official mobile phone',
        assignedBy: 'EMP001'
      },
      {
        assignmentId: 'ASGN0003',
        assetId: 'AST0003',
        empId: 'EMP006',
        assignedDate: '2026-02-10',
        returnDate: '',
        status: 'active',
        notes: 'Official company SIM inserted in iPhone 15',
        assignedBy: 'EMP001'
      },
      {
        assignmentId: 'ASGN0004',
        assetId: 'AST0004',
        empId: 'EMP004',
        assignedDate: '2026-01-20',
        returnDate: '',
        status: 'active',
        notes: 'Granted to UI/UX lead',
        assignedBy: 'EMP001'
      }
    ];
    localStorage.setItem('techy_asset_assignments', JSON.stringify(defaultAssignments));
  }
}
initDemoDB();

// ─────────────────────────────────────────────────────────────
// Core API Caller (with Read Deduplication & Short TTL Cache)
// ─────────────────────────────────────────────────────────────
const _READ_CACHE_ACTIONS = new Set([
  'getEmployees', 'getRoles', 'getBranches', 'getSettings',
  'getAssetCategories', 'getAssets', 'getAssetAssignments',
  'getTasks', 'getDashboardStats', 'getAllLeaves',
  'getCalendarEvents', 'getCalendarConfig'
]);
const _READ_CACHE_TTL_MS = 8000;
const _readResponseCache = new Map();
const _readInflightRequests = new Map();

function invalidateApiReadCache(action = '') {
  if (!action) {
    _readResponseCache.clear();
    return;
  }
  const map = {
    addEmployee: ['getEmployees', 'getDashboardStats'],
    updateEmployee: ['getEmployees', 'getDashboardStats', 'getAttendanceRatios'],
    deleteEmployee: ['getEmployees', 'getDashboardStats', 'getAttendanceRatios'],
    assignTeamMembers: ['getEmployees', 'getDashboardStats', 'getAttendanceRatios', 'getAllAttendance'],
    createRole: ['getRoles'],
    updateRole: ['getRoles'],
    deleteRole: ['getRoles'],
    updateRolePermissions: ['getRoles'],
    assignUserRole: ['getEmployees', 'getRoles'],
    addBranch: ['getBranches'],
    updateBranchStatus: ['getBranches'],
    deleteBranch: ['getBranches'],
    updateSettings: ['getSettings'],
    createTask: ['getTasks'],
    updateTask: ['getTasks'],
    updateTaskStatus: ['getTasks'],
    deleteTask: ['getTasks'],
    checkIn: ['getDashboardStats', 'getAllAttendance', 'getTodayAttendance', 'getAttendance'],
    checkOut: ['getDashboardStats', 'getAllAttendance', 'getTodayAttendance', 'getAttendance'],
    submitLeave: ['getAllLeaves', 'getLeaves'],
    updateLeave: ['getAllLeaves', 'getLeaves', 'getDashboardStats'],
    addAsset: ['getAssets'],
    updateAsset: ['getAssets'],
    deleteAsset: ['getAssets'],
    assignAsset: ['getAssets', 'getAssetAssignments'],
    returnAsset: ['getAssets', 'getAssetAssignments'],
    saveCalendarEvent: ['getCalendarEvents', 'getAttendanceRatios', 'getDashboardStats'],
    saveCalendarBatch: ['getCalendarEvents', 'getAttendanceRatios', 'getDashboardStats'],
    deleteCalendarEvent: ['getCalendarEvents', 'getAttendanceRatios', 'getDashboardStats'],
    saveCalendarConfig: ['getCalendarConfig', 'getCalendarEvents', 'getAttendanceRatios']
  };
  const keys = map[action];
  if (!keys) {
    _readResponseCache.clear();
    return;
  }
  for (const k of [..._readResponseCache.keys()]) {
    if (keys.some(prefix => k.startsWith(prefix + ':'))) {
      _readResponseCache.delete(k);
    }
  }
}

async function apiCall(action, data = {}) {
  const session = (typeof getSession === 'function') ? getSession() : null;
  const callerRole = data.callerRole || (session ? session.userRole : (
    (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userRole')) ||
    (typeof localStorage !== 'undefined' && localStorage.getItem('userRole')) ||
    ''
  ));
  const callerId = data.callerId || (session ? session.userId : (
    (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userId')) ||
    (typeof localStorage !== 'undefined' && localStorage.getItem('userId')) ||
    ''
  ));

  const enrichedData = {
    callerRole,
    callerId,
    ...data
  };

  // Client-Side RBAC Guard for System Configuration Actions
  if (['updateRolePermissions', 'createRole', 'updateRole', 'deleteRole'].includes(action)) {
    const isSuperAdmin = (callerId === 'EMP001') || (cleanRoleId(callerRole) === 'superadmin');
    if (!isSuperAdmin) {
      const perms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
      const hasSysConfig = perms.includes('system_configuration');
      let isCalendarOnlyDelegation = false;

      if (!hasSysConfig && action === 'updateRolePermissions' && data.dataScope === undefined) {
        const callerClean = cleanRoleId(callerRole);
        const callerTier = getRoleTier(callerRole);
        const targetTier = getRoleTier(data.roleId);
        const isAdminDelegator = (callerClean === 'admin' || callerTier === 2) && perms.includes('calendar_management');
        if (isAdminDelegator && targetTier > callerTier) {
          try {
            const cachedRoles = JSON.parse(localStorage.getItem('techy_roles') || '[]');
            const targetRoleDef = cachedRoles.find(r => cleanRoleId(r.roleId) === cleanRoleId(data.roleId));
            if (targetRoleDef && Array.isArray(targetRoleDef.permissions) && Array.isArray(data.permissions)) {
              const prevWithoutCal = targetRoleDef.permissions.filter(p => p !== 'calendar_management').sort().join(',');
              const nextWithoutCal = data.permissions.filter(p => p !== 'calendar_management').sort().join(',');
              isCalendarOnlyDelegation = (prevWithoutCal === nextWithoutCal);
            }
          } catch (_) {}
        }
      }

      if (!hasSysConfig && !isCalendarOnlyDelegation) {
        return { success: false, message: 'Access Denied: Your role does not have the System Configuration permission required to manage roles or permissions.' };
      }
      if (action === 'updateRolePermissions' && !isCalendarOnlyDelegation) {
        for (const p of (data.permissions || [])) {
          if (!perms.includes(p)) {
            return { success: false, message: `Permission ceiling violation: You cannot grant "${p}" because your own role does not have this permission.` };
          }
        }
      }
    }
  }

  // Mobile, tablet, and desktop devices are all allowed to call APIs

  const activeToken = (session && session.userToken) ||
    (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userToken')) ||
    (typeof localStorage !== 'undefined' && localStorage.getItem('userToken')) || '';

  const auditSnap = captureAuditSnapshot(action, enrichedData);

  // If Google Apps Script URL has not been configured yet, or session uses local demo token, use local demo database
  if (!API_URL || API_URL === 'YOUR_GOOGLE_APPS_SCRIPT_URL' || API_URL.startsWith('YOUR_') || String(activeToken).startsWith('demo-token-')) {
    const localRes = handleLocalDemoCall(action, enrichedData);
    if (localRes && localRes.success) {
      recordAuditForMutation(action, enrichedData, localRes, auditSnap, false);
    }
    return localRes;
  }

  // Deduplicate concurrent read calls & serve fresh short-TTL memory cache
  const isCacheableRead = _READ_CACHE_ACTIONS.has(action);
  const cacheKey = isCacheableRead ? `${action}:${JSON.stringify(data || {})}` : '';
  if (isCacheableRead) {
    const cached = _readResponseCache.get(cacheKey);
    if (cached && (Date.now() - cached.ts) < _READ_CACHE_TTL_MS) {
      return cached.result;
    }
    if (_readInflightRequests.has(cacheKey)) {
      return _readInflightRequests.get(cacheKey);
    }
  } else {
    invalidateApiReadCache(action);
  }

  const execRemoteCall = async () => {
  try {
    const session = (typeof getSession === 'function') ? getSession() : null;
    const token = (session && session.userToken) ||
                  (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userToken')) ||
                  (typeof localStorage !== 'undefined' && localStorage.getItem('userToken')) || '';

    const payload = JSON.stringify({
      action: action,
      token: token,
      data: enrichedData,
      ...enrichedData
    });
    let response;
    const directUrl = getActiveDirectUrl();
    const useDirectOverride = (typeof localStorage !== 'undefined' && localStorage.getItem('techy_backend_mode') === 'direct' && directUrl);
    const primaryTarget = useDirectOverride ? directUrl : API_URL;

    try {
      response = await fetch(primaryTarget, {
        method: 'POST',
        body: payload,
      });
      if (!response.ok && primaryTarget !== directUrl) {
        throw new Error(`HTTP ${response.status}`);
      }
    } catch (fetchErr) {
      if (primaryTarget !== directUrl) {
        console.warn(`[API ${action}] Proxy endpoint (${primaryTarget}) unreachable (${fetchErr.message}). Falling back to direct backend.`);
        response = await fetch(directUrl, {
          method: 'POST',
          body: payload,
        });
      } else {
        throw fetchErr;
      }
    }

    if (!response.ok) {
      throw new Error(`Server responded with status ${response.status}`);
    }

    const result = await response.json();
    console.log(`[API ${action}] Result:`, result);

    // If Apps Script hasn't been redeployed with new actions yet, gracefully use local fallback
    if (result && !result.success && result.message && result.message.indexOf('Unknown action:') === 0) {
      console.warn(`[API ${action}] Backend does not recognize action yet, using local fallback.`);
      const fallbackRes = handleLocalDemoCall(action, enrichedData);
      if (fallbackRes && fallbackRes.success) {
        recordAuditForMutation(action, enrichedData, fallbackRes, auditSnap, false);
      }
      return fallbackRes;
    }

    // If unauthorized or session expired, prompt re-login and redirect
    if (result && !result.success && result.message && result.message.startsWith('Unauthorized:')) {
      console.warn('[Security] Unauthorized or expired session token:', result.message);
      if (typeof window !== 'undefined' && window.location && !window.location.pathname.endsWith('index.html')) {
        if (typeof showToast === 'function') {
          showToast('Session expired. Redirecting to login...', 'warning');
        }
        setTimeout(() => {
          if (typeof clearSession === 'function') clearSession();
          if (typeof window.appNavigate === 'function') {
            window.appNavigate('/');
          } else {
            window.location.href = '/';
          }
        }, 1200);
      }
    }

    // Merge custom and renamed roles stored in localStorage with remote roles list
    if (result.success && action === 'getRoles' && Array.isArray(result.data)) {
      try {
        const localRoles = deduplicateRoles(JSON.parse(localStorage.getItem('techy_roles') || '[]'));
        const remoteRoles = deduplicateRoles(result.data);
        const scopeMap = getRoleScopesMap();
        const merged = remoteRoles.map(r => {
          const rClean = cleanRoleId(r.roleId);
          const localMatch = localRoles.find(lr => cleanRoleId(lr.roleId) === rClean);
          const remoteScope = (r.dataScope === 'team' || r.dataScope === 'all') ? r.dataScope : '';
          const resolvedScope = normalizeRoleDataScope(
            rClean,
            remoteScope || scopeMap[rClean] || (localMatch && localMatch.dataScope)
          );
          if (localMatch) {
            return {
              ...localMatch,
              ...r,
              dataScope: resolvedScope,
              // Remote permissions from database take precedence
              permissions: (Array.isArray(r.permissions) && r.permissions.length > 0) ? r.permissions : (localMatch.permissions || [])
            };
          }
          return { ...r, dataScope: resolvedScope };
        });

        // Add any local custom roles that aren't in remote yet
        localRoles.forEach(lr => {
          const lrClean = cleanRoleId(lr.roleId);
          if (!merged.some(m => cleanRoleId(m.roleId) === lrClean)) {
            merged.push({
              ...lr,
              dataScope: normalizeRoleDataScope(lrClean, scopeMap[lrClean] || lr.dataScope)
            });
          }
        });

        const deduplicated = deduplicateRoles(merged);
        deduplicated.sort((a, b) => (Number(a.hierarchy) || 99) - (Number(b.hierarchy) || 99));
        result.data = deduplicated;
        localStorage.setItem('techy_roles', JSON.stringify(deduplicated));
      } catch (e) {
        console.warn('Could not merge local roles with remote:', e);
      }
    }

    if (result.success && action === 'updateRolePermissions') {
      try {
        const roleId = enrichedData.roleId || (enrichedData.data && enrichedData.data.roleId);
        const perms = enrichedData.permissions || (enrichedData.data && enrichedData.data.permissions);
        const dataScope = enrichedData.dataScope !== undefined ? enrichedData.dataScope : (enrichedData.data && enrichedData.data.dataScope);
        if (roleId && Array.isArray(perms)) {
          syncRolePermissionsToLocal(roleId, perms, dataScope);
        } else if (roleId && dataScope !== undefined) {
          setRoleScopeLocal(roleId, dataScope);
        }
      } catch (e) {}
    }

    if (result.success && (action === 'createRole' || action === 'updateRole')) {
      try {
        const roleId = enrichedData.roleId || (result.data && result.data.roleId);
        const dataScope = enrichedData.dataScope !== undefined ? enrichedData.dataScope : (result.data && result.data.dataScope);
        if (roleId && dataScope !== undefined) {
          setRoleScopeLocal(roleId, dataScope);
          if (result.data) result.data.dataScope = normalizeRoleDataScope(roleId, dataScope);
        }
      } catch (e) {}
    }

    // Asset Management, Multi-Login Permission, Leader Assignments & Employee Sync with local storage
    if (result.success) {
      try {
        if (action === 'getEmployees' && Array.isArray(result.data)) {
          const permMap = getMultiLoginPermissionsMap();
          const leaderMap = getLeaderAssignmentsMap();
          const enrichedEmployees = result.data.map(emp => {
            const hasRemoteFlag = emp.allowMultipleLogin !== undefined && emp.allowMultipleLogin !== '';
            const remoteVal = emp.allowMultipleLogin === true || String(emp.allowMultipleLogin).toLowerCase() === 'true';
            const allowed = (emp.id && permMap[emp.id] !== undefined)
              ? Boolean(permMap[emp.id])
              : (hasRemoteFlag ? remoteVal : false);
            if (emp.id && hasRemoteFlag && permMap[emp.id] === undefined) {
              permMap[emp.id] = remoteVal;
            }
            const hasRemoteLeader = emp.leaderId !== undefined && emp.leaderId !== null && String(emp.leaderId).trim() !== '';
            const resolvedLeader = hasRemoteLeader
              ? String(emp.leaderId).trim()
              : (emp.id && leaderMap[emp.id] !== undefined ? String(leaderMap[emp.id] || '').trim() : '');
            if (emp.id && hasRemoteLeader && leaderMap[emp.id] === undefined) {
              leaderMap[emp.id] = resolvedLeader;
            }
            return { ...emp, allowMultipleLogin: allowed, leaderId: resolvedLeader };
          });
          localStorage.setItem('techy_multi_login_perms', JSON.stringify(permMap));
          localStorage.setItem('techy_leader_map', JSON.stringify(leaderMap));
          const scopeCheck = resolveCallerTeamScope(enrichedData, enrichedEmployees);
          if (!scopeCheck.isScoped) {
            localStorage.setItem('techy_employees', JSON.stringify(enrichedEmployees));
          }
          result.data = enrichedEmployees;
        } else if (action === 'updateEmployee') {
          if (enrichedData.id && enrichedData.allowMultipleLogin !== undefined) {
            setUserMultiLoginPermission(enrichedData.id, enrichedData.allowMultipleLogin);
          }
          if (enrichedData.id && enrichedData.leaderId !== undefined) {
            setEmployeeLeaderLocal(enrichedData.id, enrichedData.leaderId);
          }
          if (result.data && result.data.id) {
            result.data.allowMultipleLogin = isUserMultiLoginAllowed(result.data);
            if (enrichedData.leaderId !== undefined) {
              result.data.leaderId = String(enrichedData.leaderId || '').trim();
            }
          }
        } else if (action === 'addEmployee' && result.data && result.data.id) {
          const allowed = Boolean(enrichedData.allowMultipleLogin);
          setUserMultiLoginPermission(result.data.id, allowed);
          result.data.allowMultipleLogin = allowed;
          if (enrichedData.leaderId !== undefined) {
            setEmployeeLeaderLocal(result.data.id, enrichedData.leaderId);
            result.data.leaderId = String(enrichedData.leaderId || '').trim();
          }
        } else if (action === 'assignTeamMembers') {
          const lid = String(enrichedData.leaderId || '').trim();
          const addIds = Array.isArray(enrichedData.addMemberIds) ? enrichedData.addMemberIds : [];
          const removeIds = Array.isArray(enrichedData.removeMemberIds) ? enrichedData.removeMemberIds : [];
          addIds.forEach(id => setEmployeeLeaderLocal(id, lid));
          removeIds.forEach(id => setEmployeeLeaderLocal(id, ''));
          const emps = JSON.parse(localStorage.getItem('techy_employees') || '[]');
          if (Array.isArray(emps) && emps.length > 0) {
            const addSet = new Set(addIds.map(x => String(x).trim()));
            const remSet = new Set(removeIds.map(x => String(x).trim()));
            emps.forEach(e => {
              if (!e || !e.id) return;
              const eid = String(e.id).trim();
              if (addSet.has(eid)) e.leaderId = lid;
              else if (remSet.has(eid)) e.leaderId = '';
            });
            localStorage.setItem('techy_employees', JSON.stringify(emps));
          }
        } else if (action === 'getProfile' && result.data && result.data.id) {
          result.data.allowMultipleLogin = isUserMultiLoginAllowed(result.data);
          const emps = JSON.parse(localStorage.getItem('techy_employees') || '[]');
          const idx = emps.findIndex(e => e.id === result.data.id);
          if (idx !== -1) emps[idx] = { ...emps[idx], ...result.data };
          else emps.push(result.data);
          localStorage.setItem('techy_employees', JSON.stringify(emps));
        } else if (action === 'getTodayAttendance') {
          const empId = enrichedData.empId || (enrichedData.data && enrichedData.data.empId);
          const multiAllowed = isUserMultiLoginAllowed(empId);
          const extraSessions = getExtraDailySessionsForToday(empId);
          if (extraSessions.length > 0) {
            const latestExtra = extraSessions[extraSessions.length - 1];
            result.data = {
              ...latestExtra,
              sessionCount: (result.data ? 1 : 0) + extraSessions.length,
              allowMultipleLogin: multiAllowed
            };
          } else if (result.data) {
            result.data = {
              ...result.data,
              sessionCount: result.data.sessionCount || 1,
              allowMultipleLogin: multiAllowed
            };
          }
        }

        if (action === 'getAssets' && Array.isArray(result.data)) {
          localStorage.setItem('techy_assets', JSON.stringify(result.data));
        } else if (action === 'getAssetCategories' && Array.isArray(result.data) && result.data.length > 0) {
          localStorage.setItem('techy_asset_categories', JSON.stringify(result.data));
        } else if (action === 'getAssetAssignments' && Array.isArray(result.data)) {
          localStorage.setItem('techy_asset_assignments', JSON.stringify(result.data));
        } else if (action === 'addAsset' && result.data) {
          if (!result.data.assetId) {
            result.data.assetId = enrichedData.assetId || ('AST' + String(Date.now()).slice(-4));
          }
          const assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
          const idx = assets.findIndex(a => a.assetId === result.data.assetId);
          if (idx !== -1) assets[idx] = result.data;
          else assets.push(result.data);
          localStorage.setItem('techy_assets', JSON.stringify(assets));
        } else if (action === 'assignAsset' && result.data) {
          if (!result.data.assignmentId) {
            result.data.assignmentId = enrichedData.assignmentId || ('ASGN' + String(Date.now()).slice(-4));
          }
          const asgns = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
          asgns.push(result.data);
          localStorage.setItem('techy_asset_assignments', JSON.stringify(asgns));
          const assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
          const a = assets.find(x => x.assetId === result.data.assetId);
          if (a) { a.status = 'assigned'; localStorage.setItem('techy_assets', JSON.stringify(assets)); }
        } else if (action === 'returnAsset' && result.data) {
          const asgns = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
          const asgn = asgns.find(x => x.assignmentId === result.data.assignmentId);
          if (asgn) { asgn.status = 'returned'; asgn.returnDate = result.data.returnDate || new Date().toISOString().split('T')[0]; }
          localStorage.setItem('techy_asset_assignments', JSON.stringify(asgns));
          const assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
          const a = assets.find(x => x.assetId === (result.data.assetId || (asgn && asgn.assetId)));
          if (a) { a.status = 'available'; localStorage.setItem('techy_assets', JSON.stringify(assets)); }
        }

        // Settings Sync with local storage (plus static/Vercel backend override sync)
        if (action === 'getSettings' && result.data) {
          localStorage.setItem('techy_settings', JSON.stringify(result.data));
          if (result.data.customBackendUrl && localStorage.getItem('techy_backend_mode') === 'direct') {
            const norm = normalizeAppsScriptUrl(result.data.customBackendUrl);
            if (norm) {
              localStorage.setItem('techy_custom_backend_url', norm.url);
            }
          }
        } else if (action === 'updateSettings') {
          const cur = JSON.parse(localStorage.getItem('techy_settings') || '{}');
          localStorage.setItem('techy_settings', JSON.stringify({ ...cur, ...enrichedData }));
        }
        if (action === 'getTasks' && Array.isArray(result.data)) {
          localStorage.setItem('techy_tasks', JSON.stringify(result.data));
        } else if (action === 'createTask' && result.data) {
          const tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
          const created = Array.isArray(result.data) ? result.data : [result.data];
          tasks.unshift(...created);
          localStorage.setItem('techy_tasks', JSON.stringify(tasks));
        } else if (action === 'updateTaskStatus' && result.data) {
          const tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
          const idx = tasks.findIndex(t => t.taskId === result.data.taskId);
          if (idx !== -1) {
            tasks[idx] = { ...tasks[idx], ...enrichedData, ...result.data };
            localStorage.setItem('techy_tasks', JSON.stringify(tasks));
          }
        } else if (action === 'updateTask' && result.data) {
          const tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
          const idx = tasks.findIndex(t => t.taskId === enrichedData.taskId);
          if (idx !== -1) {
            tasks[idx] = { ...tasks[idx], ...enrichedData };
            localStorage.setItem('techy_tasks', JSON.stringify(tasks));
          }
        } else if (action === 'deleteTask') {
          const tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
          const filtered = tasks.filter(t => t.taskId !== enrichedData.taskId);
          localStorage.setItem('techy_tasks', JSON.stringify(filtered));
        }
      } catch (e) {
        console.warn('Error syncing asset action to localStorage:', e);
      }
    }

    // Role Deletion Sync with local storage
    if (action === 'deleteRole') {
      try {
        const deletedId = enrichedData.roleId || (enrichedData.data && enrichedData.data.roleId);
        const cleanId = String(deletedId || '').toLowerCase().replace(/[\s_-]+/g, '');
        const stored = JSON.parse(localStorage.getItem('techy_roles') || '[]');
        const filtered = stored.filter(r => {
          const c = String(r.roleId || '').toLowerCase().replace(/[\s_-]+/g, '');
          return c !== cleanId && r.roleId !== deletedId;
        });
        localStorage.setItem('techy_roles', JSON.stringify(filtered));
      } catch (e) {}

      // If remote returned 'Role not found' or similar, the role is already absent remotely, so treat as successful removal!
      if (!result.success && result.message && (result.message.includes('Role not found') || result.message.includes('not found'))) {
        return { success: true, message: 'Role deleted successfully!' };
      }
    }

    // If remote GAS doesn't have the new management action yet, smoothly fallback locally
    if (!result.success && result.message && result.message.startsWith('Unknown action:')) {
      console.warn(`[API] Remote backend does not have action "${action}" yet. Using local fallback.`);
      const fallbackRes = handleLocalDemoCall(action, enrichedData);
      if (fallbackRes && fallbackRes.success) {
        recordAuditForMutation(action, enrichedData, fallbackRes, auditSnap, false);
      }
      return fallbackRes;
    }

    // Merge remote AuditLogs with any locally recorded entries
    if (result && result.success && action === 'getAuditLogs') {
      try {
        result.data = mergeAndNormalizeAuditLogs(Array.isArray(result.data) ? result.data : []);
      } catch (e) {}
    }

    // Defense-in-depth team scope filtering for scoped roles (even if remote GAS hasn't been redeployed yet)
    if (result && result.success) {
      try {
        applyTeamScopeToReadResult(action, result, enrichedData);
      } catch (e) {}
    }

    // Record Audit Trail entry for successful administrative/operational mutations
    if (result && result.success) {
      recordAuditForMutation(action, enrichedData, result, auditSnap, true);
    }

    if (isCacheableRead && result && result.success) {
      _readResponseCache.set(cacheKey, { ts: Date.now(), result });
    }
    return result;
  } catch (error) {
    console.warn(`[API] Remote call failed for "${action}", attempting local fallback:`, error);
    const fallbackRes = handleLocalDemoCall(action, enrichedData);
    if (fallbackRes && fallbackRes.success) {
      recordAuditForMutation(action, enrichedData, fallbackRes, auditSnap, false);
    }
    return fallbackRes;
  }
  };

  if (isCacheableRead) {
    const p = execRemoteCall().finally(() => _readInflightRequests.delete(cacheKey));
    _readInflightRequests.set(cacheKey, p);
    return p;
  }
  return execRemoteCall();
}

// ─────────────────────────────────────────────────────────────
// Multi-Login Daily Permission & Session Helpers
// ─────────────────────────────────────────────────────────────
function getMultiLoginPermissionsMap() {
  if (typeof localStorage === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem('techy_multi_login_perms') || '{}') || {};
  } catch (_) {
    return {};
  }
}

function setUserMultiLoginPermission(empId, allowed) {
  if (!empId || typeof localStorage === 'undefined') return false;
  const boolVal = allowed === true || String(allowed).toLowerCase() === 'true';
  try {
    const permMap = getMultiLoginPermissionsMap();
    permMap[empId] = boolVal;
    localStorage.setItem('techy_multi_login_perms', JSON.stringify(permMap));

    const employees = JSON.parse(localStorage.getItem('techy_employees') || '[]');
    const idx = employees.findIndex(e => e.id === empId);
    if (idx !== -1) {
      employees[idx].allowMultipleLogin = boolVal;
      localStorage.setItem('techy_employees', JSON.stringify(employees));
    }
  } catch (e) {
    console.warn('Could not persist multi-login permission:', e);
  }
  return boolVal;
}

function isUserMultiLoginAllowed(empObjOrId) {
  if (!empObjOrId) return false;
  const empId = typeof empObjOrId === 'object' ? empObjOrId.id : String(empObjOrId);
  const permMap = getMultiLoginPermissionsMap();
  if (empId && permMap[empId] !== undefined) {
    return Boolean(permMap[empId]);
  }
  if (typeof empObjOrId === 'object' && empObjOrId.allowMultipleLogin !== undefined) {
    return empObjOrId.allowMultipleLogin === true || String(empObjOrId.allowMultipleLogin).toLowerCase() === 'true';
  }
  if (typeof localStorage !== 'undefined' && empId) {
    try {
      const employees = JSON.parse(localStorage.getItem('techy_employees') || '[]');
      const found = employees.find(e => e.id === empId);
      if (found && found.allowMultipleLogin !== undefined) {
        return found.allowMultipleLogin === true || String(found.allowMultipleLogin).toLowerCase() === 'true';
      }
    } catch (_) {}
  }
  return false;
}

function getExtraDailySessionsForToday(empId) {
  if (!empId || typeof localStorage === 'undefined') return [];
  try {
    const todayStr = new Date().toISOString().split('T')[0];
    const store = JSON.parse(localStorage.getItem('techy_extra_daily_sessions') || '{}') || {};
    const key = `${empId}_${todayStr}`;
    return Array.isArray(store[key]) ? store[key] : [];
  } catch (_) {
    return [];
  }
}

function saveExtraDailySessionsForToday(empId, sessionsList) {
  if (!empId || typeof localStorage === 'undefined') return;
  try {
    const todayStr = new Date().toISOString().split('T')[0];
    const store = JSON.parse(localStorage.getItem('techy_extra_daily_sessions') || '{}') || {};
    const key = `${empId}_${todayStr}`;
    store[key] = Array.isArray(sessionsList) ? sessionsList : [];
    localStorage.setItem('techy_extra_daily_sessions', JSON.stringify(store));
  } catch (_) {}
}

if (typeof window !== 'undefined') {
  window.getMultiLoginPermissionsMap = getMultiLoginPermissionsMap;
  window.setUserMultiLoginPermission = setUserMultiLoginPermission;
  window.isUserMultiLoginAllowed = isUserMultiLoginAllowed;
}

// ─────────────────────────────────────────────────────────────
// Local Demo Engine (runs instantly in the browser!)
// ─────────────────────────────────────────────────────────────
function validateAttendanceLocationOnBackend(data, _empWorkMode, settings) {
  const rawLat = data.lat !== undefined ? data.lat : data.latitude;
  const rawLng = data.lng !== undefined ? data.lng : data.longitude;
  const lat = (rawLat !== null && rawLat !== undefined && rawLat !== '' && Number.isFinite(Number(rawLat))) ? Number(rawLat) : null;
  const lng = (rawLng !== null && rawLng !== undefined && rawLng !== '' && Number.isFinite(Number(rawLng))) ? Number(rawLng) : null;
  const validCoords = lat !== null && lng !== null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 && !(Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6);

  if (!validCoords) {
    return {
      valid: false,
      message: data.errorMessage || 'Valid browser location is required. Please allow location access and retry.'
    };
  }

  const rawAcc = data.accuracy;
  const accuracy = (rawAcc !== null && rawAcc !== undefined && rawAcc !== '' && Number.isFinite(Number(rawAcc)) && Number(rawAcc) > 0)
    ? Number(rawAcc) : null;

  const acceptableMax = Number(settings && settings.gpsAcceptableMeters) > 0 ? Number(settings.gpsAcceptableMeters) : 50;
  const classification = (accuracy !== null && accuracy <= acceptableMax) ? 'GPS_VERIFIED' : 'BROWSER_LOCATION';
  const roundedAcc = accuracy !== null ? Math.round(accuracy) : null;
  const statusLabel = roundedAcc !== null
    ? (accuracy <= acceptableMax ? `Browser Location (±${roundedAcc}m)` : `Browser Location (±${roundedAcc}m • Approximate)`)
    : 'Browser Location';

  const gpsTimestamp = data.gpsTimestamp || data.locationTimestamp || (data.timestamp ? new Date(data.timestamp).toISOString() : new Date().toISOString());

  return {
    valid: true,
    lat,
    lng,
    accuracy: roundedAcc !== null ? roundedAcc : '',
    classification,
    source: 'browser_geolocation',
    statusLabel,
    gpsTimestamp,
    serverTimestamp: data.serverTime || new Date().toISOString(),
    verificationStatus: statusLabel
  };
}

function handleLocalDemoCall(action, data) {
  initDemoDB();
  const employees = JSON.parse(localStorage.getItem('techy_employees') || '[]');
  const attendance = JSON.parse(localStorage.getItem('techy_attendance') || '[]');
  const leaves = JSON.parse(localStorage.getItem('techy_leaves') || '[]');
  const settings = JSON.parse(localStorage.getItem('techy_settings') || '{}');
  const todayStr = new Date().toISOString().split('T')[0];

  switch (action) {
    case 'login': {
      const email = (data.email || '').toLowerCase().trim();
      const password = (data.password || '').trim();

      const user = employees.find(e => e.email.toLowerCase() === email && e.password === password);
      if (user) {
        if (user.status === 'inactive') {
          return { success: false, message: 'Your account is deactivated. Contact admin.' };
        }
        return {
          success: true,
          message: 'Login successful!',
          data: {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role, // 'admin' or 'student'
            department: user.department,
            leaderId: user.leaderId || '',
            dataScope: normalizeRoleDataScope(user.role, getRoleScopesMap()[cleanRoleId(user.role)]),
            allowMultipleLogin: isUserMultiLoginAllowed(user),
            token: 'demo-token-' + Date.now()
          }
        };
      }
      return { success: false, message: 'Invalid email or password. Use demo credentials shown below.' };
    }

    case 'getTodayAttendance': {
      const todayRecs = attendance.filter(a => a.empId === data.empId && a.date === todayStr);
      const latestRecord = todayRecs.length > 0 ? todayRecs[todayRecs.length - 1] : null;
      const multiAllowed = isUserMultiLoginAllowed(data.empId);
      if (!latestRecord) {
        return { success: true, data: null };
      }
      return {
        success: true,
        data: {
          ...latestRecord,
          sessionCount: todayRecs.length,
          allowMultipleLogin: multiAllowed
        }
      };
    }

    case 'checkIn': {
      const todayRecs = attendance.filter(a => a.empId === data.empId && a.date === todayStr);
      const emp = employees.find(e => e.id === data.empId);
      const multiAllowed = isUserMultiLoginAllowed(emp || data.empId) || Boolean(data.allowMultipleLogin);

      if (todayRecs.length > 0) {
        const latestRec = todayRecs[todayRecs.length - 1];
        if (!latestRec.checkOutTime) {
          return { success: false, message: 'You are currently checked in. Please check out before starting a new session.' };
        }
        if (!multiAllowed) {
          return { success: false, message: 'You have already checked in today.' };
        }
      }

      const now = new Date();
      const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      let workMode = (emp && emp.workMode) ? String(emp.workMode).toLowerCase().trim() : '';
      if (!workMode && emp) {
        const r = String(emp.role || '').toLowerCase();
        if (r === 'intern' || r === 'trainee' || r === 'student') workMode = 'intern';
      }
      if (!workMode) workMode = 'onsite';

      const locCheck = validateAttendanceLocationOnBackend(data, workMode, settings, null);
      if (!locCheck.valid) {
        return { success: false, message: locCheck.message || 'Valid browser location is required.' };
      }

      let startTimeStr = settings.officeStartTime || '09:00';
      let graceRaw = settings.lateThreshold !== undefined ? settings.lateThreshold : 15;
      if (workMode === 'remote') {
        startTimeStr = settings.remoteStartTime || settings.officeStartTime || '09:30';
        graceRaw = settings.remoteLateThreshold !== undefined ? settings.remoteLateThreshold : graceRaw;
      } else if (workMode === 'hybrid') {
        startTimeStr = settings.hybridStartTime || settings.officeStartTime || '09:30';
        graceRaw = settings.hybridLateThreshold !== undefined ? settings.hybridLateThreshold : graceRaw;
      } else if (workMode === 'intern') {
        startTimeStr = settings.internStartTime || settings.officeStartTime || '10:00';
        graceRaw = settings.internLateThreshold !== undefined ? settings.internLateThreshold : graceRaw;
      }

      const startHour = parseInt(String(startTimeStr).split(':')[0], 10);
      const startMin = parseInt(String(startTimeStr).split(':')[1], 10);
      const graceMin = parseInt(graceRaw, 10);

      const cutoff = new Date();
      cutoff.setHours(startHour, startMin + graceMin, 0, 0);
      const isLate = todayRecs.length === 0 ? (now > cutoff) : false;

      const defaultAddr = `${locCheck.lat}, ${locCheck.lng}`;
      const sessionNumber = todayRecs.length + 1;

      const newRec = {
        recordId: 'ATT' + (attendance.length + 1).toString().padStart(3, '0'),
        empId: data.empId,
        name: emp ? emp.name : data.empId,
        department: emp ? emp.department : 'General',
        date: todayStr,
        sessionNumber,
        sessionCount: sessionNumber,
        allowMultipleLogin: multiAllowed,
        checkInTime: timeStr,
        checkInPhotoUrl: data.photoBase64 || '',
        checkInLat: locCheck.lat,
        checkInLng: locCheck.lng,
        checkInAddress: data.address || defaultAddr,
        checkInAccuracy: locCheck.accuracy,
        checkInClassification: locCheck.classification,
        checkInSource: 'browser_geolocation',
        checkInStatusLabel: locCheck.statusLabel,
        checkInGpsTime: locCheck.gpsTimestamp,
        checkInServerTime: locCheck.serverTimestamp,
        checkInVerification: locCheck.verificationStatus,
        checkOutTime: '',
        checkOutPhotoUrl: '',
        checkOutLat: null,
        checkOutLng: null,
        checkOutAddress: '',
        checkOutAccuracy: '',
        checkOutClassification: '',
        checkOutSource: '',
        checkOutStatusLabel: '',
        checkOutGpsTime: '',
        checkOutServerTime: '',
        checkOutVerification: '',
        totalHours: '',
        status: isLate ? 'Late' : 'Present'
      };

      attendance.push(newRec);
      localStorage.setItem('techy_attendance', JSON.stringify(attendance));
      return { success: true, message: 'Check-in recorded successfully!', data: newRec };
    }

    case 'checkOut': {
      const todayRecs = attendance.filter(a => a.empId === data.empId && a.date === todayStr);
      if (todayRecs.length === 0) {
        return { success: false, message: 'No check-in record found for today.' };
      }
      const rec = [...todayRecs].reverse().find(r => !r.checkOutTime);
      if (!rec) {
        return { success: false, message: 'You have already checked out today.' };
      }

      const emp = employees.find(e => e.id === data.empId);
      const workMode = (emp && emp.workMode) ? String(emp.workMode).toLowerCase().trim() : 'onsite';
      const locCheck = validateAttendanceLocationOnBackend(data, workMode, settings, rec);
      if (!locCheck.valid) {
        return { success: false, message: locCheck.message || 'Valid browser location is required.' };
      }

      const now = new Date();
      rec.checkOutTime = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      rec.checkOutPhotoUrl = data.photoBase64 || '';
      rec.checkOutLat = locCheck.lat;
      rec.checkOutLng = locCheck.lng;
      const defaultOutAddr = `${locCheck.lat}, ${locCheck.lng}`;
      rec.checkOutAddress = data.address || defaultOutAddr;
      rec.checkOutAccuracy = locCheck.accuracy;
      rec.checkOutClassification = locCheck.classification;
      rec.checkOutSource = 'browser_geolocation';
      rec.checkOutStatusLabel = locCheck.statusLabel;
      rec.checkOutGpsTime = locCheck.gpsTimestamp;
      rec.checkOutServerTime = locCheck.serverTimestamp;
      rec.checkOutVerification = locCheck.verificationStatus;
      rec.totalHours = '8.0';
      rec.allowMultipleLogin = isUserMultiLoginAllowed(emp || data.empId);
      rec.sessionCount = todayRecs.length;

      localStorage.setItem('techy_attendance', JSON.stringify(attendance));
      return { success: true, message: 'Check-out recorded successfully!', data: rec };
    }

    case 'getAttendance': {
      const scope = resolveCallerTeamScope(data, employees);
      if (scope.isScoped && data.empId && !scope.allowedIds.has(String(data.empId).trim().toUpperCase())) {
        return { success: false, message: 'Forbidden: You can only view attendance for your assigned team members.' };
      }
      const list = attendance.filter(a => a.empId === data.empId);
      return { success: true, data: list };
    }

    case 'getAllAttendance': {
      const filterDate = data.date || todayStr;
      const scope = resolveCallerTeamScope(data, employees);
      const empMap = {};
      employees.forEach(e => { empMap[e.id] = e; });
      const list = attendance
        .filter(a => a.date === filterDate && (!scope.isScoped || scope.allowedIds.has(String(a.empId || '').trim().toUpperCase())))
        .map(a => {
          const emp = empMap[a.empId];
          return {
            ...a,
            name: emp ? emp.name : a.empId,
            department: emp ? emp.department : 'General'
          };
        });
      return { success: true, data: list };
    }

    case 'getAttendanceRatios': {
      const scope = resolveCallerTeamScope(data, employees);
      const nowD = new Date();
      const targetYear = parseInt(data.year, 10) || nowD.getFullYear();
      const targetMonth = parseInt(data.month, 10) || (nowD.getMonth() + 1);
      const calMetrics = getCalendarWorkingDayMetrics(targetYear, targetMonth);
      const workingDays = calMetrics.totalWorkingDays || 22;
      const leavesAll = JSON.parse(localStorage.getItem('techy_leaves') || '[]');

      const activeEmps = employees.filter(e =>
        e.status !== 'inactive' &&
        (!scope.isScoped || scope.allowedIds.has(String(e.id || '').trim().toUpperCase()))
      );
      const ratios = activeEmps.map(emp => {
        const empAtt = attendance.filter(a => {
          if (a.empId !== emp.id || !a.date) return false;
          const parts = String(a.date).split('-');
          return parts.length >= 2 && parseInt(parts[0], 10) === targetYear && parseInt(parts[1], 10) === targetMonth;
        });
        const empLeaves = leavesAll.filter(l => {
          if (l.empId !== emp.id || String(l.status || '').toLowerCase() !== 'approved' || !l.date) return false;
          const parts = String(l.date).split('-');
          return parts.length >= 2 && parseInt(parts[0], 10) === targetYear && parseInt(parts[1], 10) === targetMonth;
        }).length;
        const present = empAtt.filter(a => (a.status || '').toLowerCase() === 'present').length;
        const late = empAtt.filter(a => (a.status || '').toLowerCase() === 'late').length;
        const total = present + late;
        const absent = Math.max(0, workingDays - total - empLeaves);
        const ratio = workingDays > 0 ? Math.min(100, Math.round(((total + empLeaves) / workingDays) * 100)) : 0;

        return {
          empId: emp.id,
          name: emp.name,
          department: emp.department,
          workingDays: workingDays,
          holidays: calMetrics.holidayCount,
          present: present,
          late: late,
          absent: absent,
          leaves: empLeaves,
          ratio: ratio
        };
      });
      return { success: true, data: ratios };
    }

    case 'getDashboardStats': {
      const scope = resolveCallerTeamScope(data, employees);
      const empMap = {};
      employees.forEach(e => { empMap[e.id] = e; });
      const scopedEmployees = employees.filter(e =>
        !scope.isScoped || scope.allowedIds.has(String(e.id || '').trim().toUpperCase())
      );
      const todayRecords = attendance
        .filter(a => a.date === todayStr && (!scope.isScoped || scope.allowedIds.has(String(a.empId || '').trim().toUpperCase())))
        .map(a => {
          const emp = empMap[a.empId];
          return {
            ...a,
            name: emp ? emp.name : a.empId,
            department: emp ? emp.department : 'General'
          };
        });
      const present = todayRecords.filter(a => (a.status || '').toLowerCase() === 'present').length;
      const late = todayRecords.filter(a => (a.status || '').toLowerCase() === 'late').length;
      const onLeave = leaves.filter(l =>
        l.date === todayStr &&
        (l.status || '').toLowerCase() === 'approved' &&
        (!scope.isScoped || scope.allowedIds.has(String(l.empId || '').trim().toUpperCase()))
      ).length;
      const totalEmployees = scopedEmployees.filter(e => e.status !== 'inactive').length;
      const absent = Math.max(0, totalEmployees - (present + late + onLeave));

      return {
        success: true,
        data: {
          totalEmployees,
          present,
          late,
          absent,
          onLeave,
          todayRecords
        }
      };
    }

    case 'getEmployees': {
      const scope = resolveCallerTeamScope(data, employees);
      const leaderMap = getLeaderAssignmentsMap();
      const enriched = employees
        .filter(e => !scope.isScoped || scope.allowedIds.has(String(e.id || '').trim().toUpperCase()))
        .map(e => ({
          ...e,
          leaderId: leaderMap[e.id] !== undefined ? String(leaderMap[e.id] || '').trim() : String(e.leaderId || '').trim(),
          allowMultipleLogin: isUserMultiLoginAllowed(e)
        }));
      return { success: true, data: enriched };
    }

    case 'addEmployee': {
      const newId = 'EMP' + (employees.length + 1).toString().padStart(3, '0');
      const allowMulti = Boolean(data.allowMultipleLogin);
      const leaderId = String(data.leaderId || '').trim();
      const newEmp = {
        id: newId,
        name: data.name,
        email: data.email,
        password: data.password || 'password123',
        department: data.department || 'HR',
        phone: data.phone || '',
        role: data.role || 'trainee',
        branch: data.branch || '',
        workMode: data.workMode || 'onsite',
        leaderId: leaderId,
        allowMultipleLogin: allowMulti,
        joiningDate: todayStr,
        status: 'active'
      };
      employees.push(newEmp);
      localStorage.setItem('techy_employees', JSON.stringify(employees));
      setUserMultiLoginPermission(newId, allowMulti);
      setEmployeeLeaderLocal(newId, leaderId);
      return { success: true, message: 'Employee added successfully', data: newEmp };
    }

    case 'updateEmployee': {
      const idx = employees.findIndex(e => e.id === data.id);
      if (data.leaderId !== undefined && data.leaderId !== '') {
        if (wouldCreateLeaderCycle(data.id, data.leaderId, employees)) {
          return { success: false, message: 'Invalid Reporting Leader: An employee cannot report to themselves or create a circular reporting loop.' };
        }
      }
      if (data.id && data.allowMultipleLogin !== undefined) {
        setUserMultiLoginPermission(data.id, data.allowMultipleLogin);
      }
      if (data.id && data.leaderId !== undefined) {
        setEmployeeLeaderLocal(data.id, data.leaderId);
      }
      if (idx !== -1) {
        employees[idx] = {
          ...employees[idx],
          ...data,
          leaderId: data.leaderId !== undefined ? String(data.leaderId || '').trim() : String(employees[idx].leaderId || '').trim(),
          allowMultipleLogin: data.allowMultipleLogin !== undefined
            ? Boolean(data.allowMultipleLogin)
            : isUserMultiLoginAllowed(employees[idx])
        };
        localStorage.setItem('techy_employees', JSON.stringify(employees));
        return { success: true, message: 'Employee updated', data: employees[idx] };
      }
      return { success: true, message: 'Employee updated', data: { id: data.id, ...data } };
    }

    case 'assignTeamMembers': {
      const leaderId = String(data.leaderId || '').trim();
      const addIds = Array.isArray(data.addMemberIds) ? data.addMemberIds.map(x => String(x).trim()).filter(Boolean) : [];
      const removeIds = Array.isArray(data.removeMemberIds) ? data.removeMemberIds.map(x => String(x).trim()).filter(Boolean) : [];

      if (leaderId) {
        for (const mid of addIds) {
          if (wouldCreateLeaderCycle(mid, leaderId, employees)) {
            return { success: false, message: `Cannot assign ${mid} under ${leaderId}: self-reporting or circular team chain detected.` };
          }
        }
      }

      let updatedCount = 0;
      addIds.forEach(mid => {
        const emp = employees.find(e => String(e.id) === mid);
        if (emp) {
          emp.leaderId = leaderId;
          updatedCount++;
        }
        setEmployeeLeaderLocal(mid, leaderId);
      });
      removeIds.forEach(mid => {
        const emp = employees.find(e => String(e.id) === mid);
        if (emp && (!leaderId || String(emp.leaderId || '') === leaderId)) {
          emp.leaderId = '';
          updatedCount++;
        }
        setEmployeeLeaderLocal(mid, '');
      });
      localStorage.setItem('techy_employees', JSON.stringify(employees));
      return {
        success: true,
        message: `Team roster updated (${updatedCount} member${updatedCount === 1 ? '' : 's'} updated).`,
        data: { leaderId, addMemberIds: addIds, removeMemberIds: removeIds, updatedCount }
      };
    }

    case 'getRoles': {
      let roles = deduplicateRoles(JSON.parse(localStorage.getItem('techy_roles') || '[]'));
      const scopeMap = getRoleScopesMap();
      const defaultMeta = {
        superadmin: { icon: 'crown', color: '#6D28D9' },
        admin: { icon: 'shield', color: '#6D28D9' },
        teamhead: { icon: 'users', color: '#6D28D9' },
        teammanager: { icon: 'bar-chart', color: '#6D28D9' },
        branchhead: { icon: 'building', color: '#6D28D9' },
        teamlead: { icon: 'target', color: '#6D28D9' },
        instructor: { icon: 'book-open', color: '#6D28D9' },
        trainee: { icon: 'graduation-cap', color: '#6D28D9' }
      };
      roles.forEach(r => {
        const cid = cleanRoleId(r.roleId);
        if (!r.icon) r.icon = (defaultMeta[cid] && defaultMeta[cid].icon) || 'briefcase';
        if (!r.color) r.color = (defaultMeta[cid] && defaultMeta[cid].color) || '#6D28D9';
        r.dataScope = normalizeRoleDataScope(cid, scopeMap[cid] || r.dataScope);
      });
      roles.sort((a, b) => (Number(a.hierarchy) || 99) - (Number(b.hierarchy) || 99));
      localStorage.setItem('techy_roles', JSON.stringify(roles));
      return { success: true, data: roles };
    }

    case 'createRole': {
      const session = (typeof getSession === 'function') ? getSession() : null;
      const callerRole = data.callerRole || (session ? session.userRole : (
        (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userRole')) ||
        (typeof localStorage !== 'undefined' && localStorage.getItem('userRole')) ||
        'superadmin'
      ));
      const callerTier = getRoleTier(callerRole);
      const targetHierarchy = Number(data.hierarchy) || 8;

      if (!data.roleName || !data.roleName.trim()) {
        return { success: false, message: 'Role Name is required.' };
      }
      if (callerTier && targetHierarchy <= callerTier) {
        return { success: false, message: `Hierarchy violation: You cannot create a role at or above your level (Tier ${callerTier}).` };
      }
      if (targetHierarchy < 2) {
        return { success: false, message: 'Tier 1 is permanently reserved for Super Admin.' };
      }

      const roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');

      const callerId = (session && session.userId) || (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userId')) || '';
      const isSuperAdmin = (callerId === 'EMP001') || (callerRole === 'superadmin');
      if (!isSuperAdmin) {
        const callerRoleDef = roles.find(r => r.roleId === callerRole);
        const callerPerms = (callerRoleDef && Array.isArray(callerRoleDef.permissions)) ? callerRoleDef.permissions : [];
        if (!callerPerms.includes('system_configuration')) {
          return { success: false, message: 'Access Denied: Your role does not have the System Configuration permission required to create roles.' };
        }
      }

      const roleId = (data.roleId || data.roleName)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');

      if (!roleId) {
        return { success: false, message: 'Invalid Role Identifier.' };
      }

      unmarkRoleDeletedLocally(roleId);
      const activeRoles = deduplicateRoles(roles);
      if (activeRoles.some(r => cleanRoleId(r.roleId) === cleanRoleId(roleId))) {
        return { success: false, message: `A role with identifier "${roleId}" already exists.` };
      }

      const newRole = {
        roleId: roleId,
        roleName: data.roleName.trim(),
        hierarchy: targetHierarchy,
        icon: data.icon || 'briefcase',
        color: data.color || '#2563EB',
        description: data.description ? data.description.trim() : '',
        dataScope: normalizeRoleDataScope(roleId, data.dataScope),
        permissions: Array.isArray(data.permissions) ? data.permissions : ['dashboard'],
        isCustom: true
      };

      activeRoles.push(newRole);
      activeRoles.sort((a, b) => (Number(a.hierarchy) || 99) - (Number(b.hierarchy) || 99));
      localStorage.setItem('techy_roles', JSON.stringify(activeRoles));
      setRoleScopeLocal(roleId, newRole.dataScope);
      return { success: true, message: 'Role created successfully!', data: newRole };
    }

    case 'updateRole': {
      const session = (typeof getSession === 'function') ? getSession() : null;
      const callerRole = data.callerRole || (session ? session.userRole : (
        (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userRole')) ||
        (typeof localStorage !== 'undefined' && localStorage.getItem('userRole')) ||
        'superadmin'
      ));
      const callerTier = getRoleTier(callerRole);

      if (!data.roleId) return { success: false, message: 'roleId is required' };
      if (data.roleId === 'superadmin') {
        return { success: false, message: 'Super Admin role cannot be modified.' };
      }

      let roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');

      const callerId = (session && session.userId) || (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userId')) || '';
      const isSuperAdmin = (callerId === 'EMP001') || (callerRole === 'superadmin');
      if (!isSuperAdmin) {
        const callerRoleDef = roles.find(r => r.roleId === callerRole);
        const callerPerms = (callerRoleDef && Array.isArray(callerRoleDef.permissions)) ? callerRoleDef.permissions : [];
        if (!callerPerms.includes('system_configuration')) {
          return { success: false, message: 'Access Denied: Your role does not have the System Configuration permission required to edit roles.' };
        }
      }

      let r = roles.find(x => x.roleId === data.roleId);
      if (!r) {
        // Fallback: check default role definitions and clone
        const defaultDef = {
          roleId: data.roleId,
          roleName: data.roleName || data.roleId,
          hierarchy: getRoleTier(data.roleId),
          icon: data.icon || 'users',
          color: data.color || '#2563EB',
          permissions: ['dashboard'],
          description: ''
        };
        roles.push(defaultDef);
        r = defaultDef;
      }

      const currentTier = getRoleTier(r.roleId);
      if (callerTier && currentTier <= callerTier) {
        return { success: false, message: `Hierarchy violation: You cannot edit role "${r.roleName}" (Tier ${currentTier}) which is at or above your level.` };
      }

      const newHierarchy = data.hierarchy !== undefined ? Number(data.hierarchy) : currentTier;
      if (callerTier && newHierarchy <= callerTier) {
        return { success: false, message: `Hierarchy violation: You cannot move a role to Tier ${newHierarchy} (at or above your level).` };
      }
      if (newHierarchy < 2) {
        return { success: false, message: 'Tier 1 is reserved exclusively for Super Admin.' };
      }

      if (data.roleName && data.roleName.trim()) {
        r.roleName = data.roleName.trim();
      }
      r.hierarchy = newHierarchy;
      if (data.icon) r.icon = data.icon;
      if (data.color) r.color = data.color;
      if (data.description !== undefined) r.description = data.description.trim();
      if (data.dataScope !== undefined) {
        r.dataScope = normalizeRoleDataScope(r.roleId, data.dataScope);
        setRoleScopeLocal(r.roleId, r.dataScope);
      }

      roles.sort((a, b) => (Number(a.hierarchy) || 99) - (Number(b.hierarchy) || 99));
      localStorage.setItem('techy_roles', JSON.stringify(roles));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('techy_roles_updated', { detail: { roleId: r.roleId, dataScope: r.dataScope } }));
      }
      return { success: true, message: 'Role details updated successfully!', data: r };
    }

    case 'deleteRole': {
      const session = (typeof getSession === 'function') ? getSession() : null;
      const callerRole = data.callerRole || (session ? session.userRole : (
        (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userRole')) ||
        (typeof localStorage !== 'undefined' && localStorage.getItem('userRole')) ||
        'superadmin'
      ));
      const callerTier = getRoleTier(callerRole);
      const targetClean = cleanRoleId(data.roleId);

      if (!targetClean) {
        return { success: false, message: 'roleId is required.' };
      }
      if (targetClean === 'superadmin') {
        return { success: false, message: 'Super Admin (Tier 1) is a fixed master role and cannot be deleted.' };
      }

      const roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');
      const callerId = (session && session.userId) || (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userId')) || '';
      const isSuperAdmin = (callerId === 'EMP001') || (cleanRoleId(callerRole) === 'superadmin');

      const roleObj = roles.find(x => cleanRoleId(x.roleId) === targetClean);
      const roleTier = (roleObj && Number(roleObj.hierarchy)) ? Number(roleObj.hierarchy) : getRoleTier(data.roleId);
      if (!isSuperAdmin && callerTier && roleTier <= callerTier) {
        return { success: false, message: 'Hierarchy violation: You cannot delete a role at or above your level.' };
      }

      if (!isSuperAdmin) {
        const callerRoleDef = roles.find(r => cleanRoleId(r.roleId) === cleanRoleId(callerRole));
        const callerPerms = (callerRoleDef && Array.isArray(callerRoleDef.permissions)) ? callerRoleDef.permissions : [];
        if (!callerPerms.includes('system_configuration')) {
          return { success: false, message: 'Access Denied: Your role does not have the System Configuration permission required to delete roles.' };
        }
      }

      // Reassign any employees currently assigned to this role to fallback role ('trainee')
      const fallbackRole = data.reassignTo || (targetClean === 'trainee' ? 'member' : 'trainee');
      let reassignedCount = 0;
      employees.forEach(e => {
        if (cleanRoleId(e.role) === targetClean && e.id !== 'EMP001') {
          e.role = fallbackRole;
          reassignedCount++;
        }
      });
      if (reassignedCount > 0) {
        localStorage.setItem('techy_employees', JSON.stringify(employees));
      }

      markRoleDeletedLocally(targetClean);
      const filteredRoles = roles.filter(x => cleanRoleId(x.roleId) !== targetClean && x.roleId !== data.roleId);
      localStorage.setItem('techy_roles', JSON.stringify(filteredRoles));
      return {
        success: true,
        message: 'Role deleted successfully!',
        data: { roleId: data.roleId, reassignedCount }
      };
    }

    case 'updateRolePermissions': {
      const session = (typeof getSession === 'function') ? getSession() : null;
      const callerRole = data.callerRole || (session ? session.userRole : (
        (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userRole')) ||
        (typeof localStorage !== 'undefined' && localStorage.getItem('userRole')) ||
        'superadmin'
      ));
      const callerTier = getRoleTier(callerRole);
      const targetTier = getRoleTier(data.roleId);

      const callerId = (session && session.userId) || (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userId')) || '';
      const isSuperAdmin = (callerId === 'EMP001') || (callerRole === 'superadmin');

      if (data.roleId === 'superadmin') {
        return { success: false, message: 'Super Admin permissions are fixed and cannot be modified.' };
      }
      if (callerTier && targetTier <= callerTier) {
        return { success: false, message: `Hierarchy violation: Role ${callerRole} (Tier ${callerTier}) cannot modify ${data.roleId} (Tier ${targetTier}).` };
      }

      const roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');

      const targetRoleObj = roles.find(x => x.roleId === data.roleId);
      if (!isSuperAdmin) {
        const callerRoleDef = roles.find(r => cleanRoleId(r.roleId) === cleanRoleId(callerRole));
        const callerPerms = (callerRoleDef && Array.isArray(callerRoleDef.permissions)) ? callerRoleDef.permissions : [];
        const hasSysConfig = callerPerms.includes('system_configuration');
        const isAdminDelegator = (cleanRoleId(callerRole) === 'admin' || callerTier === 2) && callerPerms.includes('calendar_management');
        let isCalendarOnlyDelegation = false;

        if (!hasSysConfig && isAdminDelegator && data.dataScope === undefined && targetRoleObj && Array.isArray(targetRoleObj.permissions) && Array.isArray(data.permissions)) {
          const prevWithoutCal = targetRoleObj.permissions.filter(p => p !== 'calendar_management').sort().join(',');
          const nextWithoutCal = data.permissions.filter(p => p !== 'calendar_management').sort().join(',');
          isCalendarOnlyDelegation = (prevWithoutCal === nextWithoutCal);
        }

        if (!hasSysConfig && !isCalendarOnlyDelegation) {
          return { success: false, message: 'Access Denied: Your role does not have the System Configuration permission required to modify permissions.' };
        }

        // Ceiling rule: Caller cannot grant permissions they do not have themselves
        if (!isCalendarOnlyDelegation) {
          for (const p of (data.permissions || [])) {
            if (!callerPerms.includes(p)) {
              return { success: false, message: `Permission ceiling violation: You cannot grant "${p}" because your own role does not have this permission.` };
            }
          }
        }
      }

      const r = targetRoleObj;
      if (r) {
        r.permissions = data.permissions;
        if (data.dataScope !== undefined) {
          r.dataScope = normalizeRoleDataScope(r.roleId, data.dataScope);
          setRoleScopeLocal(r.roleId, r.dataScope);
        }
        localStorage.setItem('techy_roles', JSON.stringify(roles));
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('techy_roles_updated', { detail: { roleId: data.roleId, permissions: data.permissions, dataScope: r.dataScope } }));
        }
        return { success: true, message: 'Role permissions saved successfully!', data: r };
      }
      return { success: false, message: 'Role not found' };
    }

    case 'assignUserRole': {
      const empId = data.userId || data.empId;
      const roleId = data.roleId || data.role;
      const emp = employees.find(e => e.id === empId);
      if (!emp) return { success: false, message: 'User not found' };

      if (empId === 'EMP001' && roleId !== 'superadmin') {
        return { success: false, message: 'The primary admin must remain Super Admin.' };
      }

      const session = (typeof getSession === 'function') ? getSession() : null;
      const callerRole = data.callerRole || (session ? session.userRole : '');
      const callerTier = getRoleTier(callerRole);
      const targetRoleTier = getRoleTier(roleId);
      const targetUserCurrentTier = getRoleTier(emp.role);

      if (callerTier && targetRoleTier <= callerTier) {
        return { success: false, message: `Hierarchy violation: You cannot assign users to a role at or above your level (Tier ${callerTier}).` };
      }
      if (callerTier && targetUserCurrentTier <= callerTier && empId !== session?.userId) {
        return { success: false, message: 'Hierarchy violation: You cannot reassign a user who is at or above your hierarchy level.' };
      }

      emp.role = roleId;
      localStorage.setItem('techy_employees', JSON.stringify(employees));
      return { success: true, message: 'User role updated successfully!' };
    }

    case 'getBranches': {
      const branches = JSON.parse(localStorage.getItem('techy_branches') || '[]');
      return { success: true, data: branches };
    }

    case 'addBranch': {
      const branches = JSON.parse(localStorage.getItem('techy_branches') || '[]');
      const newId = 'BR' + (branches.length + 1).toString().padStart(3, '0');
      const newBranch = {
        branchId: newId,
        branchName: data.name,
        branchCode: (data.code || '').toUpperCase(),
        status: data.status || 'active',
        createdAt: todayStr
      };
      branches.push(newBranch);
      localStorage.setItem('techy_branches', JSON.stringify(branches));
      return { success: true, message: 'Branch created successfully', data: newBranch };
    }

    case 'updateBranchStatus': {
      const branches = JSON.parse(localStorage.getItem('techy_branches') || '[]');
      const bId = data.branchId || data.id;
      const b = branches.find(x => x.branchId === bId);
      if (b) {
        b.status = data.status;
        localStorage.setItem('techy_branches', JSON.stringify(branches));
        return { success: true, message: 'Branch status updated', data: b };
      }
      return { success: false, message: 'Branch not found' };
    }

    case 'deleteBranch': {
      const branches = JSON.parse(localStorage.getItem('techy_branches') || '[]');
      const bId = data.branchId || data.id;
      const idx = branches.findIndex(x => x.branchId === bId);
      if (idx !== -1) {
        branches.splice(idx, 1);
        localStorage.setItem('techy_branches', JSON.stringify(branches));
        return { success: true, message: 'Branch deleted successfully' };
      }
      return { success: false, message: 'Branch not found' };
    }

    case 'deleteEmployee': {
      if (data.id === 'EMP001') {
        return { success: false, message: 'Cannot delete primary admin account' };
      }
      const idx = employees.findIndex(e => e.id === data.id);
      if (idx !== -1) {
        employees.splice(idx, 1);
        localStorage.setItem('techy_employees', JSON.stringify(employees));
        return { success: true, message: 'Employee permanently deleted' };
      }
      return { success: false, message: 'Employee not found' };
    }

    case 'submitLeave': {
      const emp = employees.find(e => e.id === data.empId);
      const newLeave = {
        requestId: 'LR' + (leaves.length + 1).toString().padStart(3, '0'),
        empId: data.empId,
        name: emp ? emp.name : data.empId,
        date: data.date,
        reason: data.reason,
        status: 'Pending',
        adminNotes: '',
        requestedAt: todayStr
      };
      leaves.unshift(newLeave);
      localStorage.setItem('techy_leaves', JSON.stringify(leaves));
      return { success: true, message: 'Leave application submitted!', data: newLeave };
    }

    case 'getLeaves': {
      const scope = resolveCallerTeamScope(data, employees);
      if (scope.isScoped && data.empId && !scope.allowedIds.has(String(data.empId).trim().toUpperCase())) {
        return { success: false, message: 'Forbidden: You can only view leaves for your assigned team members.' };
      }
      const myLeaves = leaves.filter(l => l.empId === data.empId);
      return { success: true, data: myLeaves };
    }

    case 'getAllLeaves': {
      const scope = resolveCallerTeamScope(data, employees);
      const empMap = {};
      employees.forEach(e => { empMap[e.id] = e.name; });
      const enriched = leaves
        .filter(l => !scope.isScoped || scope.allowedIds.has(String(l.empId || '').trim().toUpperCase()))
        .map(l => ({
          ...l,
          employeeName: l.employeeName || empMap[l.empId] || l.name || l.empId,
          name: l.name || empMap[l.empId] || l.employeeName || l.empId
        }));
      return { success: true, data: enriched };
    }

    case 'updateLeave': {
      const reqId = data.requestId || data.leaveId;
      const l = leaves.find(x => x.requestId === reqId);
      if (l) {
        const scope = resolveCallerTeamScope(data, employees);
        if (scope.isScoped) {
          const targetUpper = String(l.empId || '').trim().toUpperCase();
          if (!scope.allowedIds.has(targetUpper)) {
            return { success: false, message: 'Forbidden: You can only review leave requests for your assigned team members.' };
          }
          if (targetUpper === String(scope.callerId || '').trim().toUpperCase()) {
            return { success: false, message: 'Forbidden: You cannot approve or reject your own leave request.' };
          }
        }
        l.status = data.status;
        l.adminNotes = data.adminNotes !== undefined ? data.adminNotes : (data.notes || '');
        localStorage.setItem('techy_leaves', JSON.stringify(leaves));
        return { success: true, message: 'Leave updated!' };
      }
      return { success: false, message: 'Leave request not found' };
    }

    case 'getProfile': {
      const p = employees.find(e => e.id === data.empId);
      return { success: true, data: p || null };
    }

    case 'changePassword': {
      const emp = employees.find(e => e.id === data.empId);
      if (emp) {
        const oldP = data.oldPassword || data.oldPass;
        const newP = data.newPassword || data.newPass;
        if (emp.password && oldP && emp.password !== oldP) {
          return { success: false, message: 'Current password does not match.' };
        }
        emp.password = newP;
        localStorage.setItem('techy_employees', JSON.stringify(employees));
        return { success: true, message: 'Password changed successfully!' };
      }
      return { success: false, message: 'Employee not found' };
    }

    case 'getSettings': {
      return { success: true, data: settings };
    }

    case 'updateSettings': {
      const updated = { ...settings, ...data };
      localStorage.setItem('techy_settings', JSON.stringify(updated));
      return { success: true, message: 'Settings saved', data: updated };
    }

    // ═══════════════════════════════════════════════════════════
    // ASSET MANAGEMENT — Local Demo Handlers
    // ═══════════════════════════════════════════════════════════

    case 'getAssetCategories': {
      let cats = JSON.parse(localStorage.getItem('techy_asset_categories') || '[]');
      return { success: true, data: cats };
    }

    case 'addAssetCategory': {
      let cats = JSON.parse(localStorage.getItem('techy_asset_categories') || '[]');
      const newCat = {
        categoryId: data.categoryId || ('CAT' + String(cats.length + 1).padStart(3, '0')),
        name: data.name,
        icon: data.icon || 'package',
        description: data.description || ''
      };
      cats.push(newCat);
      localStorage.setItem('techy_asset_categories', JSON.stringify(cats));
      return { success: true, message: 'Category added.', data: newCat };
    }

    case 'updateAssetCategory': {
      let cats = JSON.parse(localStorage.getItem('techy_asset_categories') || '[]');
      const cat = cats.find(c => c.categoryId === data.categoryId);
      if (!cat) return { success: false, message: 'Category not found.' };
      cat.name = data.name || cat.name;
      cat.icon = data.icon || cat.icon;
      cat.description = data.description !== undefined ? data.description : cat.description;
      localStorage.setItem('techy_asset_categories', JSON.stringify(cats));
      return { success: true, message: 'Category updated.', data: cat };
    }

    case 'deleteAssetCategory': {
      let cats = JSON.parse(localStorage.getItem('techy_asset_categories') || '[]');
      const assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
      const inUse = assets.filter(a => a.categoryId === data.categoryId).length;
      if (inUse > 0) return { success: false, message: `Cannot delete: ${inUse} asset(s) use this category.` };
      cats = cats.filter(c => c.categoryId !== data.categoryId);
      localStorage.setItem('techy_asset_categories', JSON.stringify(cats));
      return { success: true, message: 'Category deleted.' };
    }

    case 'getAssets': {
      const assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
      const scope = resolveCallerTeamScope(data, employees);
      if (scope.isScoped) {
        const asgns = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
        const allowedAssetIds = new Set(
          asgns
            .filter(a => a.status === 'active' && scope.allowedIds.has(String(a.empId || '').trim().toUpperCase()))
            .map(a => String(a.assetId))
        );
        return { success: true, data: assets.filter(a => allowedAssetIds.has(String(a.assetId))) };
      }
      return { success: true, data: assets };
    }

    case 'addAsset': {
      let assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
      const newAsset = {
        assetId: data.assetId || ('AST' + String(assets.length + 1).padStart(4, '0')),
        name: data.name,
        categoryId: data.categoryId,
        brand: data.brand || '',
        model: data.model || '',
        specifications: data.specifications || data.description || '',
        description: data.specifications || data.description || '',
        serialNumber: data.serialNumber || '',
        licenseKey: data.licenseKey || '',
        purchaseDate: data.purchaseDate || '',
        purchaseCost: data.purchaseCost || 0,
        warrantyExpiry: data.warrantyExpiry || '',
        status: data.status || 'available',
        notes: data.notes || '',
        createdAt: data.createdAt || new Date().toISOString().split('T')[0],
        createdBy: data.createdBy || ''
      };
      assets.push(newAsset);
      localStorage.setItem('techy_assets', JSON.stringify(assets));
      return { success: true, message: 'Asset added.', data: newAsset };
    }

    case 'updateAsset': {
      let assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
      const asset = assets.find(a => a.assetId === data.assetId);
      if (!asset) return { success: false, message: 'Asset not found.' };
      Object.assign(asset, {
        name: data.name || asset.name,
        categoryId: data.categoryId || asset.categoryId,
        brand: data.brand !== undefined ? data.brand : asset.brand,
        model: data.model !== undefined ? data.model : asset.model,
        specifications: data.specifications !== undefined ? data.specifications : (data.description !== undefined ? data.description : asset.specifications),
        description: data.specifications !== undefined ? data.specifications : (data.description !== undefined ? data.description : asset.description),
        serialNumber: data.serialNumber !== undefined ? data.serialNumber : asset.serialNumber,
        licenseKey: data.licenseKey !== undefined ? data.licenseKey : asset.licenseKey,
        purchaseDate: data.purchaseDate !== undefined ? data.purchaseDate : asset.purchaseDate,
        purchaseCost: data.purchaseCost !== undefined ? data.purchaseCost : asset.purchaseCost,
        warrantyExpiry: data.warrantyExpiry !== undefined ? data.warrantyExpiry : asset.warrantyExpiry,
        status: data.status || asset.status,
        notes: data.notes !== undefined ? data.notes : asset.notes
      });
      localStorage.setItem('techy_assets', JSON.stringify(assets));
      return { success: true, message: 'Asset updated.', data: asset };
    }

    case 'deleteAsset': {
      let assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
      const assignments = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
      const activeAsgn = assignments.find(a => a.assetId === data.assetId && a.status === 'active');
      if (activeAsgn) return { success: false, message: 'Cannot delete: Asset is currently assigned.' };
      assets = assets.filter(a => a.assetId !== data.assetId);
      localStorage.setItem('techy_assets', JSON.stringify(assets));
      return { success: true, message: 'Asset deleted.' };
    }

    case 'getAssetAssignments': {
      const assignments = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
      const scope = resolveCallerTeamScope(data, employees);
      if (scope.isScoped) {
        return {
          success: true,
          data: assignments.filter(a => scope.allowedIds.has(String(a.empId || '').trim().toUpperCase()))
        };
      }
      return { success: true, data: assignments };
    }

    case 'assignAsset': {
      let assignments = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
      let assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
      const asset = assets.find(a => a.assetId === data.assetId);
      if (!asset) return { success: false, message: 'Asset not found.' };
      if (asset.status === 'assigned') return { success: false, message: 'Asset is already assigned.' };

      const newAsgn = {
        assignmentId: data.assignmentId || ('ASGN' + String(assignments.length + 1).padStart(4, '0')),
        assetId: data.assetId,
        empId: data.empId,
        assignedDate: data.assignedDate || new Date().toISOString().split('T')[0],
        returnDate: '',
        status: 'active',
        notes: data.notes || '',
        assignedBy: data.assignedBy || ''
      };
      assignments.push(newAsgn);
      localStorage.setItem('techy_asset_assignments', JSON.stringify(assignments));

      asset.status = 'assigned';
      localStorage.setItem('techy_assets', JSON.stringify(assets));

      return { success: true, message: 'Asset assigned.', data: newAsgn };
    }

    case 'returnAsset': {
      let assignments = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
      let assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
      const asgn = assignments.find(a => a.assignmentId === data.assignmentId);
      if (!asgn) return { success: false, message: 'Assignment not found.' };

      asgn.status = 'returned';
      asgn.returnDate = data.returnDate || new Date().toISOString().split('T')[0];
      localStorage.setItem('techy_asset_assignments', JSON.stringify(assignments));

      const asset = assets.find(a => a.assetId === (data.assetId || asgn.assetId));
      if (asset) {
        asset.status = 'available';
        localStorage.setItem('techy_assets', JSON.stringify(assets));
      }

      return { success: true, message: 'Asset returned.', data: asgn };
    }

    // ── Tasks Mock Handlers ──
    case 'getTasks': {
      const tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
      const scope = resolveCallerTeamScope(data, employees);
      if (scope.isScoped) {
        return {
          success: true,
          data: tasks.filter(t => scope.allowedIds.has(String(t.assignedTo || '').trim().toUpperCase()))
        };
      }
      return { success: true, data: tasks };
    }

    case 'createTask': {
      let tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
      const todayStr = new Date().toISOString().split('T')[0];
      const assignees = Array.isArray(data.assignedToList) && data.assignedToList.length > 0
        ? [...new Set(data.assignedToList.map(id => String(id).trim()).filter(Boolean))]
        : (data.assignedTo ? [String(data.assignedTo).trim()] : []);
      if (assignees.length === 0) {
        return { success: false, message: 'At least one assigned employee is required.' };
      }

      const scope = resolveCallerTeamScope(data, employees);
      if (scope.isScoped) {
        const unauthorized = assignees.find(id => !scope.allowedIds.has(String(id).trim().toUpperCase()));
        if (unauthorized) {
          return { success: false, message: 'Forbidden: You can only assign tasks to members of your own team.' };
        }
      }

      let maxNum = tasks.reduce((mx, t) => {
        const m = String(t.taskId || '').match(/^TSK(\d+)$/i);
        return m ? Math.max(mx, parseInt(m[1], 10)) : mx;
      }, tasks.length);

      const created = assignees.map((empId, idx) => {
        const empObj = employees.find(e => e.id === empId);
        maxNum += 1;
        const tid = (assignees.length === 1 && data.taskId && !tasks.some(t => t.taskId === data.taskId))
          ? data.taskId
          : ('TSK' + String(maxNum).padStart(4, '0'));
        return {
          taskId: tid,
          title: data.title,
          description: data.description || '',
          assignedTo: empId,
          assignedToName: empObj ? empObj.name : (data.assignedToName || empId),
          assignedBy: data.assignedBy || 'EMP001',
          assignedByName: data.assignedByName || 'Supervisor',
          department: (data.department && data.department !== 'Multi-Department')
            ? data.department
            : (empObj && empObj.department ? empObj.department : 'General'),
          priority: data.priority || 'medium',
          dueDate: data.dueDate || todayStr,
          status: 'pending',
          progress: 0,
          completionNotes: '',
          createdAt: todayStr,
          updatedAt: todayStr
        };
      });

      tasks.unshift(...created);
      localStorage.setItem('techy_tasks', JSON.stringify(tasks));
      return {
        success: true,
        message: created.length > 1 ? `Task assigned to ${created.length} employees successfully.` : 'Task assigned successfully.',
        data: created.length === 1 ? created[0] : created
      };
    }

    case 'updateTaskStatus': {
      let tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
      const task = tasks.find(t => t.taskId === data.taskId);
      if (!task) return { success: false, message: 'Task not found.' };
      const scope = resolveCallerTeamScope(data, employees);
      if (scope.isScoped && !scope.allowedIds.has(String(task.assignedTo || '').trim().toUpperCase())) {
        return { success: false, message: 'Forbidden: You can only update tasks belonging to your assigned team.' };
      }
      if (data.status) task.status = data.status;
      if (data.progress !== undefined) task.progress = Number(data.progress);
      if (data.completionNotes !== undefined) task.completionNotes = data.completionNotes;
      if (data.adminReply !== undefined) task.adminReply = data.adminReply;
      task.updatedAt = new Date().toISOString().split('T')[0];
      localStorage.setItem('techy_tasks', JSON.stringify(tasks));
      return { success: true, message: 'Task status updated.', data: task };
    }

    case 'updateTask': {
      let tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
      const idx = tasks.findIndex(t => t.taskId === data.taskId);
      if (idx === -1) return { success: false, message: 'Task not found.' };
      const scope = resolveCallerTeamScope(data, employees);
      if (scope.isScoped) {
        const curTarget = String(tasks[idx].assignedTo || '').trim().toUpperCase();
        const nextTarget = String(data.assignedTo || tasks[idx].assignedTo || '').trim().toUpperCase();
        if (!scope.allowedIds.has(curTarget) || !scope.allowedIds.has(nextTarget)) {
          return { success: false, message: 'Forbidden: You can only edit tasks for members of your own team.' };
        }
      }
      tasks[idx] = { ...tasks[idx], ...data, updatedAt: new Date().toISOString().split('T')[0] };
      localStorage.setItem('techy_tasks', JSON.stringify(tasks));
      return { success: true, message: 'Task updated successfully.', data: tasks[idx] };
    }

    case 'deleteTask': {
      let tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
      const existing = tasks.find(t => t.taskId === data.taskId);
      const scope = resolveCallerTeamScope(data, employees);
      if (existing && scope.isScoped && !scope.allowedIds.has(String(existing.assignedTo || '').trim().toUpperCase())) {
        return { success: false, message: 'Forbidden: You can only delete tasks assigned to your team.' };
      }
      tasks = tasks.filter(t => t.taskId !== data.taskId);
      localStorage.setItem('techy_tasks', JSON.stringify(tasks));
      return { success: true, message: 'Task deleted successfully.' };
    }

    case 'getAuditLogs': {
      const merged = mergeAndNormalizeAuditLogs([]);
      return { success: true, data: merged };
    }

    case 'logAuditEvent': {
      const entry = saveLocalAuditLog(data);
      return { success: true, data: entry };
    }

    case 'getCalendarEvents': {
      let events = [];
      try {
        events = JSON.parse(localStorage.getItem('techy_calendar_events') || '[]');
      } catch (_) { events = []; }
      if (data && data.year) {
        const yr = String(data.year);
        const mo = data.month ? String(data.month).padStart(2, '0') : '';
        events = events.filter(ev => {
          const d = String(ev.date || '');
          if (mo) return d.startsWith(`${yr}-${mo}-`);
          return d.startsWith(`${yr}-`);
        });
      }
      events.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
      return { success: true, data: events };
    }

    case 'saveCalendarEvent': {
      if (typeof canManageCalendar === 'function' && !canManageCalendar()) {
        return { success: false, message: 'Forbidden: Your role does not have permission to edit the Company Calendar.' };
      }
      const dateStr = String(data.date || '').trim().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        return { success: false, message: 'Please provide a valid date (YYYY-MM-DD).' };
      }
      const validTypes = ['holiday', 'working', 'half_day', 'event'];
      const type = validTypes.includes(String(data.type || '').toLowerCase()) ? String(data.type).toLowerCase() : 'holiday';
      const title = String(data.title || '').trim() || (
        type === 'holiday' ? 'Company Holiday' :
        type === 'working' ? 'Special Working Day' :
        type === 'half_day' ? 'Half-Day Schedule' : 'Company Event'
      );
      const notes = String(data.notes || '').trim();
      let events = [];
      try { events = JSON.parse(localStorage.getItem('techy_calendar_events') || '[]'); } catch (_) { events = []; }
      const id = `CAL_${dateStr.replace(/-/g, '_')}`;
      const session = (typeof getSession === 'function') ? getSession() : null;
      const record = {
        id,
        date: dateStr,
        type,
        title,
        notes,
        updatedBy: data.updatedBy || (session && session.userName) || 'Admin',
        updatedByRole: data.callerRole || (session && session.userRole) || 'admin',
        updatedAt: new Date().toISOString()
      };
      const idx = events.findIndex(e => String(e.date || '').slice(0, 10) === dateStr);
      if (idx !== -1) events[idx] = record;
      else events.push(record);
      events.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
      localStorage.setItem('techy_calendar_events', JSON.stringify(events));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('techy_calendar_updated', { detail: { date: dateStr, record } }));
      }
      return { success: true, data: record, message: `Marked ${dateStr} as ${title}.` };
    }

    case 'saveCalendarBatch': {
      if (typeof canManageCalendar === 'function' && !canManageCalendar()) {
        return { success: false, message: 'Forbidden: Your role does not have permission to edit the Company Calendar.' };
      }
      const startStr = String(data.startDate || '').trim().slice(0, 10);
      const endStr = String(data.endDate || startStr).trim().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(startStr) || !/^\d{4}-\d{2}-\d{2}$/.test(endStr)) {
        return { success: false, message: 'Please provide valid start and end dates.' };
      }
      const startD = new Date(startStr + 'T00:00:00');
      const endD = new Date(endStr + 'T00:00:00');
      if (endD < startD) {
        return { success: false, message: 'End date must be on or after the start date.' };
      }
      const diffDays = Math.round((endD - startD) / 86400000) + 1;
      if (diffDays > 31) {
        return { success: false, message: 'You can mark up to 31 consecutive days at once.' };
      }
      const validTypes = ['holiday', 'working', 'half_day', 'event'];
      const type = validTypes.includes(String(data.type || '').toLowerCase()) ? String(data.type).toLowerCase() : 'holiday';
      const title = String(data.title || '').trim() || (
        type === 'holiday' ? 'Company Holiday' :
        type === 'working' ? 'Special Working Day' :
        type === 'half_day' ? 'Half-Day Schedule' : 'Company Event'
      );
      const notes = String(data.notes || '').trim();
      const session = (typeof getSession === 'function') ? getSession() : null;
      let events = [];
      try { events = JSON.parse(localStorage.getItem('techy_calendar_events') || '[]'); } catch (_) { events = []; }

      const saved = [];
      for (let i = 0; i < diffDays; i++) {
        const cur = new Date(startD.getTime());
        cur.setDate(startD.getDate() + i);
        const curStr = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
        const record = {
          id: `CAL_${curStr.replace(/-/g, '_')}`,
          date: curStr,
          type,
          title,
          notes,
          updatedBy: data.updatedBy || (session && session.userName) || 'Admin',
          updatedByRole: data.callerRole || (session && session.userRole) || 'admin',
          updatedAt: new Date().toISOString()
        };
        const idx = events.findIndex(e => String(e.date || '').slice(0, 10) === curStr);
        if (idx !== -1) events[idx] = record;
        else events.push(record);
        saved.push(record);
      }
      events.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
      localStorage.setItem('techy_calendar_events', JSON.stringify(events));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('techy_calendar_updated', { detail: { count: saved.length } }));
      }
      return { success: true, data: saved, message: `Updated ${saved.length} calendar day${saved.length === 1 ? '' : 's'}.` };
    }

    case 'deleteCalendarEvent': {
      if (typeof canManageCalendar === 'function' && !canManageCalendar()) {
        return { success: false, message: 'Forbidden: Your role does not have permission to edit the Company Calendar.' };
      }
      const targetDate = String(data.date || '').trim().slice(0, 10);
      const targetId = String(data.id || '').trim();
      let events = [];
      try { events = JSON.parse(localStorage.getItem('techy_calendar_events') || '[]'); } catch (_) { events = []; }
      const next = events.filter(e => {
        if (targetDate && String(e.date || '').slice(0, 10) === targetDate) return false;
        if (targetId && e.id === targetId) return false;
        return true;
      });
      localStorage.setItem('techy_calendar_events', JSON.stringify(next));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('techy_calendar_updated', { detail: { deleted: targetDate || targetId } }));
      }
      return { success: true, message: 'Calendar day reset to default schedule.' };
    }

    case 'getCalendarConfig': {
      let cfg = { defaultWeekendDays: [0, 6] };
      try {
        const stored = JSON.parse(localStorage.getItem('techy_calendar_config') || 'null');
        if (stored && Array.isArray(stored.defaultWeekendDays)) cfg = stored;
      } catch (_) {}
      return { success: true, data: cfg };
    }

    case 'saveCalendarConfig': {
      if (typeof canManageCalendar === 'function' && !canManageCalendar()) {
        return { success: false, message: 'Forbidden: Your role does not have permission to update calendar settings.' };
      }
      const days = Array.isArray(data.defaultWeekendDays)
        ? data.defaultWeekendDays.map(n => parseInt(n, 10)).filter(n => !isNaN(n) && n >= 0 && n <= 6)
        : [0, 6];
      const session = (typeof getSession === 'function') ? getSession() : null;
      const cfg = {
        defaultWeekendDays: [...new Set(days)],
        updatedBy: (session && session.userName) || 'Admin',
        updatedAt: new Date().toISOString()
      };
      localStorage.setItem('techy_calendar_config', JSON.stringify(cfg));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('techy_calendar_updated', { detail: { config: cfg } }));
      }
      return { success: true, data: cfg, message: 'Weekly off schedule saved.' };
    }

    case 'logout':
      return { success: true, data: null, message: 'Logged out successfully.' };

    default:
      return { success: false, message: 'Action not supported: ' + action };
  }
}

// ─────────────────────────────────────────────────────────────
// Public Wrappers
// ─────────────────────────────────────────────────────────────
async function login(email, password) {
  return apiCall('login', { email, password });
}

async function getEmployees() {
  return apiCall('getEmployees');
}

async function addEmployee(data) {
  return apiCall('addEmployee', data);
}

async function updateEmployee(id, data) {
  if (id && data && data.allowMultipleLogin !== undefined) {
    setUserMultiLoginPermission(id, data.allowMultipleLogin);
  }
  return apiCall('updateEmployee', { id, ...data });
}

async function deleteEmployee(id) {
  return apiCall('deleteEmployee', { id });
}

async function checkIn(empId, photoBase64, lat, lng, address, locMeta = {}) {
  invalidateApiReadCache('checkIn');
  const session = (typeof getSession === 'function') ? getSession() : null;
  const token = (session && session.userToken) ||
                (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userToken')) ||
                (typeof localStorage !== 'undefined' && localStorage.getItem('userToken')) || '';

  const nLat = (lat !== null && lat !== undefined && lat !== '') ? Number(lat) : NaN;
  const nLng = (lng !== null && lng !== undefined && lng !== '') ? Number(lng) : NaN;
  const hasValidCoords = Number.isFinite(nLat) && Number.isFinite(nLng) && !(Math.abs(nLat) < 1e-6 && Math.abs(nLng) < 1e-6);

  if (!hasValidCoords) {
    return {
      success: false,
      message: (locMeta && locMeta.errorMessage) || 'Browser location is required. Please allow location access and retry.'
    };
  }

  const accuracyNum = (locMeta && locMeta.accuracy !== null && locMeta.accuracy !== undefined && Number.isFinite(Number(locMeta.accuracy)) && Number(locMeta.accuracy) > 0)
    ? Number(locMeta.accuracy)
    : 100;
  const timestampVal = (locMeta && (locMeta.timestamp || locMeta.capturedAtMs || locMeta.gpsTimestamp)) || Date.now();
  const gpsTimestampIso = (locMeta && locMeta.gpsTimestamp) || new Date(timestampVal).toISOString();
  const multiAllowed = isUserMultiLoginAllowed(empId);

  const recordLocalMultiSessionCheckIn = (serverVerif) => {
    const extraSessions = getExtraDailySessionsForToday(empId);
    const openExtra = [...extraSessions].reverse().find(s => !s.checkOutTime);
    if (openExtra) {
      return {
        success: false,
        message: 'You are currently checked in. Please check out before starting a new session.'
      };
    }
    const localRes = handleLocalDemoCall('checkIn', {
      empId,
      photoBase64,
      lat: nLat,
      lng: nLng,
      address,
      accuracy: accuracyNum,
      allowMultipleLogin: true,
      classification: (serverVerif && serverVerif.classification) || (locMeta && locMeta.classification) || 'BROWSER_LOCATION',
      gpsTimestamp: (serverVerif && serverVerif.location_timestamp) || gpsTimestampIso,
      source: 'browser_geolocation',
      statusLabel: (serverVerif && serverVerif.status_label) || (locMeta && locMeta.statusLabel) || '',
      serverTime: (serverVerif && serverVerif.server_time) || new Date().toISOString()
    });
    if (localRes && localRes.success && localRes.data) {
      extraSessions.push(localRes.data);
      saveExtraDailySessionsForToday(empId, extraSessions);
      return {
        ...localRes,
        data: {
          ...localRes.data,
          sessionCount: extraSessions.length + 1,
          allowMultipleLogin: true
        }
      };
    }
    return localRes;
  };

  let serverVerification = null;
  try {
    const res = await fetch('/api/attendance/check-in', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        empId,
        token,
        photoBase64: photoBase64 || '',
        latitude: nLat,
        longitude: nLng,
        accuracy: accuracyNum,
        timestamp: timestampVal,
        address: address || '',
        allowMultipleLogin: multiAllowed
      })
    });
    if (res && res.ok) {
      const json = await res.json();
      if (json && json.locationVerification) {
        serverVerification = json.locationVerification;
      }
      if (json && json.remoteResult && json.remoteResult.success) {
        try {
          handleLocalDemoCall('checkIn', {
            empId,
            photoBase64,
            lat: nLat,
            lng: nLng,
            address,
            accuracy: accuracyNum,
            allowMultipleLogin: multiAllowed,
            classification: (serverVerification && serverVerification.classification) || (locMeta && locMeta.classification) || 'BROWSER_LOCATION',
            gpsTimestamp: (serverVerification && serverVerification.location_timestamp) || gpsTimestampIso,
            source: 'browser_geolocation',
            statusLabel: (serverVerification && serverVerification.status_label) || (locMeta && locMeta.statusLabel) || '',
            serverTime: (serverVerification && serverVerification.server_time) || new Date().toISOString()
          });
        } catch (_) {}
        return {
          ...json.remoteResult,
          data: {
            ...(json.remoteResult.data || {}),
            checkInLat: nLat,
            checkInLng: nLng,
            checkInAccuracy: accuracyNum,
            checkInGpsTime: (serverVerification && serverVerification.location_timestamp) || gpsTimestampIso,
            checkInStatusLabel: serverVerification ? serverVerification.status_label : undefined,
            checkInSource: 'browser_geolocation',
            allowMultipleLogin: multiAllowed
          },
          locationVerification: serverVerification
        };
      }
      if (
        multiAllowed &&
        json &&
        json.remoteResult &&
        !json.remoteResult.success &&
        String(json.remoteResult.message || '').toLowerCase().includes('already checked in')
      ) {
        return recordLocalMultiSessionCheckIn(serverVerification);
      }
    }
  } catch (err) {
    console.warn('[checkIn] Route handler fallback to apiCall:', err);
  }

  const directRes = await apiCall('checkIn', {
    empId,
    photoBase64,
    lat: nLat,
    lng: nLng,
    address,
    accuracy: accuracyNum,
    allowMultipleLogin: multiAllowed,
    classification: (serverVerification && serverVerification.classification) || (locMeta && locMeta.classification) || 'BROWSER_LOCATION',
    gpsTimestamp: (serverVerification && serverVerification.location_timestamp) || gpsTimestampIso,
    locationTimestamp: (serverVerification && serverVerification.location_timestamp) || gpsTimestampIso,
    source: 'browser_geolocation',
    statusLabel: (serverVerification && serverVerification.status_label) || (locMeta && locMeta.statusLabel) || '',
    serverTime: (serverVerification && serverVerification.server_time) || new Date().toISOString()
  });

  if (
    multiAllowed &&
    directRes &&
    !directRes.success &&
    String(directRes.message || '').toLowerCase().includes('already checked in')
  ) {
    return recordLocalMultiSessionCheckIn(serverVerification);
  }

  return directRes;
}

async function checkOut(empId, photoBase64, lat, lng, address, locMeta = {}) {
  invalidateApiReadCache('checkOut');
  const session = (typeof getSession === 'function') ? getSession() : null;
  const token = (session && session.userToken) ||
                (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userToken')) ||
                (typeof localStorage !== 'undefined' && localStorage.getItem('userToken')) || '';

  const nLat = (lat !== null && lat !== undefined && lat !== '') ? Number(lat) : NaN;
  const nLng = (lng !== null && lng !== undefined && lng !== '') ? Number(lng) : NaN;
  const hasValidCoords = Number.isFinite(nLat) && Number.isFinite(nLng) && !(Math.abs(nLat) < 1e-6 && Math.abs(nLng) < 1e-6);

  if (!hasValidCoords) {
    return {
      success: false,
      message: (locMeta && locMeta.errorMessage) || 'Browser location is required. Please allow location access and retry.'
    };
  }

  const accuracyNum = (locMeta && locMeta.accuracy !== null && locMeta.accuracy !== undefined && Number.isFinite(Number(locMeta.accuracy)) && Number(locMeta.accuracy) > 0)
    ? Number(locMeta.accuracy)
    : 100;
  const timestampVal = (locMeta && (locMeta.timestamp || locMeta.capturedAtMs || locMeta.gpsTimestamp)) || Date.now();
  const gpsTimestampIso = (locMeta && locMeta.gpsTimestamp) || new Date(timestampVal).toISOString();
  const multiAllowed = isUserMultiLoginAllowed(empId);

  const completeLocalExtraSessionCheckOut = (serverVerif) => {
    const extraSessions = getExtraDailySessionsForToday(empId);
    const openIdx = extraSessions.findIndex(s => !s.checkOutTime);
    if (openIdx === -1) return null;
    const localRes = handleLocalDemoCall('checkOut', {
      empId,
      photoBase64,
      lat: nLat,
      lng: nLng,
      address,
      accuracy: accuracyNum,
      classification: (serverVerif && serverVerif.classification) || (locMeta && locMeta.classification) || 'BROWSER_LOCATION',
      gpsTimestamp: (serverVerif && serverVerif.location_timestamp) || gpsTimestampIso,
      source: 'browser_geolocation',
      statusLabel: (serverVerif && serverVerif.status_label) || (locMeta && locMeta.statusLabel) || '',
      serverTime: (serverVerif && serverVerif.server_time) || new Date().toISOString()
    });
    const nowTimeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    extraSessions[openIdx] = {
      ...extraSessions[openIdx],
      ...(localRes && localRes.data ? localRes.data : {}),
      checkOutTime: (localRes && localRes.data && localRes.data.checkOutTime) || nowTimeStr,
      checkOutLat: nLat,
      checkOutLng: nLng,
      checkOutAddress: address || `${nLat}, ${nLng}`,
      checkOutAccuracy: accuracyNum,
      checkOutGpsTime: (serverVerif && serverVerif.location_timestamp) || gpsTimestampIso,
      checkOutStatusLabel: (serverVerif && serverVerif.status_label) || (locMeta && locMeta.statusLabel) || '',
      checkOutSource: 'browser_geolocation',
      totalHours: (localRes && localRes.data && localRes.data.totalHours) || '4.0',
      allowMultipleLogin: true
    };
    saveExtraDailySessionsForToday(empId, extraSessions);
    return {
      success: true,
      message: 'Check-out recorded successfully!',
      data: extraSessions[openIdx]
    };
  };

  // If there is an active extra multi-login session open today, complete it first
  const extraSessions = getExtraDailySessionsForToday(empId);
  if (extraSessions.some(s => !s.checkOutTime)) {
    const completed = completeLocalExtraSessionCheckOut(null);
    if (completed) return completed;
  }

  let serverVerification = null;
  try {
    const res = await fetch('/api/attendance/check-out', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        empId,
        token,
        photoBase64: photoBase64 || '',
        latitude: nLat,
        longitude: nLng,
        accuracy: accuracyNum,
        timestamp: timestampVal,
        address: address || '',
        allowMultipleLogin: multiAllowed
      })
    });
    if (res && res.ok) {
      const json = await res.json();
      if (json && json.locationVerification) {
        serverVerification = json.locationVerification;
      }
      if (json && json.remoteResult && json.remoteResult.success) {
        try {
          handleLocalDemoCall('checkOut', {
            empId,
            photoBase64,
            lat: nLat,
            lng: nLng,
            address,
            accuracy: accuracyNum,
            classification: (serverVerification && serverVerification.classification) || (locMeta && locMeta.classification) || 'BROWSER_LOCATION',
            gpsTimestamp: (serverVerification && serverVerification.location_timestamp) || gpsTimestampIso,
            source: 'browser_geolocation',
            statusLabel: (serverVerification && serverVerification.status_label) || (locMeta && locMeta.statusLabel) || '',
            serverTime: (serverVerification && serverVerification.server_time) || new Date().toISOString()
          });
        } catch (_) {}
        return {
          ...json.remoteResult,
          data: {
            ...(json.remoteResult.data || {}),
            checkOutLat: nLat,
            checkOutLng: nLng,
            checkOutAccuracy: accuracyNum,
            checkOutGpsTime: (serverVerification && serverVerification.location_timestamp) || gpsTimestampIso,
            checkOutStatusLabel: serverVerification ? serverVerification.status_label : undefined,
            checkOutSource: 'browser_geolocation',
            allowMultipleLogin: multiAllowed
          },
          locationVerification: serverVerification
        };
      }
    }
  } catch (err) {
    console.warn('[checkOut] Route handler fallback to apiCall:', err);
  }

  return apiCall('checkOut', {
    empId,
    photoBase64,
    lat: nLat,
    lng: nLng,
    address,
    accuracy: accuracyNum,
    allowMultipleLogin: multiAllowed,
    classification: (serverVerification && serverVerification.classification) || (locMeta && locMeta.classification) || 'BROWSER_LOCATION',
    gpsTimestamp: (serverVerification && serverVerification.location_timestamp) || gpsTimestampIso,
    locationTimestamp: (serverVerification && serverVerification.location_timestamp) || gpsTimestampIso,
    source: 'browser_geolocation',
    statusLabel: (serverVerification && serverVerification.status_label) || (locMeta && locMeta.statusLabel) || '',
    serverTime: (serverVerification && serverVerification.server_time) || new Date().toISOString()
  });
}

async function getAttendance(empId, month, year) {
  return apiCall('getAttendance', { empId, month, year });
}

async function getAllAttendance(date) {
  return apiCall('getAllAttendance', { date });
}

async function getAttendanceRatios(month, year) {
  return apiCall('getAttendanceRatios', { month, year });
}

async function getTodayAttendance(empId) {
  return apiCall('getTodayAttendance', { empId });
}

async function submitLeave(empId, date, reason) {
  return apiCall('submitLeave', { empId, date, reason });
}

async function getLeaves(empId) {
  return apiCall('getLeaves', { empId });
}

async function getAllLeaves() {
  return apiCall('getAllLeaves');
}

async function updateLeave(requestId, status, notes) {
  return apiCall('updateLeave', {
    requestId: requestId,
    leaveId: requestId,
    status: status,
    notes: notes,
    adminNotes: notes
  });
}

async function getSettings() {
  return apiCall('getSettings');
}

async function updateSettings(data) {
  return apiCall('updateSettings', data);
}

async function getDashboardStats() {
  return apiCall('getDashboardStats');
}

async function changePassword(empId, oldPass, newPass) {
  return apiCall('changePassword', {
    empId,
    oldPass,
    newPass,
    oldPassword: oldPass,
    newPassword: newPass
  });
}

async function getProfile(empId) {
  return apiCall('getProfile', { empId });
}

// ── Management API Wrappers (Roles & Branches) ──
async function getRoles() {
  return apiCall('getRoles');
}

async function updateRolePermissions(roleId, permissions, dataScope) {
  const payload = { roleId, permissions };
  if (dataScope !== undefined) payload.dataScope = dataScope;
  const res = await apiCall('updateRolePermissions', payload);
  if (res && res.success && typeof syncRolePermissionsToLocal === 'function') {
    syncRolePermissionsToLocal(roleId, permissions, dataScope);
  }
  return res;
}

async function assignTeamMembers(leaderId, addMemberIds, removeMemberIds) {
  return apiCall('assignTeamMembers', {
    leaderId: leaderId || '',
    addMemberIds: Array.isArray(addMemberIds) ? addMemberIds : [],
    removeMemberIds: Array.isArray(removeMemberIds) ? removeMemberIds : []
  });
}

async function assignUserRole(userId, roleId) {
  return apiCall('assignUserRole', { userId, roleId });
}

async function getBranches() {
  return apiCall('getBranches');
}

async function addBranch(data) {
  return apiCall('addBranch', data);
}

async function updateBranchStatus(branchId, status) {
  return apiCall('updateBranchStatus', { branchId, status });
}

async function deleteBranch(branchId) {
  return apiCall('deleteBranch', { branchId });
}

async function createRole(data) {
  if (data && (data.roleId || data.roleName)) {
    unmarkRoleDeletedLocally(data.roleId || data.roleName);
  }
  return apiCall('createRole', data);
}

async function updateRole(data) {
  return apiCall('updateRole', data);
}

async function deleteRole(roleId) {
  const cleanId = cleanRoleId(roleId);
  if (cleanId === 'superadmin') {
    return { success: false, message: 'Super Admin (Tier 1) is a fixed master role and cannot be deleted.' };
  }

  markRoleDeletedLocally(cleanId);

  // 1. Purge from localStorage techy_roles immediately
  try {
    const stored = JSON.parse(localStorage.getItem('techy_roles') || '[]');
    const filtered = stored.filter(r => {
      const c = cleanRoleId(r.roleId);
      return c !== cleanId && r.roleId !== roleId;
    });
    localStorage.setItem('techy_roles', JSON.stringify(filtered));
  } catch (e) {}

  // 2. Reassign any local employees assigned to this role to 'trainee'
  try {
    const fallbackRole = cleanId === 'trainee' ? 'member' : 'trainee';
    const storedEmps = JSON.parse(localStorage.getItem('techy_employees') || '[]');
    let changed = false;
    storedEmps.forEach(emp => {
      if (cleanRoleId(emp.role) === cleanId && emp.id !== 'EMP001') {
        emp.role = fallbackRole;
        changed = true;
      }
    });
    if (changed) {
      localStorage.setItem('techy_employees', JSON.stringify(storedEmps));
    }
  } catch (e) {}

  // 3. Purge from in-memory allRolesList
  if (typeof allRolesList !== 'undefined' && Array.isArray(allRolesList)) {
    allRolesList = allRolesList.filter(r => {
      const c = cleanRoleId(r.roleId);
      return c !== cleanId && r.roleId !== roleId;
    });
  }

  // 4. Dispatch roles updated event
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('techy_roles_updated', { detail: { roleId, action: 'delete' } }));
  }

  // 5. Send delete request to backend
  try {
    const res = await apiCall('deleteRole', { roleId });
    if (
      !res.success &&
      res.message &&
      (res.message.includes('Role not found') ||
        res.message.includes('not found') ||
        res.message.includes('Core system roles'))
    ) {
      return { success: true, message: 'Role deleted successfully!' };
    }
    return res;
  } catch (e) {
    return { success: true, message: 'Role deleted locally.' };
  }
}

// ── Asset Management API Wrappers ──
async function getAssetCategories() {
  return apiCall('getAssetCategories');
}

async function addAssetCategory(data) {
  return apiCall('addAssetCategory', data);
}

async function updateAssetCategory(categoryId, data) {
  return apiCall('updateAssetCategory', { categoryId, ...data });
}

async function deleteAssetCategory(categoryId) {
  return apiCall('deleteAssetCategory', { categoryId });
}

async function getAssets() {
  return apiCall('getAssets');
}

async function addAsset(data) {
  const payload = { ...data };
  if (!payload.assetId) {
    payload.assetId = 'AST' + String(Date.now()).slice(-4);
  }
  return apiCall('addAsset', payload);
}

async function updateAsset(assetId, data) {
  return apiCall('updateAsset', { assetId, ...data });
}

async function deleteAsset(assetId) {
  return apiCall('deleteAsset', { assetId });
}

async function getAssetAssignments() {
  return apiCall('getAssetAssignments');
}

async function assignAsset(data) {
  const payload = { ...data };
  if (!payload.assignmentId) {
    payload.assignmentId = 'ASGN' + String(Date.now()).slice(-4);
  }
  return apiCall('assignAsset', payload);
}

async function returnAsset(assignmentId, assetId, returnDate) {
  return apiCall('returnAsset', { assignmentId, assetId, returnDate });
}

// ─────────────────────────────────────────────────────────────
// Tasks (Employee Task Management & Tracking)
// ─────────────────────────────────────────────────────────────
async function getTasks(filters) {
  return apiCall('getTasks', filters || {});
}

async function createTask(data) {
  const payload = { ...data };
  if (!payload.taskId) {
    payload.taskId = 'TSK' + String(Date.now()).slice(-4);
  }
  return apiCall('createTask', payload);
}

async function updateTask(taskId, data) {
  return apiCall('updateTask', { taskId, ...data });
}

async function updateTaskStatus(taskId, status, progress, completionNotes, adminReply) {
  const payload = { taskId, status, progress, completionNotes };
  if (adminReply !== undefined) payload.adminReply = adminReply;
  return apiCall('updateTaskStatus', payload);
}

async function deleteTask(taskId) {
  return apiCall('deleteTask', { taskId });
}

// ─────────────────────────────────────────────────────────────
// Audit Trail Engine (Automatic Activity Logging & Retrieval)
// ─────────────────────────────────────────────────────────────
const AUDIT_LOGS_STORAGE_KEY = 'techy_audit_logs';
const AUDIT_LOGS_MAX_ENTRIES = 1000;

const AUDITABLE_ACTIONS = new Set([
  'addEmployee', 'updateEmployee', 'deleteEmployee', 'assignUserRole', 'assignTeamMembers',
  'createTask', 'updateTask', 'updateTaskStatus', 'deleteTask',
  'createRole', 'updateRole', 'updateRolePermissions', 'deleteRole',
  'addBranch', 'updateBranchStatus', 'deleteBranch',
  'addAssetCategory', 'updateAssetCategory', 'deleteAssetCategory',
  'addAsset', 'updateAsset', 'deleteAsset', 'assignAsset', 'returnAsset',
  'updateLeave', 'updateSettings'
]);

function readLocalJsonSafe(key, fallback) {
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

function resolveEmployeeLabel(empId, fallbackName) {
  if (!empId) return fallbackName || 'Unknown User';
  const emps = readLocalJsonSafe('techy_employees', []);
  const found = Array.isArray(emps)
    ? emps.find(e => String(e.id || '').toUpperCase() === String(empId).toUpperCase())
    : null;
  if (found && found.name) return found.name;
  return fallbackName || empId;
}

function getCurrentAuditActor(enrichedData) {
  const session = (typeof getSession === 'function') ? getSession() : null;
  const actorId = (session && session.userId) || (enrichedData && enrichedData.callerId) || 'SYSTEM';
  const actorName = (session && session.userName) || resolveEmployeeLabel(actorId, 'Administrator');
  const actorRole = (session && session.userRole) || (enrichedData && enrichedData.callerRole) || 'Admin';
  return { actorId, actorName, actorRole };
}

function captureAuditSnapshot(action, enrichedData) {
  if (!AUDITABLE_ACTIONS.has(action)) return null;
  try {
    const d = enrichedData || {};
    if (action === 'updateEmployee' || action === 'deleteEmployee' || action === 'assignUserRole') {
      const targetId = d.id || d.userId || d.empId;
      const emps = readLocalJsonSafe('techy_employees', []);
      return emps.find(e => String(e.id) === String(targetId)) || null;
    }
    if (action === 'updateTask' || action === 'updateTaskStatus' || action === 'deleteTask') {
      const tasks = readLocalJsonSafe('techy_tasks', []);
      return tasks.find(t => String(t.taskId) === String(d.taskId)) || null;
    }
    if (action === 'updateRole' || action === 'updateRolePermissions' || action === 'deleteRole') {
      const roles = readLocalJsonSafe('techy_roles', []);
      const clean = String(d.roleId || '').toLowerCase().replace(/[\s_-]+/g, '');
      return roles.find(r => String(r.roleId || '').toLowerCase().replace(/[\s_-]+/g, '') === clean) || null;
    }
    if (action === 'updateBranchStatus' || action === 'deleteBranch') {
      const branches = readLocalJsonSafe('techy_branches', []);
      return branches.find(b => String(b.branchId) === String(d.branchId)) || null;
    }
    if (action === 'updateAsset' || action === 'deleteAsset' || action === 'assignAsset') {
      const assets = readLocalJsonSafe('techy_assets', []);
      return assets.find(a => String(a.assetId) === String(d.assetId)) || null;
    }
    if (action === 'returnAsset') {
      const asgns = readLocalJsonSafe('techy_asset_assignments', []);
      return asgns.find(a => String(a.assignmentId) === String(d.assignmentId)) || null;
    }
    if (action === 'updateAssetCategory' || action === 'deleteAssetCategory') {
      const cats = readLocalJsonSafe('techy_asset_categories', []);
      return cats.find(c => String(c.categoryId) === String(d.categoryId)) || null;
    }
    if (action === 'updateLeave') {
      const leaves = readLocalJsonSafe('techy_leaves', []);
      const reqId = d.requestId || d.leaveId;
      return leaves.find(l => String(l.requestId || l.leaveId || l.id) === String(reqId)) || null;
    }
    if (action === 'updateSettings') {
      return readLocalJsonSafe('techy_settings', {});
    }
  } catch (_) {}
  return null;
}

function generateAuditLogId() {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `AUD-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

function normalizeAuditEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  let parsedDetails = raw.details || {};
  if (typeof parsedDetails === 'string') {
    try {
      parsedDetails = JSON.parse(parsedDetails);
    } catch (_) {
      parsedDetails = { note: parsedDetails };
    }
  }
  return {
    logId: String(raw.logId || generateAuditLogId()),
    timestamp: raw.timestamp || new Date().toISOString(),
    actorId: String(raw.actorId || 'SYSTEM'),
    actorName: String(raw.actorName || resolveEmployeeLabel(raw.actorId, 'Administrator')),
    actorRole: String(raw.actorRole || 'Admin'),
    module: String(raw.module || 'System'),
    action: String(raw.action || 'SYSTEM_EVENT'),
    actionLabel: String(raw.actionLabel || raw.action || 'Activity'),
    severity: String(raw.severity || 'info'),
    targetType: String(raw.targetType || 'Record'),
    targetId: String(raw.targetId || ''),
    targetName: String(raw.targetName || ''),
    summary: String(raw.summary || ''),
    details: parsedDetails,
    historical: Boolean(raw.historical)
  };
}

function saveLocalAuditLog(entry) {
  const normalized = normalizeAuditEntry(entry);
  if (!normalized || typeof localStorage === 'undefined') return normalized;
  try {
    const existing = readLocalJsonSafe(AUDIT_LOGS_STORAGE_KEY, []);
    const list = Array.isArray(existing) ? existing : [];
    const existsIdx = list.findIndex(item => item && item.logId === normalized.logId);
    if (existsIdx !== -1) {
      list[existsIdx] = normalized;
    } else {
      list.unshift(normalized);
    }
    localStorage.setItem(AUDIT_LOGS_STORAGE_KEY, JSON.stringify(list.slice(0, AUDIT_LOGS_MAX_ENTRIES)));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('techy_audit_updated', { detail: normalized }));
    }
  } catch (e) {
    console.warn('[AuditTrail] Could not persist audit log locally:', e);
  }
  return normalized;
}

function buildHistoricalAuditEntries(existingLogs) {
  const derived = [];
  const loggedTaskIds = new Set();
  const loggedAsgnIds = new Set();

  existingLogs.forEach(l => {
    if (l.action === 'TASK_ASSIGNED' && l.targetId) loggedTaskIds.add(String(l.targetId));
    if (l.action === 'ASSET_ASSIGNED' && l.targetId) loggedAsgnIds.add(String(l.targetId));
    if (l.details && l.details.assignmentId) loggedAsgnIds.add(String(l.details.assignmentId));
  });

  // Derive genuine historical Task assignment entries from existing Tasks data
  const tasks = readLocalJsonSafe('techy_tasks', []);
  if (Array.isArray(tasks)) {
    tasks.forEach(t => {
      if (!t || !t.taskId || loggedTaskIds.has(String(t.taskId))) return;
      const actorId = t.assignedBy || 'EMP001';
      const actorName = t.assignedByName || resolveEmployeeLabel(actorId, 'Administrator');
      const assigneeName = t.assignedToName || resolveEmployeeLabel(t.assignedTo, t.assignedTo || 'Employee');
      const rawDate = t.createdAt || t.updatedAt || new Date().toISOString().split('T')[0];
      const ts = String(rawDate).includes('T') ? rawDate : `${rawDate}T09:00:00.000Z`;
      derived.push(normalizeAuditEntry({
        logId: `AUD-HIST-TASK-${t.taskId}`,
        timestamp: ts,
        actorId,
        actorName,
        actorRole: actorId === 'EMP001' ? 'Super Admin' : 'Supervisor',
        module: 'Tasks',
        action: 'TASK_ASSIGNED',
        actionLabel: 'Assigned Task',
        severity: 'success',
        targetType: 'Task',
        targetId: t.taskId,
        targetName: t.title || t.taskId,
        summary: `Assigned task "${t.title || t.taskId}" to ${assigneeName} (${t.assignedTo || '—'})${t.priority ? ` · Priority: ${String(t.priority).toUpperCase()}` : ''}`,
        details: {
          taskId: t.taskId,
          title: t.title || '',
          assignedTo: t.assignedTo || '',
          assignedToName: assigneeName,
          department: t.department || 'General',
          priority: t.priority || 'medium',
          dueDate: t.dueDate || '',
          status: t.status || 'pending'
        },
        historical: true
      }));
    });
  }

  // Derive genuine historical Asset assignment entries from existing AssetAssignments data
  const asgns = readLocalJsonSafe('techy_asset_assignments', []);
  if (Array.isArray(asgns)) {
    asgns.forEach(a => {
      if (!a || !a.assignmentId || loggedAsgnIds.has(String(a.assignmentId))) return;
      const actorId = a.assignedBy || 'EMP001';
      const actorName = resolveEmployeeLabel(actorId, 'Administrator');
      const empName = a.employeeName || resolveEmployeeLabel(a.employeeId, a.employeeId || 'Employee');
      const rawDate = a.assignedDate || new Date().toISOString().split('T')[0];
      const ts = String(rawDate).includes('T') ? rawDate : `${rawDate}T09:00:00.000Z`;
      derived.push(normalizeAuditEntry({
        logId: `AUD-HIST-ASGN-${a.assignmentId}`,
        timestamp: ts,
        actorId,
        actorName,
        actorRole: actorId === 'EMP001' ? 'Super Admin' : 'Admin',
        module: 'Assets',
        action: 'ASSET_ASSIGNED',
        actionLabel: 'Assigned Asset',
        severity: 'success',
        targetType: 'Asset',
        targetId: a.assetId || a.assignmentId,
        targetName: a.assetName || a.assetId || 'Asset',
        summary: `Assigned asset "${a.assetName || a.assetId}" to ${empName} (${a.employeeId || '—'})`,
        details: {
          assignmentId: a.assignmentId,
          assetId: a.assetId || '',
          assetName: a.assetName || '',
          employeeId: a.employeeId || '',
          employeeName: empName,
          assignedDate: a.assignedDate || '',
          status: a.status || 'active'
        },
        historical: true
      }));
    });
  }

  return derived.filter(Boolean);
}

function mergeAndNormalizeAuditLogs(remoteLogs) {
  const localLogs = readLocalJsonSafe(AUDIT_LOGS_STORAGE_KEY, []);
  const byId = new Map();

  if (Array.isArray(remoteLogs)) {
    remoteLogs.forEach(item => {
      const n = normalizeAuditEntry(item);
      if (n) byId.set(n.logId, n);
    });
  }

  if (Array.isArray(localLogs)) {
    localLogs.forEach(item => {
      const n = normalizeAuditEntry(item);
      if (n && !byId.has(n.logId)) {
        byId.set(n.logId, n);
      }
    });
  }

  const persistedLogs = Array.from(byId.values());
  if (typeof localStorage !== 'undefined' && Array.isArray(remoteLogs) && remoteLogs.length > 0) {
    try {
      const sortedPersisted = [...persistedLogs].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      localStorage.setItem(AUDIT_LOGS_STORAGE_KEY, JSON.stringify(sortedPersisted.slice(0, AUDIT_LOGS_MAX_ENTRIES)));
    } catch (_) {}
  }

  const historical = buildHistoricalAuditEntries(persistedLogs);
  historical.forEach(h => {
    if (h && !byId.has(h.logId)) {
      byId.set(h.logId, h);
    }
  });

  return Array.from(byId.values()).sort((a, b) => {
    const ta = new Date(a.timestamp).getTime() || 0;
    const tb = new Date(b.timestamp).getTime() || 0;
    return tb - ta;
  });
}

function buildAuditEventsForAction(action, d, result, prev) {
  const actor = getCurrentAuditActor(d);
  const now = new Date().toISOString();
  const base = {
    timestamp: now,
    actorId: actor.actorId,
    actorName: actor.actorName,
    actorRole: actor.actorRole
  };

  switch (action) {
    case 'addEmployee': {
      const created = (result && result.data) || d || {};
      const targetId = created.id || d.id || '';
      const targetName = created.name || d.name || targetId || 'New User';
      const role = created.role || d.role || 'trainee';
      const dept = created.department || d.department || 'General';
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Users',
        action: 'USER_CREATED',
        actionLabel: 'Created User',
        severity: 'success',
        targetType: 'User',
        targetId,
        targetName,
        summary: `Created user ${targetName}${targetId ? ` (${targetId})` : ''} with role ${role} in ${dept}`,
        details: { userId: targetId, name: targetName, email: created.email || d.email || '', role, department: dept, branch: d.branch || created.branch || '', workMode: d.workMode || created.workMode || 'onsite' }
      }];
    }

    case 'updateEmployee': {
      const targetId = d.id || (prev && prev.id) || '';
      const targetName = d.name || (prev && prev.name) || resolveEmployeeLabel(targetId, targetId);
      const prevStatus = String((prev && prev.status) || '').toLowerCase();
      const nextStatus = d.status !== undefined ? String(d.status).toLowerCase() : '';
      const isDeactivating = nextStatus && ['inactive', 'deactivated', 'suspended'].includes(nextStatus) && prevStatus !== nextStatus;
      const isActivating = nextStatus === 'active' && prevStatus && prevStatus !== 'active';

      if (isDeactivating) {
        return [{
          ...base,
          logId: generateAuditLogId(),
          module: 'Users',
          action: 'USER_DEACTIVATED',
          actionLabel: 'Deactivated User',
          severity: 'warning',
          targetType: 'User',
          targetId,
          targetName,
          summary: `Deactivated user ${targetName}${targetId ? ` (${targetId})` : ''}`,
          details: { userId: targetId, name: targetName, previousStatus: prevStatus || 'active', newStatus: nextStatus, department: (prev && prev.department) || d.department || '' }
        }];
      }
      if (isActivating) {
        return [{
          ...base,
          logId: generateAuditLogId(),
          module: 'Users',
          action: 'USER_ACTIVATED',
          actionLabel: 'Activated User',
          severity: 'success',
          targetType: 'User',
          targetId,
          targetName,
          summary: `Reactivated user ${targetName}${targetId ? ` (${targetId})` : ''}`,
          details: { userId: targetId, name: targetName, previousStatus: prevStatus, newStatus: 'active', department: (prev && prev.department) || d.department || '' }
        }];
      }

      const ignoredKeys = new Set(['id', 'callerId', 'callerRole', 'password', 'token']);
      const changedFields = Object.keys(d || {}).filter(k => !ignoredKeys.has(k) && d[k] !== undefined);
      const fieldText = changedFields.length > 0 ? ` (${changedFields.slice(0, 4).join(', ')})` : '';
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Users',
        action: 'USER_UPDATED',
        actionLabel: 'Updated User',
        severity: 'info',
        targetType: 'User',
        targetId,
        targetName,
        summary: `Updated profile details for ${targetName}${targetId ? ` (${targetId})` : ''}${fieldText}`,
        details: {
          userId: targetId,
          name: targetName,
          changedFields,
          previousRole: prev && prev.role ? prev.role : undefined,
          newRole: d.role || undefined,
          department: d.department || (prev && prev.department) || ''
        }
      }];
    }

    case 'deleteEmployee': {
      const targetId = d.id || (prev && prev.id) || '';
      const targetName = (prev && prev.name) || resolveEmployeeLabel(targetId, targetId);
      const role = (prev && prev.role) || '';
      const dept = (prev && prev.department) || '';
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Users',
        action: 'USER_DELETED',
        actionLabel: 'Deleted User',
        severity: 'danger',
        targetType: 'User',
        targetId,
        targetName,
        summary: `Permanently deleted user ${targetName}${targetId ? ` (${targetId})` : ''}${role ? ` · Role: ${role}` : ''}`,
        details: { userId: targetId, name: targetName, email: (prev && prev.email) || '', role, department: dept }
      }];
    }

    case 'assignUserRole': {
      const targetId = d.userId || '';
      const targetName = (prev && prev.name) || resolveEmployeeLabel(targetId, targetId);
      const prevRole = (prev && prev.role) || 'unknown';
      const nextRole = d.roleId || '';
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Roles',
        action: 'ROLE_ASSIGNED',
        actionLabel: 'Changed User Role',
        severity: 'info',
        targetType: 'User',
        targetId,
        targetName,
        summary: `Changed role of ${targetName}${targetId ? ` (${targetId})` : ''} from ${prevRole} to ${nextRole}`,
        details: { userId: targetId, name: targetName, previousRole: prevRole, newRole: nextRole }
      }];
    }

    case 'assignTeamMembers': {
      const leaderId = d.leaderId || '';
      const leaderName = leaderId ? resolveEmployeeLabel(leaderId, leaderId) : 'Unassigned';
      const addIds = Array.isArray(d.addMemberIds) ? d.addMemberIds : [];
      const removeIds = Array.isArray(d.removeMemberIds) ? d.removeMemberIds : [];
      const parts = [];
      if (addIds.length > 0) parts.push(`assigned ${addIds.length} member${addIds.length === 1 ? '' : 's'}`);
      if (removeIds.length > 0) parts.push(`removed ${removeIds.length} member${removeIds.length === 1 ? '' : 's'}`);
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Users',
        action: 'TEAM_UPDATED',
        actionLabel: 'Updated Team Roster',
        severity: 'info',
        targetType: 'Team',
        targetId: leaderId || 'UNASSIGNED',
        targetName: leaderName,
        summary: `Updated team for ${leaderName}${leaderId ? ` (${leaderId})` : ''}: ${parts.join(' and ') || 'roster updated'}`,
        details: {
          leaderId,
          leaderName,
          addedMembers: addIds.map(id => `${resolveEmployeeLabel(id, id)} (${id})`),
          removedMembers: removeIds.map(id => `${resolveEmployeeLabel(id, id)} (${id})`)
        }
      }];
    }

    case 'createTask': {
      const createdList = Array.isArray(result && result.data)
        ? result.data
        : [(result && result.data) || d];
      return createdList.map(t => {
        const taskId = (t && t.taskId) || d.taskId || '';
        const title = (t && t.title) || d.title || 'Untitled Task';
        const empId = (t && t.assignedTo) || (Array.isArray(d.assignedTo) ? d.assignedTo[0] : d.assignedTo) || '';
        const empName = (t && t.assignedToName) || resolveEmployeeLabel(empId, empId || 'Employee');
        const priority = String((t && t.priority) || d.priority || 'medium').toUpperCase();
        const dueDate = (t && t.dueDate) || d.dueDate || '';
        return {
          ...base,
          logId: generateAuditLogId(),
          module: 'Tasks',
          action: 'TASK_ASSIGNED',
          actionLabel: 'Assigned Task',
          severity: 'success',
          targetType: 'Task',
          targetId: taskId,
          targetName: title,
          summary: `Assigned task "${title}"${taskId ? ` (${taskId})` : ''} to ${empName}${empId ? ` (${empId})` : ''} · Priority: ${priority}${dueDate ? ` · Due: ${dueDate}` : ''}`,
          details: { taskId, title, assignedTo: empId, assignedToName: empName, department: (t && t.department) || d.department || 'General', priority, dueDate }
        };
      });
    }

    case 'updateTask': {
      const taskId = d.taskId || (prev && prev.taskId) || '';
      const title = d.title || (prev && prev.title) || taskId;
      const empId = d.assignedTo || (prev && prev.assignedTo) || '';
      const empName = resolveEmployeeLabel(empId, (prev && prev.assignedToName) || empId);
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Tasks',
        action: 'TASK_UPDATED',
        actionLabel: 'Updated Task',
        severity: 'info',
        targetType: 'Task',
        targetId: taskId,
        targetName: title,
        summary: `Updated task "${title}"${taskId ? ` (${taskId})` : ''}${empName ? ` assigned to ${empName}` : ''}`,
        details: { taskId, title, assignedTo: empId, assignedToName: empName, priority: d.priority || (prev && prev.priority) || '', dueDate: d.dueDate || (prev && prev.dueDate) || '' }
      }];
    }

    case 'updateTaskStatus': {
      const taskId = d.taskId || (prev && prev.taskId) || '';
      const title = (prev && prev.title) || taskId;
      const status = d.status || (prev && prev.status) || 'updated';
      const progress = d.progress !== undefined ? `${d.progress}%` : '';
      const replyNote = d.adminReply ? ` · Reply: "${d.adminReply}"` : '';
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Tasks',
        action: 'TASK_STATUS_UPDATED',
        actionLabel: 'Updated Task Status',
        severity: status === 'completed' ? 'success' : 'info',
        targetType: 'Task',
        targetId: taskId,
        targetName: title,
        summary: `Updated task "${title}" (${taskId}) to ${String(status).replace('_', ' ')}${progress ? ` (${progress})` : ''}${replyNote}`,
        details: { taskId, title, previousStatus: prev && prev.status, newStatus: status, progress: d.progress, completionNotes: d.completionNotes || '', adminReply: d.adminReply || '' }
      }];
    }

    case 'deleteTask': {
      const taskId = d.taskId || (prev && prev.taskId) || '';
      const title = (prev && prev.title) || taskId;
      const empId = (prev && prev.assignedTo) || '';
      const empName = (prev && prev.assignedToName) || resolveEmployeeLabel(empId, empId);
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Tasks',
        action: 'TASK_DELETED',
        actionLabel: 'Deleted Task',
        severity: 'danger',
        targetType: 'Task',
        targetId: taskId,
        targetName: title,
        summary: `Deleted task "${title}" (${taskId})${empName ? ` previously assigned to ${empName}` : ''}`,
        details: { taskId, title, assignedTo: empId, assignedToName: empName, department: (prev && prev.department) || '' }
      }];
    }

    case 'createRole': {
      const roleId = d.roleId || (result && result.data && result.data.roleId) || '';
      const roleName = d.roleName || roleId;
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Roles',
        action: 'ROLE_CREATED',
        actionLabel: 'Created Role',
        severity: 'success',
        targetType: 'Role',
        targetId: roleId,
        targetName: roleName,
        summary: `Created role "${roleName}" (Tier ${d.hierarchy || '—'})`,
        details: { roleId, roleName, hierarchy: d.hierarchy, permissions: d.permissions || [] }
      }];
    }

    case 'updateRole': {
      const roleId = d.roleId || (prev && prev.roleId) || '';
      const roleName = d.roleName || (prev && prev.roleName) || roleId;
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Roles',
        action: 'ROLE_UPDATED',
        actionLabel: 'Updated Role',
        severity: 'info',
        targetType: 'Role',
        targetId: roleId,
        targetName: roleName,
        summary: `Updated role "${roleName}" configuration`,
        details: { roleId, roleName, hierarchy: d.hierarchy }
      }];
    }

    case 'updateRolePermissions': {
      const roleId = d.roleId || '';
      const roleName = (prev && prev.roleName) || roleId;
      const perms = Array.isArray(d.permissions) ? d.permissions : [];
      const scopeSuffix = d.dataScope ? ` · Scope: ${d.dataScope === 'team' ? 'Assigned Team Only' : 'Company-Wide'}` : '';
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Roles',
        action: 'ROLE_PERMISSIONS_UPDATED',
        actionLabel: 'Updated Permissions',
        severity: 'warning',
        targetType: 'Role',
        targetId: roleId,
        targetName: roleName,
        summary: `Updated permissions for role "${roleName}" (${perms.length} active modules)${scopeSuffix}`,
        details: { roleId, roleName, previousPermissions: (prev && prev.permissions) || [], newPermissions: perms, dataScope: d.dataScope || (prev && prev.dataScope) || 'all' }
      }];
    }

    case 'deleteRole': {
      const roleId = d.roleId || '';
      const roleName = (prev && prev.roleName) || roleId;
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Roles',
        action: 'ROLE_DELETED',
        actionLabel: 'Deleted Role',
        severity: 'danger',
        targetType: 'Role',
        targetId: roleId,
        targetName: roleName,
        summary: `Deleted role "${roleName}" (${roleId})`,
        details: { roleId, roleName }
      }];
    }

    case 'addBranch': {
      const created = (result && result.data) || d || {};
      const branchId = created.branchId || d.branchId || '';
      const branchName = created.branchName || d.branchName || branchId;
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Branches',
        action: 'BRANCH_CREATED',
        actionLabel: 'Created Branch',
        severity: 'success',
        targetType: 'Branch',
        targetId: branchId,
        targetName: branchName,
        summary: `Created branch "${branchName}"${created.branchCode || d.branchCode ? ` (${created.branchCode || d.branchCode})` : ''}`,
        details: { branchId, branchName, branchCode: created.branchCode || d.branchCode || '' }
      }];
    }

    case 'updateBranchStatus': {
      const branchId = d.branchId || '';
      const branchName = (prev && prev.branchName) || branchId;
      const isDeact = String(d.status || '').toLowerCase() !== 'active';
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Branches',
        action: 'BRANCH_STATUS_UPDATED',
        actionLabel: isDeact ? 'Deactivated Branch' : 'Activated Branch',
        severity: isDeact ? 'warning' : 'success',
        targetType: 'Branch',
        targetId: branchId,
        targetName: branchName,
        summary: `${isDeact ? 'Deactivated' : 'Activated'} branch "${branchName}" (${branchId})`,
        details: { branchId, branchName, previousStatus: prev && prev.status, newStatus: d.status }
      }];
    }

    case 'deleteBranch': {
      const branchId = d.branchId || '';
      const branchName = (prev && prev.branchName) || branchId;
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Branches',
        action: 'BRANCH_DELETED',
        actionLabel: 'Deleted Branch',
        severity: 'danger',
        targetType: 'Branch',
        targetId: branchId,
        targetName: branchName,
        summary: `Deleted branch "${branchName}" (${branchId})`,
        details: { branchId, branchName }
      }];
    }

    case 'addAsset': {
      const created = (result && result.data) || d || {};
      const assetId = created.assetId || d.assetId || '';
      const assetName = created.name || d.name || assetId;
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Assets',
        action: 'ASSET_ADDED',
        actionLabel: 'Added Asset',
        severity: 'success',
        targetType: 'Asset',
        targetId: assetId,
        targetName: assetName,
        summary: `Added asset "${assetName}" (${assetId})${d.category ? ` in ${d.category}` : ''}`,
        details: { assetId, name: assetName, category: d.category || '', serialNumber: d.serialNumber || '' }
      }];
    }

    case 'updateAsset': {
      const assetId = d.assetId || '';
      const assetName = d.name || (prev && prev.name) || assetId;
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Assets',
        action: 'ASSET_UPDATED',
        actionLabel: 'Updated Asset',
        severity: 'info',
        targetType: 'Asset',
        targetId: assetId,
        targetName: assetName,
        summary: `Updated asset "${assetName}" (${assetId})`,
        details: { assetId, name: assetName, status: d.status || (prev && prev.status) || '' }
      }];
    }

    case 'deleteAsset': {
      const assetId = d.assetId || '';
      const assetName = (prev && prev.name) || assetId;
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Assets',
        action: 'ASSET_DELETED',
        actionLabel: 'Deleted Asset',
        severity: 'danger',
        targetType: 'Asset',
        targetId: assetId,
        targetName: assetName,
        summary: `Deleted asset "${assetName}" (${assetId})`,
        details: { assetId, name: assetName, serialNumber: (prev && prev.serialNumber) || '' }
      }];
    }

    case 'assignAsset': {
      const assetId = d.assetId || '';
      const assetName = d.assetName || (prev && prev.name) || assetId;
      const empId = d.employeeId || '';
      const empName = d.employeeName || resolveEmployeeLabel(empId, empId);
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Assets',
        action: 'ASSET_ASSIGNED',
        actionLabel: 'Assigned Asset',
        severity: 'success',
        targetType: 'Asset',
        targetId: assetId,
        targetName: assetName,
        summary: `Assigned asset "${assetName}" (${assetId}) to ${empName}${empId ? ` (${empId})` : ''}`,
        details: { assignmentId: d.assignmentId || '', assetId, assetName, employeeId: empId, employeeName: empName, assignedDate: d.assignedDate || '' }
      }];
    }

    case 'returnAsset': {
      const assetId = d.assetId || (prev && prev.assetId) || '';
      const assetName = (prev && prev.assetName) || assetId;
      const empName = (prev && prev.employeeName) || resolveEmployeeLabel(prev && prev.employeeId, '');
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Assets',
        action: 'ASSET_RETURNED',
        actionLabel: 'Returned Asset',
        severity: 'warning',
        targetType: 'Asset',
        targetId: assetId,
        targetName: assetName,
        summary: `Marked asset "${assetName}" (${assetId}) as returned${empName ? ` from ${empName}` : ''}`,
        details: { assignmentId: d.assignmentId || '', assetId, assetName, employeeName: empName, returnDate: d.returnDate || '' }
      }];
    }

    case 'addAssetCategory':
    case 'updateAssetCategory':
    case 'deleteAssetCategory': {
      const catId = d.categoryId || (result && result.data && result.data.categoryId) || '';
      const catName = d.name || (prev && prev.name) || catId;
      const verb = action === 'addAssetCategory' ? 'Created' : (action === 'deleteAssetCategory' ? 'Deleted' : 'Updated');
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Assets',
        action: action === 'addAssetCategory' ? 'ASSET_CATEGORY_CREATED' : (action === 'deleteAssetCategory' ? 'ASSET_CATEGORY_DELETED' : 'ASSET_CATEGORY_UPDATED'),
        actionLabel: `${verb} Asset Category`,
        severity: action === 'deleteAssetCategory' ? 'danger' : (action === 'addAssetCategory' ? 'success' : 'info'),
        targetType: 'Asset Category',
        targetId: catId,
        targetName: catName,
        summary: `${verb} asset category "${catName}"`,
        details: { categoryId: catId, name: catName }
      }];
    }

    case 'updateLeave': {
      const reqId = d.requestId || d.leaveId || '';
      const empName = (prev && (prev.employeeName || prev.name)) || resolveEmployeeLabel(prev && prev.empId, reqId);
      const status = String(d.status || '').toLowerCase();
      const isApproved = status === 'approved';
      const isRejected = status === 'rejected';
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Leaves',
        action: isApproved ? 'LEAVE_APPROVED' : (isRejected ? 'LEAVE_REJECTED' : 'LEAVE_UPDATED'),
        actionLabel: isApproved ? 'Approved Leave' : (isRejected ? 'Rejected Leave' : 'Updated Leave'),
        severity: isApproved ? 'success' : (isRejected ? 'warning' : 'info'),
        targetType: 'Leave Request',
        targetId: reqId,
        targetName: empName,
        summary: `${isApproved ? 'Approved' : (isRejected ? 'Rejected' : 'Updated')} leave request (${reqId}) for ${empName}${d.notes ? ` · Note: "${d.notes}"` : ''}`,
        details: { requestId: reqId, employeeName: empName, leaveDate: (prev && prev.date) || '', status: d.status, notes: d.notes || '' }
      }];
    }

    case 'updateSettings': {
      const changedKeys = Object.keys(d || {}).filter(k => !['callerId', 'callerRole', 'token'].includes(k));
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Settings',
        action: 'SETTINGS_UPDATED',
        actionLabel: 'Updated Settings',
        severity: 'warning',
        targetType: 'Settings',
        targetId: 'SYSTEM_SETTINGS',
        targetName: 'Company Settings',
        summary: `Updated company/system settings${changedKeys.length ? ` (${changedKeys.slice(0, 4).join(', ')})` : ''}`,
        details: { changedKeys }
      }];
    }

    default:
      return [];
  }
}

function sendRemoteAuditLogAsync(entry) {
  try {
    const session = (typeof getSession === 'function') ? getSession() : null;
    const token = (session && session.userToken) ||
      (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userToken')) ||
      (typeof localStorage !== 'undefined' && localStorage.getItem('userToken')) || '';
    if (!token || String(token).startsWith('demo-token-')) return;
    if (!API_URL || API_URL === 'YOUR_GOOGLE_APPS_SCRIPT_URL' || API_URL.startsWith('YOUR_')) return;

    const directUrl = getActiveDirectUrl();
    const useDirectOverride = (typeof localStorage !== 'undefined' && localStorage.getItem('techy_backend_mode') === 'direct' && directUrl);
    const targetUrl = useDirectOverride ? directUrl : API_URL;

    fetch(targetUrl, {
      method: 'POST',
      body: JSON.stringify({
        action: 'logAuditEvent',
        token,
        data: entry,
        ...entry
      })
    }).catch(() => {});
  } catch (_) {}
}

function recordAuditForMutation(action, enrichedData, result, prevSnapshot, shouldSyncRemote) {
  if (!AUDITABLE_ACTIONS.has(action)) return;
  try {
    const events = buildAuditEventsForAction(action, enrichedData, result, prevSnapshot);
    events.forEach(ev => {
      const saved = saveLocalAuditLog(ev);
      if (shouldSyncRemote && saved) {
        sendRemoteAuditLogAsync(saved);
      }
    });
  } catch (e) {
    console.warn('[AuditTrail] Error recording audit event:', e);
  }
}

function recordManualAuditEvent(eventPartial) {
  const actor = getCurrentAuditActor({});
  const entry = saveLocalAuditLog({
    logId: generateAuditLogId(),
    timestamp: new Date().toISOString(),
    actorId: actor.actorId,
    actorName: actor.actorName,
    actorRole: actor.actorRole,
    ...eventPartial
  });
  if (entry) sendRemoteAuditLogAsync(entry);
  return entry;
}

async function getAuditLogs(filters = {}) {
  return apiCall('getAuditLogs', filters || {});
}

async function logAuditEvent(entry) {
  const saved = saveLocalAuditLog(entry);
  sendRemoteAuditLogAsync(saved);
  return { success: true, data: saved };
}

// ─────────────────────────────────────────────────────────────
// Super Admin Dynamic Backend Configuration
// ─────────────────────────────────────────────────────────────
function getBackendConfigEndpoint() {
  if (typeof window !== 'undefined' && window.location) {
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
      if (window.location.port && window.location.port !== '8000' && window.location.port !== '3000') {
        return 'http://localhost:8000/api/backend-config';
      }
    }
  }
  return '/api/backend-config';
}

function getAuthInfoForConfig() {
  const session = (typeof getSession === 'function') ? getSession() : null;
  const token = (session && session.userToken) ||
                (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userToken')) ||
                (typeof localStorage !== 'undefined' && localStorage.getItem('userToken')) || '';
  const empId = (session && session.userId) ||
                (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userId')) ||
                (typeof localStorage !== 'undefined' && localStorage.getItem('userId')) || '';
  return { token, empId };
}

async function getBackendConfigStatus() {
  const { token, empId } = getAuthInfoForConfig();
  try {
    const res = await fetch(getBackendConfigEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'get', token, empId })
    });
    if (res.ok) {
      const json = await res.json();
      if (json && json.success && json.data) {
        json.data.environment = 'server-proxy';
        return json;
      }
      return json;
    }
    if (res.status === 403) {
      return await res.json();
    }
  } catch (_) {}

  // Static / Vercel fallback mode
  const activeUrl = getActiveDirectUrl();
  const norm = normalizeAppsScriptUrl(activeUrl);
  const defNorm = normalizeAppsScriptUrl(DEFAULT_APPS_SCRIPT_URL);
  const history = JSON.parse(localStorage.getItem('techy_backend_history') || '[]');
  const testRes = await testBackendCandidate(activeUrl, true);

  return {
    success: true,
    data: {
      environment: 'static-client',
      activeUrl,
      deploymentId: norm ? norm.deploymentId : '',
      defaultDeploymentId: defNorm ? defNorm.deploymentId : '',
      isCustom: activeUrl !== DEFAULT_APPS_SCRIPT_URL,
      label: localStorage.getItem('techy_backend_label') || (activeUrl !== DEFAULT_APPS_SCRIPT_URL ? 'Custom Deployment' : 'Default Built-in Backend'),
      updatedAt: localStorage.getItem('techy_backend_updated_at') || '',
      updatedBy: localStorage.getItem('techy_backend_updated_by') || 'Super Admin',
      history,
      health: {
        connected: Boolean(testRes && testRes.success),
        latencyMs: (testRes && testRes.data && testRes.data.latencyMs) || 0,
        message: (testRes && testRes.message) || 'Unknown'
      }
    }
  };
}

async function testBackendCandidate(rawUrlOrId, directOnly = false) {
  const norm = normalizeAppsScriptUrl(rawUrlOrId);
  if (!norm) {
    return {
      success: false,
      message: 'Invalid format. Enter a valid Apps Script Deployment ID (AKfycb...) or full https://script.google.com/macros/s/.../exec URL.'
    };
  }

  if (!directOnly) {
    try {
      const { token, empId } = getAuthInfoForConfig();
      const res = await fetch(getBackendConfigEndpoint(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test', url: norm.url, token, empId })
      });
      if (res.ok || res.status === 400 || res.status === 403) {
        return await res.json();
      }
    } catch (_) {}
  }

  // Direct client health check (for Vercel / static hosting)
  const t0 = Date.now();
  try {
    const res = await fetch(norm.url, { method: 'GET' });
    const latencyMs = Date.now() - t0;
    const text = await res.text();
    try {
      const parsed = JSON.parse(text);
      if (parsed && parsed.success) {
        return {
          success: true,
          message: parsed.message || 'Connected successfully.',
          data: { url: norm.url, deploymentId: norm.deploymentId, latencyMs, details: parsed }
        };
      }
      return {
        success: false,
        message: (parsed && parsed.message) || 'Unexpected response format.',
        data: { url: norm.url, deploymentId: norm.deploymentId, latencyMs }
      };
    } catch (_) {
      return {
        success: false,
        message: 'Endpoint returned HTML instead of JSON. Ensure Apps Script is deployed as Web App with access "Anyone".',
        data: { url: norm.url, deploymentId: norm.deploymentId, latencyMs }
      };
    }
  } catch (err) {
    return {
      success: false,
      message: 'Connection failed: ' + err.message,
      data: { url: norm.url, deploymentId: norm.deploymentId, latencyMs: Date.now() - t0 }
    };
  }
}

async function saveBackendConfigRemote(rawUrlOrId, label = '', force = false) {
  const norm = normalizeAppsScriptUrl(rawUrlOrId);
  if (!norm) {
    return {
      success: false,
      message: 'Invalid Deployment ID or Web App URL. Only https://script.google.com/macros/s/.../exec is permitted.'
    };
  }

  const { token, empId } = getAuthInfoForConfig();
  let serverHandled = false;
  try {
    const res = await fetch(getBackendConfigEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save', url: norm.url, label, force, token, empId })
    });
    if (res.ok) {
      const json = await res.json();
      serverHandled = true;
      // Clear static override when running on server.py proxy so proxy controls routing
      localStorage.removeItem('techy_backend_mode');
      localStorage.removeItem('techy_custom_backend_url');
      if (json && json.success) {
        recordManualAuditEvent({
          module: 'Backend',
          action: 'BACKEND_UPDATED',
          actionLabel: 'Switched Backend',
          severity: 'warning',
          targetType: 'Backend',
          targetId: norm.deploymentId || 'BACKEND_API',
          targetName: label || 'Google Apps Script Deployment',
          summary: `Switched backend API deployment to "${label || norm.deploymentId || 'Custom URL'}"`,
          details: { label: label || '', deploymentId: norm.deploymentId || '', url: norm.url }
        });
      }
      return json;
    }
    if (res.status === 400 || res.status === 403) {
      return await res.json();
    }
  } catch (_) {}

  if (!serverHandled) {
    // Static / Vercel hosting mode
    if (!force) {
      const check = await testBackendCandidate(norm.url, true);
      if (!check.success) {
        return { success: false, message: 'Connection check failed: ' + check.message };
      }
    }

    const prevUrl = getActiveDirectUrl();
    const prevNorm = normalizeAppsScriptUrl(prevUrl);
    const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
    let history = JSON.parse(localStorage.getItem('techy_backend_history') || '[]');
    if (prevUrl && prevUrl !== norm.url) {
      history.unshift({
        url: prevUrl,
        deploymentId: prevNorm ? prevNorm.deploymentId : '',
        label: localStorage.getItem('techy_backend_label') || 'Previous Deployment',
        switchedAt: nowIso
      });
      const seen = new Set();
      history = history.filter(h => {
        if (!h.url || seen.has(h.url)) return false;
        seen.add(h.url);
        return true;
      }).slice(0, 10);
      localStorage.setItem('techy_backend_history', JSON.stringify(history));
    }

    // Attempt to publish pointer on old sheet Settings for other static clients before switching
    try {
      await updateSettings({ customBackendUrl: norm.url });
    } catch (_) {}

    localStorage.setItem('techy_backend_mode', 'direct');
    localStorage.setItem('techy_custom_backend_url', norm.url);
    localStorage.setItem('techy_backend_label', label || 'Custom Apps Script Deployment');
    localStorage.setItem('techy_backend_updated_at', nowIso);

    recordManualAuditEvent({
      module: 'Backend',
      action: 'BACKEND_UPDATED',
      actionLabel: 'Switched Backend',
      severity: 'warning',
      targetType: 'Backend',
      targetId: norm.deploymentId || 'BACKEND_API',
      targetName: label || 'Google Apps Script Deployment',
      summary: `Switched backend API deployment to "${label || norm.deploymentId || 'Custom URL'}"`,
      details: { label: label || '', deploymentId: norm.deploymentId || '', url: norm.url }
    });

    return {
      success: true,
      message: 'Backend switched successfully! Active API updated to new deployment.',
      data: { activeUrl: norm.url, isCustom: norm.url !== DEFAULT_APPS_SCRIPT_URL }
    };
  }
}

async function resetBackendConfigRemote() {
  const { token, empId } = getAuthInfoForConfig();
  try {
    const res = await fetch(getBackendConfigEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reset', token, empId })
    });
    if (res.ok) {
      const json = await res.json();
      localStorage.removeItem('techy_backend_mode');
      localStorage.removeItem('techy_custom_backend_url');
      if (json && json.success) {
        recordManualAuditEvent({
          module: 'Backend',
          action: 'BACKEND_UPDATED',
          actionLabel: 'Reset Backend',
          severity: 'warning',
          targetType: 'Backend',
          targetId: 'BACKEND_API',
          targetName: 'Default Built-in Backend',
          summary: 'Restored backend API deployment to default built-in configuration',
          details: { action: 'reset' }
        });
      }
      return json;
    }
    if (res.status === 403) {
      return await res.json();
    }
  } catch (_) {}

  // Static fallback reset
  const prevUrl = getActiveDirectUrl();
  const prevNorm = normalizeAppsScriptUrl(prevUrl);
  const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  let history = JSON.parse(localStorage.getItem('techy_backend_history') || '[]');
  if (prevUrl && prevUrl !== DEFAULT_APPS_SCRIPT_URL) {
    history.unshift({
      url: prevUrl,
      deploymentId: prevNorm ? prevNorm.deploymentId : '',
      label: localStorage.getItem('techy_backend_label') || 'Previous Custom Deployment',
      switchedAt: nowIso
    });
    localStorage.setItem('techy_backend_history', JSON.stringify(history.slice(0, 10)));
  }

  localStorage.removeItem('techy_backend_mode');
  localStorage.removeItem('techy_custom_backend_url');
  localStorage.setItem('techy_backend_label', 'Default Built-in Backend');
  localStorage.setItem('techy_backend_updated_at', nowIso);

  recordManualAuditEvent({
    module: 'Backend',
    action: 'BACKEND_UPDATED',
    actionLabel: 'Reset Backend',
    severity: 'warning',
    targetType: 'Backend',
    targetId: 'BACKEND_API',
    targetName: 'Default Built-in Backend',
    summary: 'Restored backend API deployment to default built-in configuration',
    details: { action: 'reset' }
  });

  return {
    success: true,
    message: 'Backend restored to default built-in deployment.',
    data: { activeUrl: DEFAULT_APPS_SCRIPT_URL, isCustom: false }
  };
}

// ─────────────────────────────────────────────────────────────
// Company Calendar API Wrappers & Synchronous Schedule Helpers
// ─────────────────────────────────────────────────────────────

function getCachedCalendarEvents() {
  try {
    const raw = JSON.parse(localStorage.getItem('techy_calendar_events') || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch (_) {
    return [];
  }
}

function getCachedCalendarConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem('techy_calendar_config') || 'null');
    if (raw && Array.isArray(raw.defaultWeekendDays)) return raw;
  } catch (_) {}
  return { defaultWeekendDays: [0, 6] };
}

function getCalendarDayMap(eventsOverride) {
  const list = Array.isArray(eventsOverride) ? eventsOverride : getCachedCalendarEvents();
  const map = {};
  list.forEach(ev => {
    if (ev && ev.date) {
      map[String(ev.date).slice(0, 10)] = ev;
    }
  });
  return map;
}

/**
 * Determine whether a YYYY-MM-DD date is a required company working day.
 * - Marked 'holiday' => NOT a working day (excluded from absences)
 * - Marked 'working' or 'half_day' => IS a working day (even on a weekend!)
 * - Marked 'event' => follows default weekday/weekend rule
 * - Unmarked => working day if day-of-week is not in defaultWeekendDays
 */
function isCompanyWorkingDay(dateStr, dayMapOverride, configOverride) {
  const clean = String(dateStr || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return true;
  const map = dayMapOverride || getCalendarDayMap();
  const mark = map[clean];
  if (mark) {
    const t = String(mark.type || '').toLowerCase();
    if (t === 'holiday') return false;
    if (t === 'working' || t === 'half_day') return true;
  }
  const cfg = configOverride || getCachedCalendarConfig();
  const weekendDays = Array.isArray(cfg.defaultWeekendDays) ? cfg.defaultWeekendDays : [0, 6];
  const parts = clean.split('-').map(Number);
  const dow = new Date(parts[0], parts[1] - 1, parts[2]).getDay();
  return !weekendDays.includes(dow);
}

/**
 * Compute working-day & holiday counts for a given year and 1-based month.
 * Optionally pass `upToDate` (Date) to also compute elapsed working days strictly before today (or <= today).
 */
function getCalendarWorkingDayMetrics(year, month, upToDate, inclusiveUpTo = false) {
  const map = getCalendarDayMap();
  const cfg = getCachedCalendarConfig();
  const daysInMonth = new Date(year, month, 0).getDate();
  let totalWorkingDays = 0;
  let elapsedWorkingDays = 0;
  let holidayCount = 0;
  let workingOverrideCount = 0;
  let halfDayCount = 0;
  let eventCount = 0;
  const weekendDays = Array.isArray(cfg.defaultWeekendDays) ? cfg.defaultWeekendDays : [0, 6];

  const cutoff = upToDate ? new Date(upToDate.getFullYear(), upToDate.getMonth(), upToDate.getDate()) : null;

  for (let d = 1; d <= daysInMonth; d++) {
    const dateObj = new Date(year, month - 1, d);
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const mark = map[dateStr];
    const isDefaultWeekend = weekendDays.includes(dateObj.getDay());

    if (mark) {
      if (mark.type === 'holiday') holidayCount++;
      else if (mark.type === 'half_day') halfDayCount++;
      else if (mark.type === 'event') eventCount++;
      else if (mark.type === 'working' && isDefaultWeekend) workingOverrideCount++;
    }

    const isWorking = isCompanyWorkingDay(dateStr, map, cfg);
    if (isWorking) {
      totalWorkingDays++;
      if (cutoff) {
        const isElapsed = inclusiveUpTo ? dateObj <= cutoff : dateObj < cutoff;
        if (isElapsed) elapsedWorkingDays++;
      }
    }
  }

  return {
    totalWorkingDays,
    elapsedWorkingDays,
    holidayCount,
    workingOverrideCount,
    halfDayCount,
    eventCount,
    dayMap: map,
    config: cfg
  };
}

function getUpcomingCalendarEvents(limit = 6) {
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const events = getCachedCalendarEvents();
  return events
    .filter(ev => ev && ev.date && String(ev.date).slice(0, 10) >= todayStr)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .slice(0, limit);
}

async function getCalendarEvents(year, month) {
  const res = await apiCall('getCalendarEvents', { year, month });
  if (res && res.success && Array.isArray(res.data)) {
    if (!year && !month) {
      localStorage.setItem('techy_calendar_events', JSON.stringify(res.data));
    } else {
      // Merge fetched month/year entries into local cache so synchronous helpers stay fresh
      const existing = getCachedCalendarEvents();
      const byDate = {};
      existing.forEach(ev => { if (ev && ev.date) byDate[String(ev.date).slice(0, 10)] = ev; });
      res.data.forEach(ev => { if (ev && ev.date) byDate[String(ev.date).slice(0, 10)] = ev; });
      const merged = Object.values(byDate).sort((a, b) => String(a.date).localeCompare(String(b.date)));
      localStorage.setItem('techy_calendar_events', JSON.stringify(merged));
    }
  }
  return res;
}

async function saveCalendarEvent(payload) {
  const res = await apiCall('saveCalendarEvent', payload);
  if (res && res.success) {
    try {
      const record = (res.data && res.data.date) ? res.data : {
        id: 'CAL_' + String(payload.date || '').replace(/-/g, '_'),
        date: String(payload.date || '').slice(0, 10),
        type: String(payload.type || 'holiday').toLowerCase(),
        title: String(payload.title || '').trim(),
        notes: String(payload.notes || '').trim(),
        updatedAt: new Date().toISOString()
      };
      if (record.date) {
        const existing = getCachedCalendarEvents().filter(e => String(e.date || '').slice(0, 10) !== String(record.date).slice(0, 10));
        existing.push(record);
        existing.sort((a, b) => String(a.date).localeCompare(String(b.date)));
        localStorage.setItem('techy_calendar_events', JSON.stringify(existing));
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('techy_calendar_updated', { detail: { events: existing } }));
        }
      }
    } catch (_) {}
    if (typeof recordManualAuditEvent === 'function') {
      recordManualAuditEvent({
        module: 'Calendar',
        action: 'CALENDAR_UPDATED',
        actionLabel: 'Marked Calendar Day',
        severity: 'info',
        targetType: 'Calendar',
        targetId: payload.date || 'CAL',
        targetName: payload.title || payload.type || 'Calendar Day',
        summary: `Marked ${payload.date} as ${payload.type} (${payload.title || ''})`,
        details: { date: payload.date, type: payload.type, title: payload.title }
      });
    }
  }
  return res;
}

async function saveCalendarBatch(payload) {
  const res = await apiCall('saveCalendarBatch', payload);
  if (res && res.success) {
    try {
      if (Array.isArray(res.data) && res.data.length > 0) {
        const byDate = {};
        getCachedCalendarEvents().forEach(ev => {
          if (ev && ev.date) byDate[String(ev.date).slice(0, 10)] = ev;
        });
        res.data.forEach(ev => {
          if (ev && ev.date) byDate[String(ev.date).slice(0, 10)] = ev;
        });
        const merged = Object.values(byDate).sort((a, b) => String(a.date).localeCompare(String(b.date)));
        localStorage.setItem('techy_calendar_events', JSON.stringify(merged));
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('techy_calendar_updated', { detail: { events: merged } }));
        }
      }
    } catch (_) {}
    if (typeof recordManualAuditEvent === 'function') {
      recordManualAuditEvent({
        module: 'Calendar',
        action: 'CALENDAR_UPDATED',
        actionLabel: 'Marked Calendar Range',
        severity: 'info',
        targetType: 'Calendar',
        targetId: `${payload.startDate}_to_${payload.endDate}`,
        targetName: payload.title || payload.type || 'Calendar Range',
        summary: `Marked ${payload.startDate} to ${payload.endDate} as ${payload.type} (${payload.title || ''})`,
        details: { startDate: payload.startDate, endDate: payload.endDate, type: payload.type, title: payload.title }
      });
    }
  }
  return res;
}

async function deleteCalendarEvent(dateOrId) {
  const payload = /^\d{4}-\d{2}-\d{2}$/.test(String(dateOrId || ''))
    ? { date: dateOrId }
    : { id: dateOrId };
  const res = await apiCall('deleteCalendarEvent', payload);
  if (res && res.success) {
    try {
      const target = String(dateOrId || '').trim();
      const filtered = getCachedCalendarEvents().filter(e =>
        String(e.date || '').slice(0, 10) !== target && String(e.id || '') !== target
      );
      localStorage.setItem('techy_calendar_events', JSON.stringify(filtered));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('techy_calendar_updated', { detail: { events: filtered } }));
      }
    } catch (_) {}
    if (typeof recordManualAuditEvent === 'function') {
      recordManualAuditEvent({
        module: 'Calendar',
        action: 'CALENDAR_CLEARED',
        actionLabel: 'Reset Calendar Day',
        severity: 'info',
        targetType: 'Calendar',
        targetId: String(dateOrId || ''),
        targetName: String(dateOrId || ''),
        summary: `Reset calendar day ${dateOrId} back to default schedule`,
        details: payload
      });
    }
  }
  return res;
}

async function getCalendarConfig() {
  const res = await apiCall('getCalendarConfig');
  if (res && res.success && res.data) {
    localStorage.setItem('techy_calendar_config', JSON.stringify(res.data));
  }
  return res;
}

async function saveCalendarConfig(payload) {
  const res = await apiCall('saveCalendarConfig', payload);
  if (res && res.success && res.data) {
    localStorage.setItem('techy_calendar_config', JSON.stringify(res.data));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('techy_calendar_updated', { detail: { config: res.data } }));
    }
  }
  return res;
}

if (typeof window !== 'undefined') {
  window.getCachedCalendarEvents = getCachedCalendarEvents;
  window.getCachedCalendarConfig = getCachedCalendarConfig;
  window.getCalendarDayMap = getCalendarDayMap;
  window.isCompanyWorkingDay = isCompanyWorkingDay;
  window.getCalendarWorkingDayMetrics = getCalendarWorkingDayMetrics;
  window.getUpcomingCalendarEvents = getUpcomingCalendarEvents;
  window.getCalendarEvents = getCalendarEvents;
  window.saveCalendarEvent = saveCalendarEvent;
  window.saveCalendarBatch = saveCalendarBatch;
  window.deleteCalendarEvent = deleteCalendarEvent;
  window.getCalendarConfig = getCalendarConfig;
  window.saveCalendarConfig = saveCalendarConfig;
}

