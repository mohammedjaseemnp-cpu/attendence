'use client';

import { useCallback } from 'react';
import {
  CheckSquare,
  Plus,
  Save,
  Shield,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import ScriptRunner from '@/components/ScriptRunner';

const ADMIN_ROLES_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/sidebar.js',
  '/js/admin.js',
];

export default function AdminRolesPage() {
  const handleInit = useCallback(() => {
    const w = window as any;
    w.buildAdminSidebar?.('roles');
    w.initRolesManagementPage?.();
  }, []);

  return (
    <>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '1.5rem',
              flexWrap: 'wrap',
              gap: '1rem',
            }}
          >
            <div>
              <div style={{ fontSize: '.85rem', color: 'var(--text-gray)' }}>Management / Role Management</div>
              <h2 style={{ fontSize: '1.5rem', marginTop: '4px', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <Shield size={22} strokeWidth={2.2} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                Role Management
              </h2>
              <p style={{ fontSize: '.9rem', color: 'var(--text-gray)', marginTop: '4px' }}>
                Configure granular module permissions and manage member assignments across all system roles.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
              <span id="userHierarchyBadge" className="badge-exclusive" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Shield size={14} strokeWidth={2.2} aria-hidden="true" /> Hierarchy Protected
              </span>
              <button
                className="btn btn-primary"
                onClick={() => (window as any).openCreateRoleModal?.()}
                id="btnOpenCreateRole"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <Plus size={16} strokeWidth={2.4} aria-hidden="true" /> Create Role
              </button>
            </div>
          </div>

          <div className="card role-cards-panel" style={{ marginBottom: '1.5rem' }}>
            <div className="card-body">
              <div className="role-cards-grid" id="roleCardsGrid"></div>
            </div>
          </div>

          <div className="card" id="permissionsCard" style={{ marginBottom: '1.5rem', display: 'none' }}>
            <div className="card-header" style={{ flexWrap: 'wrap', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <Shield size={18} strokeWidth={2.2} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  Role Access Permissions
                </h3>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => (window as any).selectAllPermissions?.()}
                  id="selectAllPermBtn"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                >
                  <CheckSquare size={14} strokeWidth={2.2} aria-hidden="true" /> Select All
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => (window as any).clearAllPermissions?.()}
                  id="clearAllPermBtn"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                >
                  <X size={14} strokeWidth={2.4} aria-hidden="true" /> Clear All
                </button>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => (window as any).savePermissions?.()}
                  id="savePermBtn"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                >
                  <Save size={14} strokeWidth={2.2} aria-hidden="true" /> Save Permissions
                </button>
              </div>
            </div>
            <div className="card-body">
              <div
                id="roleDataScopeBar"
                className="role-scope-bar"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '1rem',
                  flexWrap: 'wrap',
                  padding: '0.9rem 1.1rem',
                  marginBottom: '1.1rem',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  background: '#FAFAFA',
                }}
              >
                <div style={{ flex: '1 1 280px' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#111827', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>Data Visibility Scope</span>
                    <span
                      id="roleDataScopeStatusTag"
                      style={{
                        fontSize: '0.73rem',
                        fontWeight: 600,
                        color: '#4B5563',
                      }}
                    >
                      Company-Wide
                    </span>
                  </div>
                  <div id="roleDataScopeHint" style={{ fontSize: '0.79rem', color: '#6B7280', marginTop: '3px', lineHeight: 1.4 }}>
                    Controls whether users in this role see all company employees or only their assigned team members (5–15 employees) plus their own records.
                  </div>
                </div>
                <div
                  className="role-scope-segmented"
                  role="group"
                  aria-label="Data Visibility Scope"
                  style={{
                    display: 'inline-flex',
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                    background: '#FFFFFF',
                    padding: '3px',
                    gap: '3px',
                  }}
                >
                  <button
                    type="button"
                    id="roleScopeBtnAll"
                    className="role-scope-btn active"
                    onClick={() => (window as any).setRoleDataScopeSelection?.('all')}
                    style={{
                      padding: '6px 12px',
                      fontSize: '0.79rem',
                      fontWeight: 600,
                      borderRadius: '6px',
                      border: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    All Employees (Company-Wide)
                  </button>
                  <button
                    type="button"
                    id="roleScopeBtnTeam"
                    className="role-scope-btn"
                    onClick={() => (window as any).setRoleDataScopeSelection?.('team')}
                    style={{
                      padding: '6px 12px',
                      fontSize: '0.79rem',
                      fontWeight: 600,
                      borderRadius: '6px',
                      border: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    Assigned Team Only (Own Team + Self)
                  </button>
                </div>
              </div>

              <p id="rolePermDesc" style={{ fontSize: '.85rem', color: 'var(--text-gray)', marginBottom: '1rem' }}>
                Checked modules will be visible in this role&apos;s sidebar. Unchecked modules will be hidden and inaccessible.
              </p>
              <div className="permissions-grid" id="permissionsGrid"></div>
            </div>
          </div>

          <div className="card" id="membersCard" style={{ display: 'none' }}>
            <div className="card-header" style={{ flexWrap: 'wrap', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <Users size={18} strokeWidth={2.2} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  Members with this Role
                </h3>
                <span
                  id="memberCountBadge"
                  className="badge"
                  style={{ background: 'var(--primary)', color: '#fff', fontSize: '.78rem' }}
                ></span>
              </div>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => (window as any).openAssignMemberModal?.()}
                id="assignMemberBtn"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <UserPlus size={15} strokeWidth={2.2} aria-hidden="true" />
                Assign Member to <span id="assignRoleName"></span>
              </button>
            </div>
            <div className="card-body">
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>User</th>
                      <th>Name &amp; Email</th>
                      <th>Branch</th>
                      <th>Joined Date</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody id="roleMembersBody">
                    <tr>
                      <td colSpan={5} className="text-center text-muted" style={{ padding: '1.5rem' }}>
                        Select a role above to view its members.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

      <div
        id="roleModalOverlay"
        style={{
          display: 'none',
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.5)',
          zIndex: 10000,
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
        }}
      >
        <div
          className="card"
          style={{ width: '100%', maxWidth: '520px', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
        >
          <div className="card-header">
            <h3 id="roleModalTitle">Create New Role</h3>
            <button
              onClick={() => (window as any).closeRoleModal?.()}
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
          <div className="card-body" style={{ overflowY: 'auto' }}>
            <form
              id="roleForm"
              onSubmit={(e) => {
                e.preventDefault();
                (window as any).handleSaveRole?.(e);
              }}
            >
              <input type="hidden" id="roleFormMode" defaultValue="create" />
              <input type="hidden" id="roleFormOriginalId" defaultValue="" />

              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}>
                  Role Name *
                </label>
                <input
                  type="text"
                  id="roleFormName"
                  required
                  placeholder="e.g. Sales Head, Operations Lead"
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                  }}
                  onInput={(e) =>
                    (window as any).handleRoleNameInput?.((e.target as HTMLInputElement).value)
                  }
                />
              </div>

              <div style={{ marginBottom: '1rem' }} id="roleIdGroup">
                <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}>
                  Role Identifier * (Unique Slug)
                </label>
                <input
                  type="text"
                  id="roleFormId"
                  required
                  placeholder="e.g. saleshead"
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                    fontFamily: 'monospace',
                  }}
                />
                <small style={{ color: 'var(--text-gray)', fontSize: '0.75rem' }}>
                  Lowercase letters and numbers only, used internally by the system.
                </small>
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}>
                  Structured Hierarchy Tier *
                </label>
                <select
                  id="roleFormHierarchy"
                  required
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                  }}
                ></select>
                <small style={{ color: 'var(--text-gray)', fontSize: '0.75rem' }}>
                  Roles in higher tiers (lower tier number) supervise and configure roles in lower tiers.
                </small>
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}>
                  Data Visibility Scope *
                </label>
                <select
                  id="roleFormScope"
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                  }}
                >
                  <option value="all">Company-Wide (All Employees)</option>
                  <option value="team">Assigned Team Only (5–15 Members + Self)</option>
                </select>
                <small style={{ color: 'var(--text-gray)', fontSize: '0.75rem' }}>
                  Choose &ldquo;Assigned Team Only&rdquo; for Team Leaders and Instructors who should only view and manage their assigned team members.
                </small>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}>
                    Icon
                  </label>
                  <select
                    id="roleFormIcon"
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                    }}
                  >
                    <option value="briefcase">Briefcase (Sales / Head)</option>
                    <option value="users">Team (Head / Group)</option>
                    <option value="bar-chart">Chart (Manager)</option>
                    <option value="building">Building (Branch)</option>
                    <option value="target">Target (Lead)</option>
                    <option value="book-open">Instructor</option>
                    <option value="graduation-cap">Student / Trainee</option>
                    <option value="shield">Shield (Admin)</option>
                    <option value="settings">Gear (Technical / Ops)</option>
                    <option value="rocket">Rocket (Growth / Innovation)</option>
                    <option value="laptop">Laptop (Developer)</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}>
                    Badge Color
                  </label>
                  <select
                    id="roleFormColor"
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                    }}
                  >
                    <option value="#2563EB">Blue (#2563EB)</option>
                    <option value="#7C3AED">Purple (#7C3AED)</option>
                    <option value="#0891B2">Cyan (#0891B2)</option>
                    <option value="#059669">Emerald Green (#059669)</option>
                    <option value="#D97706">Amber Orange (#D97706)</option>
                    <option value="#DB2777">Pink (#DB2777)</option>
                    <option value="#4F46E5">Indigo (#4F46E5)</option>
                    <option value="#6B7280">Slate Gray (#6B7280)</option>
                  </select>
                </div>
              </div>

              <div style={{ marginBottom: '1.25rem' }}>
                <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}>
                  Description
                </label>
                <textarea
                  id="roleFormDesc"
                  rows={2}
                  placeholder="Brief explanation of this role's responsibilities"
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                  }}
                ></textarea>
              </div>

              <div
                style={{
                  display: 'flex',
                  gap: '0.75rem',
                  justifyContent: 'flex-end',
                  paddingTop: '1rem',
                  borderTop: '1px solid var(--border)',
                }}
              >
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => (window as any).closeRoleModal?.()}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" id="saveRoleSubmitBtn">
                  Save Role
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <div
        id="assignMemberOverlay"
        style={{
          display: 'none',
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.5)',
          zIndex: 10000,
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
        }}
      >
        <div className="card" style={{ width: '100%', maxWidth: '440px' }}>
          <div className="card-header">
            <h3 id="assignModalTitle">Assign Member</h3>
            <button
              onClick={() => (window as any).closeAssignMemberModal?.()}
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
          <div className="card-body">
            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '.9rem' }}>
                Select Employee to Assign
              </label>
              <select
                id="assignMemberSelect"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  border: '1px solid var(--border)',
                  borderRadius: '6px',
                }}
              >
                <option value="">— Select —</option>
              </select>
            </div>
            <div style={{ display: 'flex', gap: '.75rem', justifyContent: 'flex-end' }}>
              <button
                className="btn btn-secondary"
                onClick={() => (window as any).closeAssignMemberModal?.()}
              >
                Cancel
              </button>
              <button
                className="btn btn-primary"
                onClick={() => (window as any).handleAssignMember?.()}
              >
                Assign Role
              </button>
            </div>
          </div>
        </div>
      </div>

      <div
        id="deleteRoleModalOverlay"
        style={{
          display: 'none',
          position: 'fixed',
          inset: 0,
          background: 'rgba(17, 7, 46, 0.55)',
          backdropFilter: 'blur(4px)',
          zIndex: 10005,
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
        }}
      >
        <div
          className="card"
          style={{
            width: '100%',
            maxWidth: '460px',
            borderRadius: '24px',
            border: '1.5px solid #EDE9FE',
            boxShadow: '0 25px 60px rgba(76, 29, 149, 0.28)',
            overflow: 'hidden',
          }}
        >
          <div
            className="card-header"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '1.25rem 1.5rem 1rem',
              borderBottom: '1px solid #EDE9FE',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '14px',
                  background: 'linear-gradient(135deg, #FEE2E2 0%, #FECACA 100%)',
                  color: '#DC2626',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.2rem',
                  boxShadow: '0 4px 12px rgba(220, 38, 38, 0.16)',
                }}
              >
                <svg
                  width="20"
                  height="20"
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
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.18rem', fontWeight: 800, color: '#1E1B4B' }}>
                  Delete Role
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#6B7280' }}>
                  Confirm permanent role removal
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => (window as any).closeDeleteRoleModal?.()}
              style={{
                fontSize: '1.5rem',
                cursor: 'pointer',
                color: '#6B7280',
                border: 'none',
                background: 'none',
                lineHeight: 1,
              }}
            >
              &times;
            </button>
          </div>
          <div className="card-body" style={{ padding: '1.35rem 1.5rem 1.5rem' }}>
            <div style={{ marginBottom: '1rem', textAlign: 'center' }}>
              <span
                id="deleteRoleTargetBadge"
                className="badge"
                style={{
                  display: 'inline-block',
                  padding: '6px 14px',
                  borderRadius: '999px',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  marginBottom: '0.75rem',
                }}
              ></span>
              <p style={{ fontSize: '0.92rem', color: '#1E1B4B', margin: 0, lineHeight: 1.5 }}>
                Are you sure you want to delete the{' '}
                <strong id="deleteRoleTargetName" style={{ color: '#5B21B6' }}></strong> role?
              </p>
            </div>

            <div
              id="deleteRoleMemberNotice"
              style={{
                display: 'none',
                background: '#FEF3C7',
                border: '1px solid #F59E0B',
                color: '#92400E',
                padding: '10px 14px',
                borderRadius: '14px',
                fontSize: '0.82rem',
                lineHeight: 1.45,
                marginBottom: '1.15rem',
              }}
            ></div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.75rem',
                paddingTop: '0.9rem',
                borderTop: '1px solid #EDE9FE',
              }}
            >
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => (window as any).closeDeleteRoleModal?.()}
                style={{ borderRadius: '999px', padding: '0.62rem 1.35rem', fontWeight: 700 }}
              >
                Cancel
              </button>
              <button
                type="button"
                id="confirmDeleteRoleSubmitBtn"
                onClick={() => (window as any).executeDeleteRole?.()}
                title="Delete Role"
                aria-label="Delete Role"
                style={{
                  borderRadius: '999px',
                  padding: '0.62rem 1.45rem',
                  fontWeight: 700,
                  background: 'linear-gradient(135deg, #EF4444 0%, #DC2626 100%)',
                  color: '#FFFFFF',
                  border: 'none',
                  cursor: 'pointer',
                  boxShadow: '0 6px 16px rgba(220, 38, 38, 0.3)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '7px',
                }}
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
                <span>Delete Role</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <ScriptRunner scripts={ADMIN_ROLES_SCRIPTS} onReady={handleInit} />
    </>
  );
}
