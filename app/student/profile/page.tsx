'use client';

import { useCallback } from 'react';
import { Package } from 'lucide-react';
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

export default function StudentProfilePage() {
  const handleInit = useCallback(() => {
    const w = window as any;
    if (typeof w.initStudentProfilePage === 'function') {
      w.initStudentProfilePage();
    } else if (typeof w.initProfilePage === 'function') {
      w.initProfilePage();
    }
  }, []);

  return (
    <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: '1.5rem',
            }}
          >
            <div className="card">
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  padding: '1.5rem 0',
                  borderBottom: '1px solid var(--border)',
                  marginBottom: '1.5rem',
                }}
              >
                <div
                  id="profileAvatar"
                  style={{
                    width: '84px',
                    height: '84px',
                    borderRadius: '50%',
                    background: 'var(--primary)',
                    color: 'white',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '2rem',
                    fontWeight: 700,
                    marginBottom: '1rem',
                    boxShadow: 'var(--shadow-md)',
                    overflow: 'hidden',
                  }}
                >
                  TA
                </div>
                <h2 id="profName" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-black)' }}>
                  Loading Name...
                </h2>
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginTop: '6px' }}>
                  <span id="profRoleBadge" className="role-badge role-student">
                    Student
                  </span>
                  <span id="profDeptBadge" className="dept-badge">
                    General
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                  <span style={{ color: 'var(--text-gray)', fontSize: '0.9rem' }}>Employee ID</span>
                  <strong id="profId" style={{ fontSize: '0.9rem', fontFamily: 'monospace' }}>--</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                  <span style={{ color: 'var(--text-gray)', fontSize: '0.9rem' }}>Designation</span>
                  <strong id="profDesignation" style={{ fontSize: '0.9rem' }}>--</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                  <span style={{ color: 'var(--text-gray)', fontSize: '0.9rem' }}>Reporting Manager</span>
                  <strong id="profReportingTo" style={{ fontSize: '0.9rem' }}>--</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                  <span style={{ color: 'var(--text-gray)', fontSize: '0.9rem' }}>Branch</span>
                  <strong id="profBranch" style={{ fontSize: '0.9rem' }}>--</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                  <span style={{ color: 'var(--text-gray)', fontSize: '0.9rem' }}>Employment Type</span>
                  <strong id="profEmploymentType" style={{ fontSize: '0.9rem' }}>--</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                  <span style={{ color: 'var(--text-gray)', fontSize: '0.9rem' }}>Work Mode</span>
                  <strong id="profWorkMode" style={{ fontSize: '0.9rem' }}>--</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                  <span style={{ color: 'var(--text-gray)', fontSize: '0.9rem' }}>Email Address</span>
                  <strong id="profEmail" style={{ fontSize: '0.9rem' }}>--</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                  <span style={{ color: 'var(--text-gray)', fontSize: '0.9rem' }}>Phone</span>
                  <strong id="profPhone" style={{ fontSize: '0.9rem' }}>--</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                  <span style={{ color: 'var(--text-gray)', fontSize: '0.9rem' }}>Account Status</span>
                  <strong id="profStatus" style={{ fontSize: '0.9rem' }}>--</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-gray)', fontSize: '0.9rem' }}>Joined On</span>
                  <strong id="profJoining" style={{ fontSize: '0.9rem' }}>--</strong>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <h3>Change Password</h3>
              </div>
              <div className="card-body">
                <form id="passwordForm">
                  <div className="form-group" style={{ marginBottom: '1rem' }}>
                    <label
                      htmlFor="oldPassword"
                      style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}
                    >
                      Current Password *
                    </label>
                    <input
                      type="password"
                      id="oldPassword"
                      required
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        border: '1px solid var(--border)',
                        borderRadius: '8px',
                      }}
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: '1rem' }}>
                    <label
                      htmlFor="newPassword"
                      style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}
                    >
                      New Password * (Min 6 chars)
                    </label>
                    <input
                      type="password"
                      id="newPassword"
                      required
                      minLength={6}
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        border: '1px solid var(--border)',
                        borderRadius: '8px',
                      }}
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                    <label
                      htmlFor="confirmPassword"
                      style={{ display: 'block', fontWeight: 600, marginBottom: '6px', fontSize: '0.9rem' }}
                    >
                      Confirm New Password *
                    </label>
                    <input
                      type="password"
                      id="confirmPassword"
                      required
                      minLength={6}
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        border: '1px solid var(--border)',
                        borderRadius: '8px',
                      }}
                    />
                  </div>

                  <button type="submit" className="btn btn-primary" style={{ padding: '0.75rem 1.75rem' }}>
                    Update Password
                  </button>
                </form>
              </div>
            </div>

            <div className="card" style={{ gridColumn: '1 / -1' }}>
              <div className="card-header">
                <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <Package size={18} strokeWidth={2.2} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  Assigned Company Assets &amp; Licenses
                </h3>
              </div>
              <div className="card-body">
                <div
                  id="studentAssetsList"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                    gap: '1rem',
                  }}
                >
                  <div style={{ color: 'var(--text-gray)', fontSize: '0.9rem' }}>Loading assets...</div>
                </div>
              </div>
            </div>
          </div>
      <ScriptRunner scripts={STUDENT_SCRIPTS} onReady={handleInit} />
    </>
  );
}
