'use client';

import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import ScriptRunner from '@/components/ScriptRunner';

const ADMIN_DASHBOARD_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/camera.js',
  '/js/location.js',
  '/js/sidebar.js',
  '/js/admin.js',
];

export default function AdminDashboardPage() {
  const handleInit = useCallback(() => {
    const w = window as any;
    w.viewAttendancePhoto = (url: string, title?: string, caption?: string) => {
      const modal = document.getElementById('attendancePhotoModal');
      const img = document.getElementById('photoModalImg') as HTMLImageElement | null;
      const t = document.getElementById('photoModalTitle');
      const c = document.getElementById('photoModalCaption');
      if (modal && img) {
        img.src = url;
        if (t) t.textContent = title || 'Selfie Verification Proof';
        if (c) c.textContent = caption || '';
        modal.style.display = 'flex';
      }
    };

    w.closeAttendancePhotoModal = () => {
      const modal = document.getElementById('attendancePhotoModal');
      if (modal) modal.style.display = 'none';
    };

    w.buildAdminSidebar?.('dashboard');
    w.initAdminDashboard?.();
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
            <h2 style={{ fontSize: '1.45rem', fontWeight: 700, marginBottom: '0.25rem' }}>
              Techythrone Academy — Daily Attendance Overview
            </h2>
            <p style={{ opacity: 0.85, fontSize: '0.95rem' }} id="todayDateDisplay">
              Loading today&apos;s date...
            </p>
          </div>

          <div
            className="card"
            id="staffAttendanceCard"
            style={{
              marginBottom: '1.5rem',
              background: '#FFFFFF',
              border: '1.5px solid #E0E7FF',
              borderRadius: '14px',
              boxShadow: '0 4px 18px rgba(99, 102, 241, 0.08)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                background: 'linear-gradient(135deg, #4F46E5 0%, #6366F1 50%, #7C3AED 100%)',
                color: '#FFFFFF',
                padding: '1.25rem 1.5rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '1rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <div
                  style={{
                    width: '46px',
                    height: '46px',
                    borderRadius: '12px',
                    background: 'rgba(255,255,255,0.22)',
                    backdropFilter: 'blur(4px)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.5rem',
                  }}
                >
                  📸
                </div>
                <div>
                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: '1.2rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span>My Daily Attendance</span>
                    <span
                      id="staffRoleTierBadge"
                      style={{
                        fontSize: '0.72rem',
                        padding: '3px 10px',
                        borderRadius: '9999px',
                        background: 'rgba(255,255,255,0.25)',
                        fontWeight: 700,
                        letterSpacing: '0.5px',
                        textTransform: 'uppercase',
                      }}
                    >
                      STAFF
                    </span>
                  </div>
                  <div style={{ fontSize: '0.84rem', opacity: 0.9, marginTop: '3px' }}>
                    Mark your daily check-in and check-out with live camera selfie verification and GPS geolocation.
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span
                  className="badge"
                  id="staffStatusBadge"
                  style={{
                    fontSize: '0.85rem',
                    padding: '7px 16px',
                    fontWeight: 700,
                    borderRadius: '20px',
                    background: '#FFFFFF',
                    color: '#4F46E5',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.1)',
                  }}
                >
                  Checking status...
                </span>
              </div>
            </div>

            <div style={{ padding: '1.5rem' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '1.25rem',
                  marginBottom: '1.5rem',
                }}
              >
                <div
                  style={{
                    padding: '1.1rem',
                    borderRadius: '10px',
                    background: '#F9FAFB',
                    border: '1px solid #E5E7EB',
                    borderLeft: '5px solid #4F46E5',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        color: '#6B7280',
                        textTransform: 'uppercase',
                        fontWeight: 700,
                        letterSpacing: '0.5px',
                      }}
                    >
                      Today&apos;s Check-In
                    </span>
                    <span style={{ fontSize: '1.1rem' }}>📥</span>
                  </div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#111827', marginTop: '6px' }} id="staffCheckInTimeDisplay">
                    --:--
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#6B7280', marginTop: '4px' }} id="staffCheckInLocationDisplay">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>📍 Not checked in</span>
                  </div>
                </div>

                <div
                  style={{
                    padding: '1.1rem',
                    borderRadius: '10px',
                    background: '#F9FAFB',
                    border: '1px solid #E5E7EB',
                    borderLeft: '5px solid #10B981',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        color: '#6B7280',
                        textTransform: 'uppercase',
                        fontWeight: 700,
                        letterSpacing: '0.5px',
                      }}
                    >
                      Today&apos;s Check-Out
                    </span>
                    <span style={{ fontSize: '1.1rem' }}>📤</span>
                  </div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#111827', marginTop: '6px' }} id="staffCheckOutTimeDisplay">
                    --:--
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#6B7280', marginTop: '4px' }} id="staffCheckOutLocationDisplay">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>📍 Not checked out</span>
                  </div>
                </div>

                <div
                  style={{
                    padding: '1.1rem',
                    borderRadius: '10px',
                    background: '#F9FAFB',
                    border: '1px solid #E5E7EB',
                    borderLeft: '5px solid #F59E0B',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        color: '#6B7280',
                        textTransform: 'uppercase',
                        fontWeight: 700,
                        letterSpacing: '0.5px',
                      }}
                    >
                      Working Hours
                    </span>
                    <span style={{ fontSize: '1.1rem' }}>⏱️</span>
                  </div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#111827', marginTop: '6px' }} id="staffWorkHoursDisplay">
                    --
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#6B7280', marginTop: '4px' }} id="staffWorkStatusDisplay">
                    Regular shift: 09:00 AM - 06:00 PM
                  </div>
                </div>
              </div>

              <div
                id="staffActionContainer"
                style={{
                  display: 'flex',
                  gap: '1rem',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  paddingTop: '0.5rem',
                  borderTop: '1px dashed #E5E7EB',
                }}
              >
                <button
                  className="btn btn-primary"
                  id="staffCheckInBtn"
                  onClick={() => (window as any).handleStaffCheckIn?.()}
                  style={{
                    padding: '0.85rem 2rem',
                    fontSize: '1rem',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '10px',
                    borderRadius: '10px',
                    boxShadow: '0 4px 12px rgba(79, 70, 229, 0.25)',
                  }}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                    <circle cx="12" cy="13" r="4"></circle>
                  </svg>
                  Check In (Selfie &amp; GPS)
                </button>

                <button
                  className="btn btn-secondary"
                  id="staffCheckOutBtn"
                  onClick={() => (window as any).handleStaffCheckOut?.()}
                  style={{
                    padding: '0.85rem 2rem',
                    fontSize: '1rem',
                    fontWeight: 700,
                    display: 'none',
                    alignItems: 'center',
                    gap: '10px',
                    borderRadius: '10px',
                    background: '#10B981',
                    color: '#FFFFFF',
                    borderColor: '#10B981',
                    boxShadow: '0 4px 12px rgba(16, 185, 129, 0.25)',
                  }}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                    <polyline points="16 17 21 12 16 7"></polyline>
                    <line x1="21" y1="12" x2="9" y2="12"></line>
                  </svg>
                  Check Out (Selfie &amp; GPS)
                </button>

                <button
                  className="btn btn-secondary btn-sm"
                  id="staffToggleHistoryBtn"
                  onClick={() => (window as any).toggleStaffAttendanceHistory?.()}
                  style={{
                    marginLeft: 'auto',
                    padding: '0.6rem 1.2rem',
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <span>📅</span> My Attendance History
                </button>
              </div>

              <div
                id="staffHistorySection"
                style={{
                  display: 'none',
                  marginTop: '1.5rem',
                  paddingTop: '1.25rem',
                  borderTop: '1px solid #E5E7EB',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '0.75rem',
                    flexWrap: 'wrap',
                    gap: '8px',
                  }}
                >
                  <h4 style={{ fontSize: '1rem', fontWeight: 700, color: '#374151', margin: 0 }}>
                    My Recent Attendance Records &amp; GPS Proofs
                  </h4>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{ fontSize: '0.82rem', color: '#6B7280' }} id="staffHistoryMonthDisplay">
                      This Month
                    </span>
                    <Link
                      to="/admin/attendance?tab=my"
                      style={{ fontSize: '0.82rem', fontWeight: 700, color: '#4F46E5', textDecoration: 'none' }}
                    >
                      View Detailed Records &rarr;
                    </Link>
                  </div>
                </div>
                <div style={{ overflowX: 'auto', border: '1px solid #E5E7EB', borderRadius: '8px' }}>
                  <table className="data-table" style={{ width: '100%', margin: 0 }}>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Status</th>
                        <th>Check-In &amp; Photo</th>
                        <th>Check-In Location (GPS)</th>
                        <th>Check-Out &amp; Photo</th>
                        <th>Check-Out Location (GPS)</th>
                        <th>Working Hours</th>
                      </tr>
                    </thead>
                    <tbody id="staffHistoryTableBody">
                      <tr>
                        <td colSpan={7} className="text-center" style={{ padding: '1.5rem', color: '#9CA3AF' }}>
                          Loading your records...
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
              gap: '1rem',
              marginBottom: '1.5rem',
            }}
          >
            <div className="card stat-card" style={{ borderLeft: '4px solid #6D28D9' }}>
              <div style={{ fontSize: '0.75rem', color: '#71717A', fontWeight: 700, letterSpacing: '0.04em' }}>
                TOTAL EMPLOYEES
              </div>
              <div style={{ fontSize: '1.85rem', fontWeight: 800, color: '#111111', marginTop: '4px' }} id="statTotalEmployees">
                0
              </div>
            </div>
            <div className="card stat-card" style={{ borderLeft: '4px solid #059669' }}>
              <div style={{ fontSize: '0.75rem', color: '#71717A', fontWeight: 700, letterSpacing: '0.04em' }}>
                ACTIVE EMPLOYEES
              </div>
              <div style={{ fontSize: '1.85rem', fontWeight: 800, color: '#059669', marginTop: '4px' }} id="statActiveEmployees">
                0
              </div>
            </div>
            <div className="card stat-card" style={{ borderLeft: '4px solid #DC2626' }}>
              <div style={{ fontSize: '0.75rem', color: '#71717A', fontWeight: 700, letterSpacing: '0.04em' }}>
                INACTIVE / SUSPENDED
              </div>
              <div style={{ fontSize: '1.85rem', fontWeight: 800, color: '#DC2626', marginTop: '4px' }} id="statInactiveEmployees">
                0
              </div>
            </div>
            <div className="card stat-card" style={{ borderLeft: '4px solid #10B981' }}>
              <div style={{ fontSize: '0.75rem', color: '#71717A', fontWeight: 700, letterSpacing: '0.04em' }}>
                PRESENT TODAY
              </div>
              <div style={{ fontSize: '1.85rem', fontWeight: 800, color: '#10B981', marginTop: '4px' }} id="statPresentToday">
                0
              </div>
            </div>
            <div className="card stat-card" style={{ borderLeft: '4px solid #D97706' }}>
              <div style={{ fontSize: '0.75rem', color: '#71717A', fontWeight: 700, letterSpacing: '0.04em' }}>
                LATE TODAY
              </div>
              <div style={{ fontSize: '1.85rem', fontWeight: 800, color: '#D97706', marginTop: '4px' }} id="statLateToday">
                0
              </div>
            </div>
            <div className="card stat-card" style={{ borderLeft: '4px solid #EF4444' }}>
              <div style={{ fontSize: '0.75rem', color: '#71717A', fontWeight: 700, letterSpacing: '0.04em' }}>
                ABSENT TODAY
              </div>
              <div style={{ fontSize: '1.85rem', fontWeight: 800, color: '#EF4444', marginTop: '4px' }} id="statAbsentToday">
                0
              </div>
            </div>
            <div className="card stat-card" style={{ borderLeft: '4px solid #2563EB' }}>
              <div style={{ fontSize: '0.75rem', color: '#71717A', fontWeight: 700, letterSpacing: '0.04em' }}>
                PENDING LEAVES
              </div>
              <div style={{ fontSize: '1.85rem', fontWeight: 800, color: '#2563EB', marginTop: '4px' }} id="statPendingLeaves">
                0
              </div>
            </div>
          </div>

          <div className="card" style={{ marginBottom: '1.5rem' }}>
            <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3>🏢 Department Headcount &amp; Distribution</h3>
              <Link to="/admin/users" className="btn btn-secondary btn-sm">
                Manage Users
              </Link>
            </div>
            <div className="card-body">
              <div
                id="departmentCountsGrid"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                  gap: '12px',
                }}
              >
                <div className="text-muted" style={{ padding: '1rem' }}>
                  Loading departments...
                </div>
              </div>
            </div>
          </div>

          <div className="card" style={{ marginBottom: '1.5rem', borderLeft: '4px solid #D97706' }}>
            <div className="card-header">
              <h3 style={{ color: '#92400E', display: 'flex', alignItems: 'center', gap: '8px' }}>
                ⚠️ Late Arrival Alerts Today
              </h3>
            </div>
            <div className="card-body">
              <div id="lateArrivalsList">
                <div className="text-muted" style={{ fontSize: '0.9rem' }}>
                  Checking today&apos;s arrivals...
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3>Today&apos;s Attendance Status</h3>
              <Link to="/admin/attendance?tab=all" className="btn btn-secondary btn-sm">
                View Detailed Logs
              </Link>
            </div>
            <div className="card-body">
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>Employee / Student</th>
                      <th>Department</th>
                      <th>Status</th>
                      <th>Check-In</th>
                      <th>Check-Out</th>
                    </tr>
                  </thead>
                  <tbody id="todayAttendanceBody">
                    <tr>
                      <td colSpan={5} className="text-center" style={{ padding: '1.5rem', color: 'var(--text-gray)' }}>
                        Loading today&apos;s records...
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

      <div
        id="attendancePhotoModal"
        style={{
          display: 'none',
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.75)',
          zIndex: 99999,
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
        }}
        onClick={() => (window as any).closeAttendancePhotoModal?.()}
      >
        <div
          style={{
            background: 'white',
            borderRadius: '14px',
            maxWidth: '480px',
            width: '100%',
            overflow: 'hidden',
            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.35)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            style={{
              padding: '1rem 1.25rem',
              borderBottom: '1px solid #E5E7EB',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }} id="photoModalTitle">
              Selfie Verification Proof
            </h3>
            <button
              onClick={() => (window as any).closeAttendancePhotoModal?.()}
              style={{
                border: 'none',
                background: 'none',
                fontSize: '1.6rem',
                cursor: 'pointer',
                color: '#6B7280',
                lineHeight: 1,
              }}
            >
              &times;
            </button>
          </div>
          <div style={{ padding: '1.25rem', textAlign: 'center', background: '#F9FAFB' }}>
            <img
              id="photoModalImg"
              src={undefined}
              alt="Selfie Verification"
              style={{
                maxWidth: '100%',
                maxHeight: '380px',
                borderRadius: '8px',
                objectFit: 'contain',
                boxShadow: '0 4px 10px rgba(0,0,0,0.1)',
              }}
            />
            <div id="photoModalCaption" style={{ marginTop: '12px', fontSize: '0.88rem', color: '#374151', fontWeight: 500 }}></div>
          </div>
        </div>
      </div>

      <ScriptRunner scripts={ADMIN_DASHBOARD_SCRIPTS} onReady={handleInit} />
    </>
  );
}
