'use client';

import { useCallback } from 'react';
import {
  BookOpen,
  Clock,
  Crown,
  Loader2,
  RefreshCw,
  Rocket,
  RotateCcw,
  Search,
} from 'lucide-react';
import ScriptRunner from '@/components/ScriptRunner';

const ADMIN_BACKEND_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/sidebar.js',
  '/js/admin.js',
  '/js/backend-config.js',
];

export default function AdminBackendPage() {
  const handleInit = useCallback(() => {
    const w = window as any;
    w.buildAdminSidebar?.('backend');
    w.initBackendConfigPage?.();
  }, []);

  return (
    <>
          <div className="status-banner">
            <div>
              <div
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  opacity: 0.9,
                  marginBottom: '4px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Crown size={14} strokeWidth={2.2} aria-hidden="true" /> Master Super Admin Control
              </div>
              <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800 }}>
                Google Apps Script Backend Switcher
              </h2>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.88rem', opacity: 0.92 }}>
                Connect a new Google Sheet / Apps Script deployment anytime without editing code or needing a developer.
              </p>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div
                id="liveHealthPill"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: 'rgba(255,255,255,0.2)',
                  padding: '6px 14px',
                  borderRadius: '999px',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                }}
              >
                <Loader2 size={14} strokeWidth={2.2} aria-hidden="true" /> Checking connection...
              </div>
              <div id="activeModeHint" style={{ fontSize: '0.76rem', marginTop: '6px', opacity: 0.9 }}>
                Detecting environment...
              </div>
            </div>
          </div>

          <div className="backend-grid">
            <div className="card">
              <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <RefreshCw size={17} strokeWidth={2.2} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  Switch / Update Backend API
                </h3>
                <span id="currentModeBadge" className="badge" style={{ background: '#E0E7FF', color: '#3730A3' }}>
                  Loading...
                </span>
              </div>
              <div className="card-body">
                <div
                  style={{
                    marginBottom: '1.25rem',
                    padding: '12px 14px',
                    background: '#F9FAFB',
                    borderRadius: '10px',
                    border: '1px solid #E5E7EB',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase' }}>
                      Currently Active Deployment ID
                    </span>
                    <span id="activeLabelDisplay" style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--primary)' }}>
                      —
                    </span>
                  </div>
                  <div className="mono-box" id="activeDeploymentIdBox">Loading...</div>
                  <div style={{ fontSize: '0.75rem', color: '#6B7280', marginTop: '6px' }} id="activeLastUpdatedBox">
                    Last updated: —
                  </div>
                </div>

                <form
                  id="backendSwitchForm"
                  onSubmit={(e) => {
                    e.preventDefault();
                    (window as any).handleSaveBackendForm?.(e);
                  }}
                >
                  <div className="form-group" style={{ marginBottom: '1rem' }}>
                    <label
                      htmlFor="newBackendInput"
                      style={{ display: 'block', fontWeight: 700, marginBottom: '6px', fontSize: '0.9rem' }}
                    >
                      New Apps Script Deployment ID or Web App URL *
                    </label>
                    <input
                      type="text"
                      id="newBackendInput"
                      placeholder="Paste AKfycb... ID or https://script.google.com/macros/s/.../exec"
                      required
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        border: '1px solid var(--border)',
                        borderRadius: '8px',
                        fontFamily: 'ui-monospace, monospace',
                        fontSize: '0.86rem',
                      }}
                    />
                    <small style={{ color: 'var(--text-gray)', display: 'block', marginTop: '4px' }}>
                      You can paste either the short Deployment ID (<code>AKfycb...</code>) or the full Web App URL.
                    </small>
                  </div>

                  <div className="form-group" style={{ marginBottom: '1rem' }}>
                    <label
                      htmlFor="newBackendLabel"
                      style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.88rem' }}
                    >
                      Label / Note (Optional)
                    </label>
                    <input
                      type="text"
                      id="newBackendLabel"
                      placeholder="e.g. 2027 Production Sheet, Branch 2 Database, v34 Deployment"
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        border: '1px solid var(--border)',
                        borderRadius: '8px',
                        fontSize: '0.88rem',
                      }}
                    />
                  </div>

                  <div id="testResultBox" className="test-result-box"></div>

                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '1.25rem' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      id="testConnBtn"
                      onClick={() => (window as any).handleTestConnectionClick?.()}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    >
                      <Search size={15} strokeWidth={2.2} aria-hidden="true" /> Test Connection
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      id="saveBackendBtn"
                      style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                    >
                      <Rocket size={15} strokeWidth={2.2} aria-hidden="true" /> Save &amp; Switch Backend
                    </button>
                    <button
                      type="button"
                      className="btn"
                      id="resetBackendBtn"
                      onClick={() => (window as any).handleResetBackendClick?.()}
                      style={{
                        background: '#FEF2F2',
                        color: '#B91C1C',
                        border: '1px solid #FECACA',
                        fontWeight: 600,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <RotateCcw size={15} strokeWidth={2.2} aria-hidden="true" /> Reset to Default
                    </button>
                  </div>
                </form>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <BookOpen size={17} strokeWidth={2.2} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  How to Change Your Backend (No Code Needed)
                </h3>
              </div>
              <div className="card-body">
                <div className="step-item">
                  <div className="step-num">1</div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#1F2937' }}>
                      Open Your Google Sheet &rarr; Apps Script
                    </div>
                    <div style={{ fontSize: '0.83rem', color: '#4B5563', marginTop: '2px' }}>
                      In Google Sheets, click <strong>Extensions &rarr; Apps Script</strong>. Ensure your new sheet uses the Attendance <code>Code.gs</code> script.
                    </div>
                  </div>
                </div>

                <div className="step-item">
                  <div className="step-num">2</div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#1F2937' }}>Deploy as Web App</div>
                    <div style={{ fontSize: '0.83rem', color: '#4B5563', marginTop: '2px' }}>
                      Click <strong>Deploy &rarr; New deployment</strong> (or Manage deployments). Set <strong>Execute as: Me</strong> and <strong>Who has access: Anyone</strong>.
                    </div>
                  </div>
                </div>

                <div className="step-item">
                  <div className="step-num">3</div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#1F2937' }}>
                      Copy Deployment ID or Web App URL
                    </div>
                    <div style={{ fontSize: '0.83rem', color: '#4B5563', marginTop: '2px' }}>
                      Copy either the <strong>Deployment ID</strong> (<code>AKfycb...</code>) or the full <code>/exec</code> URL and paste it on the left.
                    </div>
                  </div>
                </div>

                <div className="step-item" style={{ marginBottom: 0 }}>
                  <div className="step-num">4</div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#1F2937' }}>Test &amp; Switch Live</div>
                    <div style={{ fontSize: '0.83rem', color: '#4B5563', marginTop: '2px' }}>
                      Click <strong>Test Connection</strong> to verify it responds properly, then click <strong>Save &amp; Switch Backend</strong>. All employees immediately use the new backend!
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="card" style={{ marginBottom: '1.5rem' }}>
            <div
              className="card-header"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '10px',
              }}
            >
              <div>
                <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <BookOpen size={17} strokeWidth={2.2} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  Google Apps Script Source Code (<code>Code.gs</code>)
                </h3>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-gray)', marginTop: '2px' }}>
                  Complete, synchronized Apps Script backend code for Google Sheets &rarr; Extensions &rarr; Apps Script
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span
                  id="codeGsLineCountBadge"
                  className="badge"
                  style={{
                    background: '#F5F3FF',
                    color: '#5B21B6',
                    border: '1px solid #DDD6FE',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                  }}
                >
                  Loading script...
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  id="toggleCodeGsBtn"
                  onClick={() => (window as any).handleToggleCodeGsViewer?.()}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  Show Code
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  id="downloadCodeGsBtn"
                  onClick={() => (window as any).handleDownloadCodeGs?.()}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  Download Code.gs
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  id="copyCodeGsBtn"
                  onClick={() => (window as any).handleCopyCodeGs?.()}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  Copy Full Code.gs
                </button>
              </div>
            </div>
            <div className="card-body" id="codeGsViewerContainer" style={{ display: 'none', padding: '1rem' }}>
              <textarea
                id="codeGsTextarea"
                readOnly
                rows={18}
                style={{
                  width: '100%',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                  fontSize: '0.8rem',
                  lineHeight: 1.5,
                  padding: '12px 14px',
                  borderRadius: '10px',
                  border: '1px solid #DDD6FE',
                  background: '#1E1B4B',
                  color: '#F5F3FF',
                  resize: 'vertical',
                }}
                defaultValue="Loading Code.gs..."
              />
            </div>
          </div>

          <div className="card">
            <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <Clock size={17} strokeWidth={2.2} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                Backup &amp; Rollback History
              </h3>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-gray)' }}>
                Restore any previous backend in 1 click
              </span>
            </div>
            <div className="card-body" style={{ padding: 0 }}>
              <div style={{ overflowX: 'auto' }}>
                <table className="table" style={{ margin: 0 }}>
                  <thead>
                    <tr>
                      <th>Label / Note</th>
                      <th>Deployment ID</th>
                      <th>Switched At</th>
                      <th style={{ width: '140px', textAlign: 'center' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody id="backendHistoryBody">
                    <tr>
                      <td colSpan={4} className="text-center text-muted" style={{ padding: '2rem' }}>
                        Loading history...
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

      <div id="toastContainer" className="toast-container"></div>
      <ScriptRunner scripts={ADMIN_BACKEND_SCRIPTS} onReady={handleInit} />
    </>
  );
}
