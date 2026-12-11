'use client';

import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import ScriptRunner from '@/components/ScriptRunner';
import UpcomingCalendarCard from '@/components/UpcomingCalendarCard';

const STUDENT_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/rbac.js',
  '/js/camera.js',
  '/js/location.js',
  '/js/student.js',
];

export default function StudentDashboardPage() {
  const handleInit = useCallback(() => {
    const w = window as any;
    if (typeof w.initStudentDashboard === 'function') {
      w.initStudentDashboard();
    }
  }, []);

  return (
    <>
          <div
            className="card"
            style={{
              background: 'linear-gradient(135deg, var(--primary-dark) 0%, var(--primary) 100%)',
              color: 'var(--white)',
              marginBottom: '1.5rem',
            }}
          >
            <h2 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.25rem' }}>
              Welcome back, <span id="userName">Student</span>
            </h2>
            <p style={{ opacity: 0.85, fontSize: '0.95rem' }} id="todayDateDisplay">
              Loading today&apos;s date...
            </p>
          </div>

          <div className="card" style={{ marginBottom: '1.5rem' }}>
            <div className="card-header">
              <h3>Today&apos;s Attendance Status</h3>
              <span className="badge badge-absent" id="statusBadge">
                Checking...
              </span>
            </div>
            <div className="card-body">
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '1.5rem',
                  marginBottom: '1.5rem',
                }}
              >
                <div
                  style={{
                    padding: '1rem',
                    borderRadius: '8px',
                    background: 'var(--off-white)',
                    borderLeft: '4px solid var(--primary)',
                  }}
                >
                  <div
                    style={{
                      fontSize: '0.8rem',
                      color: 'var(--text-gray)',
                      textTransform: 'uppercase',
                      fontWeight: 600,
                    }}
                  >
                    Check-In Time
                  </div>
                  <div
                    style={{
                      fontSize: '1.4rem',
                      fontWeight: 700,
                      color: 'var(--text-black)',
                      marginTop: '4px',
                    }}
                    id="checkInTimeDisplay"
                  >
                    --:--
                  </div>
                  <div
                    style={{ fontSize: '0.78rem', color: '#6B7280', marginTop: '6px' }}
                    id="studentCheckInLocationDisplay"
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <MapPin size={13} strokeWidth={2.2} aria-hidden="true" /> Not checked in yet
                    </span>
                  </div>
                </div>
                <div
                  style={{
                    padding: '1rem',
                    borderRadius: '8px',
                    background: 'var(--off-white)',
                    borderLeft: '4px solid var(--info)',
                  }}
                >
                  <div
                    style={{
                      fontSize: '0.8rem',
                      color: 'var(--text-gray)',
                      textTransform: 'uppercase',
                      fontWeight: 600,
                    }}
                  >
                    Check-Out Time
                  </div>
                  <div
                    style={{
                      fontSize: '1.4rem',
                      fontWeight: 700,
                      color: 'var(--text-black)',
                      marginTop: '4px',
                    }}
                    id="checkOutTimeDisplay"
                  >
                    --:--
                  </div>
                  <div
                    style={{ fontSize: '0.78rem', color: '#6B7280', marginTop: '6px' }}
                    id="studentCheckOutLocationDisplay"
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <MapPin size={13} strokeWidth={2.2} aria-hidden="true" /> Not checked out yet
                    </span>
                  </div>
                </div>
              </div>

              <div id="actionContainer" style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                <button
                  className="btn btn-primary"
                  id="checkInBtn"
                  onClick={() => (window as any).handleCheckIn?.()}
                  style={{ padding: '0.85rem 1.8rem', fontSize: '1rem', display: 'none' }}
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    style={{ marginRight: '8px' }}
                  >
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                    <circle cx="12" cy="13" r="4"></circle>
                  </svg>
                  Check In (Selfie &amp; GPS)
                </button>

                <button
                  className="btn btn-secondary"
                  id="checkOutBtn"
                  onClick={() => (window as any).handleCheckOut?.()}
                  style={{ padding: '0.85rem 1.8rem', fontSize: '1rem', display: 'none' }}
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    style={{ marginRight: '8px' }}
                  >
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                    <polyline points="16 17 21 12 16 7"></polyline>
                    <line x1="21" y1="12" x2="9" y2="12"></line>
                  </svg>
                  Check Out (Selfie &amp; GPS)
                </button>
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '1rem',
              marginBottom: '1.5rem',
            }}
          >
            <div className="card stat-card" style={{ borderLeft: '4px solid var(--success)' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-gray)', fontWeight: 600 }}>
                PRESENT THIS MONTH
              </div>
              <div
                style={{ fontSize: '1.8rem', fontWeight: 700, color: 'var(--text-black)', marginTop: '4px' }}
                id="statPresent"
              >
                0
              </div>
            </div>
            <div className="card stat-card" style={{ borderLeft: '4px solid var(--warning)' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-gray)', fontWeight: 600 }}>
                LATE ARRIVALS
              </div>
              <div
                style={{ fontSize: '1.8rem', fontWeight: 700, color: 'var(--text-black)', marginTop: '4px' }}
                id="statLate"
              >
                0
              </div>
            </div>
            <div className="card stat-card" style={{ borderLeft: '4px solid var(--info)' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-gray)', fontWeight: 600 }}>
                LEAVES APPROVED
              </div>
              <div
                style={{ fontSize: '1.8rem', fontWeight: 700, color: 'var(--text-black)', marginTop: '4px' }}
                id="statLeaves"
              >
                0
              </div>
            </div>
            <div className="card stat-card" style={{ borderLeft: '4px solid var(--primary)' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-gray)', fontWeight: 600 }}>
                ATTENDANCE RATIO
              </div>
              <div
                style={{ fontSize: '1.8rem', fontWeight: 700, color: 'var(--primary)', marginTop: '4px' }}
                id="statRatio"
              >
                0%
              </div>
            </div>
          </div>

          <UpcomingCalendarCard portal="student" />

          <div className="card">
            <div className="card-header">
              <h3>Recent Attendance History</h3>
              <Link to="/student/attendance" className="btn btn-secondary btn-sm">
                View Full History
              </Link>
            </div>
            <div className="card-body">
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Check-In</th>
                      <th>Check-Out</th>
                      <th>Total Hours</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody id="recentAttendanceBody">
                    <tr>
                      <td colSpan={5} className="text-center" style={{ padding: '1.5rem', color: 'var(--text-gray)' }}>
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
