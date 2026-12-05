'use client';

import { useCallback } from 'react';
import ScriptRunner from '@/components/ScriptRunner';

const STUDENT_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/rbac.js',
  '/js/camera.js',
  '/js/location.js',
  '/js/student.js',
];

export default function StudentLeavePage() {
  const handleInit = useCallback(() => {
    const w = window as any;
    if (typeof w.initLeavePage === 'function') {
      w.initLeavePage();
    }
  }, []);

  return (
    <>
          <div className="card" style={{ marginBottom: '1.5rem' }}>
            <div className="card-header">
              <h3>Apply for Leave</h3>
            </div>
            <div className="card-body">
              <form id="leaveForm">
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
                      htmlFor="leaveDate"
                      style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}
                    >
                      Leave Date *
                    </label>
                    <input
                      type="date"
                      id="leaveDate"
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
                    htmlFor="leaveReason"
                    style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}
                  >
                    Reason for Leave *
                  </label>
                  <textarea
                    id="leaveReason"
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

                <button type="submit" className="btn btn-primary" style={{ padding: '0.75rem 1.75rem' }}>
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
                      <th>Status</th>
                      <th>Admin Remarks</th>
                      <th>Applied On</th>
                    </tr>
                  </thead>
                  <tbody id="leaveTableBody">
                    <tr>
                      <td colSpan={5} className="text-center" style={{ padding: '2rem', color: 'var(--text-gray)' }}>
                        Loading records...
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
      <ScriptRunner scripts={STUDENT_SCRIPTS} onReady={handleInit} />
    </>
  );
}
