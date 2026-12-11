/**
 * ============================================================
 * Techythrone Academy — Attendance Management System
 * Student Panel Logic (student.js)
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
  toast.innerHTML = `<span>${message}</span>`;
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

// Close sidebar on overlay click
function initStudentPortalCommon() {
  const overlay = document.getElementById('sidebarOverlay');
  if (overlay && !overlay.dataset.bound) {
    overlay.dataset.bound = '1';
    overlay.addEventListener('click', () => {
      toggleSidebar();
    });
  }
  if (typeof getSettings === 'function' && typeof configureLocationPolicy === 'function') {
    getSettings().then((r) => {
      if (r && r.success && r.data) configureLocationPolicy(r.data);
    }).catch(() => {});
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initStudentPortalCommon);
} else {
  initStudentPortalCommon();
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
    // If it's an ISO timestamp from Google Sheets like "1899-12-30T06:30:00.000Z"
    if (s.indexOf('T') !== -1 && s.indexOf('Z') !== -1) {
      const d = new Date(s);
      return isNaN(d) ? s : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
    }
    // If it's "14:30:00" 24h format, convert to 12h AM/PM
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

// ─────────────────────────────────────────────────────────────
// 1. Student Dashboard Logic
// ─────────────────────────────────────────────────────────────
async function initStudentDashboard() {
  const session = checkAuth();
  if (!session) return;

  // Set user details in UI
  const nameEl = document.getElementById('userName');
  const headerUserEl = document.getElementById('headerUserName');
  const todayDateEl = document.getElementById('todayDateDisplay');

  if (nameEl) nameEl.textContent = session.userName || 'Student';
  if (headerUserEl) headerUserEl.textContent = session.userName || 'Student';

  // If user is Admin or Super Admin, offer quick shortcut to Admin Dashboard
  if (typeof isAdminRole === 'function' && isAdminRole(session.userRole)) {
    const headerRight = document.querySelector('.header-right');
    if (headerRight && !document.getElementById('adminSwitchBtn')) {
      const btn = document.createElement('a');
      btn.id = 'adminSwitchBtn';
      btn.href = '/admin/dashboard';
      btn.className = 'btn btn-primary btn-sm';
      btn.style.marginRight = '12px';
      btn.style.display = 'inline-flex';
      btn.style.alignItems = 'center';
      btn.style.gap = '6px';
      btn.innerHTML = `${typeof lucideIcon === 'function' ? lucideIcon('shield', 14) : ''} Switch to Admin Dashboard`;
      headerRight.insertBefore(btn, headerRight.firstChild);
    }
  }

  const today = new Date();
  if (todayDateEl) {
    todayDateEl.textContent = today.toLocaleDateString('en-US', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
  }

  // Load Today's Attendance Status
  await refreshTodayStatus(session.userId);

  // Load Monthly Quick Stats and Recent Attendance
  await loadDashboardStats(session.userId);
}

async function refreshTodayStatus(userId) {
  const statusBadge = document.getElementById('statusBadge');
  const checkInTimeEl = document.getElementById('checkInTimeDisplay');
  const checkOutTimeEl = document.getElementById('checkOutTimeDisplay');
  const checkInLocEl = document.getElementById('studentCheckInLocationDisplay');
  const checkOutLocEl = document.getElementById('studentCheckOutLocationDisplay');
  const checkInBtn = document.getElementById('checkInBtn');
  const checkOutBtn = document.getElementById('checkOutBtn');
  const actionContainer = document.getElementById('actionContainer');

  try {
    const res = await getTodayAttendance(userId);
    const att = res.success && res.data ? res.data : null;

    let noticeEl = document.getElementById('studentAttendanceCompleteNotice');
    if (!noticeEl && actionContainer) {
      noticeEl = document.createElement('div');
      noticeEl.id = 'studentAttendanceCompleteNotice';
      noticeEl.className = 'alert alert-success';
      noticeEl.style.marginTop = '0.85rem';
      noticeEl.style.display = 'none';
      actionContainer.appendChild(noticeEl);
    }

    if (!att || !att.checkInTime) {
      // Not checked in yet
      if (statusBadge) {
        statusBadge.className = 'badge badge-absent';
        statusBadge.textContent = 'Not Checked In';
      }
      if (checkInTimeEl) checkInTimeEl.textContent = '--:--';
      if (checkOutTimeEl) checkOutTimeEl.textContent = '--:--';
      if (checkInLocEl) checkInLocEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:4px;color:#9CA3AF;">${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 13) : ''} Not checked in yet</span>`;
      if (checkOutLocEl) checkOutLocEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:4px;color:#9CA3AF;">${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 13) : ''} Not checked out yet</span>`;
      if (checkInBtn) {
        checkInBtn.style.display = 'inline-flex';
        checkInBtn.innerHTML = `${typeof lucideIcon === 'function' ? lucideIcon('camera', 16) : ''} Check In`;
      }
      if (checkOutBtn) checkOutBtn.style.display = 'none';
      if (noticeEl) noticeEl.style.display = 'none';
    } else if (att.checkInTime && !att.checkOutTime) {
      // Checked in, not checked out
      const sessionNum = att.sessionCount || 1;
      const sessionSuffix = sessionNum > 1 ? ` • Session #${sessionNum}` : '';
      if (statusBadge) {
        statusBadge.className = att.status === 'Late' ? 'badge badge-late' : 'badge badge-present';
        statusBadge.textContent = (att.status === 'Late' ? 'Checked In (Late)' : 'Checked In (Present)') + sessionSuffix;
      }
      if (checkInTimeEl) checkInTimeEl.textContent = formatTime(att.checkInTime);
      if (checkOutTimeEl) checkOutTimeEl.textContent = '--:--';
      if (checkInLocEl) {
        const addr = att.checkInAddress || (att.checkInLat ? `${Number(att.checkInLat).toFixed(5)}, ${Number(att.checkInLng).toFixed(5)}` : 'Location recorded');
        const badgeHtml = (typeof formatPhase5StatusBadgeHtml === 'function')
          ? formatPhase5StatusBadgeHtml({
              accuracy: att.checkInAccuracy,
              classification: att.checkInClassification,
              lat: att.checkInLat,
              lng: att.checkInLng,
              timestamp: att.checkInTimestamp || att.checkInGpsTimestamp,
              errorMessage: att.checkInErrorMessage
            })
          : '';
        checkInLocEl.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;"><span style="display:inline-flex;align-items:center;gap:4px;color:#059669;" title="${escapeHtml(addr)}">${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 13) : ''} ${escapeHtml(addr.length > 35 ? addr.slice(0, 35) + '...' : addr)}</span>${badgeHtml}</div>`;
      }
      if (checkOutLocEl) checkOutLocEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:4px;color:#9CA3AF;">${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 13) : ''} Pending check-out</span>`;
      if (checkInBtn) checkInBtn.style.display = 'none';
      if (checkOutBtn) checkOutBtn.style.display = 'inline-flex';
      if (noticeEl) noticeEl.style.display = 'none';
    } else {
      // Checked out for current session today
      const multiAllowed = (typeof isUserMultiLoginAllowed === 'function' && isUserMultiLoginAllowed(userId)) || Boolean(att.allowMultipleLogin);
      const sessionNum = att.sessionCount || 1;
      if (statusBadge) {
        statusBadge.className = 'badge badge-present';
        statusBadge.textContent = multiAllowed
          ? `Completed (Session #${sessionNum}) • Multi-Login Active`
          : 'Completed (Checked Out)';
      }
      if (checkInTimeEl) checkInTimeEl.textContent = formatTime(att.checkInTime);
      if (checkOutTimeEl) checkOutTimeEl.textContent = formatTime(att.checkOutTime);
      if (checkInLocEl) {
        const addr = att.checkInAddress || (att.checkInLat ? `${Number(att.checkInLat).toFixed(5)}, ${Number(att.checkInLng).toFixed(5)}` : 'Location recorded');
        const inBadgeHtml = (typeof formatPhase5StatusBadgeHtml === 'function')
          ? formatPhase5StatusBadgeHtml({
              accuracy: att.checkInAccuracy,
              classification: att.checkInClassification,
              lat: att.checkInLat,
              lng: att.checkInLng,
              timestamp: att.checkInTimestamp || att.checkInGpsTimestamp,
              errorMessage: att.checkInErrorMessage
            })
          : '';
        checkInLocEl.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;"><span style="display:inline-flex;align-items:center;gap:4px;color:#059669;" title="${escapeHtml(addr)}">${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 13) : ''} ${escapeHtml(addr.length > 35 ? addr.slice(0, 35) + '...' : addr)}</span>${inBadgeHtml}</div>`;
      }
      if (checkOutLocEl) {
        const outAddr = att.checkOutAddress || (att.checkOutLat ? `${Number(att.checkOutLat).toFixed(5)}, ${Number(att.checkOutLng).toFixed(5)}` : 'Location recorded');
        const outBadgeHtml = (typeof formatPhase5StatusBadgeHtml === 'function')
          ? formatPhase5StatusBadgeHtml({
              accuracy: att.checkOutAccuracy,
              classification: att.checkOutClassification,
              lat: att.checkOutLat,
              lng: att.checkOutLng,
              timestamp: att.checkOutTimestamp || att.checkOutGpsTimestamp,
              errorMessage: att.checkOutErrorMessage
            })
          : '';
        checkOutLocEl.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;"><span style="display:inline-flex;align-items:center;gap:4px;color:#059669;" title="${escapeHtml(outAddr)}">${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 13) : ''} ${escapeHtml(outAddr.length > 35 ? outAddr.slice(0, 35) + '...' : outAddr)}</span>${outBadgeHtml}</div>`;
      }
      if (multiAllowed) {
        if (checkInBtn) {
          checkInBtn.style.display = 'inline-flex';
          checkInBtn.innerHTML = `${typeof lucideIcon === 'function' ? lucideIcon('camera', 16) : ''} Check In Again (New Session)`;
        }
        if (checkOutBtn) checkOutBtn.style.display = 'none';
        if (noticeEl) {
          noticeEl.style.display = 'block';
          noticeEl.innerHTML = `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon('refresh-cw', 14) : ''} Session #${sessionNum} completed. Multiple daily logins enabled — you can check in again for a new session.</span>`;
        }
      } else {
        if (checkInBtn) checkInBtn.style.display = 'none';
        if (checkOutBtn) checkOutBtn.style.display = 'none';
        if (noticeEl) {
          noticeEl.style.display = 'block';
          noticeEl.innerHTML = `<span class="ui-icon-inline">${typeof lucideIcon === 'function' ? lucideIcon('check-circle', 15) : ''} You have completed attendance for today.</span>`;
        }
      }
    }
  } catch (err) {
    console.error('Error refreshing today status:', err);
  }
}

async function loadDashboardStats(userId) {
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  try {
    const [attRes, leavesRes] = await Promise.all([
      getAttendance(userId, currentMonth, currentYear),
      getLeaves(userId)
    ]);

    const records = (attRes && attRes.success && attRes.data)
      ? (Array.isArray(attRes.data) ? attRes.data : (attRes.data.records || []))
      : [];

    const myLeaves = (leavesRes && leavesRes.success && leavesRes.data)
      ? (Array.isArray(leavesRes.data) ? leavesRes.data : (leavesRes.data.leaves || []))
      : [];

    const approvedLeaves = myLeaves.filter(l => {
      if ((l.status || '').toLowerCase() !== 'approved') return false;
      if (!l.date) return false;
      const parts = l.date.split('T')[0].split('-');
      return parseInt(parts[0], 10) === currentYear && parseInt(parts[1], 10) === currentMonth;
    });

    let present = 0, late = 0;
    records.forEach(r => {
      const st = (r.status || '').toLowerCase();
      if (st === 'late') late++;
      else present++;
    });

    const leaves = approvedLeaves.length;

    // Count elapsed working days in month (excluding Company Calendar holidays)
    const totalDaysInMonth = new Date(currentYear, currentMonth, 0).getDate();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let workingDaysElapsed = 0;
    for (let day = 1; day <= totalDaysInMonth; day++) {
      const d = new Date(currentYear, currentMonth - 1, day);
      d.setHours(0, 0, 0, 0);
      const dStr = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const isWorking = typeof isCompanyWorkingDay === 'function'
        ? isCompanyWorkingDay(dStr)
        : (d.getDay() !== 0 && d.getDay() !== 6);
      if (isWorking && d <= today) {
        workingDaysElapsed++;
      }
    }

    const divisor = workingDaysElapsed > 0 ? workingDaysElapsed : (records.length || 1);
    const ratio = Math.min(100, Math.round(((present + late + leaves) / divisor) * 100));

    const statPresent = document.getElementById('statPresent');
    const statLate = document.getElementById('statLate');
    const statLeaves = document.getElementById('statLeaves');
    const statRatio = document.getElementById('statRatio');

    if (statPresent) statPresent.textContent = present;
    if (statLate) statLate.textContent = late;
    if (statLeaves) statLeaves.textContent = leaves;
    if (statRatio) statRatio.textContent = `${ratio}%`;

    // Render Recent Attendance (Last 5)
    const recentTableBody = document.getElementById('recentAttendanceBody');
    if (recentTableBody) {
      const recent = records.slice(-5).reverse();
      if (recent.length === 0) {
        recentTableBody.innerHTML = '<tr><td colspan="5" class="text-center text-muted" style="padding:1.5rem;">No attendance records found this month.</td></tr>';
      } else {
        recentTableBody.innerHTML = recent.map(r => `
          <tr>
            <td><strong>${formatDate(r.date)}</strong></td>
            <td>${formatTime(r.checkInTime)}</td>
            <td>${formatTime(r.checkOutTime)}</td>
            <td>${r.totalHours ? r.totalHours + ' hrs' : '-'}</td>
            <td><span class="badge ${getStatusBadgeClass(r.status)}">${r.status || 'Present'}</span></td>
          </tr>
        `).join('');
      }
    }
  } catch (err) {
    console.error('Error loading dashboard stats:', err);
  }
}

function getStatusBadgeClass(status) {
  const s = (status || '').toLowerCase();
  if (s === 'present') return 'badge-present';
  if (s === 'late') return 'badge-late';
  if (s === 'absent') return 'badge-absent';
  if (s === 'leave') return 'badge-leave';
  return 'badge-present';
}

/**
 * Render a clear location error banner with Retry action on the student attendance card
 */
function showStudentLocationErrorWithRetry(errorMessage, retryActionName) {
  const actionContainer = document.getElementById('actionContainer');
  if (!actionContainer) return;
  let banner = document.getElementById('studentLocationErrorBanner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'studentLocationErrorBanner';
    actionContainer.appendChild(banner);
  }
  const safeMsg = escapeHtml(errorMessage || 'Unable to fetch your current location from the browser Geolocation API.');
  const retryHandler = retryActionName === 'checkOut' ? 'handleCheckOut()' : 'handleCheckIn()';
  banner.innerHTML = `
    <div style="background:#FEF2F2;border:1px solid #FCA5A5;color:#991B1B;padding:10px 14px;border-radius:8px;margin-top:10px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;text-align:left;">
      <span class="ui-icon-inline" style="font-size:0.84rem;font-weight:600;">${typeof lucideIcon === 'function' ? lucideIcon('alert-triangle', 15) : ''} ${safeMsg}</span>
      <button type="button" class="btn btn-sm btn-primary" onclick="${retryHandler}" style="padding:5px 12px;font-size:0.8rem;white-space:nowrap;display:inline-flex;align-items:center;gap:5px;">
        ${typeof lucideIcon === 'function' ? lucideIcon('refresh-cw', 13) : ''} Retry Location
      </button>
    </div>
  `;
}

function clearStudentLocationErrorBanner() {
  const banner = document.getElementById('studentLocationErrorBanner');
  if (banner) banner.remove();
}

// ── Check-In Handler ─────────────────────────────────────────
async function handleCheckIn() {
  const session = getSession();
  if (!session) return;

  const btn = document.getElementById('checkInBtn');
  const originalBtnHtml = btn ? btn.innerHTML : `${typeof lucideIcon === 'function' ? lucideIcon('camera', 16) : ''} Check In Now`;
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `${typeof lucideIcon === 'function' ? lucideIcon('loader', 16) : ''} Opening camera...`;
  }
  clearStudentLocationErrorBanner();

  try {
    let activePolicy = (typeof getLocationPolicy === 'function') ? getLocationPolicy() : {};

    let modalProgressCb = null;
    // Immediately request fresh location via navigator.geolocation.getCurrentPosition()
    const startFreshGeo = () => (typeof getCurrentLocation === 'function')
      ? getCurrentLocation({
          forceFresh: true,
          onProgress: (p) => { if (modalProgressCb) modalProgressCb(p); }
        })
      : Promise.resolve(null);

    const locPromise = startFreshGeo();

    // Open Camera Modal while fresh browser geolocation resolves silently in background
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
        showStudentLocationErrorWithRetry(errMsg, 'checkIn');
        showToast(errMsg, 'error');
      } else {
        showToast('Check-in cancelled: Photo not taken', 'warning');
      }
      return;
    }

    // Await fresh Browser Geolocation result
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
      showStudentLocationErrorWithRetry(errMsg, 'checkIn');
      showToast(errMsg, 'error');
      return;
    }

    // Submit attendance with Latitude, Longitude, Accuracy in meters, and Location timestamp
    showToast('Submitting attendance...', 'info');
    const result = await checkIn(session.userId, photoBase64, loc.lat, loc.lng, loc.address, {
      accuracy: loc.accuracy,
      timestamp: loc.timestamp,
      gpsTimestamp: loc.gpsTimestamp,
      classification: loc.classification,
      source: 'browser_geolocation',
      statusLabel: loc.statusLabel
    });

    if (result.success) {
      clearStudentLocationErrorBanner();
      showToast('Check-in recorded successfully!', 'success');
      if (result.data) {
        const inTimeEl = document.getElementById('checkInTimeDisplay');
        if (inTimeEl && result.data.checkInTime) {
          inTimeEl.textContent = formatTime(result.data.checkInTime);
        }
        const badge = document.getElementById('statusBadge');
        if (badge) {
          badge.className = (result.data.status === 'Late') ? 'badge badge-late' : 'badge badge-present';
          badge.textContent = (result.data.status === 'Late') ? 'Checked In (Late)' : 'Checked In (Present)';
        }
        const inBtn = document.getElementById('checkInBtn');
        const outBtn = document.getElementById('checkOutBtn');
        if (inBtn) inBtn.style.display = 'none';
        if (outBtn) outBtn.style.display = 'inline-flex';
      }
      refreshTodayStatus(session.userId).catch(() => {});
      loadDashboardStats(session.userId).catch(() => {});
    } else {
      const failMsg = result.message || 'Check-in failed. Please try again.';
      showStudentLocationErrorWithRetry(failMsg, 'checkIn');
      showToast(failMsg, 'error');
    }
  } catch (err) {
    console.error(err);
    showStudentLocationErrorWithRetry(err.message || 'An error occurred during check-in.', 'checkIn');
    showToast('An error occurred during check-in: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalBtnHtml;
    }
  }
}

// ── Check-Out Handler ────────────────────────────────────────
async function handleCheckOut() {
  const session = getSession();
  if (!session) return;

  const btn = document.getElementById('checkOutBtn');
  const originalBtnHtml = btn ? btn.innerHTML : `${typeof lucideIcon === 'function' ? lucideIcon('log-out', 16) : ''} Check Out Now`;
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `${typeof lucideIcon === 'function' ? lucideIcon('loader', 16) : ''} Opening camera...`;
  }
  clearStudentLocationErrorBanner();

  try {
    let activePolicy = (typeof getLocationPolicy === 'function') ? getLocationPolicy() : {};

    let modalProgressCb = null;
    // Immediately request fresh location via navigator.geolocation.getCurrentPosition()
    const startFreshGeo = () => (typeof getCurrentLocation === 'function')
      ? getCurrentLocation({
          forceFresh: true,
          onProgress: (p) => { if (modalProgressCb) modalProgressCb(p); }
        })
      : Promise.resolve(null);

    const locPromise = startFreshGeo();

    // Open Camera Modal while fresh browser geolocation resolves silently in background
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
        showStudentLocationErrorWithRetry(errMsg, 'checkOut');
        showToast(errMsg, 'error');
      } else {
        showToast('Check-out cancelled: Photo not taken', 'warning');
      }
      return;
    }

    // Await fresh Browser Geolocation result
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
      showStudentLocationErrorWithRetry(errMsg, 'checkOut');
      showToast(errMsg, 'error');
      return;
    }

    // Submit check-out with Latitude, Longitude, Accuracy in meters, and Location timestamp
    showToast('Submitting check-out...', 'info');
    const result = await checkOut(session.userId, photoBase64, loc.lat, loc.lng, loc.address, {
      accuracy: loc.accuracy,
      timestamp: loc.timestamp,
      gpsTimestamp: loc.gpsTimestamp,
      classification: loc.classification,
      source: 'browser_geolocation',
      statusLabel: loc.statusLabel
    });

    if (result.success) {
      clearStudentLocationErrorBanner();
      showToast('Check-out recorded successfully! Have a great evening!', 'success');
      if (result.data) {
        const outTimeEl = document.getElementById('checkOutTimeDisplay');
        if (outTimeEl && result.data.checkOutTime) {
          outTimeEl.textContent = formatTime(result.data.checkOutTime);
        }
        const badge = document.getElementById('statusBadge');
        if (badge) {
          badge.className = 'badge badge-present';
          badge.textContent = 'Completed (Checked Out)';
        }
        const inBtn = document.getElementById('checkInBtn');
        const outBtn = document.getElementById('checkOutBtn');
        if (inBtn) inBtn.style.display = 'none';
        if (outBtn) outBtn.style.display = 'none';
      }
      refreshTodayStatus(session.userId).catch(() => {});
      loadDashboardStats(session.userId).catch(() => {});
    } else {
      const failMsg = result.message || 'Check-out failed. Please try again.';
      showStudentLocationErrorWithRetry(failMsg, 'checkOut');
      showToast(failMsg, 'error');
    }
  } catch (err) {
    console.error(err);
    showStudentLocationErrorWithRetry(err.message || 'An error occurred during check-out.', 'checkOut');
    showToast('An error occurred during check-out: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalBtnHtml;
    }
  }
}

// ─────────────────────────────────────────────────────────────
// 2. Attendance History & Calendar Page Logic
// ─────────────────────────────────────────────────────────────
async function initAttendancePage() {
  const session = checkAuth();
  if (!session) return;

  const headerUserEl = document.getElementById('headerUserName');
  if (headerUserEl) headerUserEl.textContent = session.userName || 'Student';

  const monthSelect = document.getElementById('monthSelect');
  const yearSelect = document.getElementById('yearSelect');

  const now = new Date();
  if (monthSelect) monthSelect.value = now.getMonth() + 1;
  if (yearSelect) yearSelect.value = now.getFullYear();

  await loadAttendanceHistory();
}

async function loadAttendanceHistory() {
  const session = getSession();
  if (!session) return;

  const month = parseInt(document.getElementById('monthSelect').value, 10);
  const year = parseInt(document.getElementById('yearSelect').value, 10);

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

    const recordMap = {};
    records.forEach(r => {
      if (r.date) {
        const dStr = r.date.split('T')[0];
        recordMap[dStr] = r;
      }
    });

    let present = 0, late = 0;
    records.forEach(r => {
      const st = (r.status || '').toLowerCase();
      if (st === 'late') late++;
      else present++;
    });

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
        const hasCheckIn = !!recordMap[dFormatted];
        const hasLeave = !!leaveMap[dFormatted];

        if (d < today) {
          workingDaysElapsed++;
          if (!hasCheckIn && !hasLeave) {
            absent++;
          }
        }
      }
    }

    const effectiveWorking = workingDaysElapsed > 0 ? workingDaysElapsed : workingDaysTotal;
    const ratio = effectiveWorking > 0
      ? Math.min(100, Math.round(((present + late + approvedLeaves.length) / effectiveWorking) * 100))
      : 0;

    const histPresent = document.getElementById('histPresent');
    const histLate = document.getElementById('histLate');
    const histAbsent = document.getElementById('histAbsent');
    const histLeaves = document.getElementById('histLeaves');
    const histWorking = document.getElementById('histWorking');
    const histRatio = document.getElementById('histRatio');

    if (histPresent) histPresent.textContent = present;
    if (histLate) histLate.textContent = late;
    if (histAbsent) histAbsent.textContent = absent;
    if (histLeaves) histLeaves.textContent = approvedLeaves.length;
    if (histWorking) histWorking.textContent = workingDaysTotal;
    if (histRatio) histRatio.textContent = `${ratio}%`;

    // Render Calendar
    renderCalendar(year, month, records, leaveMap);

    // Render Table (including approved leaves)
    renderAttendanceTable(records, approvedLeaves, recordMap);
  } catch (err) {
    console.error('Error loading history:', err);
    showToast('Failed to load attendance records', 'error');
  }
}

function renderCalendar(year, month, records, leaveMap = {}) {
  const calendarGrid = document.getElementById('calendarGrid');
  if (!calendarGrid) return;

  calendarGrid.innerHTML = '';

  // Day names header
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  dayNames.forEach(name => {
    const dayHeader = document.createElement('div');
    dayHeader.className = 'calendar-day-header';
    dayHeader.style.cssText = 'font-weight:600; text-align:center; padding:8px 0; color:var(--text-gray); font-size:0.85rem;';
    dayHeader.textContent = name;
    calendarGrid.appendChild(dayHeader);
  });

  const firstDay = new Date(year, month - 1, 1).getDay();
  const totalDays = new Date(year, month, 0).getDate();

  // Create date lookup map
  const recordMap = {};
  (records || []).forEach(r => {
    if (r.date) {
      const dStr = r.date.split('T')[0];
      recordMap[dStr] = r;
    }
  });

  // Empty cells before first day of month
  for (let i = 0; i < firstDay; i++) {
    const empty = document.createElement('div');
    empty.className = 'calendar-day empty';
    empty.style.cssText = 'min-height:75px; background:var(--off-white); border:1px solid var(--border); border-radius:6px; opacity:0.4;';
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
    const rec = recordMap[dateFormatted];
    const leaveRec = leaveMap[dateFormatted];

    let bg = 'var(--white)';
    let badgeText = '';
    let badgeColor = '';
    let extraInfo = '';

    if (isWeekend) {
      bg = '#F3F4F6';
      badgeText = 'Weekend';
      badgeColor = '#9CA3AF';
    } else if (rec) {
      const st = (rec.status || '').toLowerCase();
      if (st === 'late') {
        bg = '#FFFBEB';
        badgeText = 'Late';
        badgeColor = '#F59E0B';
      } else {
        bg = '#ECFDF5';
        badgeText = 'Present';
        badgeColor = '#10B981';
      }
      if (rec.checkInTime) {
        extraInfo = `<div style="font-size:0.65rem; color:var(--text-gray);">${formatTime(rec.checkInTime)}</div>`;
      }
    } else if (leaveRec) {
      bg = '#EFF6FF';
      badgeText = 'Leave';
      badgeColor = '#3B82F6';
      extraInfo = `<div style="font-size:0.65rem; color:#2563EB;">Approved</div>`;
    } else if (dateObj < today) {
      bg = '#FEF2F2';
      badgeText = 'Absent';
      badgeColor = '#EF4444';
    } else if (isToday) {
      badgeText = 'Today';
      badgeColor = '#4F46E5';
    }

    cell.style.cssText = `
      min-height: 75px; background: ${bg}; border: 1px solid ${isToday ? '#4F46E5' : 'var(--border)'};
      border-radius: 8px; padding: 6px; display: flex; flex-direction: column;
      justify-content: space-between; font-size: 0.85rem; transition: transform 0.15s;
      ${isToday ? 'outline: 2px solid #C7D2FE;' : ''}
    `;

    cell.innerHTML = `
      <div style="font-weight: 700; color: var(--text-black);">${d}</div>
      ${badgeText ? `<div style="font-size: 0.7rem; font-weight: 600; color: ${badgeColor};">${badgeText}</div>` : ''}
      ${extraInfo}
    `;

    calendarGrid.appendChild(cell);
  }
}

function renderAttendanceTable(records, approvedLeaves = [], recordMap = {}) {
  const tbody = document.getElementById('attendanceTableBody');
  if (!tbody) return;

  const allRows = [];
  (records || []).forEach(r => {
    allRows.push({
      date: r.date,
      status: r.status || 'Present',
      checkInTime: r.checkInTime,
      checkInPhotoUrl: r.checkInPhotoUrl,
      checkInLat: r.checkInLat,
      checkInLng: r.checkInLng,
      checkInAddress: r.checkInAddress,
      checkInAccuracy: r.checkInAccuracy,
      checkInClassification: r.checkInClassification,
      checkInVerification: r.checkInVerification,
      checkInStatusLabel: r.checkInStatusLabel,
      checkInOfficeMatch: r.checkInOfficeMatch,
      checkInBranchName: r.checkInBranchName,
      checkInFlags: r.checkInFlags,
      checkInErrorMessage: r.checkInErrorMessage,
      checkOutTime: r.checkOutTime,
      checkOutPhotoUrl: r.checkOutPhotoUrl,
      checkOutLat: r.checkOutLat,
      checkOutLng: r.checkOutLng,
      checkOutAddress: r.checkOutAddress,
      checkOutAccuracy: r.checkOutAccuracy,
      checkOutClassification: r.checkOutClassification,
      checkOutVerification: r.checkOutVerification,
      checkOutStatusLabel: r.checkOutStatusLabel,
      checkOutOfficeMatch: r.checkOutOfficeMatch,
      checkOutBranchName: r.checkOutBranchName,
      checkOutFlags: r.checkOutFlags,
      checkOutErrorMessage: r.checkOutErrorMessage,
      totalHours: r.totalHours
    });
  });

  (approvedLeaves || []).forEach(l => {
    const dStr = (l.date || '').split('T')[0];
    if (!recordMap[dStr]) {
      allRows.push({
        date: dStr,
        status: 'On Leave',
        checkInTime: null,
        checkOutTime: null,
        totalHours: null,
        isLeave: true,
        reason: l.reason
      });
    }
  });

  allRows.sort((a, b) => new Date(b.date) - new Date(a.date));

  if (allRows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted" style="padding:2rem;">No records found for the selected period.</td></tr>';
    return;
  }

  tbody.innerHTML = allRows.map(r => {
    const formattedDate = formatDate(r.date);

    if (r.isLeave) {
      return `
        <tr>
          <td><strong>${formattedDate}</strong></td>
          <td><span class="badge badge-leave">On Leave</span></td>
          <td colspan="2"><span style="color:#2563EB; font-weight:600;">Approved Leave</span> — ${escapeHtml(r.reason || 'Personal Leave')}</td>
          <td colspan="2"><span style="color:#6B7280; font-size:0.85rem;">Excused Absence</span></td>
          <td><strong>—</strong></td>
        </tr>
      `;
    }

    // Check-In Photo
    let inPhoto = '<span style="color:#9CA3AF; font-size:0.8rem;">—</span>';
    if (r.checkInPhotoUrl) {
      inPhoto = `<button type="button" onclick="viewAttendancePhoto('${r.checkInPhotoUrl}', 'Check-In Verification (${formattedDate})', 'Checked in at ${formatTime(r.checkInTime)} - ${escapeHtml(r.checkInAddress || '')}')" style="background:none; border:none; padding:0; cursor:pointer; display:inline-flex; align-items:center; gap:4px; color:var(--primary); font-weight:600; font-size:0.82rem;">
        ${typeof lucideIcon === 'function' ? lucideIcon('camera', 14) : ''} View Photo
      </button>`;
    }

    const formatStudentLocBadge = (cls, acc, ver, extra = {}) => {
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
      return `<div><span style="display:inline-block;padding:1px 6px;border-radius:4px;font-size:0.7rem;font-weight:600;background:${bg};color:${fg};margin-top:2px;">${escapeHtml(ver || cls)}${accStr}</span></div>`;
    };

    const inExtra = {
      statusLabel: r.checkInStatusLabel,
      officeMatch: r.checkInOfficeMatch,
      branchName: r.checkInBranchName,
      lat: r.checkInLat,
      lng: r.checkInLng,
      flags: r.checkInFlags,
      errorMessage: r.checkInErrorMessage
    };
    const outExtra = {
      statusLabel: r.checkOutStatusLabel,
      officeMatch: r.checkOutOfficeMatch,
      branchName: r.checkOutBranchName,
      lat: r.checkOutLat,
      lng: r.checkOutLng,
      flags: r.checkOutFlags,
      errorMessage: r.checkOutErrorMessage
    };

    const safeInAddr = (typeof sanitizeLegacyLocationAddress === 'function')
      ? sanitizeLegacyLocationAddress(r.checkInAddress, { ...inExtra, classification: r.checkInClassification, accuracy: r.checkInAccuracy, verification: r.checkInVerification })
      : (r.checkInAddress || 'Office / Browser Check-In');
    const safeOutAddr = (typeof sanitizeLegacyLocationAddress === 'function')
      ? sanitizeLegacyLocationAddress(r.checkOutAddress, { ...outExtra, classification: r.checkOutClassification, accuracy: r.checkOutAccuracy, verification: r.checkOutVerification })
      : (r.checkOutAddress || 'Office / Browser Check-Out');

    // Check-In Location
    let inLoc = '<span style="color:#9CA3AF; font-size:0.8rem;">—</span>';
    if (r.checkInLat && r.checkInLng) {
      inLoc = `<div>
        <div style="font-size:0.82rem; color:#374151;">${escapeHtml(safeInAddr)}</div>
        <a href="https://www.openstreetmap.org/?mlat=${r.checkInLat}&mlon=${r.checkInLng}#map=17/${r.checkInLat}/${r.checkInLng}" target="_blank" rel="noopener noreferrer" style="display:inline-flex; align-items:center; gap:4px; color:#2563EB; font-size:0.75rem; text-decoration:none; margin-top:2px;">
          ${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 12) : ''} View Map (${Number(r.checkInLat).toFixed(4)}, ${Number(r.checkInLng).toFixed(4)})
        </a>
        ${formatStudentLocBadge(r.checkInClassification, r.checkInAccuracy, r.checkInVerification, inExtra)}
      </div>`;
    } else if (r.checkInAddress || r.checkInTime) {
      inLoc = `<span style="font-size:0.82rem; color:#374151;">${escapeHtml(safeInAddr)}</span>${formatStudentLocBadge(r.checkInClassification, r.checkInAccuracy, r.checkInVerification, inExtra)}`;
    }

    // Check-Out Photo
    let outPhoto = '<span style="color:#9CA3AF; font-size:0.8rem;">—</span>';
    if (r.checkOutPhotoUrl) {
      outPhoto = `<button type="button" onclick="viewAttendancePhoto('${r.checkOutPhotoUrl}', 'Check-Out Verification (${formattedDate})', 'Checked out at ${formatTime(r.checkOutTime)} - ${escapeHtml(safeOutAddr)}')" style="background:none; border:none; padding:0; cursor:pointer; display:inline-flex; align-items:center; gap:4px; color:var(--primary); font-weight:600; font-size:0.82rem;">
        ${typeof lucideIcon === 'function' ? lucideIcon('camera', 14) : ''} View Photo
      </button>`;
    }

    // Check-Out Location
    let outLoc = '<span style="color:#9CA3AF; font-size:0.8rem;">—</span>';
    if (r.checkOutLat && r.checkOutLng) {
      outLoc = `<div>
        <div style="font-size:0.82rem; color:#374151;">${escapeHtml(safeOutAddr)}</div>
        <a href="https://www.openstreetmap.org/?mlat=${r.checkOutLat}&mlon=${r.checkOutLng}#map=17/${r.checkOutLat}/${r.checkOutLng}" target="_blank" rel="noopener noreferrer" class="loc-badge" style="display:inline-flex; align-items:center; gap:4px; color:#2563EB; font-size:0.75rem; text-decoration:none; margin-top:2px;">
          ${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 12) : ''} View Map (${Number(r.checkOutLat).toFixed(4)}, ${Number(r.checkOutLng).toFixed(4)})
        </a>
        ${formatStudentLocBadge(r.checkOutClassification, r.checkOutAccuracy, r.checkOutVerification, outExtra)}
      </div>`;
    } else if (r.checkOutAddress || r.checkOutTime) {
      outLoc = `<span style="font-size:0.82rem; color:#374151;">${escapeHtml(safeOutAddr)}</span>${formatStudentLocBadge(r.checkOutClassification, r.checkOutAccuracy, r.checkOutVerification, outExtra)}`;
    }

    return `
      <tr>
        <td><strong>${formattedDate}</strong></td>
        <td><span class="badge ${getStatusBadgeClass(r.status)}">${r.status || 'Present'}</span></td>
        <td>
          <div style="font-weight:600; color:#1F2937;">${formatTime(r.checkInTime)}</div>
          <div style="margin-top:2px;">${inPhoto}</div>
        </td>
        <td>${inLoc}</td>
        <td>
          <div style="font-weight:600; color:#1F2937;">${formatTime(r.checkOutTime)}</div>
          <div style="margin-top:2px;">${outPhoto}</div>
        </td>
        <td>${outLoc}</td>
        <td><strong>${r.totalHours ? r.totalHours + ' hrs' : '-'}</strong></td>
      </tr>
    `;
  }).join('');
}

// ─────────────────────────────────────────────────────────────
// 3. Leave Requests Page Logic
// ─────────────────────────────────────────────────────────────
async function initLeavePage() {
  const session = checkAuth();
  if (!session) return;

  const headerUserEl = document.getElementById('headerUserName');
  if (headerUserEl) headerUserEl.textContent = session.userName || 'Student';

  // Set minimum date to today for leave request
  const leaveDateInput = document.getElementById('leaveDate');
  if (leaveDateInput) {
    const todayStr = new Date().toISOString().split('T')[0];
    leaveDateInput.min = todayStr;
  }

  // Handle leave form submission
  const leaveForm = document.getElementById('leaveForm');
  if (leaveForm) {
    leaveForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const date = document.getElementById('leaveDate').value;
      const reason = document.getElementById('leaveReason').value.trim();

      if (!date || !reason) {
        showToast('Please enter both date and reason for leave', 'warning');
        return;
      }

      const submitBtn = leaveForm.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;

      try {
        const res = await submitLeave(session.userId, date, reason);
        if (res.success) {
          showToast('Leave request submitted successfully!', 'success');
          leaveForm.reset();
          await loadMyLeaves(session.userId);
        } else {
          showToast(res.message || 'Failed to submit leave request', 'error');
        }
      } catch (err) {
        showToast('Error: ' + err.message, 'error');
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  await loadMyLeaves(session.userId);
}

async function loadMyLeaves(userId) {
  const tbody = document.getElementById('leaveTableBody');
  if (!tbody) return;

  try {
    const res = await getLeaves(userId);
    const leaves = res.success && res.data ? (Array.isArray(res.data) ? res.data : (res.data.leaves || [])) : [];

    if (leaves.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted" style="padding:2rem;">No leave requests yet.</td></tr>';
      return;
    }

    tbody.innerHTML = leaves.map(l => {
      let badgeClass = 'badge-pending';
      const status = (l.status || 'Pending').toLowerCase();
      if (status === 'approved') badgeClass = 'badge-present';
      if (status === 'rejected') badgeClass = 'badge-absent';

      return `
        <tr>
          <td><strong>${formatDate(l.date)}</strong></td>
          <td>${escapeHtml(l.reason || '-')}</td>
          <td><span class="badge ${badgeClass}">${escapeHtml(l.status || 'Pending')}</span></td>
          <td>${escapeHtml(l.adminNotes || '-')}</td>
          <td>${formatDate(l.requestedAt)}</td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error('Error loading leaves:', err);
    tbody.innerHTML = '<tr><td colspan="5" class="text-center text-danger" style="padding:2rem;">Failed to load leave requests.</td></tr>';
  }
}

// ─────────────────────────────────────────────────────────────
// 4. Student Profile Page Logic
// ─────────────────────────────────────────────────────────────
async function initProfilePage() {
  const session = checkAuth();
  if (!session) return;

  const headerUserEl = document.getElementById('headerUserName');
  if (headerUserEl) headerUserEl.textContent = session.userName || 'Student';

  // Load profile data
  try {
    const res = await getProfile(session.userId);
    const profile = res.success && res.data ? res.data : session;

    const profNameEl = document.getElementById('profName');
    const profEmailEl = document.getElementById('profEmail');
    const profDeptEl = document.getElementById('profDept') || document.getElementById('profDeptBadge');
    const profRoleBadgeEl = document.getElementById('profRoleBadge');
    const profIdEl = document.getElementById('profId');
    const profDesignationEl = document.getElementById('profDesignation');
    const profReportingToEl = document.getElementById('profReportingTo');
    const profBranchEl = document.getElementById('profBranch');
    const profEmpTypeEl = document.getElementById('profEmploymentType');
    const profWorkModeEl = document.getElementById('profWorkMode');
    const profStatusEl = document.getElementById('profStatus');
    const profPhoneEl = document.getElementById('profPhone');
    const profJoiningEl = document.getElementById('profJoining');

    const rawRole = String(profile.role || session.userRole || 'trainee').trim();
    const formattedRole = rawRole.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    const rawWorkMode = String(profile.workMode || 'onsite').toLowerCase();
    const workModeLabels = {
      onsite: 'On-Site',
      remote: 'Remote',
      hybrid: 'Hybrid',
      intern: 'Intern / Trainee'
    };
    const formattedWorkMode = workModeLabels[rawWorkMode] || (rawWorkMode.charAt(0).toUpperCase() + rawWorkMode.slice(1));
    const empTypeLabel = rawWorkMode === 'intern' || rawRole.toLowerCase().includes('trainee') || rawRole.toLowerCase().includes('student')
      ? 'Trainee / Intern'
      : 'Full-Time';

    let reportingLeaderLabel = 'Direct / Academy Admin';
    if (profile.leaderName) {
      reportingLeaderLabel = profile.leaderName;
    } else if (profile.leaderId) {
      try {
        const cachedEmps = JSON.parse(localStorage.getItem('techy_employees') || '[]');
        const leaderMatch = cachedEmps.find(e => String(e.id || '').trim().toUpperCase() === String(profile.leaderId).trim().toUpperCase());
        reportingLeaderLabel = leaderMatch ? `${leaderMatch.name} (${leaderMatch.id})` : profile.leaderId;
      } catch (_) {
        reportingLeaderLabel = profile.leaderId;
      }
    }

    const isAccountActive = String(profile.status || 'active').toLowerCase() === 'active';

    if (profNameEl) profNameEl.textContent = profile.name || session.userName;
    if (profEmailEl) profEmailEl.textContent = profile.email || session.userEmail;
    if (profDeptEl) profDeptEl.textContent = profile.department || session.userDept || 'General';
    if (profRoleBadgeEl) profRoleBadgeEl.textContent = formattedRole;
    if (profIdEl) profIdEl.textContent = profile.id || session.userId;
    if (profDesignationEl) profDesignationEl.textContent = profile.designation || formattedRole;
    if (profReportingToEl) profReportingToEl.textContent = reportingLeaderLabel;
    if (profBranchEl) profBranchEl.textContent = profile.branch || 'Main Campus';
    if (profEmpTypeEl) profEmpTypeEl.textContent = profile.employmentType || empTypeLabel;
    if (profWorkModeEl) profWorkModeEl.textContent = formattedWorkMode;
    if (profStatusEl) {
      profStatusEl.textContent = isAccountActive ? 'Active' : 'Inactive';
      profStatusEl.style.color = isAccountActive ? '#059669' : '#DC2626';
    }
    if (profPhoneEl) profPhoneEl.textContent = profile.phone || '—';
    if (profJoiningEl) profJoiningEl.textContent = formatDate(profile.joiningDate) || '—';

    // Initials avatar
    const avatar = document.getElementById('profileAvatar');
    if (avatar) {
      const initials = (profile.name || session.userName || 'U')
        .split(' ')
        .map(n => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);
      avatar.textContent = initials;
    }

    // Load student's assigned company assets (fetch live from backend + fallback to localStorage)
    const assetsContainer = document.getElementById('studentAssetsList');
    if (assetsContainer) {
      try {
        const [asgnRes, assetsRes, catsRes] = await Promise.all([
          typeof getAssetAssignments === 'function' ? getAssetAssignments(session.userId).catch(() => null) : Promise.resolve(null),
          typeof getAssets === 'function' ? getAssets().catch(() => null) : Promise.resolve(null),
          typeof getAssetCategories === 'function' ? getAssetCategories().catch(() => null) : Promise.resolve(null)
        ]);

        const assignments = (asgnRes && asgnRes.success && Array.isArray(asgnRes.data))
          ? asgnRes.data
          : JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
        const assets = (assetsRes && assetsRes.success && Array.isArray(assetsRes.data))
          ? assetsRes.data
          : JSON.parse(localStorage.getItem('techy_assets') || '[]');
        const categories = (catsRes && catsRes.success && Array.isArray(catsRes.data))
          ? catsRes.data
          : JSON.parse(localStorage.getItem('techy_asset_categories') || '[]');

        const myAssignments = assignments.filter(a => String(a.empId) === String(session.userId) && String(a.status || '').toLowerCase() === 'active');
        if (myAssignments.length > 0) {
          assetsContainer.innerHTML = myAssignments.map(asgn => {
            const asset = assets.find(a => a.assetId === asgn.assetId);
            const cat = asset ? categories.find(c => c.categoryId === asset.categoryId) : null;
            const iconKey = cat ? (cat.icon || 'package') : 'package';
            const catName = escapeHtml(cat ? cat.name : 'Asset');
            const assetName = escapeHtml(asset ? asset.name : asgn.assetId);
            const details = escapeHtml((asset && (asset.brand || asset.model)) ? `${asset.brand || ''} ${asset.model || ''}`.trim() : '');
            const identifier = escapeHtml((asset && (asset.serialNumber || asset.licenseKey)) ? (asset.serialNumber || asset.licenseKey) : '');
            const safeAssignedDate = escapeHtml(asgn.assignedDate || '—');

            return `
              <div style="background: var(--off-white); border: 1px solid var(--border); border-radius: 10px; padding: 1rem; display: flex; gap: 12px; align-items: flex-start;">
                <div style="width: 40px; height: 40px; border-radius: 10px; background: #F3E8FF; color: var(--primary); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;">${typeof lucideIcon === 'function' ? lucideIcon(iconKey, 20) : ''}</div>
                <div style="flex: 1;">
                  <div style="font-weight: 700; color: var(--text-black); font-size: 0.95rem;">${assetName}</div>
                  <div style="font-size: 0.78rem; color: var(--primary); font-weight: 600;">${catName}</div>
                  ${details ? `<div style="font-size: 0.8rem; color: var(--text-gray); margin-top: 2px;">${details}</div>` : ''}
                  ${identifier ? `<div style="font-size: 0.75rem; font-family: monospace; background: white; padding: 2px 6px; border-radius: 4px; display: inline-block; margin-top: 4px; border: 1px solid var(--border);">${identifier}</div>` : ''}
                  <div style="font-size: 0.72rem; color: var(--text-gray); margin-top: 6px;">Assigned: ${safeAssignedDate}</div>
                </div>
              </div>
            `;
          }).join('');
        } else {
          assetsContainer.innerHTML = '<div style="color: var(--text-gray); font-size: 0.9rem; grid-column: 1 / -1; padding: 1rem 0;">No company assets or software licenses currently assigned to your account.</div>';
        }
      } catch (e) {
        assetsContainer.innerHTML = '<div style="color: var(--text-gray); font-size: 0.9rem; grid-column: 1 / -1;">No asset records found.</div>';
      }
    }
  } catch (err) {
    console.error('Error loading profile:', err);
  }

  // Handle password change form
  const passForm = document.getElementById('passwordForm');
  if (passForm) {
    passForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const oldPass = document.getElementById('oldPassword').value;
      const newPass = document.getElementById('newPassword').value;
      const confirmPass = document.getElementById('confirmPassword').value;

      if (newPass !== confirmPass) {
        showToast('New passwords do not match!', 'error');
        return;
      }

      if (newPass.length < 6) {
        showToast('Password must be at least 6 characters long.', 'warning');
        return;
      }

      const submitBtn = passForm.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;

      try {
        const res = await changePassword(session.userId, oldPass, newPass);
        if (res.success) {
          showToast('Password changed successfully!', 'success');
          passForm.reset();
        } else {
          showToast(res.message || 'Failed to change password.', 'error');
        }
      } catch (err) {
        showToast('Error: ' + err.message, 'error');
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }
}
window.initStudentProfilePage = initProfilePage;
