/**
 * ============================================================
 * Techythrone Academy — Attendance Management System
 * Admin Panel Logic (admin.js)
 * ============================================================
 */

// ── Toast Notification Helper ───────────────────────────────
function showToast(message, type = 'info') {
  let container = document.getElementById('toastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toastContainer';
    container.style.cssText = `
      position: fixed; bottom: 20px; right: 20px; z-index: 99999;
      display: flex; flex-direction: column; gap: 10px; max-width: 360px;
    `;
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  const bgColors = {
    success: '#10B981',
    error: '#EF4444',
    warning: '#F59E0B',
    info: '#7C3AED',
  };

  toast.style.cssText = `
    background: ${bgColors[type] || bgColors.info};
    color: #FFFFFF; padding: 12px 18px; border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.15); font-size: 0.9rem;
    font-weight: 500; display: flex; align-items: center; justify-content: space-between;
    animation: fadeIn 0.3s ease;
  `;
  const toastText = document.createElement('span');
  toastText.textContent = String(message ?? '');
  toast.appendChild(toastText);
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// ── Mobile Sidebar Toggle ───────────────────────────────────
function toggleSidebar() {
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  const hamburger = document.getElementById('hamburgerBtn');

  if (sidebar) sidebar.classList.toggle('open');
  if (overlay) overlay.classList.toggle('active');
  if (hamburger) hamburger.classList.toggle('active');
}

function initAdminPortalCommon() {
  const overlay = document.getElementById('sidebarOverlay');
  if (overlay && !overlay.dataset.bound) {
    overlay.dataset.bound = '1';
    overlay.addEventListener('click', () => {
      toggleSidebar();
    });
  }
  const activeSession = typeof getSession === 'function' ? getSession() : null;
  if (activeSession && activeSession.userToken && typeof getSettings === 'function' && typeof configureLocationPolicy === 'function') {
    getSettings().then((r) => {
      if (r && r.success && r.data) configureLocationPolicy(r.data);
    }).catch(() => {});
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAdminPortalCommon);
} else {
  initAdminPortalCommon();
}

// ── Date/Time & HTML Format Helpers ─────────────────────────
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

function formatDate(dateStr) {
  if (!dateStr) return '-';
  try {
    const d = new Date(dateStr);
    return isNaN(d) ? dateStr : d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch (e) {
    return dateStr;
  }
}

function formatTime(timeStr) {
  if (!timeStr) return '-';
  try {
    const s = String(timeStr);
    if (s.indexOf('T') !== -1 && s.indexOf('Z') !== -1) {
      const d = new Date(s);
      return isNaN(d) ? s : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
    }
    if (s.indexOf(':') !== -1 && !s.toLowerCase().includes('am') && !s.toLowerCase().includes('pm')) {
      const parts = s.split(':');
      if (parts.length >= 2) {
        let h = parseInt(parts[0], 10);
        const m = parts[1];
        const ampm = h >= 12 ? 'PM' : 'AM';
        h = h % 12 || 12;
        return `${String(h).padStart(2, '0')}:${m} ${ampm}`;
      }
    }
    return s;
  } catch (e) {
    return String(timeStr);
  }
}

/**
 * Parse any time representation (Date, 24-hr, 12-hr AM/PM) into minutes from midnight.
 */
function parseTimeToMinutesLocal(timeVal) {
  if (!timeVal) return null;
  const s = String(timeVal).trim();
  if (s.indexOf('T') !== -1 && s.indexOf('Z') !== -1) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      return d.getHours() * 60 + d.getMinutes();
    }
  }
  const isPM = /pm/i.test(s);
  const isAM = /am/i.test(s);
  const clean = s.replace(/[^0-9:]/g, '');
  const parts = clean.split(':');
  if (parts.length < 2) return null;
  let h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m)) return null;
  if (isPM && h < 12) h += 12;
  if (isAM && h === 12) h = 0;
  return h * 60 + m;
}

/**
 * Compute and format accurate working hours display string.
 */
function computeWorkingHoursDisplay(checkInTime, checkOutTime, totalHours) {
  if (!checkInTime) return '--';

  // 1. Shift completed (checked out)
  if (checkOutTime) {
    if (totalHours !== undefined && totalHours !== null && totalHours !== '') {
      const numHours = parseFloat(totalHours);
      if (!isNaN(numHours)) {
        const totalMinutes = Math.round(numHours * 60);
        const h = Math.floor(totalMinutes / 60);
        const m = totalMinutes % 60;
        if (h > 0) {
          return `${h}h ${m}m (${numHours.toFixed(2)} hrs)`;
        } else if (m > 0) {
          return `${m} mins (${numHours.toFixed(2)} hrs)`;
        } else {
          return `< 1 min (${numHours.toFixed(2)} hrs)`;
        }
      }
    }
    const inM = parseTimeToMinutesLocal(checkInTime);
    const outM = parseTimeToMinutesLocal(checkOutTime);
    if (inM !== null && outM !== null) {
      let diff = outM - inM;
      if (diff < 0) diff += 1440;
      const dec = (diff / 60).toFixed(2);
      const h = Math.floor(diff / 60);
      const m = diff % 60;
      if (h > 0) return `${h}h ${m}m (${dec} hrs)`;
      if (m > 0) return `${m} mins (${dec} hrs)`;
      return `< 1 min (${dec} hrs)`;
    }
    return totalHours ? `${totalHours} hrs` : '< 1 min';
  }

  // 2. Shift currently in progress (checked in)
  const inM = parseTimeToMinutesLocal(checkInTime);
  if (inM !== null) {
    const now = new Date();
    const currentM = now.getHours() * 60 + now.getMinutes();
    let diff = currentM - inM;
    if (diff < 0) diff += 1440;
    const h = Math.floor(diff / 60);
    const m = diff % 60;
    const dec = (diff / 60).toFixed(2);
    if (h > 0) {
      return `${h}h ${m}m (In Progress)`;
    } else if (m > 0) {
      return `${m} mins (In Progress)`;
    } else {
      return `< 1 min (In Progress)`;
    }
  }

  return 'In Progress';
}

function getStatusBadgeClass(status) {
  const s = (status || '').toLowerCase();
  if (s === 'present') return 'badge-present';
  if (s === 'late') return 'badge-late';
  if (s === 'absent' || s === 'not checked in') return 'badge-absent';
  if (s === 'leave' || s === 'on leave' || s === 'approved') return 'badge-leave';
  return 'badge-present';
}

// ─────────────────────────────────────────────────────────────
// Employee Lookup Cache Helper
// ─────────────────────────────────────────────────────────────
let employeeLookupCache = null;

async function getEmployeesLookup() {
  if (employeeLookupCache) return employeeLookupCache;
  try {
    const res = await getEmployees();
    const list = res.success && res.data ? (Array.isArray(res.data) ? res.data : (res.data.employees || [])) : [];
    employeeLookupCache = {};
    list.forEach(emp => {
      if (emp && emp.id) {
        employeeLookupCache[emp.id] = emp;
      }
    });
    return employeeLookupCache;
  } catch (e) {
    console.warn('Could not load employee lookup map:', e);
    return {};
  }
}

// ─────────────────────────────────────────────────────────────
// 1. Admin Dashboard Logic & Staff Self-Attendance (Tier 3+)
// ─────────────────────────────────────────────────────────────
function truncateText(str, maxLen = 35) {
  if (!str) return '';
  const s = String(str);
  return s.length > maxLen ? s.slice(0, maxLen) + '...' : s;
}

async function reloadDashboardLiveStats() {
  try {
    const [res, empMap, leavesRes, empListRes] = await Promise.all([
      getDashboardStats(),
      getEmployeesLookup(),
      getAllLeaves(),
      getEmployees()
    ]);

    const data = (res && res.data) ? res.data : {};
    const allLeaves = (leavesRes && leavesRes.success && leavesRes.data)
      ? (Array.isArray(leavesRes.data) ? leavesRes.data : (leavesRes.data.leaves || []))
      : [];

    let allEmpsRaw = (empListRes && empListRes.success && Array.isArray(empListRes.data))
      ? empListRes.data
      : Object.values(empMap);

    // Fallback: If live API returns empty for non-superadmin staff, check cached employees
    if (allEmpsRaw.length === 0) {
      try {
        const cached = JSON.parse(localStorage.getItem('techy_employees') || '[]');
        if (Array.isArray(cached) && cached.length > 0) {
          if (typeof isTeamScopedUser === 'function' && isTeamScopedUser() && typeof getScopedEmployeeIdsForUser === 'function') {
            const scopedSet = getScopedEmployeeIdsForUser(getSession()?.userId, cached);
            allEmpsRaw = cached.filter(e => scopedSet && scopedSet.has(String(e.id || '').trim().toUpperCase()));
          } else {
            allEmpsRaw = cached;
          }
        }
      } catch (_) {}
    }

    if (typeof renderTeamScopeBanner === 'function') {
      renderTeamScopeBanner('.main-content', {
        teamSize: Math.max(0, allEmpsRaw.length - 1),
        contextLabel: 'dashboard metrics & today\'s attendance'
      });
    }

    const isInactiveEmp = (e) => {
      const st = String(e && e.status || '').toLowerCase().trim();
      return st === 'inactive' || st === 'suspended' || st === 'deactivated';
    };

    const allEmps = allEmpsRaw.filter(e => !isInactiveEmp(e));
    const inactiveEmpsCount = allEmpsRaw.length - allEmps.length;

    const todayStr = new Date().toISOString().split('T')[0];

    const todayApprovedLeaves = allLeaves.filter(l => l.date === todayStr && (l.status || '').toLowerCase() === 'approved');
    const pendingLeavesCount = allLeaves.filter(l => (l.status || '').toLowerCase() === 'pending').length;
    const leaveMap = {};
    todayApprovedLeaves.forEach(l => { leaveMap[l.empId] = l; });

    const todayRecords = (data.todayRecords && Array.isArray(data.todayRecords)) ? data.todayRecords : [];
    const todayGroupedMap = (typeof groupAttendanceSessions === 'function')
      ? groupAttendanceSessions(todayRecords, 'byEmployee')
      : {};
    const checkInMap = {};
    if (Object.keys(todayGroupedMap).length > 0) {
      Object.keys(todayGroupedMap).forEach(eid => {
        checkInMap[eid] = todayGroupedMap[eid];
      });
    } else {
      todayRecords.forEach(r => {
        if (!checkInMap[r.empId]) {
          checkInMap[r.empId] = {
            ...r,
            sessions: [r],
            checkInCount: 1,
            checkOutCount: r.checkOutTime ? 1 : 0,
            firstSession: r,
            latestSession: r,
            status: r.status || 'Present'
          };
        }
      });
    }

    let present = 0, late = 0;
    Object.values(checkInMap).forEach(grp => {
      const st = (grp.status || '').toLowerCase();
      if (st === 'late') late++;
      else present++;
    });

    const onLeave = todayApprovedLeaves.length;
    const totalEmployees = allEmpsRaw.length > 0 ? allEmpsRaw.length : (data.totalEmployees || 0);
    const activeEmployeesCount = allEmps.length > 0 ? allEmps.length : totalEmployees;
    const presentCount = (present > 0 || allEmps.length > 0) ? present : (data.present || 0);
    const lateCount = (late > 0 || allEmps.length > 0) ? late : (data.late || 0);
    const onLeaveCount = (onLeave > 0 || allEmps.length > 0) ? onLeave : (data.onLeave || 0);
    const absent = (allEmps.length > 0) ? Math.max(0, activeEmployeesCount - (presentCount + lateCount + onLeaveCount)) : (data.absent || 0);

    // Update stat numbers
    const totEl = document.getElementById('statTotalEmployees');
    const activeEl = document.getElementById('statActiveEmployees');
    const inactiveEl = document.getElementById('statInactiveEmployees');
    const presEl = document.getElementById('statPresentToday');
    const lateEl = document.getElementById('statLateToday');
    const absEl = document.getElementById('statAbsentToday');
    const leaveEl = document.getElementById('statOnLeaveToday');
    const pendingLeavesEl = document.getElementById('statPendingLeaves');

    if (totEl) totEl.textContent = totalEmployees;
    if (activeEl) activeEl.textContent = activeEmployeesCount;
    if (inactiveEl) inactiveEl.textContent = inactiveEmpsCount;
    if (presEl) presEl.textContent = presentCount;
    if (lateEl) lateEl.textContent = lateCount;
    if (absEl) absEl.textContent = absent;
    if (leaveEl) leaveEl.textContent = onLeaveCount;
    if (pendingLeavesEl) pendingLeavesEl.textContent = pendingLeavesCount;

    // Render Live Department Headcount & Distribution Grid
    const deptGrid = document.getElementById('departmentCountsGrid');
    if (deptGrid) {
      if (allEmps.length === 0) {
        deptGrid.innerHTML = '<div class="text-muted" style="padding:0.75rem 0;font-size:0.9rem;">No active employees assigned to departments yet.</div>';
      } else {
        const deptStatsMap = {};
        allEmps.forEach(emp => {
          const rawDept = String(emp.department || '').trim();
          const deptName = rawDept || 'General';
          if (!deptStatsMap[deptName]) {
            deptStatsMap[deptName] = { name: deptName, total: 0, present: 0, onLeave: 0, absent: 0 };
          }
          const entry = deptStatsMap[deptName];
          entry.total += 1;
          if (checkInMap[emp.id]) {
            entry.present += 1;
          } else if (leaveMap[emp.id]) {
            entry.onLeave += 1;
          } else {
            entry.absent += 1;
          }
        });

        const sortedDepts = Object.values(deptStatsMap).sort((a, b) => {
          if (b.total !== a.total) return b.total - a.total;
          return a.name.localeCompare(b.name);
        });

        deptGrid.innerHTML = sortedDepts.map(d => {
          const sharePct = activeEmployeesCount > 0 ? Math.round((d.total / activeEmployeesCount) * 100) : 0;
          const memberLabel = d.total === 1 ? 'member' : 'members';
          const breakdownParts = [
            `<span class="dept-stat-present">${d.present} present</span>`,
            `<span class="dept-stat-absent">${d.absent} absent</span>`
          ];
          if (d.onLeave > 0) {
            breakdownParts.push(`<span class="dept-stat-leave">${d.onLeave} on leave</span>`);
          }
          return `
            <div class="dept-distribution-tile">
              <div class="dept-distribution-top">
                <div class="dept-distribution-name" title="${escapeHtml(d.name)}">${escapeHtml(d.name)}</div>
                <div class="dept-distribution-count-wrap">
                  <span class="dept-distribution-count">${d.total}</span>
                  <span class="dept-distribution-unit">${memberLabel}</span>
                </div>
              </div>
              <div class="dept-distribution-bar-track" aria-label="${sharePct}% of active workforce">
                <div class="dept-distribution-bar-fill" style="width:${Math.max(4, sharePct)}%;"></div>
              </div>
              <div class="dept-distribution-meta">
                <div class="dept-distribution-breakdown">${breakdownParts.join('<span class="dept-meta-sep" aria-hidden="true">·</span>')}</div>
                <span class="dept-distribution-share">${sharePct}%</span>
              </div>
            </div>
          `;
        }).join('');
      }
    }

    // Render Today's Attendance Table for ALL Active Employees
    const todayTableBody = document.getElementById('todayAttendanceBody');
    if (todayTableBody) {
      if (allEmps.length === 0) {
        todayTableBody.innerHTML = '<tr><td colspan="5" class="text-center text-muted" style="padding:1.5rem;">No employees found.</td></tr>';
      } else {
        const fullStaffToday = allEmps.map(emp => {
          const grp = checkInMap[emp.id];
          const leave = leaveMap[emp.id];

          if (grp) {
            const firstRec = grp.firstSession || grp;
            const latestRec = grp.latestSession || grp;
            const inCnt = grp.checkInCount || (grp.sessions ? grp.sessions.length : 1);
            const outCnt = grp.checkOutCount !== undefined ? grp.checkOutCount : (latestRec.checkOutTime ? 1 : 0);
            const multiSuffix = inCnt > 1
              ? `<div style="font-size:0.73rem; color:#6D28D9; font-weight:600; margin-top:2px; font-variant-numeric:tabular-nums;">${inCnt} In · ${outCnt} Out</div>`
              : '';
            return {
              empId: emp.id,
              name: emp.name || grp.name || emp.id,
              department: emp.department || grp.department || 'General',
              status: grp.status || 'Present',
              checkIn: `<div style="font-variant-numeric:tabular-nums;">${formatTime(firstRec.checkInTime)}</div>${multiSuffix}`,
              checkOut: latestRec.checkOutTime
                ? `<div style="font-variant-numeric:tabular-nums;">${formatTime(latestRec.checkOutTime)}</div>`
                : (inCnt > 1 ? '<span style="color:#059669; font-weight:600; font-size:0.8rem;">Session #' + inCnt + ' active</span>' : '--:--'),
              badgeClass: getStatusBadgeClass(grp.status)
            };
          } else if (leave) {
            return {
              empId: emp.id,
              name: emp.name,
              department: emp.department || 'General',
              status: 'On Leave',
              checkIn: '<span style="color:#2563EB; font-weight:600;">On Leave</span>',
              checkOut: `<span style="color:#6B7280; font-size:0.85rem;">${escapeHtml(leave.reason || 'Approved Leave')}</span>`,
              badgeClass: 'badge-leave'
            };
          } else {
            return {
              empId: emp.id,
              name: emp.name,
              department: emp.department || 'General',
              status: 'Absent',
              checkIn: '<span style="color:#9CA3AF;">--:--</span>',
              checkOut: '<span style="color:#9CA3AF;">--:--</span>',
              badgeClass: 'badge-absent'
            };
          }
        });

        todayTableBody.innerHTML = fullStaffToday.map(r => `
          <tr>
            <td>
              <div style="font-weight: 700; color: #1F2937; font-size: 0.95rem;">${escapeHtml(r.name)}</div>
              <div style="font-size: 0.78rem; color: #6B7280; margin-top: 2px;">ID: ${r.empId}</div>
            </td>
            <td><span class="badge" style="background:#F3F4F6; color:#374151; font-weight: 500;">${escapeHtml(r.department)}</span></td>
            <td><span class="badge ${r.badgeClass}">${r.status}</span></td>
            <td>${r.checkIn}</td>
            <td>${r.checkOut}</td>
          </tr>
        `).join('');
      }
    }

    // Render Late Arrivals Alert List (deduplicated per employee using first session)
    const lateContainer = document.getElementById('lateArrivalsList');
    if (lateContainer) {
      const lateList = Object.values(checkInMap)
        .filter(grp => (grp.status || '').toLowerCase() === 'late')
        .map(grp => grp.firstSession || grp);
      if (lateList.length === 0) {
        lateContainer.innerHTML = `<div class="text-muted ui-icon-inline" style="font-size:0.9rem;">${typeof lucideIcon === 'function' ? lucideIcon('check-circle', 16) : ''} No late arrivals today! Everyone is on time.</div>`;
      } else {
        lateContainer.innerHTML = lateList.map(r => {
          const emp = empMap[r.empId];
          const empName = emp ? emp.name : (r.name || r.empId);
          const empDept = emp ? emp.department : (r.department || 'General');
          return `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 14px; background:#FFFBEB; border:1px solid #FDE68A; border-radius:8px; margin-bottom:8px;">
              <div>
                <div style="font-weight: 700; font-size: 0.95rem; color: #1F2937;">${escapeHtml(empName)}</div>
                <div style="font-size: 0.8rem; color: #92400E; margin-top: 2px;">
                  <span style="font-weight: 600;">${r.empId}</span> • <span>${escapeHtml(empDept)}</span>
                </div>
              </div>
              <span class="badge badge-late" style="font-size: 0.82rem; padding: 6px 12px; font-weight: 600;">
                Arrived at ${formatTime(r.checkInTime)}
              </span>
            </div>
          `;
        }).join('');
      }
    }
  } catch (err) {
    console.error('Error reloading dashboard live stats:', err);
    const deptGrid = document.getElementById('departmentCountsGrid');
    if (deptGrid) {
      deptGrid.innerHTML = '<div class="text-muted" style="padding:0.75rem 0;font-size:0.9rem;">Unable to load department distribution right now.</div>';
    }
  }
}

async function initAdminDashboard() {
  const session = checkAdmin();
  if (!session) return;

  const headerUserEl = document.getElementById('headerUserName');
  if (headerUserEl) headerUserEl.textContent = session.userName || 'Admin';

  const roleDisplayEl = document.getElementById('headerUserRoleDisplay');
  if (roleDisplayEl) {
    const roleTier = (typeof getRoleTier === 'function') ? getRoleTier(session.userRole) : '';
    const roleClean = String(session.userRole || '').replace(/[\s_-]+/g, ' ').toUpperCase();
    roleDisplayEl.textContent = `(${roleClean}${roleTier ? ' • Tier ' + roleTier : ''})`;
  }

  const todayEl = document.getElementById('todayDateDisplay');
  if (todayEl) {
    todayEl.textContent = new Date().toLocaleDateString('en-US', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
  }

  // Initialize Staff Self-Attendance Widget (for Tier 3+ Team Head, Manager, Lead, Instructor, etc.)
  await initStaffAttendanceWidget(session);

  // Load Dashboard Global Stats & Records
  await reloadDashboardLiveStats();
}

/**
 * Initialize Self-Attendance Card for Staff Members (Team Heads, Managers, Leads, Trainers, etc.)
 */
async function initStaffAttendanceWidget(session) {
  if (!session || !session.userId) return;

  const card = document.getElementById('staffAttendanceCard');
  if (!card) return;

  const tierBadge = document.getElementById('staffRoleTierBadge');
  const userTier = (typeof getRoleTier === 'function') ? getRoleTier(session.userRole) : 99;
  const roleName = String(session.userRole || 'Staff').replace(/[\s_-]+/g, ' ').toUpperCase();

  if (tierBadge) {
    tierBadge.textContent = `${roleName} • TIER ${userTier}`;
  }

  // Load today's check-in / check-out status
  await refreshStaffAttendanceStatus(session.userId);
}

/**
 * Refresh current staff member's check-in status from backend
 */
function isAttendanceStateMismatchMessage(msg) {
  const m = String(msg || '').toLowerCase();
  return (
    m.includes('active session') ||
    m.includes('currently checked in') ||
    m.includes('already checked in') ||
    m.includes('already checked out') ||
    m.includes('no check-in record') ||
    m.includes('daily check-in limit') ||
    m.includes('limit reached')
  );
}

function isAttendanceLocationErrorMessage(msg) {
  const m = String(msg || '').toLowerCase();
  return (
    m.includes('location') ||
    m.includes('gps') ||
    m.includes('geofence') ||
    m.includes('permission') ||
    m.includes('timeout') ||
    m.includes('timed out') ||
    m.includes('coordinates') ||
    m.includes('accuracy') ||
    m.includes('radius')
  );
}

function renderStaffAttendanceCard(att, userId) {
  const statusBadge = document.getElementById('staffStatusBadge');
  const checkInTimeEl = document.getElementById('staffCheckInTimeDisplay');
  const checkOutTimeEl = document.getElementById('staffCheckOutTimeDisplay');
  const checkInLocEl = document.getElementById('staffCheckInLocationDisplay');
  const checkOutLocEl = document.getElementById('staffCheckOutLocationDisplay');
  const workHoursEl = document.getElementById('staffWorkHoursDisplay');
  const checkInBtn = document.getElementById('staffCheckInBtn');
  const checkOutBtn = document.getElementById('staffCheckOutBtn');
  const msgEl = document.getElementById('staffAttendanceMsg') || document.getElementById('staffAttendanceMessage');

  if (!att || !att.checkInTime) {
    if (window.__staffWorkTimer) {
      clearInterval(window.__staffWorkTimer);
      window.__staffWorkTimer = null;
    }
    if (statusBadge) {
      statusBadge.style.background = '#FEE2E2';
      statusBadge.style.color = '#DC2626';
      statusBadge.textContent = 'Not Checked In';
    }
    if (checkInTimeEl) checkInTimeEl.textContent = '--:--';
    if (checkOutTimeEl) checkOutTimeEl.textContent = '--:--';
    if (checkInLocEl) checkInLocEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:4px;color:#9CA3AF;">${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 13) : ''} Not checked in yet</span>`;
    if (checkOutLocEl) checkOutLocEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:4px;color:#9CA3AF;">${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 13) : ''} Not checked out yet</span>`;
    if (workHoursEl) workHoursEl.textContent = '--';
    if (checkInBtn) {
      checkInBtn.style.display = 'inline-flex';
      checkInBtn.disabled = false;
      checkInBtn.innerHTML = `${typeof lucideIcon === 'function' ? lucideIcon('camera', 16) : ''} Check In Now`;
    }
    if (checkOutBtn) checkOutBtn.style.display = 'none';
    if (msgEl) msgEl.textContent = 'Please check in when your work begins.';
  } else if (att.checkInTime && !att.checkOutTime) {
    const hasServerMultiActive = att && att.allowMultipleLogin !== undefined && att.allowMultipleLogin !== null && String(att.allowMultipleLogin).trim() !== '';
    const multiAllowedActive = hasServerMultiActive
      ? (att.allowMultipleLogin === true || String(att.allowMultipleLogin).trim().toLowerCase() === 'true')
      : (typeof isUserMultiLoginAllowed === 'function' && isUserMultiLoginAllowed(userId));
    if (hasServerMultiActive && typeof setUserMultiLoginPermission === 'function') {
      setUserMultiLoginPermission(userId, multiAllowedActive);
    }
    const hasServerMaxActive = att && att.maxDailyLogins !== undefined && att.maxDailyLogins !== null && String(att.maxDailyLogins).trim() !== '';
    const maxDailyActive = hasServerMaxActive
      ? ((typeof normalizeMaxDailyLogins === 'function') ? normalizeMaxDailyLogins(att.maxDailyLogins) : Math.max(0, parseInt(att.maxDailyLogins, 10) || 0))
      : ((typeof getUserMaxDailyLogins === 'function') ? getUserMaxDailyLogins(userId) : 0);
    if (hasServerMaxActive && typeof setUserMaxDailyLogins === 'function') {
      setUserMaxDailyLogins(userId, maxDailyActive);
    }
    const hasDailyCapActive = multiAllowedActive && maxDailyActive >= 2;
    const isLate = (att.status || '').toLowerCase() === 'late';
    const inCnt = att.checkInCount || att.sessionCount || 1;
    const outCnt = att.checkOutCount !== undefined ? att.checkOutCount : Math.max(0, inCnt - 1);
    const sessionSuffix = hasDailyCapActive
      ? ` · Session #${inCnt} of ${maxDailyActive}`
      : (inCnt > 1 ? ` · Session #${inCnt} (${inCnt} In / ${outCnt} Out)` : '');
    if (statusBadge) {
      statusBadge.style.background = isLate ? '#FEF3C7' : '#D1FAE5';
      statusBadge.style.color = isLate ? '#D97706' : '#059669';
      statusBadge.style.fontVariantNumeric = 'tabular-nums';
      statusBadge.textContent = (isLate ? 'Checked In (Late)' : 'Checked In (Present)') + sessionSuffix;
    }
    if (checkInTimeEl) checkInTimeEl.textContent = formatTime(att.checkInTime);
    if (checkOutTimeEl) checkOutTimeEl.textContent = '--:--';
    if (checkInLocEl) {
      const metaObj = {
        accuracy: att.checkInAccuracy,
        classification: att.checkInClassification,
        lat: att.checkInLat,
        lng: att.checkInLng,
        timestamp: att.checkInTimestamp || att.checkInGpsTimestamp,
        errorMessage: att.checkInErrorMessage
      };
      const addr = (typeof sanitizeLegacyLocationAddress === 'function')
        ? sanitizeLegacyLocationAddress(att.checkInAddress, metaObj)
        : (att.checkInAddress || (att.checkInLat && att.checkInLng ? `${Number(att.checkInLat).toFixed(5)}, ${Number(att.checkInLng).toFixed(5)}` : 'Location recorded'));
      const badgeHtml = (typeof formatPhase5StatusBadgeHtml === 'function')
        ? formatPhase5StatusBadgeHtml(metaObj)
        : '';
      checkInLocEl.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;"><span style="display:inline-flex;align-items:center;gap:4px;color:#059669;" title="${escapeHtml(addr)}">${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 13) : ''} ${escapeHtml(truncateText(addr, 35))}</span>${badgeHtml}</div>`;
    }
    if (checkOutLocEl) checkOutLocEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:4px;color:#9CA3AF;">${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 13) : ''} Pending check-out</span>`;

    if (workHoursEl) {
      workHoursEl.textContent = computeWorkingHoursDisplay(att.checkInTime, null, null);
    }
    if (window.__staffWorkTimer) clearInterval(window.__staffWorkTimer);
    window.__staffWorkTimer = setInterval(() => {
      const el = document.getElementById('staffWorkHoursDisplay');
      if (el) el.textContent = computeWorkingHoursDisplay(att.checkInTime, null, null);
    }, 30000);

    if (checkInBtn) checkInBtn.style.display = 'none';
    if (checkOutBtn) {
      checkOutBtn.style.display = 'inline-flex';
      checkOutBtn.disabled = false;
      checkOutBtn.innerHTML = `${typeof lucideIcon === 'function' ? lucideIcon('log-out', 16) : ''} Check Out (Selfie &amp; GPS)`;
    }
    if (msgEl) {
      if (hasDailyCapActive) {
        msgEl.textContent = `Active Session #${inCnt} of ${maxDailyActive} today. Click Check Out when leaving.`;
      } else {
        msgEl.textContent = inCnt > 1
          ? `Active Session #${inCnt} today (${inCnt} Check-Ins · ${outCnt} Check-Outs). Click Check Out when leaving.`
          : 'Checked in successfully. Click Check Out when leaving.';
      }
    }
  } else {
    if (window.__staffWorkTimer) {
      clearInterval(window.__staffWorkTimer);
      window.__staffWorkTimer = null;
    }
    const hasServerMulti = att && att.allowMultipleLogin !== undefined && att.allowMultipleLogin !== null && String(att.allowMultipleLogin).trim() !== '';
    const multiAllowed = hasServerMulti
      ? (att.allowMultipleLogin === true || String(att.allowMultipleLogin).trim().toLowerCase() === 'true')
      : (typeof isUserMultiLoginAllowed === 'function' && isUserMultiLoginAllowed(userId));
    if (hasServerMulti && typeof setUserMultiLoginPermission === 'function') {
      setUserMultiLoginPermission(userId, multiAllowed);
    }
    const hasServerMax = att && att.maxDailyLogins !== undefined && att.maxDailyLogins !== null && String(att.maxDailyLogins).trim() !== '';
    const maxDaily = hasServerMax
      ? ((typeof normalizeMaxDailyLogins === 'function') ? normalizeMaxDailyLogins(att.maxDailyLogins) : Math.max(0, parseInt(att.maxDailyLogins, 10) || 0))
      : ((typeof getUserMaxDailyLogins === 'function') ? getUserMaxDailyLogins(userId) : 0);
    if (hasServerMax && typeof setUserMaxDailyLogins === 'function') {
      setUserMaxDailyLogins(userId, maxDaily);
    }
    const sessionNum = att.checkInCount || att.sessionCount || 1;
    const outNum = att.checkOutCount !== undefined ? att.checkOutCount : sessionNum;
    const hasDailyCap = multiAllowed && maxDaily >= 2;
    const limitReached = Boolean(att.dailyLimitReached) || (hasDailyCap && sessionNum >= maxDaily);
    const remainingLogins = hasDailyCap ? Math.max(0, maxDaily - sessionNum) : null;

    if (statusBadge) {
      statusBadge.style.fontVariantNumeric = 'tabular-nums';
      if (multiAllowed && limitReached) {
        statusBadge.style.background = '#FEF3C7';
        statusBadge.style.color = '#B45309';
        statusBadge.textContent = `Limit Reached · ${sessionNum}/${maxDaily} Sessions`;
      } else if (hasDailyCap) {
        statusBadge.style.background = '#ECFDF5';
        statusBadge.style.color = '#047857';
        statusBadge.textContent = `Completed · ${sessionNum}/${maxDaily} Sessions`;
      } else {
        statusBadge.style.background = '#ECFDF5';
        statusBadge.style.color = '#047857';
        statusBadge.textContent = multiAllowed
          ? `Completed · ${sessionNum} In / ${outNum} Out · Multi-Login Active`
          : (sessionNum > 1 ? `Completed · ${sessionNum} In / ${outNum} Out` : 'Completed (Checked Out)');
      }
    }
    if (checkInTimeEl) checkInTimeEl.textContent = formatTime(att.checkInTime);
    if (checkOutTimeEl) checkOutTimeEl.textContent = formatTime(att.checkOutTime);
    if (checkInLocEl) {
      const inMetaObj = {
        accuracy: att.checkInAccuracy,
        classification: att.checkInClassification,
        lat: att.checkInLat,
        lng: att.checkInLng,
        timestamp: att.checkInTimestamp || att.checkInGpsTimestamp,
        errorMessage: att.checkInErrorMessage
      };
      const addr = (typeof sanitizeLegacyLocationAddress === 'function')
        ? sanitizeLegacyLocationAddress(att.checkInAddress, inMetaObj)
        : (att.checkInAddress || (att.checkInLat && att.checkInLng ? `${Number(att.checkInLat).toFixed(5)}, ${Number(att.checkInLng).toFixed(5)}` : 'Location recorded'));
      const inBadgeHtml = (typeof formatPhase5StatusBadgeHtml === 'function')
        ? formatPhase5StatusBadgeHtml(inMetaObj)
        : '';
      checkInLocEl.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;"><span style="display:inline-flex;align-items:center;gap:4px;color:#059669;" title="${escapeHtml(addr)}">${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 13) : ''} ${escapeHtml(truncateText(addr, 35))}</span>${inBadgeHtml}</div>`;
    }
    if (checkOutLocEl) {
      const outMetaObj = {
        accuracy: att.checkOutAccuracy,
        classification: att.checkOutClassification,
        lat: att.checkOutLat,
        lng: att.checkOutLng,
        timestamp: att.checkOutTimestamp || att.checkOutGpsTimestamp,
        errorMessage: att.checkOutErrorMessage
      };
      const outAddr = (typeof sanitizeLegacyLocationAddress === 'function')
        ? sanitizeLegacyLocationAddress(att.checkOutAddress, outMetaObj)
        : (att.checkOutAddress || (att.checkOutLat && att.checkOutLng ? `${Number(att.checkOutLat).toFixed(5)}, ${Number(att.checkOutLng).toFixed(5)}` : 'Location recorded'));
      const outBadgeHtml = (typeof formatPhase5StatusBadgeHtml === 'function')
        ? formatPhase5StatusBadgeHtml(outMetaObj)
        : '';
      checkOutLocEl.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;"><span style="display:inline-flex;align-items:center;gap:4px;color:#059669;" title="${escapeHtml(outAddr)}">${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 13) : ''} ${escapeHtml(truncateText(outAddr, 35))}</span>${outBadgeHtml}</div>`;
    }
    if (workHoursEl) {
      workHoursEl.textContent = computeWorkingHoursDisplay(att.checkInTime, att.checkOutTime, att.totalHours);
    }
    if (multiAllowed && !limitReached) {
      if (checkInBtn) {
        checkInBtn.style.display = 'inline-flex';
        checkInBtn.disabled = false;
        checkInBtn.innerHTML = `${typeof lucideIcon === 'function' ? lucideIcon('camera', 16) : ''} Check In Again (New Session)`;
      }
      if (checkOutBtn) checkOutBtn.style.display = 'none';
      if (msgEl) {
        if (hasDailyCap) {
          const accentColor = remainingLogins === 1 ? '#B45309' : '#059669';
          msgEl.innerHTML = `<span class="ui-icon-inline" style="color:${accentColor};font-weight:600;font-variant-numeric:tabular-nums;">${typeof lucideIcon === 'function' ? lucideIcon('check-circle', 15) : ''} Session completed (${sessionNum} of ${maxDaily} daily check-ins used · ${remainingLogins} remaining today). Click Check In Again to start a new session.</span>`;
        } else {
          msgEl.innerHTML = `<span class="ui-icon-inline" style="color:#059669;font-weight:600;">${typeof lucideIcon === 'function' ? lucideIcon('check-circle', 15) : ''} Session completed. Multiple daily logins are enabled for your account — click Check In Again to start a new session.</span>`;
        }
      }
    } else if (multiAllowed && limitReached) {
      if (checkInBtn) checkInBtn.style.display = 'none';
      if (checkOutBtn) checkOutBtn.style.display = 'none';
      if (msgEl) {
        msgEl.innerHTML = `<span class="ui-icon-inline" style="color:#B45309;font-weight:600;font-variant-numeric:tabular-nums;">${typeof lucideIcon === 'function' ? lucideIcon('alert-circle', 15) : ''} Daily check-in limit reached — ${sessionNum} of ${maxDaily} sessions completed today.</span>`;
      }
    } else {
      if (checkInBtn) checkInBtn.style.display = 'none';
      if (checkOutBtn) checkOutBtn.style.display = 'none';
      if (msgEl) msgEl.innerHTML = `<span class="ui-icon-inline" style="color:#059669;font-weight:600;">${typeof lucideIcon === 'function' ? lucideIcon('check-circle', 15) : ''} You have completed your attendance for today. Great job!</span>`;
    }
  }
}

async function refreshStaffAttendanceStatus(userId, options = {}) {
  try {
    const res = await getTodayAttendance(userId, options);
    const att = (res && res.success && res.data) ? res.data : null;
    renderStaffAttendanceCard(att, userId);
    return att;
  } catch (err) {
    console.error('Error refreshing staff attendance:', err);
    return null;
  }
}

/**
 * Render an error banner on the staff attendance card with an appropriate action button
 */
function showStaffLocationErrorWithRetry(errorMessage, retryActionName) {
  const msgEl = document.getElementById('staffAttendanceMsg') || document.getElementById('staffAttendanceMessage');
  if (!msgEl) return;
  const rawMsg = errorMessage || 'Unable to fetch your current location from the browser Geolocation API.';
  const safeMsg = escapeHtml(rawMsg);
  const isStateErr = isAttendanceStateMismatchMessage(rawMsg);
  const isLocErr = !isStateErr && isAttendanceLocationErrorMessage(rawMsg);

  let btnLabel = 'Try Again';
  let clickHandler = retryActionName === 'checkOut' ? 'handleStaffCheckOut()' : 'handleStaffCheckIn()';
  if (isStateErr) {
    btnLabel = 'Refresh Status';
    clickHandler = 'refreshStaffAttendanceStatus((getSession() || {}).userId, { force: true })';
  } else if (isLocErr) {
    btnLabel = 'Retry Location';
  }

  msgEl.innerHTML = `
    <div style="background:#FEF2F2;border:1px solid #FCA5A5;color:#991B1B;padding:10px 14px;border-radius:8px;margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;text-align:left;">
      <span class="ui-icon-inline" style="font-size:0.84rem;font-weight:600;">${typeof lucideIcon === 'function' ? lucideIcon('alert-triangle', 15) : ''} ${safeMsg}</span>
      <button type="button" class="btn btn-sm btn-primary" onclick="${clickHandler}" style="padding:5px 12px;font-size:0.8rem;white-space:nowrap;display:inline-flex;align-items:center;gap:5px;">
        ${typeof lucideIcon === 'function' ? lucideIcon('refresh-cw', 13) : ''} ${btnLabel}
      </button>
    </div>
  `;
}

/**
 * Handle staff selfie & native browser Geolocation check-in
 */
async function handleStaffCheckIn() {
  const session = getSession();
  if (!session || !session.userId) {
    showToast('Session expired. Please log in again.', 'error');
    return;
  }

  const btn = document.getElementById('staffCheckInBtn');
  const msgEl = document.getElementById('staffAttendanceMsg') || document.getElementById('staffAttendanceMessage');
  const originalBtnHtml = btn ? btn.innerHTML : `${typeof lucideIcon === 'function' ? lucideIcon('camera', 16) : ''} Check In Now`;
  let cardUpdated = false;
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `${typeof lucideIcon === 'function' ? lucideIcon('loader', 16) : ''} Fetching location...`;
  }
  if (msgEl) {
    msgEl.innerHTML = `<span class="ui-icon-inline" style="color:#1E40AF;font-weight:600;">${typeof lucideIcon === 'function' ? lucideIcon('loader', 14) : ''} Fetching location...</span>`;
  }

  try {
    let activePolicy = (typeof getLocationPolicy === 'function') ? getLocationPolicy() : {};

    let modalProgressCb = null;
    const startFreshGeo = () => (typeof getCurrentLocation === 'function')
      ? getCurrentLocation({
          forceFresh: true,
          onProgress: (p) => { if (modalProgressCb) modalProgressCb(p); }
        })
      : Promise.resolve(null);

    const locPromise = startFreshGeo();

    showToast('Fetching location...', 'info');
    if (typeof openCameraModal !== 'function') {
      throw new Error('Camera module is not loaded');
    }
    let selectedLoc = null;
    const photoBase64 = await openCameraModal({
      locationPromise: locPromise,
      requireLocationCheck: true,
      policy: activePolicy,
      workMode: session.workMode || 'onsite',
      bindProgress: (cb) => { modalProgressCb = cb; },
      onRetryLocation: startFreshGeo,
      onLocationSelected: (l) => { selectedLoc = l; }
    });
    if (!photoBase64) {
      const latestLoc = selectedLoc || (await locPromise.catch(() => null));
      if (latestLoc && (!latestLoc.ok || latestLoc.lat === null || latestLoc.lng === null)) {
        const errMsg = latestLoc.errorMessage || 'Location permission denied, unavailable, or timed out.';
        showStaffLocationErrorWithRetry(errMsg, 'checkIn');
        showToast(errMsg, 'error');
      } else {
        if (msgEl) msgEl.textContent = 'Check-in cancelled.';
        showToast('Check-in cancelled: Selfie not captured', 'warning');
      }
      return;
    }

    let loc = selectedLoc;
    if (!loc) {
      try {
        loc = await locPromise;
      } catch (e) {
        console.warn('[CheckIn] Geolocation error:', e);
      }
    }

    if (!loc || !loc.ok || loc.lat === null || loc.lng === null || !Number.isFinite(Number(loc.lat)) || !Number.isFinite(Number(loc.lng))) {
      const errMsg = (loc && loc.errorMessage) || 'Unable to retrieve your location. Please enable browser location permissions and retry.';
      showStaffLocationErrorWithRetry(errMsg, 'checkIn');
      showToast(errMsg, 'error');
      return;
    }

    showToast('Submitting attendance...', 'info');
    const result = await checkIn(session.userId, photoBase64, loc.lat, loc.lng, loc.address, {
      accuracy: loc.accuracy,
      timestamp: loc.timestamp,
      gpsTimestamp: loc.gpsTimestamp,
      classification: loc.classification,
      source: 'browser_geolocation',
      statusLabel: loc.statusLabel
    });

    if (result && result.success) {
      const statusText = (result.data && result.data.status) ? result.data.status : 'Present';
      showToast('Check-in recorded successfully! Status: ' + statusText, 'success');
      if (result.data && result.data.checkInTime) {
        renderStaffAttendanceCard(result.data, session.userId);
        cardUpdated = true;
      }
      refreshStaffAttendanceStatus(session.userId, { force: true }).catch(() => {});
      reloadDashboardLiveStats().catch(() => {});
      const historySec = document.getElementById('staffHistorySection');
      if (historySec && historySec.style.display !== 'none') {
        loadStaffAttendanceHistory(session.userId).catch(() => {});
      }
    } else {
      const failMsg = (result && result.message) || 'Check-in failed. Please try again.';
      showToast(failMsg, 'error');
      if (isAttendanceStateMismatchMessage(failMsg)) {
        if (result && result.data && result.data.checkInTime) {
          renderStaffAttendanceCard(result.data, session.userId);
          cardUpdated = true;
        }
        const synced = await refreshStaffAttendanceStatus(session.userId, { force: true });
        if (synced && synced.checkInTime) {
          cardUpdated = true;
        } else {
          showStaffLocationErrorWithRetry(failMsg, 'checkIn');
        }
      } else {
        showStaffLocationErrorWithRetry(failMsg, 'checkIn');
      }
    }
  } catch (err) {
    console.error('Check-in error:', err);
    showStaffLocationErrorWithRetry(err.message || 'An error occurred during check-in.', 'checkIn');
    showToast('An error occurred during check-in: ' + err.message, 'error');
  } finally {
    if (btn && !cardUpdated) {
      btn.disabled = false;
      btn.innerHTML = originalBtnHtml;
    }
  }
}

/**
 * Handle staff selfie & native browser Geolocation check-out
 */
async function handleStaffCheckOut() {
  const session = getSession();
  if (!session || !session.userId) {
    showToast('Session expired. Please log in again.', 'error');
    return;
  }

  const btn = document.getElementById('staffCheckOutBtn');
  const msgEl = document.getElementById('staffAttendanceMsg') || document.getElementById('staffAttendanceMessage');
  const originalBtnHtml = btn ? btn.innerHTML : `${typeof lucideIcon === 'function' ? lucideIcon('log-out', 16) : ''} Check Out Now`;
  let cardUpdated = false;
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `${typeof lucideIcon === 'function' ? lucideIcon('loader', 16) : ''} Fetching location...`;
  }
  if (msgEl) {
    msgEl.innerHTML = `<span class="ui-icon-inline" style="color:#1E40AF;font-weight:600;">${typeof lucideIcon === 'function' ? lucideIcon('loader', 14) : ''} Fetching location...</span>`;
  }

  try {
    let activePolicy = (typeof getLocationPolicy === 'function') ? getLocationPolicy() : {};

    let modalProgressCb = null;
    const startFreshGeo = () => (typeof getCurrentLocation === 'function')
      ? getCurrentLocation({
          forceFresh: true,
          onProgress: (p) => { if (modalProgressCb) modalProgressCb(p); }
        })
      : Promise.resolve(null);

    const locPromise = startFreshGeo();

    showToast('Fetching location...', 'info');
    if (typeof openCameraModal !== 'function') {
      throw new Error('Camera module is not loaded');
    }
    let selectedLoc = null;
    const photoBase64 = await openCameraModal({
      locationPromise: locPromise,
      requireLocationCheck: true,
      policy: activePolicy,
      workMode: session.workMode || 'onsite',
      bindProgress: (cb) => { modalProgressCb = cb; },
      onRetryLocation: startFreshGeo,
      onLocationSelected: (l) => { selectedLoc = l; }
    });
    if (!photoBase64) {
      const latestLoc = selectedLoc || (await locPromise.catch(() => null));
      if (latestLoc && (!latestLoc.ok || latestLoc.lat === null || latestLoc.lng === null)) {
        const errMsg = latestLoc.errorMessage || 'Location permission denied, unavailable, or timed out.';
        showStaffLocationErrorWithRetry(errMsg, 'checkOut');
        showToast(errMsg, 'error');
      } else {
        if (msgEl) msgEl.textContent = 'Check-out cancelled.';
        showToast('Check-out cancelled: Selfie not captured', 'warning');
      }
      return;
    }

    let loc = selectedLoc;
    if (!loc) {
      try {
        loc = await locPromise;
      } catch (e) {
        console.warn('[CheckOut] Geolocation error:', e);
      }
    }

    if (!loc || !loc.ok || loc.lat === null || loc.lng === null || !Number.isFinite(Number(loc.lat)) || !Number.isFinite(Number(loc.lng))) {
      const errMsg = (loc && loc.errorMessage) || 'Unable to retrieve your location. Please enable browser location permissions and retry.';
      showStaffLocationErrorWithRetry(errMsg, 'checkOut');
      showToast(errMsg, 'error');
      return;
    }

    showToast('Submitting check-out...', 'info');
    const result = await checkOut(session.userId, photoBase64, loc.lat, loc.lng, loc.address, {
      accuracy: loc.accuracy,
      timestamp: loc.timestamp,
      gpsTimestamp: loc.gpsTimestamp,
      classification: loc.classification,
      source: 'browser_geolocation',
      statusLabel: loc.statusLabel
    });

    if (result && result.success) {
      const hoursText = (result.data && result.data.totalHours) ? ` (${result.data.totalHours} hrs)` : '';
      showToast('Check-out recorded successfully!' + hoursText, 'success');
      if (result.data && result.data.checkOutTime) {
        renderStaffAttendanceCard(result.data, session.userId);
        cardUpdated = true;
      }
      refreshStaffAttendanceStatus(session.userId, { force: true }).catch(() => {});
      reloadDashboardLiveStats().catch(() => {});
      const historySec = document.getElementById('staffHistorySection');
      if (historySec && historySec.style.display !== 'none') {
        loadStaffAttendanceHistory(session.userId).catch(() => {});
      }
    } else {
      const failMsg = (result && result.message) || 'Check-out failed. Please try again.';
      showToast(failMsg, 'error');
      if (isAttendanceStateMismatchMessage(failMsg)) {
        if (result && result.data && result.data.checkInTime) {
          renderStaffAttendanceCard(result.data, session.userId);
          cardUpdated = true;
        }
        const synced = await refreshStaffAttendanceStatus(session.userId, { force: true });
        if (synced !== null || failMsg.toLowerCase().includes('no check-in record')) {
          cardUpdated = true;
        } else {
          showStaffLocationErrorWithRetry(failMsg, 'checkOut');
        }
      } else {
        showStaffLocationErrorWithRetry(failMsg, 'checkOut');
      }
    }
  } catch (err) {
    console.error('Check-out error:', err);
    showStaffLocationErrorWithRetry(err.message || 'An error occurred during check-out.', 'checkOut');
    showToast('An error occurred during check-out: ' + err.message, 'error');
  } finally {
    if (btn && !cardUpdated) {
      btn.disabled = false;
      btn.innerHTML = originalBtnHtml;
    }
  }
}

/**
 * Toggle & load staff personal attendance history
 */
async function toggleStaffAttendanceHistory() {
  const sec = document.getElementById('staffHistorySection');
  const btn = document.getElementById('staffToggleHistoryBtn');
  if (!sec) return;

  const session = getSession();
  if (!session || !session.userId) return;

  if (sec.style.display === 'none' || !sec.style.display) {
    sec.style.display = 'block';
    if (btn) btn.innerHTML = '<span>▲</span> Hide History';
    await loadStaffAttendanceHistory(session.userId);
  } else {
    sec.style.display = 'none';
    if (btn) btn.innerHTML = `${typeof lucideIcon === 'function' ? lucideIcon('calendar', 15) : ''} My Attendance History`;
  }
}

async function loadStaffAttendanceHistory(userId) {
  const tbody = document.getElementById('staffHistoryTableBody');
  if (!tbody) return;

  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();

  try {
    const res = await getAttendance(userId, month, year);
    if (!res || !res.success || !res.data) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted" style="padding:1.5rem;">Could not load records.</td></tr>';
      return;
    }

    const records = Array.isArray(res.data) ? res.data : (res.data.records || []);
    if (records.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted" style="padding:1.5rem;">No attendance records found for this month.</td></tr>';
      return;
    }

    const _escJs = typeof escapeJsAttr === 'function' ? escapeJsAttr : (v) => escapeHtml(String(v ?? ''));
    const _safeImg = typeof sanitizeImageUrl === 'function' ? sanitizeImageUrl : (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '');
    const _safeCoord = typeof formatSafeCoord === 'function' ? formatSafeCoord : (v, m = 180) => { const n = Number(v); return Number.isFinite(n) && Math.abs(n) <= m ? n : null; };

    const sorted = [...records].reverse();
    tbody.innerHTML = sorted.map(r => {
      const formattedDate = formatDate(r.date);

      let inPhoto = '<span style="color:#9CA3AF; font-size:0.8rem;">—</span>';
      const validInUrl = _safeImg(r.checkInPhotoUrl);
      if (validInUrl) {
        inPhoto = `<button type="button" onclick="viewAttendancePhoto('${_escJs(validInUrl)}', '${_escJs(`Check-In Verification (${formattedDate})`)}', '${_escJs(`Checked in at ${formatTime(r.checkInTime)} - ${r.checkInAddress || ''}`)}')" style="background:none; border:none; padding:0; cursor:pointer; color:var(--primary); font-weight:600; font-size:0.82rem; display:inline-flex; align-items:center; gap:4px;">
          ${typeof lucideIcon === 'function' ? lucideIcon('camera', 14) : ''} View Photo
        </button>`;
      }

      let inLoc = '<span style="color:#9CA3AF; font-size:0.8rem;">—</span>';
      const inLatNum = _safeCoord(r.checkInLat, 90);
      const inLngNum = _safeCoord(r.checkInLng, 180);
      if (inLatNum !== null && inLngNum !== null) {
        inLoc = `<div>
          <div style="font-size:0.8rem; color:#374151;">${escapeHtml(r.checkInAddress || 'Coordinates logged')}</div>
          <a href="https://www.openstreetmap.org/?mlat=${inLatNum}&mlon=${inLngNum}#map=17/${inLatNum}/${inLngNum}" target="_blank" rel="noopener noreferrer" class="ui-icon-inline" style="font-size:0.75rem; color:#2563EB; text-decoration:none;">
            ${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 12) : ''} Map (${inLatNum.toFixed(4)}, ${inLngNum.toFixed(4)})
          </a>
        </div>`;
      } else if (r.checkInAddress) {
        inLoc = `<span style="font-size:0.8rem; color:#374151;">${escapeHtml(r.checkInAddress)}</span>`;
      }

      let outPhoto = '<span style="color:#9CA3AF; font-size:0.8rem;">—</span>';
      const validOutUrl = _safeImg(r.checkOutPhotoUrl);
      if (validOutUrl) {
        outPhoto = `<button type="button" onclick="viewAttendancePhoto('${_escJs(validOutUrl)}', '${_escJs(`Check-Out Verification (${formattedDate})`)}', '${_escJs(`Checked out at ${formatTime(r.checkOutTime)} - ${r.checkOutAddress || ''}`)}')" style="background:none; border:none; padding:0; cursor:pointer; color:var(--primary); font-weight:600; font-size:0.82rem; display:inline-flex; align-items:center; gap:4px;">
          ${typeof lucideIcon === 'function' ? lucideIcon('camera', 14) : ''} View Photo
        </button>`;
      }

      let outLoc = '<span style="color:#9CA3AF; font-size:0.8rem;">—</span>';
      const outLatNum = _safeCoord(r.checkOutLat, 90);
      const outLngNum = _safeCoord(r.checkOutLng, 180);
      if (outLatNum !== null && outLngNum !== null) {
        outLoc = `<div>
          <div style="font-size:0.8rem; color:#374151;">${escapeHtml(r.checkOutAddress || 'Coordinates logged')}</div>
          <a href="https://www.openstreetmap.org/?mlat=${outLatNum}&mlon=${outLngNum}#map=17/${outLatNum}/${outLngNum}" target="_blank" rel="noopener noreferrer" class="ui-icon-inline" style="font-size:0.75rem; color:#2563EB; text-decoration:none;">
            ${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 12) : ''} Map (${outLatNum.toFixed(4)}, ${outLngNum.toFixed(4)})
          </a>
        </div>`;
      } else if (r.checkOutAddress) {
        outLoc = `<span style="font-size:0.8rem; color:#374151;">${escapeHtml(r.checkOutAddress)}</span>`;
      }

      return `
        <tr>
          <td><strong>${escapeHtml(formattedDate)}</strong></td>
          <td><span class="badge ${getStatusBadgeClass(r.status)}">${escapeHtml(r.status || 'Present')}</span></td>
          <td>
            <div style="font-weight:600; color:#1F2937;">${escapeHtml(formatTime(r.checkInTime))}</div>
            <div style="margin-top:2px;">${inPhoto}</div>
          </td>
          <td>${inLoc}</td>
          <td>
            <div style="font-weight:600; color:#1F2937;">${escapeHtml(formatTime(r.checkOutTime))}</div>
            <div style="margin-top:2px;">${outPhoto}</div>
          </td>
          <td>${outLoc}</td>
          <td><strong>${r.totalHours ? escapeHtml(r.totalHours) + ' hrs' : '-'}</strong></td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error('Error loading history:', err);
    tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted" style="padding:1.5rem;">Error loading records.</td></tr>';
  }
}

// ─────────────────────────────────────────────────────────────
// 2. Employee Management Logic
// ─────────────────────────────────────────────────────────────
let allEmployeesList = [];

async function initEmployeesPage() {
  const session = checkAdmin();
  if (!session) return;

  const headerUserEl = document.getElementById('headerUserName');
  if (headerUserEl) headerUserEl.textContent = session.userName || 'Admin';

  await loadEmployeesList();

  // Search filter
  const searchInput = document.getElementById('employeeSearchInput');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase().trim();
      const filtered = allEmployeesList.filter(emp =>
        (emp.name || '').toLowerCase().includes(q) ||
        (emp.email || '').toLowerCase().includes(q) ||
        (emp.department || '').toLowerCase().includes(q) ||
        (emp.id || '').toLowerCase().includes(q)
      );
      renderEmployeesTable(filtered);
    });
  }
}

async function loadEmployeesList() {
  const tbody = document.getElementById('employeesTableBody');
  if (!tbody) return;

  try {
    const res = await getEmployees();
    if (res.success && res.data) {
      allEmployeesList = Array.isArray(res.data) ? res.data : (res.data.employees || []);
      renderEmployeesTable(allEmployeesList);
    } else {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted" style="padding:2rem;">No employees registered yet.</td></tr>';
    }
  } catch (err) {
    console.error('Error loading employees:', err);
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-danger" style="padding:2rem;">Failed to fetch employees.</td></tr>';
  }
}

function renderEmployeesTable(employees) {
  const tbody = document.getElementById('employeesTableBody');
  if (!tbody) return;

  if (employees.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted" style="padding:2rem;">No matching employees found.</td></tr>';
    return;
  }

  tbody.innerHTML = employees.map(emp => {
    const isActive = (emp.status || 'active').toLowerCase() === 'active';
    const safeId = escapeHtml(emp.id || '-');
    const safeName = escapeHtml(emp.name || '-');
    const safeEmail = escapeHtml(emp.email || '-');
    const safeDept = escapeHtml(emp.department || 'General');
    const safePhone = escapeHtml(emp.phone || '-');
    const safeRole = escapeHtml(emp.role || 'student');
    const deleteNameParam = (emp.name || emp.id || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");

    return `
      <tr>
        <td><strong>${safeId}</strong></td>
        <td>${safeName}</td>
        <td>${safeEmail}</td>
        <td>${safeDept}</td>
        <td>${safePhone}</td>
        <td><span class="badge ${emp.role === 'admin' ? 'badge-present' : 'badge-leave'}">${safeRole}</span></td>
        <td style="white-space: nowrap; width: 280px; min-width: 280px;">
          <div style="display: flex !important; flex-direction: row !important; flex-wrap: nowrap !important; align-items: center !important; gap: 8px !important;">
            <button type="button" class="icon-edit-btn" onclick="openEditEmployeeModal('${safeId}')" title="Edit Employee" aria-label="Edit Employee">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M13.5 5H5.5C4.12 5 3 6.12 3 7.5V18.5C3 19.88 4.12 21 5.5 21H16.5C17.88 21 19 19.88 19 18.5V10.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
                <path d="M19.35 2.65C18.88 2.18 18.12 2.18 17.65 2.65L16.35 3.95L20.05 7.65L21.35 6.35C21.82 5.88 21.82 5.12 21.35 4.65L19.35 2.65Z" fill="currentColor"/>
                <path d="M15.3 5L9.1 11.2L12.8 14.9L19 8.7L15.3 5Z" fill="currentColor"/>
                <path d="M8.1 12.2L6.8 17.2L11.8 15.9L8.1 12.2Z" fill="currentColor"/>
              </svg>
            </button>
            ${isActive ? `
              <button type="button" class="icon-deactivate-btn" onclick="toggleEmployeeStatus('${safeId}', '${emp.status}')" title="Deactivate Employee" aria-label="Deactivate Employee">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="8.4" stroke="currentColor" stroke-width="2.6"/>
                  <rect x="10.65" y="7.3" width="2.7" height="9.4" rx="0.35" fill="currentColor"/>
                </svg>
              </button>
            ` : `
              <button type="button" class="btn btn-success btn-sm" onclick="toggleEmployeeStatus('${safeId}', '${emp.status}')" style="padding: 5px 12px; font-size: 0.82rem; white-space: nowrap; flex-shrink: 0;">
                Activate
              </button>
            `}
            ${emp.id !== 'EMP001' ? `
              <button type="button" class="icon-delete-btn" onclick="confirmDeleteEmployee('${safeId}', '${escapeHtml(deleteNameParam)}')" title="Delete Employee" aria-label="Delete Employee">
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

function openAddEmployeeModal() {
  document.getElementById('employeeModalTitle').textContent = 'Add New Student / Employee';
  document.getElementById('empFormId').value = '';
  document.getElementById('empFormName').value = '';
  document.getElementById('empFormEmail').value = '';
  document.getElementById('empFormPass').value = '';
  document.getElementById('empFormPassGroup').style.display = 'block';
  document.getElementById('empFormDept').value = 'HR';
  document.getElementById('empFormPhone').value = '';
  document.getElementById('empFormRole').value = 'student';

  document.getElementById('employeeModalOverlay').style.display = 'flex';
}

function openEditEmployeeModal(empId) {
  const emp = allEmployeesList.find(e => e.id === empId);
  if (!emp) return;

  document.getElementById('employeeModalTitle').textContent = `Edit Details (${emp.id})`;
  document.getElementById('empFormId').value = emp.id;
  document.getElementById('empFormName').value = emp.name || '';
  document.getElementById('empFormEmail').value = emp.email || '';
  document.getElementById('empFormPass').value = '';
  document.getElementById('empFormPassGroup').style.display = 'none'; // no password on edit
  document.getElementById('empFormDept').value = emp.department || 'Internship';
  document.getElementById('empFormPhone').value = emp.phone || '';
  document.getElementById('empFormRole').value = emp.role || 'student';

  document.getElementById('employeeModalOverlay').style.display = 'flex';
}

function closeEmployeeModal() {
  document.getElementById('employeeModalOverlay').style.display = 'none';
}

async function handleSaveEmployee(e) {
  e.preventDefault();
  const id = document.getElementById('empFormId').value;
  const name = document.getElementById('empFormName').value.trim();
  const email = document.getElementById('empFormEmail').value.trim();
  const password = document.getElementById('empFormPass').value;
  const department = document.getElementById('empFormDept').value;
  const phone = document.getElementById('empFormPhone').value.trim();
  const role = document.getElementById('empFormRole').value;

  if (!name || !email) {
    showToast('Name and Email are required!', 'warning');
    return;
  }

  try {
    let res;
    if (id) {
      // Update
      res = await updateEmployee(id, { name, email, department, phone, role });
    } else {
      // Add
      if (!password) {
        showToast('Password is required for new accounts!', 'warning');
        return;
      }
      res = await addEmployee({ name, email, password, department, phone, role });
    }

    if (res.success) {
      showToast(id ? 'Employee updated successfully!' : 'New account created successfully!', 'success');
      closeEmployeeModal();
      await loadEmployeesList();
    } else {
      showToast(res.message || 'Failed to save employee.', 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}




async function toggleEmployeeStatus(id, currentStatus) {
  const newStatus = (currentStatus || 'active').toLowerCase() === 'active' ? 'inactive' : 'active';
  const confirmMsg = `Are you sure you want to set this employee to ${newStatus}?`;
  if (!confirm(confirmMsg)) return;

  try {
    const res = await updateEmployee(id, { status: newStatus });
    if (res.success) {
      showToast(`Employee is now ${newStatus}`, 'success');
      await loadEmployeesList();
    } else {
      showToast(res.message || 'Failed to update status', 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}




async function confirmDeleteEmployee(id, name) {
  if (id === 'EMP001') {
    showToast('The primary administrator account cannot be deleted.', 'warning');
    return;
  }

  const confirmMsg = `Are you sure you want to permanently delete "${name}" (${id})?\n\nThis will remove them from the system and your Google Sheet.`;
  if (!confirm(confirmMsg)) return;

  try {
    showToast(`Deleting ${name}...`, 'info');
    const res = await deleteEmployee(id);
    if (res.success) {
      showToast(`"${name}" was permanently removed.`, 'success');
      await loadEmployeesList();
    } else {
      showToast(res.message || 'Failed to delete employee.', 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}




// ─────────────────────────────────────────────────────────────
// 3. Attendance Overview & Photo / Location (Self & Staff)
// ─────────────────────────────────────────────────────────────
let currentAttendanceTab = 'my';

function switchAttendanceTab(tab) {
  currentAttendanceTab = tab;
  const mySection = document.getElementById('myAttendanceSection');
  const allSection = document.getElementById('allStaffAttendanceSection');
  const myBtn = document.getElementById('tabBtnMyAtt');
  const allBtn = document.getElementById('tabBtnAllAtt');

  if (tab === 'my') {
    if (mySection) mySection.style.display = 'block';
    if (allSection) allSection.style.display = 'none';
    if (myBtn) myBtn.classList.add('active');
    if (allBtn) allBtn.classList.remove('active');
    loadMyStaffAttendance();
  } else {
    if (mySection) mySection.style.display = 'none';
    if (allSection) allSection.style.display = 'block';
    if (myBtn) myBtn.classList.remove('active');
    if (allBtn) allBtn.classList.add('active');
    loadAdminAttendance();
  }

  // Synchronize URL and update active highlight in sidebar
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin/attendance')) {
    const currentTab = new URLSearchParams(window.location.search).get('tab');
    if (currentTab !== tab) {
      if (typeof window.__reactRouterNavigate === 'function') {
        window.__reactRouterNavigate(`/admin/attendance?tab=${tab}`, { replace: true });
      } else if (window.history && window.history.replaceState) {
        try {
          const url = new URL(window.location);
          url.searchParams.set('tab', tab);
          window.history.replaceState({}, '', url);
        } catch (e) {}
      }
    }
  }
  if (typeof buildAdminSidebar === 'function') {
    buildAdminSidebar('attendance');
  }
}

async function initAdminAttendancePage() {
  const session = checkAdmin();
  if (!session) return;

  const headerUserEl = document.getElementById('headerUserName');
  if (headerUserEl) headerUserEl.textContent = session.userName || 'Admin';

  const isSuperAdmin = (session.userId === 'EMP001') || (session.userRole || '').toLowerCase() === 'superadmin';
  const myPerms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
  const canViewAll = isSuperAdmin || myPerms.includes('attendance_logs');

  const allTabBtn = document.getElementById('tabBtnAllAtt');
  if (allTabBtn && !canViewAll) {
    allTabBtn.style.display = 'none';
  }

  // Set date filters
  const dateInput = document.getElementById('filterDate');
  if (dateInput) {
    dateInput.value = new Date().toISOString().split('T')[0];
  }

  const now = new Date();
  const mSelect = document.getElementById('myAttMonth');
  const ySelect = document.getElementById('myAttYear');
  if (mSelect) mSelect.value = now.getMonth() + 1;
  if (ySelect) ySelect.value = now.getFullYear();

  // Determine starting tab
  const urlParams = new URLSearchParams(window.location.search);
  const paramTab = urlParams.get('tab');
  if (paramTab === 'all' && canViewAll) {
    switchAttendanceTab('all');
  } else {
    switchAttendanceTab('my');
  }
}

window.__myAttendanceDayGroups = {};
window.__adminAttendanceEmpGroups = {};

window.viewMyAttendanceDaySessions = function(dateKey) {
  const grp = window.__myAttendanceDayGroups && window.__myAttendanceDayGroups[dateKey];
  if (!grp || typeof openAttendanceSessionsModal !== 'function') return;
  const session = getSession() || {};
  openAttendanceSessionsModal(grp, {
    personName: session.userName || 'My Attendance',
    empId: session.userId || grp.empId,
    department: session.department || '',
    date: dateKey
  });
};

window.viewAdminStaffSessions = function(empKey) {
  const grp = window.__adminAttendanceEmpGroups && window.__adminAttendanceEmpGroups[empKey];
  if (!grp || typeof openAttendanceSessionsModal !== 'function') return;
  const dateInput = document.getElementById('filterDate');
  const selectedDate = (dateInput && dateInput.value) || grp.date || new Date().toISOString().split('T')[0];
  openAttendanceSessionsModal(grp, {
    personName: grp.name || grp.empId,
    empId: grp.empId,
    department: grp.department,
    date: selectedDate
  });
};

async function loadMyStaffAttendance() {
  const session = getSession();
  if (!session) return;

  const mSelect = document.getElementById('myAttMonth');
  const ySelect = document.getElementById('myAttYear');
  const now = new Date();
  const month = mSelect ? parseInt(mSelect.value, 10) : (now.getMonth() + 1);
  const year = ySelect ? parseInt(ySelect.value, 10) : now.getFullYear();
  const tbody = document.getElementById('myAttendanceBody');

  if (tbody) {
    tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted" style="padding:2rem;">Loading your attendance records...</td></tr>';
  }

  try {
    const [attRes, leavesRes] = await Promise.all([
      getAttendance(session.userId, month, year),
      getLeaves(session.userId)
    ]);

    const records = (attRes && attRes.success && attRes.data)
      ? (Array.isArray(attRes.data) ? attRes.data : (attRes.data.records || []))
      : [];

    const myLeaves = (leavesRes && leavesRes.success && leavesRes.data)
      ? (Array.isArray(leavesRes.data) ? leavesRes.data : (leavesRes.data.leaves || []))
      : [];

    // Filter approved leaves for this month and year
    const approvedLeaves = myLeaves.filter(l => {
      if ((l.status || '').toLowerCase() !== 'approved') return false;
      if (!l.date) return false;
      const parts = l.date.split('T')[0].split('-');
      return parseInt(parts[0], 10) === year && parseInt(parts[1], 10) === month;
    });

    const leaveMap = {};
    approvedLeaves.forEach(l => {
      const dStr = l.date.split('T')[0];
      leaveMap[dStr] = l;
    });

    // Group multiple daily check-in/out sessions by date
    const dayGroups = (typeof groupAttendanceSessions === 'function')
      ? groupAttendanceSessions(records, 'byDate')
      : {};
    window.__myAttendanceDayGroups = dayGroups;

    let present = 0;
    let late = 0;
    let totalMonthlyCheckIns = 0;
    let totalMonthlyCheckOuts = 0;
    Object.values(dayGroups).forEach(grp => {
      const st = (grp.status || '').toLowerCase();
      if (st === 'late') late++;
      else present++;
      totalMonthlyCheckIns += grp.checkInCount || 0;
      totalMonthlyCheckOuts += grp.checkOutCount || 0;
    });

    const approvedLeavesCount = approvedLeaves.filter(l => !dayGroups[l.date.split('T')[0]]).length;

    // Calculate absent days and elapsed working days
    const totalDaysInMonth = new Date(year, month, 0).getDate();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let workingDaysTotal = 0;
    let workingDaysElapsed = 0;
    let absent = 0;

    for (let day = 1; day <= totalDaysInMonth; day++) {
      const d = new Date(year, month - 1, day);
      d.setHours(0, 0, 0, 0);
      const dFormatted = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const isWorking = typeof isCompanyWorkingDay === 'function'
        ? isCompanyWorkingDay(dFormatted)
        : (d.getDay() !== 0 && d.getDay() !== 6);
      if (isWorking) {
        workingDaysTotal++;
        const hasCheckIn = !!dayGroups[dFormatted];
        const hasLeave = !!leaveMap[dFormatted];

        if (d < today) {
          workingDaysElapsed++;
          if (!hasCheckIn && !hasLeave) {
            absent++;
          }
        }
      }
    }

    const effectiveWorkingDays = workingDaysElapsed > 0 ? workingDaysElapsed : workingDaysTotal;
    const ratio = effectiveWorkingDays > 0
      ? Math.min(100, Math.round(((present + late + approvedLeavesCount) / effectiveWorkingDays) * 100))
      : 0;

    const elP = document.getElementById('myAttPresent');
    const elL = document.getElementById('myAttLate');
    const elA = document.getElementById('myAttAbsent');
    const elLev = document.getElementById('myAttLeaves');
    const elR = document.getElementById('myAttRatio');
    const elSess = document.getElementById('myAttSessions');

    if (elP) elP.textContent = present;
    if (elL) elL.textContent = late;
    if (elA) elA.textContent = absent;
    if (elLev) elLev.textContent = approvedLeavesCount;
    if (elR) elR.textContent = `${ratio}%`;
    if (elSess) elSess.textContent = `${totalMonthlyCheckIns} In · ${totalMonthlyCheckOuts} Out`;

    // Render Monthly Calendar View
    renderMyStaffCalendar(year, month, records, leaveMap, dayGroups);

    if (tbody) {
      // Build unified list of daily rows: grouped daily attendance + approved leaves
      const allRows = [];
      Object.keys(dayGroups).forEach(dateKey => {
        allRows.push({
          date: dateKey,
          group: dayGroups[dateKey],
          isLeave: false
        });
      });

      approvedLeaves.forEach(l => {
        const dStr = l.date.split('T')[0];
        if (!dayGroups[dStr]) {
          allRows.push({
            date: dStr,
            status: 'On Leave',
            isLeave: true,
            reason: l.reason
          });
        }
      });

      allRows.sort((a, b) => new Date(b.date) - new Date(a.date));

      if (allRows.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted" style="padding:2rem;">No attendance or leave records logged for this period.</td></tr>';
      } else {
        tbody.innerHTML = allRows.map(row => {
          const formattedDate = formatDate(row.date);
          if (row.isLeave) {
            return `
              <tr>
                <td><strong>${formattedDate}</strong></td>
                <td><span class="badge badge-leave">On Leave</span></td>
                <td><span style="color:#9CA3AF; font-size:0.8rem;">—</span></td>
                <td colspan="2"><span style="color:#2563EB; font-weight:600;">Approved Leave</span> — ${escapeHtml(row.reason || 'Personal Leave')}</td>
                <td colspan="2"><span style="color:#6B7280; font-size:0.85rem;">Excused Absence</span></td>
                <td><strong>—</strong></td>
              </tr>
            `;
          }

          const grp = row.group;
          const firstS = grp.firstSession || {};
          const latestS = grp.latestSession || firstS;
          const outRef = grp.latestCompleted || latestS;
          const isMulti = grp.checkInCount > 1;

          const inMeta = {
            statusLabel: firstS.checkInStatusLabel,
            officeMatch: firstS.checkInOfficeMatch,
            branchName: firstS.checkInBranchName,
            accuracy: firstS.checkInAccuracy,
            classification: firstS.checkInClassification,
            verification: firstS.checkInVerification,
            lat: firstS.checkInLat,
            lng: firstS.checkInLng,
            flags: firstS.checkInFlags,
            errorMessage: firstS.checkInErrorMessage
          };
          const outMeta = {
            statusLabel: outRef.checkOutStatusLabel,
            officeMatch: outRef.checkOutOfficeMatch,
            branchName: outRef.checkOutBranchName,
            accuracy: outRef.checkOutAccuracy,
            classification: outRef.checkOutClassification,
            verification: outRef.checkOutVerification,
            lat: outRef.checkOutLat,
            lng: outRef.checkOutLng,
            flags: outRef.checkOutFlags,
            errorMessage: outRef.checkOutErrorMessage
          };

          const safeInAddr = (typeof sanitizeLegacyLocationAddress === 'function')
            ? sanitizeLegacyLocationAddress(firstS.checkInAddress, inMeta)
            : (firstS.checkInAddress || 'Coordinates logged');
          const safeOutAddr = (typeof sanitizeLegacyLocationAddress === 'function')
            ? sanitizeLegacyLocationAddress(outRef.checkOutAddress, outMeta)
            : (outRef.checkOutAddress || 'Coordinates logged');

          const inBadgeHtml = (typeof formatPhase5StatusBadgeHtml === 'function')
            ? formatPhase5StatusBadgeHtml(inMeta)
            : '';
          const outBadgeHtml = (typeof formatPhase5StatusBadgeHtml === 'function')
            ? formatPhase5StatusBadgeHtml(outMeta)
            : '';

          const _escJs = typeof escapeJsAttr === 'function' ? escapeJsAttr : (v) => escapeHtml(String(v ?? ''));
          const _safeImg = typeof sanitizeImageUrl === 'function' ? sanitizeImageUrl : (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '');
          const _safeCoord = typeof formatSafeCoord === 'function' ? formatSafeCoord : (v, m = 180) => { const n = Number(v); return Number.isFinite(n) && Math.abs(n) <= m ? n : null; };

          let inPhoto = '<span style="color:#9CA3AF; font-size:0.78rem;">—</span>';
          const validInPhoto = _safeImg(firstS.checkInPhotoUrl);
          if (validInPhoto) {
            const safeInPhoto = _escJs(validInPhoto);
            const safeInTitle = _escJs(`My Check-In Photo (${formattedDate})`);
            const safeInCap = _escJs(`Session #1 checked in at ${formatTime(firstS.checkInTime)} - ${safeInAddr}`);
            inPhoto = `<button type="button" onclick="viewAttendancePhoto('${safeInPhoto}', '${safeInTitle}', '${safeInCap}')" style="background:none; border:none; padding:0; cursor:pointer; color:var(--primary); font-weight:600; font-size:0.78rem; display:inline-flex; align-items:center; gap:4px;">
              ${typeof lucideIcon === 'function' ? lucideIcon('camera', 13) : ''} ${isMulti ? 'Photo #1' : 'View Photo'}
            </button>`;
          }

          let inLoc = '<span style="color:#9CA3AF; font-size:0.8rem;">—</span>';
          const inLatNum = _safeCoord(firstS.checkInLat, 90);
          const inLngNum = _safeCoord(firstS.checkInLng, 180);
          if (inLatNum !== null && inLngNum !== null) {
            inLoc = `<div>
              <div style="font-size:0.82rem; color:#374151;">${escapeHtml(safeInAddr)}</div>
              <a href="https://www.openstreetmap.org/?mlat=${inLatNum}&mlon=${inLngNum}#map=17/${inLatNum}/${inLngNum}" target="_blank" rel="noopener noreferrer" class="loc-badge ui-icon-inline">
                ${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 12) : ''} View Map (${inLatNum.toFixed(4)}, ${inLngNum.toFixed(4)})
              </a>
              ${inBadgeHtml}
            </div>`;
          } else if (firstS.checkInAddress || firstS.checkInTime) {
            inLoc = `<div><span style="font-size:0.82rem; color:#374151;">${escapeHtml(safeInAddr)}</span>${inBadgeHtml}</div>`;
          }

          let outPhoto = '<span style="color:#9CA3AF; font-size:0.78rem;">—</span>';
          const validOutPhoto = _safeImg(outRef.checkOutPhotoUrl);
          if (validOutPhoto) {
            const safeOutPhoto = _escJs(validOutPhoto);
            const safeOutTitle = _escJs(`My Check-Out Photo (${formattedDate})`);
            const safeOutCap = _escJs(`Session #${outRef.sessionNumber || 1} checked out at ${formatTime(outRef.checkOutTime)} - ${safeOutAddr}`);
            outPhoto = `<button type="button" onclick="viewAttendancePhoto('${safeOutPhoto}', '${safeOutTitle}', '${safeOutCap}')" style="background:none; border:none; padding:0; cursor:pointer; color:var(--primary); font-weight:600; font-size:0.78rem; display:inline-flex; align-items:center; gap:4px;">
              ${typeof lucideIcon === 'function' ? lucideIcon('camera', 13) : ''} ${isMulti ? 'Latest Out Photo' : 'View Photo'}
            </button>`;
          }

          let outLoc = '<span style="color:#9CA3AF; font-size:0.8rem;">—</span>';
          const outLatNum = _safeCoord(outRef.checkOutLat, 90);
          const outLngNum = _safeCoord(outRef.checkOutLng, 180);
          if (outLatNum !== null && outLngNum !== null) {
            outLoc = `<div>
              <div style="font-size:0.82rem; color:#374151;">${escapeHtml(safeOutAddr)}</div>
              <a href="https://www.openstreetmap.org/?mlat=${outLatNum}&mlon=${outLngNum}#map=17/${outLatNum}/${outLngNum}" target="_blank" rel="noopener noreferrer" class="loc-badge ui-icon-inline">
                ${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 12) : ''} View Map (${outLatNum.toFixed(4)}, ${outLngNum.toFixed(4)})
              </a>
              ${outBadgeHtml}
            </div>`;
          } else if (outRef.checkOutAddress || outRef.checkOutTime) {
            outLoc = `<div><span style="font-size:0.82rem; color:#374151;">${escapeHtml(safeOutAddr)}</span>${outBadgeHtml}</div>`;
          }

          const sessionCellHtml = (typeof renderSessionCountCellHtml === 'function')
            ? renderSessionCountCellHtml(grp, row.date, 'viewMyAttendanceDaySessions')
            : `${grp.checkInCount} In · ${grp.checkOutCount} Out`;

          const checkInTimesHtml = (typeof renderInlineSessionTimesHtml === 'function')
            ? renderInlineSessionTimesHtml(grp.sessions, 'checkInTime', row.date, 'viewMyAttendanceDaySessions')
            : `<div style="font-weight:600; color:#1F2937;">${formatTime(firstS.checkInTime)}</div>`;

          const checkOutTimesHtml = (typeof renderInlineSessionTimesHtml === 'function')
            ? renderInlineSessionTimesHtml(grp.sessions, 'checkOutTime', row.date, 'viewMyAttendanceDaySessions')
            : `<div style="font-weight:600; color:#1F2937;">${formatTime(outRef.checkOutTime)}</div>`;

          const hoursSub = isMulti
            ? `<div class="att-hours-sub">${grp.checkOutCount}/${grp.checkInCount} completed</div>`
            : '';

          return `
            <tr>
              <td><strong>${formattedDate}</strong></td>
              <td><span class="badge ${getStatusBadgeClass(grp.status)}">${escapeHtml(grp.status || 'Present')}</span></td>
              <td>${sessionCellHtml}</td>
              <td>
                ${checkInTimesHtml}
                <div style="margin-top:3px;">${inPhoto}</div>
              </td>
              <td>${inLoc}</td>
              <td>
                ${checkOutTimesHtml}
                <div style="margin-top:3px;">${outPhoto}</div>
              </td>
              <td>${outLoc}</td>
              <td>
                <strong style="font-variant-numeric:tabular-nums;">${escapeHtml(grp.totalHoursFormatted || '—')}</strong>
                ${hoursSub}
              </td>
            </tr>
          `;
        }).join('');
      }
    }
  } catch (err) {
    console.error('Error fetching my staff attendance:', err);
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-center text-danger" style="padding:2rem;">Failed to load attendance logs.</td></tr>';
    }
    renderMyStaffCalendar(year, month, [], {}, {});
  }
}

function renderMyStaffCalendar(year, month, records, leaveMap = {}, preGroupedDays = null) {
  const calendarGrid = document.getElementById('myCalendarGrid');
  if (!calendarGrid) return;

  calendarGrid.innerHTML = '';

  // Day names header
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  dayNames.forEach(name => {
    const dayHeader = document.createElement('div');
    dayHeader.className = 'calendar-day-header';
    dayHeader.style.cssText = 'font-weight:700; text-align:center; padding:8px 0; color:var(--text-gray); font-size:0.85rem;';
    dayHeader.textContent = name;
    calendarGrid.appendChild(dayHeader);
  });

  const firstDay = new Date(year, month - 1, 1).getDay();
  const totalDays = new Date(year, month, 0).getDate();

  const dayGroups = preGroupedDays || ((typeof groupAttendanceSessions === 'function')
    ? groupAttendanceSessions(records || [], 'byDate')
    : {});

  // Empty cells before first day of month
  for (let i = 0; i < firstDay; i++) {
    const empty = document.createElement('div');
    empty.className = 'calendar-day empty';
    empty.style.cssText = 'min-height:75px; background:var(--off-white); border:1px solid var(--border); border-radius:6px; opacity:0.35;';
    calendarGrid.appendChild(empty);
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Days of month
  for (let d = 1; d <= totalDays; d++) {
    const cell = document.createElement('div');
    const dateObj = new Date(year, month - 1, d);
    dateObj.setHours(0, 0, 0, 0);
    const isWeekend = dateObj.getDay() === 0 || dateObj.getDay() === 6;
    const isToday = dateObj.getTime() === today.getTime();
    const dateFormatted = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const grp = dayGroups[dateFormatted];
    const leaveRec = leaveMap[dateFormatted];

    let bg = '#FFFFFF';
    let badgeText = '';
    let badgeColor = '';
    let extraInfo = '';

    if (isWeekend && !grp) {
      bg = '#F3F4F6';
      badgeText = 'Weekend';
      badgeColor = '#9CA3AF';
    } else if (grp) {
      const st = (grp.status || '').toLowerCase();
      if (st === 'late') {
        bg = '#FFFBEB';
        badgeText = 'Late';
        badgeColor = '#F59E0B';
      } else {
        bg = '#ECFDF5';
        badgeText = 'Present';
        badgeColor = '#10B981';
      }
      const firstIn = grp.firstSession && grp.firstSession.checkInTime ? formatTime(grp.firstSession.checkInTime) : '';
      const multiTag = grp.checkInCount > 1
        ? `<div style="font-size:0.65rem; color:#6D28D9; font-weight:700; font-variant-numeric:tabular-nums;">${grp.checkInCount} In · ${grp.checkOutCount} Out</div>`
        : '';
      extraInfo = `
        ${firstIn ? `<div style="font-size:0.68rem; color:var(--text-gray); font-weight:500; font-variant-numeric:tabular-nums;">${firstIn}</div>` : ''}
        ${multiTag}
      `;
    } else if (leaveRec) {
      bg = '#EFF6FF';
      badgeText = 'Leave';
      badgeColor = '#3B82F6';
      extraInfo = `<div style="font-size:0.65rem; color:#2563EB; font-weight:500;">Approved</div>`;
    } else if (dateObj < today) {
      bg = '#FEF2F2';
      badgeText = 'Absent';
      badgeColor = '#EF4444';
    } else if (isToday) {
      bg = '#FFFFFF';
      badgeText = 'Today';
      badgeColor = '#4F46E5';
    }

    cell.style.cssText = `
      min-height: 75px; background: ${bg}; border: 1px solid ${isToday ? '#4F46E5' : 'var(--border)'};
      border-radius: 8px; padding: 6px; display: flex; flex-direction: column;
      justify-content: space-between; font-size: 0.85rem; transition: transform 0.15s;
      ${grp ? 'cursor: pointer;' : ''}
      ${isToday ? 'outline: 2px solid #C7D2FE; outline-offset: -1px;' : ''}
    `;

    if (grp) {
      cell.title = `Click to view all ${grp.checkInCount} check-in / ${grp.checkOutCount} check-out sessions`;
      cell.onclick = () => window.viewMyAttendanceDaySessions(dateFormatted);
    }

    cell.innerHTML = `
      <div style="font-weight: 700; color: var(--text-black);">${d}</div>
      ${badgeText ? `<div style="font-size: 0.72rem; font-weight: 700; color: ${badgeColor};">${badgeText}</div>` : ''}
      ${extraInfo}
    `;

    calendarGrid.appendChild(cell);
  }
}

async function loadAdminAttendance() {
  const dateInput = document.getElementById('filterDate');
  const date = dateInput ? dateInput.value : new Date().toISOString().split('T')[0];
  const tbody = document.getElementById('adminAttendanceBody');

  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="9" class="text-center text-muted" style="padding:2rem;">Loading attendance records...</td></tr>';

  try {
    const [attRes, empMap, leavesRes, empListRes] = await Promise.all([
      getAllAttendance(date),
      getEmployeesLookup(),
      getAllLeaves(),
      getEmployees()
    ]);

    const records = (attRes && attRes.success && attRes.data)
      ? (Array.isArray(attRes.data) ? attRes.data : (attRes.data.records || []))
      : [];

    const allLeaves = (leavesRes && leavesRes.success && leavesRes.data)
      ? (Array.isArray(leavesRes.data) ? leavesRes.data : (leavesRes.data.leaves || []))
      : [];

    const allEmps = (empListRes && empListRes.success && Array.isArray(empListRes.data))
      ? empListRes.data.filter(e => e.status !== 'inactive')
      : Object.values(empMap);

    if (typeof renderTeamScopeBanner === 'function') {
      renderTeamScopeBanner('#allStaffAttendanceSection', {
        teamSize: Math.max(0, allEmps.length - 1),
        contextLabel: 'attendance logs'
      });
    }

    // Group ALL sessions for each employee on the selected date (instead of overwriting with only the latest login!)
    const empSessionGroups = (typeof groupAttendanceSessions === 'function')
      ? groupAttendanceSessions(records, 'byEmployee')
      : {};
    window.__adminAttendanceEmpGroups = {};

    const leaveMap = {};
    allLeaves.filter(l => l.date === date && (l.status || '').toLowerCase() === 'approved').forEach(l => {
      leaveMap[l.empId] = l;
    });

    let present = 0, late = 0, onLeave = 0, absent = 0;
    let totalCheckInsDay = 0, totalCheckOutsDay = 0;
    const totalEmployees = allEmps.length;

    const selectedDateObj = new Date(date + 'T00:00:00');
    const isWorkingDay = typeof isCompanyWorkingDay === 'function'
      ? isCompanyWorkingDay(date)
      : (selectedDateObj.getDay() !== 0 && selectedDateObj.getDay() !== 6);
    const isWeekend = !isWorkingDay;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const isPastOrToday = selectedDateObj <= today;

    const fullStaffRows = allEmps.map(emp => {
      const grp = empSessionGroups[emp.id];
      const leave = leaveMap[emp.id];

      if (grp) {
        const enrichedGrp = {
          ...grp,
          name: emp.name || grp.name || emp.id,
          department: emp.department || grp.department || 'General',
          date
        };
        window.__adminAttendanceEmpGroups[emp.id] = enrichedGrp;

        const st = (enrichedGrp.status || '').toLowerCase();
        if (st === 'late') late++;
        else present++;
        totalCheckInsDay += enrichedGrp.checkInCount || 0;
        totalCheckOutsDay += enrichedGrp.checkOutCount || 0;

        return {
          empId: emp.id,
          name: enrichedGrp.name,
          department: enrichedGrp.department,
          group: enrichedGrp,
          status: enrichedGrp.status || 'Present',
          statusType: st === 'late' ? 'late' : 'present'
        };
      } else if (leave) {
        onLeave++;
        return {
          empId: emp.id,
          name: emp.name,
          department: emp.department || 'General',
          status: 'On Leave',
          statusType: 'leave',
          notes: leave.reason || 'Approved Leave'
        };
      } else {
        if (!isWeekend && isPastOrToday) {
          absent++;
        }
        return {
          empId: emp.id,
          name: emp.name,
          department: emp.department || 'General',
          status: isWeekend ? 'Non-Working' : (isPastOrToday ? 'Absent' : 'Pending'),
          statusType: isWeekend ? 'weekend' : (isPastOrToday ? 'absent' : 'pending')
        };
      }
    });

    const elTot = document.getElementById('attTotalCount');
    const elP = document.getElementById('attPresentCount');
    const elL = document.getElementById('attLateCount');
    const elLev = document.getElementById('attLeaveCount');
    const elA = document.getElementById('attAbsentCount');
    const elSess = document.getElementById('attSessionsCount');

    if (elTot) elTot.textContent = totalEmployees;
    if (elP) elP.textContent = present;
    if (elL) elL.textContent = late;
    if (elLev) elLev.textContent = onLeave;
    if (elA) elA.textContent = absent;
    if (elSess) elSess.textContent = `${totalCheckInsDay} In · ${totalCheckOutsDay} Out`;

    tbody.innerHTML = fullStaffRows.map(r => {
      const safeName = (r.name || r.empId || '').replace(/'/g, "\\'");

      if (r.statusType === 'leave') {
        return `
          <tr>
            <td>
              <div style="font-weight: 700; color: #1F2937; font-size: 0.95rem;">${escapeHtml(r.name)}</div>
              <div style="font-size: 0.78rem; color: #6B7280; margin-top: 2px;">ID: ${escapeHtml(r.empId)}</div>
            </td>
            <td><span class="badge" style="background:#F3F4F6; color:#374151; font-weight: 500;">${escapeHtml(r.department)}</span></td>
            <td><span style="color:#9CA3AF; font-size:0.8rem;">—</span></td>
            <td colspan="2"><span style="color:#2563EB; font-weight:600;">Approved Leave</span> — ${escapeHtml(r.notes || 'Personal Leave')}</td>
            <td colspan="2"><span style="color:#6B7280; font-size:0.85rem;">Excused Absence</span></td>
            <td><strong>—</strong></td>
            <td><span class="badge badge-leave">On Leave</span></td>
          </tr>
        `;
      }

      if (r.statusType === 'absent' || r.statusType === 'pending' || r.statusType === 'weekend') {
        const badgeClass = r.statusType === 'weekend' ? 'badge-secondary' : (r.statusType === 'absent' ? 'badge-absent' : 'badge-pending');
        return `
          <tr>
            <td>
              <div style="font-weight: 700; color: #1F2937; font-size: 0.95rem;">${escapeHtml(r.name)}</div>
              <div style="font-size: 0.78rem; color: #6B7280; margin-top: 2px;">ID: ${escapeHtml(r.empId)}</div>
            </td>
            <td><span class="badge" style="background:#F3F4F6; color:#374151; font-weight: 500;">${escapeHtml(r.department)}</span></td>
            <td><span style="color:#9CA3AF; font-size:0.8rem;">0 In · 0 Out</span></td>
            <td colspan="2"><span style="color:#9CA3AF;">Not checked in</span></td>
            <td colspan="2"><span style="color:#9CA3AF;">--:--</span></td>
            <td><strong>—</strong></td>
            <td><span class="badge ${badgeClass}">${escapeHtml(r.status)}</span></td>
          </tr>
        `;
      }

      const grp = r.group;
      const firstS = grp.firstSession || {};
      const latestS = grp.latestSession || firstS;
      const outRef = grp.latestCompleted || latestS;
      const isMulti = grp.checkInCount > 1;

      const _escJs = typeof escapeJsAttr === 'function' ? escapeJsAttr : (v) => escapeHtml(String(v ?? ''));
      const _safeImg = typeof sanitizeImageUrl === 'function' ? sanitizeImageUrl : (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '');
      const _safeCoord = typeof formatSafeCoord === 'function' ? formatSafeCoord : (v, m = 180) => { const n = Number(v); return Number.isFinite(n) && Math.abs(n) <= m ? n : null; };

      const toThumbUrl = (url) => {
        const cleanUrl = _safeImg(url);
        if (!cleanUrl) return '';
        if (cleanUrl.startsWith('data:image/')) return cleanUrl;
        const m = cleanUrl.match(/(?:\/d\/|[?&]id=)([a-zA-Z0-9_-]{10,})/);
        if (m && cleanUrl.includes('drive.google.com')) {
          return `https://drive.google.com/thumbnail?id=${m[1]}&sz=w200`;
        }
        return cleanUrl;
      };

      const renderPhotoBtn = (url, titleText, captionText, labelText) => {
        const validUrl = _safeImg(url);
        if (!validUrl) return '<span style="color:#9CA3AF; font-size:0.78rem;">—</span>';
        const thumb = toThumbUrl(validUrl);
        const safeUrl = _escJs(validUrl);
        const safeTitle = _escJs(titleText || '');
        const safeCaption = _escJs(captionText || '');
        return `<button type="button" onclick="viewAttendancePhoto('${safeUrl}', '${safeTitle}', '${safeCaption}')" style="background:#F5F3FF; border:1px solid #DDD6FE; padding:3px 8px 3px 4px; border-radius:8px; cursor:pointer; color:var(--primary); font-weight:600; font-size:0.76rem; display:inline-flex; align-items:center; gap:5px; margin-top:4px;">
            ${thumb ? `<img src="${escapeHtml(thumb)}" alt="Photo" loading="lazy" style="width:24px; height:24px; border-radius:5px; object-fit:cover; background:#E5E7EB;" onerror="this.style.display='none'">` : ''}
            <span>${escapeHtml(labelText || 'View Photo')}</span>
          </button>`;
      };

      const rawDisplayName = String(r.name || 'Staff');
      const checkInPhoto = renderPhotoBtn(firstS.checkInPhotoUrl, `${rawDisplayName} Check-In Proof`, `Session #1 checked in at ${formatTime(firstS.checkInTime)}`, isMulti ? 'Photo #1' : 'View Photo');
      const checkOutPhoto = renderPhotoBtn(outRef.checkOutPhotoUrl, `${rawDisplayName} Check-Out Proof`, `Session #${outRef.sessionNumber || 1} checked out at ${formatTime(outRef.checkOutTime)}`, isMulti ? 'Latest Out Photo' : 'View Photo');

      const formatLocMetaBadge = (cls, acc, ver, extra = {}) => {
        if (typeof formatPhase5StatusBadgeHtml === 'function') {
          return formatPhase5StatusBadgeHtml({
            statusLabel: extra.statusLabel,
            officeMatch: extra.officeMatch,
            branchName: extra.branchName,
            accuracy: acc,
            classification: cls,
            verification: ver,
            lat: extra.lat,
            lng: extra.lng,
            flags: extra.flags,
            errorMessage: extra.errorMessage
          });
        }
        if (!cls && !ver) return '';
        const isOk = cls === 'GPS_VERIFIED' && (!ver || ver === 'Verified');
        const isFlag = ver && String(ver).startsWith('Flagged');
        const bg = isFlag ? '#FEE2E2' : (isOk ? '#DCFCE7' : '#FEF3C7');
        const fg = isFlag ? '#991B1B' : (isOk ? '#166534' : '#92400E');
        const accStr = (acc !== undefined && acc !== null && acc !== '') ? ` ±${Math.round(Number(acc))}m` : '';
        const label = ver ? `${ver}${accStr}` : `${cls}${accStr}`;
        return `<div style="margin-top:2px;"><span style="display:inline-block;padding:1px 6px;border-radius:4px;font-size:0.7rem;font-weight:600;background:${bg};color:${fg};">${escapeHtml(label)}</span></div>`;
      };

      const inExtra = {
        statusLabel: firstS.checkInStatusLabel,
        officeMatch: firstS.checkInOfficeMatch,
        branchName: firstS.checkInBranchName,
        lat: firstS.checkInLat,
        lng: firstS.checkInLng,
        flags: firstS.checkInFlags,
        errorMessage: firstS.checkInErrorMessage
      };
      const outExtra = {
        statusLabel: outRef.checkOutStatusLabel,
        officeMatch: outRef.checkOutOfficeMatch,
        branchName: outRef.checkOutBranchName,
        lat: outRef.checkOutLat,
        lng: outRef.checkOutLng,
        flags: outRef.checkOutFlags,
        errorMessage: outRef.checkOutErrorMessage
      };

      const safeInAddr = (typeof sanitizeLegacyLocationAddress === 'function')
        ? sanitizeLegacyLocationAddress(firstS.checkInAddress, { ...inExtra, classification: firstS.checkInClassification, accuracy: firstS.checkInAccuracy, verification: firstS.checkInVerification })
        : (firstS.checkInAddress || 'Coordinates logged');
      const safeOutAddr = (typeof sanitizeLegacyLocationAddress === 'function')
        ? sanitizeLegacyLocationAddress(outRef.checkOutAddress, { ...outExtra, classification: outRef.checkOutClassification, accuracy: outRef.checkOutAccuracy, verification: outRef.checkOutVerification })
        : (outRef.checkOutAddress || 'Coordinates logged');

      const adminInLat = _safeCoord(firstS.checkInLat, 90);
      const adminInLng = _safeCoord(firstS.checkInLng, 180);
      const checkInLoc = (adminInLat !== null && adminInLng !== null)
        ? `<div>
            <div style="font-size:0.82rem; color:#374151;">${escapeHtml(safeInAddr)}</div>
            <a href="https://www.openstreetmap.org/?mlat=${adminInLat}&mlon=${adminInLng}#map=17/${adminInLat}/${adminInLng}" target="_blank" rel="noopener noreferrer" class="loc-badge ui-icon-inline">
              ${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 12) : ''} Map (${adminInLat.toFixed(4)}, ${adminInLng.toFixed(4)})
            </a>
            ${formatLocMetaBadge(firstS.checkInClassification, firstS.checkInAccuracy, firstS.checkInVerification, inExtra)}
          </div>`
        : (firstS.checkInTime
            ? `<span style="font-size:0.82rem; color:#374151;">${escapeHtml(safeInAddr)}</span>${formatLocMetaBadge(firstS.checkInClassification, firstS.checkInAccuracy, firstS.checkInVerification, inExtra)}`
            : '<span style="font-size:0.82rem; color:#9CA3AF;">—</span>');

      const adminOutLat = _safeCoord(outRef.checkOutLat, 90);
      const adminOutLng = _safeCoord(outRef.checkOutLng, 180);
      const checkOutLoc = (adminOutLat !== null && adminOutLng !== null)
        ? `<div>
            <div style="font-size:0.82rem; color:#374151;">${escapeHtml(safeOutAddr)}</div>
            <a href="https://www.openstreetmap.org/?mlat=${adminOutLat}&mlon=${adminOutLng}#map=17/${adminOutLat}/${adminOutLng}" target="_blank" rel="noopener noreferrer" class="loc-badge ui-icon-inline">
              ${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 12) : ''} Map (${adminOutLat.toFixed(4)}, ${adminOutLng.toFixed(4)})
            </a>
            ${formatLocMetaBadge(outRef.checkOutClassification, outRef.checkOutAccuracy, outRef.checkOutVerification, outExtra)}
          </div>`
        : (outRef.checkOutTime
            ? `<span style="font-size:0.82rem; color:#374151;">${escapeHtml(safeOutAddr)}</span>${formatLocMetaBadge(outRef.checkOutClassification, outRef.checkOutAccuracy, outRef.checkOutVerification, outExtra)}`
            : '<span style="font-size:0.82rem; color:#9CA3AF;">—</span>');

      const sessionCellHtml = (typeof renderSessionCountCellHtml === 'function')
        ? renderSessionCountCellHtml(grp, r.empId, 'viewAdminStaffSessions')
        : `${grp.checkInCount} In · ${grp.checkOutCount} Out`;

      const checkInTimesHtml = (typeof renderInlineSessionTimesHtml === 'function')
        ? renderInlineSessionTimesHtml(grp.sessions, 'checkInTime', r.empId, 'viewAdminStaffSessions')
        : `<div>${formatTime(firstS.checkInTime)}</div>`;

      const checkOutTimesHtml = (typeof renderInlineSessionTimesHtml === 'function')
        ? renderInlineSessionTimesHtml(grp.sessions, 'checkOutTime', r.empId, 'viewAdminStaffSessions')
        : `<div>${formatTime(outRef.checkOutTime)}</div>`;

      const hoursSub = isMulti
        ? `<div class="att-hours-sub">${grp.checkOutCount}/${grp.checkInCount} completed</div>`
        : '';

      return `
        <tr>
          <td>
            <div style="font-weight: 700; color: #1F2937; font-size: 0.95rem;">${escapeHtml(r.name)}</div>
            <div style="font-size: 0.78rem; color: #6B7280; margin-top: 2px;">ID: ${escapeHtml(r.empId)}</div>
          </td>
          <td><span class="badge" style="background:#F3F4F6; color:#374151; font-weight: 500;">${escapeHtml(r.department)}</span></td>
          <td>${sessionCellHtml}</td>
          <td>
            ${checkInTimesHtml}
            ${checkInPhoto}
          </td>
          <td>${checkInLoc}</td>
          <td>
            ${checkOutTimesHtml}
            ${checkOutPhoto}
          </td>
          <td>${checkOutLoc}</td>
          <td>
            <strong style="font-variant-numeric:tabular-nums;">${escapeHtml(grp.totalHoursFormatted || '—')}</strong>
            ${hoursSub}
          </td>
          <td><span class="badge ${getStatusBadgeClass(grp.status)}">${escapeHtml(grp.status || 'Present')}</span></td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error('Error fetching admin attendance:', err);
    tbody.innerHTML = '<tr><td colspan="9" class="text-center text-danger" style="padding:2rem;">Failed to load attendance logs.</td></tr>';
  }
}

// ─────────────────────────────────────────────────────────────
// 4. Attendance Ratios for All Students / Employees
// ─────────────────────────────────────────────────────────────
let allRatiosList = [];

async function initRatiosPage() {
  const session = checkAdmin();
  if (!session) return;

  const headerUserEl = document.getElementById('headerUserName');
  if (headerUserEl) headerUserEl.textContent = session.userName || 'Admin';

  const now = new Date();
  const monthEl = document.getElementById('ratioMonthSelect') || document.getElementById('filterMonth');
  const yearEl = document.getElementById('ratioYearSelect') || document.getElementById('filterYear');
  if (monthEl) monthEl.value = String(now.getMonth() + 1);
  if (yearEl) {
    const curYr = String(now.getFullYear());
    if (!Array.from(yearEl.options || []).some(o => o.value === curYr)) {
      const opt = document.createElement('option');
      opt.value = curYr;
      opt.textContent = curYr;
      yearEl.appendChild(opt);
    }
    yearEl.value = curYr;
  }

  await loadAllRatios();
}

async function loadAllRatios() {
  const monthEl = document.getElementById('ratioMonthSelect') || document.getElementById('filterMonth');
  const yearEl = document.getElementById('ratioYearSelect') || document.getElementById('filterYear');
  const now = new Date();
  const month = parseInt(monthEl ? monthEl.value : (now.getMonth() + 1), 10);
  const year = parseInt(yearEl ? yearEl.value : now.getFullYear(), 10);
  const tbody = document.getElementById('ratiosTableBody');

  if (!tbody) return;
  tbody.innerHTML = `<tr><td colspan="7" class="text-center" style="padding: 2rem; color: var(--text-gray);"><span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon('loader', 15) : ''} Calculating attendance ratios...</span></td></tr>`;

  try {
    const res = await getAttendanceRatios(month, year);
    if (res && res.success && res.data) {
      allRatiosList = Array.isArray(res.data) ? res.data : (res.data.ratios || []);
      if (typeof renderTeamScopeBanner === 'function') {
        renderTeamScopeBanner('.main-content', {
          teamSize: Math.max(0, allRatiosList.length - 1),
          contextLabel: 'monthly attendance ratios'
        });
      }
      renderRatiosTable(allRatiosList);
    } else {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted" style="padding:2rem;">No ratio data available for this month.</td></tr>';
    }
  } catch (err) {
    console.error('Error fetching ratios:', err);
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-danger" style="padding:2rem;">Failed to load attendance ratios.</td></tr>';
  }
}

function renderRatiosTable(ratios) {
  const tbody = document.getElementById('ratiosTableBody');
  if (!tbody) return;

  if (!ratios || ratios.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted" style="padding:2rem;">No data available.</td></tr>';
    return;
  }

  // Summary figures (when summary cards exist)
  const percentages = ratios.map(r => Number(r.ratio) || 0);
  const avg = Math.round(percentages.reduce((a, b) => a + b, 0) / (percentages.length || 1));
  const highest = Math.max(...percentages);
  const lowest = Math.min(...percentages);

  const avgEl = document.getElementById('avgRatioDisplay');
  const highEl = document.getElementById('highRatioDisplay');
  const lowEl = document.getElementById('lowRatioDisplay');
  if (avgEl) avgEl.textContent = `${avg}%`;
  if (highEl) highEl.textContent = `${highest}%`;
  if (lowEl) lowEl.textContent = `${lowest}%`;

  tbody.innerHTML = ratios.map(r => {
    const pct = Math.min(100, Math.max(0, Number(r.ratio) || 0));
    let barColor = '#10B981'; // Green (>=90%)
    if (pct < 75) barColor = '#EF4444'; // Red (<75%)
    else if (pct < 90) barColor = '#F59E0B'; // Yellow (75-89%)

    return `
      <tr>
        <td><span style="font-weight: 600; color: #6B7280; font-size: 0.85rem;">${escapeHtml(r.empId || '—')}</span></td>
        <td><strong>${escapeHtml(r.name || r.empId || '—')}</strong></td>
        <td>${escapeHtml(r.department || 'General')}</td>
        <td>${r.workingDays || 0}</td>
        <td>${r.present || 0}</td>
        <td>${r.late || 0}</td>
        <td style="min-width: 180px;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <div style="flex: 1; height: 10px; background: #E5E7EB; border-radius: 5px; overflow: hidden;">
              <div style="width: ${pct}%; height: 100%; background: ${barColor};"></div>
            </div>
            <span style="font-weight: 700; font-size: 0.85rem; width: 45px; text-align: right; color: ${barColor};">${pct}%</span>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// ─────────────────────────────────────────────────────────────
// 5. Leave Request Management (Personal Submissions + Supervisor Review)
// ─────────────────────────────────────────────────────────────
let allLeavesList = [];
let myStaffLeavesList = [];
let currentFilterTab = 'pending';
let currentLeavesMainTab = 'my';

async function initLeavesPage() {
  const session = checkAdmin();
  if (!session) return;

  const headerUserEl = document.getElementById('headerUserName');
  if (headerUserEl) headerUserEl.textContent = session.userName || 'Admin';

  const isSuperAdmin = (session.userId === 'EMP001') || (session.userRole || '').toLowerCase() === 'superadmin';
  const myPerms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
  const canReview = isSuperAdmin || myPerms.includes('leave_applications');

  const revBtn = document.getElementById('tabBtnReviewLeaves');
  if (revBtn && !canReview) {
    revBtn.style.display = 'none';
  }

  // Set min date to today for leave request
  const dateInput = document.getElementById('staffLeaveDate');
  if (dateInput) {
    dateInput.min = new Date().toISOString().split('T')[0];
  }

  // Restore active daily rate-limit banner if already reached today
  const staffLeaveForm = document.getElementById('staffLeaveForm');
  const staffLeaveBtn = document.getElementById('staffLeaveSubmitBtn');
  if (staffLeaveForm && typeof getClientFormRateLimitLock === 'function' && typeof renderFormRateLimitBanner === 'function') {
    const existingLeaveLock = getClientFormRateLimitLock('submitLeave', session.userId);
    if (existingLeaveLock) {
      renderFormRateLimitBanner(staffLeaveForm, existingLeaveLock, staffLeaveBtn);
      if (typeof syncFormRateLimitLock === 'function') {
        syncFormRateLimitLock('submitLeave', session.userId, staffLeaveForm, staffLeaveBtn);
      }
    }
  }

  // Determine starting tab
  const urlParams = new URLSearchParams(window.location.search);
  const paramTab = urlParams.get('tab');
  if (paramTab === 'review' && canReview) {
    switchLeavesTab('review');
  } else {
    switchLeavesTab('my');
  }
}

function switchLeavesTab(tab) {
  currentLeavesMainTab = tab;
  const mySection = document.getElementById('myLeavesSection');
  const reviewSection = document.getElementById('reviewLeavesSection');
  const myBtn = document.getElementById('tabBtnMyLeaves');
  const revBtn = document.getElementById('tabBtnReviewLeaves');
  const titleEl = document.getElementById('leavesPageTitle');

  if (tab === 'my') {
    if (mySection) mySection.style.display = 'block';
    if (reviewSection) reviewSection.style.display = 'none';
    if (myBtn) myBtn.classList.add('active');
    if (revBtn) revBtn.classList.remove('active');
    if (titleEl && !window.__REACT_ROUTER_SIDEBAR_ACTIVE__) titleEl.textContent = 'My Leave Requests';
    loadMyStaffLeaves();
  } else {
    if (mySection) mySection.style.display = 'none';
    if (reviewSection) reviewSection.style.display = 'block';
    if (myBtn) myBtn.classList.remove('active');
    if (revBtn) revBtn.classList.add('active');
    if (titleEl && !window.__REACT_ROUTER_SIDEBAR_ACTIVE__) titleEl.textContent = 'Review Staff Leave Applications';
    loadAllLeaves();
  }

  // Synchronize URL and update active highlight in sidebar
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin/leaves')) {
    const currentTab = new URLSearchParams(window.location.search).get('tab');
    if (currentTab !== tab) {
      if (typeof window.__reactRouterNavigate === 'function') {
        window.__reactRouterNavigate(`/admin/leaves?tab=${tab}`, { replace: true });
      } else if (window.history && window.history.replaceState) {
        try {
          const url = new URL(window.location);
          url.searchParams.set('tab', tab);
          window.history.replaceState({}, '', url);
        } catch (e) {}
      }
    }
  }
  if (typeof buildAdminSidebar === 'function') {
    buildAdminSidebar('leaves');
  }
}

async function loadMyStaffLeaves() {
  const session = getSession();
  if (!session) return;

  const tbody = document.getElementById('myLeavesTableBody');
  if (!tbody) return;

  try {
    const res = await getLeaves(session.userId);
    const leaves = (res && res.success && res.data)
      ? (Array.isArray(res.data) ? res.data : (res.data.leaves || []))
      : [];
    myStaffLeavesList = leaves;

    if (leaves.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted" style="padding:2rem;">You have not submitted any leave requests yet.</td></tr>';
      return;
    }

    tbody.innerHTML = leaves.map(l => {
      let badgeClass = 'badge-pending';
      const st = (l.status || 'Pending').toLowerCase();
      if (st === 'approved') badgeClass = 'badge-present';
      if (st === 'rejected') badgeClass = 'badge-absent';

      return `
        <tr>
          <td><strong>${formatDate(l.date)}</strong></td>
          <td>${escapeHtml(l.reason || '-')}</td>
          <td style="color:var(--text-gray); font-size:0.85rem;">${formatDate(l.requestedAt || l.date)}</td>
          <td><span class="badge ${badgeClass}">${escapeHtml(l.status || 'Pending')}</span></td>
          <td style="color:${l.adminNotes ? 'var(--text-black)' : 'var(--text-gray)'}; font-size:0.88rem;">
            ${escapeHtml(l.adminNotes || '—')}
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error('Error fetching personal leaves:', err);
    tbody.innerHTML = '<tr><td colspan="5" class="text-center text-danger" style="padding:2rem;">Failed to load your leave requests.</td></tr>';
  }
}

async function handleStaffSubmitLeave(e) {
  if (e) e.preventDefault();
  const session = getSession();
  if (!session) return;

  const staffForm = document.getElementById('staffLeaveForm');
  const dateInput = document.getElementById('staffLeaveDate');
  const reasonInput = document.getElementById('staffLeaveReason');
  const submitBtn = document.getElementById('staffLeaveSubmitBtn');

  if (!dateInput || !reasonInput) return;
  const dateVal = dateInput.value;
  const reasonVal = reasonInput.value.trim();

  if (!dateVal || !reasonVal) {
    showToast('Please specify both the leave date and reason.', 'warning');
    return;
  }

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting...';
  }

  try {
    const res = await submitLeave(session.userId, dateVal, reasonVal);
    if (res && res.success) {
      if (staffForm && typeof clearFormRateLimitBanner === 'function') {
        clearFormRateLimitBanner(staffForm, submitBtn);
      }
      showToast('Leave request submitted successfully!', 'success');
      reasonInput.value = '';
      dateInput.value = '';
      await loadMyStaffLeaves();
    } else {
      if (typeof isRateLimitResponse === 'function' && isRateLimitResponse(res)) {
        const meta = typeof extractRateLimitMeta === 'function' ? extractRateLimitMeta(res, 'submitLeave') : null;
        if (meta) {
          if (meta.scope !== 'burst' && typeof saveClientFormRateLimitLock === 'function') {
            saveClientFormRateLimitLock('submitLeave', session.userId, meta);
          }
          if (staffForm && typeof renderFormRateLimitBanner === 'function') {
            renderFormRateLimitBanner(staffForm, meta, submitBtn);
          }
        }
      }
      showToast((res && res.message) || 'Failed to submit leave application.', 'error');
    }
  } catch (err) {
    console.error('Error submitting leave:', err);
    showToast('Error: ' + err.message, 'error');
  } finally {
    if (submitBtn) {
      submitBtn.textContent = 'Submit Leave Application';
      submitBtn.disabled = false;
    }
  }
}

async function loadAllLeaves() {
  const tbody = document.getElementById('leavesAdminTableBody');
  if (!tbody) return;

  try {
    const res = await getAllLeaves();
    if (res.success && res.data) {
      allLeavesList = Array.isArray(res.data) ? res.data : (res.data.leaves || []);
      if (typeof renderTeamScopeBanner === 'function') {
        renderTeamScopeBanner('#reviewLeavesSection', {
          contextLabel: 'team leave applications'
        });
      }
      filterLeavesByTab(currentFilterTab);
    } else {
      tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted" style="padding:2rem;">No leave requests found.</td></tr>';
    }
  } catch (err) {
    console.error('Error fetching leaves:', err);
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-danger" style="padding:2rem;">Failed to load leave requests.</td></tr>';
  }
}

function filterLeavesByTab(tab) {
  currentFilterTab = tab;

  // Update tab buttons active state
  document.querySelectorAll('.sub-filter-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });

  const filtered = tab === 'all'
    ? allLeavesList
    : allLeavesList.filter(l => (l.status || 'Pending').toLowerCase() === tab.toLowerCase());

  renderLeavesAdminTable(filtered);
}

function renderLeavesAdminTable(leaves) {
  const tbody = document.getElementById('leavesAdminTableBody');
  if (!tbody) return;

  if (!leaves || leaves.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted" style="padding:2rem;">No leave requests in this category.</td></tr>';
    return;
  }

  const session = (typeof getSession === 'function') ? getSession() : null;
  const isTeamScoped = (typeof isTeamScopedUser === 'function') && isTeamScopedUser(session);
  const myEmpId = String(session?.userId || '').trim().toUpperCase();

  tbody.innerHTML = leaves.map(l => {
    const st = (l.status || 'Pending').toLowerCase();
    const isPending = st === 'pending';
    let badgeClass = 'badge-pending';
    if (st === 'approved') badgeClass = 'badge-present';
    if (st === 'rejected') badgeClass = 'badge-absent';

    const empName = l.employeeName || l.name || l.empId || 'Unknown Staff';
    const reqId = l.requestId || l.leaveId || '';
    const isOwnLeave = myEmpId && String(l.empId || '').trim().toUpperCase() === myEmpId;

    let actionCellHtml = '<span style="color:var(--text-gray); font-size:0.85rem;">Processed</span>';
    if (isPending) {
      if (isTeamScoped && isOwnLeave) {
        actionCellHtml = '<span style="color:#6B7280; font-size:0.79rem; font-weight:600;">Requires Admin review</span>';
      } else {
        actionCellHtml = `
          <button class="btn btn-success btn-sm" onclick="promptLeaveDecision('${escapeHtml(reqId)}', 'Approved')" style="margin-right: 4px;">Approve</button>
          <button class="btn btn-danger btn-sm" onclick="promptLeaveDecision('${escapeHtml(reqId)}', 'Rejected')">Reject</button>
        `;
      }
    }

    return `
      <tr>
        <td>
          <div style="font-weight: 700; color: #1F2937; font-size: 0.95rem;">${escapeHtml(empName)}</div>
          <div style="font-size: 0.8rem; color: #6B7280; margin-top: 2px;">ID: ${escapeHtml(l.empId || '')}</div>
        </td>
        <td>${formatDate(l.date)}</td>
        <td>${escapeHtml(l.reason || '-')}</td>
        <td><span class="badge ${badgeClass}">${escapeHtml(l.status || 'Pending')}</span></td>
        <td>${escapeHtml(l.adminNotes || '-')}</td>
        <td>${actionCellHtml}</td>
      </tr>
    `;
  }).join('');
}

async function promptLeaveDecision(requestId, status) {
  const session = (typeof getSession === 'function') ? getSession() : null;
  if (typeof isTeamScopedUser === 'function' && isTeamScopedUser(session)) {
    const targetLeave = (allLeavesList || []).find(l => (l.requestId || l.leaveId) === requestId);
    const myEmpId = String(session?.userId || '').trim().toUpperCase();
    if (targetLeave && myEmpId && String(targetLeave.empId || '').trim().toUpperCase() === myEmpId) {
      showToast('You cannot approve or reject your own leave application. An Administrator must review it.', 'warning');
      return;
    }
  }

  const notes = prompt(`Optional remarks / notes for ${status}:`) || '';
  try {
    const res = await updateLeave(requestId, status, notes);
    if (res && res.success) {
      showToast(`Leave request ${status} successfully!`, 'success');
      await loadAllLeaves();
    } else {
      showToast((res && res.message) || 'Failed to update leave request.', 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}




// ─────────────────────────────────────────────────────────────
// 5.5 Personal Profile Page Logic (My Profile for Everyone)
// ─────────────────────────────────────────────────────────────
function togglePasswordVisibility(fieldId) {
  const input = document.getElementById(fieldId);
  if (!input) return;
  input.type = input.type === 'password' ? 'text' : 'password';
}
window.togglePasswordVisibility = togglePasswordVisibility;

async function initProfilePage() {
  const session = checkAdmin();
  if (!session) return;

  const headerUserEl = document.getElementById('headerUserName');
  if (headerUserEl) headerUserEl.textContent = session.userName || 'User';

  function renderPersonalProfile(u) {
    if (!u) return;
    const displayName = u.name || session.userName || 'User';
    const displayEmail = u.email || session.userEmail || '—';
    const displayDept = u.department || session.userDept || 'General';
    const displayRole = u.role || session.userRole || 'Staff';
    const displayBranch = u.branch || 'Main Campus';
    const displayPhone = u.phone || '—';
    const displayStatus = (u.status || 'active').toLowerCase() === 'active';
    const myTier = getRoleTier(displayRole);
    const tierName = displayRole.replace(/[-_]/g, ' ').toUpperCase();

    const avatarEl = document.getElementById('myProfileAvatar');
    if (avatarEl) {
      avatarEl.textContent = displayName.charAt(0).toUpperCase();
    }

    const nameEl = document.getElementById('myProfileDisplayName');
    if (nameEl) nameEl.textContent = displayName;

    const roleBadgeEl = document.getElementById('myProfileRoleBadge');
    if (roleBadgeEl) {
      roleBadgeEl.textContent = `${tierName} (Tier ${myTier})`;
      roleBadgeEl.style.background = '#F5F3FF';
      roleBadgeEl.style.color = '#5B21B6';
      roleBadgeEl.style.borderColor = '#DDD6FE';
    }

    const emailEl = document.getElementById('myProfileDisplayEmail');
    if (emailEl) emailEl.textContent = displayEmail;

    const empIdEl = document.getElementById('myProfileEmpId');
    if (empIdEl) empIdEl.textContent = u.id || session.userId || '--';

    const deptEl = document.getElementById('myProfileDepartment');
    if (deptEl) deptEl.textContent = displayDept;

    const branchEl = document.getElementById('myProfileBranch');
    if (branchEl) branchEl.textContent = displayBranch;

    const phoneEl = document.getElementById('myProfilePhone');
    if (phoneEl) phoneEl.textContent = displayPhone;

    const statusEl = document.getElementById('myProfileAccountStatus');
    if (statusEl) {
      statusEl.className = displayStatus ? 'badge badge-present' : 'badge badge-danger';
      statusEl.textContent = displayStatus ? 'ACTIVE' : 'INACTIVE';
    }
  }

  // 1. Immediate render with authenticated session credentials
  renderPersonalProfile({
    id: session.userId,
    name: session.userName,
    email: session.userEmail,
    role: session.userRole,
    department: session.userDept,
    branch: 'Main Campus',
    status: 'active'
  });

  // 2. Fetch fresh profile from API
  try {
    const profRes = await getProfile(session.userId);
    if (profRes && profRes.success && profRes.data) {
      renderPersonalProfile(profRes.data);
    }
  } catch (err) {
    console.warn('Could not refresh personal profile from API:', err);
  }

  // 3. Setup password change form handler
  const pwForm = document.getElementById('changePasswordForm');
  if (pwForm) {
    const initSaveBtn = document.getElementById('savePasswordBtn');
    if (typeof getClientFormRateLimitLock === 'function' && typeof renderFormRateLimitBanner === 'function') {
      const existingPwLock = getClientFormRateLimitLock('changePassword', session.userId);
      if (existingPwLock) {
        renderFormRateLimitBanner(pwForm, existingPwLock, initSaveBtn);
        if (typeof syncFormRateLimitLock === 'function') {
          syncFormRateLimitLock('changePassword', session.userId, pwForm, initSaveBtn);
        }
      }
    }

    pwForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = document.getElementById('savePasswordBtn');

      const currentPassword = document.getElementById('currentPassword').value;
      const newPassword = document.getElementById('newPassword').value;
      const confirmPassword = document.getElementById('confirmPassword').value;

      if (!newPassword || newPassword.length < 6) {
        showToast('New password must be at least 6 characters long.', 'error');
        return;
      }

      if (newPassword !== confirmPassword) {
        showToast('New passwords do not match. Please verify.', 'error');
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Updating...';
      }

      try {
        const res = await changePassword(session.userId, currentPassword, newPassword);
        if (res && res.success) {
          if (typeof clearFormRateLimitBanner === 'function') {
            clearFormRateLimitBanner(pwForm, submitBtn);
          }
          showToast('Password updated successfully! Keep it secure.', 'success');
          pwForm.reset();
        } else {
          if (typeof isRateLimitResponse === 'function' && isRateLimitResponse(res)) {
            const meta = typeof extractRateLimitMeta === 'function' ? extractRateLimitMeta(res, 'changePassword') : null;
            if (meta) {
              if (meta.scope !== 'burst' && typeof saveClientFormRateLimitLock === 'function') {
                saveClientFormRateLimitLock('changePassword', session.userId, meta);
              }
              if (typeof renderFormRateLimitBanner === 'function') {
                renderFormRateLimitBanner(pwForm, meta, submitBtn);
              }
            }
          }
          showToast((res && res.message) || 'Failed to update password. Please check your current password.', 'error');
        }
      } catch (err) {
        showToast('Error changing password: ' + err.message, 'error');
      } finally {
        if (submitBtn) {
          submitBtn.textContent = 'Update Password';
          submitBtn.disabled = false;
        }
      }
    });
  }
}
window.initAdminProfilePage = initProfilePage;

// ─────────────────────────────────────────────────────────────
// 6. Settings Page Logic (Profile, Password Change for All, Company Config)
// ─────────────────────────────────────────────────────────────
async function initSettingsPage() {
  const session = checkAdmin();
  if (!session) return;

  const headerUserEl = document.getElementById('headerUserName');
  if (headerUserEl) headerUserEl.textContent = session.userName || 'Admin';

  // 1. Populate Profile Information
  function renderSettingsProfile(u) {
    if (!u) return;
    const displayName = u.name || session.userName || 'User';
    const displayEmail = u.email || session.userEmail || '—';
    const displayDept = u.department || session.userDept || 'General';
    const displayRole = u.role || session.userRole || 'Staff';
    const displayBranch = u.branch || 'Main Campus';
    const displayStatus = (u.status || 'active').toLowerCase() === 'active';
    const myTier = getRoleTier(displayRole);
    const tierName = displayRole.replace(/[-_]/g, ' ').toUpperCase();

    const avatarEl = document.getElementById('profileAvatar');
    if (avatarEl) {
      avatarEl.textContent = displayName.charAt(0).toUpperCase();
    }

    const nameEl = document.getElementById('profileFullName');
    if (nameEl) nameEl.textContent = displayName;

    const roleBadgeEl = document.getElementById('profileRoleBadge');
    if (roleBadgeEl) {
      roleBadgeEl.textContent = `${tierName} (Tier ${myTier})`;
      roleBadgeEl.style.background = '#F5F3FF';
      roleBadgeEl.style.color = '#5B21B6';
      roleBadgeEl.style.borderColor = '#DDD6FE';
    }

    const emailEl = document.getElementById('profileEmail');
    if (emailEl) emailEl.textContent = displayEmail;

    const empIdEl = document.getElementById('profileEmpId');
    if (empIdEl) empIdEl.textContent = u.id || session.userId || '--';

    const deptEl = document.getElementById('profileDept');
    if (deptEl) deptEl.textContent = displayDept;

    const branchEl = document.getElementById('profileBranch');
    if (branchEl) branchEl.textContent = displayBranch;

    const statusEl = document.getElementById('profileStatus');
    if (statusEl) {
      statusEl.className = displayStatus ? 'badge badge-present' : 'badge badge-danger';
      statusEl.textContent = displayStatus ? 'Active' : 'Inactive';
    }

    const isSuperAdmin = (session.userId === 'EMP001') || (session.userRole || '').toLowerCase() === 'superadmin';
    const renameNoticeEl = document.getElementById('superAdminRenameNotice');
    if (renameNoticeEl && isSuperAdmin) {
      renameNoticeEl.innerHTML = `<span style="display:inline-flex;align-items:center;color:#7C3AED;">${typeof lucideIcon === 'function' ? lucideIcon('crown', 16) : ''}</span> <span>You are the Super Administrator with master privileges to edit any member names in <strong><a href="/admin/users" style="color:#7C3AED; text-decoration:underline;">User Management</a></strong>.</span>`;
    }
  }

  // Render immediately with authenticated session details
  renderSettingsProfile({
    id: session.userId,
    name: session.userName,
    email: session.userEmail,
    role: session.userRole,
    department: session.userDept || 'Management',
    branch: 'Main Campus',
    status: 'active'
  });

  // Then fetch fresh live profile from backend to ensure 100% database accuracy
  if (typeof getProfile === 'function') {
    getProfile(session.userId).then(res => {
      if (res && res.success && res.data) {
        renderSettingsProfile(res.data);
        if (res.data.name) {
          sessionStorage.setItem('userName', res.data.name);
          localStorage.setItem('userName', res.data.name);
          if (headerUserEl) headerUserEl.textContent = res.data.name;
        }
        if (res.data.email) {
          sessionStorage.setItem('userEmail', res.data.email);
          localStorage.setItem('userEmail', res.data.email);
        }
        try {
          const emps = JSON.parse(localStorage.getItem('techy_employees') || '[]');
          const idx = emps.findIndex(e => e.id === res.data.id);
          if (idx !== -1) emps[idx] = { ...emps[idx], ...res.data };
          else emps.push(res.data);
          localStorage.setItem('techy_employees', JSON.stringify(emps));
        } catch (e) {}
      }
    }).catch(e => console.warn('Could not refresh live profile:', e));
  }

  // Also refresh employees cache from live backend
  if (typeof getEmployees === 'function') {
    getEmployees().catch(() => {});
  }

  // 2. Wire Password Change Form (Available to Everyone)
  const pwForm = document.getElementById('changePasswordForm');
  if (pwForm) {
    const initUpdateBtn = document.getElementById('btnUpdatePassword');
    if (typeof getClientFormRateLimitLock === 'function' && typeof renderFormRateLimitBanner === 'function') {
      const existingPwLock = getClientFormRateLimitLock('changePassword', session.userId);
      if (existingPwLock) {
        renderFormRateLimitBanner(pwForm, existingPwLock, initUpdateBtn);
        if (typeof syncFormRateLimitLock === 'function') {
          syncFormRateLimitLock('changePassword', session.userId, pwForm, initUpdateBtn);
        }
      }
    }

    pwForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = document.getElementById('btnUpdatePassword');

      const currentPassword = document.getElementById('currentPassword').value;
      const newPassword = document.getElementById('newPassword').value;
      const confirmPassword = document.getElementById('confirmPassword').value;

      if (!newPassword || newPassword.length < 6) {
        showToast('New password must be at least 6 characters long.', 'error');
        return;
      }

      if (newPassword !== confirmPassword) {
        showToast('New passwords do not match. Please verify.', 'error');
        return;
      }

      if (submitBtn) submitBtn.disabled = true;

      try {
        const res = await changePassword(session.userId, currentPassword, newPassword);
        if (res && res.success) {
          if (typeof clearFormRateLimitBanner === 'function') {
            clearFormRateLimitBanner(pwForm, submitBtn);
          }
          showToast('Password updated successfully! Keep it secure.', 'success');
          pwForm.reset();
        } else {
          if (typeof isRateLimitResponse === 'function' && isRateLimitResponse(res)) {
            const meta = typeof extractRateLimitMeta === 'function' ? extractRateLimitMeta(res, 'changePassword') : null;
            if (meta) {
              if (meta.scope !== 'burst' && typeof saveClientFormRateLimitLock === 'function') {
                saveClientFormRateLimitLock('changePassword', session.userId, meta);
              }
              if (typeof renderFormRateLimitBanner === 'function') {
                renderFormRateLimitBanner(pwForm, meta, submitBtn);
              }
            }
          }
          showToast((res && res.message) || 'Failed to update password. Please check your current password.', 'error');
        }
      } catch (err) {
        showToast('Error changing password: ' + err.message, 'error');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
        }
      }
    });
  }

  // 3. Office Hours & Company Configuration (Restricted to Super Admin & Admins)
  const isSuperAdmin = (session.userId === 'EMP001') || (session.userRole || '').toLowerCase() === 'superadmin';
  const myPerms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
  const canConfig = isSuperAdmin || myPerms.includes('settings') || myPerms.includes('system_configuration');

  const compCard = document.getElementById('companySettingsCard');
  if (compCard) {
    if (!canConfig) {
      compCard.style.display = 'none'; // Hidden for non-administrators
    } else {
      try {
        const res = await getSettings();
        if (res.success && res.data) {
          const s = res.data;
          const setElVal = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.value = val;
          };
          if (s.companyName) setElVal('settingCompanyName', s.companyName);
          if (s.officeStartTime) setElVal('settingOfficeStart', s.officeStartTime);
          if (s.officeEndTime) setElVal('settingOfficeEnd', s.officeEndTime);
          if (s.lateThreshold !== undefined) setElVal('settingLateThreshold', s.lateThreshold);

          if (s.remoteStartTime) setElVal('settingRemoteStart', s.remoteStartTime);
          if (s.remoteEndTime) setElVal('settingRemoteEnd', s.remoteEndTime);
          if (s.remoteLateThreshold !== undefined) setElVal('settingRemoteLateThreshold', s.remoteLateThreshold);

          if (s.hybridStartTime) setElVal('settingHybridStart', s.hybridStartTime);
          if (s.hybridEndTime) setElVal('settingHybridEnd', s.hybridEndTime);
          if (s.hybridLateThreshold !== undefined) setElVal('settingHybridLateThreshold', s.hybridLateThreshold);

          if (s.internStartTime) setElVal('settingInternStart', s.internStartTime);
          if (s.internEndTime) setElVal('settingInternEnd', s.internEndTime);
          if (s.internLateThreshold !== undefined) setElVal('settingInternLateThreshold', s.internLateThreshold);

          if (s.officeLat !== undefined) setElVal('settingOfficeLat', s.officeLat);
          if (s.officeLng !== undefined) setElVal('settingOfficeLng', s.officeLng);
          if (s.officeRadiusMeters !== undefined) setElVal('settingOfficeRadius', s.officeRadiusMeters);
          if (s.gpsGoodMeters !== undefined) setElVal('settingGpsGood', s.gpsGoodMeters);
          if (s.gpsAcceptableMeters !== undefined) setElVal('settingGpsAcceptable', s.gpsAcceptableMeters);
          if (s.gpsMaxWaitSec !== undefined) setElVal('settingGpsMaxWait', s.gpsMaxWaitSec);
          if (s.maxJumpSpeedKmh !== undefined) setElVal('settingMaxJumpSpeed', s.maxJumpSpeedKmh);
          const allowGpsEl = document.getElementById('settingAllowUnverifiedGps');
          if (allowGpsEl) {
            allowGpsEl.checked = s.allowUnverifiedGps === undefined || s.allowUnverifiedGps === ''
              ? true
              : String(s.allowUnverifiedGps).toLowerCase() === 'true';
          }
        }
      } catch (err) {
        console.error('Error loading settings:', err);
      }

      const form = document.getElementById('settingsForm');
      if (form && !form.dataset.boundSettings) {
        form.dataset.boundSettings = 'true';
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const companyName = (document.getElementById('settingCompanyName')?.value || '').trim();
          const officeStartTime = document.getElementById('settingOfficeStart')?.value || '09:00';
          const officeEndTime = document.getElementById('settingOfficeEnd')?.value || '18:00';
          const lateThreshold = parseInt(document.getElementById('settingLateThreshold')?.value || '15', 10);

          const remoteStartTime = document.getElementById('settingRemoteStart')?.value || '09:30';
          const remoteEndTime = document.getElementById('settingRemoteEnd')?.value || '18:30';
          const remoteLateThreshold = parseInt(document.getElementById('settingRemoteLateThreshold')?.value || '15', 10);

          const hybridStartTime = document.getElementById('settingHybridStart')?.value || '09:30';
          const hybridEndTime = document.getElementById('settingHybridEnd')?.value || '18:30';
          const hybridLateThreshold = parseInt(document.getElementById('settingHybridLateThreshold')?.value || '15', 10);

          const internStartTime = document.getElementById('settingInternStart')?.value || '10:00';
          const internEndTime = document.getElementById('settingInternEnd')?.value || '17:00';
          const internLateThreshold = parseInt(document.getElementById('settingInternLateThreshold')?.value || '15', 10);

          const payload = {
            companyName,
            officeStartTime,
            officeEndTime,
            lateThreshold,
            remoteStartTime,
            remoteEndTime,
            remoteLateThreshold,
            hybridStartTime,
            hybridEndTime,
            hybridLateThreshold,
            internStartTime,
            internEndTime,
            internLateThreshold
          };

          const allowUnverifiedEl = document.getElementById('settingAllowUnverifiedGps');
          if (allowUnverifiedEl) {
            payload.officeLat = document.getElementById('settingOfficeLat')?.value?.trim() || '';
            payload.officeLng = document.getElementById('settingOfficeLng')?.value?.trim() || '';
            payload.officeRadiusMeters = parseInt(document.getElementById('settingOfficeRadius')?.value || '0', 10) || 0;
            payload.gpsGoodMeters = parseInt(document.getElementById('settingGpsGood')?.value || '20', 10) || 20;
            payload.gpsAcceptableMeters = parseInt(document.getElementById('settingGpsAcceptable')?.value || '50', 10) || 50;
            payload.gpsMaxWaitSec = parseInt(document.getElementById('settingGpsMaxWait')?.value || '30', 10) || 30;
            payload.maxJumpSpeedKmh = parseInt(document.getElementById('settingMaxJumpSpeed')?.value || '150', 10) || 150;
            payload.allowUnverifiedGps = String(Boolean(allowUnverifiedEl.checked));
            payload.allowManualSelection = payload.allowUnverifiedGps;
          }

          const submitBtn = document.getElementById('btnSaveConfig') || form.querySelector('button[type="submit"]');
          if (submitBtn) submitBtn.disabled = true;

          try {
            const res = await updateSettings(payload);

            if (res.success) {
              showToast('Company configuration saved successfully!', 'success');
            } else {
              showToast(res.message || 'Failed to save settings.', 'error');
            }
          } catch (err) {
            showToast('Error: ' + err.message, 'error');
          } finally {
            if (submitBtn) submitBtn.disabled = false;
          }
        });
      }

      // Load Google Maps API Key status on Settings page
      loadGoogleMapsKeyStatus();
    }
  }
}

async function loadGoogleMapsKeyStatus() {
  const badge = document.getElementById('gmapsStatusBadge');
  const maskEl = document.getElementById('gmapsCurrentMask');
  const session = getSession();
  if (!badge) return;
  const cleanRole = String(session?.userRole || '').toLowerCase().replace(/[\s_-]+/g, '');
  const isAdminSession = Boolean(
    session &&
    session.userToken &&
    (String(session.userId || '').trim().toUpperCase() === 'EMP001' ||
      cleanRole === 'superadmin' ||
      cleanRole === 'admin' ||
      cleanRole === 'administrator' ||
      (typeof getRoleTier === 'function' && getRoleTier(session.userRole) <= 2))
  );
  if (!isAdminSession) {
    badge.innerHTML = '<span class="ui-icon-inline"><span class="ui-icon-dot" style="background:#9CA3AF;"></span> Free OSM Mode</span>';
    badge.style.background = '#F3F4F6';
    badge.style.color = '#4B5563';
    if (maskEl) maskEl.style.display = 'none';
    return;
  }
  try {
    const res = await fetch('/api/maps-config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.userToken}`
      },
      body: JSON.stringify({ action: 'get', token: session.userToken, empId: session.userId || '' })
    });
    if (res.ok) {
      const json = await res.json();
      if (json && json.success && json.data) {
        if (json.data.configured) {
          badge.innerHTML = '<span class="ui-icon-inline"><span class="ui-icon-dot" style="background:#10B981;"></span> Active</span>';
          badge.style.background = '#DCFCE7';
          badge.style.color = '#166534';
          if (maskEl) {
            maskEl.style.display = 'block';
            maskEl.textContent = `Saved Key: ${json.data.maskedKey}`;
          }
        } else {
          badge.innerHTML = '<span class="ui-icon-inline"><span class="ui-icon-dot" style="background:#9CA3AF;"></span> Free OSM Mode</span>';
          badge.style.background = '#F3F4F6';
          badge.style.color = '#4B5563';
          if (maskEl) maskEl.style.display = 'none';
        }
      }
    }
  } catch (_) {
    badge.innerHTML = '<span class="ui-icon-inline"><span class="ui-icon-dot" style="background:#9CA3AF;"></span> Local Mode</span>';
  }
}

async function handleSaveGoogleMapsKey() {
  const input = document.getElementById('settingGoogleMapsKey');
  const btn = document.getElementById('btnSaveGmapsKey');
  const session = getSession();
  const apiKey = (input?.value || '').trim();

  if (!session || !session.userToken) {
    showToast('Please sign in with an admin account first.', 'error');
    return;
  }

  if (btn) btn.disabled = true;
  try {
    const res = await fetch('/api/maps-config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.userToken}`
      },
      body: JSON.stringify({ action: 'save', apiKey, token: session.userToken, empId: session.userId || '' })
    });
    const json = await res.json();
    if (json && json.success) {
      showToast(json.message || 'Google Maps API key saved!', 'success');
      if (input) input.value = '';
      await loadGoogleMapsKeyStatus();
    } else {
      showToast((json && json.message) || 'Failed to save Google Maps key.', 'error');
    }
  } catch (err) {
    showToast('Server error: ' + err.message, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function handleTestGoogleMapsKey() {
  const input = document.getElementById('settingGoogleMapsKey');
  const out = document.getElementById('gmapsTestResult');
  const btn = document.getElementById('btnTestGmapsKey');
  const session = getSession();
  const apiKey = (input?.value || '').trim();

  if (!session || !session.userToken) {
    showToast('Please sign in with an admin account first.', 'error');
    return;
  }

  if (btn) { btn.disabled = true; btn.innerHTML = `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon('loader', 14) : ''} Testing...</span>`; }
  try {
    const res = await fetch('/api/maps-config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.userToken}`
      },
      body: JSON.stringify({ action: 'test', apiKey, token: session.userToken, empId: session.userId || '' })
    });
    const json = await res.json();
    if (out) {
      out.style.display = 'block';
      if (json && json.success && json.data) {
        out.style.background = '#ECFDF5';
        out.style.border = '1px solid #A7F3D0';
        out.style.color = '#065F46';
        const coordsText = (Number.isFinite(Number(json.data.lat)) && Number.isFinite(Number(json.data.lng)))
          ? `Coords: ${Number(json.data.lat).toFixed(5)}, ${Number(json.data.lng).toFixed(5)}`
          : 'Geocoding Verified';
        out.innerHTML = `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon('check-circle', 15) : ''} <strong>${escapeHtml(json.data.address || json.message || 'Verified')}</strong></span><br><span style="font-size:0.78rem;">${coordsText}</span>`;
      } else {
        out.style.background = '#FEF2F2';
        out.style.border = '1px solid #FECACA';
        out.style.color = '#991B1B';
        out.innerHTML = `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon('x-circle', 15) : ''} ${escapeHtml((json && json.message) || 'Google Maps API test failed.')}</span>`;
      }
    }
  } catch (err) {
    showToast('Test error: ' + err.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon('search', 14) : ''} Test Location API</span>`; }
  }
}

// ─────────────────────────────────────────────────────────────
// 7. Users Management Page Logic
// ─────────────────────────────────────────────────────────────
let allUsersList = [];
let allBranchesList = [];
let allRolesList = [];

const DEFAULT_ROLE_DEFINITIONS = [
  { id: 'superadmin', name: 'Super Admin', icon: 'crown', color: '#6D28D9', tier: 1 },
  { id: 'admin', name: 'Admin', icon: 'shield', color: '#6D28D9', tier: 2 },
  { id: 'teamhead', name: 'Team Head', icon: 'users', color: '#6D28D9', tier: 3 },
  { id: 'teammanager', name: 'Team Manager', icon: 'bar-chart', color: '#6D28D9', tier: 4 },
  { id: 'branchhead', name: 'Branch Head', icon: 'building', color: '#6D28D9', tier: 5 },
  { id: 'teamlead', name: 'Team Lead', icon: 'target', color: '#6D28D9', tier: 6 },
  { id: 'instructor', name: 'Instructor', icon: 'book-open', color: '#6D28D9', tier: 7 },
  { id: 'trainee', name: 'Trainee', icon: 'graduation-cap', color: '#6D28D9', tier: 8 }
];

function getActiveRoleDefinitions() {
  const rolesToUse = (typeof allRolesList !== 'undefined' && Array.isArray(allRolesList) && allRolesList.length > 0)
    ? allRolesList
    : (typeof DEFAULT_ROLE_DEFINITIONS !== 'undefined' ? DEFAULT_ROLE_DEFINITIONS.map(r => ({ roleId: r.id, roleName: r.name, hierarchy: r.tier, icon: r.icon, color: r.color })) : []);

  const deduplicated = (typeof deduplicateRoles === 'function')
    ? deduplicateRoles(rolesToUse)
    : rolesToUse;

  return deduplicated.map(r => ({
    id: r.roleId,
    name: r.roleName,
    icon: r.icon || 'briefcase',
    color: '#6D28D9',
    tier: Number(r.hierarchy) || 8,
    description: r.description || '',
    permissions: r.permissions || [],
    isCustom: !!r.isCustom
  }));
}

function getRoleBadge(role) {
  const r = (role || 'trainee').toLowerCase().replace(/\s+/g, '');
  const clean = (r === 'student') ? 'trainee' : r;
  const defs = getActiveRoleDefinitions();
  const found = defs.find(x => x.id === clean || x.id === r);
  if (found) {
    return `<span class="badge ui-icon-inline" style="background: #F5F3FF; color: #5B21B6; border: 1px solid #DDD6FE;">${typeof lucideIcon === 'function' ? lucideIcon(found.icon, 12) : ''} ${escapeHtml(found.name)}</span>`;
  }
  const labels = {
    superadmin: 'Super Admin',
    admin: 'Admin',
    teamhead: 'Team Head',
    teammanager: 'Team Manager',
    branchhead: 'Branch Head',
    teamlead: 'Team Lead',
    instructor: 'Instructor',
    trainee: 'Trainee',
    student: 'Trainee'
  };
  const safeClass = String(clean || '').replace(/[^a-z0-9_-]/gi, '');
  return `<span class="badge badge-${safeClass}">${escapeHtml(labels[clean] || role || '')}</span>`;
}

let currentUsersSession = null;

const SYSTEM_DEPARTMENTS = [
  'HR',
  'Trainers / R&D',
  'Sales',
  'DM',
  'Technical Dev',
  'Acc / Finance',
  'Operators'
];

function populateDepartmentDropdowns(selectedValue) {
  const deptSelect = document.getElementById('userFormDept');
  if (!deptSelect) return;

  let options = [...SYSTEM_DEPARTMENTS];
  if (selectedValue && !options.includes(selectedValue)) {
    options.push(selectedValue);
  }

  deptSelect.innerHTML = options.map(d => `
    <option value="${escapeHtml(d)}" ${d === selectedValue ? 'selected' : ''}>${escapeHtml(d)}</option>
  `).join('');
}

function populateRoleDropdown(selectEl, selectedValue) {
  if (!selectEl) return;
  const myTier = getRoleTier(currentUsersSession?.userRole || currentRolesSession?.userRole);
  const defs = getActiveRoleDefinitions();
  const eligibleRoles = defs.filter(r => r.tier > myTier);

  if (eligibleRoles.length === 0) {
    selectEl.innerHTML = '<option value="">No assignable roles available</option>';
    return;
  }

  selectEl.innerHTML = eligibleRoles.map(r => `
    <option value="${escapeHtml(r.id)}" ${r.id === selectedValue ? 'selected' : ''}>${escapeHtml(r.name)} (Tier ${Number(r.tier) || 0})</option>
  `).join('');
}

async function initUsersPage() {
  const session = checkAdmin();
  if (!session) return;
  currentUsersSession = session;

  const headerUserEl = document.getElementById('headerUserName');
  if (headerUserEl) headerUserEl.textContent = session.userName || 'Admin';

  await Promise.all([loadBranchesListForUsers(), loadUsersList(), loadRolesData()]);

  // Search setup
  const searchInput = document.getElementById('userSearchInput');
  const searchField = document.getElementById('userSearchField');
  if (searchInput) {
    searchInput.addEventListener('input', () => filterUsers());
  }
  if (searchField) {
    searchField.addEventListener('change', () => filterUsers());
  }
}

async function loadBranchesListForUsers() {
  try {
    const res = await getBranches();
    allBranchesList = res.success && res.data ? (Array.isArray(res.data) ? res.data : (res.data.branches || [])) : [];
    populateBranchDropdowns();
  } catch (e) {
    console.warn('Could not load branches for users page:', e);
  }
}

function populateBranchDropdowns() {
  const branchSelect = document.getElementById('userFormBranch');
  if (branchSelect) {
    const activeBranches = allBranchesList.filter(b => (b.status || 'active').toLowerCase() === 'active');
    branchSelect.innerHTML = '<option value="">— No Branch —</option>' + activeBranches.map(b => `
      <option value="${escapeHtml(b.branchName || b.name)}">${escapeHtml(b.branchName || b.name)} (${escapeHtml(b.branchCode || b.code || '-')})</option>
    `).join('');
  }
}

function populateLeaderDropdown(selectedLeaderId, editingUserId) {
  const leaderSelect = document.getElementById('userFormLeader');
  if (!leaderSelect) return;

  const targetSelected = String(selectedLeaderId || '').trim().toUpperCase();
  const targetEdit = String(editingUserId || '').trim().toUpperCase();

  const eligibleLeaders = (allUsersList || []).filter(u => {
    const uid = String(u.id || '').trim().toUpperCase();
    if (!uid) return false;
    if (targetEdit && uid === targetEdit) return false;
    if ((u.status || 'active').toLowerCase() === 'inactive' && uid !== targetSelected) return false;
    if (targetEdit && typeof wouldCreateLeaderCycle === 'function' && wouldCreateLeaderCycle(targetEdit, uid, allUsersList)) {
      return false;
    }
    return true;
  }).sort((a, b) => {
    const tierDiff = getRoleTier(a.role) - getRoleTier(b.role);
    if (tierDiff !== 0) return tierDiff;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });

  leaderSelect.innerHTML = '<option value="">— No Reporting Leader (Direct) —</option>' + eligibleLeaders.map(leader => {
    const lid = String(leader.id || '').trim();
    const isSel = lid.toUpperCase() === targetSelected;
    const roleLabel = String(leader.role || 'member');
    return `<option value="${escapeHtml(lid)}" ${isSel ? 'selected' : ''}>${escapeHtml(leader.name || lid)} (${escapeHtml(lid)} • ${escapeHtml(roleLabel)})</option>`;
  }).join('');
}

function updateUsersHeaderBadges() {
  const badge = document.getElementById('usersTotalBadge');
  if (badge) badge.textContent = `${allUsersList.length} Total`;
  const multiBadge = document.getElementById('usersMultiLoginBadge');
  if (multiBadge) {
    const enabledCount = allUsersList.filter(u =>
      (typeof isUserMultiLoginAllowed === 'function' ? isUserMultiLoginAllowed(u) : Boolean(u.allowMultipleLogin))
    ).length;
    multiBadge.innerHTML = `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon('repeat', 13) : ''} ${enabledCount} Multi-Login Enabled</span>`;
  }
}

async function loadUsersList() {
  const tbody = document.getElementById('usersTableBody');
  if (!tbody) return;

  try {
    const res = await getEmployees();
    if (res.success && res.data) {
      const rawUsers = Array.isArray(res.data) ? res.data : (res.data.employees || []);
      const leaderMap = (typeof getLeaderAssignmentsMap === 'function') ? getLeaderAssignmentsMap() : {};
      allUsersList = rawUsers.map(u => {
        const uid = String(u.id || '').trim().toUpperCase();
        const storedLeader = (leaderMap && Object.prototype.hasOwnProperty.call(leaderMap, uid))
          ? leaderMap[uid]
          : (u.leaderId || u.reportingLeaderId || '');
        return {
          ...u,
          leaderId: String(storedLeader || '').trim(),
          allowMultipleLogin: (typeof isUserMultiLoginAllowed === 'function')
            ? isUserMultiLoginAllowed(u)
            : (u.allowMultipleLogin === true || String(u.allowMultipleLogin).toLowerCase() === 'true')
        };
      });
      updateUsersHeaderBadges();
      renderUsersTable(allUsersList);
    } else {
      tbody.innerHTML = '<tr><td colspan="9" class="text-center text-muted" style="padding:2rem;">No users found.</td></tr>';
    }
  } catch (err) {
    console.error('Error loading users:', err);
    tbody.innerHTML = '<tr><td colspan="9" class="text-center text-danger" style="padding:2rem;">Failed to fetch users.</td></tr>';
  }
}

function filterUsers() {
  const searchInput = document.getElementById('userSearchInput');
  const searchField = document.getElementById('userSearchField');
  const q = (searchInput ? searchInput.value : '').toLowerCase().trim();
  const field = searchField ? searchField.value : 'name';

  if (!q) {
    renderUsersTable(allUsersList);
    return;
  }

  const filtered = allUsersList.filter(u => {
    if (field === 'name') return (u.name || '').toLowerCase().includes(q);
    if (field === 'email') return (u.email || '').toLowerCase().includes(q);
    if (field === 'department') return (u.department || '').toLowerCase().includes(q);
    if (field === 'role') return (u.role || '').toLowerCase().includes(q);
    if (field === 'leader') {
      const lid = String(u.leaderId || '').trim();
      const leaderObj = lid ? allUsersList.find(x => String(x.id || '').toUpperCase() === lid.toUpperCase()) : null;
      const leaderSearchStr = leaderObj ? `${leaderObj.name || ''} ${leaderObj.id || ''}`.toLowerCase() : 'unassigned direct none';
      return leaderSearchStr.includes(q);
    }
    if (field === 'branch') return (u.branch || '').toLowerCase().includes(q);
    if (field === 'multilogin') {
      const isEnabled = (typeof isUserMultiLoginAllowed === 'function') ? isUserMultiLoginAllowed(u) : Boolean(u.allowMultipleLogin);
      const maxCap = (typeof getUserMaxDailyLogins === 'function') ? getUserMaxDailyLogins(u) : (parseInt(u.maxDailyLogins, 10) || 0);
      const capLabel = !isEnabled ? '' : (maxCap >= 2 ? ` max ${maxCap}/day ${maxCap} limit capped` : ' unlimited');
      const label = (isEnabled ? 'enabled yes true multi allowed' : 'disabled no false single') + capLabel;
      return label.includes(q);
    }
    if (field === 'id') return (u.id || '').toLowerCase().includes(q);
    return false;
  });

  renderUsersTable(filtered);
}

function renderUsersTable(users) {
  const tbody = document.getElementById('usersTableBody');
  if (!tbody) return;

  if (users.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9" class="text-center text-muted" style="padding:2rem;">No matching users found.</td></tr>';
    return;
  }

  const isCallerSuperAdmin = (currentUsersSession?.userId === 'EMP001') || ((currentUsersSession?.userRole || '').toLowerCase() === 'superadmin');
  const myTier = getRoleTier(currentUsersSession?.userRole);

  tbody.innerHTML = users.map(u => {
    const isActive = (u.status || 'active').toLowerCase() === 'active';
    const isTargetSuperAdmin = (u.id === 'EMP001' || (u.role || '').toLowerCase() === 'superadmin');
    const safeId = escapeHtml(u.id || '-');
    const safeName = escapeHtml(u.name || '-');
    const safeEmail = escapeHtml(u.email || '-');
    const safeDept = escapeHtml(u.department || 'General');
    const safeBranch = escapeHtml(u.branch || '');
    const deleteNameParam = (u.name || u.id || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const initial = escapeHtml((u.name || 'U').charAt(0).toUpperCase());
    const userTier = getRoleTier(u.role);
    const isSelf = (u.id === currentUsersSession?.userId);
    const canManageUser = isCallerSuperAdmin || ((myTier < userTier) && !isTargetSuperAdmin);
    const isCallerAdminLevel = isCallerSuperAdmin || myTier <= 2;
    const canToggleMultiLogin = isCallerSuperAdmin || (isCallerAdminLevel && !isTargetSuperAdmin && (canManageUser || isSelf));
    const isMultiLoginEnabled = (typeof isUserMultiLoginAllowed === 'function')
      ? isUserMultiLoginAllowed(u)
      : (u.allowMultipleLogin === true || String(u.allowMultipleLogin).toLowerCase() === 'true');
    const userMaxDailyLogins = (typeof getUserMaxDailyLogins === 'function')
      ? getUserMaxDailyLogins(u)
      : (parseInt(u.maxDailyLogins, 10) >= 2 ? parseInt(u.maxDailyLogins, 10) : 0);
    const presetLimitOptions = [0, 2, 3, 4, 5, 6, 8, 10];
    const limitOptions = (userMaxDailyLogins >= 2 && !presetLimitOptions.includes(userMaxDailyLogins))
      ? [...presetLimitOptions, userMaxDailyLogins].sort((a, b) => a - b)
      : presetLimitOptions;
    const inlineLimitControlHtml = isMultiLoginEnabled
      ? (canToggleMultiLogin
          ? `<select
               id="multiLoginLimit_${safeId}"
               aria-label="Daily check-in limit for ${safeName}"
               onchange="updateUserMaxDailyLogins('${safeId}', this.value)"
               title="Maximum check-ins allowed per day"
               style="margin-top:4px;padding:2px 6px;font-size:0.72rem;font-weight:600;border:1px solid #DDD6FE;border-radius:6px;background:#F5F3FF;color:#5B21B6;cursor:pointer;font-variant-numeric:tabular-nums;"
             >
               ${limitOptions.map(val => `<option value="${val}" ${userMaxDailyLogins === val ? 'selected' : ''}>${val === 0 ? 'Unlimited' : `Max ${val}/day`}</option>`).join('')}
             </select>`
          : `<div style="margin-top:3px;font-size:0.71rem;font-weight:600;color:#6D28D9;font-variant-numeric:tabular-nums;">${userMaxDailyLogins >= 2 ? `Max ${userMaxDailyLogins}/day` : 'Unlimited'}</div>`)
      : '';

    const leaderIdVal = String(u.leaderId || '').trim();
    const leaderUser = leaderIdVal
      ? allUsersList.find(x => String(x.id || '').toUpperCase() === leaderIdVal.toUpperCase())
      : null;
    const leaderCellHtml = leaderUser
      ? `<div style="line-height: 1.25;">
           <div style="font-weight: 600; font-size: 0.8rem; color: #111827;">${escapeHtml(leaderUser.name || leaderUser.id)}</div>
           <div style="font-size: 0.72rem; color: #6B7280;" class="tabular-nums">${escapeHtml(leaderUser.id)}</div>
         </div>`
      : (leaderIdVal
          ? `<span style="font-size: 0.78rem; color: #374151; font-weight: 600;" class="tabular-nums">${escapeHtml(leaderIdVal)}</span>`
          : '<span class="text-muted" style="font-size:.8rem;">—</span>');

    const resetLimitBtnHtml = isCallerAdminLevel
      ? `<button
           type="button"
           class="icon-reset-limit-btn"
           onclick="resetUserRateLimitFromUsers('${safeId}', '${escapeHtml(u.email || '')}', '${escapeHtml(deleteNameParam)}', this)"
           title="Reset Login & Form Rate Limit (0/3)"
           aria-label="Reset Rate Limit for ${safeName}"
         >
           ${typeof lucideIcon === 'function' ? lucideIcon('unlock', 14) : 'Reset'}
         </button>`
      : '';

    let actionButtonsHtml = '';
    if (isCallerSuperAdmin) {
      if (isTargetSuperAdmin) {
        actionButtonsHtml = `
          <button type="button" class="icon-edit-btn" onclick="openEditUserModal('${safeId}')" title="Edit Profile" aria-label="Edit Profile">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M13.5 5H5.5C4.12 5 3 6.12 3 7.5V18.5C3 19.88 4.12 21 5.5 21H16.5C17.88 21 19 19.88 19 18.5V10.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M19.35 2.65C18.88 2.18 18.12 2.18 17.65 2.65L16.35 3.95L20.05 7.65L21.35 6.35C21.82 5.88 21.82 5.12 21.35 4.65L19.35 2.65Z" fill="currentColor"/>
              <path d="M15.3 5L9.1 11.2L12.8 14.9L19 8.7L15.3 5Z" fill="currentColor"/>
              <path d="M8.1 12.2L6.8 17.2L11.8 15.9L8.1 12.2Z" fill="currentColor"/>
            </svg>
          </button>
          ${resetLimitBtnHtml}
          <span class="badge ui-icon-inline" style="background:#F5F3FF; color:#5B21B6; border:1px solid #DDD6FE; font-size:.72rem; font-weight:700;">${typeof lucideIcon === 'function' ? lucideIcon('crown', 12) : ''} Master</span>
        `;
      } else {
        actionButtonsHtml = `
          <button type="button" class="icon-edit-btn" onclick="openEditUserModal('${safeId}')" title="Edit User" aria-label="Edit User">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M13.5 5H5.5C4.12 5 3 6.12 3 7.5V18.5C3 19.88 4.12 21 5.5 21H16.5C17.88 21 19 19.88 19 18.5V10.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M19.35 2.65C18.88 2.18 18.12 2.18 17.65 2.65L16.35 3.95L20.05 7.65L21.35 6.35C21.82 5.88 21.82 5.12 21.35 4.65L19.35 2.65Z" fill="currentColor"/>
              <path d="M15.3 5L9.1 11.2L12.8 14.9L19 8.7L15.3 5Z" fill="currentColor"/>
              <path d="M8.1 12.2L6.8 17.2L11.8 15.9L8.1 12.2Z" fill="currentColor"/>
            </svg>
          </button>
          ${resetLimitBtnHtml}
          ${isActive ? `
            <button type="button" class="icon-deactivate-btn" onclick="toggleUserStatus('${safeId}', '${u.status}')" title="Deactivate User" aria-label="Deactivate User">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="8.4" stroke="currentColor" stroke-width="2.6"/>
                <rect x="10.65" y="7.3" width="2.7" height="9.4" rx="0.35" fill="currentColor"/>
              </svg>
            </button>
          ` : `
            <button type="button" class="btn btn-success btn-sm" onclick="toggleUserStatus('${safeId}', '${u.status}')" style="padding: 4px 9px; font-size: 0.75rem; white-space: nowrap; flex-shrink: 0;">
              Activate
            </button>
          `}
          <button type="button" class="icon-delete-btn" onclick="confirmDeleteUser('${safeId}', '${escapeHtml(deleteNameParam)}')" title="Delete User" aria-label="Delete User">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M9 5V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1"/>
              <rect x="3" y="5" width="18" height="3.2" rx="1.6"/>
              <path d="M5 8.2v10.8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V8.2"/>
              <line x1="9" y1="11.5" x2="9" y2="18"/>
              <line x1="12" y1="11.5" x2="12" y2="18"/>
              <line x1="15" y1="11.5" x2="15" y2="18"/>
            </svg>
          </button>
        `;
      }
    } else {
      if (isTargetSuperAdmin) {
        actionButtonsHtml = `
          ${resetLimitBtnHtml}
          <span class="badge ui-icon-inline" style="background:#F5F3FF; color:#5B21B6; border:1px solid #DDD6FE; font-size:.72rem; font-weight:700;">${typeof lucideIcon === 'function' ? lucideIcon('crown', 12) : ''} Master</span>
        `;
      } else if (!canManageUser && !isSelf) {
        actionButtonsHtml = `
          ${resetLimitBtnHtml}
          <span class="badge ui-icon-inline" style="background: rgba(107,114,128,0.12); color: #6B7280; font-size:.72rem; font-weight:600;">${typeof lucideIcon === 'function' ? lucideIcon('lock', 12) : ''} Tier ${userTier} Protected</span>
        `;
      } else {
        actionButtonsHtml = `
          <button type="button" class="icon-edit-btn" onclick="openEditUserModal('${safeId}')" title="Edit User" aria-label="Edit User">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M13.5 5H5.5C4.12 5 3 6.12 3 7.5V18.5C3 19.88 4.12 21 5.5 21H16.5C17.88 21 19 19.88 19 18.5V10.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M19.35 2.65C18.88 2.18 18.12 2.18 17.65 2.65L16.35 3.95L20.05 7.65L21.35 6.35C21.82 5.88 21.82 5.12 21.35 4.65L19.35 2.65Z" fill="currentColor"/>
              <path d="M15.3 5L9.1 11.2L12.8 14.9L19 8.7L15.3 5Z" fill="currentColor"/>
              <path d="M8.1 12.2L6.8 17.2L11.8 15.9L8.1 12.2Z" fill="currentColor"/>
            </svg>
          </button>
          ${resetLimitBtnHtml}
          ${!isSelf ? `
            ${isActive ? `
              <button type="button" class="icon-deactivate-btn" onclick="toggleUserStatus('${safeId}', '${u.status}')" title="Deactivate User" aria-label="Deactivate User">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="8.4" stroke="currentColor" stroke-width="2.6"/>
                  <rect x="10.65" y="7.3" width="2.7" height="9.4" rx="0.35" fill="currentColor"/>
                </svg>
              </button>
            ` : `
              <button type="button" class="btn btn-success btn-sm" onclick="toggleUserStatus('${safeId}', '${u.status}')" style="padding: 4px 9px; font-size: 0.75rem; white-space: nowrap; flex-shrink: 0;">
                Activate
              </button>
            `}
            <button type="button" class="icon-delete-btn" onclick="confirmDeleteUser('${safeId}', '${escapeHtml(deleteNameParam)}')" title="Delete User" aria-label="Delete User">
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
        `;
      }
    }

    return `
      <tr>
        <td style="white-space: nowrap; font-size: 0.82rem;"><strong>${safeId}</strong></td>
        <td style="white-space: nowrap;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <div class="member-avatar" style="width: 32px; height: 32px; font-size: 0.8rem;">${initial}</div>
            <div>
              <div style="font-weight: 700; color: #1F2937; font-size: 0.85rem; line-height: 1.2;">${safeName}</div>
              <div style="font-size: .72rem; color: #4B5563; font-weight: 500; white-space: nowrap; margin-top: 2px; display: inline-flex; align-items: center; gap: 4px;">
                ${typeof lucideIcon === 'function' ? lucideIcon('folder', 11) : ''} ${safeDept} • ${
                  (u.workMode || 'onsite') === 'remote'
                    ? `${typeof lucideIcon === 'function' ? lucideIcon('home', 11) : ''} Remote`
                    : (u.workMode || 'onsite') === 'hybrid'
                    ? `${typeof lucideIcon === 'function' ? lucideIcon('repeat', 11) : ''} Hybrid`
                    : (u.workMode || 'onsite') === 'intern'
                    ? `${typeof lucideIcon === 'function' ? lucideIcon('graduation-cap', 11) : ''} Intern`
                    : `${typeof lucideIcon === 'function' ? lucideIcon('building', 11) : ''} On-Site`
                }
              </div>
            </div>
          </div>
        </td>
        <td style="white-space: nowrap; font-size: 0.79rem; max-width: 175px; overflow: hidden; text-overflow: ellipsis;" title="${safeEmail}">${safeEmail}</td>
        <td style="white-space: nowrap;">
          ${safeBranch ? `<span class="badge ui-icon-inline" style="background:#EDE9FE; color:#5B21B6; font-weight:600; font-size:.72rem;">${typeof lucideIcon === 'function' ? lucideIcon('building', 11) : ''} ${safeBranch}</span>` : '<span class="text-muted" style="font-size:.8rem;">—</span>'}
        </td>
        <td style="white-space: nowrap;">${getRoleBadge(u.role)}</td>
        <td style="white-space: nowrap;">${leaderCellHtml}</td>
        <td style="white-space: nowrap;">
          <span class="badge ${isActive ? 'badge-present' : 'badge-danger'}" style="font-size:.72rem;">
            ${isActive ? 'Active' : 'Inactive'}
          </span>
        </td>
        <td style="text-align: center; white-space: nowrap;">
          <div style="display:inline-flex;flex-direction:column;align-items:center;">
            <button
              type="button"
              id="multiLoginBtn_${safeId}"
              class="multi-login-toggle-btn ${isMultiLoginEnabled ? 'is-enabled' : 'is-disabled'}"
              onclick="toggleUserMultipleLogin('${safeId}')"
              ${!canToggleMultiLogin ? 'disabled' : ''}
              title="${isMultiLoginEnabled ? 'Multiple daily logins enabled — click to Disable' : 'Single daily login only — click to Enable Multiple Logins'}"
            >
              <span class="toggle-track"><span class="toggle-thumb"></span></span>
              <span>${isMultiLoginEnabled ? 'Enabled' : 'Disabled'}</span>
            </button>
            ${inlineLimitControlHtml}
          </div>
        </td>
        <td style="white-space: nowrap;">
          <div style="display: flex !important; flex-direction: row !important; flex-wrap: nowrap !important; align-items: center !important; gap: 5px !important;">
            ${actionButtonsHtml}
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

async function toggleUserMultipleLogin(id) {
  const u = allUsersList.find(x => x.id === id);
  if (!u) return;

  const isCallerSuperAdmin = (currentUsersSession?.userId === 'EMP001') || ((currentUsersSession?.userRole || '').toLowerCase() === 'superadmin');
  const myTier = getRoleTier(currentUsersSession?.userRole);
  const isCallerAdminLevel = isCallerSuperAdmin || myTier <= 2;
  const userTier = getRoleTier(u.role);
  const isTargetSuperAdmin = (u.id === 'EMP001' || (u.role || '').toLowerCase() === 'superadmin');
  const isSelf = (u.id === currentUsersSession?.userId);

  if (!isCallerAdminLevel) {
    showToast('Permission denied: Only Admins or Super Admins can change Multiple Daily Logins.', 'error');
    return;
  }
  if (!isCallerSuperAdmin && (isTargetSuperAdmin || (!isSelf && userTier <= myTier))) {
    showToast('Hierarchy violation: You cannot modify login permissions of a user at or above your level.', 'error');
    return;
  }

  const currentlyEnabled = (typeof isUserMultiLoginAllowed === 'function')
    ? isUserMultiLoginAllowed(u)
    : Boolean(u.allowMultipleLogin);
  const currentMaxCap = (typeof getUserMaxDailyLogins === 'function')
    ? getUserMaxDailyLogins(u)
    : (parseInt(u.maxDailyLogins, 10) >= 2 ? parseInt(u.maxDailyLogins, 10) : 0);
  const nextEnabled = !currentlyEnabled;

  // Optimistically update local state and UI immediately
  u.allowMultipleLogin = nextEnabled;
  if (typeof setUserMultiLoginPermission === 'function') {
    setUserMultiLoginPermission(id, nextEnabled);
  }
  updateUsersHeaderBadges();
  filterUsers();

  try {
    const res = await updateEmployee(id, { allowMultipleLogin: nextEnabled, maxDailyLogins: currentMaxCap });
    if (res && res.success) {
      const confirmedEnabled = (res.data && res.data.allowMultipleLogin !== undefined)
        ? (res.data.allowMultipleLogin === true || String(res.data.allowMultipleLogin).trim().toLowerCase() === 'true')
        : nextEnabled;
      const confirmedMax = (res.data && res.data.maxDailyLogins !== undefined)
        ? ((typeof normalizeMaxDailyLogins === 'function') ? normalizeMaxDailyLogins(res.data.maxDailyLogins) : (parseInt(res.data.maxDailyLogins, 10) || 0))
        : currentMaxCap;
      u.allowMultipleLogin = confirmedEnabled;
      u.maxDailyLogins = confirmedMax;
      if (typeof setUserMultiLoginPermission === 'function') {
        setUserMultiLoginPermission(id, confirmedEnabled);
      }
      if (typeof setUserMaxDailyLogins === 'function') {
        setUserMaxDailyLogins(id, confirmedMax);
      }
      updateUsersHeaderBadges();
      filterUsers();
      showToast(
        confirmedEnabled
          ? `Multiple daily logins enabled for ${u.name || id}${confirmedMax >= 2 ? ` (Max ${confirmedMax}/day)` : ' (Unlimited)'}.`
          : `Multiple daily logins disabled for ${u.name || id}.`,
        'success'
      );
    } else {
      // Revert optimistic toggle if backend rejected the update
      u.allowMultipleLogin = currentlyEnabled;
      if (typeof setUserMultiLoginPermission === 'function') {
        setUserMultiLoginPermission(id, currentlyEnabled);
      }
      updateUsersHeaderBadges();
      filterUsers();
      showToast((res && res.message) || `Failed to update multiple daily logins for ${u.name || id}.`, 'error');
    }
  } catch (err) {
    console.warn('Multi-login toggle remote sync error:', err);
    u.allowMultipleLogin = currentlyEnabled;
    if (typeof setUserMultiLoginPermission === 'function') {
      setUserMultiLoginPermission(id, currentlyEnabled);
    }
    updateUsersHeaderBadges();
    filterUsers();
    showToast('Could not save multiple daily login setting. Please try again.', 'error');
  }
}

async function updateUserMaxDailyLogins(id, rawValue) {
  const u = allUsersList.find(x => x.id === id);
  if (!u) return;

  const isCallerSuperAdmin = (currentUsersSession?.userId === 'EMP001') || ((currentUsersSession?.userRole || '').toLowerCase() === 'superadmin');
  const myTier = getRoleTier(currentUsersSession?.userRole);
  const isCallerAdminLevel = isCallerSuperAdmin || myTier <= 2;
  const userTier = getRoleTier(u.role);
  const isTargetSuperAdmin = (u.id === 'EMP001' || (u.role || '').toLowerCase() === 'superadmin');
  const isSelf = (u.id === currentUsersSession?.userId);

  if (!isCallerAdminLevel) {
    showToast('Permission denied: Only Admins or Super Admins can change daily login limits.', 'error');
    filterUsers();
    return;
  }
  if (!isCallerSuperAdmin && (isTargetSuperAdmin || (!isSelf && userTier <= myTier))) {
    showToast('Hierarchy violation: You cannot modify login limits of a user at or above your level.', 'error');
    filterUsers();
    return;
  }

  const prevCap = (typeof getUserMaxDailyLogins === 'function')
    ? getUserMaxDailyLogins(u)
    : (parseInt(u.maxDailyLogins, 10) >= 2 ? parseInt(u.maxDailyLogins, 10) : 0);
  const nextCap = (typeof normalizeMaxDailyLogins === 'function')
    ? normalizeMaxDailyLogins(rawValue)
    : (parseInt(rawValue, 10) >= 2 ? Math.min(20, parseInt(rawValue, 10)) : 0);

  if (nextCap === prevCap) return;

  u.maxDailyLogins = nextCap;
  if (typeof setUserMaxDailyLogins === 'function') {
    setUserMaxDailyLogins(id, nextCap);
  }

  try {
    const res = await updateEmployee(id, { allowMultipleLogin: true, maxDailyLogins: nextCap });
    if (res && res.success) {
      const confirmedCap = (res.data && res.data.maxDailyLogins !== undefined)
        ? ((typeof normalizeMaxDailyLogins === 'function') ? normalizeMaxDailyLogins(res.data.maxDailyLogins) : nextCap)
        : nextCap;
      u.maxDailyLogins = confirmedCap;
      if (typeof setUserMaxDailyLogins === 'function') {
        setUserMaxDailyLogins(id, confirmedCap);
      }
      filterUsers();
      showToast(
        confirmedCap >= 2
          ? `Daily check-in limit set to Max ${confirmedCap}/day for ${u.name || id}.`
          : `Daily check-in limit set to Unlimited for ${u.name || id}.`,
        'success'
      );
    } else {
      u.maxDailyLogins = prevCap;
      if (typeof setUserMaxDailyLogins === 'function') {
        setUserMaxDailyLogins(id, prevCap);
      }
      filterUsers();
      showToast((res && res.message) || `Failed to update daily check-in limit for ${u.name || id}.`, 'error');
    }
  } catch (err) {
    console.warn('Max daily logins update error:', err);
    u.maxDailyLogins = prevCap;
    if (typeof setUserMaxDailyLogins === 'function') {
      setUserMaxDailyLogins(id, prevCap);
    }
    filterUsers();
    showToast('Could not save daily check-in limit. Please try again.', 'error');
  }
}

function syncUserFormMultiLoginLimitPresetState() {
  const inputEl = document.getElementById('userFormMaxDailyLogins');
  const presetsWrap = document.getElementById('userFormMaxDailyLoginsPresets');
  if (!presetsWrap) return;
  const rawVal = inputEl ? String(inputEl.value || '').trim() : '';
  const activeKey = (rawVal === '' || rawVal === '0') ? '' : rawVal;
  const buttons = presetsWrap.querySelectorAll('button[data-max-login-preset]');
  buttons.forEach(btn => {
    const presetVal = btn.getAttribute('data-max-login-preset') || '';
    const isActive = presetVal === activeKey;
    btn.style.background = isActive ? '#6D28D9' : '#FFFFFF';
    btn.style.color = isActive ? '#FFFFFF' : '#5B21B6';
    btn.style.borderColor = isActive ? '#6D28D9' : '#C4B5FD';
  });
}

function syncUserFormMultiLoginLimitVisibility() {
  const multiEl = document.getElementById('userFormAllowMultipleLogin');
  const wrapEl = document.getElementById('userFormMaxDailyLoginsWrap');
  const inputEl = document.getElementById('userFormMaxDailyLogins');
  const presetsWrap = document.getElementById('userFormMaxDailyLoginsPresets');
  if (!wrapEl) return;
  const isEnabled = Boolean(multiEl && multiEl.checked);
  const isDisabled = Boolean(multiEl && multiEl.disabled);
  wrapEl.style.display = isEnabled ? 'block' : 'none';
  if (inputEl) inputEl.disabled = isDisabled;
  if (presetsWrap) {
    presetsWrap.querySelectorAll('button[data-max-login-preset]').forEach(btn => {
      btn.disabled = isDisabled;
      btn.style.opacity = isDisabled ? '0.6' : '1';
      btn.style.cursor = isDisabled ? 'not-allowed' : 'pointer';
    });
  }
  syncUserFormMultiLoginLimitPresetState();
}

function setUserFormMaxDailyLoginsPreset(val) {
  const inputEl = document.getElementById('userFormMaxDailyLogins');
  if (!inputEl || inputEl.disabled) return;
  inputEl.value = val ? String(val) : '';
  syncUserFormMultiLoginLimitPresetState();
}

if (typeof window !== 'undefined') {
  window.toggleUserMultipleLogin = toggleUserMultipleLogin;
  window.updateUserMaxDailyLogins = updateUserMaxDailyLogins;
  window.syncUserFormMultiLoginLimitVisibility = syncUserFormMultiLoginLimitVisibility;
  window.syncUserFormMultiLoginLimitPresetState = syncUserFormMultiLoginLimitPresetState;
  window.setUserFormMaxDailyLoginsPreset = setUserFormMaxDailyLoginsPreset;
}

function openAddUserModal() {
  document.getElementById('userModalTitle').textContent = 'Add New User';
  document.getElementById('userFormId').value = '';
  document.getElementById('userFormName').value = '';

  const nameInput = document.getElementById('userFormName');
  const nameNotice = document.getElementById('userFormNameNotice');
  if (nameInput) {
    nameInput.readOnly = false;
    nameInput.style.backgroundColor = '';
    nameInput.style.cursor = 'text';
  }
  if (nameNotice) nameNotice.style.display = 'none';

  document.getElementById('userFormEmail').value = '';
  document.getElementById('userFormPass').value = '';
  document.getElementById('userFormPassGroup').style.display = 'block';
  
  populateDepartmentDropdowns('HR');
  document.getElementById('userFormPhone').value = '';

  const roleSelect = document.getElementById('userFormRole');
  if (roleSelect) roleSelect.disabled = false;
  populateRoleDropdown(roleSelect, 'trainee');

  document.getElementById('userFormBranch').value = '';
  const wmEl = document.getElementById('userFormWorkMode');
  if (wmEl) wmEl.value = 'onsite';

  const multiEl = document.getElementById('userFormAllowMultipleLogin');
  if (multiEl) {
    multiEl.checked = false;
    multiEl.disabled = false;
  }
  const maxLoginsEl = document.getElementById('userFormMaxDailyLogins');
  if (maxLoginsEl) {
    maxLoginsEl.value = '';
    maxLoginsEl.disabled = false;
  }
  syncUserFormMultiLoginLimitVisibility();

  const delBtn = document.getElementById('userModalDeleteBtn');
  if (delBtn) delBtn.style.display = 'none';

  const assetsSec = document.getElementById('userModalAssetsSection');
  if (assetsSec) assetsSec.style.display = 'none';

  populateBranchDropdowns();
  populateLeaderDropdown('', '');
  document.getElementById('userModalOverlay').style.display = 'flex';
}

function openEditUserModal(userId) {
  const u = allUsersList.find(x => x.id === userId);
  if (!u) return;

  const isCallerSuperAdmin = (currentUsersSession?.userId === 'EMP001') || ((currentUsersSession?.userRole || '').toLowerCase() === 'superadmin');
  const myTier = getRoleTier(currentUsersSession?.userRole);
  const userTier = getRoleTier(u.role);
  const isTargetSuperAdmin = (u.id === 'EMP001' || (u.role || '').toLowerCase() === 'superadmin');
  const isSelf = (u.id === currentUsersSession?.userId);

  if (!isCallerSuperAdmin) {
    if (isTargetSuperAdmin || (!isSelf && userTier <= myTier)) {
      showToast('Hierarchy protected: You cannot edit users at or above your level.', 'error');
      return;
    }
  }

  populateBranchDropdowns();
  populateDepartmentDropdowns(u.department || 'HR');
  populateLeaderDropdown(u.leaderId || '', u.id);

  document.getElementById('userModalTitle').textContent = `Edit User (${u.id})`;
  document.getElementById('userFormId').value = u.id;

  // Name Editing Privilege: Only Super Admin has privilege to modify employee names
  const nameInput = document.getElementById('userFormName');
  const nameNotice = document.getElementById('userFormNameNotice');
  nameInput.value = u.name || '';

  if (isCallerSuperAdmin) {
    nameInput.readOnly = false;
    nameInput.style.backgroundColor = '';
    nameInput.style.cursor = 'text';
    if (nameNotice) nameNotice.style.display = 'none';
  } else {
    nameInput.readOnly = true;
    nameInput.style.backgroundColor = '#F3F4F6';
    nameInput.style.cursor = 'not-allowed';
    if (nameNotice) {
      nameNotice.innerHTML = `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon('lock', 12) : ''} Only Super Admin has privilege to modify employee names.</span>`;
      nameNotice.style.display = 'block';
    }
  }

  document.getElementById('userFormEmail').value = u.email || '';
  document.getElementById('userFormPass').value = '';
  document.getElementById('userFormPassGroup').style.display = 'none';
  document.getElementById('userFormPhone').value = u.phone || '';

  const roleSelect = document.getElementById('userFormRole');
  const normalizedRole = (u.role || 'trainee').toLowerCase().replace(/\s+/g, '');
  populateRoleDropdown(roleSelect, normalizedRole);

  if (u.id === 'EMP001') {
    roleSelect.disabled = true; // Primary admin role locked
  } else {
    roleSelect.disabled = false;
  }

  document.getElementById('userFormBranch').value = u.branch || '';
  const wmEl = document.getElementById('userFormWorkMode');
  if (wmEl) wmEl.value = (u.workMode || 'onsite').toLowerCase();

  const multiEl = document.getElementById('userFormAllowMultipleLogin');
  const maxLoginsEl = document.getElementById('userFormMaxDailyLogins');
  const isCallerAdminLevel = isCallerSuperAdmin || myTier <= 2;
  if (multiEl) {
    multiEl.checked = (typeof isUserMultiLoginAllowed === 'function')
      ? isUserMultiLoginAllowed(u)
      : Boolean(u.allowMultipleLogin);
    multiEl.disabled = !isCallerAdminLevel;
  }
  if (maxLoginsEl) {
    const existingCap = (typeof getUserMaxDailyLogins === 'function')
      ? getUserMaxDailyLogins(u)
      : (parseInt(u.maxDailyLogins, 10) >= 2 ? parseInt(u.maxDailyLogins, 10) : 0);
    maxLoginsEl.value = existingCap >= 2 ? String(existingCap) : '';
    maxLoginsEl.disabled = !isCallerAdminLevel;
  }
  syncUserFormMultiLoginLimitVisibility();

  // Render assigned company assets for this user
  const assetsSec = document.getElementById('userModalAssetsSection');
  const assetsList = document.getElementById('userModalAssetsList');
  if (assetsSec && assetsList) {
    assetsSec.style.display = 'block';
    try {
      const assignments = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
      const assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
      const categories = JSON.parse(localStorage.getItem('techy_asset_categories') || '[]');

      const userAssignments = assignments.filter(a => a.empId === u.id && a.status === 'active');
      if (userAssignments.length > 0) {
        assetsList.innerHTML = userAssignments.map(asgn => {
          const asset = assets.find(a => a.assetId === asgn.assetId);
          const cat = asset ? categories.find(c => c.categoryId === asset.categoryId) : null;
          const iconKey = cat ? (cat.icon || 'package') : 'package';
          const assetName = escapeHtml(asset ? asset.name : asgn.assetId);
          const identifier = (asset && (asset.serialNumber || asset.licenseKey)) ? ` (${escapeHtml(asset.serialNumber || asset.licenseKey)})` : '';
          return `<div style="display: flex; align-items: center; justify-content: space-between; padding: 4px 0; border-bottom: 1px dashed #E5E7EB;">
            <span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon(iconKey, 14) : ''} <strong>${assetName}</strong>${identifier}</span>
            <span style="font-size: 0.75rem; color: #166534; background: #DCFCE7; padding: 2px 8px; border-radius: 12px; font-weight: 600;">Active</span>
          </div>`;
        }).join('');
      } else {
        assetsList.innerHTML = '<span style="color: var(--text-gray); font-style: italic;">No company assets currently assigned to this user.</span>';
      }
    } catch (e) {
      assetsList.innerHTML = '<span style="color: var(--text-gray);">Could not load assets.</span>';
    }
  }

  const delBtn = document.getElementById('userModalDeleteBtn');
  if (delBtn) {
    if (!isSelf && !isTargetSuperAdmin && (isCallerSuperAdmin || userTier > myTier)) {
      delBtn.style.display = 'inline-flex';
      delBtn.onclick = () => {
        confirmDeleteUser(u.id, u.name);
        closeUserModal();
      };
    } else {
      delBtn.style.display = 'none';
    }
  }

  document.getElementById('userModalOverlay').style.display = 'flex';
}

function closeUserModal() {
  const modal = document.getElementById('userModalOverlay');
  if (modal) modal.style.display = 'none';
}

async function handleSaveUser(e) {
  e.preventDefault();
  const id = document.getElementById('userFormId').value;
  const name = document.getElementById('userFormName').value.trim();
  const email = document.getElementById('userFormEmail').value.trim();
  const password = document.getElementById('userFormPass').value;
  const department = document.getElementById('userFormDept').value;
  const phone = document.getElementById('userFormPhone').value.trim();
  const role = document.getElementById('userFormRole').value;
  const branch = document.getElementById('userFormBranch').value;
  const workModeEl = document.getElementById('userFormWorkMode');
  const workMode = workModeEl ? workModeEl.value : 'onsite';
  const leaderEl = document.getElementById('userFormLeader');
  const leaderId = leaderEl ? String(leaderEl.value || '').trim() : '';
  const multiEl = document.getElementById('userFormAllowMultipleLogin');
  const allowMultipleLogin = multiEl ? Boolean(multiEl.checked) : false;
  const maxLoginsEl = document.getElementById('userFormMaxDailyLogins');
  const rawMaxLogins = maxLoginsEl ? String(maxLoginsEl.value || '').trim() : '';
  let maxDailyLogins = 0;
  if (allowMultipleLogin && rawMaxLogins !== '' && rawMaxLogins !== '0') {
    if (!/^\d+$/.test(rawMaxLogins)) {
      showToast('Daily check-in limit must be a whole number between 2 and 20, or left blank for Unlimited.', 'error');
      return;
    }
    const parsedCap = parseInt(rawMaxLogins, 10);
    if (parsedCap < 2 || parsedCap > 20) {
      showToast('Daily check-in limit must be between 2 and 20, or left blank for Unlimited.', 'error');
      return;
    }
    maxDailyLogins = parsedCap;
  } else if (!allowMultipleLogin && id) {
    // Preserve existing configured cap when toggling Multiple Daily Logins off in the modal
    const origUser = allUsersList.find(x => x.id === id);
    maxDailyLogins = origUser && typeof getUserMaxDailyLogins === 'function' ? getUserMaxDailyLogins(origUser) : 0;
  }

  const submitBtn = e.target.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.disabled = true;

  const isCallerSuperAdmin = (currentUsersSession?.userId === 'EMP001') || ((currentUsersSession?.userRole || '').toLowerCase() === 'superadmin');
  const myTier = getRoleTier(currentUsersSession?.userRole);
  const targetRoleTier = getRoleTier(role);

  if (!isCallerSuperAdmin && id !== 'EMP001' && targetRoleTier <= myTier) {
    showToast('Hierarchy violation: You cannot assign a role at or above your level.', 'error');
    if (submitBtn) submitBtn.disabled = false;
    return;
  }

  if (id && leaderId && typeof wouldCreateLeaderCycle === 'function' && wouldCreateLeaderCycle(id, leaderId, allUsersList)) {
    showToast('Reporting cycle detected: An employee cannot report to themselves or their own subordinate.', 'error');
    if (submitBtn) submitBtn.disabled = false;
    return;
  }

  try {
    if (id) {
      // Update existing user
      let finalName = name;
      if (!isCallerSuperAdmin) {
        // Non-superadmin cannot change employee names - preserve original
        const origUser = allUsersList.find(x => x.id === id);
        if (origUser) finalName = origUser.name;
      }

      const updatePayload = {
        name: finalName,
        email,
        department,
        phone,
        branch,
        workMode,
        leaderId,
        allowMultipleLogin,
        maxDailyLogins
      };
      if (id !== 'EMP001') {
        updatePayload.role = role;
      } else {
        updatePayload.role = 'superadmin';
      }

      const res = await updateEmployee(id, updatePayload);
      if (res.success) {
        if (typeof setEmployeeLeaderLocal === 'function') {
          setEmployeeLeaderLocal(id, leaderId);
        }
        showToast('User updated successfully!', 'success');

        // If current user updated their own name, sync local session and header immediately
        if (id === currentUsersSession?.userId) {
          currentUsersSession.userName = finalName;
          sessionStorage.setItem('userName', finalName);
          localStorage.setItem('userName', finalName);
          const headerEl = document.getElementById('headerUserName');
          if (headerEl) headerEl.textContent = finalName;
        }

        closeUserModal();
        await loadUsersList();
      } else {
        showToast(res.message || 'Failed to update user.', 'error');
      }
    } else {
      // Add new user
      if (!password || password.length < 6) {
        showToast('Password must be at least 6 characters.', 'error');
        if (submitBtn) submitBtn.disabled = false;
        return;
      }
      const res = await addEmployee({ name, email, password, department, phone, role, branch, workMode, leaderId, allowMultipleLogin, maxDailyLogins });
      if (res.success) {
        showToast('User created successfully!', 'success');
        closeUserModal();
        await loadUsersList();
      } else {
        showToast(res.message || 'Failed to create user.', 'error');
      }
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
}

async function toggleUserStatus(id, currentStatus) {
  const u = allUsersList.find(x => x.id === id);
  const myTier = getRoleTier(currentUsersSession?.userRole);
  if (u && getRoleTier(u.role) <= myTier) {
    showToast('Hierarchy violation: You cannot alter status of a user at or above your level.', 'error');
    return;
  }

  const newStatus = (currentStatus || 'active').toLowerCase() === 'active' ? 'inactive' : 'active';
  const actionText = newStatus === 'active' ? 'activate' : 'deactivate';

  if (!confirm(`Are you sure you want to ${actionText} this user?`)) return;

  try {
    const res = await updateEmployee(id, { status: newStatus });
    if (res.success) {
      showToast(`User ${actionText}d successfully.`, 'success');
      await loadUsersList();
    } else {
      showToast(res.message || 'Failed to update user status.', 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}




async function confirmDeleteUser(id, name) {
  if (id === 'EMP001') {
    showToast('The primary administrator account cannot be deleted.', 'warning');
    return;
  }

  const u = allUsersList.find(x => x.id === id);
  const myTier = getRoleTier(currentUsersSession?.userRole);
  if (u && getRoleTier(u.role) <= myTier) {
    showToast('Hierarchy violation: You cannot delete a user at or above your level.', 'error');
    return;
  }

  const confirmMsg = `Are you sure you want to permanently delete "${name}" (${id})?\n\nThis will remove them from the system and your Google Sheet.`;
  if (!confirm(confirmMsg)) return;

  try {
    const res = await deleteEmployee(id);
    if (res.success) {
      showToast('User permanently deleted.', 'success');
      await loadUsersList();
    } else {
      showToast(res.message || 'Failed to delete user.', 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}




// ─────────────────────────────────────────────────────────────
// 8. Role Management Page Logic
// ─────────────────────────────────────────────────────────────
const TIER_DESCRIPTIONS = {
  2: 'Admin (Tier 2)',
  3: 'Head / Lead Executive (Tier 3)',
  4: 'Team Manager (Tier 4)',
  5: 'Branch Head (Tier 5)',
  6: 'Team Lead (Tier 6)',
  7: 'Instructor (Tier 7)',
  8: 'Trainee / Member (Tier 8)'
};

const PERMISSION_MODULES = [
  { id: 'dashboard', name: 'Dashboard', desc: 'View high-level attendance metrics, alerts, and quick actions' },
  { id: 'user_management', name: 'User Management', desc: 'View, create, and manage non-administrative & administrative users' },
  { id: 'team_management', name: 'Team Management', desc: 'Organize 5–15 employees under Team Leaders and Instructors and manage team rosters' },
  { id: 'calendar_management', name: 'Company Calendar Management', desc: 'Mark company holidays/leave days, working-day overrides, half-days, and events on the Main Menu calendar' },
  { id: 'attendance_logs', name: 'Attendance Logs', desc: 'View daily employee check-in/out records, selfie photos, and GPS maps' },
  { id: 'attendance_ratios', name: 'Attendance Ratios', desc: 'Monitor employee monthly attendance percentages and ratios' },
  { id: 'leave_applications', name: 'Leave Applications', desc: 'Review, approve, or reject employee leave requests with remarks' },
  { id: 'asset_management', name: 'Asset Management', desc: 'Track company assets (laptops, phones, subscriptions) assigned to employees' },
  { id: 'task_management', name: 'Task Management', desc: 'Assign, track, and review employee tasks, deliverables, priorities, and deadlines' },
  { id: 'audit_trail', name: 'Audit Trail', desc: 'Inspect activity logs showing who assigned tasks, created, edited, deactivated, or deleted users and settings' },
  { id: 'branches_classes', name: 'Branches & Classes', desc: 'Create and manage organizational branches and classes' },
  { id: 'settings', name: 'Settings', desc: 'Configure office working hours, late arrival thresholds, and academy info' },
  { id: 'system_configuration', name: 'System Configuration', desc: 'Modify system settings, role permissions, and danger zone resets' }
];

let selectedRoleId = null;
let selectedRoleDataScope = 'all';
let currentRolesSession = null;

function resolveRoleDataScopeForUi(roleId, roleDataObj) {
  const cleanId = String(roleId || '').toLowerCase().replace(/[\s_-]+/g, '');
  if (cleanId === 'superadmin') return 'all';
  if (roleDataObj && roleDataObj.dataScope) {
    return String(roleDataObj.dataScope).toLowerCase() === 'team' ? 'team' : 'all';
  }
  if (typeof getRoleDataScope === 'function') {
    return getRoleDataScope(cleanId);
  }
  return (cleanId === 'teamlead' || cleanId === 'instructor') ? 'team' : 'all';
}

function updateRoleScopeToggleUi(scope, isLocked) {
  selectedRoleDataScope = (scope === 'team' && selectedRoleId !== 'superadmin') ? 'team' : 'all';
  const btnAll = document.getElementById('roleScopeBtnAll');
  const btnTeam = document.getElementById('roleScopeBtnTeam');
  const statusTag = document.getElementById('roleDataScopeStatusTag');
  const hintEl = document.getElementById('roleDataScopeHint');

  if (btnAll) {
    btnAll.classList.toggle('active', selectedRoleDataScope === 'all');
    btnAll.disabled = Boolean(isLocked);
    btnAll.style.opacity = isLocked ? '0.6' : '1';
    btnAll.style.cursor = isLocked ? 'not-allowed' : 'pointer';
  }
  if (btnTeam) {
    btnTeam.classList.toggle('active', selectedRoleDataScope === 'team');
    btnTeam.disabled = Boolean(isLocked) || selectedRoleId === 'superadmin';
    btnTeam.style.opacity = (isLocked || selectedRoleId === 'superadmin') ? '0.6' : '1';
    btnTeam.style.cursor = (isLocked || selectedRoleId === 'superadmin') ? 'not-allowed' : 'pointer';
  }
  if (statusTag) {
    statusTag.textContent = selectedRoleDataScope === 'team'
      ? 'Scope: Own Team Only (5–15 Members + Self)'
      : 'Scope: Company-Wide (All Employees)';
    statusTag.style.color = selectedRoleDataScope === 'team' ? '#5B21B6' : '#374151';
  }
  if (hintEl) {
    if (selectedRoleId === 'superadmin') {
      hintEl.textContent = 'Super Admin always retains company-wide visibility across all employees, branches, and teams.';
    } else if (selectedRoleDataScope === 'team') {
      hintEl.textContent = 'Users with this role only see their assigned team members (5–15 employees) plus their own attendance, tasks, leaves, and assets.';
    } else {
      hintEl.textContent = 'Users with this role see records across all company employees in the modules enabled below.';
    }
  }
}

function setRoleDataScopeSelection(scope) {
  const myTier = getRoleTier(currentRolesSession?.userRole);
  const targetTier = getRoleTier(selectedRoleId);
  const myPerms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
  const isCallerSuperAdmin = (currentRolesSession?.userId === 'EMP001') || (currentRolesSession?.userRole === 'superadmin');
  const hasSystemConfig = isCallerSuperAdmin || myPerms.includes('system_configuration');

  if (!selectedRoleId || selectedRoleId === 'superadmin') {
    showToast('Super Admin always has company-wide visibility.', 'info');
    return;
  }
  if (targetTier <= myTier || !hasSystemConfig) {
    showToast('Hierarchy locked: You cannot change the data visibility scope for this role.', 'warning');
    return;
  }
  updateRoleScopeToggleUi(scope === 'team' ? 'team' : 'all', false);
}

if (typeof window !== 'undefined') {
  window.setRoleDataScopeSelection = setRoleDataScopeSelection;
}

async function initRolesManagementPage() {
  const session = checkAdmin();
  if (!session) return;
  currentRolesSession = session;

  const headerUserEl = document.getElementById('headerUserName');
  if (headerUserEl) headerUserEl.textContent = session.userName || 'Admin';

  // RBAC Guard: User must have System Configuration permission (or be Super Admin)
  const myPerms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
  const isSuperAdmin = (session.userId === 'EMP001') || (session.userRole === 'superadmin');
  const hasSystemConfig = isSuperAdmin || myPerms.includes('system_configuration');

  if (!hasSystemConfig) {
    if (typeof showToast === 'function') {
      showToast('Access Denied: Your role does not have System Configuration permission.', 'error');
    }
    const mainContent = document.querySelector('.main-content');
    if (mainContent) {
      mainContent.innerHTML = `
        <div style="padding: 3rem 2rem; text-align: center; background: white; border-radius: 12px; margin: 2rem auto; max-width: 580px; box-shadow: var(--shadow); border: 1px solid var(--border);">
          <div style="display: inline-flex; align-items: center; justify-content: center; width: 64px; height: 64px; border-radius: 16px; background: #FEF2F2; color: #DC2626; margin-bottom: 1rem;">${typeof lucideIcon === 'function' ? lucideIcon('lock', 32) : ''}</div>
          <h2 style="color: #DC2626; margin-bottom: 0.5rem; font-size: 1.6rem;">Access Denied</h2>
          <p style="color: #4B5563; font-size: 0.95rem; margin-bottom: 0.75rem;">
            Your role (<strong>${escapeHtml(session.userRole || 'User')}</strong>) does not have the <strong>System Configuration</strong> permission required to manage system roles and permissions.
          </p>
          <p style="color: #6B7280; font-size: 0.85rem; margin-bottom: 1.75rem;">
            Please contact your Super Administrator to request permission.
          </p>
          <a href="/admin/dashboard" class="btn btn-primary" style="display: inline-flex; align-items: center; gap: 8px;">
            Return to Dashboard
          </a>
        </div>
      `;
    }
    setTimeout(() => {
      if (typeof window.appNavigate === 'function') {
        window.appNavigate('/admin/dashboard');
      } else {
        window.location.href = '/admin/dashboard';
      }
    }, 1200);
    return;
  }

  // Purge any stale duplicate demo roles from localStorage immediately
  try {
    const rawRoles = JSON.parse(localStorage.getItem('techy_roles') || '[]');
    if (Array.isArray(rawRoles) && rawRoles.length > 0) {
      const cleaned = (typeof deduplicateRoles === 'function') ? deduplicateRoles(rawRoles) : rawRoles;
      localStorage.setItem('techy_roles', JSON.stringify(cleaned));
      allRolesList = cleaned;
    }
  } catch (e) {}

  await Promise.all([loadRolesData(), loadAllEmployeesForRoles()]);

  const defs = getActiveRoleDefinitions();
  const myTier = getRoleTier(session.userRole);
  const myRoleDef = defs.find(r => r.id === session.userRole) || { name: session.userRole || 'Admin' };
  
  const userHierarchyBadge = document.getElementById('userHierarchyBadge');
  if (userHierarchyBadge) {
    userHierarchyBadge.innerHTML = `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon('shield', 14) : ''} Logged in: ${escapeHtml(myRoleDef.name)} (Tier ${myTier})</span>`;
    userHierarchyBadge.style.background = 'linear-gradient(135deg, #7C3AED 0%, #6D28D9 100%)';
    userHierarchyBadge.style.color = '#FFFFFF';
    userHierarchyBadge.style.boxShadow = '0 2px 8px rgba(124, 58, 237, 0.25)';
  }

  const createRoleBtn = document.getElementById('createRoleBtn') || document.getElementById('btnOpenCreateRole');
  if (createRoleBtn) {
    createRoleBtn.style.display = (myTier < 8 && hasSystemConfig) ? 'inline-flex' : 'none';
  }

  // Default select superadmin (or first role)
  selectRole('superadmin');
}

async function loadRolesData() {
  try {
    const res = await getRoles();
    if (res.success && res.data && res.data.length > 0) {
      allRolesList = (typeof deduplicateRoles === 'function') ? deduplicateRoles(res.data) : res.data;
      localStorage.setItem('techy_roles', JSON.stringify(allRolesList));
    } else {
      // Use defaults if empty, filtered through deduplicateRoles so deleted roles stay deleted
      const defaults = DEFAULT_ROLE_DEFINITIONS.map(r => ({
        roleId: r.id,
        roleName: r.name,
        hierarchy: r.tier,
        icon: r.icon,
        color: r.color,
        description: '',
        dataScope: (r.id === 'teamlead' || r.id === 'instructor') ? 'team' : 'all',
        permissions: (r.id === 'superadmin') ? PERMISSION_MODULES.map(m => m.id) : ['dashboard']
      }));
      allRolesList = (typeof deduplicateRoles === 'function') ? deduplicateRoles(defaults) : defaults;
      localStorage.setItem('techy_roles', JSON.stringify(allRolesList));
    }
  } catch (e) {
    console.warn('Could not load roles:', e);
  }
  if (typeof window.refreshAdminSidebar === 'function') {
    window.refreshAdminSidebar();
  }
}

async function loadAllEmployeesForRoles() {
  try {
    const res = await getEmployees();
    allUsersList = res.success && res.data ? (Array.isArray(res.data) ? res.data : (res.data.employees || [])) : [];
    renderRoleCards();
  } catch (e) {
    console.warn('Could not load employees for roles:', e);
  }
}

function renderRoleCards() {
  const container = document.getElementById('roleCardsGrid');
  if (!container) return;

  const myTier = getRoleTier(currentRolesSession?.userRole);
  const myPerms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
  const isCallerSuperAdmin = (currentRolesSession?.userId === 'EMP001') || (currentRolesSession?.userRole === 'superadmin');
  const hasSystemConfig = isCallerSuperAdmin || myPerms.includes('system_configuration');
  const defs = getActiveRoleDefinitions();

  container.innerHTML = defs.map(def => {
    // Count members with this role
    const count = allUsersList.filter(u => {
      const r = (u.role || '').toLowerCase().replace(/\s+/g, '');
      const normalized = (r === 'student') ? 'trainee' : r;
      return normalized === def.id;
    }).length;

    const isSelected = selectedRoleId === def.id;
    const cardTier = def.tier || getRoleTier(def.id);
    const isManageable = (myTier < cardTier) && (def.id !== 'superadmin') && hasSystemConfig;
    const roleDataObj = allRolesList.find(r => r.roleId === def.id);
    const roleScope = resolveRoleDataScopeForUi(def.id, roleDataObj);
    const scopeLabel = roleScope === 'team' ? 'Scope: Own Team' : 'Scope: Company-Wide';

    let tierBadgeHtml = '';
    if (def.id === 'superadmin') {
      tierBadgeHtml = `<span class="ui-icon-inline" style="font-size:.7rem; padding:2px 8px; border-radius:9999px; font-weight:700; background:#F5F3FF; color:#5B21B6; border:1px solid #DDD6FE; margin-top:4px;">${typeof lucideIcon === 'function' ? lucideIcon('crown', 11) : ''} Tier 1 (Fixed)</span>`;
    } else if (isManageable) {
      tierBadgeHtml = `<span class="ui-icon-inline" style="font-size:.7rem; padding:2px 8px; border-radius:9999px; font-weight:600; background:#F5F3FF; color:#5B21B6; border:1px solid #DDD6FE; margin-top:4px;">${typeof lucideIcon === 'function' ? lucideIcon('zap', 11) : ''} Tier ${cardTier} (Editable)</span>`;
    } else {
      tierBadgeHtml = `<span class="ui-icon-inline" style="font-size:.7rem; padding:2px 8px; border-radius:9999px; font-weight:600; background:#F5F3FF; color:#5B21B6; border:1px solid #DDD6FE; margin-top:4px;">${typeof lucideIcon === 'function' ? lucideIcon('lock', 11) : ''} Tier ${cardTier} (Locked)</span>`;
    }

    const safeRoleJs = typeof escapeJsAttr === 'function' ? escapeJsAttr(def.id) : escapeHtml(def.id);
    const safeRoleAttr = escapeHtml(def.id);
    const safeRoleNameAttr = escapeHtml(def.name);

    const cardActionsHtml = isManageable ? `
      <div class="role-card-actions" onclick="event.stopPropagation()">
        <button
          type="button"
          class="icon-edit-btn icon-edit-btn-sm"
          onclick="selectRole('${safeRoleJs}'); openEditRoleModal();"
          title="Edit ${safeRoleNameAttr}"
          aria-label="Edit ${safeRoleNameAttr}"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M13.5 5H5.5C4.12 5 3 6.12 3 7.5V18.5C3 19.88 4.12 21 5.5 21H16.5C17.88 21 19 19.88 19 18.5V10.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M19.35 2.65C18.88 2.18 18.12 2.18 17.65 2.65L16.35 3.95L20.05 7.65L21.35 6.35C21.82 5.88 21.82 5.12 21.35 4.65L19.35 2.65Z" fill="currentColor"/>
            <path d="M15.3 5L9.1 11.2L12.8 14.9L19 8.7L15.3 5Z" fill="currentColor"/>
            <path d="M8.1 12.2L6.8 17.2L11.8 15.9L8.1 12.2Z" fill="currentColor"/>
          </svg>
        </button>
        <button
          type="button"
          class="icon-delete-btn icon-delete-btn-sm"
          onclick="confirmDeleteRole('${safeRoleJs}')"
          title="Delete ${safeRoleNameAttr}"
          aria-label="Delete ${safeRoleNameAttr}"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M9 5V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1"/>
            <rect x="3" y="5" width="18" height="3.2" rx="1.6"/>
            <path d="M5 8.2v10.8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V8.2"/>
            <line x1="9" y1="11.5" x2="9" y2="18"/>
            <line x1="12" y1="11.5" x2="12" y2="18"/>
            <line x1="15" y1="11.5" x2="15" y2="18"/>
          </svg>
        </button>
      </div>
    ` : '';

    return `
      <div class="role-card${isSelected ? ' selected' : ''}" data-role-id="${safeRoleAttr}" onclick="selectRole('${safeRoleJs}')">
        <div class="role-card-icon" style="background: #F5F3FF; color: #5B21B6; border: 1px solid #DDD6FE;">
          ${typeof lucideIcon === 'function' ? lucideIcon(def.icon, 22) : ''}
        </div>
        <div class="role-card-name">${escapeHtml(def.name)}</div>
        <div class="role-card-count">${count} ${count === 1 ? 'member' : 'members'}</div>
        <div class="role-card-scope" style="font-size: 0.72rem; font-weight: 600; color: ${roleScope === 'team' ? '#5B21B6' : '#6B7280'}; margin-top: 2px;">${scopeLabel}</div>
        ${tierBadgeHtml}
        ${cardActionsHtml}
      </div>
    `;
  }).join('');
}

function selectRole(roleId) {
  selectedRoleId = roleId;
  renderRoleCards();

  const defs = getActiveRoleDefinitions();
  const roleDef = defs.find(r => r.id === roleId) || { id: roleId, name: roleId, tier: getRoleTier(roleId), color: '#7C3AED', icon: 'shield' };
  const roleData = allRolesList.find(r => r.roleId === roleId) || { permissions: [] };

  const myTier = getRoleTier(currentRolesSession?.userRole);
  const targetTier = roleDef.tier || getRoleTier(roleId);
  const myRoleDef = defs.find(r => r.id === currentRolesSession?.userRole) || { name: currentRolesSession?.userRole || 'Your Role' };
  const targetRoleName = roleDef.name;

  // RBAC & HIERARCHY RULE:
  // User can ONLY edit permissions, rename, and assign roles if:
  // 1. myTier < targetTier
  // 2. target is not superadmin
  // 3. caller's role has 'system_configuration' permission (or is Super Admin)
  const myPerms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
  const isCallerSuperAdmin = (currentRolesSession?.userId === 'EMP001') || (currentRolesSession?.userRole === 'superadmin');
  const hasSystemConfig = isCallerSuperAdmin || myPerms.includes('system_configuration');

  const canEdit = (myTier < targetTier) && (roleId !== 'superadmin') && hasSystemConfig;
  const isLocked = !canEdit;

  // Show permissions and members cards
  const permCard = document.getElementById('permissionsCard');
  const memCard = document.getElementById('membersCard');
  if (permCard) permCard.style.display = 'block';
  if (memCard) memCard.style.display = 'block';

  // Update Data Visibility Scope segmented toggle
  const currentScope = resolveRoleDataScopeForUi(roleId, roleData);
  updateRoleScopeToggleUi(currentScope, isLocked);

  // Toggle Edit Role button (supports both legacy id and React page id)
  const editRoleBtn = document.getElementById('editRoleBtn') || document.getElementById('btnEditRoleName');
  if (editRoleBtn) {
    editRoleBtn.style.display = canEdit ? 'inline-flex' : 'none';
  }

  // Toggle Delete Role button (supports both legacy id and React page id)
  const deleteRoleBtn = document.getElementById('deleteRoleBtn') || document.getElementById('btnDeleteCustomRole');
  if (deleteRoleBtn) {
    deleteRoleBtn.style.display = (canEdit && roleId !== 'superadmin') ? 'inline-flex' : 'none';
  }

  // Update badges
  const badge = document.getElementById('selectedRoleBadge');
  if (badge) {
    badge.className = `badge badge-${roleId}`;
    badge.style.background = '#F5F3FF';
    badge.style.color = '#5B21B6';
    badge.style.border = '1px solid #DDD6FE';
    badge.innerHTML = `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon(roleDef.icon || 'shield', 13) : ''} ${escapeHtml(targetRoleName)} • Tier ${targetTier} (${isLocked ? 'Locked' : 'Manageable'})</span>`;
  }

  const assignBtnText = document.getElementById('assignRoleName');
  if (assignBtnText) assignBtnText.textContent = roleDef.name;

  // Render Role Hierarchy Notice Banner
  const noticeEl = document.getElementById('roleHierarchyNotice');
  if (noticeEl) {
    if (roleId === 'superadmin') {
      noticeEl.innerHTML = `
        <div style="background: rgba(220, 38, 38, 0.08); border: 1px solid rgba(220, 38, 38, 0.3); color: #B91C1C; padding: 12px 16px; border-radius: 8px; margin-bottom: 1rem; display: flex; align-items: center; gap: 12px; font-size: 0.88rem;">
          <span style="display:inline-flex;align-items:center;color:#DC2626;flex-shrink:0;">${typeof lucideIcon === 'function' ? lucideIcon('crown', 20) : ''}</span>
          <div>
            <strong style="color: #991B1B;">Super Admin Master Lock (Tier 1):</strong> Super Admin permissions and configuration are immutable, permanent, and cannot be modified by any user in the system.
          </div>
        </div>
      `;
    } else if (!hasSystemConfig) {
      noticeEl.innerHTML = `
        <div style="background: rgba(239, 68, 68, 0.08); border: 1px solid rgba(239, 68, 68, 0.3); color: #B91C1C; padding: 12px 16px; border-radius: 8px; margin-bottom: 1rem; display: flex; align-items: center; gap: 12px; font-size: 0.88rem;">
          <span style="display:inline-flex;align-items:center;color:#DC2626;flex-shrink:0;">${typeof lucideIcon === 'function' ? lucideIcon('lock', 20) : ''}</span>
          <div>
            <strong style="color: #991B1B;">Permission Denied:</strong> Your role does not have the <strong>System Configuration</strong> permission required to modify module permissions or role settings for <strong>${escapeHtml(targetRoleName)} (Tier ${targetTier})</strong>.
          </div>
        </div>
      `;
    } else if (targetTier <= myTier) {
      noticeEl.innerHTML = `
        <div style="background: rgba(239, 68, 68, 0.08); border: 1px solid rgba(239, 68, 68, 0.3); color: #B91C1C; padding: 12px 16px; border-radius: 8px; margin-bottom: 1rem; display: flex; align-items: center; gap: 12px; font-size: 0.88rem;">
          <span style="display:inline-flex;align-items:center;color:#DC2626;flex-shrink:0;">${typeof lucideIcon === 'function' ? lucideIcon('lock', 20) : ''}</span>
          <div>
            <strong style="color: #991B1B;">Hierarchy Locked:</strong> You are logged in as <strong>${escapeHtml(myRoleDef.name)} (Tier ${myTier})</strong>. You cannot modify permissions, edit details, or reassign members for <strong>${escapeHtml(targetRoleName)} (Tier ${targetTier})</strong>. In the hierarchy chain, only higher tiers can configure lower tiers.
          </div>
        </div>
      `;
    } else {
      noticeEl.innerHTML = `
        <div style="background: rgba(16, 185, 129, 0.08); border: 1px solid rgba(16, 185, 129, 0.3); color: #065F46; padding: 12px 16px; border-radius: 8px; margin-bottom: 1rem; display: flex; align-items: center; gap: 12px; font-size: 0.88rem;">
          <span style="display:inline-flex;align-items:center;color:#059669;flex-shrink:0;">${typeof lucideIcon === 'function' ? lucideIcon('check-circle', 20) : ''}</span>
          <div>
            <strong style="color: #047857;">Hierarchy Authorized:</strong> As <strong>${escapeHtml(myRoleDef.name)} (Tier ${myTier})</strong> with System Configuration authority, you have supervisory authority to manage permissions, edit configuration, and manage assignments for <strong>${escapeHtml(targetRoleName)} (Tier ${targetTier})</strong>.
          </div>
        </div>
      `;
    }
  }

  // Update Action Buttons
  const saveBtn = document.getElementById('savePermBtn');
  const selectAllBtn = document.getElementById('selectAllPermBtn');
  const clearAllBtn = document.getElementById('clearAllPermBtn');

  if (saveBtn) {
    saveBtn.disabled = isLocked;
    saveBtn.style.opacity = isLocked ? '0.45' : '1';
    saveBtn.style.cursor = isLocked ? 'not-allowed' : 'pointer';
    saveBtn.title = isLocked ? 'You do not have permission to modify this role' : 'Save permission configuration';
  }
  if (selectAllBtn) {
    selectAllBtn.disabled = isLocked;
    selectAllBtn.style.opacity = isLocked ? '0.45' : '1';
    selectAllBtn.style.cursor = isLocked ? 'not-allowed' : 'pointer';
  }
  if (clearAllBtn) {
    clearAllBtn.disabled = isLocked;
    clearAllBtn.style.opacity = isLocked ? '0.45' : '1';
    clearAllBtn.style.cursor = isLocked ? 'not-allowed' : 'pointer';
  }

  // Render permissions grid
  renderPermissionsGrid(roleData.permissions || [], isLocked, roleId === 'superadmin');

  // Render members list
  renderRoleMembers(roleId, myTier, targetTier, canEdit);
}

function renderPermissionsGrid(activePermissions, isLocked, isTargetSuperAdmin) {
  const container = document.getElementById('permissionsGrid');
  if (!container) return;

  const myPerms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
  const isCallerSuperAdmin = (currentRolesSession?.userId === 'EMP001') || (currentRolesSession?.userRole === 'superadmin');

  container.innerHTML = PERMISSION_MODULES.map(m => {
    const isChecked = isTargetSuperAdmin || activePermissions.includes(m.id);
    const callerHasModule = isCallerSuperAdmin || myPerms.includes(m.id);
    const isModuleDisabled = isLocked || !callerHasModule;

    let lockNote = '';
    if (isLocked) {
      lockNote = `<span style="display:inline-flex;vertical-align:middle;color:#9CA3AF;margin-left:4px;">${typeof lucideIcon === 'function' ? lucideIcon('lock', 12) : ''}</span>`;
    } else if (!callerHasModule) {
      lockNote = `<span class="ui-icon-inline" style="font-size:0.72rem; color:#EF4444; margin-left:6px; font-weight:600; background:rgba(239,68,68,0.1); padding:2px 6px; border-radius:4px;">${typeof lucideIcon === 'function' ? lucideIcon('lock', 11) : ''} Locked (Not in your role)</span>`;
    }

    return `
      <label class="permission-card${isChecked ? ' checked' : ''}${isModuleDisabled ? ' disabled-card' : ''}" id="permLabel_${m.id}" style="${isModuleDisabled ? 'cursor: not-allowed; opacity: 0.72;' : ''}">
        <input type="checkbox" id="permCheck_${m.id}" value="${m.id}" ${isChecked ? 'checked' : ''} ${isModuleDisabled ? 'disabled' : ''} onchange="togglePermCard('${m.id}')" style="${isModuleDisabled ? 'cursor: not-allowed;' : ''}">
        <div class="permission-card-info">
          <div class="permission-card-title">${m.name} ${lockNote}</div>
          <div class="permission-card-desc">${m.desc}</div>
        </div>
      </label>
    `;
  }).join('');
}

function togglePermCard(permId) {
  const myTier = getRoleTier(currentRolesSession?.userRole);
  const targetTier = getRoleTier(selectedRoleId);
  if (targetTier <= myTier || selectedRoleId === 'superadmin') return;

  const myPerms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
  const isCallerSuperAdmin = (currentRolesSession?.userId === 'EMP001') || (currentRolesSession?.userRole === 'superadmin');
  if (!isCallerSuperAdmin && !myPerms.includes('system_configuration')) {
    showToast('Access Denied: You do not have System Configuration permission.', 'error');
    return;
  }
  if (!isCallerSuperAdmin && !myPerms.includes(permId)) {
    showToast('Permission ceiling: You cannot grant a permission that your own role does not have.', 'warning');
    const chk = document.getElementById(`permCheck_${permId}`);
    if (chk) chk.checked = false;
    return;
  }

  const chk = document.getElementById(`permCheck_${permId}`);
  const card = document.getElementById(`permLabel_${permId}`);
  if (chk && card) {
    if (chk.checked) card.classList.add('checked');
    else card.classList.remove('checked');
  }
}

function selectAllPermissions() {
  const myTier = getRoleTier(currentRolesSession?.userRole);
  const targetTier = getRoleTier(selectedRoleId);
  if (targetTier <= myTier || selectedRoleId === 'superadmin') {
    showToast('Hierarchy locked: You cannot modify this role.', 'warning');
    return;
  }

  const myPerms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
  const isCallerSuperAdmin = (currentRolesSession?.userId === 'EMP001') || (currentRolesSession?.userRole === 'superadmin');
  if (!isCallerSuperAdmin && !myPerms.includes('system_configuration')) {
    showToast('Access Denied: You do not have System Configuration permission.', 'error');
    return;
  }

  PERMISSION_MODULES.forEach(m => {
    // Only check modules that the caller themselves has authority to grant
    if (isCallerSuperAdmin || myPerms.includes(m.id)) {
      const chk = document.getElementById(`permCheck_${m.id}`);
      const card = document.getElementById(`permLabel_${m.id}`);
      if (chk) chk.checked = true;
      if (card) card.classList.add('checked');
    }
  });
}

function clearAllPermissions() {
  const myTier = getRoleTier(currentRolesSession?.userRole);
  const targetTier = getRoleTier(selectedRoleId);
  if (targetTier <= myTier || selectedRoleId === 'superadmin') {
    showToast('Hierarchy locked: You cannot modify this role.', 'warning');
    return;
  }

  const myPerms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
  const isCallerSuperAdmin = (currentRolesSession?.userId === 'EMP001') || (currentRolesSession?.userRole === 'superadmin');
  if (!isCallerSuperAdmin && !myPerms.includes('system_configuration')) {
    showToast('Access Denied: You do not have System Configuration permission.', 'error');
    return;
  }

  PERMISSION_MODULES.forEach(m => {
    // Only clear modules that the caller has authority over
    if (isCallerSuperAdmin || myPerms.includes(m.id)) {
      const chk = document.getElementById(`permCheck_${m.id}`);
      const card = document.getElementById(`permLabel_${m.id}`);
      if (chk) chk.checked = false;
      if (card) card.classList.remove('checked');
    }
  });
}

async function savePermissions() {
  const myTier = getRoleTier(currentRolesSession?.userRole);
  const targetTier = getRoleTier(selectedRoleId);

  if (!selectedRoleId || selectedRoleId === 'superadmin') {
    showToast('Super Admin permissions are fixed and cannot be modified.', 'warning');
    return;
  }
  if (targetTier <= myTier) {
    showToast('Hierarchy locked: You cannot modify permissions for roles at or above your level.', 'error');
    return;
  }

  const myPerms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
  const isCallerSuperAdmin = (currentRolesSession?.userId === 'EMP001') || (currentRolesSession?.userRole === 'superadmin');
  if (!isCallerSuperAdmin && !myPerms.includes('system_configuration')) {
    showToast('Access Denied: You do not have System Configuration permission.', 'error');
    return;
  }

  const selected = [];
  const roleData = allRolesList.find(x => x.roleId === selectedRoleId);
  const existingPerms = (roleData && roleData.permissions) || [];

  PERMISSION_MODULES.forEach(m => {
    const chk = document.getElementById(`permCheck_${m.id}`);
    if (chk && chk.checked) {
      if (!isCallerSuperAdmin && !myPerms.includes(m.id)) {
        // If caller doesn't have this module, preserve existing setting if target already had it
        if (existingPerms.includes(m.id)) {
          selected.push(m.id);
        }
      } else {
        selected.push(m.id);
      }
    }
  });

  const targetScope = selectedRoleDataScope === 'team' ? 'team' : 'all';

  // Immediately sync locally before remote call
  if (typeof syncRolePermissionsToLocal === 'function') {
    syncRolePermissionsToLocal(selectedRoleId, selected, targetScope);
  }
  const r = allRolesList.find(x => (x.roleId || '').toLowerCase() === (selectedRoleId || '').toLowerCase());
  if (r) {
    r.permissions = [...selected];
    r.dataScope = targetScope;
  }
  renderRoleCards();

  const saveBtn = document.getElementById('savePermBtn');
  if (saveBtn) saveBtn.disabled = true;

  try {
    const res = await updateRolePermissions(selectedRoleId, selected, targetScope);
    if (res.success) {
      showToast(`Permissions and data scope (${targetScope === 'team' ? 'Assigned Team Only' : 'Company-Wide'}) saved!`, 'success');
      if (r) {
        r.permissions = [...selected];
        r.dataScope = targetScope;
      }
      if (typeof syncRolePermissionsToLocal === 'function') {
        syncRolePermissionsToLocal(selectedRoleId, selected, targetScope);
      }
      renderRoleCards();
      if (typeof buildAdminSidebar === 'function') {
        buildAdminSidebar('roles');
      }
    } else {
      showToast(res.message || 'Failed to save permissions.', 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
}

function renderRoleMembers(roleId, myTier, targetTier, canEdit) {
  const tbody = document.getElementById('roleMembersBody');
  const countBadge = document.getElementById('memberCountBadge');
  const assignBtn = document.getElementById('assignMemberBtn');
  if (!tbody) return;

  // Only show assign button if target role is strictly lower in hierarchy than caller
  if (assignBtn) {
    assignBtn.style.display = canEdit ? 'inline-flex' : 'none';
  }

  const members = allUsersList.filter(u => {
    const r = (u.role || '').toLowerCase().replace(/\s+/g, '');
    const normalized = (r === 'student') ? 'trainee' : r;
    return normalized === roleId;
  });

  if (countBadge) countBadge.textContent = `${members.length} Total`;

  if (members.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted" style="padding:1.5rem;">No members currently assigned to this role.</td></tr>';
    return;
  }

  // Filter assignable roles: ONLY tiers strictly below myTier
  const defs = getActiveRoleDefinitions();
  const assignableRoles = defs.filter(d => getRoleTier(d.id) > myTier);

  tbody.innerHTML = members.map(m => {
    const initial = (m.name || 'U').charAt(0).toUpperCase();
    const isSuperAdminUser = (m.id === 'EMP001');
    const memberTier = getRoleTier(m.role);

    // Can this logged-in user change this member's role?
    // Rule:
    // 1. Cannot modify EMP001 (Master Super Admin)
    // 2. Cannot touch any member whose current tier is <= myTier (Protected)
    // 3. User must have canEdit authority on this role
    const canChangeMember = !isSuperAdminUser && (memberTier > myTier) && canEdit;

    const safeMemberIdJs = typeof escapeJsAttr === 'function' ? escapeJsAttr(m.id) : escapeHtml(m.id);
    return `
      <tr>
        <td>
          <div class="member-avatar">${escapeHtml(initial)}</div>
        </td>
        <td>
          <div style="font-weight: 700; color: #1F2937;">${escapeHtml(m.name || '-')}</div>
          <div style="font-size: .82rem; color: #6B7280;">${escapeHtml(m.email || '-')}</div>
        </td>
        <td>
          ${m.branch ? `<span class="badge ui-icon-inline" style="background:#EDE9FE; color:#5B21B6; font-weight:600;">${typeof lucideIcon === 'function' ? lucideIcon('building', 12) : ''} ${escapeHtml(m.branch)}</span>` : '<span class="text-muted" style="font-size:.8rem;">—</span>'}
        </td>
        <td>${escapeHtml(formatDate(m.joiningDate))}</td>
        <td>
          ${isSuperAdminUser ? `
            <span class="badge ui-icon-inline" style="background:#F5F3FF; color:#5B21B6; border:1px solid #DDD6FE; font-size:.78rem; font-weight:700;">${typeof lucideIcon === 'function' ? lucideIcon('crown', 12) : ''} Master Super Admin</span>
          ` : (!canChangeMember ? `
            <span class="badge ui-icon-inline" style="background: rgba(107, 114, 128, 0.12); color: #6B7280; font-size:.78rem; font-weight:600;">${typeof lucideIcon === 'function' ? lucideIcon('lock', 12) : ''} Tier ${memberTier} Protected</span>
          ` : `
            <select onchange="handleInlineRoleChange('${safeMemberIdJs}', this.value)" style="padding: 5px 8px; border: 1px solid var(--border); border-radius: 6px; font-size: .8rem; cursor: pointer;">
              ${assignableRoles.map(d => `<option value="${escapeHtml(d.id)}" ${d.id === roleId ? 'selected' : ''}>Change to ${escapeHtml(d.name)}</option>`).join('')}
            </select>
          `)}
        </td>
      </tr>
    `;
  }).join('');
}

async function handleInlineRoleChange(userId, newRoleId) {
  const myTier = getRoleTier(currentRolesSession?.userRole);
  const targetRoleTier = getRoleTier(newRoleId);

  if (targetRoleTier <= myTier) {
    showToast('Hierarchy violation: You cannot assign a role at or above your level.', 'error');
    return;
  }

  const user = allUsersList.find(u => u.id === userId);
  if (user && getRoleTier(user.role) <= myTier) {
    showToast('Hierarchy violation: You cannot change the role of a user at or above your level.', 'error');
    return;
  }

  try {
    const res = await assignUserRole(userId, newRoleId);
    if (res.success) {
      showToast('Role updated successfully!', 'success');
      await loadAllEmployeesForRoles();
      selectRole(selectedRoleId);
    } else {
      showToast(res.message || 'Failed to update role.', 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}




function openAssignMemberModal() {
  if (!selectedRoleId) return;

  const myTier = getRoleTier(currentRolesSession?.userRole);
  const targetTier = getRoleTier(selectedRoleId);

  if (targetTier <= myTier || selectedRoleId === 'superadmin') {
    showToast('Hierarchy locked: You cannot assign members to a role at or above your level.', 'error');
    return;
  }

  const select = document.getElementById('assignMemberSelect');
  if (!select) return;

  const defs = getActiveRoleDefinitions();
  const currentRoleDef = defs.find(r => r.id === selectedRoleId);
  const modalTitle = document.getElementById('assignModalTitle');
  if (modalTitle && currentRoleDef) modalTitle.textContent = `Assign Member to ${currentRoleDef.name}`;

  // Candidates: users who:
  // 1. Are not EMP001
  // 2. Are not already in this role
  // 3. Current tier > myTier (a higher tier cannot be demoted/moved by a lower tier)
  const candidates = allUsersList.filter(u => {
    if (u.id === 'EMP001') return false;
    const r = (u.role || '').toLowerCase().replace(/\s+/g, '');
    const normalized = (r === 'student') ? 'trainee' : r;
    if (normalized === selectedRoleId) return false;
    const userTier = getRoleTier(u.role);
    return userTier > myTier;
  });

  if (candidates.length === 0) {
    select.innerHTML = '<option value="">No eligible lower-tier members available to assign</option>';
  } else {
    select.innerHTML = '<option value="">— Select an employee —</option>' + candidates.map(c => `
      <option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} (${escapeHtml(c.id)} • Current: ${escapeHtml(c.role || 'trainee')})</option>
    `).join('');
  }

  document.getElementById('assignMemberOverlay').style.display = 'flex';
}

function closeAssignMemberModal() {
  const modal = document.getElementById('assignMemberOverlay');
  if (modal) modal.style.display = 'none';
}

async function handleAssignMember() {
  const myTier = getRoleTier(currentRolesSession?.userRole);
  const targetTier = getRoleTier(selectedRoleId);

  if (targetTier <= myTier || selectedRoleId === 'superadmin') {
    showToast('Hierarchy locked: You cannot assign members to this role.', 'error');
    return;
  }

  const select = document.getElementById('assignMemberSelect');
  const userId = select ? select.value : '';
  if (!userId) {
    showToast('Please select a member to assign.', 'warning');
    return;
  }

  try {
    const res = await assignUserRole(userId, selectedRoleId);
    if (res.success) {
      showToast('Member assigned successfully!', 'success');
      closeAssignMemberModal();
      await loadAllEmployeesForRoles();
      selectRole(selectedRoleId);
    } else {
      showToast(res.message || 'Failed to assign member.', 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}

// ── Role Create / Edit / Rename / Delete Modal Handlers ─────────
function populateHierarchyOptions(selectEl, selectedTier, myTier) {
  if (!selectEl) return;
  selectEl.innerHTML = '';
  // Available tiers: strictly > myTier, and >= 2, up to 8
  const startTier = Math.max(2, (Number(myTier) || 1) + 1);
  for (let t = startTier; t <= 8; t++) {
    const opt = document.createElement('option');
    opt.value = t;
    opt.textContent = TIER_DESCRIPTIONS[t] || `Tier ${t}`;
    if (selectedTier && Number(selectedTier) === t) {
      opt.selected = true;
    }
    selectEl.appendChild(opt);
  }
}

function openCreateRoleModal() {
  const myTier = getRoleTier(currentRolesSession?.userRole);
  if (myTier >= 8) {
    showToast('Your hierarchy tier does not permit creating subordinate roles.', 'error');
    return;
  }

  const myPerms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
  const isCallerSuperAdmin = (currentRolesSession?.userId === 'EMP001') || (currentRolesSession?.userRole === 'superadmin');
  if (!isCallerSuperAdmin && !myPerms.includes('system_configuration')) {
    showToast('Access Denied: Your role does not have System Configuration permission.', 'error');
    return;
  }

  const modal = document.getElementById('roleModalOverlay');
  const title = document.getElementById('roleModalTitle');
  const modeInput = document.getElementById('roleFormMode');
  const origIdInput = document.getElementById('roleFormOriginalId');
  const idGroup = document.getElementById('roleIdGroup');
  const idInput = document.getElementById('roleFormId');
  const nameInput = document.getElementById('roleFormName');
  const tierSelect = document.getElementById('roleFormHierarchy');
  const scopeSelect = document.getElementById('roleFormScope');
  const iconSelect = document.getElementById('roleFormIcon');
  const colorSelect = document.getElementById('roleFormColor');
  const descInput = document.getElementById('roleFormDesc');
  const submitBtn = document.getElementById('saveRoleSubmitBtn');

  if (!modal) return;

  if (title) title.textContent = 'Create New Role';
  if (submitBtn) submitBtn.textContent = 'Create Role';
  if (modeInput) modeInput.value = 'create';
  if (origIdInput) origIdInput.value = '';

  if (nameInput) nameInput.value = '';
  if (idInput) {
    idInput.value = '';
    idInput.readOnly = false;
  }
  if (idGroup) idGroup.style.display = 'block';
  if (descInput) descInput.value = '';
  if (iconSelect) iconSelect.value = 'briefcase';
  if (colorSelect) colorSelect.value = '#2563EB';
  if (scopeSelect) scopeSelect.value = 'all';

  populateHierarchyOptions(tierSelect, Math.min(8, myTier + 1), myTier);

  modal.style.display = 'flex';
}

function openEditRoleModal() {
  if (!selectedRoleId || selectedRoleId === 'superadmin') {
    showToast('Super Admin role cannot be edited.', 'warning');
    return;
  }

  const myPerms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
  const isCallerSuperAdmin = (currentRolesSession?.userId === 'EMP001') || (currentRolesSession?.userRole === 'superadmin');
  if (!isCallerSuperAdmin && !myPerms.includes('system_configuration')) {
    showToast('Access Denied: Your role does not have System Configuration permission.', 'error');
    return;
  }

  const myTier = getRoleTier(currentRolesSession?.userRole);
  const targetTier = getRoleTier(selectedRoleId);
  if (myTier >= targetTier) {
    showToast('Hierarchy locked: You cannot edit roles at or above your level.', 'error');
    return;
  }

  const defs = getActiveRoleDefinitions();
  const roleDef = defs.find(r => r.id === selectedRoleId);
  const roleData = allRolesList.find(r => r.roleId === selectedRoleId);
  if (!roleDef) return;

  const modal = document.getElementById('roleModalOverlay');
  const title = document.getElementById('roleModalTitle');
  const modeInput = document.getElementById('roleFormMode');
  const origIdInput = document.getElementById('roleFormOriginalId');
  const idGroup = document.getElementById('roleIdGroup');
  const idInput = document.getElementById('roleFormId');
  const nameInput = document.getElementById('roleFormName');
  const tierSelect = document.getElementById('roleFormHierarchy');
  const scopeSelect = document.getElementById('roleFormScope');
  const iconSelect = document.getElementById('roleFormIcon');
  const colorSelect = document.getElementById('roleFormColor');
  const descInput = document.getElementById('roleFormDesc');
  const submitBtn = document.getElementById('saveRoleSubmitBtn');

  if (!modal) return;

  if (title) title.textContent = `Edit Role: ${roleDef.name}`;
  if (submitBtn) submitBtn.textContent = 'Save Changes';
  if (modeInput) modeInput.value = 'edit';
  if (origIdInput) origIdInput.value = selectedRoleId;

  if (nameInput) nameInput.value = roleDef.name;
  if (idInput) {
    idInput.value = selectedRoleId;
    idInput.readOnly = true;
  }
  if (idGroup) idGroup.style.display = 'block';

  if (descInput) descInput.value = (roleData && roleData.description) || roleDef.description || '';
  if (iconSelect) {
    iconSelect.value = typeof normalizeLucideKey === 'function'
      ? normalizeLucideKey(roleDef.icon, 'briefcase')
      : (roleDef.icon || 'briefcase');
  }
  if (colorSelect) colorSelect.value = roleDef.color || '#2563EB';
  if (scopeSelect) {
    scopeSelect.value = resolveRoleDataScopeForUi(selectedRoleId, roleData);
  }

  populateHierarchyOptions(tierSelect, targetTier, myTier);

  modal.style.display = 'flex';
}

function closeRoleModal() {
  const modal = document.getElementById('roleModalOverlay');
  if (modal) modal.style.display = 'none';
}

function handleRoleNameInput(val) {
  const mode = document.getElementById('roleFormMode')?.value;
  if (mode === 'create') {
    const slug = (val || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const idInput = document.getElementById('roleFormId');
    if (idInput) idInput.value = slug;
  }
}

async function handleSaveRole(e) {
  if (e) e.preventDefault();

  const myPerms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
  const isCallerSuperAdmin = (currentRolesSession?.userId === 'EMP001') || (currentRolesSession?.userRole === 'superadmin');
  if (!isCallerSuperAdmin && !myPerms.includes('system_configuration')) {
    showToast('Access Denied: Your role does not have System Configuration permission.', 'error');
    return;
  }

  const mode = document.getElementById('roleFormMode')?.value;
  const originalId = document.getElementById('roleFormOriginalId')?.value;
  const name = document.getElementById('roleFormName')?.value.trim();
  const roleId = document.getElementById('roleFormId')?.value.trim().toLowerCase();
  const hierarchy = parseInt(document.getElementById('roleFormHierarchy')?.value, 10);
  const dataScope = (document.getElementById('roleFormScope')?.value === 'team') ? 'team' : 'all';
  const icon = document.getElementById('roleFormIcon')?.value || 'briefcase';
  const color = document.getElementById('roleFormColor')?.value || '#2563EB';
  const description = document.getElementById('roleFormDesc')?.value.trim();
  const submitBtn = document.getElementById('saveRoleSubmitBtn');

  if (!name) {
    showToast('Please enter a role name.', 'warning');
    return;
  }

  const myTier = getRoleTier(currentRolesSession?.userRole);
  if (hierarchy <= myTier) {
    showToast('Hierarchy violation: You cannot assign a tier at or above your level.', 'error');
    return;
  }

  if (submitBtn) submitBtn.disabled = true;

  try {
    if (mode === 'create') {
      if (!roleId) {
        showToast('Please provide a unique role identifier slug.', 'warning');
        if (submitBtn) submitBtn.disabled = false;
        return;
      }
      const res = await createRole({
        roleId,
        roleName: name,
        hierarchy,
        dataScope,
        icon,
        color,
        description
      });
      if (res.success) {
        showToast(`Role "${name}" created successfully!`, 'success');
        closeRoleModal();
        await loadRolesData();
        selectRole(roleId);
      } else {
        showToast(res.message || 'Failed to create role.', 'error');
      }
    } else {
      // Edit mode
      const res = await updateRole({
        roleId: originalId,
        roleName: name,
        hierarchy,
        dataScope,
        icon,
        color,
        description
      });
      if (res.success) {
        showToast(`Role "${name}" updated successfully!`, 'success');
        closeRoleModal();
        await loadRolesData();
        selectRole(originalId);
      } else {
        showToast(res.message || 'Failed to update role.', 'error');
      }
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
}

let pendingDeleteRoleId = null;

async function confirmDeleteRole(targetRoleId) {
  const roleIdToDelete = targetRoleId || selectedRoleId;
  if (!roleIdToDelete || roleIdToDelete === 'superadmin') {
    showToast('Super Admin (Tier 1) is a fixed master role and cannot be deleted.', 'warning');
    return;
  }

  const myPerms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
  const isCallerSuperAdmin = (currentRolesSession?.userId === 'EMP001') || (currentRolesSession?.userRole === 'superadmin');
  if (!isCallerSuperAdmin && !myPerms.includes('system_configuration')) {
    showToast('Access Denied: Your role does not have System Configuration permission.', 'error');
    return;
  }

  const defs = getActiveRoleDefinitions();
  const roleDef = defs.find(r => r.id === roleIdToDelete) || {
    id: roleIdToDelete,
    name: roleIdToDelete,
    tier: getRoleTier(roleIdToDelete),
    icon: 'shield',
    color: '#7C3AED'
  };
  const myTier = getRoleTier(currentRolesSession?.userRole);
  const targetTier = roleDef.tier || getRoleTier(roleIdToDelete);

  if (!isCallerSuperAdmin && myTier >= targetTier) {
    showToast('Hierarchy violation: You cannot delete a role at or above your level.', 'error');
    return;
  }

  const count = allUsersList.filter(u => {
    const r = (u.role || '').toLowerCase().replace(/\s+/g, '');
    const normalized = (r === 'student') ? 'trainee' : r;
    return normalized === roleIdToDelete;
  }).length;

  pendingDeleteRoleId = roleIdToDelete;

  const modalOverlay = document.getElementById('deleteRoleModalOverlay');
  if (modalOverlay) {
    const nameEl = document.getElementById('deleteRoleTargetName');
    const badgeEl = document.getElementById('deleteRoleTargetBadge');
    const memberNoticeEl = document.getElementById('deleteRoleMemberNotice');
    const submitBtn = document.getElementById('confirmDeleteRoleSubmitBtn');

    if (nameEl) nameEl.textContent = roleDef.name;
    if (badgeEl) {
      badgeEl.innerHTML = `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon(roleDef.icon || 'shield', 13) : ''} ${escapeHtml(roleDef.name)} • Tier ${targetTier}</span>`;
      badgeEl.style.background = '#F5F3FF';
      badgeEl.style.color = '#5B21B6';
      badgeEl.style.border = '1px solid #DDD6FE';
    }
    if (memberNoticeEl) {
      if (count > 0) {
        memberNoticeEl.style.display = 'block';
        memberNoticeEl.innerHTML = `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon('alert-triangle', 15) : ''} <span><strong>${count} ${count === 1 ? 'member is' : 'members are'}</strong> currently assigned to <strong>${escapeHtml(roleDef.name)}</strong>. Deleting this role will automatically reassign ${count === 1 ? 'them' : 'those members'} to <strong>Trainee</strong>.</span></span>`;
      } else {
        memberNoticeEl.style.display = 'none';
        memberNoticeEl.innerHTML = '';
      }
    }
    if (submitBtn) submitBtn.disabled = false;
    modalOverlay.style.display = 'flex';
    return;
  }

  await executeDeleteRole(roleIdToDelete);
}

function closeDeleteRoleModal() {
  pendingDeleteRoleId = null;
  const modalOverlay = document.getElementById('deleteRoleModalOverlay');
  if (modalOverlay) modalOverlay.style.display = 'none';
}

async function executeDeleteRole(explicitRoleId) {
  const roleIdToDelete = explicitRoleId || pendingDeleteRoleId || selectedRoleId;
  if (!roleIdToDelete || roleIdToDelete === 'superadmin') return;

  const defs = getActiveRoleDefinitions();
  const roleDef = defs.find(r => r.id === roleIdToDelete);
  const roleName = roleDef ? roleDef.name : roleIdToDelete;

  const submitBtn = document.getElementById('confirmDeleteRoleSubmitBtn');
  if (submitBtn) submitBtn.disabled = true;

  try {
    const res = await deleteRole(roleIdToDelete);
    if (res.success) {
      const cleanId = String(roleIdToDelete || '').toLowerCase().replace(/[\s_-]+/g, '');
      allRolesList = allRolesList.filter(r => {
        const c = String(r.roleId || '').toLowerCase().replace(/[\s_-]+/g, '');
        return c !== cleanId && r.roleId !== roleIdToDelete;
      });
      localStorage.setItem('techy_roles', JSON.stringify(allRolesList));

      const fallbackRole = cleanId === 'trainee' ? 'member' : 'trainee';
      allUsersList.forEach(u => {
        const ur = (u.role || '').toLowerCase().replace(/\s+/g, '');
        const norm = (ur === 'student') ? 'trainee' : ur;
        if (norm === cleanId && u.id !== 'EMP001') {
          u.role = fallbackRole;
        }
      });

      closeDeleteRoleModal();
      showToast(`Role "${roleName}" deleted successfully!`, 'success');
      await loadRolesData();
      renderRoleCards();
      if (selectedRoleId === roleIdToDelete) {
        selectRole('superadmin');
      } else {
        selectRole(selectedRoleId || 'superadmin');
      }
    } else {
      showToast(res.message || 'Failed to delete role.', 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
}


// ─────────────────────────────────────────────────────────────
// 9. Branch Management Page Logic
// ─────────────────────────────────────────────────────────────
let branchListCache = [];

async function initBranchesPage() {
  const session = checkAdmin();
  if (!session) return;

  const headerUserEl = document.getElementById('headerUserName');
  if (headerUserEl) headerUserEl.textContent = session.userName || 'Admin';

  await loadBranchesTable();
}

async function loadBranchesTable() {
  const tbody = document.getElementById('branchesTableBody');
  if (!tbody) return;

  try {
    const res = await getBranches();
    if (res.success && res.data) {
      branchListCache = Array.isArray(res.data) ? res.data : (res.data.branches || []);
      const badge = document.getElementById('branchTotalBadge');
      if (badge) badge.textContent = `${branchListCache.length} Total`;
      renderBranchesTable(branchListCache);
    } else {
      tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted" style="padding:2rem;">No branches configured yet.</td></tr>';
    }
  } catch (err) {
    console.error('Error loading branches:', err);
    tbody.innerHTML = '<tr><td colspan="5" class="text-center text-danger" style="padding:2rem;">Failed to fetch branches.</td></tr>';
  }
}

function renderBranchesTable(branches) {
  const tbody = document.getElementById('branchesTableBody');
  if (!tbody) return;

  if (branches.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted" style="padding:2rem;">No branches added yet.</td></tr>';
    return;
  }

  tbody.innerHTML = branches.map(b => {
    const bId = escapeHtml(b.branchId || b.id || '-');
    const bName = escapeHtml(b.branchName || b.name || '-');
    const bCode = escapeHtml(b.branchCode || b.code || '-');
    const isActive = (b.status || 'active').toLowerCase() === 'active';
    const deleteParam = (b.branchName || b.name || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");

    return `
      <tr>
        <td><strong>#${bId}</strong></td>
        <td><strong>${bName}</strong></td>
        <td><span class="badge" style="background:#EDE9FE; color:#5B21B6; font-weight:700;">${bCode}</span></td>
        <td>
          <span class="badge ${isActive ? 'badge-present' : 'badge-danger'}" style="font-size:.78rem;">
            ${isActive ? 'Active' : 'Inactive'}
          </span>
        </td>
        <td style="white-space: nowrap;">
          <div style="display: flex; gap: 6px; align-items: center;">
            ${isActive ? `
              <button type="button" class="icon-deactivate-btn" onclick="toggleBranchStatus('${bId}', '${escapeHtml(b.status || '')}')" title="Deactivate Branch" aria-label="Deactivate Branch">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="8.4" stroke="currentColor" stroke-width="2.6"/>
                  <rect x="10.65" y="7.3" width="2.7" height="9.4" rx="0.35" fill="currentColor"/>
                </svg>
              </button>
            ` : `
              <button type="button" class="btn btn-success btn-sm" onclick="toggleBranchStatus('${bId}', '${escapeHtml(b.status || '')}')" style="padding: 5px 12px; font-size: .82rem;">
                Activate
              </button>
            `}
            <button type="button" class="icon-delete-btn" onclick="confirmDeleteBranch('${bId}', '${escapeHtml(deleteParam)}')" title="Delete Branch" aria-label="Delete Branch">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M9 5V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1"/>
                <rect x="3" y="5" width="18" height="3.2" rx="1.6"/>
                <path d="M5 8.2v10.8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V8.2"/>
                <line x1="9" y1="11.5" x2="9" y2="18"/>
                <line x1="12" y1="11.5" x2="12" y2="18"/>
                <line x1="15" y1="11.5" x2="15" y2="18"/>
              </svg>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

async function handleAddBranch(e) {
  e.preventDefault();
  const nameInput = document.getElementById('branchFormName');
  const codeInput = document.getElementById('branchFormCode');
  const activeInput = document.getElementById('branchFormActive');

  const name = nameInput.value.trim();
  const code = codeInput ? codeInput.value.trim().toUpperCase() : '';
  const status = (activeInput && activeInput.checked) ? 'active' : 'inactive';

  if (!name) {
    showToast('Branch name is required.', 'warning');
    return;
  }

  const submitBtn = e.target.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.disabled = true;

  try {
    const res = await addBranch({ name, code, status });
    if (res.success) {
      showToast('Branch created successfully!', 'success');
      nameInput.value = '';
      if (codeInput) codeInput.value = '';
      await loadBranchesTable();
    } else {
      showToast(res.message || 'Failed to create branch.', 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
}

async function toggleBranchStatus(branchId, currentStatus) {
  const newStatus = (currentStatus || 'active').toLowerCase() === 'active' ? 'inactive' : 'active';
  const actionText = newStatus === 'active' ? 'activate' : 'deactivate';

  try {
    const res = await updateBranchStatus(branchId, newStatus);
    if (res.success) {
      showToast(`Branch ${actionText}d.`, 'success');
      await loadBranchesTable();
    } else {
      showToast(res.message || 'Failed to update branch status.', 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}




async function confirmDeleteBranch(branchId, name) {
  if (!confirm(`Are you sure you want to delete branch "${name}" (${branchId})?`)) return;

  try {
    const res = await deleteBranch(branchId);
    if (res.success) {
      showToast('Branch deleted successfully.', 'success');
      await loadBranchesTable();
    } else {
      showToast(res.message || 'Failed to delete branch.', 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}
async function resetUserRateLimitFromUsers(empId, email, name, triggerBtn) {
  if (typeof unlockRateLimit !== 'function') {
    showToast('Rate-limit reset service unavailable.', 'error');
    return;
  }
  const primarySubject = String(email || empId || '').trim();
  const altSubjectKey = email && empId ? String(empId).trim() : '';
  if (!primarySubject) return;
  if (triggerBtn) triggerBtn.disabled = true;
  try {
    const res = await unlockRateLimit('all', primarySubject, altSubjectKey ? { altSubjectKey } : {});
    if (res && res.success) {
      showToast(`Reset login & form rate limits (0/3) for ${name || primarySubject}.`, 'success');
    } else {
      showToast((res && res.message) || 'Failed to reset rate limit.', 'error');
    }
  } finally {
    if (triggerBtn && document.body.contains(triggerBtn)) {
      triggerBtn.disabled = false;
    }
  }
}

if (typeof window !== 'undefined') {
  window.resetUserRateLimitFromUsers = resetUserRateLimitFromUsers;
}

