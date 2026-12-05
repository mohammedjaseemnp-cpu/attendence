'use client';

import { useCallback } from 'react';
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
              <h2 style={{ fontSize: '1.5rem', marginTop: '4px' }}>🛡️ Role Management</h2>
              <p style={{ fontSize: '.9rem', color: 'var(--text-gray)', marginTop: '4px' }}>
                Configure granular module permissions and manage member assignments across all system roles.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
              <span id="userHierarchyBadge" className="badge-exclusive">
                🛡️ Hierarchy Protected
              </span>
              <button
                className="btn btn-primary"
                onClick={() => (window as any).openCreateRoleModal?.()}
                id="btnOpenCreateRole"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                ✨ + Create Role
              </button>
            </div>
          </div>

          <div className="card" style={{ marginBottom: '1.5rem' }}>
            <div className="card-body">
              <div className="role-cards-grid" id="roleCardsGrid"></div>
            </div>
          </div>

          <div className="card" id="permissionsCard" style={{ marginBottom: '1.5rem', display: 'none' }}>
            <div className="card-header" style={{ flexWrap: 'wrap', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <h3>🛡️ Role Access Permissions</h3>
                <span id="selectedRoleBadge" className="badge" style={{ fontSize: '.82rem' }}></span>
                <button
                  className="btn btn-secondary btn-sm"
                  id="btnEditRoleName"
                  onClick={() => (window as any).openEditRoleModal?.()}
                  title="Edit Role Name & Details"
                  style={{ display: 'none', padding: '4px 10px', fontSize: '0.8rem', borderRadius: '6px' }}
                >
                  ✏️ Edit Role Name
                </button>
                <button
                  className="btn btn-sm"
                  id="btnDeleteCustomRole"
                  onClick={() => (window as any).confirmDeleteRole?.()}
                  title="Delete this custom role"
                  style={{
                    display: 'none',
                    background: '#DC2626',
                    color: '#fff',
                    border: 'none',
                    padding: '4px 10px',
                    fontSize: '0.8rem',
                    borderRadius: '6px',
                    fontWeight: 600,
                  }}
                >
                  🗑️ Delete Role
                </button>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => (window as any).selectAllPermissions?.()}
                  id="selectAllPermBtn"
                >
                  ✅ Select All
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => (window as any).clearAllPermissions?.()}
                  id="clearAllPermBtn"
                >
                  ✕ Clear All
                </button>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => (window as any).savePermissions?.()}
                  id="savePermBtn"
                >
                  💾 Save Permissions
                </button>
              </div>
            </div>
            <div className="card-body">
              <div id="roleHierarchyNotice"></div>
              <p id="rolePermDesc" style={{ fontSize: '.85rem', color: 'var(--text-gray)', marginBottom: '1rem' }}>
                Checked modules will be visible in this role&apos;s sidebar. Unchecked modules will be hidden and inaccessible.
              </p>
              <div className="permissions-grid" id="permissionsGrid"></div>
            </div>
          </div>

          <div className="card" id="membersCard" style={{ display: 'none' }}>
            <div className="card-header" style={{ flexWrap: 'wrap', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <h3>👥 Members with this Role</h3>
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
              >
                👤+ Assign Member to <span id="assignRoleName"></span>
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
                    <option value="💼">💼 Briefcase (Sales / Head)</option>
                    <option value="👥">👥 Team (Head / Group)</option>
                    <option value="📊">📊 Chart (Manager)</option>
                    <option value="🏢">🏢 Building (Branch)</option>
                    <option value="🎯">🎯 Target (Lead)</option>
                    <option value="👨‍🏫">👨‍🏫 Instructor</option>
                    <option value="🎓">🎓 Student / Trainee</option>
                    <option value="🛡️">🛡️ Shield (Admin)</option>
                    <option value="⚙️">⚙️ Gear (Technical / Ops)</option>
                    <option value="🚀">🚀 Rocket (Growth / Innovation)</option>
                    <option value="💻">💻 Laptop (Developer)</option>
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
                    <option value="#2563EB">🔵 Blue (#2563EB)</option>
                    <option value="#7C3AED">🟣 Purple (#7C3AED)</option>
                    <option value="#0891B2">🔷 Cyan (#0891B2)</option>
                    <option value="#059669">🟢 Emerald Green (#059669)</option>
                    <option value="#D97706">🟠 Amber Orange (#D97706)</option>
                    <option value="#DB2777">🌸 Pink (#DB2777)</option>
                    <option value="#4F46E5">🟦 Indigo (#4F46E5)</option>
                    <option value="#6B7280">⚪ Slate Gray (#6B7280)</option>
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

      <ScriptRunner scripts={ADMIN_ROLES_SCRIPTS} onReady={handleInit} />
    </>
  );
}
