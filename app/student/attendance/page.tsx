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

    function isSafePhotoUrl(raw: string) {
      const s = String(raw || '').trim();
      if (!s || /[\u0000-\u001F\u007F]/.test(s)) return false;
      return (
        /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(s) ||
        /^https?:\/\/[^\s"'<>`]+$/i.test(s)
      );
    }

    function resolvePhotoPreviewUrl(url: string) {
      if (!isSafePhotoUrl(url)) return '';
      const s = String(url).trim();
      if (s.startsWith('data:image/')) return s;
      const m = s.match(/(?:\/d\/|[?&]id=)([a-zA-Z0-9_-]{10,})/);
      if (m && s.includes('drive.google.com')) {
        return `https://drive.google.com/thumbnail?id=${m[1]}&sz=w1000`;
      }
      return s;
    }

    w.viewAttendancePhoto = (url: string, title?: string, caption?: string) => {
      const modal = document.getElementById('attendancePhotoModal');
      const img = document.getElementById('photoModalImg') as HTMLImageElement | null;
      const t = document.getElementById('photoModalTitle');
      const c = document.getElementById('photoModalCaption');
      const linkWrap = document.getElementById('photoModalFallbackLink');
      const origLink = document.getElementById('photoModalOriginalHref') as HTMLAnchorElement | null;
      const previewUrl = resolvePhotoPreviewUrl(url);
      if (!previewUrl) return;
      if (modal && img) {
        img.onerror = () => {
          const m = String(url || '').match(/(?:\/d\/|[?&]id=)([a-zA-Z0-9_-]{10,})/);
          if (m && !img.dataset.fallbackTried) {
            img.dataset.fallbackTried = '1';
            img.src = `https://lh3.googleusercontent.com/d/${m[1]}`;
          }
        };
        img.dataset.fallbackTried = '';
        img.src = previewUrl;
        if (t) t.textContent = title || 'Selfie Verification Proof';
        if (c) c.textContent = caption || '';
        if (linkWrap && origLink) {
          const safeHttp = /^https?:\/\/[^\s"'<>`]+$/i.test(String(url || '').trim()) ? String(url).trim() : '';
          if (safeHttp) {
            origLink.href = safeHttp;
            linkWrap.style.display = 'block';
          } else {
            origLink.removeAttribute('href');
            linkWrap.style.display = 'none';
          }
        }
        modal.style.display = 'flex';
      }
    };

    w.closeAttendancePhotoModal = () => {
      const modal = document.getElementById('attendancePhotoModal');
      if (modal) modal.style.display = 'none';
    };

    w.closeAttendanceSessionsModal = () => {
      const modal = document.getElementById('attendanceSessionsModal');
      if (modal) modal.style.display = 'none';
    };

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
            <div className="card stat-card" style={{ borderLeft: '4px solid #7C3AED', padding: '1rem' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-gray)', fontWeight: 600 }}>CHECK-INS / OUTS</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#5B21B6', fontVariantNumeric: 'tabular-nums' }} id="histSessions">
                0 In · 0 Out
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
              <h3>Detailed Attendance Records &amp; Multi-Login Sessions</h3>
            </div>
            <div className="card-body">
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Status</th>
                      <th>Sessions (In / Out)</th>
                      <th>Check-In &amp; Photo</th>
                      <th>Check-In Location</th>
                      <th>Check-Out &amp; Photo</th>
                      <th>Check-Out Location</th>
                      <th>Total Hours</th>
                    </tr>
                  </thead>
                  <tbody id="attendanceTableBody">
                    <tr>
                      <td colSpan={8} className="text-center" style={{ padding: '2rem', color: 'var(--text-gray)' }}>
                        Loading...
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

      <div
        id="attendanceSessionsModal"
        className="att-sessions-modal-backdrop"
        onClick={() => (window as any).closeAttendanceSessionsModal?.()}
      >
        <div className="att-sessions-modal-card" onClick={(e) => e.stopPropagation()}>
          <div className="att-sessions-modal-header">
            <div>
              <h3 className="att-sessions-modal-title" id="sessionsModalTitle">
                Daily Check-In &amp; Check-Out Sessions
              </h3>
              <div className="att-sessions-modal-subtitle" id="sessionsModalSubtitle">
                Complete chronological session log
              </div>
            </div>
            <button
              type="button"
              className="att-sessions-modal-close"
              aria-label="Close sessions dialog"
              onClick={() => (window as any).closeAttendanceSessionsModal?.()}
            >
              &times;
            </button>
          </div>

          <div className="att-sessions-summary-bar">
            <div className="att-sessions-summary-cell">
              <span className="att-sessions-summary-label">Total Check-Ins</span>
              <span className="att-sessions-summary-val is-in" id="sessionsModalCheckIns">0</span>
            </div>
            <div className="att-sessions-summary-cell">
              <span className="att-sessions-summary-label">Total Check-Outs</span>
              <span className="att-sessions-summary-val is-out" id="sessionsModalCheckOuts">0</span>
            </div>
            <div className="att-sessions-summary-cell">
              <span className="att-sessions-summary-label">Active Sessions</span>
              <span className="att-sessions-summary-val is-active" id="sessionsModalActive">0</span>
            </div>
            <div className="att-sessions-summary-cell">
              <span className="att-sessions-summary-label">Cumulative Hours</span>
              <span className="att-sessions-summary-val" id="sessionsModalTotalHours">—</span>
            </div>
          </div>

          <div className="att-sessions-scroll-wrap">
            <div className="att-sessions-scroll-box modal-inner-scroll-body" id="sessionsModalList"></div>
          </div>

          <div className="att-sessions-modal-footer">
            <span style={{ fontSize: '0.78rem', color: '#64748B' }} id="sessionsModalFooterNote">
              Showing all recorded check-in and check-out entries in chronological order
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => (window as any).closeAttendanceSessionsModal?.()}
            >
              Close
            </button>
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
          zIndex: 100010,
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
            <div id="photoModalFallbackLink" style={{ marginTop: '8px', display: 'none' }}>
              <a
                id="photoModalOriginalHref"
                href="#"
                target="_blank"
                rel="noopener noreferrer"
                style={{ fontSize: '0.82rem', color: 'var(--primary)', fontWeight: 600, textDecoration: 'underline' }}
              >
                Open Original Photo ↗
              </a>
            </div>
          </div>
        </div>
      </div>

      <ScriptRunner scripts={STUDENT_SCRIPTS} onReady={handleInit} />
    </>
  );
}
