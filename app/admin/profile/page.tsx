'use client';

import { useCallback } from 'react';
import { Eye, Info, Lock, User } from 'lucide-react';
import ScriptRunner from '@/components/ScriptRunner';

const ADMIN_PROFILE_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/sidebar.js',
  '/js/admin.js',
];

export default function AdminProfilePage() {
  const handleInit = useCallback(() => {
    const w = window as any;
    w.togglePasswordVisibility = (fieldId: string) => {
      const field = document.getElementById(fieldId) as HTMLInputElement | null;
      if (field) {
        field.type = field.type === 'password' ? 'text' : 'password';
      }
    };
    w.buildAdminSidebar?.('profile');
    if (typeof w.initAdminProfilePage === 'function') {
      w.initAdminProfilePage();
    } else {
      w.initProfilePage?.();
    }
  }, []);

  return (
    <>
          <div className="profile-grid">
            <div className="card">
              <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <User size={18} strokeWidth={2.2} style={{ color: 'var(--primary)' }} aria-hidden="true" /> My Profile Information
                </h3>
                <span className="badge badge-present" id="myProfileAccountStatus">
                  ACTIVE
                </span>
              </div>
              <div className="card-body">
                <div className="profile-banner">
                  <div className="profile-avatar-circle" id="myProfileAvatar">U</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <h2 style={{ fontSize: '1.35rem', fontWeight: 700, color: '#111827', margin: 0 }} id="myProfileDisplayName">
                        Loading...
                      </h2>
                      <span
                        id="myProfileRoleBadge"
                        style={{
                          fontSize: '0.72rem',
                          padding: '3px 10px',
                          borderRadius: '9999px',
                          background: '#EEF2FF',
                          color: '#4F46E5',
                          fontWeight: 700,
                          border: '1px solid #C7D2FE',
                          letterSpacing: '0.4px',
                        }}
                      >
                        ROLE
                      </span>
                    </div>
                    <div style={{ fontSize: '0.88rem', color: '#6B7280', marginTop: '4px' }} id="myProfileDisplayEmail">
                      loading@domain.com
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '1rem',
                    background: '#FAFAFA',
                    border: '1px solid #E5E7EB',
                    borderRadius: '10px',
                    padding: '1rem',
                    marginBottom: '1.25rem',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#6B7280', textTransform: 'uppercase', fontWeight: 700 }}>
                      Employee ID
                    </div>
                    <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#111827', marginTop: '2px' }} id="myProfileEmpId">
                      --
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#6B7280', textTransform: 'uppercase', fontWeight: 700 }}>
                      Department
                    </div>
                    <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#111827', marginTop: '2px' }} id="myProfileDepartment">
                      --
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#6B7280', textTransform: 'uppercase', fontWeight: 700 }}>
                      Branch / Campus
                    </div>
                    <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#111827', marginTop: '2px' }} id="myProfileBranch">
                      --
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#6B7280', textTransform: 'uppercase', fontWeight: 700 }}>
                      Contact Phone
                    </div>
                    <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#111827', marginTop: '2px' }} id="myProfilePhone">
                      --
                    </div>
                  </div>
                </div>

                <div style={{ fontSize: '0.82rem', color: '#6B7280', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Info size={15} strokeWidth={2.2} style={{ color: 'var(--primary)', flexShrink: 0 }} aria-hidden="true" />
                  User names and core permissions are maintained by the Super Administrator.
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Lock size={18} strokeWidth={2.2} style={{ color: 'var(--primary)' }} aria-hidden="true" /> Change Account Password
                </h3>
              </div>
              <div className="card-body">
                <p style={{ fontSize: '0.88rem', color: 'var(--text-gray)', marginBottom: '1.25rem' }}>
                  Keep your account secure by choosing a strong password of at least 6 characters.
                </p>

                <form id="changePasswordForm">
                  <div className="form-group" style={{ marginBottom: '1.1rem' }}>
                    <label
                      htmlFor="currentPassword"
                      style={{ display: 'block', fontWeight: 600, fontSize: '0.88rem', marginBottom: '6px' }}
                    >
                      Current Password *
                    </label>
                    <div className="password-input-wrap">
                      <input
                        type="password"
                        id="currentPassword"
                        placeholder="Enter your current password"
                        required
                        autoComplete="current-password"
                      />
                      <button
                        type="button"
                        className="password-toggle-btn"
                        onClick={() => (window as any).togglePasswordVisibility?.('currentPassword')}
                        title="Show/Hide Password"
                        aria-label="Show or hide current password"
                      >
                        <Eye size={16} strokeWidth={2.1} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="form-group" style={{ marginBottom: '1.1rem' }}>
                    <label
                      htmlFor="newPassword"
                      style={{ display: 'block', fontWeight: 600, fontSize: '0.88rem', marginBottom: '6px' }}
                    >
                      New Password * (Min 6 characters)
                    </label>
                    <div className="password-input-wrap">
                      <input
                        type="password"
                        id="newPassword"
                        placeholder="Enter new strong password"
                        required
                        minLength={6}
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        className="password-toggle-btn"
                        onClick={() => (window as any).togglePasswordVisibility?.('newPassword')}
                        title="Show/Hide Password"
                        aria-label="Show or hide new password"
                      >
                        <Eye size={16} strokeWidth={2.1} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                    <label
                      htmlFor="confirmPassword"
                      style={{ display: 'block', fontWeight: 600, fontSize: '0.88rem', marginBottom: '6px' }}
                    >
                      Confirm New Password *
                    </label>
                    <div className="password-input-wrap">
                      <input
                        type="password"
                        id="confirmPassword"
                        placeholder="Re-type new password"
                        required
                        minLength={6}
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        className="password-toggle-btn"
                        onClick={() => (window as any).togglePasswordVisibility?.('confirmPassword')}
                        title="Show/Hide Password"
                        aria-label="Show or hide confirm password"
                      >
                        <Eye size={16} strokeWidth={2.1} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary"
                    id="savePasswordBtn"
                    style={{ padding: '0.75rem 1.75rem', fontWeight: 600 }}
                  >
                    Update Password
                  </button>
                </form>
              </div>
            </div>
          </div>

      <ScriptRunner scripts={ADMIN_PROFILE_SCRIPTS} onReady={handleInit} />
    </>
  );
}
