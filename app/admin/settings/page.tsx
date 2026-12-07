'use client';

import { useCallback } from 'react';
import { Building2, GraduationCap, Home, Info, Repeat } from 'lucide-react';
import ScriptRunner from '@/components/ScriptRunner';

const ADMIN_SETTINGS_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/sidebar.js',
  '/js/admin.js',
];

export default function AdminSettingsPage() {
  const handleInit = useCallback(() => {
    const w = window as any;
    w.togglePasswordVisibility = (fieldId: string) => {
      const field = document.getElementById(fieldId) as HTMLInputElement | null;
      if (field) {
        field.type = field.type === 'password' ? 'text' : 'password';
      }
    };
    w.buildAdminSidebar?.('settings');
    w.initSettingsPage?.();
  }, []);

  return (
    <>
          <div className="settings-grid">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div className="card">
                <div className="card-header">
                  <h3>My Profile Information</h3>
                </div>
                <div className="card-body">
                  <div className="profile-banner">
                    <div className="profile-avatar-circle" id="profileAvatar">A</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-black)' }} id="profileFullName">
                          Loading...
                        </h3>
                        <span
                          id="profileRoleBadge"
                          className="badge"
                          style={{
                            background: '#EDE9FE',
                            color: '#7C3AED',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            padding: '4px 10px',
                            borderRadius: '9999px',
                          }}
                        >
                          Tier Loading...
                        </span>
                      </div>
                      <div style={{ fontSize: '0.85rem', color: 'var(--text-gray)', marginTop: '4px' }} id="profileEmail">
                        Loading email...
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '1rem',
                      fontSize: '0.88rem',
                      background: '#FAF5FF',
                      padding: '1rem',
                      borderRadius: '8px',
                      border: '1px solid #E9D5FF',
                    }}
                  >
                    <div>
                      <span style={{ color: '#6B7280', display: 'block', fontSize: '0.75rem', textTransform: 'uppercase', fontWeight: 600 }}>
                        Employee ID
                      </span>
                      <strong style={{ color: '#1F2937' }} id="profileEmpId">--</strong>
                    </div>
                    <div>
                      <span style={{ color: '#6B7280', display: 'block', fontSize: '0.75rem', textTransform: 'uppercase', fontWeight: 600 }}>
                        Department
                      </span>
                      <strong style={{ color: '#1F2937' }} id="profileDept">--</strong>
                    </div>
                    <div>
                      <span style={{ color: '#6B7280', display: 'block', fontSize: '0.75rem', textTransform: 'uppercase', fontWeight: 600 }}>
                        Branch / Campus
                      </span>
                      <strong style={{ color: '#1F2937' }} id="profileBranch">--</strong>
                    </div>
                    <div>
                      <span style={{ color: '#6B7280', display: 'block', fontSize: '0.75rem', textTransform: 'uppercase', fontWeight: 600 }}>
                        Account Status
                      </span>
                      <span className="badge badge-present" id="profileStatus" style={{ fontSize: '0.75rem' }}>
                        Active
                      </span>
                    </div>
                  </div>

                  <div
                    id="superAdminRenameNotice"
                    style={{
                      marginTop: '1rem',
                      fontSize: '0.82rem',
                      color: '#6B7280',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <Info size={15} strokeWidth={2.2} style={{ color: 'var(--primary)', flexShrink: 0 }} aria-hidden="true" />
                    <span>User names and identity details are managed exclusively by the Super Administrator.</span>
                  </div>
                </div>
              </div>
            </div>

            <div id="companySettingsCard" className="card">
              <div className="card-header">
                <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Building2 size={18} strokeWidth={2.2} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  Office Hours &amp; Company Configuration
                </h3>
              </div>
              <div className="card-body">
                <form id="settingsForm">
                  <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                    <label
                      htmlFor="settingCompanyName"
                      style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}
                    >
                      Organization / Company Name
                    </label>
                    <input
                      type="text"
                      id="settingCompanyName"
                      defaultValue="Techythrone Academy"
                      required
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        border: '1px solid var(--border)',
                        borderRadius: '8px',
                      }}
                    />
                  </div>

                  <div
                    style={{
                      background: '#F9FAFB',
                      border: '1px solid var(--border)',
                      borderRadius: '10px',
                      padding: '1rem',
                      marginBottom: '1rem',
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: '0.92rem',
                        color: '#1F2937',
                        marginBottom: '0.75rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <Building2 size={16} strokeWidth={2.2} aria-hidden="true" /> On-Site Employees (Default Office Hours)
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem' }}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label htmlFor="settingOfficeStart" style={{ display: 'block', fontWeight: 600, marginBottom: '4px', fontSize: '0.8rem' }}>
                          Start Time
                        </label>
                        <input
                          type="time"
                          id="settingOfficeStart"
                          defaultValue="09:00"
                          required
                          style={{ width: '100%', padding: '8px 10px', border: '1px solid var(--border)', borderRadius: '8px' }}
                        />
                      </div>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label htmlFor="settingOfficeEnd" style={{ display: 'block', fontWeight: 600, marginBottom: '4px', fontSize: '0.8rem' }}>
                          End Time
                        </label>
                        <input
                          type="time"
                          id="settingOfficeEnd"
                          defaultValue="18:00"
                          required
                          style={{ width: '100%', padding: '8px 10px', border: '1px solid var(--border)', borderRadius: '8px' }}
                        />
                      </div>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label htmlFor="settingLateThreshold" style={{ display: 'block', fontWeight: 600, marginBottom: '4px', fontSize: '0.8rem' }}>
                          Grace (Mins)
                        </label>
                        <input
                          type="number"
                          id="settingLateThreshold"
                          defaultValue="15"
                          min="0"
                          max="120"
                          required
                          style={{ width: '100%', padding: '8px 10px', border: '1px solid var(--border)', borderRadius: '8px' }}
                        />
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      background: '#EFF6FF',
                      border: '1px solid #BFDBFE',
                      borderRadius: '10px',
                      padding: '1rem',
                      marginBottom: '1rem',
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: '0.92rem',
                        color: '#1E40AF',
                        marginBottom: '0.75rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <Home size={16} strokeWidth={2.2} aria-hidden="true" /> Remote Employees
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem' }}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label htmlFor="settingRemoteStart" style={{ display: 'block', fontWeight: 600, marginBottom: '4px', fontSize: '0.8rem' }}>
                          Start Time
                        </label>
                        <input
                          type="time"
                          id="settingRemoteStart"
                          defaultValue="09:30"
                          required
                          style={{ width: '100%', padding: '8px 10px', border: '1px solid #93C5FD', borderRadius: '8px', background: 'white' }}
                        />
                      </div>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label htmlFor="settingRemoteEnd" style={{ display: 'block', fontWeight: 600, marginBottom: '4px', fontSize: '0.8rem' }}>
                          End Time
                        </label>
                        <input
                          type="time"
                          id="settingRemoteEnd"
                          defaultValue="18:30"
                          required
                          style={{ width: '100%', padding: '8px 10px', border: '1px solid #93C5FD', borderRadius: '8px', background: 'white' }}
                        />
                      </div>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label htmlFor="settingRemoteLateThreshold" style={{ display: 'block', fontWeight: 600, marginBottom: '4px', fontSize: '0.8rem' }}>
                          Grace (Mins)
                        </label>
                        <input
                          type="number"
                          id="settingRemoteLateThreshold"
                          defaultValue="15"
                          min="0"
                          max="120"
                          required
                          style={{ width: '100%', padding: '8px 10px', border: '1px solid #93C5FD', borderRadius: '8px', background: 'white' }}
                        />
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      background: '#F5F3FF',
                      border: '1px solid #DDD6FE',
                      borderRadius: '10px',
                      padding: '1rem',
                      marginBottom: '1rem',
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: '0.92rem',
                        color: '#5B21B6',
                        marginBottom: '0.75rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <Repeat size={16} strokeWidth={2.2} aria-hidden="true" /> Hybrid Employees
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem' }}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label htmlFor="settingHybridStart" style={{ display: 'block', fontWeight: 600, marginBottom: '4px', fontSize: '0.8rem' }}>
                          Start Time
                        </label>
                        <input
                          type="time"
                          id="settingHybridStart"
                          defaultValue="09:30"
                          required
                          style={{ width: '100%', padding: '8px 10px', border: '1px solid #C4B5FD', borderRadius: '8px', background: 'white' }}
                        />
                      </div>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label htmlFor="settingHybridEnd" style={{ display: 'block', fontWeight: 600, marginBottom: '4px', fontSize: '0.8rem' }}>
                          End Time
                        </label>
                        <input
                          type="time"
                          id="settingHybridEnd"
                          defaultValue="18:30"
                          required
                          style={{ width: '100%', padding: '8px 10px', border: '1px solid #C4B5FD', borderRadius: '8px', background: 'white' }}
                        />
                      </div>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label htmlFor="settingHybridLateThreshold" style={{ display: 'block', fontWeight: 600, marginBottom: '4px', fontSize: '0.8rem' }}>
                          Grace (Mins)
                        </label>
                        <input
                          type="number"
                          id="settingHybridLateThreshold"
                          defaultValue="15"
                          min="0"
                          max="120"
                          required
                          style={{ width: '100%', padding: '8px 10px', border: '1px solid #C4B5FD', borderRadius: '8px', background: 'white' }}
                        />
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      background: '#ECFDF5',
                      border: '1px solid #A7F3D0',
                      borderRadius: '10px',
                      padding: '1rem',
                      marginBottom: '1.25rem',
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: '0.92rem',
                        color: '#065F46',
                        marginBottom: '0.75rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <GraduationCap size={16} strokeWidth={2.2} aria-hidden="true" /> Interns
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem' }}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label htmlFor="settingInternStart" style={{ display: 'block', fontWeight: 600, marginBottom: '4px', fontSize: '0.8rem' }}>
                          Start Time
                        </label>
                        <input
                          type="time"
                          id="settingInternStart"
                          defaultValue="10:00"
                          required
                          style={{ width: '100%', padding: '8px 10px', border: '1px solid #6EE7B7', borderRadius: '8px', background: 'white' }}
                        />
                      </div>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label htmlFor="settingInternEnd" style={{ display: 'block', fontWeight: 600, marginBottom: '4px', fontSize: '0.8rem' }}>
                          End Time
                        </label>
                        <input
                          type="time"
                          id="settingInternEnd"
                          defaultValue="17:00"
                          required
                          style={{ width: '100%', padding: '8px 10px', border: '1px solid #6EE7B7', borderRadius: '8px', background: 'white' }}
                        />
                      </div>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label htmlFor="settingInternLateThreshold" style={{ display: 'block', fontWeight: 600, marginBottom: '4px', fontSize: '0.8rem' }}>
                          Grace (Mins)
                        </label>
                        <input
                          type="number"
                          id="settingInternLateThreshold"
                          defaultValue="15"
                          min="0"
                          max="120"
                          required
                          style={{ width: '100%', padding: '8px 10px', border: '1px solid #6EE7B7', borderRadius: '8px', background: 'white' }}
                        />
                      </div>
                    </div>
                  </div>

                  <small style={{ color: 'var(--text-gray)', display: 'block', marginBottom: '1rem' }}>
                    Employees checking in after their Work Mode&apos;s start time + grace period will automatically be marked as &quot;Late&quot;. Assign each employee&apos;s Work Mode in Management &rarr; Users.
                  </small>

                  <button
                    type="submit"
                    id="btnSaveConfig"
                    className="btn btn-primary"
                    style={{ padding: '0.85rem 2rem', fontWeight: 600, width: '100%' }}
                  >
                    Save All Shift Timings
                  </button>
                </form>
              </div>
            </div>
          </div>

      <ScriptRunner scripts={ADMIN_SETTINGS_SCRIPTS} onReady={handleInit} />
    </>
  );
}
