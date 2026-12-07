'use client';

import { useCallback } from 'react';
import { GitBranch } from 'lucide-react';
import ScriptRunner from '@/components/ScriptRunner';

const ADMIN_BRANCHES_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/sidebar.js',
  '/js/admin.js',
];

export default function AdminBranchesPage() {
  const handleInit = useCallback(() => {
    const w = window as any;
    w.buildAdminSidebar?.('branches');
    w.initBranchesPage?.();
  }, []);

  return (
    <>
          <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
            <h2 style={{ fontSize: '1.5rem', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <GitBranch size={22} strokeWidth={2.2} style={{ color: 'var(--primary)' }} aria-hidden="true" />
              Branch Management
            </h2>
          </div>

          <div className="branch-layout">
            <div className="card">
              <div className="card-header">
                <h3>Add New Branch</h3>
              </div>
              <div className="card-body">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    (window as any).handleAddBranch?.(e);
                  }}
                >
                  <div style={{ marginBottom: '1rem' }}>
                    <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '.9rem' }}>
                      Branch Name *
                    </label>
                    <input
                      type="text"
                      id="branchFormName"
                      required
                      placeholder="e.g. Cyber Defense Academy"
                      style={{
                        width: '100%',
                        padding: '8px 12px',
                        border: '1px solid var(--border)',
                        borderRadius: '6px',
                      }}
                    />
                  </div>
                  <div style={{ marginBottom: '1rem' }}>
                    <label style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '.9rem' }}>
                      Branch Code{' '}
                      <span style={{ color: 'var(--text-gray)', fontWeight: 400 }}>(Optional, e.g. CDA)</span>
                    </label>
                    <input
                      type="text"
                      id="branchFormCode"
                      placeholder="e.g. CDA"
                      maxLength={10}
                      style={{
                        width: '100%',
                        padding: '8px 12px',
                        border: '1px solid var(--border)',
                        borderRadius: '6px',
                        textTransform: 'uppercase',
                      }}
                    />
                  </div>
                  <div style={{ marginBottom: '1.25rem' }}>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        fontSize: '.9rem',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        id="branchFormActive"
                        defaultChecked
                        style={{ width: '18px', height: '18px', accentColor: 'var(--primary)' }}
                      />
                      <span style={{ fontWeight: 600 }}>Active</span>
                      <span style={{ color: 'var(--text-gray)', fontWeight: 400 }}>
                        (available for registration)
                      </span>
                    </label>
                  </div>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    style={{ width: '100%', padding: '12px', fontSize: '.95rem' }}
                  >
                    + Create Branch
                  </button>
                </form>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <h3>Configured Branches</h3>
                <span
                  id="branchTotalBadge"
                  className="badge"
                  style={{ background: 'var(--primary)', color: '#fff', fontSize: '.78rem' }}
                ></span>
              </div>
              <div className="card-body">
                <div style={{ overflowX: 'auto' }}>
                  <table className="data-table" style={{ width: '100%' }}>
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Name</th>
                        <th>Code</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody id="branchesTableBody">
                      <tr>
                        <td colSpan={5} className="text-center" style={{ padding: '2rem', color: 'var(--text-gray)' }}>
                          Loading branches...
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

      <ScriptRunner scripts={ADMIN_BRANCHES_SCRIPTS} onReady={handleInit} />
    </>
  );
}
