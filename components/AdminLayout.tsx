'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ensureScriptsLoaded } from '@/components/ScriptRunner';
import {
  getAdminPageKeyFromPath,
  isManagementRoute,
} from '@/lib/routeUtils';

const CORE_ADMIN_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/rbac.js',
  '/js/sidebar.js',
  '/js/admin.js',
  '/js/teams.js',
  '/js/assets.js',
  '/js/tasks.js',
  '/js/audit-trail.js',
  '/js/backend-config.js',
];

interface SidebarPermissions {
  canDashboard: boolean;
  canUsers: boolean;
  canTeams: boolean;
  canRoles: boolean;
  canBranches: boolean;
  canAssets: boolean;
  canTasks: boolean;
  canAuditTrail: boolean;
  canBackend: boolean;
  canAttendance: boolean;
  canRatios: boolean;
  canLeaves: boolean;
  canSettings: boolean;
  userName: string;
}

const DEFAULT_ADMIN_PERMISSIONS: SidebarPermissions = {
  canDashboard: true,
  canUsers: true,
  canTeams: true,
  canRoles: true,
  canBranches: true,
  canAssets: true,
  canTasks: true,
  canAuditTrail: true,
  canBackend: false,
  canAttendance: true,
  canRatios: true,
  canLeaves: true,
  canSettings: true,
  userName: 'Admin',
};

function readAdminPermissions(): SidebarPermissions {
  if (typeof window === 'undefined') {
    return DEFAULT_ADMIN_PERMISSIONS;
  }

  const w = window as any;
  const session = typeof w.getSession === 'function' ? w.getSession() : null;
  const userName =
    (session && session.userName) ||
    sessionStorage.getItem('userName') ||
    localStorage.getItem('userName') ||
    'Admin';
  const userId =
    (session && session.userId) ||
    sessionStorage.getItem('userId') ||
    localStorage.getItem('userId') ||
    '';
  const userRole =
    (session && session.userRole) ||
    sessionStorage.getItem('userRole') ||
    localStorage.getItem('userRole') ||
    '';

  const cleanRole = String(userRole)
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
  const myTier =
    typeof w.getRoleTier === 'function' ? w.getRoleTier(userRole) : 1;
  const isSuperAdmin =
    String(userId).trim().toUpperCase() === 'EMP001' ||
    cleanRole === 'superadmin' ||
    myTier === 1;
  const isAdmin =
    isSuperAdmin ||
    cleanRole === 'admin' ||
    cleanRole === 'administrator' ||
    myTier <= 2;

  const hasPerm = (key: string) =>
    typeof w.hasPermission === 'function' ? Boolean(w.hasPermission(key)) : true;

  return {
    canDashboard: hasPerm('dashboard'),
    canUsers: hasPerm('user_management'),
    canTeams:
      isSuperAdmin ||
      isAdmin ||
      hasPerm('team_management') ||
      hasPerm('user_management'),
    canRoles: hasPerm('system_configuration'),
    canBranches: hasPerm('branches_classes'),
    canAssets: hasPerm('asset_management'),
    canTasks:
      typeof w.hasPermission === 'function'
        ? Boolean(w.hasPermission('task_management') || isSuperAdmin || isAdmin || myTier <= 7)
        : true,
    canAuditTrail:
      isSuperAdmin ||
      isAdmin ||
      (typeof w.hasPermission === 'function' && Boolean(w.hasPermission('audit_trail'))),
    canBackend: isSuperAdmin || (typeof w.hasPermission === 'function' && Boolean(w.hasPermission('backend_config'))),
    canAttendance: hasPerm('attendance_logs'),
    canRatios: hasPerm('attendance_ratios'),
    canLeaves: hasPerm('leave_applications'),
    canSettings: hasPerm('settings'),
    userName,
  };
}

function closeMobileSidebarIfOpen() {
  if (typeof document === 'undefined') return;
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  const hamburger = document.getElementById('hamburgerBtn');
  if (sidebar && sidebar.classList.contains('open')) {
    sidebar.classList.remove('open');
  }
  if (overlay && overlay.classList.contains('active')) {
    overlay.classList.remove('active');
  }
  if (hamburger && hamburger.classList.contains('active')) {
    hamburger.classList.remove('active');
  }
}

function toggleMobileSidebar() {
  if (typeof document === 'undefined') return;
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  const hamburger = document.getElementById('hamburgerBtn');
  if (!sidebar) return;
  const willOpen = !sidebar.classList.contains('open');
  sidebar.classList.toggle('open', willOpen);
  if (overlay) overlay.classList.toggle('active', willOpen);
  if (hamburger) hamburger.classList.toggle('active', willOpen);
}

export function AdminSidebar({
  perms,
  pageKey,
  search,
  onLogout,
  isExpanded,
  isPinned,
  onHoverChange,
  onTogglePin,
}: {
  perms: SidebarPermissions;
  pageKey: string;
  search: string;
  onLogout: () => void;
  isExpanded: boolean;
  isPinned: boolean;
  onHoverChange: (hovered: boolean) => void;
  onTogglePin: () => void;
}) {
  const isMgmtRoute = isManagementRoute(pageKey);
  const [mgmtOpen, setMgmtOpen] = useState<boolean>(true);

  useEffect(() => {
    if (isMgmtRoute) {
      setMgmtOpen(true);
    }
  }, [isMgmtRoute]);

  const hasAnyManagement =
    perms.canUsers ||
    perms.canTeams ||
    perms.canRoles ||
    perms.canBranches ||
    perms.canAssets ||
    perms.canTasks ||
    perms.canAuditTrail ||
    perms.canBackend;

  const hasAdminSection =
    hasAnyManagement ||
    perms.canAttendance ||
    perms.canRatios ||
    perms.canLeaves ||
    perms.canSettings;

  const isReviewLeaves = pageKey === 'leaves' && search.includes('tab=review');
  const isAllAttendance = pageKey === 'attendance' && search.includes('tab=all');
  const isMyAttendanceActive = pageKey === 'attendance' && !isAllAttendance;
  const isMyLeavesActive = pageKey === 'leaves' && !isReviewLeaves;

  return (
    <aside
      className={`sidebar ios-fluid-sidebar${isExpanded ? ' is-expanded' : ''}${isPinned ? ' is-pinned' : ''}`}
      id="sidebar"
      onMouseEnter={() => {
        if (typeof window !== 'undefined' && window.innerWidth > 768) {
          onHoverChange(true);
        }
      }}
      onMouseLeave={() => {
        if (typeof window !== 'undefined' && window.innerWidth > 768) {
          onHoverChange(false);
        }
      }}
    >
      <div className="sidebar-brand">
        <div className="sidebar-brand-orb" title="Techythrone Academy">
          <img src="/assets/logo-mark.png?v=1.0" alt="Techythrone Academy" />
        </div>
        <div className="sidebar-brand-title">
          <span className="brand-main">Techythrone</span>
          <span className="brand-sub">Academy Portal</span>
        </div>
        <button
          type="button"
          className="sidebar-collapse-btn"
          onClick={(e) => {
            e.stopPropagation();
            onTogglePin();
          }}
          title={isPinned ? 'Auto-collapse sidebar' : 'Pin sidebar open'}
          aria-label="Toggle sidebar pin"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="15 18 9 12 15 6"></polyline>
          </svg>
        </button>
      </div>

      <nav className="sidebar-nav">
        <div className="nav-label">Main Menu</div>

        <NavLink
          to="/admin/dashboard"
          onClick={closeMobileSidebarIfOpen}
          title="Dashboard"
          className={({ isActive }) =>
            `nav-item${isActive || pageKey === 'dashboard' ? ' active' : ''}`
          }
        >
          <span className="nav-icon-wrap">
            <svg
              className="nav-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
              <polyline points="9 22 9 12 15 12 15 22"></polyline>
            </svg>
          </span>
          <span className="nav-item-text">Dashboard</span>
        </NavLink>

        <NavLink
          to="/admin/attendance?tab=my"
          onClick={closeMobileSidebarIfOpen}
          title="My Attendance"
          className={() => `nav-item${isMyAttendanceActive ? ' active' : ''}`}
        >
          <span className="nav-icon-wrap">
            <svg
              className="nav-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
              <line x1="16" y1="2" x2="16" y2="6"></line>
              <line x1="8" y1="2" x2="8" y2="6"></line>
              <line x1="3" y1="10" x2="21" y2="10"></line>
            </svg>
          </span>
          <span className="nav-item-text">My Attendance</span>
        </NavLink>

        <NavLink
          to="/admin/calendar"
          onClick={closeMobileSidebarIfOpen}
          title="Company Calendar"
          className={({ isActive }) =>
            `nav-item${isActive || pageKey === 'calendar' ? ' active' : ''}`
          }
        >
          <span className="nav-icon-wrap">
            <svg
              className="nav-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
              <line x1="16" y1="2" x2="16" y2="6"></line>
              <line x1="8" y1="2" x2="8" y2="6"></line>
              <line x1="3" y1="10" x2="21" y2="10"></line>
              <path d="M8 14h.01"></path>
              <path d="M12 14h.01"></path>
              <path d="M16 14h.01"></path>
              <path d="M8 18h.01"></path>
              <path d="M12 18h.01"></path>
            </svg>
          </span>
          <span className="nav-item-text">Calendar</span>
        </NavLink>

        <NavLink
          to="/admin/leaves?tab=my"
          onClick={closeMobileSidebarIfOpen}
          title="Leave Requests"
          className={() => `nav-item${isMyLeavesActive ? ' active' : ''}`}
        >
          <span className="nav-icon-wrap">
            <svg
              className="nav-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
              <line x1="16" y1="13" x2="8" y2="13"></line>
              <line x1="16" y1="17" x2="8" y2="17"></line>
              <polyline points="10 9 9 9 8 9"></polyline>
            </svg>
          </span>
          <span className="nav-item-text">Leave Requests</span>
        </NavLink>

        <NavLink
          to="/admin/profile"
          onClick={closeMobileSidebarIfOpen}
          title="My Profile"
          className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
        >
          <span className="nav-icon-wrap">
            <svg
              className="nav-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
              <circle cx="12" cy="7" r="4"></circle>
            </svg>
          </span>
          <span className="nav-item-text">My Profile</span>
        </NavLink>

        {hasAdminSection && (
          <>
            <div className="nav-label" style={{ marginTop: '0.85rem' }}>
              Administration
            </div>

            {hasAnyManagement && (
              <div
                className={`nav-group${mgmtOpen ? ' open' : ''}`}
                id="managementGroup"
              >
                <div
                  className={`nav-group-toggle${isMgmtRoute ? ' is-group-active' : ''}`}
                  onClick={() => setMgmtOpen((prev) => !prev)}
                  title="Management"
                >
                  <span className="nav-icon-wrap">
                    <svg
                      className="nav-icon"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                      <circle cx="9" cy="7" r="4"></circle>
                      <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                      <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                    </svg>
                  </span>
                  <span className="nav-label-text nav-item-text">Management</span>
                  <svg
                    className="nav-group-arrow"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <polyline points="9 18 15 12 9 6"></polyline>
                  </svg>
                </div>

                <div className="nav-group-items">
                  {perms.canUsers && (
                    <NavLink
                      to="/admin/users"
                      onClick={closeMobileSidebarIfOpen}
                      title="Users"
                      className={({ isActive }) =>
                        `nav-sub-item${isActive || pageKey === 'users' ? ' active' : ''}`
                      }
                    >
                      <span className="nav-icon-wrap">
                        <svg
                          className="nav-icon"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                          <circle cx="12" cy="7" r="4"></circle>
                        </svg>
                      </span>
                      <span className="nav-item-text">Users</span>
                    </NavLink>
                  )}

                  {perms.canTeams && (
                    <NavLink
                      to="/admin/teams"
                      onClick={closeMobileSidebarIfOpen}
                      title="Teams"
                      className={({ isActive }) =>
                        `nav-sub-item${isActive || pageKey === 'teams' ? ' active' : ''}`
                      }
                    >
                      <span className="nav-icon-wrap">
                        <svg
                          className="nav-icon"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                          <circle cx="9" cy="7" r="4"></circle>
                          <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                          <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                        </svg>
                      </span>
                      <span className="nav-item-text">Teams</span>
                    </NavLink>
                  )}

                  {perms.canRoles && (
                    <NavLink
                      to="/admin/roles"
                      onClick={closeMobileSidebarIfOpen}
                      title="Roles"
                      className={({ isActive }) =>
                        `nav-sub-item${isActive ? ' active' : ''}`
                      }
                    >
                      <span className="nav-icon-wrap">
                        <svg
                          className="nav-icon"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                        </svg>
                      </span>
                      <span className="nav-item-text">Roles</span>
                    </NavLink>
                  )}

                  {perms.canBranches && (
                    <NavLink
                      to="/admin/branches"
                      onClick={closeMobileSidebarIfOpen}
                      title="Branches"
                      className={({ isActive }) =>
                        `nav-sub-item${isActive ? ' active' : ''}`
                      }
                    >
                      <span className="nav-icon-wrap">
                        <svg
                          className="nav-icon"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <line x1="6" y1="3" x2="6" y2="15"></line>
                          <circle cx="18" cy="6" r="3"></circle>
                          <circle cx="6" cy="18" r="3"></circle>
                          <path d="M18 9a9 9 0 0 1-9 9"></path>
                        </svg>
                      </span>
                      <span className="nav-item-text">Branches</span>
                    </NavLink>
                  )}

                  {perms.canAssets && (
                    <NavLink
                      to="/admin/assets"
                      onClick={closeMobileSidebarIfOpen}
                      title="Assets"
                      className={({ isActive }) =>
                        `nav-sub-item${isActive ? ' active' : ''}`
                      }
                    >
                      <span className="nav-icon-wrap">
                        <svg
                          className="nav-icon"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                          <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                          <line x1="12" y1="22.08" x2="12" y2="12"></line>
                        </svg>
                      </span>
                      <span className="nav-item-text">Assets</span>
                    </NavLink>
                  )}

                  {perms.canTasks && (
                    <NavLink
                      to="/admin/tasks"
                      onClick={closeMobileSidebarIfOpen}
                      title="Tasks"
                      className={({ isActive }) =>
                        `nav-sub-item${isActive ? ' active' : ''}`
                      }
                    >
                      <span className="nav-icon-wrap">
                        <svg
                          className="nav-icon"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path d="M9 11l3 3L22 4"></path>
                          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
                        </svg>
                      </span>
                      <span className="nav-item-text">Tasks</span>
                    </NavLink>
                  )}

                  {perms.canAuditTrail && (
                    <NavLink
                      to="/admin/audit-trail"
                      onClick={closeMobileSidebarIfOpen}
                      title="Audit Trail"
                      className={({ isActive }) =>
                        `nav-sub-item${isActive || pageKey === 'audit-trail' ? ' active' : ''}`
                      }
                    >
                      <span className="nav-icon-wrap">
                        <svg
                          className="nav-icon"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path>
                          <path d="M3 3v5h5"></path>
                          <path d="M12 7v5l4 2"></path>
                        </svg>
                      </span>
                      <span className="nav-item-text">Audit Trail</span>
                    </NavLink>
                  )}

                  {perms.canBackend && (
                    <NavLink
                      to="/admin/backend"
                      onClick={closeMobileSidebarIfOpen}
                      title="Backend Config"
                      className={({ isActive }) =>
                        `nav-sub-item${isActive ? ' active' : ''}`
                      }
                    >
                      <span className="nav-icon-wrap">
                        <svg
                          className="nav-icon"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <ellipse cx="12" cy="5" rx="9" ry="3"></ellipse>
                          <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path>
                          <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path>
                        </svg>
                      </span>
                      <span className="nav-item-text">Backend Config</span>
                    </NavLink>
                  )}
                </div>
              </div>
            )}

            {perms.canAttendance && (
              <NavLink
                to="/admin/attendance?tab=all"
                onClick={closeMobileSidebarIfOpen}
                title="Attendance Logs"
                className={() => `nav-item${isAllAttendance ? ' active' : ''}`}
              >
                <span className="nav-icon-wrap">
                  <svg
                    className="nav-icon"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                    <line x1="16" y1="2" x2="16" y2="6"></line>
                    <line x1="8" y1="2" x2="8" y2="6"></line>
                    <line x1="3" y1="10" x2="21" y2="10"></line>
                  </svg>
                </span>
                <span className="nav-item-text">Attendance Logs</span>
              </NavLink>
            )}

            {perms.canRatios && (
              <NavLink
                to="/admin/ratios"
                onClick={closeMobileSidebarIfOpen}
                title="Attendance Ratios"
                className={({ isActive }) =>
                  `nav-item${isActive ? ' active' : ''}`
                }
              >
                <span className="nav-icon-wrap">
                  <svg
                    className="nav-icon"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <line x1="18" y1="20" x2="18" y2="10"></line>
                    <line x1="12" y1="20" x2="12" y2="4"></line>
                    <line x1="6" y1="20" x2="6" y2="14"></line>
                  </svg>
                </span>
                <span className="nav-item-text">Attendance Ratios</span>
              </NavLink>
            )}

            {perms.canLeaves && (
              <NavLink
                to="/admin/leaves?tab=review"
                onClick={closeMobileSidebarIfOpen}
                title="Review Leave Applications"
                className={() => `nav-item${isReviewLeaves ? ' active' : ''}`}
              >
                <span className="nav-icon-wrap">
                  <svg
                    className="nav-icon"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                    <polyline points="14 2 14 8 20 8"></polyline>
                    <line x1="16" y1="13" x2="8" y2="13"></line>
                    <line x1="16" y1="17" x2="8" y2="17"></line>
                  </svg>
                </span>
                <span className="nav-item-text">Review Leave Applications</span>
              </NavLink>
            )}

            {perms.canSettings && (
              <NavLink
                to="/admin/settings"
                onClick={closeMobileSidebarIfOpen}
                title="Company Settings"
                className={({ isActive }) =>
                  `nav-item${isActive ? ' active' : ''}`
                }
              >
                <span className="nav-icon-wrap">
                  <svg
                    className="nav-icon"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <circle cx="12" cy="12" r="3"></circle>
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
                  </svg>
                </span>
                <span className="nav-item-text">Company Settings</span>
              </NavLink>
            )}
          </>
        )}
      </nav>

      <div className="sidebar-footer">
        <a
          href="#logout"
          className="nav-item logout-item"
          title="Sign Out"
          onClick={(e) => {
            e.preventDefault();
            onLogout();
          }}
        >
          <span className="nav-icon-wrap">
            <svg
              className="nav-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
              <polyline points="16 17 21 12 16 7"></polyline>
              <line x1="21" y1="12" x2="9" y2="12"></line>
            </svg>
          </span>
          <span className="nav-item-text">Sign Out</span>
        </a>
      </div>
    </aside>
  );
}

export function AdminHeader({
  userName,
}: {
  userName: string;
}) {
  return (
    <header className="header">
      <div className="header-left">
        <button
          type="button"
          className="hamburger"
          id="hamburgerBtn"
          onClick={toggleMobileSidebar}
          aria-label="Toggle Navigation"
        >
          <span></span>
          <span></span>
          <span></span>
        </button>
        <Link to="/admin/dashboard" className="mobile-header-brand" onClick={closeMobileSidebarIfOpen}>
          <span className="mobile-header-brand-orb">
            <img src="/assets/logo-mark.png?v=1.0" alt="Techythrone Academy" />
          </span>
          <span className="mobile-header-brand-text">Techythrone</span>
        </Link>
      </div>
      <div className="header-right">
        <Link to="/admin/profile" className="user-greeting header-user-profile-link" title="My Profile">
          <svg
            className="header-user-avatar-icon"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.75" />
            <circle cx="12" cy="9.3" r="3.3" fill="currentColor" />
            <path
              d="M5.65 19.72C6.7 16.4 9.1 14.6 12 14.6C14.9 14.6 17.3 16.4 18.35 19.72A10 10 0 0 1 5.65 19.72Z"
              fill="currentColor"
            />
          </svg>
          <strong id="headerUserName">{userName}</strong>
        </Link>
      </div>
    </header>
  );
}

export default function AdminLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const pageKey = getAdminPageKeyFromPath(location.pathname);

  const [perms, setPerms] = useState<SidebarPermissions>(
    DEFAULT_ADMIN_PERMISSIONS
  );
  const [isHovered, setIsHovered] = useState(false);
  const [isPinned, setIsPinned] = useState(false);

  const isExpanded = isHovered || isPinned;

  const refreshSidebarState = useCallback(() => {
    setPerms(readAdminPermissions());
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const w = window as any;
    w.__REACT_ROUTER_SIDEBAR_ACTIVE__ = true;
    w.__refreshReactSidebar = refreshSidebarState;

    ensureScriptsLoaded(CORE_ADMIN_SCRIPTS)
      .then(() => {
        refreshSidebarState();
      })
      .catch(() => {});

    const onStorageOrRolesUpdate = () => {
      refreshSidebarState();
    };
    window.addEventListener('storage', onStorageOrRolesUpdate);
    window.addEventListener('techy_roles_updated', onStorageOrRolesUpdate);

    return () => {
      window.removeEventListener('storage', onStorageOrRolesUpdate);
      window.removeEventListener('techy_roles_updated', onStorageOrRolesUpdate);
    };
  }, [refreshSidebarState]);

  // Re-evaluate permissions and enforce page access whenever route changes
  useEffect(() => {
    refreshSidebarState();
    if (typeof window !== 'undefined') {
      const w = window as any;
      if (typeof w.enforcePagePermission === 'function') {
        w.enforcePagePermission(pageKey);
      }
    }
  }, [location.pathname, location.search, pageKey, refreshSidebarState]);

  const handleLogout = useCallback(async () => {
    const w = window as any;
    if (typeof w.logout === 'function') {
      await w.logout();
    } else {
      if (typeof w.clearSession === 'function') {
        w.clearSession();
      }
      navigate('/');
    }
  }, [navigate]);

  return (
    <div className={`app-layout ios-app-layout${isExpanded ? ' sidebar-expanded' : ' sidebar-collapsed'}`}>
      <div
        className="sidebar-overlay"
        id="sidebarOverlay"
        onClick={closeMobileSidebarIfOpen}
      ></div>
      <AdminSidebar
        perms={perms}
        pageKey={pageKey}
        search={location.search}
        onLogout={handleLogout}
        isExpanded={isExpanded}
        isPinned={isPinned}
        onHoverChange={setIsHovered}
        onTogglePin={() => setIsPinned((prev) => !prev)}
      />
      <AdminHeader userName={perms.userName} />
      <main className="main-content">
        <Outlet />
      </main>
    </div>
  );
}
