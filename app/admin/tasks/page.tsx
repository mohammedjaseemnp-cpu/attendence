'use client';

import { useCallback } from 'react';
import {
  Check,
  CheckCircle2,
  Eye,
  Flame,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  ThumbsUp,
  User,
  Users,
} from 'lucide-react';
import ScriptRunner from '@/components/ScriptRunner';

const ADMIN_TASKS_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/sidebar.js',
  '/js/admin.js',
  '/js/tasks.js',
];

export default function AdminTasksPage() {
  const handleInit = useCallback(() => {
    const w = window as any;
    w.buildAdminSidebar?.('tasks');
    w.initAdminTasksPage?.();
  }, []);

  return (
    <>
          <div className="task-stats">
            <div className="task-stat-card">
              <div className="stat-value" id="statTotalTasks">0</div>
              <div className="stat-label">Total Assigned Tasks</div>
            </div>
            <div className="task-stat-card" style={{ borderLeftColor: '#3B82F6' }}>
              <div className="stat-value" id="statInProgress" style={{ color: '#1D4ED8' }}>0</div>
              <div className="stat-label">In Progress</div>
            </div>
            <div className="task-stat-card" style={{ borderLeftColor: '#8B5CF6' }}>
              <div className="stat-value" id="statInReview" style={{ color: '#6D28D9' }}>0</div>
              <div className="stat-label">In Review / Submitted</div>
            </div>
            <div className="task-stat-card" style={{ borderLeftColor: '#10B981' }}>
              <div className="stat-value" id="statCompleted" style={{ color: '#047857' }}>0</div>
              <div className="stat-label">Completed</div>
            </div>
            <div className="task-stat-card" style={{ borderLeftColor: '#EF4444' }}>
              <div className="stat-value" id="statOverdue" style={{ color: '#DC2626' }}>0</div>
              <div className="stat-label">Overdue Tasks</div>
            </div>
          </div>

          <div className="task-tabs">
            <button
              className="task-tab active"
              id="tabAllTasksBtn"
              onClick={() => (window as any).switchTaskTab?.('all')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Users size={15} strokeWidth={2.2} aria-hidden="true" /> All Employee Tasks (Tracking Mode)
            </button>
            <button
              className="task-tab"
              id="tabMyTasksBtn"
              onClick={() => (window as any).switchTaskTab?.('my')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <User size={15} strokeWidth={2.2} aria-hidden="true" /> My Assigned Tasks
            </button>
          </div>

          <div className="tasks-workspace-card">
            <div className="tasks-toolbar-header">
              <div className="tasks-toolbar-filters">
                <div className="tasks-search-wrap">
                  <Search size={15} strokeWidth={2.2} aria-hidden="true" />
                  <input
                    type="text"
                    id="taskSearchInput"
                    placeholder="Search tasks, title, employee..."
                    onInput={() => (window as any).renderTasksTable?.()}
                  />
                </div>
                <select
                  id="taskStatusFilter"
                  className="tasks-filter-select"
                  onChange={() => (window as any).renderTasksTable?.()}
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending</option>
                  <option value="in_progress">In Progress</option>
                  <option value="review">In Review</option>
                  <option value="completed">Completed</option>
                </select>
                <select
                  id="taskPriorityFilter"
                  className="tasks-filter-select"
                  onChange={() => (window as any).renderTasksTable?.()}
                >
                  <option value="all">All Priorities</option>
                  <option value="urgent">Urgent</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
                <select
                  id="taskEmployeeFilter"
                  className="tasks-filter-select"
                  onChange={() => (window as any).renderTasksTable?.()}
                >
                  <option value="">All Employees</option>
                </select>
              </div>
              <div className="tasks-toolbar-right">
                <span id="tasksCountSummary" className="tasks-count-label">
                  0 tasks
                </span>
                <button
                  className="btn btn-primary"
                  onClick={() => (window as any).openCreateTaskModal?.()}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Plus size={16} strokeWidth={2.4} aria-hidden="true" /> Assign New Task
                </button>
              </div>
            </div>

            <div className="tasks-table-scroll">
              <table className="tasks-pro-table">
                <colgroup>
                  <col style={{ width: '108px' }} />
                  <col />
                  <col style={{ width: '196px' }} />
                  <col style={{ width: '104px' }} />
                  <col style={{ width: '118px' }} />
                  <col style={{ width: '136px' }} />
                  <col style={{ width: '134px' }} />
                  <col style={{ width: '172px' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>Task ID</th>
                    <th>Task Title &amp; Details</th>
                    <th>Assigned Employee</th>
                    <th>Priority</th>
                    <th>Due Date</th>
                    <th>Progress</th>
                    <th>Status</th>
                    <th className="col-actions">Actions</th>
                  </tr>
                </thead>
                <tbody id="tasksTableBody">
                  <tr>
                    <td colSpan={8} className="text-center" style={{ padding: '2.5rem', color: '#64748B' }}>
                      Loading tasks...
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

      <div className="modal-overlay" id="taskFormModal" style={{ display: 'none' }}>
        <div className="modal-content task-assign-modal">
          <div className="task-assign-header">
            <div className="task-assign-header-icon" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </div>
            <div className="task-assign-header-text">
              <h2 id="taskModalTitle" className="task-assign-title">Assign New Employee Task</h2>
              <p id="taskModalSubtitle" className="task-assign-subtitle">Assign a new task to an employee</p>
            </div>
          </div>

          <hr className="task-assign-divider" />

          <form
            id="taskForm"
            onSubmit={(e) => {
              e.preventDefault();
              (window as any).handleSaveTaskForm?.(e);
            }}
          >
            <div className="task-field-group">
              <div className="task-field-label-row">
                <span className="task-field-label-left">
                  <span className="task-field-icon" aria-hidden="true">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                      <rect x="4" y="2" width="16" height="20" rx="3" />
                      <line x1="8" y1="8" x2="16" y2="8" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
                      <line x1="8" y1="12" x2="16" y2="12" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
                      <line x1="8" y1="16" x2="13" y2="16" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                  </span>
                  <label htmlFor="taskTitleInput" className="task-field-label">Task Title *</label>
                </span>
              </div>
              <input
                type="text"
                id="taskTitleInput"
                className="task-pill-input"
                placeholder="e.g. Conduct Security Audit"
                required
              />
            </div>

            <div className="task-field-group">
              <div className="task-field-label-row">
                <span className="task-field-label-left">
                  <span className="task-field-icon" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                      <circle cx="4" cy="6" r="1.3" fill="currentColor" />
                      <line x1="9" y1="6" x2="20" y2="6" />
                      <circle cx="4" cy="12" r="1.3" fill="currentColor" />
                      <line x1="9" y1="12" x2="20" y2="12" />
                      <circle cx="4" cy="18" r="1.3" fill="currentColor" />
                      <line x1="9" y1="18" x2="20" y2="18" />
                    </svg>
                  </span>
                  <label htmlFor="taskDescInput" className="task-field-label">Task Description &amp; Deliverables</label>
                </span>
                <button
                  type="button"
                  className="task-desc-expand-btn"
                  title="Expand or collapse description area"
                  onClick={() => {
                    const el = document.getElementById('taskDescInput') as HTMLTextAreaElement | null;
                    if (el) {
                      el.style.minHeight = el.style.minHeight === '140px' ? '82px' : '140px';
                    }
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="8 9 12 5 16 9" />
                    <polyline points="8 15 12 19 16 15" />
                  </svg>
                </button>
              </div>
              <textarea
                id="taskDescInput"
                className="task-pill-textarea"
                placeholder="Detailed instructions, requirements, and deliverables..."
              ></textarea>
            </div>

            <div className="task-field-group">
              <div className="task-field-label-row" style={{ marginBottom: '0.55rem' }}>
                <span className="task-field-label-left" style={{ flexWrap: 'wrap' }}>
                  <span className="task-field-icon" aria-hidden="true">
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
                      <circle cx="9" cy="8" r="3.5" />
                      <circle cx="16.5" cy="9" r="2.7" />
                      <rect x="3" y="13.5" width="12" height="6.5" rx="3.2" />
                      <rect x="13" y="14" width="8" height="5.5" rx="2.7" />
                    </svg>
                  </span>
                  <label className="task-field-label">Assign To Employee(s) *</label>
                  <span id="taskAssigneeCountBadge" className="task-selected-pill">
                    0 selected
                  </span>
                </span>
                <button
                  type="button"
                  id="taskSelectAllBtn"
                  className="task-select-all-pill"
                  onClick={() => (window as any).toggleSelectAllAssignees?.()}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <circle cx="9" cy="8" r="3.5" />
                    <circle cx="16.5" cy="9" r="2.7" />
                    <rect x="3" y="13.5" width="12" height="6.5" rx="3.2" />
                    <rect x="13" y="14" width="8" height="5.5" rx="2.7" />
                  </svg>
                  <span id="taskSelectAllBtnLabel">Select All</span>
                </button>
              </div>

              <div className="task-search-pill-wrap">
                <span className="task-search-pill-icon" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round">
                    <circle cx="11" cy="11" r="7" />
                    <line x1="16.5" y1="16.5" x2="21" y2="21" />
                  </svg>
                </span>
                <input
                  type="text"
                  id="taskAssigneeSearchInput"
                  className="task-pill-input with-left-icon"
                  placeholder="Search employee by name..."
                  onInput={() => (window as any).filterAssigneeChecklist?.()}
                />
              </div>

              <div id="taskAssigneeList" className="task-assignee-card">
                <div style={{ padding: '8px', fontSize: '0.84rem', color: '#6B7280' }}>
                  Loading employees...
                </div>
              </div>
            </div>

            <div className="task-field-group">
              <div className="task-field-label-row">
                <span className="task-field-label-left">
                  <span className="task-field-icon" aria-hidden="true">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                      <rect x="4" y="3" width="16" height="18" rx="2.5" />
                      <rect x="8" y="7" width="2.5" height="2.5" fill="#FFFFFF" />
                      <rect x="13.5" y="7" width="2.5" height="2.5" fill="#FFFFFF" />
                      <rect x="8" y="12" width="2.5" height="2.5" fill="#FFFFFF" />
                      <rect x="13.5" y="12" width="2.5" height="2.5" fill="#FFFFFF" />
                      <rect x="10.5" y="16.5" width="3" height="4.5" fill="#FFFFFF" />
                    </svg>
                  </span>
                  <label htmlFor="taskDeptInput" className="task-field-label">Department</label>
                </span>
              </div>
              <input
                type="text"
                id="taskDeptInput"
                className="task-pill-input task-dept-autofill"
                placeholder="Department (auto-filled)"
              />
            </div>

            <div className="task-priority-date-row">
              <div className="task-inline-pill-control">
                <span className="task-field-icon" aria-hidden="true">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2" />
                  </svg>
                </span>
                <select id="taskPrioritySelect" className="task-inline-select" defaultValue="medium" aria-label="Priority">
                  <option value="low">Priority Low</option>
                  <option value="medium">Priority Medium</option>
                  <option value="high">Priority High</option>
                  <option value="urgent">Priority Urgent</option>
                </select>
              </div>

              <div className="task-inline-pill-control task-duedate-pill">
                <span className="task-field-label-left" style={{ gap: '7px' }}>
                  <span className="task-field-icon" aria-hidden="true">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                      <rect x="3" y="5" width="18" height="16" rx="3" />
                      <line x1="8" y1="3" x2="8" y2="7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                      <line x1="16" y1="3" x2="16" y2="7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                      <line x1="3" y1="10" x2="21" y2="10" stroke="#FFFFFF" strokeWidth="1.8" />
                      <circle cx="9" cy="14.5" r="1.4" fill="#FFFFFF" />
                      <circle cx="15" cy="14.5" r="1.4" fill="#FFFFFF" />
                    </svg>
                  </span>
                  <label htmlFor="taskDueDateInput" className="task-inline-pill-label" style={{ margin: 0 }}>
                    Due Date
                  </label>
                </span>
                <input type="date" id="taskDueDateInput" className="task-inline-date-input" />
              </div>
            </div>

            <div className="task-assign-footer">
              <button
                type="button"
                className="task-btn-cancel"
                onClick={() => (window as any).closeTaskFormModal?.()}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
                <span>Cancel</span>
              </button>
              <button type="submit" className="task-btn-submit" id="saveTaskBtn">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <rect x="4" y="3" width="16" height="18" rx="2.5" />
                  <rect x="8" y="3" width="8" height="5" fill="#6D28D9" />
                  <rect x="7" y="12" width="10" height="6" rx="1" fill="#6D28D9" />
                </svg>
                <span id="saveTaskBtnLabel">Save &amp; Assign Task</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="modal-overlay" id="trackTaskModal" style={{ display: 'none' }}>
        <div className="modal-content modal-inner-scroll-card">
          <h2 style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            <Eye size={20} strokeWidth={2.2} style={{ color: 'var(--primary)' }} aria-hidden="true" />
            Track Employee Task Progress
          </h2>

          <div className="modal-inner-scroll-body">
          <div className="detail-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
              <span className="detail-label" id="trackTaskIdDisplay">TSK0001</span>
              <span className="detail-label" style={{ color: '#059669' }} id="trackTaskDueDateDisplay">
                Due: 2026-11-28
              </span>
            </div>
            <div className="detail-val" id="trackTaskTitleDisplay" style={{ fontSize: '1.05rem', marginBottom: '6px' }}></div>
            <div style={{ fontSize: '0.85rem', color: '#4B5563', lineHeight: 1.4 }} id="trackTaskDescDisplay"></div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '1rem' }}>
            <div className="detail-card" style={{ margin: 0 }}>
              <div className="detail-label">Assignee</div>
              <div className="detail-val" id="trackTaskAssigneeDisplay" style={{ fontSize: '0.85rem' }}>—</div>
            </div>
            <div className="detail-card" style={{ margin: 0 }}>
              <div className="detail-label">Assigned By</div>
              <div className="detail-val" id="trackTaskAssignerDisplay" style={{ fontSize: '0.85rem' }}>—</div>
            </div>
          </div>

          <div className="form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
              <label style={{ margin: 0 }}>Employee Progress Percentage</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <button
                  type="button"
                  id="quickCompleteBtn"
                  className="btn btn-sm"
                  onClick={() => (window as any).markTaskCompletedQuick?.()}
                  style={{
                    background: '#DCFCE7',
                    color: '#166534',
                    border: '1px solid #86EFAC',
                    padding: '3px 10px',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    borderRadius: '6px',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <CheckCircle2 size={14} strokeWidth={2.2} aria-hidden="true" /> Mark Completed (100%)
                </button>
                <strong id="trackTaskProgressVal" style={{ color: 'var(--primary)', fontSize: '1rem' }}>
                  0%
                </strong>
              </div>
            </div>
            <input
              type="range"
              id="trackTaskProgressSlider"
              min="0"
              max="100"
              step="5"
              defaultValue="0"
              style={{ width: '100%', accentColor: 'var(--primary)' }}
              onInput={(e) =>
                (window as any).handleProgressSliderChange?.((e.target as HTMLInputElement).value)
              }
            />
          </div>

          <div className="form-group">
            <label htmlFor="trackTaskStatusSelect">Task Lifecycle Status</label>
            <select id="trackTaskStatusSelect">
              <option value="pending">Pending (Not Started)</option>
              <option value="in_progress">In Progress</option>
              <option value="review">In Review (Submitted by Employee)</option>
              <option value="completed">Completed &amp; Verified</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="trackTaskNotes">Employee Daily Progress Report (What Was Done)</label>
            <textarea id="trackTaskNotes" placeholder="No daily progress report submitted yet..."></textarea>
          </div>

          <div
            className="form-group"
            id="trackAdminReplySection"
            style={{
              background: '#EEF2FF',
              border: '1px solid #C7D2FE',
              borderRadius: '10px',
              padding: '12px 14px',
              marginTop: '0.75rem',
            }}
          >
            <label htmlFor="trackAdminReplyInput" style={{ color: '#3730A3', marginBottom: '6px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <MessageSquare size={15} strokeWidth={2.2} aria-hidden="true" /> Admin / Supervisor Reply to Employee
            </label>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px' }}>
              <button
                type="button"
                onClick={() => (window as any).setQuickAdminReply?.('Good')}
                style={{
                  background: 'white',
                  border: '1px solid #C7D2FE',
                  color: '#3730A3',
                  padding: '3px 10px',
                  borderRadius: '999px',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <ThumbsUp size={12} strokeWidth={2.2} aria-hidden="true" /> Good
              </button>
              <button
                type="button"
                onClick={() => (window as any).setQuickAdminReply?.('Ok')}
                style={{
                  background: 'white',
                  border: '1px solid #C7D2FE',
                  color: '#3730A3',
                  padding: '3px 10px',
                  borderRadius: '999px',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <Check size={12} strokeWidth={2.4} aria-hidden="true" /> Ok
              </button>
              <button
                type="button"
                onClick={() => (window as any).setQuickAdminReply?.('Great work, keep it up!')}
                style={{
                  background: 'white',
                  border: '1px solid #C7D2FE',
                  color: '#3730A3',
                  padding: '3px 10px',
                  borderRadius: '999px',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <Flame size={12} strokeWidth={2.2} aria-hidden="true" /> Great Work
              </button>
              <button
                type="button"
                onClick={() => (window as any).setQuickAdminReply?.('Approved')}
                style={{
                  background: 'white',
                  border: '1px solid #C7D2FE',
                  color: '#166534',
                  padding: '3px 10px',
                  borderRadius: '999px',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <CheckCircle2 size={12} strokeWidth={2.2} aria-hidden="true" /> Approved
              </button>
              <button
                type="button"
                onClick={() => (window as any).setQuickAdminReply?.('Please review and update')}
                style={{
                  background: 'white',
                  border: '1px solid #FCA5A5',
                  color: '#991B1B',
                  padding: '3px 10px',
                  borderRadius: '999px',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <RefreshCw size={12} strokeWidth={2.2} aria-hidden="true" /> Needs Revision
              </button>
            </div>
            <textarea
              id="trackAdminReplyInput"
              placeholder="Write feedback or reply (e.g., Good, Ok, well done)..."
              style={{ minHeight: '60px', background: 'white' }}
            ></textarea>
          </div>

          <div
            id="trackAdminReplyReadOnly"
            style={{
              display: 'none',
              background: '#EEF2FF',
              border: '1px solid #C7D2FE',
              borderRadius: '8px',
              padding: '10px 14px',
              marginBottom: '1rem',
            }}
          >
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#3730A3', textTransform: 'uppercase', marginBottom: '3px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <MessageSquare size={13} strokeWidth={2.2} aria-hidden="true" /> Supervisor Reply
            </div>
            <div id="trackAdminReplyReadOnlyText" style={{ fontSize: '0.88rem', color: '#1E1B4B', fontWeight: 600 }}>—</div>
          </div>
          </div>

          <div className="modal-actions" style={{ flexShrink: 0 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => (window as any).closeTrackTaskModal?.()}
            >
              Close
            </button>
            <button
              type="button"
              className="btn btn-primary"
              id="saveTrackStatusBtn"
              onClick={() => (window as any).handleSaveTrackStatus?.()}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <MessageSquare size={15} strokeWidth={2.2} aria-hidden="true" /> Send Reply
            </button>
          </div>
        </div>
      </div>

      <div id="toastContainer" className="toast-container"></div>
      <ScriptRunner scripts={ADMIN_TASKS_SCRIPTS} onReady={handleInit} />
    </>
  );
}
