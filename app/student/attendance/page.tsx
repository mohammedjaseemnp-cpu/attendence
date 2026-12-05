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

export default function StudentAttendancePage() {
  const handleInit = useCallback(() => {
    const w = window as any;
    if (typeof w.initAttendancePage === 'function') {
      w.initAttendancePage();
    }
  }, []);

  return (
    <>
          <div className="card" style={{ marginBottom: '1.5rem', padding: '1.25rem' }}>
            <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <label htmlFor="monthSelect" style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                  Month:
                </label>
                <select
                  id="monthSelect"
                  className="form-control"
                  style={{
                    width: '140px',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                    padding: '6px 10px',
                  }}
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
                <label htmlFor="yearSelect" style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                  Year:
                </label>
                <select
                  id="yearSelect"
                  className="form-control"
                  style={{
                    width: '110px',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                    padding: '6px 10px',
                  }}
                >
                  <option value="2025">2025</option>
                  <option value="2026">2026</option>
                  <option value="2027">2027</option>
                </select>
              </div>

              <button
                className="btn btn-primary btn-sm"
                onClick={() => (window as any).loadAttendanceHistory?.()}
              >
                Filter
              </button>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
              gap: '1rem',
              marginBottom: '1.5rem',
            }}
          >
            <div className="card stat-card" style={{ borderLeft: '4px solid var(--success)', padding: '1rem' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-gray)', fontWeight: 600 }}>PRESENT</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--text-black)' }} id="histPresent">
                0
              </div>
            </div>
            <div className="card stat-card" style={{ borderLeft: '4px solid var(--warning)', padding: '1rem' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-gray)', fontWeight: 600 }}>LATE</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--text-black)' }} id="histLate">
                0
              </div>
            </div>
            <div className="card stat-card" style={{ borderLeft: '4px solid var(--danger)', padding: '1rem' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-gray)', fontWeight: 600 }}>ABSENT</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--text-black)' }} id="histAbsent">
                0
              </div>
            </div>
            <div className="card stat-card" style={{ borderLeft: '4px solid var(--info)', padding: '1rem' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-gray)', fontWeight: 600 }}>LEAVES</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--text-black)' }} id="histLeaves">
                0
              </div>
            </div>
            <div className="card stat-card" style={{ borderLeft: '4px solid var(--text-gray)', padding: '1rem' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-gray)', fontWeight: 600 }}>WORKING DAYS</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--text-black)' }} id="histWorking">
                0
              </div>
            </div>
            <div className="card stat-card" style={{ borderLeft: '4px solid var(--primary)', padding: '1rem' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-gray)', fontWeight: 600 }}>RATIO %</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--primary)' }} id="histRatio">
                0%
              </div>
            </div>
          </div>

          <div className="card" style={{ marginBottom: '1.5rem' }}>
            <div className="card-header">
              <h3>Attendance Calendar View</h3>
              <div style={{ display: 'flex', gap: '0.75rem', fontSize: '0.75rem', flexWrap: 'wrap' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span style={{ width: '10px', height: '10px', background: '#10B981', borderRadius: '2px' }}></span> Present
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span style={{ width: '10px', height: '10px', background: '#F59E0B', borderRadius: '2px' }}></span> Late
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span style={{ width: '10px', height: '10px', background: '#EF4444', borderRadius: '2px' }}></span> Absent
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span style={{ width: '10px', height: '10px', background: '#3B82F6', borderRadius: '2px' }}></span> Leave
                </span>
              </div>
            </div>
            <div className="card-body">
              <div id="calendarGrid" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px' }}></div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3>Detailed Attendance Records</h3>
            </div>
            <div className="card-body">
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Check-In</th>
                      <th>Location</th>
                      <th>Check-Out</th>
                      <th>Total Hours</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody id="attendanceTableBody">
                    <tr>
                      <td colSpan={6} className="text-center" style={{ padding: '2rem', color: 'var(--text-gray)' }}>
                        Loading...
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
