'use client';

import React, { useEffect, useState } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { normalizeLegacyRoute } from '@/lib/routeUtils';
import AdminLayout from '@/components/AdminLayout';
import StudentLayout from '@/components/StudentLayout';
import FormInputGuard from '@/components/FormInputGuard';

// Existing Page Components (no duplicate page components created)
import LoginPage from '@/app/page';
import AdminDashboardPage from '@/app/admin/dashboard/page';
import AdminAttendancePage from '@/app/admin/attendance/page';
import AdminCalendarPage from '@/app/admin/calendar/page';
import AdminLeavesPage from '@/app/admin/leaves/page';
import AdminProfilePage from '@/app/admin/profile/page';
import AdminUsersPage from '@/app/admin/users/page';
import AdminTeamsPage from '@/app/admin/teams/page';
import AdminRolesPage from '@/app/admin/roles/page';
import AdminBranchesPage from '@/app/admin/branches/page';
import AdminAssetsPage from '@/app/admin/assets/page';
import AdminTasksPage from '@/app/admin/tasks/page';
import AdminAuditTrailPage from '@/app/admin/audit-trail/page';
import AdminBackendPage from '@/app/admin/backend/page';
import AdminRatiosPage from '@/app/admin/ratios/page';
import AdminSettingsPage from '@/app/admin/settings/page';

import StudentDashboardPage from '@/app/student/dashboard/page';
import StudentAttendancePage from '@/app/student/attendance/page';
import StudentCalendarPage from '@/app/student/calendar/page';
import StudentTasksPage from '@/app/student/tasks/page';
import StudentLeavePage from '@/app/student/leave/page';
import StudentProfilePage from '@/app/student/profile/page';

function RouterNavigationBridge() {
  const navigate = useNavigate();
  const location = useLocation();

  // Normalize any direct .html URL in browser address bar without a page reload
  useEffect(() => {
    if (location.pathname.endsWith('.html')) {
      const cleanTarget = normalizeLegacyRoute(
        location.pathname + location.search + location.hash,
        location.pathname
      );
      if (cleanTarget !== location.pathname + location.search + location.hash) {
        navigate(cleanTarget, { replace: true });
      }
    }
  }, [location.pathname, location.search, location.hash, navigate]);

  // Expose useNavigate bridge globally for legacy scripts (/public/js/*.js)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const w = window as any;

    w.__reactRouterNavigate = (
      rawTarget: string,
      options?: { replace?: boolean }
    ) => {
      const normalized = normalizeLegacyRoute(
        rawTarget,
        window.location.pathname
      );
      const currentFull =
        window.location.pathname + window.location.search + window.location.hash;
      if (normalized === currentFull && options?.replace) {
        return;
      }
      navigate(normalized, options);
    };

    // Delegated click handler for any dynamic <a href="...html"> injected via innerHTML in legacy JS
    const handleDocumentClick = (e: MouseEvent) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      const anchor = target?.closest?.('a') as HTMLAnchorElement | null;
      if (!anchor) return;

      const rawHref = anchor.getAttribute('href');
      if (
        !rawHref ||
        rawHref.startsWith('#') ||
        rawHref.startsWith('javascript:') ||
        rawHref.startsWith('mailto:') ||
        rawHref.startsWith('tel:') ||
        rawHref.startsWith('data:') ||
        anchor.target === '_blank' ||
        anchor.hasAttribute('download')
      ) {
        return;
      }

      // Check if it's an external URL
      if (/^https?:\/\//i.test(rawHref)) {
        try {
          const url = new URL(rawHref);
          if (url.origin !== window.location.origin) {
            return;
          }
        } catch {
          return;
        }
      }

      e.preventDefault();
      const normalized = normalizeLegacyRoute(rawHref, window.location.pathname);
      navigate(normalized);
    };

    document.addEventListener('click', handleDocumentClick);
    return () => {
      document.removeEventListener('click', handleDocumentClick);
    };
  }, [navigate]);

  return null;
}

export default function AppRouter() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return null;
  }

  return (
    <BrowserRouter>
      <FormInputGuard />
      <RouterNavigationBridge />
      <Routes>
        {/* Login Route */}
        <Route path="/" element={<LoginPage />} />
        <Route path="/index.html" element={<Navigate to="/" replace />} />

        {/* Persistent Admin Layout Shell (Sidebar + Header stay mounted while Outlet switches) */}
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="dashboard" element={<AdminDashboardPage />} />
          <Route path="attendance" element={<AdminAttendancePage />} />
          <Route path="calendar" element={<AdminCalendarPage />} />
          <Route path="leaves" element={<AdminLeavesPage />} />
          <Route path="profile" element={<AdminProfilePage />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="teams" element={<AdminTeamsPage />} />
          <Route path="employees" element={<AdminUsersPage />} />
          <Route path="departments" element={<AdminUsersPage />} />
          <Route path="roles" element={<AdminRolesPage />} />
          <Route path="branches" element={<AdminBranchesPage />} />
          <Route path="assets" element={<AdminAssetsPage />} />
          <Route path="tasks" element={<AdminTasksPage />} />
          <Route path="audit-trail" element={<AdminAuditTrailPage />} />
          <Route path="backend" element={<AdminBackendPage />} />
          <Route path="ratios" element={<AdminRatiosPage />} />
          <Route path="settings" element={<AdminSettingsPage />} />
        </Route>

        {/* Persistent Student Layout Shell (Sidebar + Header stay mounted while Outlet switches) */}
        <Route path="/student" element={<StudentLayout />}>
          <Route index element={<Navigate to="/student/dashboard" replace />} />
          <Route path="dashboard" element={<StudentDashboardPage />} />
          <Route path="attendance" element={<StudentAttendancePage />} />
          <Route path="calendar" element={<StudentCalendarPage />} />
          <Route path="tasks" element={<StudentTasksPage />} />
          <Route path="leave" element={<StudentLeavePage />} />
          <Route path="leaves" element={<Navigate to="/student/leave" replace />} />
          <Route path="profile" element={<StudentProfilePage />} />
        </Route>

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
