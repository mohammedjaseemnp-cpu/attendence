'use client';

import { useCallback } from 'react';
import {
  Activity,
  Download,
  History,
  RefreshCw,
  Search,
  ShieldAlert,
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
            <span className="audit-kpi-label">Deactivations &amp; Deletions</span>
            <span className="audit-kpi-icon danger" aria-hidden="true">
              <ShieldAlert size={16} strokeWidth={2.2} />
            </span>
          </div>
          <div className="audit-kpi-value" id="auditStatCritical">0</div>
          <div className="audit-kpi-meta">High-sensitivity administrative actions</div>
        </div>
      </div>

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

          <div className="modal-actions" style={{ marginTop: '1.25rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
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
