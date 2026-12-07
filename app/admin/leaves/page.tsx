'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { ClipboardCheck, User } from 'lucide-react';
import ScriptRunner from '@/components/ScriptRunner';

const ADMIN_LEAVES_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/sidebar.js',
  '/js/admin.js',
];

export default function AdminLeavesPage() {
  const location = useLocation();
  const initializedRef = useRef(false);

  const handleInit = useCallback(() => {
    const w = window as any;
    w.buildAdminSidebar?.('leaves');
    w.initLeavesPage?.();
    initializedRef.current = true;
  }, []);

  useEffect(() => {
    if (!initializedRef.current) return;
    if (!location.pathname.startsWith('/admin/leaves')) return;
    const w = window as any;
    const params = new URLSearchParams(location.search);
    const targetTab = params.get('tab') === 'review' ? 'review' : 'my';
    w.switchLeavesTab?.(targetTab);
  }, [location.pathname, location.search]);

  return (
    <>
          <div className="leaves-top-tabs">
            <button
              className="leaves-top-tab-btn active"
              id="tabBtnMyLeaves"
              onClick={() => (window as any).switchLeavesTab?.('my')}
            >
              <User size={16} strokeWidth={2.2} aria-hidden="true" /> My Leave Requests
            </button>
            <button
              className="leaves-top-tab-btn"
              id="tabBtnReviewLeaves"
              onClick={() => (window as any).switchLeavesTab?.('review')}
            >
              <ClipboardCheck size={16} strokeWidth={2.2} aria-hidden="true" /> Review Staff Leave Applications
            </button>
          </div>

          <div id="myLeavesSection">
            <div className="card" style={{ marginBottom: '1.5rem' }}>
              <div className="card-header">
                <h3>Apply for Leave</h3>
              </div>
              <div className="card-body">
                <form
                  id="staffLeaveForm"
                  onSubmit={(e) => {
                    e.preventDefault();
                    (window as any).handleStaffSubmitLeave?.(e);
                  }}
                >
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                      gap: '1rem',
                      marginBottom: '1rem',
                    }}
                  >
                    <div className="form-group">
                      <label
                        htmlFor="staffLeaveDate"
                        style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}
                      >
                        Leave Date *
                      </label>
                      <input
                        type="date"
                        id="staffLeaveDate"
                        required
                        style={{
                          width: '100%',
                          padding: '10px 12px',
                          border: '1px solid var(--border)',
                          borderRadius: '8px',
                        }}
                      />
                    </div>
                  </div>

                  <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                    <label
                      htmlFor="staffLeaveReason"
                      style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}
                    >
                      Reason for Leave *
                    </label>
                    <textarea
                      id="staffLeaveReason"
                      rows={3}
                      placeholder="Provide a detailed reason for your absence..."
                      required
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        border: '1px solid var(--border)',
                        borderRadius: '8px',
                        resize: 'vertical',
                      }}
                    ></textarea>
                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary"
                    id="staffLeaveSubmitBtn"
                    style={{ padding: '0.75rem 1.75rem', fontWeight: 600 }}
                  >
                    Submit Leave Application
                  </button>
                </form>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <h3>My Leave Applications History</h3>
              </div>
              <div className="card-body">
                <div style={{ overflowX: 'auto' }}>
                  <table className="data-table" style={{ width: '100%' }}>
                    <thead>
                      <tr>
                        <th>Leave Date</th>
                        <th>Reason</th>
                        <th>Applied On</th>
                        <th>Status</th>
                        <th>Supervisor Remarks</th>
                      </tr>
                    </thead>
                    <tbody id="myLeavesTableBody">
                      <tr>
                        <td colSpan={5} className="text-center" style={{ padding: '2rem', color: 'var(--text-gray)' }}>
                          Loading your leave requests...
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          <div id="reviewLeavesSection" style={{ display: 'none' }}>
            <div className="card" style={{ marginBottom: '1.5rem', padding: '1.25rem' }}>
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                <button
                  className="sub-filter-btn active"
                  data-tab="pending"
                  onClick={() => (window as any).filterLeavesByTab?.('pending')}
                >
                  Pending Requests
                </button>
                <button
                  className="sub-filter-btn"
                  data-tab="approved"
                  onClick={() => (window as any).filterLeavesByTab?.('approved')}
                >
                  Approved
                </button>
                <button
                  className="sub-filter-btn"
                  data-tab="rejected"
                  onClick={() => (window as any).filterLeavesByTab?.('rejected')}
                >
                  Rejected
                </button>
                <button
                  className="sub-filter-btn"
                  data-tab="all"
                  onClick={() => (window as any).filterLeavesByTab?.('all')}
                >
                  All Applications
                </button>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <h3>Staff Leave Applications List</h3>
              </div>
              <div className="card-body">
                <div style={{ overflowX: 'auto' }}>
                  <table className="data-table" style={{ width: '100%' }}>
                    <thead>
                      <tr>
                        <th>Employee / Staff</th>
                        <th>Leave Date</th>
                        <th>Reason</th>
                        <th>Status</th>
                        <th>Supervisor Remarks</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody id="leavesAdminTableBody">
                      <tr>
                        <td colSpan={6} className="text-center" style={{ padding: '2rem', color: 'var(--text-gray)' }}>
                          Loading requests...
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

      <ScriptRunner scripts={ADMIN_LEAVES_SCRIPTS} onReady={handleInit} />
    </>
  );
}
