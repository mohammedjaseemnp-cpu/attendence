'use client';

import { useCallback } from 'react';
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
            >
              👥 All Employee Tasks (Tracking Mode)
            </button>
            <button
              className="task-tab"
              id="tabMyTasksBtn"
              onClick={() => (window as any).switchTaskTab?.('my')}
            >
              👤 My Assigned Tasks
            </button>
          </div>

          <div className="search-bar-task">
            <div className="search-bar-left">
              <input
                type="text"
                id="taskSearchInput"
                placeholder="🔍 Search tasks, title, employee..."
                onInput={() => (window as any).renderTasksTable?.()}
              />
              <select
                id="taskStatusFilter"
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
                onChange={() => (window as any).renderTasksTable?.()}
              >
                <option value="">All Employees</option>
              </select>
            </div>
            <button
              className="btn btn-primary"
              onClick={() => (window as any).openCreateTaskModal?.()}
            >
              ➕ Assign New Task
            </button>
          </div>

          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ margin: 0 }}>
                <thead>
                  <tr>
                    <th style={{ width: '105px' }}>Task ID</th>
                    <th>Task Title &amp; Details</th>
                    <th>Assigned Employee</th>
                    <th>Priority</th>
                    <th>Due Date</th>
                    <th style={{ width: '140px' }}>Progress</th>
                    <th>Status</th>
                    <th style={{ width: '130px', textAlign: 'center' }}>Actions</th>
                  </tr>
                </thead>
                <tbody id="tasksTableBody">
                  <tr>
                    <td colSpan={8} className="text-center" style={{ padding: '2.5rem', color: '#6B7280' }}>
                      ⏳ Loading tasks...
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

      <div className="modal-overlay" id="taskFormModal" style={{ display: 'none' }}>
        <div className="modal-content">
          <h2 id="taskModalTitle">➕ Assign New Employee Task</h2>
          <form
            id="taskForm"
            onSubmit={(e) => {
              e.preventDefault();
              (window as any).handleSaveTaskForm?.(e);
            }}
          >
            <div className="form-group">
              <label htmlFor="taskTitleInput">Task Title *</label>
              <input
                type="text"
                id="taskTitleInput"
                placeholder="e.g. Conduct Security Audit of Branch 2"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="taskDescInput">Task Description &amp; Deliverables</label>
              <textarea
                id="taskDescInput"
                placeholder="Detailed instructions, requirements, and deliverables expected..."
              ></textarea>
            </div>

            <div className="form-group">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '6px',
                  gap: '8px',
                  flexWrap: 'wrap',
                }}
              >
                <label style={{ margin: 0 }}>
                  Assign To Employee(s) *{' '}
                  <span
                    id="taskAssigneeCountBadge"
                    style={{
                      display: 'inline-block',
                      marginLeft: '6px',
                      padding: '1px 8px',
                      borderRadius: '999px',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      background: '#EDE9FE',
                      color: '#6D28D9',
                    }}
                  >
                    0 selected
                  </span>
                </label>
                <button
                  type="button"
                  id="taskSelectAllBtn"
                  onClick={() => (window as any).toggleSelectAllAssignees?.()}
                  style={{
                    background: '#F3F4F6',
                    border: '1px solid #D1D5DB',
                    color: '#374151',
                    padding: '2px 10px',
                    borderRadius: '6px',
                    fontSize: '0.76rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Select All
                </button>
              </div>
              <input
                type="text"
                id="taskAssigneeSearchInput"
                placeholder="🔍 Search employee by name, ID, or department..."
                onInput={() => (window as any).filterAssigneeChecklist?.()}
                style={{ marginBottom: '6px', padding: '7px 10px', fontSize: '0.84rem' }}
              />
              <div
                id="taskAssigneeList"
                style={{
                  border: '1px solid #D1D5DB',
                  borderRadius: '8px',
                  maxHeight: '150px',
                  overflowY: 'auto',
                  background: '#F9FAFB',
                  padding: '4px',
                }}
              >
                <div style={{ padding: '8px', fontSize: '0.84rem', color: '#6B7280' }}>
                  Loading employees...
                </div>
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="taskDeptInput">Department</label>
              <input type="text" id="taskDeptInput" placeholder="Department (auto-filled)" />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div className="form-group">
                <label htmlFor="taskPrioritySelect">Priority</label>
                <select id="taskPrioritySelect" defaultValue="medium">
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
              <div className="form-group">
                <label htmlFor="taskDueDateInput">Due Date</label>
                <input type="date" id="taskDueDateInput" />
              </div>
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => (window as any).closeTaskFormModal?.()}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" id="saveTaskBtn">
                Save &amp; Assign Task
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="modal-overlay" id="trackTaskModal" style={{ display: 'none' }}>
        <div className="modal-content">
          <h2>👁️ Track Employee Task Progress</h2>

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
                  }}
                >
                  ✅ Mark Completed (100%)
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
            <label htmlFor="trackAdminReplyInput" style={{ color: '#3730A3', marginBottom: '6px' }}>
              💬 Admin / Supervisor Reply to Employee
            </label>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px' }}>
              <button
                type="button"
                onClick={() => (window as any).setQuickAdminReply?.('Good 👍')}
                style={{
                  background: 'white',
                  border: '1px solid #C7D2FE',
                  color: '#3730A3',
                  padding: '3px 10px',
                  borderRadius: '999px',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                👍 Good
              </button>
              <button
                type="button"
                onClick={() => (window as any).setQuickAdminReply?.('Ok 👌')}
                style={{
                  background: 'white',
                  border: '1px solid #C7D2FE',
                  color: '#3730A3',
                  padding: '3px 10px',
                  borderRadius: '999px',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                👌 Ok
              </button>
              <button
                type="button"
                onClick={() => (window as any).setQuickAdminReply?.('Great work, keep it up! 🔥')}
                style={{
                  background: 'white',
                  border: '1px solid #C7D2FE',
                  color: '#3730A3',
                  padding: '3px 10px',
                  borderRadius: '999px',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                🔥 Great Work
              </button>
              <button
                type="button"
                onClick={() => (window as any).setQuickAdminReply?.('Approved ✅')}
                style={{
                  background: 'white',
                  border: '1px solid #C7D2FE',
                  color: '#166534',
                  padding: '3px 10px',
                  borderRadius: '999px',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                ✅ Approved
              </button>
              <button
                type="button"
                onClick={() => (window as any).setQuickAdminReply?.('Please review and update 🔄')}
                style={{
                  background: 'white',
                  border: '1px solid #FCA5A5',
                  color: '#991B1B',
                  padding: '3px 10px',
                  borderRadius: '999px',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                🔄 Needs Revision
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
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#3730A3', textTransform: 'uppercase', marginBottom: '3px' }}>
              💬 Supervisor Reply
            </div>
            <div id="trackAdminReplyReadOnlyText" style={{ fontSize: '0.88rem', color: '#1E1B4B', fontWeight: 600 }}>—</div>
          </div>

          <div className="modal-actions">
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
            >
              💬 Send Reply
            </button>
          </div>
        </div>
      </div>

      <div id="toastContainer" className="toast-container"></div>
      <ScriptRunner scripts={ADMIN_TASKS_SCRIPTS} onReady={handleInit} />
    </>
  );
}
