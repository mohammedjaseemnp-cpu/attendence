/**
 * ============================================================
 * Techythrone Academy — Attendance Management System
 * Authentication & Session Module (auth.js)
 * ============================================================
 * Manages user sessions via localStorage. Every protected page
 * should call checkAuth() (or checkAdmin()) on load.
 * ============================================================
 */

// Keys stored in localStorage for the active session
const SESSION_KEYS = [
  'userToken',
  'userId',
  'userName',
  'userEmail',
  'userRole',
  'userDept',
  'userDataScope',
  'loginTime',
];

// ─────────────────────────────────────────────────────────────
// Save / Read / Clear
// ─────────────────────────────────────────────────────────────

/**
 * Persist user data into storage after a successful login.
 * Uses sessionStorage (isolated per tab) + localStorage (fallback).
 * @param {Object} user - User object returned from the login API.
 */
function saveSession(user) {
  const scope = user.dataScope || getRoleDataScope(user.role);
  // 1. Tab-isolated storage (prevents tab collisions between Admin and Trainee)
  sessionStorage.setItem('userId', user.id || '');
  sessionStorage.setItem('userName', user.name || '');
  sessionStorage.setItem('userEmail', user.email || '');
  sessionStorage.setItem('userRole', user.role || '');
  sessionStorage.setItem('userDept', user.department || '');
  sessionStorage.setItem('userToken', user.token || '');
  sessionStorage.setItem('userDataScope', scope);
  sessionStorage.setItem('loginTime', new Date().toISOString());

  // 2. Global fallback
  localStorage.setItem('userId', user.id || '');
  localStorage.setItem('userName', user.name || '');
  localStorage.setItem('userEmail', user.email || '');
  localStorage.setItem('userRole', user.role || '');
  localStorage.setItem('userDept', user.department || '');
  localStorage.setItem('userToken', user.token || '');
  localStorage.setItem('userDataScope', scope);
  localStorage.setItem('loginTime', new Date().toISOString());

  // 3. Sync authoritative multi-login permission & daily cap from login response
  if (user && user.id && user.allowMultipleLogin !== undefined && typeof setUserMultiLoginPermission === 'function') {
    setUserMultiLoginPermission(user.id, user.allowMultipleLogin);
  }
  if (user && user.id && user.maxDailyLogins !== undefined && typeof setUserMaxDailyLogins === 'function') {
    setUserMaxDailyLogins(user.id, user.maxDailyLogins);
  }
}

/**
 * Retrieve the current session.
 * Prioritizes the current tab's sessionStorage first.
 * @returns {Object|null} Session object, or null if not logged in.
 */
function getSession() {
  // Check tab-isolated storage first so two tabs can have different users logged in
  const hasTabSession = sessionStorage.getItem('userId');
  const storage = hasTabSession ? sessionStorage : localStorage;

  const userId = storage.getItem('userId');
  if (!userId) return null;

  const userRole = storage.getItem('userRole') || '';
  const storedScope = storage.getItem('userDataScope') || '';

  return {
    userId: userId,
    userName: storage.getItem('userName') || '',
    userEmail: storage.getItem('userEmail') || '',
    userRole: userRole,
    userDept: storage.getItem('userDept') || '',
    userToken: storage.getItem('userToken') || '',
    userDataScope: storedScope || getRoleDataScope(userRole),
    loginTime: storage.getItem('loginTime') || '',
  };
}

/**
 * Remove all session-related keys from both tab and global storage.
 */
function clearSession() {
  SESSION_KEYS.forEach((key) => {
    sessionStorage.removeItem(key);
    localStorage.removeItem(key);
  });
  if (typeof invalidateApiReadCache === 'function') {
    invalidateApiReadCache();
  }
}

// ─────────────────────────────────────────────────────────────
// Auth Guards
// ─────────────────────────────────────────────────────────────

/**
 * Ensure the user is authenticated.
 * If not, redirect to the login page immediately.
 * @returns {Object} The current session object.
 */
function appNavigate(target, options) {
  if (typeof window !== 'undefined' && typeof window.__reactRouterNavigate === 'function') {
    window.__reactRouterNavigate(target, options);
  } else if (typeof window !== 'undefined') {
    window.location.href = target;
  }
}
if (typeof window !== 'undefined') {
  window.appNavigate = appNavigate;
}

function checkAuth() {
  const session = getSession();

  if (!session || !session.userToken) {
    if (session && !session.userToken) {
      clearSession();
    }
    appNavigate('/');
    return null;
  }

  return session;
}

const ADMIN_ROLES = [
  'superadmin',
  'admin',
  'teamhead',
  'teammanager',
  'branchhead',
  'teamlead',
  'instructor'
];

function isAdminRole(role) {
  if (!role) return false;
  const r = String(role).toLowerCase().replace(/[\s_-]/g, '');
  if (r === 'trainee' || r === 'student') return false;
  if (ADMIN_ROLES.includes(r)) return true;
  // If role hierarchy is known and less than 8, it is an administrative/staff role
  if (typeof getHierarchyForRole === 'function') {
    return getHierarchyForRole(role) < 8;
  }
  return true; // Any non-trainee / non-student role is an admin-tier staff member
}

/**
 * Ensure the user is an authenticated admin.
 * Redirects non-admins to the login page.
 * @returns {Object} The current session object.
 */
function checkAdmin() {
  const session = checkAuth();

  if (session && !isAdminRole(session.userRole)) {
    // Authenticated but not in an admin/management role — send to student dashboard
    appNavigate('/student/dashboard');
    return null;
  }

  return session;
}

// ─────────────────────────────────────────────────────────────
// Convenience Helpers
// ─────────────────────────────────────────────────────────────

/**
 * Quick boolean check — is there an active session?
 * @returns {boolean}
 */
function isLoggedIn() {
  return getSession() !== null;
}

/**
 * Log the user out: invalidate session token server-side, clear local session, and redirect to login.
 */
async function logout() {
  try {
    if (typeof apiCall === 'function') {
      await apiCall('logout');
    }
  } catch (err) {
    // Non-blocking fallback if network is offline
    console.warn('[Security] Remote session logout notification skipped:', err);
  }
  clearSession();
  appNavigate('/');
}

// ─────────────────────────────────────────────────────────────
// Role-Based Access Control (RBAC) Module Permissions
// ─────────────────────────────────────────────────────────────

const PAGE_MODULE_MAP = {
  dashboard: 'dashboard',
  users: 'user_management',
  teams: 'team_management',
  roles: 'system_configuration',
  branches: 'branches_classes',
  attendance: 'attendance_logs',
  ratios: 'attendance_ratios',
  leaves: 'leave_applications',
  assets: 'asset_management',
  tasks: 'task_management',
  'audit-trail': 'audit_trail',
  backend: 'backend_config',
  settings: 'settings'
};

const MODULE_PAGE_MAP = {
  dashboard: 'dashboard.html',
  user_management: 'users.html',
  team_management: 'teams.html',
  system_configuration: 'roles.html',
  branches_classes: 'branches.html',
  attendance_logs: 'attendance.html',
  attendance_ratios: 'ratios.html',
  leave_applications: 'leaves.html',
  asset_management: 'assets.html',
  task_management: 'tasks.html',
  audit_trail: 'audit-trail.html',
  backend_config: 'backend.html',
  settings: 'settings.html'
};

function getDefaultRoleDataScope(roleId) {
  const clean = String(roleId || '').toLowerCase().replace(/[\s_-]+/g, '');
  if (clean === 'superadmin' || clean === 'admin' || clean === 'administrator') {
    return 'all';
  }
  if (!clean || clean === 'trainee' || clean === 'student') {
    return 'self';
  }
  if (typeof getHierarchyForRole === 'function') {
    const tier = getHierarchyForRole(roleId);
    if (tier <= 2) return 'all';
    if (tier >= 8) return 'self';
    return 'team';
  }
  return 'team';
}

function getRoleDataScope(roleId) {
  const clean = String(roleId || '').toLowerCase().replace(/[\s_-]+/g, '');
  if (clean === 'superadmin' || clean === 'admin' || clean === 'administrator') return 'all';
  if (!clean || clean === 'trainee' || clean === 'student') return 'self';
  if (typeof getHierarchyForRole === 'function') {
    const tier = getHierarchyForRole(roleId);
    if (tier <= 2) return 'all';
    if (tier >= 8) return 'self';
    return 'team';
  }
  return getDefaultRoleDataScope(clean);
}

function getCurrentUserDataScope() {
  const session = getSession();
  if (!session) return 'self';
  const cleanRole = String(session.userRole || '').toLowerCase().replace(/[\s_-]+/g, '');
  const tier = typeof getHierarchyForRole === 'function' ? getHierarchyForRole(session.userRole) : 99;
  if (
    String(session.userId || '').trim().toUpperCase() === 'EMP001' ||
    cleanRole === 'superadmin' ||
    cleanRole === 'admin' ||
    cleanRole === 'administrator' ||
    tier <= 2
  ) {
    return 'all';
  }
  return getRoleDataScope(session.userRole);
}

function isTeamScopedUser() {
  return getCurrentUserDataScope() === 'team';
}

function getScopedEmployeeIdsForUser(userId, employeesList) {
  const allowed = new Set();
  const cleanSelf = String(userId || '').trim().toUpperCase();
  if (cleanSelf) allowed.add(cleanSelf);
  let list = Array.isArray(employeesList) ? employeesList : null;
  if (!list) {
    try {
      list = JSON.parse(localStorage.getItem('techy_employees') || '[]');
    } catch (_) {
      list = [];
    }
  }
  let leaderMap = {};
  try {
    leaderMap = JSON.parse(localStorage.getItem('techy_leader_map') || '{}');
  } catch (_) {
    leaderMap = {};
  }
  list.forEach(emp => {
    if (!emp || !emp.id) return;
    const empIdUpper = String(emp.id).trim().toUpperCase();
    const assignedLeader = String(
      (leaderMap && leaderMap[emp.id] !== undefined ? leaderMap[emp.id] : emp.leaderId) || ''
    ).trim().toUpperCase();
    if (assignedLeader && assignedLeader === cleanSelf) {
      allowed.add(empIdUpper);
    }
  });
  return allowed;
}

function renderTeamScopeBanner(targetSelector, suffixText) {
  if (typeof document === 'undefined') return;
  const host = typeof targetSelector === 'string'
    ? (document.getElementById(targetSelector) || document.querySelector(targetSelector))
    : targetSelector;
  if (!host) return;

  const existing = host.querySelector('.team-scope-banner');
  if (!isTeamScopedUser()) {
    if (existing) existing.remove();
    return;
  }

  const session = getSession();
  const allowed = session ? getScopedEmployeeIdsForUser(session.userId) : new Set();
  const teamCount = Math.max(0, allowed.size - (session && session.userId ? 1 : 0));
  const memberLabel = teamCount === 1 ? '1 assigned member' : `${teamCount} assigned members`;
  const detail = suffixText ? ` · ${suffixText}` : '';

  const el = existing || document.createElement('div');
  el.className = 'team-scope-banner';
  el.innerHTML = `
    <span class="team-scope-banner-icon" aria-hidden="true">${typeof lucideIcon === 'function' ? lucideIcon('users', 14) : ''}</span>
    <span class="team-scope-banner-text">
      <strong>Team Scope Active</strong>
      <span class="team-scope-sep" aria-hidden="true">·</span>
      <span>Showing ${memberLabel} + you${detail}</span>
    </span>
  `;
  if (!existing) {
    host.insertBefore(el, host.firstChild);
  }
}

function getCurrentUserPermissions() {
  const session = getSession();
  if (!session) return [];

  // Super Admin (EMP001 or role 'superadmin' or Tier 1) has master unrestricted access to all modules
  const cleanRoleInit = (session.userRole || '').toLowerCase().replace(/[\s_-]+/g, '');
  const initTier = (typeof getHierarchyForRole === 'function') ? getHierarchyForRole(session.userRole) : 99;
  const isSuperAdmin = (String(session.userId || '').trim().toUpperCase() === 'EMP001') || cleanRoleInit === 'superadmin' || initTier === 1;
  if (isSuperAdmin) {
    return [
      'dashboard',
      'user_management',
      'team_management',
      'calendar_management',
      'attendance_logs',
      'attendance_ratios',
      'leave_applications',
      'asset_management',
      'task_management',
      'audit_trail',
      'branches_classes',
      'settings',
      'system_configuration',
      'backend_config'
    ];
  }

  // Lookup in localStorage techy_roles
  try {
    const roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');
    const cleanRole = (session.userRole || '').toLowerCase().replace(/[\s_-]+/g, '');
    const found = roles.find(r => {
      const rId = (r.roleId || '').toLowerCase().replace(/[\s_-]+/g, '');
      return rId === cleanRole ||
             (cleanRole === 'student' && rId === 'trainee') ||
             (cleanRole === 'trainee' && rId === 'student') ||
             (cleanRole === 'administrator' && rId === 'admin') ||
             (cleanRole === 'admin' && rId === 'administrator');
    });
    if (found && Array.isArray(found.permissions)) {
      const perms = [...found.permissions];
      if (!perms.includes('task_management')) perms.push('task_management');
      if ((cleanRole === 'admin' || cleanRole === 'administrator') && !perms.includes('audit_trail')) {
        perms.push('audit_trail');
      }
      if ((cleanRole === 'admin' || cleanRole === 'administrator') && !perms.includes('calendar_management')) {
        perms.push('calendar_management');
      }
      if ((cleanRole === 'admin' || cleanRole === 'administrator' || perms.includes('user_management')) && !perms.includes('team_management')) {
        perms.push('team_management');
      }
      // Team-scoped leaders (e.g. Instructor, Team Lead) need access to team attendance ratios, leaves, and read-only team assets
      const roleScope = getRoleDataScope(cleanRole);
      if (roleScope === 'team') {
        ['attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'].forEach(k => {
          if (!perms.includes(k)) perms.push(k);
        });
      }
      return perms;
    }
  } catch (e) {
    console.warn('Error reading role permissions:', e);
  }

  // Default permissions if not found in cache - fallback by hierarchy tier
  const tier = (typeof getHierarchyForRole === 'function') ? getHierarchyForRole(session.userRole) : 8;
  const tierPerms = {
    1: ['dashboard', 'user_management', 'team_management', 'calendar_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management', 'audit_trail', 'branches_classes', 'settings', 'system_configuration'],
    2: ['dashboard', 'user_management', 'team_management', 'calendar_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management', 'audit_trail', 'branches_classes', 'settings'],
    3: ['dashboard', 'user_management', 'team_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'],
    4: ['dashboard', 'team_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'task_management'],
    5: ['dashboard', 'attendance_logs', 'leave_applications', 'branches_classes', 'task_management'],
    6: ['dashboard', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'],
    7: ['dashboard', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'],
    8: ['dashboard', 'task_management']
  };

  if (tierPerms[tier]) {
    return tierPerms[tier];
  }

  const defaultRolePerms = {
    admin: ['dashboard', 'user_management', 'team_management', 'calendar_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management', 'audit_trail', 'branches_classes', 'settings'],
    teamhead: ['dashboard', 'user_management', 'team_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'],
    teammanager: ['dashboard', 'team_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'task_management'],
    branchhead: ['dashboard', 'attendance_logs', 'leave_applications', 'branches_classes', 'task_management'],
    teamlead: ['dashboard', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'],
    instructor: ['dashboard', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'],
    trainee: ['dashboard', 'task_management']
  };

  const clean = (session.userRole || '').toLowerCase().replace(/[\s_-]/g, '');
  const mappedKey = (clean === 'administrator') ? 'admin' : (clean === 'student' ? 'trainee' : clean);
  return defaultRolePerms[mappedKey] || ['dashboard'];
}

function hasPermission(moduleKey) {
  const perms = getCurrentUserPermissions();
  return perms.includes(moduleKey);
}

function canManageCalendar() {
  const session = getSession();
  if (!session) return false;
  const cleanRole = String(session.userRole || '').toLowerCase().replace(/[\s_-]+/g, '');
  const tier = typeof getHierarchyForRole === 'function' ? getHierarchyForRole(session.userRole) : 99;
  if (
    String(session.userId || '').trim().toUpperCase() === 'EMP001' ||
    cleanRole === 'superadmin' ||
    cleanRole === 'admin' ||
    cleanRole === 'administrator' ||
    tier <= 2
  ) {
    return true;
  }
  return hasPermission('calendar_management');
}

function canDelegateCalendarAccess() {
  const session = getSession();
  if (!session) return false;
  const cleanRole = String(session.userRole || '').toLowerCase().replace(/[\s_-]+/g, '');
  const tier = typeof getHierarchyForRole === 'function' ? getHierarchyForRole(session.userRole) : 99;
  return (
    String(session.userId || '').trim().toUpperCase() === 'EMP001' ||
    cleanRole === 'superadmin' ||
    cleanRole === 'admin' ||
    cleanRole === 'administrator' ||
    tier <= 2
  );
}

function canAccessPage(pageName) {
  // Main Menu personal & company-wide modules (Dashboard, Attendance, Calendar, Leaves, Profile/Settings)
  // are accessible to all authenticated users.
  if (
    pageName === 'dashboard' ||
    pageName === 'attendance' ||
    pageName === 'calendar' ||
    pageName === 'leaves' ||
    pageName === 'settings' ||
    pageName === 'profile'
  ) {
    return true;
  }
  const moduleKey = PAGE_MODULE_MAP[pageName];
  if (!moduleKey) return true;
  return hasPermission(moduleKey);
}

function enforcePagePermission(activePage) {
  const session = checkAdmin();
  if (!session) return false;

  if (!canAccessPage(activePage)) {
    console.warn(`[RBAC] Access denied for user "${session.userName || session.userId}" (${session.userRole}) on module "${activePage}"`);

    const moduleNames = {
      dashboard: 'Dashboard',
      users: 'User Management',
      teams: 'Team Management',
      roles: 'System Configuration (Roles & Permissions)',
      branches: 'Branches & Classes',
      attendance: 'Attendance Logs',
      ratios: 'Attendance Ratios',
      leaves: 'Leave Applications',
      assets: 'Asset Management',
      tasks: 'Task Management',
      'audit-trail': 'Audit Trail',
      backend: 'Backend API Configuration',
      settings: 'Settings'
    };
    const modLabel = moduleNames[activePage] || activePage;

    if (typeof showToast === 'function') {
      showToast(`Access Denied: Your role does not have permission to access ${modLabel}.`, 'error');
    }

    const mainContent = document.querySelector('.main-content');
    if (mainContent) {
      mainContent.innerHTML = `
        <div style="padding: 3rem 2rem; text-align: center; background: white; border-radius: 12px; margin: 2rem auto; max-width: 580px; box-shadow: var(--shadow); border: 1px solid var(--border);">
          <div style="display: inline-flex; align-items: center; justify-content: center; width: 64px; height: 64px; border-radius: 16px; background: #FEF2F2; color: #DC2626; margin-bottom: 1rem;">${typeof lucideIcon === 'function' ? lucideIcon('lock', 32) : ''}</div>
          <h2 style="color: #DC2626; margin-bottom: 0.5rem; font-size: 1.6rem;">Access Denied</h2>
          <p style="color: #4B5563; font-size: 0.95rem; margin-bottom: 0.75rem;">
            You do not have permission to access <strong>${typeof escapeHtml === 'function' ? escapeHtml(modLabel) : String(modLabel || '').replace(/[<>&"']/g, '')}</strong>.
          </p>
          <p style="color: #6B7280; font-size: 0.85rem; margin-bottom: 1.75rem;">
            Your current role is <strong>${typeof escapeHtml === 'function' ? escapeHtml(session.userRole || 'User') : String(session.userRole || 'User').replace(/[<>&"']/g, '')}</strong>. Please contact your Super Administrator to request permission.
          </p>
          <a href="dashboard.html" class="btn btn-primary" style="display: inline-flex; align-items: center; gap: 8px;">
            Return to Dashboard
          </a>
        </div>
      `;
    }

    const perms = getCurrentUserPermissions();
    for (const mod of perms) {
      if (MODULE_PAGE_MAP[mod] && PAGE_MODULE_MAP[activePage] !== mod) {
        setTimeout(() => {
          appNavigate('/admin/' + MODULE_PAGE_MAP[mod].replace(/\.html$/, ''));
        }, 1200);
        return false;
      }
    }

    setTimeout(() => {
      appNavigate('/student/dashboard');
    }, 1200);
    return false;
  }
  return true;
}

if (typeof window !== 'undefined') {
  window.getDefaultRoleDataScope = getDefaultRoleDataScope;
  window.getRoleDataScope = getRoleDataScope;
  window.getCurrentUserDataScope = getCurrentUserDataScope;
  window.isTeamScopedUser = isTeamScopedUser;
  window.getScopedEmployeeIdsForUser = getScopedEmployeeIdsForUser;
  window.renderTeamScopeBanner = renderTeamScopeBanner;
  window.canManageCalendar = canManageCalendar;
  window.canDelegateCalendarAccess = canDelegateCalendarAccess;
}
