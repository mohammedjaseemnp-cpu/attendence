/**
 * ============================================================
 * Techythrone Academy — Task Management & Employee Tracking (tasks.js)
 * ============================================================
 * Features:
 *  1. Admin & Supervisor Task Creation & Assignment (Hierarchical).
 *  2. Real-time Employee Task Tracking (Status, Progress 0-100%, Overdue alerts).
 *  3. Employee Work Deliverables / Completion Notes verification.
 *  4. Granular Filtering (Employee, Status, Priority, Department).
 * ============================================================
 */

let allTasksList = [];
let allTaskEmployeesList = [];
let currentTasksSession = null;
let currentTaskFilter = 'all';
let currentTabMode = 'all'; // 'all' (team tracking) | 'my' (assigned to me)
let editingTaskId = null;

// ── Check Admin / Staff Session ──────────────────────────────
function checkTasksAuth() {
  const session = getSession();
  if (!session || !session.userId) {
    if (typeof window.appNavigate === 'function') {
      window.appNavigate('/');
    } else {
      window.location.href = '/';
    }
    return null;
  }
  return session;
}

// ── Page Initialization ──────────────────────────────────────
async function initAdminTasksPage() {
  currentTasksSession = checkTasksAuth();
  if (!currentTasksSession) return;

  const headerUserEl = document.getElementById('headerUserName');
  if (headerUserEl) {
    headerUserEl.textContent = currentTasksSession.userName || 'Admin';
  }

  // Check URL query parameters for initial tab
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('tab') === 'my') {
    currentTabMode = 'my';
  }

  // Initialize Sidebar immediately
  if (typeof buildAdminSidebar === 'function') {
    buildAdminSidebar('tasks');
  }

  // Set up tab buttons
  updateTabUI();

  // 1. Instant Cache-First: populate immediately from localStorage (0 ms latency)
  loadEmployeesFromCache();
  loadTasksFromCache();

  // 2. Background Asynchronous Revalidation: fetch latest without blocking UI
  Promise.all([
    syncFreshEmployees(),
    syncFreshTasks()
  ]).catch(err => console.warn('Background sync note:', err));
}

// ── Cache-First Employee Loading ─────────────────────────────
function loadEmployeesFromCache() {
  try {
    const cached = JSON.parse(localStorage.getItem('techy_employees') || '[]');
    if (typeof isTeamScopedUser === 'function' && isTeamScopedUser(currentTasksSession) && typeof getScopedEmployeeIdsForUser === 'function') {
      const scopedSet = getScopedEmployeeIdsForUser(currentTasksSession?.userId, cached);
      allTaskEmployeesList = Array.isArray(cached)
        ? cached.filter(e => scopedSet && scopedSet.has(String(e.id || '').trim().toUpperCase()))
        : [];
    } else {
      allTaskEmployeesList = Array.isArray(cached) ? cached : [];
    }
  } catch (e) {
    allTaskEmployeesList = [];
  }
  populateEmployeeDropdowns();
}

async function syncFreshEmployees() {
  try {
    const res = await getEmployees();
    if (res && res.success && res.data) {
      allTaskEmployeesList = Array.isArray(res.data) ? res.data : (res.data.employees || []);
      populateEmployeeDropdowns();
    }
  } catch (err) {
    console.warn('Background employee sync note:', err);
  }
}

async function loadEmployeesForTasks() {
  loadEmployeesFromCache();
  return syncFreshEmployees();
}

function populateEmployeeDropdowns() {
  const assignList = document.getElementById('taskAssigneeList');
  const filterSelect = document.getElementById('taskEmployeeFilter');

  const isTeamScoped = (typeof isTeamScopedUser === 'function') && isTeamScopedUser(currentTasksSession);
  const myTier = (typeof getRoleTier === 'function')
    ? getRoleTier(currentTasksSession?.userRole)
    : 1;

  if (typeof renderTeamScopeBanner === 'function') {
    renderTeamScopeBanner('.main-content', {
      teamSize: Math.max(0, allTaskEmployeesList.length - 1),
      contextLabel: 'tasks & deliverables'
    });
  }

  // Filter assignable employees:
  // - If team-scoped leader/instructor: any active member in their scoped team (5-15 members + self)
  // - Otherwise: active members at or below caller's hierarchy tier
  const assignable = allTaskEmployeesList.filter(emp => {
    if ((emp.status || 'active').toLowerCase() !== 'active') return false;
    if (isTeamScoped) return true;
    const empTier = (typeof getRoleTier === 'function') ? getRoleTier(emp.role) : 99;
    return empTier >= myTier; // equal or subordinate tiers
  });

  if (assignList) {
    const prevSelected = new Set(getSelectedAssigneeIds());
    if (assignable.length === 0) {
      assignList.innerHTML = '<div style="padding: 8px; font-size: 0.84rem; color: #6B7280;">No assignable employees found.</div>';
    } else {
      assignList.innerHTML = assignable.map(e => {
        const checked = prevSelected.has(e.id) ? 'checked' : '';
        const dept = e.department || 'General';
        return `
          <label class="task-assignee-option" data-search="${escapeHtml((e.name + ' ' + e.id + ' ' + dept).toLowerCase())}">
            <input type="checkbox" class="task-assignee-cb" value="${escapeHtml(e.id)}" data-dept="${escapeHtml(dept)}" ${checked} onchange="handleAssigneeChange()">
            <span style="font-weight: 700; color: #1E1B4B;">${escapeHtml(e.name)}</span>
            <span style="font-size: 0.84rem; color: #6B7280; font-weight: 500;">(${escapeHtml(e.id)} • ${escapeHtml(dept)})</span>
          </label>
        `;
      }).join('');
    }
    handleAssigneeChange();
  }

  if (filterSelect) {
    const currentFilterVal = filterSelect.value;
    filterSelect.innerHTML = `<option value="">${isTeamScoped ? 'All Team Members' : 'All Employees'}</option>` +
      allTaskEmployeesList.map(e => `
        <option value="${escapeHtml(e.id)}">${escapeHtml(e.name)} (${escapeHtml(e.id)})</option>
      `).join('');
    if (currentFilterVal) filterSelect.value = currentFilterVal;
  }
}

// ── Cache-First Task Loading ─────────────────────────────────
const LEGACY_DEMO_TASK_TITLES = new Set([
  'Complete Full Security Audit Report',
  'Review Batch Check-In Discrepancies',
  'Curriculum Plan for Cyber Defense Batch 4',
  'Configure Lab Workstations & Software'
]);

function loadTasksFromCache() {
  try {
    const cached = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
    // Remove legacy pre-seeded demo tasks if still lingering in localStorage
    let cleaned = Array.isArray(cached)
      ? cached.filter(t => !LEGACY_DEMO_TASK_TITLES.has(t && t.title))
      : [];
    if (Array.isArray(cached) && cleaned.length !== cached.length) {
      localStorage.setItem('techy_tasks', JSON.stringify(cleaned));
    }
    if (typeof isTeamScopedUser === 'function' && isTeamScopedUser(currentTasksSession) && typeof getScopedEmployeeIdsForUser === 'function') {
      const scopedSet = getScopedEmployeeIdsForUser(currentTasksSession?.userId);
      const myId = String(currentTasksSession?.userId || '').trim().toUpperCase();
      allTasksList = cleaned.filter(t => {
        const assignee = String(t.assignedTo || '').trim().toUpperCase();
        const assigner = String(t.assignedBy || '').trim().toUpperCase();
        return (scopedSet && scopedSet.has(assignee)) || (myId && assigner === myId);
      });
    } else {
      allTasksList = cleaned;
    }
  } catch (e) {
    allTasksList = [];
  }

  renderTaskStats();
  renderTasksTable();
}

async function syncFreshTasks() {
  try {
    const res = await getTasks();
    if (res && res.success && Array.isArray(res.data)) {
      allTasksList = res.data.filter(t => !LEGACY_DEMO_TASK_TITLES.has(t && t.title));
      try {
        localStorage.setItem('techy_tasks', JSON.stringify(allTasksList));
      } catch (e) {}
      renderTaskStats();
      renderTasksTable();
    }
  } catch (err) {
    console.warn('Background task sync note:', err);
  }
}

async function loadTasksData() {
  loadTasksFromCache();
  return syncFreshTasks();
}

// ── Render Stats Row ─────────────────────────────────────────
function renderTaskStats() {
  const totalEl = document.getElementById('statTotalTasks');
  const inProgEl = document.getElementById('statInProgress');
  const reviewEl = document.getElementById('statInReview');
  const completedEl = document.getElementById('statCompleted');
  const overdueEl = document.getElementById('statOverdue');

  const todayStr = new Date().toISOString().split('T')[0];

  const total = allTasksList.length;
  let inProgress = 0, inReview = 0, completed = 0, overdue = 0;

  allTasksList.forEach(t => {
    const s = (t.status || 'pending').toLowerCase();
    if (s === 'completed') completed++;
    else if (s === 'in_progress') inProgress++;
    else if (s === 'review') inReview++;

    if (s !== 'completed' && t.dueDate && t.dueDate < todayStr) {
      overdue++;
    }
  });

  if (totalEl) totalEl.textContent = total;
  if (inProgEl) inProgEl.textContent = inProgress;
  if (reviewEl) reviewEl.textContent = inReview;
  if (completedEl) completedEl.textContent = completed;
  if (overdueEl) overdueEl.textContent = overdue;
}

// ── Tab Mode Switch ──────────────────────────────────────────
function switchTaskTab(mode) {
  currentTabMode = mode;
  updateTabUI();
  renderTasksTable();

  if (window.history && window.history.replaceState) {
    const url = new URL(window.location);
    url.searchParams.set('tab', mode);
    window.history.replaceState({}, '', url);
  }
}

function updateTabUI() {
  const tabAllBtn = document.getElementById('tabAllTasksBtn');
  const tabMyBtn = document.getElementById('tabMyTasksBtn');

  if (tabAllBtn) {
    tabAllBtn.classList.toggle('active', currentTabMode === 'all');
  }
  if (tabMyBtn) {
    tabMyBtn.classList.toggle('active', currentTabMode === 'my');
  }
}

// ── Render Tasks Table ───────────────────────────────────────
function getTaskInitials(name) {
  const clean = String(name || '').trim();
  if (!clean) return '?';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function renderTasksTable() {
  const tbody = document.getElementById('tasksTableBody');
  if (!tbody) return;

  const searchVal = (document.getElementById('taskSearchInput')?.value || '').toLowerCase().trim();
  const statusVal = (document.getElementById('taskStatusFilter')?.value || '').toLowerCase();
  const priorityVal = (document.getElementById('taskPriorityFilter')?.value || '').toLowerCase();
  const empVal = document.getElementById('taskEmployeeFilter')?.value || '';

  const todayStr = new Date().toISOString().split('T')[0];
  const myUserId = currentTasksSession?.userId;

  const tabTasks = allTasksList.filter(t => {
    if (currentTabMode === 'my' && t.assignedTo !== myUserId) {
      return false;
    }
    return true;
  });

  let filtered = tabTasks.filter(t => {
    // Status filter
    if (statusVal && statusVal !== 'all') {
      if ((t.status || '').toLowerCase() !== statusVal) return false;
    }

    // Priority filter
    if (priorityVal && priorityVal !== 'all') {
      if ((t.priority || '').toLowerCase() !== priorityVal) return false;
    }

    // Employee filter
    if (empVal && t.assignedTo !== empVal) {
      return false;
    }

    // Search query
    if (searchVal) {
      const matchTitle = (t.title || '').toLowerCase().includes(searchVal);
      const matchDesc = (t.description || '').toLowerCase().includes(searchVal);
      const matchName = (t.assignedToName || '').toLowerCase().includes(searchVal);
      const matchId = (t.taskId || '').toLowerCase().includes(searchVal);
      const matchEmpId = (t.assignedTo || '').toLowerCase().includes(searchVal);
      if (!matchTitle && !matchDesc && !matchName && !matchId && !matchEmpId) return false;
    }

    return true;
  });

  const countEl = document.getElementById('tasksCountSummary');
  if (countEl) {
    if (filtered.length === tabTasks.length) {
      countEl.textContent = `${filtered.length} ${filtered.length === 1 ? 'task' : 'tasks'}`;
    } else {
      countEl.textContent = `Showing ${filtered.length} of ${tabTasks.length}`;
    }
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" class="text-center text-muted" style="padding: 3.25rem 1.5rem;">
          <div style="display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;border-radius:12px;background:#F8FAFC;border:1px solid #E2E8F0;color:#64748B;margin-bottom:0.65rem;">${typeof lucideIcon === 'function' ? lucideIcon('clipboard-list', 22) : ''}</div>
          <div style="font-size: 0.95rem; font-weight: 600; color: #334155;">No tasks found</div>
          <div style="font-size: 0.82rem; color: #94A3B8; margin-top: 4px;">Try adjusting filters or assign a new task.</div>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered.map(t => {
    const isOverdue = t.status !== 'completed' && t.dueDate && t.dueDate < todayStr;
    const progress = Math.min(100, Math.max(0, parseInt(t.progress, 10) || 0));

    const priorityBadge = getPriorityBadgeHtml(t.priority);
    const statusBadge = getTaskStatusBadgeHtml(t.status, isOverdue);

    // Permission to edit/delete: Admins, the creator, or a team-scoped Leader/Instructor managing their team's task
    const myTier = (typeof getRoleTier === 'function') ? getRoleTier(currentTasksSession?.userRole) : 1;
    const isTeamScoped = (typeof isTeamScopedUser === 'function') && isTeamScopedUser(currentTasksSession);
    const canManage = (myTier <= 2) || (t.assignedBy === myUserId) || isTeamScoped;

    const assigneeName = t.assignedToName || t.assignedTo || 'Unassigned';
    const assigneeInitials = getTaskInitials(assigneeName);
    const hasNotes = Boolean(t.completionNotes || t.adminReply);

    return `
      <tr>
        <td>
          <div class="task-id-code">${escapeHtml(t.taskId)}</div>
          <div class="task-created-date">${escapeHtml(t.createdAt || '')}</div>
        </td>
        <td>
          <div class="task-title-main" title="${escapeHtml(t.title)}">${escapeHtml(t.title)}</div>
          <div class="task-desc-sub" title="${escapeHtml(t.description || '')}">
            ${escapeHtml(t.description || '—')}
          </div>
          ${hasNotes ? `
            <div class="task-inline-notes">
              ${t.completionNotes ? `
                <div class="task-note-chip report" title="Latest Report: ${escapeHtml(t.completionNotes)}">
                  ${typeof lucideIcon === 'function' ? lucideIcon('file-text', 12) : ''}
                  <span>Report: ${escapeHtml(t.completionNotes)}</span>
                </div>
              ` : ''}
              ${t.adminReply ? `
                <div class="task-note-chip reply" title="Admin Reply: ${escapeHtml(t.adminReply)}">
                  ${typeof lucideIcon === 'function' ? lucideIcon('message-square', 12) : ''}
                  <span>Reply: ${escapeHtml(t.adminReply)}</span>
                </div>
              ` : ''}
            </div>
          ` : ''}
        </td>
        <td>
          <div class="task-emp-cell">
            <div class="task-emp-avatar" aria-hidden="true">${escapeHtml(assigneeInitials)}</div>
            <div class="task-emp-meta">
              <div class="task-emp-name" title="${escapeHtml(assigneeName)}">${escapeHtml(assigneeName)}</div>
              <div class="task-emp-sub" title="${escapeHtml(t.department || 'General')} · ${escapeHtml(t.assignedTo || '')}">
                ${escapeHtml(t.department || 'General')} · ${escapeHtml(t.assignedTo || '')}
              </div>
            </div>
          </div>
        </td>
        <td>${priorityBadge}</td>
        <td>
          <div class="task-due-date ${isOverdue ? 'overdue' : ''}">
            ${t.dueDate ? escapeHtml(t.dueDate) : '—'}
          </div>
          ${isOverdue ? `<span class="task-overdue-tag">${typeof lucideIcon === 'function' ? lucideIcon('alert-triangle', 11) : ''} OVERDUE</span>` : ''}
        </td>
        <td>
          <div class="task-progress-wrap">
            <div class="task-progress-track">
              <div class="task-progress-fill" style="width: ${progress}%; background: ${getProgressColor(progress)};"></div>
            </div>
            <span class="task-progress-pct">${progress}%</span>
          </div>
        </td>
        <td>${statusBadge}</td>
        <td>
          <div class="task-actions-cell">
            <button type="button" class="task-track-btn" onclick="openTrackTaskModal('${escapeHtml(t.taskId)}')" title="Track & Update Status">
              ${typeof lucideIcon === 'function' ? lucideIcon('eye', 13) : ''} Track
            </button>
            ${canManage ? `
              <button type="button" class="icon-edit-btn" onclick="openEditTaskModal('${escapeHtml(t.taskId)}')" title="Edit Task Details" aria-label="Edit Task Details">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M13.5 5H5.5C4.12 5 3 6.12 3 7.5V18.5C3 19.88 4.12 21 5.5 21H16.5C17.88 21 19 19.88 19 18.5V10.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
                  <path d="M19.35 2.65C18.88 2.18 18.12 2.18 17.65 2.65L16.35 3.95L20.05 7.65L21.35 6.35C21.82 5.88 21.82 5.12 21.35 4.65L19.35 2.65Z" fill="currentColor"/>
                  <path d="M15.3 5L9.1 11.2L12.8 14.9L19 8.7L15.3 5Z" fill="currentColor"/>
                  <path d="M8.1 12.2L6.8 17.2L11.8 15.9L8.1 12.2Z" fill="currentColor"/>
                </svg>
              </button>
              <button type="button" class="icon-delete-btn" onclick="handleDeleteTaskPrompt('${escapeHtml(t.taskId)}')" title="Delete Task" aria-label="Delete Task">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M9 5V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1"/>
                  <rect x="3" y="5" width="18" height="3.2" rx="1.6"/>
                  <path d="M5 8.2v10.8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V8.2"/>
                  <line x1="9" y1="11.5" x2="9" y2="18"/>
                  <line x1="12" y1="11.5" x2="12" y2="18"/>
                  <line x1="15" y1="11.5" x2="15" y2="18"/>
                </svg>
              </button>
            ` : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// ── Badges & Progress Helpers ────────────────────────────────
function getPriorityBadgeHtml(priority) {
  const p = (priority || 'medium').toLowerCase();
  const icon = (name) => (typeof lucideIcon === 'function' ? lucideIcon(name, 12) : '');
  switch (p) {
    case 'urgent':
      return `<span class="badge ui-icon-inline" style="background: #FEE2E2; color: #991B1B; font-weight: 700; border: 1px solid #FCA5A5;">${icon('flame')} Urgent</span>`;
    case 'high':
      return `<span class="badge ui-icon-inline" style="background: #FFEDD5; color: #C2410C; font-weight: 600;">${icon('zap')} High</span>`;
    case 'medium':
      return '<span class="badge ui-icon-inline" style="background: #E0E7FF; color: #3730A3; font-weight: 600;"><span class="ui-icon-dot" style="background:#3B82F6;"></span> Medium</span>';
    case 'low':
      return '<span class="badge ui-icon-inline" style="background: #F3F4F6; color: #4B5563; font-weight: 500;"><span class="ui-icon-dot" style="background:#9CA3AF;"></span> Low</span>';
    default:
      return `<span class="badge" style="background: #F3F4F6; color: #4B5563;">${escapeHtml(priority)}</span>`;
  }
}

function getTaskStatusBadgeHtml(status, isOverdue) {
  const s = (status || 'pending').toLowerCase();
  const icon = (name) => (typeof lucideIcon === 'function' ? lucideIcon(name, 12) : '');
  switch (s) {
    case 'completed':
      return `<span class="badge badge-present ui-icon-inline">${icon('check-circle')} Completed</span>`;
    case 'in_progress':
      return `<span class="badge ui-icon-inline" style="background: #DBEAFE; color: #1D4ED8; font-weight: 600;">${icon('clock')} In Progress</span>`;
    case 'review':
      return `<span class="badge ui-icon-inline" style="background: #F3E8FF; color: #7E22CE; font-weight: 600;">${icon('search')} In Review</span>`;
    case 'pending':
    default:
      return `<span class="badge badge-late ui-icon-inline">${icon('pause-circle')} Pending</span>`;
  }
}

function getProgressColor(progress) {
  if (progress >= 100) return '#10B981'; // Green
  if (progress >= 60) return '#3B82F6';  // Blue
  if (progress >= 30) return '#F59E0B';  // Amber
  return '#EF4444';                      // Red
}

function getSelectedAssigneeIds() {
  return Array.from(document.querySelectorAll('.task-assignee-cb:checked')).map(cb => cb.value);
}

function setSelectedAssigneeIds(ids) {
  const targetSet = new Set(Array.isArray(ids) ? ids : (ids ? [ids] : []));
  document.querySelectorAll('.task-assignee-cb').forEach(cb => {
    cb.checked = targetSet.has(cb.value);
  });
  handleAssigneeChange();
}

function filterAssigneeChecklist() {
  const q = (document.getElementById('taskAssigneeSearchInput')?.value || '').toLowerCase().trim();
  document.querySelectorAll('.task-assignee-option').forEach(row => {
    const hay = row.dataset.search || '';
    row.style.display = (!q || hay.includes(q)) ? 'flex' : 'none';
  });
}

function toggleSelectAllAssignees() {
  const visibleCbs = Array.from(document.querySelectorAll('.task-assignee-option'))
    .filter(row => row.style.display !== 'none')
    .map(row => row.querySelector('.task-assignee-cb'))
    .filter(Boolean);
  if (visibleCbs.length === 0) return;
  const allChecked = visibleCbs.every(cb => cb.checked);
  visibleCbs.forEach(cb => { cb.checked = !allChecked; });
  handleAssigneeChange();
}

// ── Modal 1: Create & Edit Task Modal ────────────────────────
function openCreateTaskModal() {
  editingTaskId = null;
  const modal = document.getElementById('taskFormModal');
  const title = document.getElementById('taskModalTitle');
  const subtitle = document.getElementById('taskModalSubtitle');
  const saveLabel = document.getElementById('saveTaskBtnLabel');
  const form = document.getElementById('taskForm');

  if (title) title.textContent = 'Assign New Employee Task';
  if (subtitle) subtitle.textContent = 'Assign a new task to an employee';
  if (saveLabel) saveLabel.textContent = 'Save & Assign Task';
  if (form) form.reset();
  const searchEl = document.getElementById('taskAssigneeSearchInput');
  if (searchEl) { searchEl.value = ''; filterAssigneeChecklist(); }
  setSelectedAssigneeIds([]);

  // Set default due date to 3 days from now
  const dueInput = document.getElementById('taskDueDateInput');
  if (dueInput) {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    dueInput.value = d.toISOString().split('T')[0];
  }

  if (modal) {
    modal.style.display = 'flex';
    modal.classList.add('active');
  }
}

function openEditTaskModal(taskId) {
  const task = allTasksList.find(t => t.taskId === taskId);
  if (!task) return;

  editingTaskId = taskId;
  const modal = document.getElementById('taskFormModal');
  const title = document.getElementById('taskModalTitle');
  const subtitle = document.getElementById('taskModalSubtitle');
  const saveLabel = document.getElementById('saveTaskBtnLabel');

  if (title) title.textContent = 'Edit Employee Task (' + taskId + ')';
  if (subtitle) subtitle.textContent = 'Update task instructions, assignees, priority, or due date';
  if (saveLabel) saveLabel.textContent = 'Save Changes';

  document.getElementById('taskTitleInput').value = task.title || '';
  document.getElementById('taskDescInput').value = task.description || '';
  const searchEl = document.getElementById('taskAssigneeSearchInput');
  if (searchEl) { searchEl.value = ''; filterAssigneeChecklist(); }
  setSelectedAssigneeIds(task.assignedTo ? [task.assignedTo] : []);
  document.getElementById('taskDeptInput').value = task.department || '';
  document.getElementById('taskPrioritySelect').value = (task.priority || 'medium').toLowerCase();
  document.getElementById('taskDueDateInput').value = task.dueDate || '';

  if (modal) {
    modal.style.display = 'flex';
    modal.classList.add('active');
  }
}

function closeTaskFormModal() {
  const modal = document.getElementById('taskFormModal');
  if (modal) {
    modal.style.display = 'none';
    modal.classList.remove('active');
  }
  editingTaskId = null;
}

// Auto-fill department & badge counter when assignees are checked/unchecked
function handleAssigneeChange() {
  const checkedCbs = Array.from(document.querySelectorAll('.task-assignee-cb:checked'));
  const badge = document.getElementById('taskAssigneeCountBadge');
  const selectAllBtn = document.getElementById('taskSelectAllBtn');
  const deptInput = document.getElementById('taskDeptInput');

  if (badge) {
    badge.textContent = `${checkedCbs.length} selected`;
  }
  if (selectAllBtn) {
    const visibleCbs = Array.from(document.querySelectorAll('.task-assignee-option'))
      .filter(row => row.style.display !== 'none')
      .map(row => row.querySelector('.task-assignee-cb'))
      .filter(Boolean);
    const allChecked = visibleCbs.length > 0 && visibleCbs.every(cb => cb.checked);
    const labelSpan = document.getElementById('taskSelectAllBtnLabel');
    if (labelSpan) {
      labelSpan.textContent = allChecked ? 'Clear All' : 'Select All';
    } else {
      selectAllBtn.textContent = allChecked ? 'Clear All' : 'Select All';
    }
  }
  if (deptInput && checkedCbs.length > 0) {
    const depts = [...new Set(checkedCbs.map(cb => cb.dataset.dept || 'General').filter(Boolean))];
    deptInput.value = depts.length === 1 ? depts[0] : 'Multi-Department';
  } else if (deptInput && checkedCbs.length === 0 && !editingTaskId) {
    deptInput.value = '';
  }
}

async function handleSaveTaskForm(e) {
  if (e) e.preventDefault();

  const title = document.getElementById('taskTitleInput').value.trim();
  const description = document.getElementById('taskDescInput').value.trim();
  const assignedToList = getSelectedAssigneeIds();
  const assignedTo = assignedToList[0] || '';
  const department = document.getElementById('taskDeptInput').value.trim() || 'General';
  const priority = document.getElementById('taskPrioritySelect').value;
  const dueDate = document.getElementById('taskDueDateInput').value;

  if (!title) {
    showToast('Please enter a task title.', 'warning');
    return;
  }
  if (assignedToList.length === 0) {
    showToast('Please select at least one employee to assign this task.', 'warning');
    return;
  }

  const saveBtn = document.getElementById('saveTaskBtn');
  if (saveBtn) saveBtn.disabled = true;

  try {
    if (editingTaskId) {
      showToast('Updating task...', 'info');
      const existingTask = allTasksList.find(t => t.taskId === editingTaskId);
      const primaryAssignee = (existingTask && assignedToList.includes(existingTask.assignedTo))
        ? existingTask.assignedTo
        : assignedTo;
      const extraAssignees = assignedToList.filter(id => id !== primaryAssignee);

      const res = await updateTask(editingTaskId, {
        title,
        description,
        assignedTo: primaryAssignee,
        department,
        priority,
        dueDate
      });
      if (res && res.success) {
        if (extraAssignees.length > 0) {
          await createTask({
            title,
            description,
            assignedTo: extraAssignees[0],
            assignedToList: extraAssignees,
            department,
            priority,
            dueDate
          });
          showToast(`Task updated & also assigned to ${extraAssignees.length} additional employee(s)!`, 'success');
        } else {
          showToast('Task updated successfully!', 'success');
        }
        closeTaskFormModal();
        await loadTasksData();
      } else {
        showToast((res && res.message) || 'Failed to update task.', 'error');
      }
    } else {
      showToast(assignedToList.length > 1 ? `Assigning task to ${assignedToList.length} employees...` : 'Assigning task...', 'info');
      const res = await createTask({
        title,
        description,
        assignedTo,
        assignedToList,
        department,
        priority,
        dueDate
      });
      if (res && res.success) {
        showToast(
          assignedToList.length > 1
            ? `Task assigned to ${assignedToList.length} employees successfully!`
            : 'Task assigned to employee successfully!',
          'success'
        );
        closeTaskFormModal();
        await loadTasksData();
      } else {
        showToast((res && res.message) || 'Failed to assign task.', 'error');
      }
    }
  } catch (err) {
    console.error('Task save error:', err);
    showToast('An error occurred: ' + err.message, 'error');
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
}

// ── Modal 2: Track & Update Task Status ──────────────────────
function openTrackTaskModal(taskId) {
  const task = allTasksList.find(t => t.taskId === taskId);
  if (!task) return;

  const modal = document.getElementById('trackTaskModal');
  if (!modal) return;

  document.getElementById('trackTaskIdDisplay').textContent = task.taskId;
  document.getElementById('trackTaskTitleDisplay').textContent = task.title;
  document.getElementById('trackTaskDescDisplay').textContent = task.description || 'No detailed instructions provided.';
  document.getElementById('trackTaskAssigneeDisplay').textContent = `${task.assignedToName || task.assignedTo} (${task.assignedTo} • ${task.department || 'General'})`;
  document.getElementById('trackTaskAssignerDisplay').textContent = `${task.assignedByName || task.assignedBy} (${task.assignedBy})`;
  document.getElementById('trackTaskDueDateDisplay').textContent = task.dueDate || 'No due date';

  const statusSelect = document.getElementById('trackTaskStatusSelect');
  const progressSlider = document.getElementById('trackTaskProgressSlider');
  const progressVal = document.getElementById('trackTaskProgressVal');
  const notesText = document.getElementById('trackTaskNotes');
  const quickCompleteBtn = document.getElementById('quickCompleteBtn');
  const adminReplySection = document.getElementById('trackAdminReplySection');
  const adminReplyInput = document.getElementById('trackAdminReplyInput');
  const adminReplyReadOnly = document.getElementById('trackAdminReplyReadOnly');
  const adminReplyReadOnlyText = document.getElementById('trackAdminReplyReadOnlyText');
  const saveBtn = document.getElementById('saveTrackStatusBtn');

  if (statusSelect) statusSelect.value = (task.status || 'pending').toLowerCase();
  if (progressSlider) progressSlider.value = task.progress || 0;
  if (progressVal) progressVal.textContent = (task.progress || 0) + '%';
  if (notesText) notesText.value = task.completionNotes || '';
  if (adminReplyInput) adminReplyInput.value = task.adminReply || '';

  // Determine whether current user is viewing their own assigned task vs tracking an employee's task
  const myId = String(currentTasksSession?.userId || '').trim().toUpperCase();
  const assigneeId = String(task.assignedTo || '').trim().toUpperCase();
  const isUpdatingOwnTask = (myId && assigneeId === myId && currentTabMode === 'my');

  if (isUpdatingOwnTask) {
    // Employee updating their own task: allow editing progress, status, and daily report
    if (progressSlider) progressSlider.disabled = false;
    if (statusSelect) statusSelect.disabled = false;
    if (notesText) {
      notesText.readOnly = false;
      notesText.style.background = '#FFFFFF';
    }
    if (quickCompleteBtn) quickCompleteBtn.style.display = 'inline-block';
    if (adminReplySection) adminReplySection.style.display = 'none';
    if (adminReplyReadOnly) {
      adminReplyReadOnly.style.display = task.adminReply ? 'block' : 'none';
      if (adminReplyReadOnlyText) adminReplyReadOnlyText.textContent = task.adminReply || '—';
    }
    if (saveBtn) saveBtn.textContent = 'Update Progress';
  } else {
    // Admin / Assigner tracking an employee: Employee's progress & report are READ-ONLY, Admin can send Reply
    if (progressSlider) progressSlider.disabled = true;
    if (statusSelect) statusSelect.disabled = true;
    if (notesText) {
      notesText.readOnly = true;
      notesText.style.background = '#F3F4F6';
    }
    if (quickCompleteBtn) quickCompleteBtn.style.display = 'none';
    if (adminReplySection) adminReplySection.style.display = 'block';
    if (adminReplyReadOnly) adminReplyReadOnly.style.display = 'none';
    if (saveBtn) saveBtn.innerHTML = `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon('message-square', 14) : ''} Send Reply</span>`;
  }

  modal.dataset.currentTaskId = taskId;
  modal.dataset.isUpdatingOwn = isUpdatingOwnTask ? '1' : '0';

  if (typeof clearFormRateLimitBanner === 'function') {
    clearFormRateLimitBanner(modal, saveBtn);
  }
  const sessionObj = typeof getSession === 'function' ? getSession() : null;
  const roleClean = String((sessionObj && sessionObj.userRole) || '').toLowerCase().replace(/[\s_-]+/g, '');
  const isAdminExempt = roleClean === 'superadmin' || roleClean === 'admin' || roleClean === 'administrator';
  if (isUpdatingOwnTask && !isAdminExempt && myId && typeof getClientFormRateLimitLock === 'function' && typeof renderFormRateLimitBanner === 'function') {
    const existingTaskLock = getClientFormRateLimitLock('taskUpdate', myId);
    if (existingTaskLock) {
      renderFormRateLimitBanner(modal, existingTaskLock, saveBtn);
      if (typeof syncFormRateLimitLock === 'function') {
        syncFormRateLimitLock('taskUpdate', myId, modal, saveBtn);
      }
    }
  }

  modal.style.display = 'flex';
  modal.classList.add('active');
}

function setQuickAdminReply(replyText) {
  const input = document.getElementById('trackAdminReplyInput');
  if (input) {
    input.value = replyText;
    input.focus();
  }
}

function closeTrackTaskModal() {
  const modal = document.getElementById('trackTaskModal');
  if (modal) {
    modal.style.display = 'none';
    modal.classList.remove('active');
  }
}

function markTaskCompletedQuick() {
  const slider = document.getElementById('trackTaskProgressSlider');
  const progressVal = document.getElementById('trackTaskProgressVal');
  const statusSelect = document.getElementById('trackTaskStatusSelect');
  if (slider) slider.value = 100;
  if (progressVal) progressVal.textContent = '100%';
  if (statusSelect) statusSelect.value = 'completed';
}

function handleProgressSliderChange(val) {
  const progressVal = document.getElementById('trackTaskProgressVal');
  const statusSelect = document.getElementById('trackTaskStatusSelect');

  if (progressVal) progressVal.textContent = val + '%';

  // Smart status recommendation based on progress
  if (statusSelect) {
    if (parseInt(val, 10) === 100) {
      statusSelect.value = 'completed';
    } else if (parseInt(val, 10) > 0 && statusSelect.value === 'pending') {
      statusSelect.value = 'in_progress';
    }
  }
}

async function handleSaveTrackStatus() {
  const modal = document.getElementById('trackTaskModal');
  if (!modal) return;

  const taskId = modal.dataset.currentTaskId;
  if (!taskId) return;

  const isUpdatingOwn = modal.dataset.isUpdatingOwn === '1';
  const status = document.getElementById('trackTaskStatusSelect').value;
  const progress = parseInt(document.getElementById('trackTaskProgressSlider').value, 10) || 0;
  const completionNotes = document.getElementById('trackTaskNotes').value.trim();
  const adminReplyInput = document.getElementById('trackAdminReplyInput');
  const adminReply = !isUpdatingOwn && adminReplyInput ? adminReplyInput.value.trim() : undefined;

  const btn = document.getElementById('saveTrackStatusBtn');
  if (btn) btn.disabled = true;

  try {
    showToast(isUpdatingOwn ? 'Saving task progress...' : 'Sending reply...', 'info');
    const res = await updateTaskStatus(taskId, status, progress, completionNotes, adminReply);
    if (res && res.success) {
      if (typeof clearFormRateLimitBanner === 'function') {
        clearFormRateLimitBanner(modal, btn);
      }
      // Immediately update local cache & UI
      const idx = allTasksList.findIndex(t => t.taskId === taskId);
      if (idx !== -1) {
        allTasksList[idx] = {
          ...allTasksList[idx],
          status,
          progress,
          completionNotes,
          ...(adminReply !== undefined ? { adminReply } : {})
        };
        try {
          localStorage.setItem('techy_tasks', JSON.stringify(allTasksList));
        } catch (e) {}
        renderTaskStats();
        renderTasksTable();
      }
      showToast(isUpdatingOwn ? 'Task progress & status updated!' : 'Reply sent to employee!', 'success');
      closeTrackTaskModal();
    } else {
      if (typeof isRateLimitResponse === 'function' && isRateLimitResponse(res)) {
        const meta = typeof extractRateLimitMeta === 'function' ? extractRateLimitMeta(res, 'taskUpdate') : null;
        if (meta) {
          const sessionObj = typeof getSession === 'function' ? getSession() : null;
          const subj = (sessionObj && sessionObj.userId) || 'self';
          if (meta.scope !== 'burst' && typeof saveClientFormRateLimitLock === 'function') {
            saveClientFormRateLimitLock('taskUpdate', subj, meta);
          }
          if (typeof renderFormRateLimitBanner === 'function') {
            renderFormRateLimitBanner(modal, meta, btn);
          }
        }
      }
      showToast((res && res.message) || 'Failed to update task.', 'error');
    }
  } catch (err) {
    console.error('Error updating task:', err);
    showToast('Error: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
    }
  }
}

// ── Delete Task Handler ──────────────────────────────────────
async function handleDeleteTaskPrompt(taskId) {
  if (!confirm(`Are you sure you want to permanently delete task ${taskId}? This action cannot be undone.`)) {
    return;
  }

  try {
    showToast('Deleting task...', 'info');
    const res = await deleteTask(taskId);
    if (res && res.success) {
      showToast('Task deleted successfully.', 'success');
      await loadTasksData();
    } else {
      showToast((res && res.message) || 'Failed to delete task.', 'error');
    }
  } catch (err) {
    console.error('Delete error:', err);
    showToast('Error: ' + err.message, 'error');
  }
}
