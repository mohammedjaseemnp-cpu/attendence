'use client';

import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Package, Repeat } from 'lucide-react';
import ScriptRunner from '@/components/ScriptRunner';

const ADMIN_USERS_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/sidebar.js',
  '/js/admin.js',
];

export default function AdminUsersPage() {
  const handleInit = useCallback(() => {
    const w = window as any;
    w.buildAdminSidebar?.('users');
    w.initUsersPage?.();
  }, []);

  return (
    <>
      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <div
          className="card-body"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '1rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ flex: 1, maxWidth: '480px', display: 'flex', gap: '8px' }}>
            <select
              id="userSearchField"
              style={{
                padding: '8px 10px',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                fontSize: '.85rem',
                minWidth: '105px',
              }}
            >
              <option value="name">Name</option>
              <option value="email">Email</option>
              <option value="department">Department</option>
              <option value="role">Role</option>
              <option value="leader">Reporting Leader</option>
              <option value="branch">Branch</option>
              <option value="multilogin">Multi-Login</option>
              <option value="id">ID</option>
            </select>
            <input
              type="text"
              id="userSearchInput"
              placeholder="Search for matching users..."
              style={{
                flex: 1,
                padding: '8px 12px',
                border: '1px solid var(--border)',
                borderRadius: '8px',
              }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <Link
              to="/admin/teams"
              className="btn btn-secondary"
              style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              Manage Teams <ArrowRight size={14} strokeWidth={2.2} aria-hidden="true" />
            </Link>
            <button
              className="btn btn-primary"
              onClick={() => (window as any).openAddUserModal?.()}
            >
              + Add New User
            </button>
          </div>
        </div>
      </div>

      <div className="card">
        <div
          className="card-header"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0 }}>Users</h3>
            <span
              id="usersTotalBadge"
              className="badge"
              style={{
                background: 'var(--primary)',
                color: '#fff',
                fontSize: '.76rem',
              }}
            ></span>
            <span
              id="usersMultiLoginBadge"
              className="badge"
              style={{
                background: '#EDE9FE',
                color: '#5B21B6',
                border: '1px solid #C4B5FD',
                fontSize: '.74rem',
                fontWeight: 700,
              }}
            ></span>
          </div>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-gray)' }}>
            Toggle <strong>Multiple Login</strong> to allow an employee to check in &amp; out multiple times per day
          </span>
        </div>
        <div className="card-body">
          <div style={{ overflowX: 'auto' }}>
            <table id="usersDataTable" className="data-table users-management-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>User</th>
                  <th>Email</th>
                  <th>Branch</th>
                  <th>Role</th>
                  <th>Reporting Leader</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'center' }}>Multiple Login</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody id="usersTableBody">
                <tr>
                  <td colSpan={9} className="text-center" style={{ padding: '2rem', color: 'var(--text-gray)' }}>
                    Loading users...
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div
        id="userModalOverlay"
        style={{
          display: 'none',
          position: 'fixed',
          inset: 0,
          background: 'rgba(30,27,75,0.55)',
          backdropFilter: 'blur(4px)',
          zIndex: 10000,
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
        }}
      >
        <div
          className="card modal-inner-scroll-card"
          style={{
            width: '100%',
            maxWidth: '560px',
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          <div
            className="asset-modal-header"
            style={{ paddingBottom: '0.75rem', borderBottom: '1px solid #EDE9FE', flexShrink: 0 }}
          >
            <div className="asset-modal-icon-box" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="10" cy="8" r="4" />
                <rect x="4" y="14" width="12" height="6" rx="3" />
                <line x1="19" y1="8" x2="19" y2="14" />
                <line x1="16" y1="11" x2="22" y2="11" />
              </svg>
            </div>
            <div className="asset-modal-vdivider" aria-hidden="true"></div>
            <div className="asset-modal-title-wrap">
              <h3 id="userModalTitle" className="asset-modal-title" style={{ margin: 0 }}>Add New User</h3>
              <p className="asset-modal-subtitle">Register or update employee credentials, role, and permissions</p>
            </div>
            <button
              onClick={() => (window as any).closeUserModal?.()}
              style={{
                fontSize: '1.5rem',
                cursor: 'pointer',
                color: 'var(--text-gray)',
                border: 'none',
                background: 'none',
              }}
            >
              &times;
            </button>
          </div>
          <div className="card-body modal-inner-scroll-body">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                (window as any).handleSaveUser?.(e);
              }}
            >
              <input type="hidden" id="userFormId" />

              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}>
                  Full Name *
                </label>
                <input
                  type="text"
                  id="userFormName"
                  required
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                  }}
                />
                <small
                  id="userFormNameNotice"
                  style={{
                    display: 'none',
                    color: '#DC2626',
                    fontSize: '0.78rem',
                    marginTop: '4px',
                    fontWeight: 500,
                  }}
                ></small>
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}>
                  Email Address *
                </label>
                <input
                  type="email"
                  id="userFormEmail"
                  required
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                  }}
                />
              </div>

              <div id="userFormPassGroup" style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}>
                  Password * (Initial)
                </label>
                <input
                  type="password"
                  id="userFormPass"
                  minLength={6}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}>
                    Role
                  </label>
                  <select
                    id="userFormRole"
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                    }}
                  >
                    <option value="trainee">Trainee</option>
                    <option value="instructor">Instructor</option>
                    <option value="teamlead">Team Lead</option>
                    <option value="branchhead">Branch Head</option>
                    <option value="teammanager">Team Manager</option>
                    <option value="teamhead">Team Head</option>
                    <option value="admin">Admin</option>
                    <option value="superadmin">Super Admin</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}>
                    Branch
                  </label>
                  <select
                    id="userFormBranch"
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                    }}
                  >
                    <option value="">— No Branch —</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}>
                    Department
                  </label>
                  <select
                    id="userFormDept"
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                    }}
                  >
                    <option value="HR">HR</option>
                    <option value="Trainers / R&D">Trainers / R&amp;D</option>
                    <option value="Sales">Sales</option>
                    <option value="DM">DM</option>
                    <option value="Technical Dev">Technical Dev</option>
                    <option value="Acc / Finance">Acc / Finance</option>
                    <option value="Operators">Operators</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}>
                    Phone
                  </label>
                  <input
                    type="text"
                    id="userFormPhone"
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                    }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}>
                    Work Mode / Shift Schedule
                  </label>
                  <select
                    id="userFormWorkMode"
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                    }}
                  >
                    <option value="onsite">On-Site Employee</option>
                    <option value="remote">Remote Employee</option>
                    <option value="hybrid">Hybrid Employee</option>
                    <option value="intern">Intern</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}>
                    Reporting Leader / Instructor
                  </label>
                  <select
                    id="userFormLeader"
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                    }}
                  >
                    <option value="">— No Reporting Leader (Direct) —</option>
                  </select>
                </div>
              </div>

              <div
                style={{
                  marginBottom: '1rem',
                  padding: '12px 14px',
                  background: '#F5F3FF',
                  borderRadius: '8px',
                  border: '1px solid #DDD6FE',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                  }}
                >
                  <div>
                    <label
                      htmlFor="userFormAllowMultipleLogin"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontWeight: 700,
                        fontSize: '0.88rem',
                        color: '#4C1D95',
                        cursor: 'pointer',
                      }}
                    >
                      <Repeat size={15} strokeWidth={2.2} aria-hidden="true" /> Multiple Daily Logins Permission
                    </label>
                    <span style={{ fontSize: '0.78rem', color: '#6D28D9', display: 'block', marginTop: '2px' }}>
                      Allow this employee to check in and check out multiple times in a day
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    id="userFormAllowMultipleLogin"
                    onChange={() => (window as any).syncUserFormMultiLoginLimitVisibility?.()}
                    style={{
                      width: '20px',
                      height: '20px',
                      accentColor: '#7C3AED',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  />
                </div>

                <div
                  id="userFormMaxDailyLoginsWrap"
                  style={{
                    display: 'none',
                    paddingTop: '10px',
                    borderTop: '1px solid #DDD6FE',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      flexWrap: 'wrap',
                      marginBottom: '8px',
                    }}
                  >
                    <label
                      htmlFor="userFormMaxDailyLogins"
                      style={{
                        fontWeight: 600,
                        fontSize: '0.82rem',
                        color: '#4C1D95',
                      }}
                    >
                      Daily Check-In Limit (Sessions / Day)
                    </label>
                    <div
                      id="userFormMaxDailyLoginsPresets"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}
                    >
                      {[
                        { label: 'Unlimited', value: '' },
                        { label: '2', value: '2' },
                        { label: '3', value: '3' },
                        { label: '4', value: '4' },
                        { label: '5', value: '5' },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          data-max-login-preset={preset.value}
                          onClick={() => (window as any).setUserFormMaxDailyLoginsPreset?.(preset.value)}
                          style={{
                            padding: '3px 9px',
                            fontSize: '0.74rem',
                            fontWeight: 600,
                            borderRadius: '6px',
                            border: '1px solid #C4B5FD',
                            background: '#FFFFFF',
                            color: '#5B21B6',
                            cursor: 'pointer',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <input
                      type="number"
                      id="userFormMaxDailyLogins"
                      min={2}
                      max={20}
                      step={1}
                      placeholder="Unlimited"
                      onInput={() => (window as any).syncUserFormMultiLoginLimitPresetState?.()}
                      style={{
                        width: '130px',
                        padding: '6px 10px',
                        border: '1px solid #C4B5FD',
                        borderRadius: '6px',
                        background: '#FFFFFF',
                        color: '#1F2937',
                        fontSize: '0.84rem',
                        fontWeight: 600,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    />
                    <span style={{ fontSize: '0.76rem', color: '#6D28D9', flex: 1, minWidth: '180px' }}>
                      Leave blank for Unlimited, or enter 2–20 to cap daily check-ins.
                    </span>
                  </div>
                </div>
              </div>

              <div
                id="userModalAssetsSection"
                style={{
                  display: 'none',
                  marginBottom: '1rem',
                  padding: '12px',
                  background: '#F9FAFB',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-black)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Package size={15} strokeWidth={2.2} style={{ color: 'var(--primary)' }} aria-hidden="true" /> Assigned Company Assets
                  </span>
                  <Link
                    to="/admin/assets"
                    onClick={() => (window as any).closeUserModal?.()}
                    style={{ fontSize: '0.78rem', color: 'var(--primary)', fontWeight: 600, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  >
                    Manage in Assets <ArrowRight size={13} strokeWidth={2.2} aria-hidden="true" />
                  </Link>
                </div>
                <div id="userModalAssetsList" style={{ fontSize: '0.85rem', color: 'var(--text-gray)' }}>
                  No assets assigned to this employee.
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '1rem',
                  marginTop: '1.25rem',
                  paddingTop: '1rem',
                  borderTop: '1px solid var(--border)',
                }}
              >
                <button
                  type="button"
                  id="userModalDeleteBtn"
                  className="icon-delete-btn"
                  title="Delete User"
                  aria-label="Delete User"
                  style={{ display: 'none' }}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M9 5V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1" />
                    <rect x="3" y="5" width="18" height="3.2" rx="1.6" />
                    <path d="M5 8.2v10.8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V8.2" />
                    <line x1="9" y1="11.5" x2="9" y2="18" />
                    <line x1="12" y1="11.5" x2="12" y2="18" />
                    <line x1="15" y1="11.5" x2="15" y2="18" />
                  </svg>
                </button>
                <div style={{ display: 'flex', gap: '0.75rem', marginLeft: 'auto' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => (window as any).closeUserModal?.()}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary">
                    Save User
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      </div>

      <ScriptRunner scripts={ADMIN_USERS_SCRIPTS} onReady={handleInit} />
    </>
  );
}
