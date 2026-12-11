/**
 * ============================================================
 * Route Normalization & Layout Title Helpers (lib/routeUtils.ts)
 * ============================================================
 * Pure utilities used by React Router DOM layout shells,
 * legacy script navigation bridges, and unit tests.
 */

export type AdminPageKey =
  | 'dashboard'
  | 'attendance'
  | 'calendar'
  | 'leaves'
  | 'profile'
  | 'users'
  | 'teams'
  | 'roles'
  | 'branches'
  | 'assets'
  | 'tasks'
  | 'audit-trail'
  | 'backend'
  | 'ratios'
  | 'settings';

const MANAGEMENT_PAGES: ReadonlySet<string> = new Set([
  'users',
  'teams',
  'roles',
  'branches',
  'assets',
  'tasks',
  'audit-trail',
  'backend',
]);

export function isManagementRoute(pageKey: string): boolean {
  return MANAGEMENT_PAGES.has(pageKey);
}

/**
 * Normalize any legacy relative or `.html` URL into a canonical React Router path.
 * Examples:
 * - "../index.html" -> "/"
 * - "index.html" -> "/"
 * - "dashboard.html" (from /admin/*) -> "/admin/dashboard"
 * - "attendance.html?tab=my" (from /admin/*) -> "/admin/attendance?tab=my"
 * - "../student/dashboard.html" -> "/student/dashboard"
 * - "../admin/dashboard.html" -> "/admin/dashboard"
 * - "employees.html" / "departments.html" -> "/admin/users"
 */
export function normalizeLegacyRoute(
  rawHref: string,
  currentPathname: string = '/admin/dashboard'
): string {
  if (!rawHref) return '/';
  const trimmed = String(rawHref).trim();
  if (!trimmed || trimmed === '#') return trimmed;

  // Separate query string and hash
  let pathPart = trimmed;
  let queryAndHash = '';
  const qIdx = trimmed.indexOf('?');
  const hIdx = trimmed.indexOf('#');
  const splitIdx =
    qIdx !== -1 && hIdx !== -1
      ? Math.min(qIdx, hIdx)
      : qIdx !== -1
      ? qIdx
      : hIdx;

  if (splitIdx !== -1) {
    pathPart = trimmed.slice(0, splitIdx);
    queryAndHash = trimmed.slice(splitIdx);
  }

  // Strip protocol/origin if same-origin full URL was passed
  try {
    if (/^https?:\/\//i.test(pathPart)) {
      const parsed = new URL(trimmed);
      pathPart = parsed.pathname;
      queryAndHash = (parsed.search || '') + (parsed.hash || '');
    }
  } catch {
    // ignore invalid URL
  }

  // Resolve relative prefixes
  let normalized = pathPart.replace(/\\/g, '/');

  if (
    normalized === 'index.html' ||
    normalized === '/index.html' ||
    normalized === '../index.html' ||
    normalized === './index.html' ||
    normalized === '/'
  ) {
    return '/' + queryAndHash;
  }

  // Handle "../admin/..." or "../student/..."
  if (normalized.startsWith('../admin/')) {
    normalized = '/admin/' + normalized.slice('../admin/'.length);
  } else if (normalized.startsWith('../student/')) {
    normalized = '/student/' + normalized.slice('../student/'.length);
  } else if (normalized.startsWith('./')) {
    normalized = normalized.slice(2);
  }

  // If still a relative path (e.g. "users.html" or "attendance.html"), resolve against current section
  if (!normalized.startsWith('/')) {
    const isStudentContext = currentPathname.startsWith('/student');
    const basePrefix = isStudentContext ? '/student/' : '/admin/';
    normalized = basePrefix + normalized;
  }

  // Strip trailing .html
  if (normalized.endsWith('.html')) {
    normalized = normalized.slice(0, -5);
  }

  // Alias legacy employee/department pages to /admin/users
  if (
    normalized === '/admin/employees' ||
    normalized === '/admin/departments'
  ) {
    normalized = '/admin/users';
  }

  return normalized + queryAndHash;
}

export function getAdminPageKeyFromPath(pathname: string): AdminPageKey {
  const clean = normalizeLegacyRoute(pathname, '/admin/dashboard').split('?')[0];
  const segment = clean.replace(/^\/admin\/?/, '').split('/')[0] || 'dashboard';

  switch (segment) {
    case 'attendance':
      return 'attendance';
    case 'calendar':
      return 'calendar';
    case 'leaves':
      return 'leaves';
    case 'profile':
      return 'profile';
    case 'users':
    case 'employees':
    case 'departments':
      return 'users';
    case 'teams':
      return 'teams';
    case 'roles':
      return 'roles';
    case 'branches':
      return 'branches';
    case 'assets':
      return 'assets';
    case 'tasks':
      return 'tasks';
    case 'audit-trail':
    case 'audit':
      return 'audit-trail';
    case 'backend':
      return 'backend';
    case 'ratios':
      return 'ratios';
    case 'settings':
      return 'settings';
    case 'dashboard':
    default:
      return 'dashboard';
  }
}

export function getAdminPageTitle(pathname: string, search: string = ''): string {
  const key = getAdminPageKeyFromPath(pathname);
  switch (key) {
    case 'dashboard':
      return 'Executive Control Centre';
    case 'attendance':
      return 'Attendance Logs & Proofs';
    case 'calendar':
      return 'Company Calendar';
    case 'leaves':
      return search.includes('tab=review')
        ? 'Review Staff Leave Applications'
        : 'Leave Management';
    case 'profile':
      return 'Personal Profile';
    case 'users':
      return 'User Management';
    case 'teams':
      return 'Team Management';
    case 'roles':
      return 'Role Management';
    case 'branches':
      return 'Branch Management';
    case 'assets':
      return 'Asset Management';
    case 'tasks':
      return 'Employee Task Management & Tracking';
    case 'audit-trail':
      return 'Audit Trail & Activity Logs';
    case 'backend':
      return 'Backend API Configuration';
    case 'ratios':
      return 'Attendance Ratio Analytics';
    case 'settings':
      return 'Account & System Settings';
    default:
      return 'Executive Control Centre';
  }
}

export function getStudentPageTitle(pathname: string): string {
  const clean = normalizeLegacyRoute(pathname, '/student/dashboard').split('?')[0];
  const segment = clean.replace(/^\/student\/?/, '').split('/')[0] || 'dashboard';

  switch (segment) {
    case 'attendance':
      return 'My Attendance History';
    case 'calendar':
      return 'Company Calendar';
    case 'tasks':
      return '🎯 My Assigned Tasks';
    case 'leave':
      return 'Leave Management';
    case 'profile':
      return 'Personal Profile';
    case 'dashboard':
    default:
      return 'Dashboard';
  }
}
