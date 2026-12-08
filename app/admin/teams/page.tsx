'use client';

import { useCallback } from 'react';
import {
  CheckSquare,
  RefreshCw,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import ScriptRunner from '@/components/ScriptRunner';

const ADMIN_TEAMS_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/rbac.js',
  '/js/sidebar.js',
  '/js/admin.js',
  '/js/teams.js',
];

export default function AdminTeamsPage() {
  const handleInit = useCallback(() => {
    const w = window as any;
    w.buildAdminSidebar?.('teams');
    w.initTeamsPage?.();
  }, []);

  return (
    <div className="teams-page-shell">
      <div className="teams-page-header">
        <div className="teams-page-heading">
          <h1 className="teams-page-title">Teams &amp; Leader Rosters</h1>
          <p className="teams-page-subtitle">
            Assign 5–15 employees under each Team Leader or Instructor. Scoped leaders only see attendance, ratios, tasks, assets, and leaves for their assigned team.
          </p>
        </div>
        <div className="teams-header-actions">
          <button
            type="button"
            className="teams-btn-secondary"
            id="teamsRefreshBtn"
            onClick={() => (window as any).refreshTeamsWorkspace?.()}
          >
            <RefreshCw size={15} strokeWidth={2.1} className="teams-refresh-icon" aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            className="btn btn-primary teams-btn-primary"
            id="teamsAssignMembersBtn"
            onClick={() => (window as any).openAssignTeamMembersModal?.()}
          >
            <UserPlus size={15} strokeWidth={2.2} aria-hidden="true" />
            <span>Add Members to Team</span>
          </button>
        </div>
      </div>

      <div className="teams-kpi-grid">
        <div className="teams-kpi-card">
          <div className="teams-kpi-top">
            <span className="teams-kpi-label">Active Leaders &amp; Instructors</span>
            <span className="teams-kpi-icon primary" aria-hidden="true">
              <Users size={16} strokeWidth={2.1} />
            </span>
          </div>
          <div className="teams-kpi-value" id="teamsStatLeaders">0</div>
          <div className="teams-kpi-meta" id="teamsStatLeadersSub">Team Lead, Instructor &amp; supervisory leads</div>
        </div>

        <div className="teams-kpi-card">
          <div className="teams-kpi-top">
            <span className="teams-kpi-label">Employees Assigned</span>
            <span className="teams-kpi-icon success" aria-hidden="true">
              <UserCheck size={16} strokeWidth={2.1} />
            </span>
          </div>
          <div className="teams-kpi-value" id="teamsStatAssigned">0</div>
          <div className="teams-kpi-meta" id="teamsStatAssignedSub">Reporting to an active leader</div>
        </div>

        <div className="teams-kpi-card">
          <div className="teams-kpi-top">
            <span className="teams-kpi-label">Unassigned Employees</span>
            <span className="teams-kpi-icon warning" aria-hidden="true">
              <UserMinus size={16} strokeWidth={2.1} />
            </span>
          </div>
          <div className="teams-kpi-value" id="teamsStatUnassigned">0</div>
          <div className="teams-kpi-meta">Available for team assignment</div>
        </div>

        <div className="teams-kpi-card">
          <div className="teams-kpi-top">
            <span className="teams-kpi-label">Average Team Size</span>
            <span className="teams-kpi-icon neutral" aria-hidden="true">
              <CheckSquare size={16} strokeWidth={2.1} />
            </span>
          </div>
          <div className="teams-kpi-value" id="teamsStatAvgSize">0</div>
          <div className="teams-kpi-meta">Recommended: 5–15 members per leader</div>
        </div>
      </div>

      <div className="teams-workspace-grid">
        {/* Left Master Pane: Leaders & Instructors */}
        <section className="teams-leaders-pane" aria-label="Team Leaders and Instructors">
          <div className="teams-pane-header">
            <div>
              <h2 className="teams-pane-title">Leaders &amp; Instructors</h2>
              <p className="teams-pane-subtitle">Select a leader to manage their roster</p>
            </div>
            <span className="teams-pane-count" id="teamsLeaderCountBadge">0</span>
          </div>

          <div className="teams-leaders-toolbar">
            <div className="teams-leader-search-wrap">
              <Search size={14} className="teams-search-icon" aria-hidden="true" />
              <input
                type="text"
                id="teamsLeaderSearchInput"
                className="teams-search-input"
                placeholder="Search leaders by name, ID, role..."
                onInput={() => (window as any).filterTeamsLeaderList?.()}
              />
            </div>

            <div className="teams-leader-filter-tabs" role="tablist" aria-label="Leader directory filter">
              <button
                type="button"
                role="tab"
                aria-selected="true"
                className="teams-filter-tab active"
                data-filter="leaders"
                id="teamsTabLeaders"
                onClick={() => (window as any).setTeamsLeaderTab?.('leaders')}
              >
                Leaders
              </button>
              <button
                type="button"
                role="tab"
                aria-selected="false"
                className="teams-filter-tab"
                data-filter="all"
                id="teamsTabAllStaff"
                onClick={() => (window as any).setTeamsLeaderTab?.('all')}
              >
                All Staff
              </button>
              <button
                type="button"
                role="tab"
                aria-selected="false"
                className="teams-filter-tab"
                data-filter="unassigned"
                id="teamsTabUnassigned"
                onClick={() => (window as any).setTeamsLeaderTab?.('unassigned')}
              >
                Unassigned
              </button>
            </div>
          </div>

          <div className="teams-leaders-list" id="teamsLeadersList">
            <div className="teams-empty-inline">Loading leaders...</div>
          </div>
        </section>

        {/* Right Detail Pane: Selected Leader's Team Roster */}
        <section className="teams-roster-pane" aria-label="Selected Team Roster">
          <div className="teams-roster-header" id="teamsRosterHeader">
            <div className="teams-roster-leader-summary">
              <div className="teams-roster-avatar" id="teamsSelectedLeaderAvatar">L</div>
              <div className="teams-roster-leader-copy">
                <div className="teams-roster-title-row">
                  <h2 className="teams-roster-title" id="teamsSelectedLeaderName">Select a Leader</h2>
                  <span className="teams-roster-scope-tag" id="teamsSelectedLeaderScope">Own Team Only</span>
                </div>
                <p className="teams-roster-meta" id="teamsSelectedLeaderMeta">
                  Choose a Team Leader or Instructor on the left to inspect and manage their 5–15 team members.
                </p>
              </div>
            </div>

            <div className="teams-roster-actions">
              <div className="teams-roster-search-wrap">
                <Search size={14} className="teams-search-icon" aria-hidden="true" />
                <input
                  type="text"
                  id="teamsRosterSearchInput"
                  className="teams-search-input"
                  placeholder="Filter team members..."
                  onInput={() => (window as any).renderSelectedTeamRoster?.()}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm teams-add-member-inline-btn"
                id="teamsRosterAddBtn"
                onClick={() => (window as any).openAssignTeamMembersModal?.()}
              >
                <UserPlus size={14} strokeWidth={2.2} aria-hidden="true" />
                <span>Add Members</span>
              </button>
            </div>
          </div>

          <div className="teams-roster-stats-bar" id="teamsRosterStatsBar">
            <div className="teams-roster-stat-item">
              <span className="teams-roster-stat-label">Team Size</span>
              <strong className="teams-roster-stat-val" id="teamsRosterStatSize">0 members</strong>
            </div>
            <div className="teams-roster-stat-item">
              <span className="teams-roster-stat-label">Target Capacity</span>
              <strong className="teams-roster-stat-val" id="teamsRosterStatCapacity">5–15 target</strong>
              <div className="teams-capacity-bar-track" aria-hidden="true">
                <div className="teams-capacity-bar-fill" id="teamsRosterCapacityFill" style={{ width: '0%' }} />
              </div>
            </div>
            <div className="teams-roster-stat-item">
              <span className="teams-roster-stat-label">Today&apos;s Attendance</span>
              <strong className="teams-roster-stat-val" id="teamsRosterStatPresent">0 Present · 0 Late</strong>
            </div>
            <div className="teams-roster-stat-item">
              <span className="teams-roster-stat-label">Open Tasks</span>
              <strong className="teams-roster-stat-val" id="teamsRosterStatTasks">0 open</strong>
            </div>
          </div>

          <div className="teams-table-scroll">
            <table className="teams-roster-table" id="teamsRosterTable">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Department &amp; Branch</th>
                  <th>Role</th>
                  <th>Today&apos;s Attendance</th>
                  <th>Active Tasks</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody id="teamsRosterTableBody">
                <tr>
                  <td colSpan={6} className="teams-table-empty">
                    Loading team roster...
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Bulk Assign / Transfer Members Modal */}
      <div
        className="modal-overlay"
        id="assignTeamMembersModal"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            (window as any).closeAssignTeamMembersModal?.();
          }
        }}
      >
        <div
          className="modal-content teams-assign-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="assignTeamModalTitle"
        >
          <div className="teams-modal-head">
            <div className="teams-modal-head-copy">
              <h3 className="teams-modal-title" id="assignTeamModalTitle">Add Members to Team</h3>
              <p className="teams-modal-subtitle" id="assignTeamModalSubtitle">
                Select one or more employees (5–15 recommended) to report under this leader.
              </p>
            </div>
            <button
              type="button"
              className="teams-modal-close"
              onClick={() => (window as any).closeAssignTeamMembersModal?.()}
              aria-label="Close modal"
            >
              <X size={18} strokeWidth={2.2} />
            </button>
          </div>

          <div className="teams-modal-body">
            <div className="teams-modal-controls">
              <div className="teams-modal-field">
                <label className="teams-modal-label" htmlFor="assignTeamModalLeaderSelect">
                  Reporting Leader / Instructor
                </label>
                <select
                  id="assignTeamModalLeaderSelect"
                  className="teams-modal-leader-select"
                  onChange={() => (window as any).onAssignModalLeaderChange?.()}
                ></select>
              </div>

              <div className="teams-modal-filter-bar">
                <div className="teams-modal-search-wrap">
                  <Search size={14} className="teams-search-icon" aria-hidden="true" />
                  <input
                    type="text"
                    id="assignTeamModalSearch"
                    className="teams-search-input"
                    placeholder="Search employees by name, ID, department, or role..."
                    onInput={() => (window as any).renderAssignModalCandidateList?.()}
                  />
                </div>
                <select
                  id="assignTeamModalPoolFilter"
                  className="teams-modal-select"
                  onChange={() => (window as any).renderAssignModalCandidateList?.()}
                  defaultValue="all"
                >
                  <option value="all">All Eligible Employees</option>
                  <option value="unassigned">Unassigned Only</option>
                  <option value="other_team">In Another Team (Transfer)</option>
                </select>
                <div className="teams-modal-quick-actions">
                  <button
                    type="button"
                    className="teams-btn-secondary teams-btn-compact"
                    onClick={() => (window as any).selectVisibleTeamCandidates?.()}
                  >
                    Select Visible
                  </button>
                  <button
                    type="button"
                    className="teams-btn-secondary teams-btn-compact"
                    onClick={() => (window as any).clearSelectedTeamCandidates?.()}
                  >
                    Clear
                  </button>
                </div>
              </div>
            </div>

            <div className="teams-modal-selection-summary">
              <span id="assignTeamModalSelectionCount">0 employees selected</span>
              <span id="assignTeamModalProjectedSize">Projected team size: 0 members</span>
            </div>

            <div className="teams-candidate-list" id="assignTeamModalCandidateList"></div>
          </div>

          <div className="teams-modal-footer">
            <button
              type="button"
              className="teams-btn-secondary"
              onClick={() => (window as any).closeAssignTeamMembersModal?.()}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary teams-btn-primary"
              id="assignTeamModalSaveBtn"
              onClick={() => (window as any).submitAssignTeamMembersModal?.()}
            >
              Assign Selected Members
            </button>
          </div>
        </div>
      </div>

      <div id="toastContainer" className="toast-container"></div>
      <ScriptRunner scripts={ADMIN_TEAMS_SCRIPTS} onReady={handleInit} />
    </div>
  );
}
