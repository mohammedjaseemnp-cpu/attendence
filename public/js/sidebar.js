/**
 * ============================================================
 * Techythrone Academy — Sidebar Builder
 * Dynamically builds the admin sidebar with RBAC permission filtering
 * ============================================================
 */

let __currentActivePage = null;

function buildAdminSidebar(activePage) {
  if (activePage) __currentActivePage = activePage;
  const page = activePage || __currentActivePage;

  if (typeof window !== 'undefined' && window.__REACT_ROUTER_SIDEBAR_ACTIVE__) {
    let isAllowed = true;
    if (typeof enforcePagePermission === 'function') {
      isAllowed = Boolean(enforcePagePermission(page));
    }
    if (typeof window.__refreshReactSidebar === 'function') {
      window.__refreshReactSidebar(page);
    }
    const activeSession = typeof getSession === 'function' ? getSession() : null;
    if (isAllowed && activeSession && activeSession.userToken && typeof getRoles === 'function' && !window.__rolesSyncStarted) {
      window.__rolesSyncStarted = true;
      getRoles()
        .then((res) => {
          if (res && res.success && Array.isArray(res.data) && typeof window.__refreshReactSidebar === 'function') {
            window.__refreshReactSidebar(__currentActivePage);
          }
        })
        .catch(() => {});
    }
    return;
  }

  const sidebar = document.getElementById('sidebar');
  if (!sidebar) return;

  // Enforce access permission for the current active page
  if (typeof enforcePagePermission === 'function') {
    const isAllowed = enforcePagePermission(page);
    if (!isAllowed) return;
  }

  // Check granular module permissions
  const session = (typeof getSession === 'function') ? getSession() : null;
  const cleanRole = (session && session.userRole ? String(session.userRole) : '').toLowerCase().replace(/[\s_-]+/g, '');
  const myTier = (session && typeof getRoleTier === 'function') ? getRoleTier(session.userRole) : 1;
  const isSuperAdmin = Boolean(session && ((String(session.userId || '').trim().toUpperCase() === 'EMP001') || cleanRole === 'superadmin' || myTier === 1));
  const isAdmin = isSuperAdmin || Boolean(session && (cleanRole === 'admin' || cleanRole === 'administrator' || myTier <= 2));

  const canDashboard = (typeof hasPermission === 'function') ? hasPermission('dashboard') : true;
  const canUsers = (typeof hasPermission === 'function') ? hasPermission('user_management') : true;
  const canTeams = isSuperAdmin || isAdmin || ((typeof hasPermission === 'function') ? (hasPermission('team_management') || hasPermission('user_management')) : true);
  const canRoles = (typeof hasPermission === 'function') ? hasPermission('system_configuration') : true;
  const canBranches = (typeof hasPermission === 'function') ? hasPermission('branches_classes') : true;
  const canAssets = (typeof hasPermission === 'function') ? hasPermission('asset_management') : true;
  const canTasks = (typeof hasPermission === 'function') ? (hasPermission('task_management') || isSuperAdmin || isAdmin || myTier <= 7) : true;
  const canAuditTrail = isSuperAdmin || isAdmin || (typeof hasPermission === 'function' && hasPermission('audit_trail'));
  const canBackend = isSuperAdmin || (typeof hasPermission === 'function' && hasPermission('backend_config'));
  const canAttendance = (typeof hasPermission === 'function') ? hasPermission('attendance_logs') : true;
  const canRatios = (typeof hasPermission === 'function') ? hasPermission('attendance_ratios') : true;
  const canLeaves = (typeof hasPermission === 'function') ? hasPermission('leave_applications') : true;
  const canSettings = (typeof hasPermission === 'function') ? hasPermission('settings') : true;

  const hasAnyManagement = canUsers || canTeams || canRoles || canBranches || canAssets || canTasks || canAuditTrail || canBackend;
  const isManagementPage = ['users', 'teams', 'roles', 'branches', 'assets', 'tasks', 'audit-trail', 'backend'].includes(page);
  const mgmtOpen = isManagementPage ? ' open' : '';

  // Determine current tab context for pages that share personal and supervisory modes
  const search = window.location.search || '';
  const isReviewLeaves = (page === 'leaves') && search.includes('tab=review');
  const isAllAttendance = (page === 'attendance') && search.includes('tab=all');

  const isMyAttendanceActive = (page === 'attendance') && !isAllAttendance;
  const isMyLeavesActive = (page === 'leaves') && !isReviewLeaves;
  const isProfileActive = (page === 'profile');
  const isDashboardActive = (page === 'dashboard');
  const isSettingsActive = (page === 'settings');

  let managementGroupHtml = '';
  if (hasAnyManagement) {
    let subItemsHtml = '';
    if (canUsers) {
      subItemsHtml += `
        <a href="users.html" class="nav-sub-item${page === 'users' ? ' active' : ''}">
          <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
          Users
        </a>
      `;
    }
    if (canTeams) {
      subItemsHtml += `
        <a href="teams.html" class="nav-sub-item${page === 'teams' ? ' active' : ''}">
          <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
          Teams
        </a>
      `;
    }
    if (canRoles) {
      subItemsHtml += `
        <a href="roles.html" class="nav-sub-item${page === 'roles' ? ' active' : ''}">
          <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
          Roles
        </a>
      `;
    }
    if (canBranches) {
      subItemsHtml += `
        <a href="branches.html" class="nav-sub-item${page === 'branches' ? ' active' : ''}">
          <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="6" y1="3" x2="6" y2="15"></line><circle cx="18" cy="6" r="3"></circle><circle cx="6" cy="18" r="3"></circle><path d="M18 9a9 9 0 0 1-9 9"></path></svg>
          Branches
        </a>
      `;
    }
    if (canAssets) {
      subItemsHtml += `
        <a href="assets.html" class="nav-sub-item${page === 'assets' ? ' active' : ''}">
          <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
          Assets
        </a>
      `;
    }
    if (canTasks) {
      subItemsHtml += `
        <a href="tasks.html" class="nav-sub-item${page === 'tasks' ? ' active' : ''}">
          <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"></path><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>
          Tasks
        </a>
      `;
    }
    if (canAuditTrail) {
      subItemsHtml += `
        <a href="audit-trail.html" class="nav-sub-item${page === 'audit-trail' ? ' active' : ''}" title="Audit Trail & Activity Logs">
          <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path><path d="M12 7v5l4 2"></path></svg>
          Audit Trail
          <span id="sidebarAuditAlertCount" class="nav-alert-count" style="display:none;">0</span>
        </a>
      `;
    }
    if (canBackend) {
      subItemsHtml += `
        <a href="backend.html" class="nav-sub-item${page === 'backend' ? ' active' : ''}" title="Super Admin: Switch Backend API Deployment">
          <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="9" ry="3"></ellipse><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path></svg>
          Backend Config
        </a>
      `;
    }

    managementGroupHtml = `
      <!-- Management Dropdown -->
      <div class="nav-group${mgmtOpen}" id="managementGroup">
        <div class="nav-group-toggle${isManagementPage ? ' active' : ''}" onclick="toggleNavGroup('managementGroup')">
          <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
          <span class="nav-label-text">Management</span>
          <svg class="nav-group-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"></polyline></svg>
        </div>
        <div class="nav-group-items">
          ${subItemsHtml}
        </div>
      </div>
    `;
  }

  // Supervisory/Administration section exists if the user has supervisory permissions
  const hasAdminSection = hasAnyManagement || canAttendance || canRatios || canLeaves || canSettings;

  sidebar.innerHTML = `
    <div class="sidebar-brand">
      <img src="../assets/logo.png?v=7.0" alt="Techythrone Academy">
    </div>

    <nav class="sidebar-nav">
      <!-- ═════════════════════════════════════════════════════════ -->
      <!-- MAIN MENU: Available to EVERYONE for their own details   -->
      <!-- ═════════════════════════════════════════════════════════ -->
      <div class="nav-label">Main Menu</div>

      <a href="dashboard.html" class="nav-item${isDashboardActive ? ' active' : ''}">
        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
        Dashboard
      </a>

      <a href="attendance.html?tab=my" class="nav-item${isMyAttendanceActive ? ' active' : ''}" title="My Personal Attendance & Geo-Locations">
        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
        My Attendance
      </a>

      <a href="calendar.html" class="nav-item${page === 'calendar' ? ' active' : ''}" title="Company Working & Leave Calendar">
        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line><path d="M8 14h.01"></path><path d="M12 14h.01"></path><path d="M16 14h.01"></path></svg>
        Calendar
      </a>

      <a href="leaves.html?tab=my" class="nav-item${isMyLeavesActive ? ' active' : ''}" title="Apply for Leave & View My Requests">
        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
        Leave Requests
      </a>

      <a href="profile.html" class="nav-item${isProfileActive ? ' active' : ''}" title="Personal Profile & Password Settings">
        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
        My Profile
      </a>

      <!-- ═════════════════════════════════════════════════════════ -->
      <!-- ADMINISTRATION: Supervisory & Management Modules         -->
      <!-- ═════════════════════════════════════════════════════════ -->
      ${hasAdminSection ? `
        <div class="nav-label" style="margin-top: 1.25rem;">Administration</div>

        ${managementGroupHtml}

        ${canAttendance ? `
          <a href="attendance.html?tab=all" class="nav-item${isAllAttendance ? ' active' : ''}">
            <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
            Attendance Logs
          </a>
        ` : ''}

        ${canRatios ? `
          <a href="ratios.html" class="nav-item${page === 'ratios' ? ' active' : ''}">
            <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>
            Attendance Ratios
          </a>
        ` : ''}

        ${canLeaves ? `
          <a href="leaves.html?tab=review" class="nav-item${isReviewLeaves ? ' active' : ''}">
            <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
            Review Leave Applications
          </a>
        ` : ''}

        ${canSettings ? `
          <a href="settings.html" class="nav-item${isSettingsActive ? ' active' : ''}" title="Company Settings & Configuration">
            <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
            Company Settings
          </a>
        ` : ''}
      ` : ''}
    </nav>

    <div class="sidebar-footer">
      <a href="#" class="nav-item logout-item" onclick="logout(); return false;">
        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
        Sign Out
      </a>
    </div>
  `;

  // Asynchronous background sync for fresh roles from remote API
  if (typeof getRoles === 'function' && !window.__rolesSyncStarted) {
    window.__rolesSyncStarted = true;
    getRoles().then(res => {
      if (res && res.success && Array.isArray(res.data)) {
        buildAdminSidebar(__currentActivePage);
      }
    }).catch(() => {});
  }
}

window.refreshAdminSidebar = function() {
  if (__currentActivePage) {
    buildAdminSidebar(__currentActivePage);
  }
};

// Listen to storage events across tabs (e.g. Super Admin changes perms in Tab A, Admin in Tab B updates instantly)
window.addEventListener('storage', function(e) {
  if (e.key === 'techy_roles' || e.key === 'userRole') {
    if (__currentActivePage) {
      buildAdminSidebar(__currentActivePage);
    }
  }
});

// Listen to custom role update event within the same window/tab
window.addEventListener('techy_roles_updated', function() {
  if (__currentActivePage) {
    buildAdminSidebar(__currentActivePage);
  }
});

window.addEventListener('techy_rate_alerts_updated', function(ev) {
  const el = document.getElementById('sidebarAuditAlertCount');
  if (!el) return;
  const count = ev && ev.detail && typeof ev.detail.activeCount === 'number' ? ev.detail.activeCount : 0;
  el.textContent = String(count);
  el.style.display = count > 0 ? 'inline-flex' : 'none';
});

function toggleNavGroup(groupId) {
  const group = document.getElementById(groupId);
  if (group) group.classList.toggle('open');
}
