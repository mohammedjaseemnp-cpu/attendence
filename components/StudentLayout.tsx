'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { ensureScriptsLoaded } from '@/components/ScriptRunner';

const CORE_STUDENT_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/rbac.js',
  '/js/camera.js',
  '/js/location.js',
  '/js/student.js',
];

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

export function StudentSidebar({
  onLogout,
  isExpanded,
  isPinned,
  onHoverChange,
  onTogglePin,
}: {
  onLogout: () => void;
  isExpanded: boolean;
  isPinned: boolean;
  onHoverChange: (hovered: boolean) => void;
  onTogglePin: () => void;
}) {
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
          <span className="brand-sub">Employee Portal</span>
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
          to="/student/dashboard"
          onClick={closeMobileSidebarIfOpen}
          title="Dashboard"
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
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
              <polyline points="9 22 9 12 15 12 15 22"></polyline>
            </svg>
          </span>
          <span className="nav-item-text">Dashboard</span>
        </NavLink>

        <NavLink
          to="/student/attendance"
          onClick={closeMobileSidebarIfOpen}
          title="My Attendance"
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
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
              <line x1="16" y1="2" x2="16" y2="6"></line>
              <line x1="8" y1="2" x2="8" y2="6"></line>
              <line x1="3" y1="10" x2="21" y2="10"></line>
            </svg>
          </span>
          <span className="nav-item-text">My Attendance</span>
        </NavLink>

        <NavLink
          to="/student/calendar"
          onClick={closeMobileSidebarIfOpen}
          title="Company Calendar"
          className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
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
          to="/student/tasks"
          onClick={closeMobileSidebarIfOpen}
          title="My Tasks"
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
              <path d="M9 11l3 3L22 4"></path>
              <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
            </svg>
          </span>
          <span className="nav-item-text">My Tasks</span>
        </NavLink>

        <NavLink
          to="/student/leave"
          onClick={closeMobileSidebarIfOpen}
          title="Leave Requests"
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
          to="/student/profile"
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

export function StudentHeader({
  userName,
  showAdminSwitch,
}: {
  userName: string;
  showAdminSwitch: boolean;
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
        <Link to="/student/dashboard" className="mobile-header-brand" onClick={closeMobileSidebarIfOpen}>
          <span className="mobile-header-brand-orb">
            <img src="/assets/logo-mark.png?v=1.0" alt="Techythrone Academy" />
          </span>
          <span className="mobile-header-brand-text">Techythrone</span>
        </Link>
      </div>
      <div className="header-right">
        {showAdminSwitch && (
          <Link
            to="/admin/dashboard"
            id="adminSwitchBtn"
            className="btn btn-primary btn-sm"
            style={{ marginRight: '12px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Shield size={15} strokeWidth={2.2} aria-hidden="true" />
            Switch to Admin Dashboard
          </Link>
        )}
        <Link to="/student/profile" className="user-greeting header-user-profile-link" title="My Profile">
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

export default function StudentLayout() {
  const location = useLocation();
  const navigate = useNavigate();

  const [userName, setUserName] = useState('Student');
  const [showAdminSwitch, setShowAdminSwitch] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isPinned, setIsPinned] = useState(false);

  const isExpanded = isHovered || isPinned;

  const syncUserInfo = useCallback(() => {
    if (typeof window === 'undefined') return;
    const w = window as any;
    const session = typeof w.getSession === 'function' ? w.getSession() : null;
    const name =
      (session && session.userName) ||
      sessionStorage.getItem('userName') ||
      localStorage.getItem('userName') ||
      'Student';
    const role =
      (session && session.userRole) ||
      sessionStorage.getItem('userRole') ||
      localStorage.getItem('userRole') ||
      '';
    setUserName(name);
    if (typeof w.isAdminRole === 'function') {
      setShowAdminSwitch(Boolean(w.isAdminRole(role)));
    }
  }, []);

  useEffect(() => {
    ensureScriptsLoaded(CORE_STUDENT_SCRIPTS)
      .then(() => {
        syncUserInfo();
      })
      .catch(() => {});
  }, [syncUserInfo]);

  useEffect(() => {
    syncUserInfo();
  }, [location.pathname, syncUserInfo]);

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
      <StudentSidebar
        onLogout={handleLogout}
        isExpanded={isExpanded}
        isPinned={isPinned}
        onHoverChange={setIsHovered}
        onTogglePin={() => setIsPinned((prev) => !prev)}
      />
      <StudentHeader
        userName={userName}
        showAdminSwitch={showAdminSwitch}
      />
      <main className="main-content">
        <Outlet />
      </main>
    </div>
  );
}
