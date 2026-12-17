/**
 * ============================================================
 * Techythrone Academy — Audit Trail Controller (audit-trail.js)
 * ============================================================
 * Displays immutable administrative & operational audit logs:
 * who assigned tasks, created/edited/deactivated/deleted users,
 * changed roles/permissions, managed assets, leaves, and settings.
 * ============================================================
 */

let allAuditLogs = [];
let filteredAuditLogs = [];
let allRateLimitAlerts = [];
let showResolvedRateAlerts = false;
let auditCurrentTab = 'all';
let auditCurrentPage = 1;
const AUDIT_PAGE_SIZE = 25;
let auditLiveListenerBound = false;
let auditAlertsDelegationBound = false;

async function initAuditTrailPage() {
  const session = typeof checkAdmin === 'function' ? checkAdmin() : null;
  if (!session) return;

  const headerUserEl = document.getElementById('headerUserName');
  if (headerUserEl) headerUserEl.textContent = session.userName || 'Admin';

  if (typeof enforcePagePermission === 'function') {
    const allowed = enforcePagePermission('audit-trail');
    if (!allowed) return;
  }

  if (!auditLiveListenerBound) {
    auditLiveListenerBound = true;
    window.addEventListener('techy_audit_updated', () => {
      if (document.getElementById('auditTableBody')) {
        loadAuditTrailData(true);
      }
    });
  }

  if (!auditAlertsDelegationBound) {
    const alertsContainer = document.getElementById('auditAlertsList');
    if (alertsContainer) {
      auditAlertsDelegationBound = true;
      alertsContainer.addEventListener('click', (ev) => {
        const btn = ev.target && ev.target.closest ? ev.target.closest('button[data-alert-action]') : null;
        if (!btn) return;
        const actionType = btn.getAttribute('data-alert-action');
        const formKey = btn.getAttribute('data-form-key') || '';
        const subjectKey = btn.getAttribute('data-subject-key') || '';
        const altSubjectKey = btn.getAttribute('data-alt-subject-key') || '';
        const alertId = btn.getAttribute('data-alert-id') || '';
        if (actionType === 'allow') {
          handleUnlockRateLimitFromUi(formKey, subjectKey, btn, altSubjectKey);
        } else if (actionType === 'dismiss') {
          handleDismissRateLimitAlertFromUi(alertId, formKey, subjectKey, btn);
        }
      });
    }
  }

  auditCurrentTab = 'all';
  auditCurrentPage = 1;
  updateAuditQuickTabsUI();
  await loadAuditTrailData(false);
}

function isCurrentAuditUserAdmin() {
  const session = typeof getSession === 'function' ? getSession() : null;
  if (!session) return false;
  const uid = String(session.userId || '').trim().toUpperCase();
  const cleanRole = String(session.userRole || '').toLowerCase().replace(/[\s_-]+/g, '');
  const tier = typeof getRoleTier === 'function' ? getRoleTier(session.userRole) : 99;
  return uid === 'EMP001' || cleanRole === 'superadmin' || cleanRole === 'admin' || cleanRole === 'administrator' || tier <= 2;
}

function normalizeRateLimitAlertsList(rawList) {
  const list = Array.isArray(rawList) ? rawList : [];
  const byKey = new Map();
  list.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const dateKey = String(item.dateKey || '').slice(0, 10);
    const formKey = String(item.formKey || '').trim();
    const subjectKey = String(item.subjectKey || '').trim().toLowerCase();
    const key = String(item.alertId || `${dateKey}:${formKey}:${subjectKey}`);
    if (!key) return;
    const prev = byKey.get(key);
    if (!prev || Number(item.blockedAttempts || 0) >= Number(prev.blockedAttempts || 0)) {
      byKey.set(key, {
        ...item,
        dateKey,
        formKey,
        subjectKey,
        status: String(item.status || 'active').toLowerCase()
      });
    }
  });
  return Array.from(byKey.values()).sort((a, b) => {
    if (a.status === 'active' && b.status !== 'active') return -1;
    if (a.status !== 'active' && b.status === 'active') return 1;
    return String(b.lastBlockedAt || '').localeCompare(String(a.lastBlockedAt || ''));
  });
}

function getCachedEmployeesForAuditLookup() {
  try {
    const raw = JSON.parse(localStorage.getItem('techy_employees') || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch (_) {
    return [];
  }
}

function resolveRateAlertIdentity(alert) {
  const safe = alert && typeof alert === 'object' ? alert : {};
  const formKey = String(safe.formKey || '').trim();
  const isLogin = formKey === 'login';
  const rawSubject = String(safe.subjectKey || '').trim();
  const cleanSubject = rawSubject.toLowerCase();
  const rawUserId = String(safe.userId || '').trim();
  const rawEmail = String(safe.email || (isLogin ? rawSubject : '') || '').trim().toLowerCase();

  const emps = getCachedEmployeesForAuditLookup();
  const matchedEmp = emps.find((e) => {
    if (!e) return false;
    const eid = String(e.id || '').trim().toLowerCase();
    const eEmail = String(e.email || '').trim().toLowerCase();
    return (
      (rawUserId && eid === rawUserId.toLowerCase()) ||
      (rawEmail && eEmail === rawEmail) ||
      (cleanSubject && (eid === cleanSubject || eEmail === cleanSubject))
    );
  }) || null;

  const userId = rawUserId || (matchedEmp && matchedEmp.id ? String(matchedEmp.id).trim() : '') || (!isLogin && rawSubject ? rawSubject.toUpperCase() : '');
  const loginEmail = rawEmail || (matchedEmp && matchedEmp.email ? String(matchedEmp.email).trim().toLowerCase() : '') || (isLogin ? rawSubject : '');
  const role = String((matchedEmp && matchedEmp.role) || safe.userRole || '').trim();

  let displayName = '';
  if (matchedEmp && matchedEmp.name) {
    displayName = String(matchedEmp.name).trim();
  } else if (safe.userName && (!loginEmail || String(safe.userName).trim().toLowerCase() !== loginEmail.toLowerCase())) {
    displayName = String(safe.userName).trim();
  } else if (isLogin) {
    displayName = loginEmail ? `Unregistered Login (${loginEmail})` : 'Unknown Login User';
  } else {
    displayName = userId || rawSubject || 'Unknown User';
  }

  return {
    isLogin,
    userId,
    loginEmail,
    role,
    displayName,
    matchedEmp,
  };
}

async function refreshAuditTrail() {
  const btn = document.getElementById('auditRefreshBtn');
  if (btn) btn.disabled = true;
  try {
    await loadAuditTrailData(false);
    if (typeof showToast === 'function') {
      showToast('Audit trail refreshed.', 'success');
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function loadAuditTrailData(silent) {
  const tbody = document.getElementById('auditTableBody');
  if (!silent && tbody) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="text-center" style="padding: 2.75rem; color: #64748B;">
          Loading audit trail records...
        </td>
      </tr>
    `;
  }

  try {
    // Warm up employees and tasks caches in parallel if missing, so names and historical assignments resolve accurately
    const warmCalls = [];
    if (typeof getEmployees === 'function' && !localStorage.getItem('techy_employees')) {
      warmCalls.push(getEmployees().catch(() => null));
    }
    if (typeof getTasks === 'function' && !localStorage.getItem('techy_tasks')) {
      warmCalls.push(getTasks().catch(() => null));
    }
    if (warmCalls.length > 0) {
      await Promise.all(warmCalls);
    }

    const [auditRes, alertsRes] = await Promise.all([
      typeof getAuditLogs === 'function'
        ? getAuditLogs({ limit: 500 }).catch(() => ({ success: false, data: [] }))
        : Promise.resolve({ success: true, data: [] }),
      typeof getRateLimitAlerts === 'function'
        ? getRateLimitAlerts(true).catch(() => ({ success: false, data: [] }))
        : Promise.resolve({ success: true, data: [] })
    ]);

    if (auditRes && auditRes.success && Array.isArray(auditRes.data)) {
      allAuditLogs = auditRes.data;
    } else if (typeof mergeAndNormalizeAuditLogs === 'function') {
      allAuditLogs = mergeAndNormalizeAuditLogs([]);
    } else {
      allAuditLogs = [];
    }

    allRateLimitAlerts = alertsRes && alertsRes.success && Array.isArray(alertsRes.data)
      ? normalizeRateLimitAlertsList(alertsRes.data)
      : [];

    const activeCount = allRateLimitAlerts.filter((a) => a.status === 'active').length;
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('techy_rate_alerts_updated', { detail: { activeCount } }));
    }

    populateManualResetUserOptions();
    renderRateLimitAlertsPanel();
    populateAuditActorFilter();
    updateAuditKpis();
    renderAuditTrailTable(1);
  } catch (err) {
    console.error('[AuditTrail] Load error:', err);
    if (tbody) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="text-center" style="padding: 2.5rem; color: #DC2626;">
            Unable to load audit trail logs. Please click Refresh to try again.
          </td>
        </tr>
      `;
    }
  }
}

function populateAuditActorFilter() {
  const select = document.getElementById('auditActorFilter');
  if (!select) return;
  const prevVal = select.value || 'all';

  const actorsMap = new Map();
  allAuditLogs.forEach((log) => {
    const id = String(log.actorId || '').trim();
    const name = String(log.actorName || id || 'Unknown').trim();
    if (id && !actorsMap.has(id)) {
      actorsMap.set(id, name);
    }
  });

  const sortedActors = Array.from(actorsMap.entries()).sort((a, b) =>
    a[1].localeCompare(b[1])
  );

  select.innerHTML = '<option value="all">All Performed By</option>';
  sortedActors.forEach(([id, name]) => {
    const opt = document.createElement('option');
    opt.value = id;
    opt.textContent = id === 'SYSTEM' ? name : `${name} (${id})`;
    select.appendChild(opt);
  });

  if (prevVal && (prevVal === 'all' || actorsMap.has(prevVal))) {
    select.value = prevVal;
  }
}

function updateAuditKpis() {
  const total = allAuditLogs.length;
  const userActions = allAuditLogs.filter((l) => l.module === 'Users').length;
  const taskActions = allAuditLogs.filter((l) => l.module === 'Tasks').length;
  const criticalActions = allAuditLogs.filter((l) =>
    l.severity === 'danger' ||
    l.action === 'USER_DEACTIVATED' ||
    l.action === 'USER_DELETED' ||
    l.action === 'TASK_DELETED' ||
    l.action === 'ROLE_DELETED' ||
    l.action === 'BRANCH_DELETED' ||
    l.action === 'ASSET_DELETED' ||
    l.action === 'RATE_LIMIT_REPEAT_BLOCKED' ||
    l.action === 'RATE_LIMIT_LOGIN_LOCKED'
  ).length;

  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  };

  setTxt('auditStatTotal', total);
  setTxt('auditStatUsers', userActions);
  setTxt('auditStatTasks', taskActions);
  setTxt('auditStatCritical', criticalActions);

  const activeAlertsCount = allRateLimitAlerts.filter((a) => a.status === 'active').length;
  const tabBadge = document.getElementById('auditAlertsTabCount');
  if (tabBadge) {
    tabBadge.textContent = String(activeAlertsCount);
    tabBadge.style.display = activeAlertsCount > 0 ? 'inline-flex' : 'none';
  }

  const uniqueActors = new Set(allAuditLogs.map((l) => l.actorId).filter(Boolean)).size;
  const subEl = document.getElementById('auditStatTotalSub');
  if (subEl) {
    const actorSummary = uniqueActors > 0
      ? `Across ${uniqueActors} active ${uniqueActors === 1 ? 'user' : 'users'}`
      : 'All tracked modules';
    subEl.textContent = activeAlertsCount > 0
      ? `${actorSummary} · ${activeAlertsCount} rate-limit ${activeAlertsCount === 1 ? 'alert' : 'alerts'}`
      : actorSummary;
  }
}

function toggleShowResolvedRateAlerts() {
  showResolvedRateAlerts = !showResolvedRateAlerts;
  renderRateLimitAlertsPanel();
}

function populateManualResetUserOptions() {
  const sel = document.getElementById('auditManualResetSelect');
  if (!sel) return;
  const bar = document.getElementById('auditManualResetBar');
  const callerIsAdmin = isCurrentAuditUserAdmin();
  if (bar) {
    bar.style.display = callerIsAdmin ? 'flex' : 'none';
  }
  if (!callerIsAdmin) return;

  const prevVal = sel.value || '';
  const emps = getCachedEmployeesForAuditLookup().slice().sort((a, b) => {
    const ra = String(a?.role || '').toLowerCase();
    const rb = String(b?.role || '').toLowerCase();
    const aAdm = ra === 'superadmin' || ra === 'admin' ? 0 : 1;
    const bAdm = rb === 'superadmin' || rb === 'admin' ? 0 : 1;
    if (aAdm !== bAdm) return aAdm - bAdm;
    return String(a?.name || a?.id || '').localeCompare(String(b?.name || b?.id || ''));
  });

  sel.innerHTML = '<option value="">-- Select User or Admin --</option>';
  emps.forEach((emp) => {
    if (!emp || (!emp.email && !emp.id)) return;
    const primaryKey = String(emp.email || emp.id).trim();
    const roleLabel = String(emp.role || 'user').trim();
    const idPart = emp.id ? String(emp.id).trim() : '';
    const emailPart = emp.email ? String(emp.email).trim() : '';
    const opt = document.createElement('option');
    opt.value = primaryKey;
    opt.textContent = `${emp.name || primaryKey} (${roleLabel}${idPart ? ` · ${idPart}` : ''}${emailPart ? ` · ${emailPart}` : ''})`;
    sel.appendChild(opt);
  });

  if (prevVal && Array.from(sel.options).some((o) => o.value === prevVal)) {
    sel.value = prevVal;
  }
}

async function handleManualResetFromUi() {
  if (!isCurrentAuditUserAdmin()) {
    if (typeof showToast === 'function') {
      showToast('Only Admins or Super Admins can reset user or admin rate limits.', 'error');
    }
    return;
  }
  const selectEl = document.getElementById('auditManualResetSelect');
  const inputEl = document.getElementById('auditManualResetInput');
  const scopeEl = document.getElementById('auditManualResetScope');
  const btn = document.getElementById('auditManualResetBtn');

  const rawTarget = String((inputEl && inputEl.value) || (selectEl && selectEl.value) || '').trim();
  const formKey = String((scopeEl && scopeEl.value) || 'all').trim();
  if (!rawTarget) {
    if (typeof showToast === 'function') {
      showToast('Please select a user/admin or enter a Login ID / Employee ID.', 'warning');
    }
    if (inputEl) inputEl.focus();
    return;
  }

  const emps = getCachedEmployeesForAuditLookup();
  const cleanTarget = rawTarget.toLowerCase();
  const matchedEmp = emps.find((e) =>
    e && (
      String(e.id || '').trim().toLowerCase() === cleanTarget ||
      String(e.email || '').trim().toLowerCase() === cleanTarget
    )
  ) || null;

  let altSubjectKey = '';
  if (matchedEmp) {
    const eid = String(matchedEmp.id || '').trim();
    const ee = String(matchedEmp.email || '').trim().toLowerCase();
    altSubjectKey = cleanTarget === ee ? eid : ee;
  }

  const ok = await handleUnlockRateLimitFromUi(formKey, rawTarget, btn, altSubjectKey);
  if (ok && inputEl) {
    inputEl.value = '';
    if (selectEl) selectEl.value = '';
  }
}

function renderRateLimitAlertsPanel() {
  const panel = document.getElementById('auditAlertsPanel');
  const listEl = document.getElementById('auditAlertsList');
  const countEl = document.getElementById('auditAlertsCountText');
  const toggleBtn = document.getElementById('auditAlertsHistoryToggle');
  if (!listEl) return;

  const activeAlerts = allRateLimitAlerts.filter((a) => a.status === 'active');
  const resolvedAlerts = allRateLimitAlerts.filter((a) => a.status !== 'active');
  const visibleAlerts = showResolvedRateAlerts ? allRateLimitAlerts : activeAlerts;

  if (panel) {
    panel.classList.toggle('has-active', activeAlerts.length > 0);
  }
  if (countEl) {
    countEl.textContent = activeAlerts.length === 0
      ? (resolvedAlerts.length > 0 ? `0 active · ${resolvedAlerts.length} resolved today` : '0 active alerts')
      : `${activeAlerts.length} active ${activeAlerts.length === 1 ? 'alert' : 'alerts'}`;
  }
  if (toggleBtn) {
    toggleBtn.textContent = showResolvedRateAlerts
      ? 'Active Only'
      : (resolvedAlerts.length > 0 ? `Show Resolved (${resolvedAlerts.length})` : 'Show Resolved');
  }

  const esc = typeof escapeHtml === 'function'
    ? escapeHtml
    : (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  if (visibleAlerts.length === 0) {
    const checkSvg = typeof lucideIcon === 'function' ? lucideIcon('check-circle', 16) : '';
    listEl.innerHTML = `
      <div class="audit-alerts-empty">
        <span class="audit-alerts-empty-msg">
          <span class="audit-alerts-empty-check" aria-hidden="true">${checkSvg}</span>
          <span>No active rate-limit locks or violations require permission right now.</span>
        </span>
      </div>
    `;
    return;
  }

  const callerIsAdmin = isCurrentAuditUserAdmin();
  const unlockSvg = typeof lucideIcon === 'function' ? lucideIcon('unlock', 14) : '';
  const xSvg = typeof lucideIcon === 'function' ? lucideIcon('x', 14) : '';
  const alertSvg = typeof lucideIcon === 'function' ? lucideIcon('shield-alert', 14) : '';

  listEl.innerHTML = `<div class="audit-alerts-list">${visibleAlerts.map((alert) => {
    const isActive = alert.status === 'active';
    const identity = resolveRateAlertIdentity(alert);
    const displayName = identity.displayName;
    const repeatNum = Math.max(0, Number(alert.repeatCount || 0));
    const lastTs = formatAuditTimestampParts(alert.lastBlockedAt || alert.firstBlockedAt);
    const cleanRole = String(identity.role || '').toLowerCase().replace(/[\s_-]+/g, '');
    const isTargetAdmin = cleanRole === 'superadmin' || cleanRole === 'admin' || cleanRole === 'administrator';
    const altSubjectKey = identity.isLogin ? (identity.userId || '') : (identity.loginEmail || '');

    const idBadgeHtml = identity.isLogin && identity.loginEmail
      ? `<span class="audit-alert-login-id">Trying Login ID: <strong>${esc(identity.loginEmail)}</strong></span>`
      : (identity.userId
          ? `<span class="audit-alert-login-id">Account ID: <strong>${esc(identity.userId)}</strong></span>`
          : '');

    const rolePillHtml = identity.role && identity.role !== 'guest'
      ? `<span class="audit-alert-role-pill${isTargetAdmin ? ' is-admin' : ''}">${esc(identity.role)}</span>`
      : (identity.isLogin && !identity.matchedEmp
          ? `<span class="audit-alert-role-pill is-unregistered">Unregistered Login</span>`
          : '');

    const metaParts = [
      alert.formLabel || alert.formKey || 'Protected Form',
      identity.isLogin && identity.userId ? `Emp ID: ${identity.userId}` : '',
      !identity.isLogin && identity.loginEmail ? `Login ID: ${identity.loginEmail}` : '',
    ].filter(Boolean);

    const retrySummaryText = repeatNum > 0
      ? `${repeatNum} blocked ${repeatNum === 1 ? 'retry' : 'retries'} after 3/day limit`
      : '3/3 failed logins reached today — Login locked';

    let actionsHtml = '';
    if (isActive) {
      if (callerIsAdmin) {
        actionsHtml = `
          <button
            type="button"
            class="audit-alert-btn-allow"
            data-alert-action="allow"
            data-form-key="${esc(alert.formKey)}"
            data-subject-key="${esc(alert.subjectKey)}"
            data-alt-subject-key="${esc(altSubjectKey)}"
          >
            ${unlockSvg}<span>Reset &amp; Allow Again</span>
          </button>
          <button
            type="button"
            class="audit-alert-btn-dismiss"
            data-alert-action="dismiss"
            data-alert-id="${esc(alert.alertId)}"
            data-form-key="${esc(alert.formKey)}"
            data-subject-key="${esc(alert.subjectKey)}"
          >
            ${xSvg}<span>Dismiss</span>
          </button>
        `;
      } else {
        actionsHtml = `<span class="audit-alert-resolved-note is-dismissed">Admin permission required</span>`;
      }
    } else {
      const resolvedParts = formatAuditTimestampParts(alert.resolvedAt);
      const actorLabel = alert.resolvedByName || alert.resolvedBy || 'Admin';
      const statusText = alert.status === 'unlocked'
        ? `Reset & allowed by ${actorLabel}${resolvedParts.timeText ? ` · ${resolvedParts.timeText}` : ''}`
        : `Dismissed by ${actorLabel}${resolvedParts.timeText ? ` · ${resolvedParts.timeText}` : ''}`;
      actionsHtml = `<span class="audit-alert-resolved-note ${alert.status === 'dismissed' ? 'is-dismissed' : ''}">${esc(statusText)}</span>`;
    }

    return `
      <div class="audit-alert-row${isActive ? '' : ' is-resolved'}">
        <div class="audit-alert-user">
          <div class="audit-alert-user-name">${esc(displayName)} ${rolePillHtml}</div>
          <div class="audit-alert-meta">
            ${idBadgeHtml}
            ${idBadgeHtml && metaParts.length > 0 ? '<span aria-hidden="true">·</span>' : ''}
            ${metaParts.map((part) => `<span>${esc(part)}</span>`).join('<span aria-hidden="true">·</span>')}
          </div>
        </div>
        <div class="audit-alert-metrics">
          <div class="audit-alert-retries">${alertSvg}<span>${esc(retrySummaryText)}</span></div>
          <div class="audit-alert-time">Last attempt: ${esc(lastTs.dateText)} ${esc(lastTs.timeText)}${lastTs.relativeText ? ` · ${esc(lastTs.relativeText)}` : ''}</div>
        </div>
        <div class="audit-alert-actions">
          ${actionsHtml}
        </div>
      </div>
    `;
  }).join('')}</div>`;
}

async function handleUnlockRateLimitFromUi(formKey, subjectKey, triggerBtn, altSubjectKey) {
  if (!formKey || !subjectKey) return;
  if (!isCurrentAuditUserAdmin()) {
    if (typeof showToast === 'function') {
      showToast('Only Admins or Super Admins can reset user or admin rate limits.', 'error');
    }
    return;
  }

  const origHtml = triggerBtn ? triggerBtn.innerHTML : '';
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.textContent = 'Resetting...';
  }
  try {
    const extra = altSubjectKey ? { altSubjectKey } : {};
    const res = typeof unlockRateLimit === 'function'
      ? await unlockRateLimit(formKey, subjectKey, extra)
      : { success: false, message: 'Unlock API is unavailable.' };
    if (res && res.success) {
      if (typeof showToast === 'function') {
        showToast(res.message || 'Permission granted: quota reset to 0/3 for today.', 'success');
      }
      await loadAuditTrailData(true);
      return true;
    } else {
      if (typeof showToast === 'function') {
        showToast((res && res.message) || 'Failed to reset rate limit.', 'error');
      }
      return false;
    }
  } finally {
    if (triggerBtn && document.body.contains(triggerBtn)) {
      triggerBtn.disabled = false;
      triggerBtn.innerHTML = origHtml;
    }
  }
}

async function handleDismissRateLimitAlertFromUi(alertId, formKey, subjectKey, triggerBtn) {
  if (!isCurrentAuditUserAdmin()) {
    if (typeof showToast === 'function') {
      showToast('Only Admins or Super Admins can dismiss rate-limit alerts.', 'error');
    }
    return;
  }
  if (triggerBtn) triggerBtn.disabled = true;
  try {
    const res = typeof dismissRateLimitAlert === 'function'
      ? await dismissRateLimitAlert(alertId, formKey, subjectKey)
      : { success: false, message: 'Dismiss API is unavailable.' };
    if (res && res.success) {
      if (typeof showToast === 'function') {
        showToast('Rate-limit alert dismissed.', 'info');
      }
      await loadAuditTrailData(true);
    } else if (typeof showToast === 'function') {
      showToast((res && res.message) || 'Could not dismiss alert.', 'error');
    }
  } finally {
    if (triggerBtn && document.body.contains(triggerBtn)) {
      triggerBtn.disabled = false;
    }
  }
}

function setAuditQuickTab(tabKey) {
  auditCurrentTab = tabKey || 'all';
  updateAuditQuickTabsUI();
  renderAuditTrailTable(1);
}

function updateAuditQuickTabsUI() {
  document.querySelectorAll('.audit-seg-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-audit-tab') === auditCurrentTab);
  });
}

function getAuditInitials(name) {
  const clean = String(name || '').trim();
  if (!clean) return '?';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatAuditTimestampParts(isoStr) {
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) {
    return { dateText: String(isoStr || '—'), timeText: '', relativeText: '' };
  }
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dateText = `${months[d.getMonth()]} ${String(d.getDate()).padStart(2, '0')}, ${d.getFullYear()}`;
  const timeText = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  const diffMs = Date.now() - d.getTime();
  let relativeText = '';
  if (diffMs >= 0 && diffMs < 60000) {
    relativeText = 'Just now';
  } else if (diffMs >= 60000 && diffMs < 3600000) {
    relativeText = `${Math.floor(diffMs / 60000)}m ago`;
  } else if (diffMs >= 3600000 && diffMs < 86400000) {
    relativeText = `${Math.floor(diffMs / 3600000)}h ago`;
  } else if (diffMs >= 86400000 && diffMs < 86400000 * 7) {
    relativeText = `${Math.floor(diffMs / 86400000)}d ago`;
  }

  return { dateText, timeText, relativeText };
}

function getAuditActionBadgeHtml(log) {
  const sev = String(log.severity || 'info').toLowerCase();
  const action = String(log.action || '');
  const label = typeof escapeHtml === 'function'
    ? escapeHtml(log.actionLabel || action)
    : String(log.actionLabel || action);

  let iconName = 'activity';
  if (action === 'USER_LOGIN') iconName = 'log-in';
  else if (action === 'USER_LOGOUT') iconName = 'log-out';
  else if (action === 'RATE_LIMIT_REPEAT_BLOCKED' || action === 'RATE_LIMIT_LOGIN_LOCKED') iconName = 'shield-alert';
  else if (action === 'RATE_LIMIT_OVERRIDE_GRANTED') iconName = 'unlock';
  else if (action === 'RATE_LIMIT_ALERT_DISMISSED') iconName = 'bell-off';
  else if (action.includes('DELETED')) iconName = 'trash-2';
  else if (action.includes('DEACTIVATED')) iconName = 'user-x';
  else if (action.includes('CREATED') || action.includes('ADDED') || action.includes('ACTIVATED')) iconName = 'plus-circle';
  else if (action.includes('ASSIGNED')) iconName = 'user-check';
  else if (action.includes('PERMISSIONS') || action.includes('SETTINGS') || action.includes('BACKEND')) iconName = 'shield';
  else if (action.includes('APPROVED')) iconName = 'check-circle';
  else if (action.includes('REJECTED')) iconName = 'x-circle';
  else if (action.includes('UPDATED')) iconName = 'edit-3';

  const iconHtml = typeof lucideIcon === 'function' ? lucideIcon(iconName, 12) : '';
  const cls = sev === 'danger'
    ? 'audit-action-tag danger'
    : sev === 'warning'
    ? 'audit-action-tag warning'
    : sev === 'success'
    ? 'audit-action-tag success'
    : 'audit-action-tag info';

  return `<span class="${cls}">${iconHtml}<span>${label}</span></span>`;
}

function renderAuditTrailTable(pageOverride) {
  if (typeof pageOverride === 'number' && pageOverride >= 1) {
    auditCurrentPage = pageOverride;
  }

  const tbody = document.getElementById('auditTableBody');
  if (!tbody) return;

  const searchVal = (document.getElementById('auditSearchInput')?.value || '').toLowerCase().trim();
  const moduleVal = document.getElementById('auditModuleFilter')?.value || 'all';
  const actionVal = document.getElementById('auditActionFilter')?.value || 'all';
  const actorVal = document.getElementById('auditActorFilter')?.value || 'all';
  const dateVal = document.getElementById('auditDateFilter')?.value || 'all';

  const nowMs = Date.now();
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayStartMs = todayStart.getTime();

  filteredAuditLogs = allAuditLogs.filter((log) => {
    // Quick segmented tab filter
    if (auditCurrentTab === 'auth' && log.module !== 'Authentication' && log.action !== 'USER_LOGIN' && log.action !== 'USER_LOGOUT') return false;
    if (auditCurrentTab === 'alerts' && log.module !== 'Rate Limits' && !String(log.action || '').startsWith('RATE_LIMIT_')) return false;
    if (auditCurrentTab === 'users' && log.module !== 'Users') return false;
    if (auditCurrentTab === 'tasks' && log.module !== 'Tasks') return false;
    if (auditCurrentTab === 'roles' && log.module !== 'Roles') return false;
    if (auditCurrentTab === 'critical') {
      const isCrit =
        log.severity === 'danger' ||
        log.action === 'USER_DEACTIVATED' ||
        log.action === 'BRANCH_STATUS_UPDATED' ||
        log.action === 'ROLE_PERMISSIONS_UPDATED' ||
        log.action === 'RATE_LIMIT_REPEAT_BLOCKED' ||
        log.action === 'RATE_LIMIT_LOGIN_LOCKED';
      if (!isCrit) return false;
    }

    // Module filter
    if (moduleVal !== 'all' && log.module !== moduleVal) return false;

    // Action filter
    if (actionVal !== 'all' && log.action !== actionVal) return false;

    // Actor filter
    if (actorVal !== 'all' && String(log.actorId) !== String(actorVal)) return false;

    // Date filter
    if (dateVal !== 'all') {
      const tsMs = new Date(log.timestamp).getTime();
      if (isNaN(tsMs)) return false;
      if (dateVal === 'today' && tsMs < todayStartMs) return false;
      if (dateVal === '7d' && tsMs < nowMs - 7 * 86400000) return false;
      if (dateVal === '30d' && tsMs < nowMs - 30 * 86400000) return false;
    }

    // Search query
    if (searchVal) {
      const haystack = [
        log.logId,
        log.actorId,
        log.actorName,
        log.actorRole,
        log.module,
        log.action,
        log.actionLabel,
        log.targetType,
        log.targetId,
        log.targetName,
        log.summary
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(searchVal)) return false;
    }

    return true;
  });

  const countEl = document.getElementById('auditCountSummary');
  if (countEl) {
    if (filteredAuditLogs.length === allAuditLogs.length) {
      countEl.textContent = `${filteredAuditLogs.length} ${filteredAuditLogs.length === 1 ? 'event' : 'events'}`;
    } else {
      countEl.textContent = `Showing ${filteredAuditLogs.length} of ${allAuditLogs.length}`;
    }
  }

  const totalPages = Math.max(1, Math.ceil(filteredAuditLogs.length / AUDIT_PAGE_SIZE));
  if (auditCurrentPage > totalPages) auditCurrentPage = totalPages;

  const startIdx = (auditCurrentPage - 1) * AUDIT_PAGE_SIZE;
  const pageItems = filteredAuditLogs.slice(startIdx, startIdx + AUDIT_PAGE_SIZE);

  const pagBar = document.getElementById('auditPaginationBar');
  if (pagBar) {
    if (filteredAuditLogs.length === 0) {
      pagBar.style.display = 'none';
    } else {
      pagBar.style.display = 'flex';
      const endIdx = Math.min(filteredAuditLogs.length, startIdx + pageItems.length);
      const infoEl = document.getElementById('auditPageInfo');
      const numEl = document.getElementById('auditPageNumLabel');
      const prevBtn = document.getElementById('auditPrevPageBtn');
      const nextBtn = document.getElementById('auditNextPageBtn');
      if (infoEl) infoEl.textContent = `Showing ${startIdx + 1}–${endIdx} of ${filteredAuditLogs.length} events`;
      if (numEl) numEl.textContent = `Page ${auditCurrentPage} of ${totalPages}`;
      if (prevBtn) prevBtn.disabled = auditCurrentPage <= 1;
      if (nextBtn) nextBtn.disabled = auditCurrentPage >= totalPages;
    }
  }

  if (pageItems.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="text-center" style="padding: 3.5rem 1.5rem;">
          <div style="display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;border-radius:12px;background:#F8FAFC;border:1px solid #E2E8F0;color:#64748B;margin-bottom:0.75rem;">
            ${typeof lucideIcon === 'function' ? lucideIcon('history', 22) : ''}
          </div>
          <div style="font-size: 0.96rem; font-weight: 600; color: #334155;">No audit records match your filters</div>
          <div style="font-size: 0.82rem; color: #94A3B8; margin-top: 4px; max-width: 440px; margin-left: auto; margin-right: auto;">
            Administrative actions such as assigning tasks, creating, editing, deactivating, or deleting users are automatically logged here.
          </div>
        </td>
      </tr>
    `;
    return;
  }

  const esc = typeof escapeHtml === 'function'
    ? escapeHtml
    : (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  tbody.innerHTML = pageItems.map((log) => {
    const ts = formatAuditTimestampParts(log.timestamp);
    const initials = getAuditInitials(log.actorName);
    const actionBadge = getAuditActionBadgeHtml(log);
    const detailsObj = log.details && typeof log.details === 'object' ? log.details : {};
    const loginIdVal = String(
      detailsObj.loginId ||
      detailsObj.email ||
      (detailsObj.formKey === 'login' ? (detailsObj.subjectKey || log.targetId) : '') ||
      ''
    ).trim();
    const showLoginIdLine = Boolean(
      loginIdVal &&
      (
        log.action === 'USER_LOGIN' ||
        log.action === 'USER_LOGOUT' ||
        String(log.action || '').startsWith('RATE_LIMIT_')
      )
    );
    const targetHeadline = log.targetName
      ? `${esc(log.targetName)}${log.targetId ? ` <span class="audit-target-id">${esc(log.targetId)}</span>` : ''}`
      : (log.targetId ? `<span class="audit-target-id">${esc(log.targetId)}</span>` : '—');

    return `
      <tr>
        <td>
          <div class="audit-ts-date">${esc(ts.dateText)}</div>
          <div class="audit-ts-time">${esc(ts.timeText)}${ts.relativeText ? ` · ${esc(ts.relativeText)}` : ''}</div>
        </td>
        <td>
          <div class="audit-actor-cell">
            <div class="audit-actor-avatar" aria-hidden="true">${esc(initials)}</div>
            <div class="audit-actor-meta">
              <div class="audit-actor-name" title="${esc(log.actorName)}">${esc(log.actorName)}</div>
              <div class="audit-actor-sub" title="${esc(log.actorRole)} · ${esc(log.actorId)}">
                ${esc(log.actorRole)} · ${esc(log.actorId)}
              </div>
            </div>
          </div>
        </td>
        <td>${actionBadge}</td>
        <td>
          <span class="audit-module-text">${esc(log.module)}</span>
        </td>
        <td>
          <div class="audit-target-title">${targetHeadline}</div>
          ${showLoginIdLine ? `<div class="audit-login-id-note">Login ID: <strong>${esc(loginIdVal)}</strong></div>` : ''}
          <div class="audit-summary-text" title="${esc(log.summary)}">${esc(log.summary || '—')}</div>
        </td>
        <td>
          <div class="audit-actions-cell">
            <button
              type="button"
              class="audit-inspect-btn"
              onclick="openAuditDetailModal('${esc(log.logId)}')"
              title="Inspect full event record"
            >
              ${typeof lucideIcon === 'function' ? lucideIcon('eye', 13) : ''} Inspect
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function changeAuditPage(delta) {
  const totalPages = Math.max(1, Math.ceil(filteredAuditLogs.length / AUDIT_PAGE_SIZE));
  const next = Math.min(totalPages, Math.max(1, auditCurrentPage + delta));
  if (next !== auditCurrentPage) {
    renderAuditTrailTable(next);
  }
}

function openAuditDetailModal(logId) {
  const log = allAuditLogs.find((l) => String(l.logId) === String(logId));
  if (!log) return;

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  const d = new Date(log.timestamp);
  const localTs = isNaN(d.getTime()) ? String(log.timestamp || '—') : d.toLocaleString();
  const utcTs = isNaN(d.getTime()) ? '—' : d.toISOString();

  setText('auditModalLogId', log.logId || '—');
  setText('auditModalTitle', log.actionLabel || log.action || 'Audit Event');
  setText('auditModalSummary', log.summary || '—');
  setText('auditModalActorName', log.actorName || 'Unknown');
  setText('auditModalActorMeta', `${log.actorRole || 'Admin'} · ID: ${log.actorId || '—'}`);
  setText('auditModalTargetName', log.targetName || log.targetId || '—');
  setText('auditModalTargetMeta', `${log.targetType || 'Record'}${log.targetId ? ` · ID: ${log.targetId}` : ''}`);
  setText('auditModalTimestampLocal', localTs);
  setText('auditModalTimestampUtc', utcTs);
  setText('auditModalModule', log.module || 'System');
  setText('auditModalActionCode', log.action || '—');

  const detailsContainer = document.getElementById('auditModalDetailsTable');
  if (detailsContainer) {
    const esc = typeof escapeHtml === 'function'
      ? escapeHtml
      : (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const detailsObj = log.details && typeof log.details === 'object' ? log.details : {};
    const entries = Object.entries(detailsObj).filter(([, v]) => v !== undefined && v !== null && v !== '');

    if (entries.length === 0) {
      detailsContainer.innerHTML = '<div class="audit-details-empty">No additional structured metadata recorded for this event.</div>';
    } else {
      const formatKey = (k) =>
        String(k)
          .replace(/([A-Z])/g, ' $1')
          .replace(/[_-]+/g, ' ')
          .replace(/^./, (c) => c.toUpperCase())
          .trim();

      const formatVal = (v) => {
        if (Array.isArray(v)) return v.length ? v.join(', ') : 'None';
        if (typeof v === 'object') return JSON.stringify(v);
        return String(v);
      };

      detailsContainer.innerHTML = entries
        .map(
          ([k, v]) => `
            <div class="audit-kv-row">
              <div class="audit-kv-key">${esc(formatKey(k))}</div>
              <div class="audit-kv-val">${esc(formatVal(v))}</div>
            </div>
          `
        )
        .join('');
    }
  }

  const modalUnlockBtn = document.getElementById('auditModalUnlockBtn');
  if (modalUnlockBtn) {
    let matchingAlert = null;
    if ((log.action === 'RATE_LIMIT_REPEAT_BLOCKED' || log.action === 'RATE_LIMIT_LOGIN_LOCKED') && isCurrentAuditUserAdmin()) {
      const detailsObj = log.details && typeof log.details === 'object' ? log.details : {};
      const detAlertId = String(detailsObj.alertId || '').trim();
      const detFormKey = String(detailsObj.formKey || '').trim();
      const detSubjectKey = String(detailsObj.subjectKey || log.targetId || '').trim().toLowerCase();
      matchingAlert = allRateLimitAlerts.find(
        (a) => a && a.status === 'active' && (
          (detAlertId && a.alertId === detAlertId) ||
          (detFormKey && detSubjectKey && a.formKey === detFormKey && String(a.subjectKey || '').toLowerCase() === detSubjectKey)
        )
      ) || null;
    }
    if (matchingAlert) {
      modalUnlockBtn.style.display = 'inline-flex';
      modalUnlockBtn.onclick = async () => {
        const ok = await handleUnlockRateLimitFromUi(matchingAlert.formKey, matchingAlert.subjectKey, modalUnlockBtn);
        if (ok) closeAuditDetailModal();
      };
    } else {
      modalUnlockBtn.style.display = 'none';
      modalUnlockBtn.onclick = null;
    }
  }

  const modal = document.getElementById('auditDetailModal');
  if (modal) modal.style.display = 'flex';
}

function closeAuditDetailModal() {
  const modal = document.getElementById('auditDetailModal');
  if (modal) modal.style.display = 'none';
}

function exportAuditTrailCsv() {
  const rows = filteredAuditLogs.length > 0 ? filteredAuditLogs : allAuditLogs;
  if (!rows || rows.length === 0) {
    if (typeof showToast === 'function') {
      showToast('No audit records available to export.', 'warning');
    }
    return;
  }

  const csvCell = (val) => {
    let str = String(val === undefined || val === null ? '' : val).replace(/\u0000/g, '');
    if (/^[\t\r\n]/.test(str) || /^[\s\t\r\n]*[=+\-@|]/.test(str)) {
      str = "'" + str;
    }
    return `"${str.replace(/"/g, '""')}"`;
  };

  const headers = [
    'Event ID',
    'Timestamp (UTC)',
    'Performed By',
    'Actor ID',
    'Actor Role',
    'Module',
    'Action',
    'Target Type',
    'Target ID',
    'Target Name',
    'Summary'
  ];

  const lines = [
    headers.map(csvCell).join(','),
    ...rows.map((r) =>
      [
        r.logId,
        r.timestamp,
        r.actorName,
        r.actorId,
        r.actorRole,
        r.module,
        r.actionLabel || r.action,
        r.targetType,
        r.targetId,
        r.targetName,
        r.summary
      ]
        .map(csvCell)
        .join(',')
    )
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const today = new Date().toISOString().split('T')[0];
  link.href = url;
  link.download = `audit-trail-${today}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  if (typeof showToast === 'function') {
    showToast(`Exported ${rows.length} audit records to CSV.`, 'success');
  }
}

if (typeof window !== 'undefined') {
  window.initAuditTrailPage = initAuditTrailPage;
  window.refreshAuditTrail = refreshAuditTrail;
  window.setAuditQuickTab = setAuditQuickTab;
  window.renderAuditTrailTable = renderAuditTrailTable;
  window.changeAuditPage = changeAuditPage;
  window.openAuditDetailModal = openAuditDetailModal;
  window.closeAuditDetailModal = closeAuditDetailModal;
  window.exportAuditTrailCsv = exportAuditTrailCsv;
  window.toggleShowResolvedRateAlerts = toggleShowResolvedRateAlerts;
  window.handleUnlockRateLimitFromUi = handleUnlockRateLimitFromUi;
  window.handleDismissRateLimitAlertFromUi = handleDismissRateLimitAlertFromUi;
  window.handleManualResetFromUi = handleManualResetFromUi;
}
