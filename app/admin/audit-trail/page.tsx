'use client';

import { useCallback } from 'react';
import {
  Activity,
  Download,
  History,
  LogIn,
  RefreshCw,
  Search,
  ShieldAlert,
  Unlock,
  UserCog,
  CheckSquare,
  X,
} from 'lucide-react';
import ScriptRunner from '@/components/ScriptRunner';

const ADMIN_AUDIT_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/sidebar.js',
  '/js/admin.js',
  '/js/audit-trail.js',
];

export default function AdminAuditTrailPage() {
  const handleInit = useCallback(() => {
    const w = window as any;
    w.buildAdminSidebar?.('audit-trail');
    w.initAuditTrailPage?.();
  }, []);

  return (
    <>
      <div className="audit-page-header">
        <div>
          <h1 className="audit-page-title">Audit Trail</h1>
          <p className="audit-page-subtitle">
            Complete accountability log tracking who assigned tasks, created, edited, deactivated, or deleted users, and modified system settings.
          </p>
        </div>
        <div className="audit-header-actions">
          <button
            type="button"
            className="audit-btn-secondary"
            id="auditRefreshBtn"
            onClick={() => (window as any).refreshAuditTrail?.()}
          >
            <RefreshCw size={15} strokeWidth={2.2} aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            className="btn btn-primary audit-btn-export"
            id="auditExportBtn"
            onClick={() => (window as any).exportAuditTrailCsv?.()}
          >
            <Download size={15} strokeWidth={2.2} aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      <div className="audit-kpi-grid">
        <div className="audit-kpi-card">
          <div className="audit-kpi-top">
            <span className="audit-kpi-label">Total Recorded Events</span>
            <span className="audit-kpi-icon neutral" aria-hidden="true">
              <History size={16} strokeWidth={2.2} />
            </span>
          </div>
          <div className="audit-kpi-value" id="auditStatTotal">0</div>
          <div className="audit-kpi-meta" id="auditStatTotalSub">All tracked modules</div>
        </div>

        <div className="audit-kpi-card">
          <div className="audit-kpi-top">
            <span className="audit-kpi-label">User Account Actions</span>
            <span className="audit-kpi-icon primary" aria-hidden="true">
              <UserCog size={16} strokeWidth={2.2} />
            </span>
          </div>
          <div className="audit-kpi-value" id="auditStatUsers">0</div>
          <div className="audit-kpi-meta">Created, edited, activated, deleted</div>
        </div>

        <div className="audit-kpi-card">
          <div className="audit-kpi-top">
            <span className="audit-kpi-label">Task Assignments &amp; Updates</span>
            <span className="audit-kpi-icon success" aria-hidden="true">
              <CheckSquare size={16} strokeWidth={2.2} />
            </span>
          </div>
          <div className="audit-kpi-value" id="auditStatTasks">0</div>
          <div className="audit-kpi-meta">Task creation, edits, status &amp; deletions</div>
        </div>

        <div className="audit-kpi-card">
          <div className="audit-kpi-top">
            <span className="audit-kpi-label">Security &amp; Deletions</span>
            <span className="audit-kpi-icon danger" aria-hidden="true">
              <ShieldAlert size={16} strokeWidth={2.2} />
            </span>
          </div>
          <div className="audit-kpi-value" id="auditStatCritical">0</div>
          <div className="audit-kpi-meta">Repeat rate blocks, deactivations &amp; deletions</div>
        </div>
      </div>

      {/* Active Rate-Limit Alerts & Reset Panel */}
      <section className="audit-alerts-panel" id="auditAlertsPanel" aria-label="Rate-Limit Violation Alerts & Admin Reset">
        <div className="audit-alerts-header">
          <div className="audit-alerts-title-wrap">
            <span className="audit-alerts-icon" aria-hidden="true">
              <ShieldAlert size={16} strokeWidth={2.2} />
            </span>
            <div>
              <h2 className="audit-alerts-title">Rate-Limit Alerts &amp; Admin Reset</h2>
              <p className="audit-alerts-subtitle">
                Alerts appear when a login limit (3/3) is exceeded or a user repeatedly submits after hitting the 3/day cap. Admins can reset any user or admin account below.
              </p>
            </div>
          </div>
          <div className="audit-alerts-header-actions">
            <span className="audit-alerts-count-text" id="auditAlertsCountText">0 active alerts</span>
            <button
              type="button"
              className="audit-alerts-toggle-btn"
              id="auditAlertsHistoryToggle"
              onClick={() => (window as any).toggleShowResolvedRateAlerts?.()}
            >
              Show Resolved
            </button>
          </div>
        </div>

        <div className="audit-manual-reset-bar" id="auditManualResetBar">
          <span className="audit-manual-reset-label">Reset User / Admin Limit:</span>
          <select
            id="auditManualResetSelect"
            className="audit-manual-reset-select"
            aria-label="Select user or admin account to reset"
            onChange={(ev) => {
              const inp = document.getElementById('auditManualResetInput') as HTMLInputElement | null;
              if (inp && ev.target.value) inp.value = ev.target.value;
            }}
          >
            <option value="">-- Select User or Admin --</option>
          </select>
          <input
            type="text"
            id="auditManualResetInput"
            className="audit-manual-reset-input"
            placeholder="Or enter Login ID (email) or Emp ID..."
            aria-label="Login ID or Employee ID to reset"
          />
          <select
            id="auditManualResetScope"
            className="audit-manual-reset-scope"
            aria-label="Select rate limit scope to reset"
          >
            <option value="all">All Login &amp; Forms (0/3)</option>
            <option value="login">Login Attempts Only</option>
            <option value="submitLeave">Leave Requests Only</option>
            <option value="changePassword">Password Changes Only</option>
            <option value="profileUpdate">Profile Updates Only</option>
            <option value="taskUpdate">Task Updates Only</option>
          </select>
          <button
            type="button"
            id="auditManualResetBtn"
            className="audit-manual-reset-btn"
            onClick={() => (window as any).handleManualResetFromUi?.()}
          >
            <Unlock size={14} strokeWidth={2.2} aria-hidden="true" />
            <span>Reset Limit</span>
          </button>
        </div>

        <div id="auditAlertsList">
          <div className="audit-alerts-empty">
            <span className="audit-alerts-empty-msg">Checking rate-limit alerts...</span>
          </div>
        </div>
      </section>

      <div className="audit-segmented-tabs" role="tablist" aria-label="Audit Trail Category Views">
        <button
          type="button"
          className="audit-seg-tab active"
          data-audit-tab="all"
          onClick={() => (window as any).setAuditQuickTab?.('all')}
        >
          <Activity size={14} strokeWidth={2.2} aria-hidden="true" />
          <span>All Activity</span>
        </button>
        <button
          type="button"
          className="audit-seg-tab"
          data-audit-tab="auth"
          onClick={() => (window as any).setAuditQuickTab?.('auth')}
        >
          <LogIn size={14} strokeWidth={2.2} aria-hidden="true" />
          <span>Login &amp; Logout</span>
        </button>
        <button
          type="button"
          className="audit-seg-tab"
          data-audit-tab="alerts"
          onClick={() => (window as any).setAuditQuickTab?.('alerts')}
        >
          <ShieldAlert size={14} strokeWidth={2.2} aria-hidden="true" />
          <span>Rate-Limit Alerts</span>
          <span id="auditAlertsTabCount" className="audit-tab-count" style={{ display: 'none' }}>0</span>
        </button>
        <button
          type="button"
          className="audit-seg-tab"
          data-audit-tab="users"
          onClick={() => (window as any).setAuditQuickTab?.('users')}
        >
          <span>User Lifecycle</span>
        </button>
        <button
          type="button"
          className="audit-seg-tab"
          data-audit-tab="tasks"
          onClick={() => (window as any).setAuditQuickTab?.('tasks')}
        >
          <span>Task Assignments</span>
        </button>
        <button
          type="button"
          className="audit-seg-tab"
          data-audit-tab="roles"
          onClick={() => (window as any).setAuditQuickTab?.('roles')}
        >
          <span>Roles &amp; Permissions</span>
        </button>
        <button
          type="button"
          className="audit-seg-tab"
          data-audit-tab="critical"
          onClick={() => (window as any).setAuditQuickTab?.('critical')}
        >
          <span>Deletions &amp; Deactivations</span>
        </button>
      </div>

      <div className="audit-workspace-card">
        <div className="audit-toolbar-header">
          <div className="audit-toolbar-filters">
            <div className="audit-search-wrap">
              <Search size={15} strokeWidth={2.2} aria-hidden="true" />
              <input
                type="text"
                id="auditSearchInput"
                placeholder="Search actor, target, user ID, task title, or summary..."
                onInput={() => (window as any).renderAuditTrailTable?.(1)}
              />
            </div>

            <select
              id="auditModuleFilter"
              className="audit-filter-select"
              aria-label="Filter by Module"
              onChange={() => (window as any).renderAuditTrailTable?.(1)}
            >
              <option value="all">All Modules</option>
              <option value="Authentication">Authentication</option>
              <option value="Rate Limits">Rate Limits</option>
              <option value="Users">Users</option>
              <option value="Tasks">Tasks</option>
              <option value="Roles">Roles</option>
              <option value="Branches">Branches</option>
              <option value="Assets">Assets</option>
              <option value="Leaves">Leaves</option>
              <option value="Settings">Settings</option>
              <option value="Backend">Backend</option>
            </select>

            <select
              id="auditActionFilter"
              className="audit-filter-select"
              aria-label="Filter by Action Type"
              onChange={() => (window as any).renderAuditTrailTable?.(1)}
            >
              <option value="all">All Actions</option>
              <option value="USER_LOGIN">User Logged In</option>
              <option value="USER_LOGOUT">User Logged Out</option>
              <option value="RATE_LIMIT_LOGIN_LOCKED">Login Limit Reached (3/3)</option>
              <option value="RATE_LIMIT_REPEAT_BLOCKED">Repeat Limit Violation</option>
              <option value="RATE_LIMIT_OVERRIDE_GRANTED">Request Permission Granted</option>
              <option value="RATE_LIMIT_ALERT_DISMISSED">Rate-Limit Alert Dismissed</option>
              <option value="TASK_ASSIGNED">Assigned Task</option>
              <option value="TASK_UPDATED">Updated Task</option>
              <option value="TASK_STATUS_UPDATED">Updated Task Status</option>
              <option value="TASK_DELETED">Deleted Task</option>
              <option value="USER_CREATED">Created User</option>
              <option value="USER_UPDATED">Updated User</option>
              <option value="USER_DEACTIVATED">Deactivated User</option>
              <option value="USER_ACTIVATED">Activated User</option>
              <option value="USER_DELETED">Deleted User</option>
              <option value="ROLE_ASSIGNED">Changed User Role</option>
              <option value="ROLE_PERMISSIONS_UPDATED">Updated Permissions</option>
              <option value="ROLE_CREATED">Created Role</option>
              <option value="ROLE_DELETED">Deleted Role</option>
              <option value="ASSET_ASSIGNED">Assigned Asset</option>
              <option value="ASSET_RETURNED">Returned Asset</option>
              <option value="LEAVE_APPROVED">Approved Leave</option>
              <option value="LEAVE_REJECTED">Rejected Leave</option>
              <option value="SETTINGS_UPDATED">Updated Settings</option>
            </select>

            <select
              id="auditActorFilter"
              className="audit-filter-select"
              aria-label="Filter by Actor"
              onChange={() => (window as any).renderAuditTrailTable?.(1)}
            >
              <option value="all">All Performed By</option>
            </select>

            <select
              id="auditDateFilter"
              className="audit-filter-select"
              aria-label="Filter by Date Range"
              onChange={() => (window as any).renderAuditTrailTable?.(1)}
            >
              <option value="all">All Time</option>
              <option value="today">Today</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>
          </div>

          <div className="audit-toolbar-right">
            <span id="auditCountSummary" className="audit-count-label">
              0 events
            </span>
          </div>
        </div>

        <div className="audit-table-scroll">
          <table className="audit-pro-table">
            <colgroup>
              <col style={{ width: '154px' }} />
              <col style={{ width: '212px' }} />
              <col style={{ width: '168px' }} />
              <col style={{ width: '98px' }} />
              <col />
              <col style={{ width: '104px' }} />
            </colgroup>
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Performed By</th>
                <th>Action</th>
                <th>Module</th>
                <th>Target &amp; Activity Summary</th>
                <th className="col-actions">Details</th>
              </tr>
            </thead>
            <tbody id="auditTableBody">
              <tr>
                <td colSpan={6} className="text-center" style={{ padding: '2.75rem', color: '#64748B' }}>
                  Loading audit trail...
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="audit-pagination-bar" id="auditPaginationBar" style={{ display: 'none' }}>
          <span className="audit-page-info" id="auditPageInfo">
            Showing 0 of 0
          </span>
          <div className="audit-page-controls">
            <button
              type="button"
              className="audit-page-btn"
              id="auditPrevPageBtn"
              onClick={() => (window as any).changeAuditPage?.(-1)}
            >
              Previous
            </button>
            <span className="audit-page-num" id="auditPageNumLabel">
              Page 1 of 1
            </span>
            <button
              type="button"
              className="audit-page-btn"
              id="auditNextPageBtn"
              onClick={() => (window as any).changeAuditPage?.(1)}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Audit Event Inspector Modal */}
      <div
        className="modal-overlay"
        id="auditDetailModal"
        style={{ display: 'none' }}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            (window as any).closeAuditDetailModal?.();
          }
        }}
      >
        <div className="modal-content audit-detail-modal">
          <div className="audit-modal-head">
            <div>
              <div className="audit-modal-kicker" id="auditModalLogId">AUD-0000</div>
              <h2 className="audit-modal-title" id="auditModalTitle">Event Details</h2>
            </div>
            <button
              type="button"
              className="audit-modal-close"
              onClick={() => (window as any).closeAuditDetailModal?.()}
              aria-label="Close modal"
            >
              <X size={18} strokeWidth={2.2} />
            </button>
          </div>

          <div className="audit-modal-summary-box" id="auditModalSummary">—</div>

          <div className="audit-modal-meta-grid">
            <div className="audit-modal-meta-block">
              <div className="audit-meta-heading">Performed By</div>
              <div className="audit-meta-primary" id="auditModalActorName">—</div>
              <div className="audit-meta-sub" id="auditModalActorMeta">—</div>
            </div>
            <div className="audit-modal-meta-block">
              <div className="audit-meta-heading">Affected Target</div>
              <div className="audit-meta-primary" id="auditModalTargetName">—</div>
              <div className="audit-meta-sub" id="auditModalTargetMeta">—</div>
            </div>
            <div className="audit-modal-meta-block">
              <div className="audit-meta-heading">Recorded Timestamp</div>
              <div className="audit-meta-primary" id="auditModalTimestampLocal">—</div>
              <div className="audit-meta-sub" id="auditModalTimestampUtc">—</div>
            </div>
            <div className="audit-modal-meta-block">
              <div className="audit-meta-heading">Module &amp; Event Type</div>
              <div className="audit-meta-primary" id="auditModalModule">—</div>
              <div className="audit-meta-sub" id="auditModalActionCode">—</div>
            </div>
          </div>

          <div className="audit-modal-details-section">
            <div className="audit-meta-heading" style={{ marginBottom: '8px' }}>
              Recorded Event Metadata
            </div>
            <div id="auditModalDetailsTable" className="audit-details-kv-list"></div>
          </div>

          <div className="modal-actions" style={{ marginTop: '1.25rem', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              id="auditModalUnlockBtn"
              className="audit-alert-btn-allow"
              style={{ display: 'none' }}
            >
              <Unlock size={15} strokeWidth={2.2} aria-hidden="true" />
              <span>Allow Request Again</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ marginLeft: 'auto' }}
              onClick={() => (window as any).closeAuditDetailModal?.()}
            >
              Close
            </button>
          </div>
        </div>
      </div>

      <div id="toastContainer" className="toast-container"></div>
      <ScriptRunner scripts={ADMIN_AUDIT_SCRIPTS} onReady={handleInit} />
    </>
  );
}
