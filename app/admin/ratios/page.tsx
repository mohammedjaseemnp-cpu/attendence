'use client';

import { useCallback } from 'react';
import ScriptRunner from '@/components/ScriptRunner';

const ADMIN_RATIOS_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/rbac.js',
  '/js/sidebar.js',
  '/js/admin.js',
];

export default function AdminRatiosPage() {
  const handleInit = useCallback(() => {
    const w = window as any;
    w.buildAdminSidebar?.('ratios');
    w.initRatiosPage?.();
  }, []);

  return (
    <>
          <div className="card" style={{ marginBottom: '1.5rem', padding: '1.25rem' }}>
            <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <label htmlFor="filterMonth" style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                  Month:
                </label>
                <select
                  id="filterMonth"
                  style={{ padding: '6px 12px', border: '1px solid var(--border)', borderRadius: '6px' }}
                >
                  <option value="1">January</option>
                  <option value="2">February</option>
                  <option value="3">March</option>
                  <option value="4">April</option>
                  <option value="5">May</option>
                  <option value="6">June</option>
                  <option value="7">July</option>
                  <option value="8">August</option>
                  <option value="9">September</option>
                  <option value="10">October</option>
                  <option value="11">November</option>
                  <option value="12">December</option>
                </select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <label htmlFor="filterYear" style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                  Year:
                </label>
                <select
                  id="filterYear"
                  style={{ padding: '6px 12px', border: '1px solid var(--border)', borderRadius: '6px' }}
                >
                  <option value="2025">2025</option>
                  <option value="2026">2026</option>
                  <option value="2027">2027</option>
                </select>
              </div>

              <button
                className="btn btn-primary btn-sm"
                onClick={() => (window as any).loadAllRatios?.()}
              >
                Calculate Ratios
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3>Individual Attendance Percentages</h3>
            </div>
            <div className="card-body">
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Student / Employee</th>
                      <th>Department</th>
                      <th>Working Days</th>
                      <th>Present</th>
                      <th>Late</th>
                      <th>Attendance Ratio</th>
                    </tr>
                  </thead>
                  <tbody id="ratiosTableBody">
                    <tr>
                      <td colSpan={7} className="text-center" style={{ padding: '2rem', color: 'var(--text-gray)' }}>
                        Loading ratios...
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

      <ScriptRunner scripts={ADMIN_RATIOS_SCRIPTS} onReady={handleInit} />
    </>
  );
}
