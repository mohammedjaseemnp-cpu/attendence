/**
 * ============================================================
 * Techythrone Academy — Team & Reporting Leader Management
 * Master-Detail workspace for assigning 5–15+ employees under
 * Team Leaders and Instructors with live attendance & task counts.
 * ============================================================
 */

(function () {
  let __teamsEmployees = [];
  let __teamsRoles = [];
  let __teamsTodayAttendance = [];
  let __teamsTasks = [];
  let __selectedLeaderId = '';
  let __leaderTabMode = 'leaders'; // 'leaders' | 'all' | 'unassigned'
  let __modalSelectedCandidateIds = new Set();
  let __teamsListenersBound = false;
  let __isLoadingRemote = false;

  function esc(val) {
    if (typeof escapeHtml === 'function') return escapeHtml(val);
    return String(val === null || val === undefined ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function cleanRoleKey(role) {
    return String(role || '').toLowerCase().replace(/[\s_-]+/g, '');
  }

  function safeJsonParse(raw, fallback) {
    try {
      const parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function getRoleLabel(roleId) {
    const cid = cleanRoleKey(roleId);
    const match = __teamsRoles.find(r => cleanRoleKey(r.roleId) === cid);
    if (match && match.roleName) return match.roleName;
    const labels = {
      superadmin: 'Super Admin',
      admin: 'Admin',
      teamhead: 'Team Head',
      teammanager: 'Team Manager',
      branchhead: 'Branch Head',
      teamlead: 'Team Lead',
      instructor: 'Instructor',
      trainee: 'Trainee'
    };
    return labels[cid] || (roleId || 'Staff');
  }

  function getRoleScopeFor(roleId) {
    const cid = cleanRoleKey(roleId);
    const match = __teamsRoles.find(r => cleanRoleKey(r.roleId) === cid);
    if (match && (match.dataScope === 'team' || match.dataScope === 'all')) {
      return match.dataScope;
    }
    if (typeof getRoleDataScope === 'function') {
      return getRoleDataScope(cid);
    }
    return (cid === 'teamlead' || cid === 'instructor') ? 'team' : 'all';
  }

  function isEligibleLeaderRole(emp) {
    if (!emp || emp.status === 'inactive') return false;
    const cid = cleanRoleKey(emp.role);
    const tier = (typeof getRoleTier === 'function') ? getRoleTier(emp.role) : 8;
    const hasMembers = __teamsEmployees.some(
      m => m && m.status !== 'inactive' && String(m.leaderId || '').trim().toUpperCase() === String(emp.id || '').trim().toUpperCase()
    );
    if (hasMembers) return true;
    if (cid === 'teamlead' || cid === 'instructor' || cid === 'teamhead' || cid === 'teammanager' || cid === 'branchhead') {
      return true;
    }
    if (getRoleScopeFor(cid) === 'team') return true;
    return tier <= 7 && cid !== 'trainee' && cid !== 'student';
  }

  function getActiveEmployees() {
    return __teamsEmployees.filter(e => e && e.status !== 'inactive');
  }

  function getMembersForLeader(leaderId) {
    const target = String(leaderId || '').trim().toUpperCase();
    if (!target) return [];
    if (target === '__UNASSIGNED__') {
      const activeLeaderIds = new Set(getActiveEmployees().map(e => String(e.id || '').trim().toUpperCase()));
      return getActiveEmployees().filter(e => {
        const lid = String(e.leaderId || '').trim().toUpperCase();
        return !lid || !activeLeaderIds.has(lid);
      });
    }
    return getActiveEmployees().filter(
      e => String(e.leaderId || '').trim().toUpperCase() === target
    );
  }

  function getLeaderListForCurrentTab() {
    const active = getActiveEmployees();
    const qEl = document.getElementById('teamsLeaderSearchInput');
    const query = qEl ? String(qEl.value || '').trim().toLowerCase() : '';

    let list = [];
    if (__leaderTabMode === 'leaders') {
      list = active.filter(e => isEligibleLeaderRole(e));
      list.sort((a, b) => {
        const aCount = getMembersForLeader(a.id).length;
        const bCount = getMembersForLeader(b.id).length;
        const aScoped = getRoleScopeFor(a.role) === 'team' ? 1 : 0;
        const bScoped = getRoleScopeFor(b.role) === 'team' ? 1 : 0;
        if (aScoped !== bScoped) return bScoped - aScoped;
        if (aCount !== bCount) return bCount - aCount;
        return String(a.name || '').localeCompare(String(b.name || ''));
      });
    } else {
      list = active.slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    }

    if (query) {
      list = list.filter(e => {
        const hay = `${e.id || ''} ${e.name || ''} ${e.department || ''} ${getRoleLabel(e.role)}`.toLowerCase();
        return hay.includes(query);
      });
    }
    return list;
  }

  function updateTeamsKpis() {
    const active = getActiveEmployees();
    const activeIds = new Set(active.map(e => String(e.id || '').trim().toUpperCase()));
    const leaders = active.filter(e => isEligibleLeaderRole(e));
    const assigned = active.filter(e => {
      const lid = String(e.leaderId || '').trim().toUpperCase();
      return Boolean(lid && activeIds.has(lid));
    });
    const unassigned = active.length - assigned.length;

    const leadersWithMembers = leaders.filter(l => getMembersForLeader(l.id).length > 0);
    const avg = leadersWithMembers.length > 0
      ? (assigned.length / leadersWithMembers.length).toFixed(1)
      : '0';

    const setTxt = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };

    setTxt('teamsStatLeaders', leaders.length);
    setTxt('teamsStatLeadersSub', `${leadersWithMembers.length} actively leading a team`);
    setTxt('teamsStatAssigned', assigned.length);
    setTxt('teamsStatAssignedSub', `Across ${leadersWithMembers.length || 0} active team${leadersWithMembers.length === 1 ? '' : 's'}`);
    setTxt('teamsStatUnassigned', Math.max(0, unassigned));
    setTxt('teamsStatAvgSize', avg);
  }

  function updateLeaderTabsUi() {
    ['teamsTabLeaders', 'teamsTabAllStaff', 'teamsTabUnassigned'].forEach(id => {
      const btn = document.getElementById(id);
      if (btn) {
        const active = btn.getAttribute('data-filter') === __leaderTabMode;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      }
    });
  }

  function renderTeamsLeaderList() {
    const listEl = document.getElementById('teamsLeadersList');
    const countBadge = document.getElementById('teamsLeaderCountBadge');
    if (!listEl) return;

    updateLeaderTabsUi();

    if (__leaderTabMode === 'unassigned') {
      const unassignedMembers = getMembersForLeader('__UNASSIGNED__');
      if (countBadge) countBadge.textContent = String(unassignedMembers.length);
      __selectedLeaderId = '__UNASSIGNED__';
      listEl.innerHTML = `
        <button type="button" class="teams-leader-item active" onclick="selectTeamLeader('__UNASSIGNED__')">
          <div class="teams-leader-avatar neutral">U</div>
          <div class="teams-leader-info">
            <div class="teams-leader-name-row">
              <span class="teams-leader-name">Unassigned Pool</span>
              <span class="teams-leader-count neutral">${unassignedMembers.length}</span>
            </div>
            <div class="teams-leader-sub">Employees without a Reporting Leader</div>
          </div>
        </button>
      `;
      renderSelectedTeamRoster();
      return;
    }

    const leaders = getLeaderListForCurrentTab();
    if (countBadge) countBadge.textContent = String(leaders.length);

    if (leaders.length === 0) {
      listEl.innerHTML = `<div class="teams-empty-inline">${__teamsEmployees.length === 0 ? 'No employees found yet. Add users under Management → Users.' : 'No matching leaders found for your search.'}</div>`;
      renderSelectedTeamRoster();
      return;
    }

    if (!__selectedLeaderId || __selectedLeaderId === '__UNASSIGNED__' || !leaders.some(l => String(l.id) === String(__selectedLeaderId))) {
      __selectedLeaderId = leaders[0].id;
    }

    listEl.innerHTML = leaders.map(leader => {
      const isSelected = String(leader.id) === String(__selectedLeaderId);
      const memberCount = getMembersForLeader(leader.id).length;
      const scope = getRoleScopeFor(leader.role);
      const initials = String(leader.name || leader.id || 'L').trim().charAt(0).toUpperCase();
      const capacityState = memberCount === 0
        ? 'empty'
        : (memberCount >= 5 && memberCount <= 15 ? 'optimal' : (memberCount > 15 ? 'high' : 'low'));

      return `
        <button
          type="button"
          class="teams-leader-item${isSelected ? ' active' : ''}"
          onclick="selectTeamLeader('${esc(leader.id)}')"
        >
          <div class="teams-leader-avatar">${esc(initials)}</div>
          <div class="teams-leader-info">
            <div class="teams-leader-name-row">
              <span class="teams-leader-name">${esc(leader.name)}</span>
              <span class="teams-leader-count ${capacityState}" title="${memberCount} assigned team member${memberCount === 1 ? '' : 's'}">${memberCount}</span>
            </div>
            <div class="teams-leader-sub">
              <span>${esc(getRoleLabel(leader.role))}</span>
              <span class="teams-dot-sep" aria-hidden="true">·</span>
              <span>${esc(leader.department || 'General')}</span>
              <span class="teams-dot-sep" aria-hidden="true">·</span>
              <span class="teams-scope-inline ${scope === 'team' ? 'is-team' : 'is-all'}">${scope === 'team' ? 'Own Team' : 'All Staff'}</span>
            </div>
          </div>
        </button>
      `;
    }).join('');

    renderSelectedTeamRoster();
  }

  function renderSelectedTeamRoster() {
    const tbody = document.getElementById('teamsRosterTableBody');
    const nameEl = document.getElementById('teamsSelectedLeaderName');
    const scopeEl = document.getElementById('teamsSelectedLeaderScope');
    const metaEl = document.getElementById('teamsSelectedLeaderMeta');
    const avatarEl = document.getElementById('teamsSelectedLeaderAvatar');
    const addBtn = document.getElementById('teamsRosterAddBtn');
    const statSize = document.getElementById('teamsRosterStatSize');
    const statCap = document.getElementById('teamsRosterStatCapacity');
    const capFill = document.getElementById('teamsRosterCapacityFill');
    const statPres = document.getElementById('teamsRosterStatPresent');
    const statTasks = document.getElementById('teamsRosterStatTasks');

    if (!tbody) return;

    const searchInput = document.getElementById('teamsRosterSearchInput');
    const query = searchInput ? String(searchInput.value || '').trim().toLowerCase() : '';

    const isUnassignedView = __selectedLeaderId === '__UNASSIGNED__';
    const leader = isUnassignedView
      ? null
      : __teamsEmployees.find(e => String(e.id) === String(__selectedLeaderId));

    if (!isUnassignedView && !leader) {
      if (avatarEl) avatarEl.textContent = 'L';
      if (nameEl) nameEl.textContent = 'Select a Leader';
      if (scopeEl) {
        scopeEl.textContent = 'No selection';
        scopeEl.className = 'teams-roster-scope-tag is-neutral';
      }
      if (metaEl) metaEl.textContent = 'Choose a Team Leader or Instructor from the left panel to view and assign team members.';
      if (addBtn) {
        addBtn.style.display = '';
        addBtn.disabled = true;
      }
      if (statSize) statSize.textContent = '0 members';
      if (statCap) statCap.textContent = '5–15 target';
      if (capFill) {
        capFill.style.width = '0%';
        capFill.className = 'teams-capacity-bar-fill';
      }
      if (statPres) statPres.textContent = '0 Present · 0 Late';
      if (statTasks) statTasks.textContent = '0 open';
      tbody.innerHTML = `<tr><td colspan="6" class="teams-table-empty">Select a leader on the left to inspect or manage their team roster.</td></tr>`;
      return;
    }

    const members = getMembersForLeader(__selectedLeaderId);

    const attByEmp = {};
    __teamsTodayAttendance.forEach(a => {
      if (a && a.empId) attByEmp[String(a.empId).trim().toUpperCase()] = a;
    });

    const openTasksByEmp = {};
    __teamsTasks.forEach(t => {
      if (!t || !t.assignedTo) return;
      const st = String(t.status || '').toLowerCase();
      if (st !== 'completed') {
        const k = String(t.assignedTo).trim().toUpperCase();
        openTasksByEmp[k] = (openTasksByEmp[k] || 0) + 1;
      }
    });

    let presentCount = 0;
    let lateCount = 0;
    let totalOpenTasks = 0;
    members.forEach(m => {
      const k = String(m.id || '').trim().toUpperCase();
      const att = attByEmp[k];
      if (att) {
        const st = String(att.status || '').toLowerCase();
        if (st === 'late') lateCount++;
        else if (st === 'present') presentCount++;
      }
      totalOpenTasks += (openTasksByEmp[k] || 0);
    });

    if (isUnassignedView) {
      if (avatarEl) avatarEl.textContent = 'U';
      if (nameEl) nameEl.textContent = 'Unassigned Employees';
      if (scopeEl) {
        scopeEl.textContent = 'Unassigned Pool';
        scopeEl.className = 'teams-roster-scope-tag is-neutral';
      }
      if (metaEl) {
        metaEl.textContent = 'Employees listed below do not currently report to a Team Leader or Instructor. Assign any member directly from the Actions column.';
      }
      if (addBtn) addBtn.style.display = 'none';
      if (statSize) statSize.textContent = `${members.length} unassigned`;
      if (statCap) statCap.textContent = 'Ready for assignment';
      if (capFill) {
        capFill.style.width = '0%';
        capFill.className = 'teams-capacity-bar-fill';
      }
      if (statPres) statPres.textContent = `${presentCount} Present · ${lateCount} Late`;
      if (statTasks) statTasks.textContent = `${totalOpenTasks} open`;
    } else {
      const scope = getRoleScopeFor(leader.role);
      if (avatarEl) avatarEl.textContent = String(leader.name || leader.id || 'L').trim().charAt(0).toUpperCase();
      if (nameEl) nameEl.textContent = `${leader.name} (${leader.id})`;
      if (scopeEl) {
        scopeEl.textContent = scope === 'team' ? 'Scope: Own Team Only' : 'Scope: Company-Wide';
        scopeEl.className = `teams-roster-scope-tag ${scope === 'team' ? 'is-team' : 'is-all'}`;
      }
      if (metaEl) {
        const parts = [getRoleLabel(leader.role), leader.department || 'General'];
        if (leader.branch) parts.push(leader.branch);
        if (leader.email) parts.push(leader.email);
        metaEl.textContent = parts.join(' · ');
      }
      if (addBtn) {
        addBtn.style.display = '';
        addBtn.disabled = false;
      }
      if (statSize) statSize.textContent = `${members.length} member${members.length === 1 ? '' : 's'}`;
      const pct = Math.min(100, Math.round((members.length / 15) * 100));
      let capClass = 'teams-capacity-bar-fill';
      if (statCap) {
        if (members.length === 0) {
          statCap.textContent = '0 / 15 · Empty';
        } else if (members.length < 5) {
          statCap.textContent = `${members.length} / 15 · Under 5`;
          capClass += ' is-under';
        } else if (members.length <= 15) {
          statCap.textContent = `${members.length} / 15 · Optimal`;
          capClass += ' is-optimal';
        } else {
          statCap.textContent = `${members.length} / 15 · Large cohort`;
          capClass += ' is-over';
        }
      }
      if (capFill) {
        capFill.style.width = `${pct}%`;
        capFill.className = capClass;
      }
      if (statPres) statPres.textContent = `${presentCount} Present · ${lateCount} Late`;
      if (statTasks) statTasks.textContent = `${totalOpenTasks} open`;
    }

    const filteredMembers = query
      ? members.filter(m => {
          const hay = `${m.id || ''} ${m.name || ''} ${m.email || ''} ${m.department || ''} ${getRoleLabel(m.role)}`.toLowerCase();
          return hay.includes(query);
        })
      : members;

    if (filteredMembers.length === 0) {
      if (isUnassignedView) {
        tbody.innerHTML = `
          <tr>
            <td colspan="6" class="teams-table-empty">
              <div class="teams-empty-state">
                <div class="teams-empty-state-title">All active employees are assigned</div>
                <p class="teams-empty-state-copy">Every active employee currently has a Reporting Leader configured.</p>
              </div>
            </td>
          </tr>
        `;
      } else if (query) {
        tbody.innerHTML = `
          <tr>
            <td colspan="6" class="teams-table-empty">
              <div class="teams-empty-state">
                <div class="teams-empty-state-title">No matching members</div>
                <p class="teams-empty-state-copy">No assigned members match &ldquo;${esc(query)}&rdquo;.</p>
              </div>
            </td>
          </tr>
        `;
      } else {
        tbody.innerHTML = `
          <tr>
            <td colspan="6" class="teams-table-empty">
              <div class="teams-empty-state">
                <div class="teams-empty-state-title">No team members assigned yet</div>
                <p class="teams-empty-state-copy">Assign 5–15 employees under ${esc(leader.name)} so they can monitor team attendance, tasks, assets, and leaves.</p>
                <button type="button" class="btn btn-primary btn-sm teams-btn-primary" onclick="openAssignTeamMembersModal('${esc(leader.id)}')">
                  Add Members to ${esc(leader.name)}
                </button>
              </div>
            </td>
          </tr>
        `;
      }
      return;
    }

    const leaderOptions = getActiveEmployees()
      .filter(e => isEligibleLeaderRole(e))
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));

    tbody.innerHTML = filteredMembers.map(member => {
      const k = String(member.id || '').trim().toUpperCase();
      const att = attByEmp[k];
      let attHtml = `<span class="teams-status-inline is-absent">Not Checked In</span>`;
      if (att) {
        const st = String(att.status || '').toLowerCase();
        const timeIn = att.checkInTime || '--:--';
        if (st === 'late') {
          attHtml = `<span class="teams-status-inline is-late">Late · ${esc(timeIn)}</span>`;
        } else {
          attHtml = `<span class="teams-status-inline is-present">Present · ${esc(timeIn)}</span>`;
        }
      }

      const taskCount = openTasksByEmp[k] || 0;
      const transferOpts = leaderOptions
        .filter(l => String(l.id) !== String(member.id))
        .map(l => {
          const selected = String(l.id) === String(member.leaderId || '') ? ' selected' : '';
          return `<option value="${esc(l.id)}"${selected}>${esc(l.name)} (${esc(l.id)})</option>`;
        })
        .join('');

      return `
        <tr>
          <td>
            <div class="teams-emp-cell">
              <div class="teams-emp-initial">${esc(String(member.name || member.id || 'E').charAt(0).toUpperCase())}</div>
              <div class="teams-emp-copy">
                <div class="teams-emp-name">${esc(member.name)}</div>
                <div class="teams-emp-sub">${esc(member.id)}${member.email ? ` · ${esc(member.email)}` : ''}</div>
              </div>
            </div>
          </td>
          <td>
            <div class="teams-cell-primary">${esc(member.department || 'General')}</div>
            <div class="teams-cell-secondary">${esc(member.branch || 'Main Campus')}</div>
          </td>
          <td>
            <span class="teams-role-text">${esc(getRoleLabel(member.role))}</span>
          </td>
          <td>${attHtml}</td>
          <td>
            <span class="teams-numeric-cell">${taskCount} open</span>
          </td>
          <td style="text-align: right;">
            <div class="teams-row-actions">
              <select
                class="teams-transfer-select"
                aria-label="Reassign Reporting Leader for ${esc(member.name)}"
                onchange="reassignSingleTeamMember('${esc(member.id)}', this.value)"
              >
                <option value="">Unassigned</option>
                ${transferOpts}
              </select>
              ${!isUnassignedView ? `
                <button
                  type="button"
                  class="teams-remove-btn"
                  title="Remove from ${esc(leader.name)}'s team"
                  onclick="removeMemberFromCurrentTeam('${esc(member.id)}')"
                >
                  Remove
                </button>
              ` : ''}
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function hydrateFromLocalCache() {
    try {
      const cachedEmps = safeJsonParse(localStorage.getItem('techy_employees') || '[]', []);
      const cachedRoles = safeJsonParse(localStorage.getItem('techy_roles') || '[]', []);
      const cachedTasks = safeJsonParse(localStorage.getItem('techy_tasks') || '[]', []);
      const leaderMap = (typeof getLeaderAssignmentsMap === 'function')
        ? getLeaderAssignmentsMap()
        : safeJsonParse(localStorage.getItem('techy_leader_map') || '{}', {});

      if (Array.isArray(cachedEmps) && cachedEmps.length > 0) {
        __teamsEmployees = cachedEmps.map(e => ({
          ...e,
          leaderId: (e && e.leaderId !== undefined && e.leaderId !== null && String(e.leaderId).trim() !== '')
            ? String(e.leaderId).trim()
            : (e && e.id && leaderMap[e.id] ? String(leaderMap[e.id]).trim() : '')
        }));
      }
      if (Array.isArray(cachedRoles) && cachedRoles.length > 0) {
        __teamsRoles = cachedRoles;
      }
      if (Array.isArray(cachedTasks) && cachedTasks.length > 0) {
        __teamsTasks = cachedTasks;
      }

      if (__teamsEmployees.length > 0) {
        updateTeamsKpis();
        renderTeamsLeaderList();
      }
    } catch (e) {}
  }

  function withTimeout(promise, ms, fallbackVal) {
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(fallbackVal);
        }
      }, ms);
      Promise.resolve(promise)
        .then(res => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve(res);
          }
        })
        .catch(() => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve(fallbackVal);
          }
        });
    });
  }

  async function loadTeamsWorkspaceData(forceRefresh) {
    if (__isLoadingRemote && !forceRefresh) return;
    __isLoadingRemote = true;

    const refreshBtn = document.getElementById('teamsRefreshBtn');
    if (refreshBtn) {
      refreshBtn.disabled = true;
      refreshBtn.classList.add('is-loading');
    }

    try {
      if (!forceRefresh) {
        hydrateFromLocalCache();
      }

      const todayStr = new Date().toISOString().split('T')[0];

      const [empRes, roleRes, attRes, taskRes] = await Promise.all([
        typeof getEmployees === 'function'
          ? withTimeout(getEmployees(), 12000, { success: false, data: [] })
          : Promise.resolve({ success: true, data: [] }),
        typeof getRoles === 'function'
          ? withTimeout(getRoles(), 12000, { success: false, data: [] })
          : Promise.resolve({ success: true, data: [] }),
        typeof getAllAttendance === 'function'
          ? withTimeout(getAllAttendance(todayStr), 12000, { success: false, data: [] })
          : Promise.resolve({ success: true, data: [] }),
        typeof getTasks === 'function'
          ? withTimeout(getTasks(), 12000, { success: false, data: [] })
          : Promise.resolve({ success: true, data: [] }),
      ]);

      if (empRes && empRes.success && Array.isArray(empRes.data)) {
        __teamsEmployees = empRes.data;
      } else if (__teamsEmployees.length === 0) {
        hydrateFromLocalCache();
      }

      if (roleRes && roleRes.success && Array.isArray(roleRes.data)) {
        __teamsRoles = roleRes.data;
      }

      if (attRes && attRes.success && Array.isArray(attRes.data)) {
        __teamsTodayAttendance = attRes.data;
      }

      if (taskRes && taskRes.success && Array.isArray(taskRes.data)) {
        __teamsTasks = taskRes.data;
      }

      updateTeamsKpis();
      renderTeamsLeaderList();

      if (forceRefresh && typeof showToast === 'function') {
        showToast('Team rosters refreshed.', 'success');
      }
    } catch (err) {
      console.error('[Teams] Error loading workspace:', err);
      updateTeamsKpis();
      renderTeamsLeaderList();
      if (typeof showToast === 'function') {
        showToast('Could not refresh remote team data. Showing local records.', 'warning');
      }
    } finally {
      __isLoadingRemote = false;
      if (refreshBtn) {
        refreshBtn.disabled = false;
        refreshBtn.classList.remove('is-loading');
      }
    }
  }

  function setTeamsLeaderTab(tabMode) {
    __leaderTabMode = tabMode || 'leaders';
    renderTeamsLeaderList();
  }

  function selectTeamLeader(leaderId) {
    __selectedLeaderId = leaderId;
    if (leaderId !== '__UNASSIGNED__' && __leaderTabMode === 'unassigned') {
      __leaderTabMode = 'leaders';
    }
    renderTeamsLeaderList();
  }

  async function reassignSingleTeamMember(empId, newLeaderId) {
    if (!empId) return;
    const emp = __teamsEmployees.find(e => String(e.id) === String(empId));
    const prevLeaderId = emp ? String(emp.leaderId || '') : '';
    const targetLeaderId = String(newLeaderId || '').trim();
    if (prevLeaderId === targetLeaderId) return;

    if (targetLeaderId && typeof wouldCreateLeaderCycle === 'function' && wouldCreateLeaderCycle(empId, targetLeaderId, __teamsEmployees)) {
      if (typeof showToast === 'function') {
        showToast('Cannot assign: circular reporting relationship detected.', 'error');
      }
      renderSelectedTeamRoster();
      return;
    }

    try {
      let res;
      if (targetLeaderId) {
        res = await assignTeamMembers(targetLeaderId, [empId], []);
      } else {
        res = await assignTeamMembers(prevLeaderId, [], [empId]);
      }
      if (res && res.success) {
        if (emp) emp.leaderId = targetLeaderId;
        updateTeamsKpis();
        renderTeamsLeaderList();
        if (typeof showToast === 'function') {
          const leaderObj = __teamsEmployees.find(e => String(e.id) === targetLeaderId);
          showToast(
            targetLeaderId
              ? `${emp ? emp.name : empId} assigned to ${leaderObj ? leaderObj.name : targetLeaderId}.`
              : `${emp ? emp.name : empId} moved to Unassigned.`,
            'success'
          );
        }
        await loadTeamsWorkspaceData(false);
      } else {
        if (typeof showToast === 'function') {
          showToast((res && res.message) || 'Could not update team assignment.', 'error');
        }
        renderSelectedTeamRoster();
      }
    } catch (err) {
      if (typeof showToast === 'function') showToast('Error updating team assignment.', 'error');
      renderSelectedTeamRoster();
    }
  }

  async function removeMemberFromCurrentTeam(empId) {
    if (!empId || !__selectedLeaderId || __selectedLeaderId === '__UNASSIGNED__') return;
    const emp = __teamsEmployees.find(e => String(e.id) === String(empId));
    const leader = __teamsEmployees.find(e => String(e.id) === String(__selectedLeaderId));
    try {
      const res = await assignTeamMembers(__selectedLeaderId, [], [empId]);
      if (res && res.success) {
        if (emp) emp.leaderId = '';
        updateTeamsKpis();
        renderTeamsLeaderList();
        if (typeof showToast === 'function') {
          showToast(`Removed ${emp ? emp.name : empId} from ${leader ? leader.name : __selectedLeaderId}'s team.`, 'success');
        }
        await loadTeamsWorkspaceData(false);
      } else if (typeof showToast === 'function') {
        showToast((res && res.message) || 'Failed to remove team member.', 'error');
      }
    } catch (err) {
      if (typeof showToast === 'function') showToast('Error removing member from team.', 'error');
    }
  }

  // ── Bulk Add Members Modal ───────────────────────────────
  function openAssignTeamMembersModal(preselectedLeaderId) {
    const modal = document.getElementById('assignTeamMembersModal');
    const selectEl = document.getElementById('assignTeamModalLeaderSelect');
    if (!modal || !selectEl) return;

    const active = getActiveEmployees();
    const eligibleLeaders = active
      .filter(e => isEligibleLeaderRole(e))
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));

    if (eligibleLeaders.length === 0) {
      if (typeof showToast === 'function') {
        showToast('No active leaders or instructors found. Add a Team Lead or Instructor in Management → Users first.', 'warning');
      }
      return;
    }

    const chosenLeaderId =
      preselectedLeaderId ||
      (__selectedLeaderId && __selectedLeaderId !== '__UNASSIGNED__' ? __selectedLeaderId : (eligibleLeaders[0] && eligibleLeaders[0].id) || '');

    selectEl.innerHTML = eligibleLeaders.map(l => {
      const count = getMembersForLeader(l.id).length;
      const sel = String(l.id) === String(chosenLeaderId) ? ' selected' : '';
      return `<option value="${esc(l.id)}"${sel}>${esc(l.name)} (${esc(l.id)}) — ${esc(getRoleLabel(l.role))} · ${count} current member${count === 1 ? '' : 's'}</option>`;
    }).join('');
    if (chosenLeaderId) {
      selectEl.value = chosenLeaderId;
    }

    __modalSelectedCandidateIds = new Set();
    const searchEl = document.getElementById('assignTeamModalSearch');
    if (searchEl) searchEl.value = '';
    const poolEl = document.getElementById('assignTeamModalPoolFilter');
    if (poolEl) poolEl.value = 'all';

    renderAssignModalCandidateList();
    modal.classList.add('active');
  }

  function closeAssignTeamMembersModal() {
    const modal = document.getElementById('assignTeamMembersModal');
    if (modal) modal.classList.remove('active');
  }

  function onAssignModalLeaderChange() {
    __modalSelectedCandidateIds = new Set();
    renderAssignModalCandidateList();
  }

  function getEligibleModalCandidates() {
    const selectEl = document.getElementById('assignTeamModalLeaderSelect');
    const targetLeaderId = selectEl ? String(selectEl.value || '').trim() : '';
    const searchEl = document.getElementById('assignTeamModalSearch');
    const query = searchEl ? String(searchEl.value || '').trim().toLowerCase() : '';
    const poolEl = document.getElementById('assignTeamModalPoolFilter');
    const poolMode = poolEl ? poolEl.value : 'all';

    const active = getActiveEmployees();
    return active.filter(emp => {
      if (!emp || !emp.id) return false;
      if (String(emp.id) === targetLeaderId) return false;
      if (String(emp.id).toUpperCase() === 'EMP001' || cleanRoleKey(emp.role) === 'superadmin') return false;
      if (String(emp.leaderId || '').trim() === targetLeaderId) return false;
      if (typeof wouldCreateLeaderCycle === 'function' && wouldCreateLeaderCycle(emp.id, targetLeaderId, active)) {
        return false;
      }
      const curLeader = String(emp.leaderId || '').trim();
      if (poolMode === 'unassigned' && curLeader) return false;
      if (poolMode === 'other_team' && !curLeader) return false;

      if (query) {
        const hay = `${emp.id} ${emp.name || ''} ${emp.email || ''} ${emp.department || ''} ${getRoleLabel(emp.role)}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }

  function updateAssignModalSummary() {
    const selectEl = document.getElementById('assignTeamModalLeaderSelect');
    const targetLeaderId = selectEl ? String(selectEl.value || '').trim() : '';
    const currentCount = getMembersForLeader(targetLeaderId).length;
    const selectedCount = __modalSelectedCandidateIds.size;
    const projected = currentCount + selectedCount;

    const countEl = document.getElementById('assignTeamModalSelectionCount');
    const projEl = document.getElementById('assignTeamModalProjectedSize');
    const saveBtn = document.getElementById('assignTeamModalSaveBtn');

    if (countEl) {
      countEl.textContent = `${selectedCount} employee${selectedCount === 1 ? '' : 's'} selected`;
    }
    if (projEl) {
      projEl.textContent = `Projected team size: ${projected} member${projected === 1 ? '' : 's'} (5–15 recommended)`;
    }
    if (saveBtn) {
      saveBtn.disabled = selectedCount === 0 || !targetLeaderId;
      saveBtn.textContent = selectedCount > 0
        ? `Assign ${selectedCount} Member${selectedCount === 1 ? '' : 's'}`
        : 'Assign Selected Members';
    }
  }

  function renderAssignModalCandidateList() {
    const container = document.getElementById('assignTeamModalCandidateList');
    if (!container) return;

    const candidates = getEligibleModalCandidates();
    const empById = {};
    __teamsEmployees.forEach(e => { if (e && e.id) empById[e.id] = e; });

    updateAssignModalSummary();

    if (candidates.length === 0) {
      container.innerHTML = `<div class="teams-empty-inline">No eligible employees match the current filter.</div>`;
      return;
    }

    container.innerHTML = candidates.map(emp => {
      const checked = __modalSelectedCandidateIds.has(String(emp.id));
      const curLeaderId = String(emp.leaderId || '').trim();
      const curLeader = curLeaderId ? empById[curLeaderId] : null;
      const leaderNote = curLeader
        ? `Currently under ${curLeader.name} (${curLeader.id})`
        : 'Unassigned';

      return `
        <label class="teams-candidate-row${checked ? ' is-selected' : ''}">
          <input
            type="checkbox"
            class="teams-candidate-checkbox"
            value="${esc(emp.id)}"
            ${checked ? 'checked' : ''}
            onchange="toggleTeamCandidateSelection('${esc(emp.id)}', this.checked)"
          />
          <div class="teams-candidate-main">
            <div class="teams-candidate-title">
              <strong>${esc(emp.name)}</strong>
              <span class="teams-candidate-id">${esc(emp.id)}</span>
              <span class="teams-dot-sep" aria-hidden="true">·</span>
              <span>${esc(getRoleLabel(emp.role))}</span>
            </div>
            <div class="teams-candidate-meta">
              <span>${esc(emp.department || 'General')}</span>
              <span class="teams-dot-sep" aria-hidden="true">·</span>
              <span class="${curLeader ? 'is-transfer' : 'is-unassigned'}">${esc(leaderNote)}</span>
            </div>
          </div>
        </label>
      `;
    }).join('');
  }

  function toggleTeamCandidateSelection(empId, isChecked) {
    const clean = String(empId || '').trim();
    if (!clean) return;
    if (isChecked) __modalSelectedCandidateIds.add(clean);
    else __modalSelectedCandidateIds.delete(clean);
    renderAssignModalCandidateList();
  }

  function selectVisibleTeamCandidates() {
    const visible = getEligibleModalCandidates();
    visible.forEach(emp => __modalSelectedCandidateIds.add(String(emp.id)));
    renderAssignModalCandidateList();
  }

  function clearSelectedTeamCandidates() {
    __modalSelectedCandidateIds.clear();
    renderAssignModalCandidateList();
  }

  async function submitAssignTeamMembersModal() {
    const selectEl = document.getElementById('assignTeamModalLeaderSelect');
    const targetLeaderId = selectEl ? String(selectEl.value || '').trim() : '';
    const memberIds = Array.from(__modalSelectedCandidateIds);
    if (!targetLeaderId || memberIds.length === 0) return;

    const saveBtn = document.getElementById('assignTeamModalSaveBtn');
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Assigning...';
    }

    try {
      const res = await assignTeamMembers(targetLeaderId, memberIds, []);
      if (res && res.success) {
        const idSet = new Set(memberIds.map(x => String(x)));
        __teamsEmployees.forEach(e => {
          if (e && idSet.has(String(e.id))) e.leaderId = targetLeaderId;
        });
        __selectedLeaderId = targetLeaderId;
        if (__leaderTabMode === 'unassigned') __leaderTabMode = 'leaders';
        closeAssignTeamMembersModal();
        updateTeamsKpis();
        renderTeamsLeaderList();
        if (typeof showToast === 'function') {
          const leader = __teamsEmployees.find(e => String(e.id) === targetLeaderId);
          showToast(
            `Assigned ${memberIds.length} member${memberIds.length === 1 ? '' : 's'} to ${leader ? leader.name : targetLeaderId}.`,
            'success'
          );
        }
        await loadTeamsWorkspaceData(false);
      } else if (typeof showToast === 'function') {
        showToast((res && res.message) || 'Failed to assign team members.', 'error');
      }
    } catch (err) {
      if (typeof showToast === 'function') showToast('Error assigning team members.', 'error');
    } finally {
      updateAssignModalSummary();
    }
  }

  function initTeamsPage() {
    const session = typeof checkAdmin === 'function' ? checkAdmin() : null;
    if (session) {
      const headerUserEl = document.getElementById('headerUserName');
      if (headerUserEl && session.userName) {
        headerUserEl.textContent = session.userName;
      }
    }

    if (typeof enforcePagePermission === 'function') {
      const allowed = enforcePagePermission('teams');
      if (allowed === false) return;
    }

    if (!__teamsListenersBound) {
      __teamsListenersBound = true;
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          const modal = document.getElementById('assignTeamMembersModal');
          if (modal && modal.classList.contains('active')) {
            closeAssignTeamMembersModal();
          }
        }
      });
      window.addEventListener('techy_roles_updated', () => {
        if (document.getElementById('teamsLeadersList')) {
          loadTeamsWorkspaceData(false);
        }
      });
    }

    hydrateFromLocalCache();
    loadTeamsWorkspaceData(false);
  }

  if (typeof window !== 'undefined') {
    window.initTeamsPage = initTeamsPage;
    window.refreshTeamsWorkspace = function () { loadTeamsWorkspaceData(true); };
    window.filterTeamsLeaderList = renderTeamsLeaderList;
    window.setTeamsLeaderTab = setTeamsLeaderTab;
    window.selectTeamLeader = selectTeamLeader;
    window.renderSelectedTeamRoster = renderSelectedTeamRoster;
    window.reassignSingleTeamMember = reassignSingleTeamMember;
    window.removeMemberFromCurrentTeam = removeMemberFromCurrentTeam;
    window.openAssignTeamMembersModal = openAssignTeamMembersModal;
    window.closeAssignTeamMembersModal = closeAssignTeamMembersModal;
    window.onAssignModalLeaderChange = onAssignModalLeaderChange;
    window.renderAssignModalCandidateList = renderAssignModalCandidateList;
    window.toggleTeamCandidateSelection = toggleTeamCandidateSelection;
    window.selectVisibleTeamCandidates = selectVisibleTeamCandidates;
    window.clearSelectedTeamCandidates = clearSelectedTeamCandidates;
    window.submitAssignTeamMembersModal = submitAssignTeamMembersModal;
  }
})();
