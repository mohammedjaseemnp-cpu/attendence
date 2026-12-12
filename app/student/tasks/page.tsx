'use client';

import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, MessageSquare, Rocket } from 'lucide-react';
import ScriptRunner from '@/components/ScriptRunner';

const STUDENT_TASKS_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/student.js',
];

export default function StudentTasksPage() {
  const navigate = useNavigate();

  const handleInit = useCallback(() => {
    const w = window as any;
    let myTasks: any[] = [];
    let currentFilter = 'all';
    const currentStudentSession = typeof w.getSession === 'function' ? w.getSession() : null;

    if (!currentStudentSession || !currentStudentSession.userId) {
      navigate('/');
      return;
    }

    const uEl = document.getElementById('headerUserName');
    if (uEl) uEl.textContent = currentStudentSession.userName || 'Employee';

    function isAssignedToMe(t: any) {
      if (!t || !currentStudentSession) return false;
      return (
        String(t.assignedTo || '').trim().toUpperCase() ===
        String(currentStudentSession.userId || '').trim().toUpperCase()
      );
    }

    function renderMyTaskStats() {
      const tot = myTasks.length;
      let inP = 0,
        rev = 0,
        comp = 0;
      myTasks.forEach((t) => {
        const s = (t.status || 'pending').toLowerCase();
        if (s === 'completed') comp++;
        else if (s === 'in_progress') inP++;
        else if (s === 'review') rev++;
      });
      const elTot = document.getElementById('myStatTotal');
      const elInP = document.getElementById('myStatInProgress');
      const elRev = document.getElementById('myStatInReview');
      const elComp = document.getElementById('myStatCompleted');
      if (elTot) elTot.textContent = String(tot);
      if (elInP) elInP.textContent = String(inP);
      if (elRev) elRev.textContent = String(rev);
      if (elComp) elComp.textContent = String(comp);
    }

    function renderMyTasksGrid() {
      const container = document.getElementById('myTasksGrid');
      if (!container) return;

      const searchEl = document.getElementById('myTaskSearchInput') as HTMLInputElement | null;
      const q = (searchEl?.value || '').toLowerCase().trim();
      const today = new Date().toISOString().split('T')[0];

      const list = myTasks.filter((t) => {
        const s = (t.status || 'pending').toLowerCase();
        if (currentFilter === 'active' && s !== 'in_progress' && s !== 'pending') return false;
        if (currentFilter === 'review' && s !== 'review') return false;
        if (currentFilter === 'completed' && s !== 'completed') return false;

        if (q) {
          const matchTitle = (t.title || '').toLowerCase().includes(q);
          const matchDesc = (t.description || '').toLowerCase().includes(q);
          if (!matchTitle && !matchDesc) return false;
        }
        return true;
      });

      if (list.length === 0) {
        container.innerHTML = `
          <div style="grid-column: 1 / -1; text-align: center; padding: 3rem; background: white; border-radius: 12px; box-shadow: var(--shadow);">
            <div style="display: inline-flex; align-items: center; justify-content: center; width: 48px; height: 48px; border-radius: 14px; background: #F5F3FF; color: #6D28D9; margin-bottom: 0.75rem;">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
            </div>
            <div style="font-size: 1.05rem; font-weight: 700; color: #1F2937;">No tasks found</div>
            <div style="font-size: 0.85rem; color: #6B7280; margin-top: 4px;">You have no tasks matching this filter.</div>
          </div>
        `;
        return;
      }

      const esc =
        typeof w.escapeHtml === 'function'
          ? w.escapeHtml
          : (s: unknown) =>
              String(s ?? '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#039;');
      const iconFlame = '<svg class="ui-icon-inline" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>';
      const iconZap = '<svg class="ui-icon-inline" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>';
      const iconWarn = '<svg class="ui-icon-inline" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>';
      const iconFile = '<svg class="ui-icon-inline" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>';
      const iconMsg = '<svg class="ui-icon-inline" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
      const iconPlay = '<svg class="ui-icon-inline" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="5 3 19 12 5 21 5 3"/></svg>';
      const iconEdit = '<svg class="ui-icon-inline" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>';

      container.innerHTML = list
        .map((t) => {
          const isOverdue = t.status !== 'completed' && t.dueDate && t.dueDate < today;
          const progress = Math.min(100, Math.max(0, parseInt(t.progress, 10) || 0));
          const progressColor =
            progress >= 100
              ? '#10B981'
              : progress >= 60
                ? '#3B82F6'
                : progress >= 30
                  ? '#F59E0B'
                  : '#EF4444';

          let pBadge = '<span class="badge" style="background:#E0E7FF;color:#3730A3;">Medium</span>';
          if (t.priority === 'urgent')
            pBadge = `<span class="badge" style="background:#FEE2E2;color:#991B1B;display:inline-flex;align-items:center;">${iconFlame}Urgent</span>`;
          else if (t.priority === 'high')
            pBadge = `<span class="badge" style="background:#FFEDD5;color:#C2410C;display:inline-flex;align-items:center;">${iconZap}High</span>`;
          else if (t.priority === 'low')
            pBadge = '<span class="badge" style="background:#F3F4F6;color:#4B5563;">Low</span>';

          let sBadge = '<span class="badge badge-late">Pending</span>';
          if (t.status === 'in_progress')
            sBadge = '<span class="badge" style="background:#DBEAFE;color:#1D4ED8;">In Progress</span>';
          else if (t.status === 'review')
            sBadge = '<span class="badge" style="background:#F3E8FF;color:#7E22CE;">In Review</span>';
          else if (t.status === 'completed')
            sBadge = '<span class="badge badge-present">Completed</span>';

          return `
            <div class="task-item-card">
              <div>
                <div class="task-card-header">
                  <span class="task-card-id">${esc(t.taskId)}</span>
                  <div>${pBadge}</div>
                </div>
                <div class="task-card-title">${esc(t.title)}</div>
                <div class="task-card-desc">${esc(t.description || 'No detailed instructions.')}</div>
              </div>

              <div>
                <div class="task-card-meta">
                  <div class="task-card-meta-row">
                    <span style="color: #6B7280;">Assigned By:</span>
                    <strong>${esc(t.assignedByName || t.assignedBy)}</strong>
                  </div>
                  <div class="task-card-meta-row">
                    <span style="color: #6B7280;">Due Date:</span>
                    <strong style="color: ${isOverdue ? '#DC2626' : '#1F2937'}; display:inline-flex; align-items:center; gap:4px;">${esc(t.dueDate || '—')} ${isOverdue ? `${iconWarn}Overdue` : ''}</strong>
                  </div>
                  <div class="task-card-meta-row" style="margin-top: 6px;">
                    <span style="color: #6B7280;">Status:</span>
                    <div>${sBadge}</div>
                  </div>
                </div>

                <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.8rem; font-weight: 700; color: #4B5563;">
                  <span>Progress</span>
                  <span>${progress}%</span>
                </div>
                <div class="progress-bar-wrap">
                  <div class="progress-bar-fill" style="width: ${progress}%; background: ${progressColor};"></div>
                </div>

                ${
                  t.completionNotes
                    ? `
                  <div style="background: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 6px; padding: 6px 10px; font-size: 0.78rem; color: #166534; margin-bottom: 8px; white-space: pre-line;">
                    <strong style="display:inline-flex;align-items:center;">${iconFile}Daily Progress Report:</strong>\n${esc(t.completionNotes)}
                  </div>
                `
                    : ''
                }

                ${
                  t.adminReply
                    ? `
                  <div style="background: #EEF2FF; border: 1px solid #C7D2FE; border-radius: 6px; padding: 6px 10px; font-size: 0.78rem; color: #3730A3; margin-bottom: 10px;">
                    <strong style="display:inline-flex;align-items:center;">${iconMsg}Supervisor Reply:</strong> ${esc(t.adminReply)}
                  </div>
                `
                    : ''
                }

                <div class="task-card-actions">
                  ${
                    (t.status || 'pending').toLowerCase() === 'pending'
                      ? `
                    <button class="btn btn-secondary task-action-btn" onclick="quickStartStudentTask('${esc(t.taskId)}')" title="Start working on this task">
                      ${iconPlay}<span>Start Task</span>
                    </button>
                  `
                      : ''
                  }
                  <button class="btn btn-primary task-action-btn" onclick="openStudentTaskModal('${esc(t.taskId)}')">
                    ${iconEdit}<span>Update Progress &amp; Daily Report</span>
                  </button>
                </div>
              </div>
            </div>
          `;
        })
        .join('');
    }

    w.renderMyTasksGrid = renderMyTasksGrid;
    w.filterMyTasks = (mode: string) => {
      currentFilter = mode;
      ['All', 'Active', 'Review', 'Completed'].forEach((f) => {
        const b = document.getElementById(`filter${f}Btn`);
        if (b) {
          b.classList.toggle('btn-primary', f.toLowerCase() === mode);
          b.classList.toggle('btn-secondary', f.toLowerCase() !== mode);
        }
      });
      renderMyTasksGrid();
    };

    w.openStudentTaskModal = (taskId: string) => {
      const task = myTasks.find((t) => t.taskId === taskId);
      if (!task) return;

      const modal = document.getElementById('studentTaskModal');
      if (!modal) return;
      const elId = document.getElementById('modalTaskId');
      const elDue = document.getElementById('modalDueDate');
      const elTitle = document.getElementById('modalTaskTitle');
      const elDesc = document.getElementById('modalTaskDesc');
      if (elId) elId.textContent = task.taskId;
      if (elDue) elDue.textContent = task.dueDate ? `Due: ${task.dueDate}` : '';
      if (elTitle) elTitle.textContent = task.title;
      if (elDesc) elDesc.textContent = task.description || '';

      const slider = document.getElementById('modalProgressSlider') as HTMLInputElement | null;
      const valText = document.getElementById('modalProgressVal');
      const statusSelect = document.getElementById('modalStatusSelect') as HTMLSelectElement | null;
      const notes = document.getElementById('modalCompletionNotes') as HTMLTextAreaElement | null;

      if (slider) slider.value = String(task.progress || 0);
      if (valText) valText.textContent = (task.progress || 0) + '%';
      if (statusSelect) statusSelect.value = (task.status || 'pending').toLowerCase();
      if (notes) notes.value = task.completionNotes || '';

      const replyBox = document.getElementById('modalAdminReplyBox');
      const replyText = document.getElementById('modalAdminReplyText');
      if (replyBox && replyText) {
        if (task.adminReply) {
          replyText.textContent = task.adminReply;
          replyBox.style.display = 'block';
        } else {
          replyBox.style.display = 'none';
        }
      }

      modal.dataset.currentTaskId = taskId;
      modal.style.display = 'flex';
      modal.classList.add('active');
    };

    w.closeStudentTaskModal = () => {
      const modal = document.getElementById('studentTaskModal');
      if (modal) {
        modal.style.display = 'none';
        modal.classList.remove('active');
      }
    };

    w.appendTodayStamp = () => {
      const notesEl = document.getElementById('modalCompletionNotes') as HTMLTextAreaElement | null;
      if (!notesEl) return;
      const todayStr = new Date().toISOString().split('T')[0];
      const prefix = `[${todayStr}] `;
      if (notesEl.value.trim()) {
        notesEl.value = notesEl.value.trim() + '\n' + prefix;
      } else {
        notesEl.value = prefix;
      }
      notesEl.focus();
    };

    w.markStudentCompletedQuick = () => {
      const slider = document.getElementById('modalProgressSlider') as HTMLInputElement | null;
      const valText = document.getElementById('modalProgressVal');
      const statusSelect = document.getElementById('modalStatusSelect') as HTMLSelectElement | null;
      if (slider) slider.value = '100';
      if (valText) valText.textContent = '100%';
      if (statusSelect) statusSelect.value = 'completed';
    };

    w.handleStudentSlider = (val: string) => {
      const valText = document.getElementById('modalProgressVal');
      if (valText) valText.textContent = val + '%';
      const statusSelect = document.getElementById('modalStatusSelect') as HTMLSelectElement | null;
      if (statusSelect) {
        if (parseInt(val, 10) === 100) statusSelect.value = 'review';
        else if (parseInt(val, 10) > 0 && statusSelect.value === 'pending')
          statusSelect.value = 'in_progress';
      }
    };

    w.saveStudentProgress = async () => {
      const modal = document.getElementById('studentTaskModal');
      const taskId = modal?.dataset.currentTaskId;
      if (!taskId) return;

      const slider = document.getElementById('modalProgressSlider') as HTMLInputElement | null;
      const statusSelect = document.getElementById('modalStatusSelect') as HTMLSelectElement | null;
      const notesEl = document.getElementById('modalCompletionNotes') as HTMLTextAreaElement | null;
      const progress = parseInt(slider?.value || '0', 10) || 0;
      const status = statusSelect?.value || 'pending';
      const notes = (notesEl?.value || '').trim();

      const btn = document.getElementById('saveStudentProgressBtn') as HTMLButtonElement | null;
      if (btn) btn.disabled = true;

      try {
        w.showToast?.('Saving progress...', 'info');
        const res = await w.updateTaskStatus(taskId, status, progress, notes);
        if (res && res.success) {
          const todayStr = new Date().toISOString().split('T')[0];
          const localIdx = myTasks.findIndex((t) => t.taskId === taskId);
          if (localIdx !== -1) {
            myTasks[localIdx] = {
              ...myTasks[localIdx],
              status,
              progress,
              completionNotes: notes,
              updatedAt: todayStr,
            };
          }
          try {
            const cached = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
            const cIdx = cached.findIndex((t: any) => t.taskId === taskId);
            if (cIdx !== -1) {
              cached[cIdx] = {
                ...cached[cIdx],
                status,
                progress,
                completionNotes: notes,
                updatedAt: todayStr,
              };
              localStorage.setItem('techy_tasks', JSON.stringify(cached));
            }
          } catch (_) {}

          renderMyTaskStats();
          renderMyTasksGrid();
          w.showToast?.('Progress & daily report submitted!', 'success');
          w.closeStudentTaskModal();
        } else {
          w.showToast?.((res && res.message) || 'Failed to update progress.', 'error');
        }
      } catch (err: any) {
        w.showToast?.('Error: ' + err.message, 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    };

    w.quickStartStudentTask = async (taskId: string) => {
      const task = myTasks.find((t) => t.taskId === taskId);
      if (!task) return;
      const newProg = Math.max(10, parseInt(task.progress, 10) || 0);
      try {
        w.showToast?.('Starting task...', 'info');
        const res = await w.updateTaskStatus(
          taskId,
          'in_progress',
          newProg,
          task.completionNotes || 'Started working on task.'
        );
        if (res && res.success) {
          const todayStr = new Date().toISOString().split('T')[0];
          task.status = 'in_progress';
          task.progress = newProg;
          task.updatedAt = todayStr;
          try {
            const cached = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
            const cIdx = cached.findIndex((t: any) => t.taskId === taskId);
            if (cIdx !== -1) {
              cached[cIdx] = {
                ...cached[cIdx],
                status: 'in_progress',
                progress: newProg,
                updatedAt: todayStr,
              };
              localStorage.setItem('techy_tasks', JSON.stringify(cached));
            }
          } catch (_) {}
          renderMyTaskStats();
          renderMyTasksGrid();
          w.showToast?.('Task marked In Progress!', 'success');
        } else {
          w.showToast?.((res && res.message) || 'Could not start task.', 'error');
        }
      } catch (err: any) {
        w.showToast?.('Error: ' + err.message, 'error');
      }
    };

    try {
      const allCached = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
      myTasks = allCached.filter(isAssignedToMe);
    } catch (_) {
      myTasks = [];
    }
    renderMyTaskStats();
    renderMyTasksGrid();

    if (typeof w.getTasks === 'function') {
      w.getTasks({ empId: currentStudentSession.userId })
        .then((res: any) => {
          if (res && res.success && Array.isArray(res.data)) {
            myTasks = res.data.filter(isAssignedToMe);
            renderMyTaskStats();
            renderMyTasksGrid();
          }
        })
        .catch(() => {});
    }
  }, [navigate]);

  return (
    <>
          <div className="task-stat-grid">
            <div className="task-stat-card">
              <div className="val" id="myStatTotal">0</div>
              <div className="lbl">Total Assigned Tasks</div>
            </div>
            <div className="task-stat-card" style={{ borderLeftColor: '#3B82F6' }}>
              <div className="val" id="myStatInProgress" style={{ color: '#1D4ED8' }}>0</div>
              <div className="lbl">In Progress</div>
            </div>
            <div className="task-stat-card" style={{ borderLeftColor: '#8B5CF6' }}>
              <div className="val" id="myStatInReview" style={{ color: '#6D28D9' }}>0</div>
              <div className="lbl">Under Review</div>
            </div>
            <div className="task-stat-card" style={{ borderLeftColor: '#10B981' }}>
              <div className="val" id="myStatCompleted" style={{ color: '#047857' }}>0</div>
              <div className="lbl">Completed Tasks</div>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '1.25rem',
              flexWrap: 'wrap',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                className="btn btn-secondary btn-sm"
                id="filterAllBtn"
                onClick={() => (window as any).filterMyTasks?.('all')}
                style={{ fontWeight: 600 }}
              >
                All
              </button>
              <button
                className="btn btn-secondary btn-sm"
                id="filterActiveBtn"
                onClick={() => (window as any).filterMyTasks?.('active')}
              >
                In Progress
              </button>
              <button
                className="btn btn-secondary btn-sm"
                id="filterReviewBtn"
                onClick={() => (window as any).filterMyTasks?.('review')}
              >
                Review
              </button>
              <button
                className="btn btn-secondary btn-sm"
                id="filterCompletedBtn"
                onClick={() => (window as any).filterMyTasks?.('completed')}
              >
                Completed
              </button>
            </div>
            <input
              type="text"
              id="myTaskSearchInput"
              placeholder="Search my tasks..."
              onInput={() => (window as any).renderMyTasksGrid?.()}
              style={{
                padding: '8px 12px',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                fontSize: '0.88rem',
                minWidth: '220px',
              }}
            />
          </div>

          <div id="myTasksGrid" className="tasks-grid">
            <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '3rem', color: '#6B7280' }}>
              Loading your tasks...
            </div>
          </div>

      <div className="modal-overlay" id="studentTaskModal" style={{ display: 'none' }}>
        <div className="modal-content modal-inner-scroll-card">
          <h2 style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            <Rocket size={20} strokeWidth={2.2} style={{ color: 'var(--primary)' }} aria-hidden="true" />
            Update Task Progress &amp; Deliverables
          </h2>

          <div className="modal-inner-scroll-body">
          <div
            style={{
              background: '#F9FAFB',
              border: '1px solid #E5E7EB',
              borderRadius: '8px',
              padding: '12px 16px',
              marginBottom: '1rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '4px',
              }}
            >
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--primary)' }} id="modalTaskId"></span>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#DC2626' }} id="modalDueDate"></span>
            </div>
            <div style={{ fontWeight: 700, fontSize: '1.05rem', color: '#1F2937', marginBottom: '6px' }} id="modalTaskTitle"></div>
            <div style={{ fontSize: '0.85rem', color: '#4B5563', lineHeight: 1.4 }} id="modalTaskDesc"></div>
          </div>

          <div
            id="modalAdminReplyBox"
            style={{
              display: 'none',
              background: '#EEF2FF',
              border: '1px solid #C7D2FE',
              borderRadius: '8px',
              padding: '10px 14px',
              marginBottom: '1rem',
            }}
          >
            <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#3730A3', textTransform: 'uppercase', marginBottom: '2px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <MessageSquare size={13} strokeWidth={2.2} aria-hidden="true" /> Supervisor Reply
            </div>
            <div id="modalAdminReplyText" style={{ fontSize: '0.88rem', color: '#1E1B4B', fontWeight: 600 }}></div>
          </div>

          <div className="form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
              <label style={{ margin: 0 }}>Progress Percentage</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => (window as any).markStudentCompletedQuick?.()}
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
                <strong id="modalProgressVal" style={{ color: 'var(--primary)', fontSize: '1.05rem' }}>
                  0%
                </strong>
              </div>
            </div>
            <input
              type="range"
              id="modalProgressSlider"
              min="0"
              max="100"
              step="5"
              defaultValue="0"
              style={{ width: '100%', accentColor: 'var(--primary)' }}
              onInput={(e) => (window as any).handleStudentSlider?.((e.target as HTMLInputElement).value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="modalStatusSelect">Work Status</label>
            <select id="modalStatusSelect">
              <option value="pending">Pending (Not Started)</option>
              <option value="in_progress">In Progress</option>
              <option value="review">Submit for Review</option>
              <option value="completed">Completed</option>
            </select>
          </div>

          <div className="form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
              <label htmlFor="modalCompletionNotes" style={{ margin: 0 }}>
                Daily Progress Report / What Did You Do Today?
              </label>
              <button
                type="button"
                onClick={() => (window as any).appendTodayStamp?.()}
                style={{
                  background: '#EEF2FF',
                  color: '#4338CA',
                  border: '1px solid #C7D2FE',
                  padding: '2px 8px',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  borderRadius: '5px',
                  cursor: 'pointer',
                }}
              >
                + Add Today&apos;s Date
              </button>
            </div>
            <textarea
              id="modalCompletionNotes"
              placeholder="Write what you accomplished today, links to your work, or any blockers..."
            ></textarea>
          </div>
          </div>

          <div className="modal-actions" style={{ flexShrink: 0 }}>
            <button type="button" className="btn btn-secondary" onClick={() => (window as any).closeStudentTaskModal?.()}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              id="saveStudentProgressBtn"
              onClick={() => (window as any).saveStudentProgress?.()}
            >
              Save Progress
            </button>
          </div>
        </div>
      </div>

      <div id="toastContainer" className="toast-container"></div>
      <ScriptRunner scripts={STUDENT_TASKS_SCRIPTS} onReady={handleInit} />
    </>
  );
}
