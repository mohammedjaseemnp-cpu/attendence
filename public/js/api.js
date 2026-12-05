/**
 * ============================================================
 * Techythrone Academy — Attendance Management System
 * API Module (api.js) with Local Demo & Google Sheets Sync
 * ============================================================
 */

// ── Secure Multi-Environment API Endpoint ──
const DEFAULT_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxyqfktkAqK3LynXqGNAVWezEGncV0Rnl7upodIJaPxTfWOTdTR6dzWP_7WC4ePDKDh/exec';
const DIRECT_APPS_SCRIPT_URL = DEFAULT_APPS_SCRIPT_URL;

function normalizeAppsScriptUrl(rawValue) {
  if (!rawValue) return null;
  const val = String(rawValue).trim();
  const urlMatch = val.match(/^https:\/\/script\.google\.com\/macros\/s\/([A-Za-z0-9_-]{20,})\/exec\/?$/);
  if (urlMatch) {
    const depId = urlMatch[1];
    return { url: `https://script.google.com/macros/s/${depId}/exec`, deploymentId: depId };
  }
  const idMatch = val.match(/^([A-Za-z0-9_-]{20,})$/);
  if (idMatch) {
    const depId = idMatch[1];
    return { url: `https://script.google.com/macros/s/${depId}/exec`, deploymentId: depId };
  }
  return null;
}

function getActiveDirectUrl() {
  try {
    if (typeof localStorage !== 'undefined') {
      const custom = localStorage.getItem('techy_custom_backend_url');
      const norm = normalizeAppsScriptUrl(custom);
      if (norm) return norm.url;
    }
  } catch (_) {}
  return DEFAULT_APPS_SCRIPT_URL;
}

const API_URL = (function() {
  if (typeof window !== 'undefined' && window.location) {
    // 1. Direct file:// protocol
    if (window.location.protocol === 'file:') {
      return getActiveDirectUrl();
    }
    // 2. Running on alternate port like Live Server (e.g. 5500)
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
      if (window.location.port && window.location.port !== '8000' && window.location.port !== '3000') {
        return 'http://localhost:8000/api';
      }
    }
  }
  return '/api';
})();

// ── HTML Escaping Utility (Globally available for all pages) ──
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
if (typeof window !== 'undefined') {
  window.escapeHtml = escapeHtml;
}

// ── Hierarchy Tier Definitions (Tier 1 is highest, Tier 8 is lowest) ──
const ROLE_TIERS = {
  superadmin: 1,
  admin: 2,
  teamhead: 3,
  teammanager: 4,
  branchhead: 5,
  teamlead: 6,
  instructor: 7,
  trainee: 8
};

function getRoleTier(role) {
  if (!role) return 99;
  const clean = String(role).toLowerCase().replace(/[\s_-]+/g, '');
  if (clean === 'student') return 8;

  // Check dynamically registered roles first
  try {
    const stored = (typeof allRolesList !== 'undefined' && Array.isArray(allRolesList) && allRolesList.length > 0)
      ? allRolesList
      : JSON.parse(localStorage.getItem('techy_roles') || '[]');
    const match = stored.find(r => (r.roleId || '').toLowerCase() === clean);
    if (match && match.hierarchy) return Number(match.hierarchy);
  } catch (e) { }

  if (ROLE_TIERS[clean] !== undefined) return ROLE_TIERS[clean];
  if (clean.includes('super')) return 1;
  if (clean.includes('manager')) return 4;
  if (clean.includes('branch')) return 5;
  if (clean.includes('head')) return 3;
  if (clean.includes('lead')) return 6;
  if (clean.includes('instruct')) return 7;
  if (clean.includes('admin')) return 2;
  return 8;
}

function cleanRoleId(roleId) {
  if (!roleId) return '';
  const clean = String(roleId).toLowerCase().replace(/[\s_-]+/g, '');
  return (clean === 'student') ? 'trainee' : clean;
}

function getDeletedRoleIds() {
  try {
    const raw = (typeof localStorage !== 'undefined') ? localStorage.getItem('techy_deleted_roles') : null;
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.map(x => cleanRoleId(x)).filter(Boolean) : [];
  } catch (e) {
    return [];
  }
}

function markRoleDeletedLocally(roleId) {
  const cid = cleanRoleId(roleId);
  if (!cid || cid === 'superadmin') return;
  try {
    const current = getDeletedRoleIds();
    if (!current.includes(cid)) {
      current.push(cid);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('techy_deleted_roles', JSON.stringify(current));
      }
    }
  } catch (e) {}
}

function unmarkRoleDeletedLocally(roleId) {
  const cid = cleanRoleId(roleId);
  if (!cid) return;
  try {
    const current = getDeletedRoleIds().filter(x => x !== cid);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('techy_deleted_roles', JSON.stringify(current));
    }
  } catch (e) {}
}

function deduplicateRoles(roles) {
  if (!Array.isArray(roles)) return [];
  const deletedSet = new Set(getDeletedRoleIds());
  const seenClean = new Set();
  const result = [];

  for (const r of roles) {
    if (!r || !r.roleId) continue;
    const cid = cleanRoleId(r.roleId);
    if (!cid) continue;

    // Skip roles that have been explicitly deleted (except superadmin)
    if (cid !== 'superadmin' && deletedSet.has(cid)) continue;

    // Discard any duplicate demo roles (superadmin, teammanager, branchhead, student)
    if (seenClean.has(cid)) continue;

    seenClean.add(cid);
    result.push(r);
  }
  return result;
}

function syncRolePermissionsToLocal(roleId, permissions) {
  try {
    const roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');
    const cleanId = String(roleId || '').toLowerCase().replace(/[\s_-]/g, '');
    let r = roles.find(x => (x.roleId || '').toLowerCase().replace(/[\s_-]/g, '') === cleanId);
    if (r) {
      r.permissions = Array.isArray(permissions) ? [...permissions] : [];
    } else {
      roles.push({
        roleId: roleId,
        roleName: roleId.charAt(0).toUpperCase() + roleId.slice(1),
        hierarchy: getRoleTier(roleId),
        permissions: Array.isArray(permissions) ? [...permissions] : []
      });
    }
    localStorage.setItem('techy_roles', JSON.stringify(roles));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('techy_roles_updated', { detail: { roleId, permissions } }));
    }
  } catch (e) {
    console.warn('Error syncing role permissions locally:', e);
  }
}

// ─────────────────────────────────────────────────────────────
// Demo Local Database (Pre-seeded with Sample Employee & Admin)
// ─────────────────────────────────────────────────────────────
function initDemoDB() {
  if (!localStorage.getItem('techy_db_initialized')) {
    const defaultEmployees = [
      {
        id: 'EMP001',
        name: 'Academy Admin',
        email: 'admin@techythrone.com',
        password: 'admin123',
        department: 'HR & Management',
        phone: '+91 98765 43210',
        role: 'admin',
        joiningDate: '2026-01-10',
        status: 'active'
      },
      {
        id: 'STU001',
        name: 'Rahul Sharma',
        email: 'student@techythrone.com',
        password: 'student123',
        department: 'Software Development',
        phone: '+91 91234 56789',
        role: 'student',
        joiningDate: '2026-02-01',
        status: 'active'
      },
      {
        id: 'STU002',
        name: 'Ananya Verma',
        email: 'ananya@techythrone.com',
        password: 'student123',
        department: 'UI/UX Design',
        phone: '+91 98765 12345',
        role: 'student',
        joiningDate: '2026-02-05',
        status: 'active'
      }
    ];

    const todayStr = new Date().toISOString().split('T')[0];
    const defaultAttendance = [
      {
        recordId: 'ATT001',
        empId: 'STU001',
        name: 'Rahul Sharma',
        department: 'Software Development',
        date: todayStr,
        checkInTime: '09:05 AM',
        checkInAddress: 'Techythrone Academy Campus, Tech Park',
        checkInPhotoUrl: '',
        checkOutTime: '',
        checkOutAddress: '',
        totalHours: '',
        status: 'Present'
      },
      {
        recordId: 'ATT002',
        empId: 'STU002',
        name: 'Ananya Verma',
        department: 'UI/UX Design',
        date: todayStr,
        checkInTime: '09:35 AM',
        checkInAddress: 'Techythrone Academy Campus, Tech Park',
        checkInPhotoUrl: '',
        checkOutTime: '',
        checkOutAddress: '',
        totalHours: '',
        status: 'Late'
      }
    ];

    const defaultLeaves = [
      {
        requestId: 'LR001',
        empId: 'STU001',
        name: 'Rahul Sharma',
        date: '2026-11-20',
        reason: 'College Examination',
        status: 'Pending',
        adminNotes: '',
        requestedAt: todayStr
      }
    ];

    localStorage.setItem('techy_employees', JSON.stringify(defaultEmployees));
    localStorage.setItem('techy_attendance', JSON.stringify(defaultAttendance));
    localStorage.setItem('techy_leaves', JSON.stringify(defaultLeaves));
    localStorage.setItem('techy_settings', JSON.stringify({
      companyName: 'Techythrone Academy',
      officeStartTime: '09:00',
      officeEndTime: '18:00',
      lateThreshold: 15
    }));

    const defaultRoles = [
      { roleId: 'superadmin', roleName: 'Super Admin', hierarchy: 1, permissions: ['dashboard', 'user_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'branches_classes', 'settings', 'system_configuration'], description: 'Master administrator with full permissions' },
      { roleId: 'admin', roleName: 'Admin', hierarchy: 2, permissions: ['dashboard', 'user_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'branches_classes', 'settings'], description: 'Platform admin managing users, logs, and settings' },
      { roleId: 'teamhead', roleName: 'Team Head', hierarchy: 3, permissions: ['dashboard', 'user_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management'], description: 'Supervises department heads and operational teams' },
      { roleId: 'teammanager', roleName: 'Team Manager', hierarchy: 4, permissions: ['dashboard', 'attendance_logs', 'attendance_ratios', 'leave_applications'], description: 'Manages team assignments, schedules, and leaves' },
      { roleId: 'branchhead', roleName: 'Branch Head', hierarchy: 5, permissions: ['dashboard', 'attendance_logs', 'leave_applications', 'branches_classes'], description: 'Oversees campus branch operations' },
      { roleId: 'teamlead', roleName: 'Team Lead', hierarchy: 6, permissions: ['dashboard', 'attendance_logs', 'leave_applications'], description: 'Leads sprint batches and monitors check-ins' },
      { roleId: 'instructor', roleName: 'Instructor', hierarchy: 7, permissions: ['dashboard', 'attendance_logs'], description: 'Conducts classroom sessions and takes attendance' },
      { roleId: 'trainee', roleName: 'Trainee', hierarchy: 8, permissions: ['dashboard'], description: 'Standard student / trainee with personal dashboard' }
    ];
    localStorage.setItem('techy_roles', JSON.stringify(defaultRoles));

    const defaultBranches = [
      { branchId: 'BR001', branchName: 'Cyber Defense Academy', branchCode: 'CDA', status: 'active', createdAt: todayStr },
      { branchId: 'BR002', branchName: 'AI & Robotics Lab', branchCode: 'ARL', status: 'active', createdAt: todayStr },
      { branchId: 'BR003', branchName: 'Main Campus - Calicut', branchCode: 'MCC', status: 'active', createdAt: todayStr }
    ];
    localStorage.setItem('techy_branches', JSON.stringify(defaultBranches));

    localStorage.setItem('techy_db_initialized', 'true');
  }

  // Ensure roles and branches exist even if initialized before
  if (!localStorage.getItem('techy_roles')) {
    const defaultRoles = [
      { roleId: 'superadmin', roleName: 'Super Admin', hierarchy: 1, permissions: ['dashboard', 'user_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'branches_classes', 'settings', 'system_configuration'], description: 'Master administrator with full permissions' },
      { roleId: 'admin', roleName: 'Admin', hierarchy: 2, permissions: ['dashboard', 'user_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'branches_classes', 'settings'], description: 'Platform admin managing users, logs, and settings' },
      { roleId: 'teamhead', roleName: 'Team Head', hierarchy: 3, permissions: ['dashboard', 'user_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management'], description: 'Supervises department heads and operational teams' },
      { roleId: 'teammanager', roleName: 'Team Manager', hierarchy: 4, permissions: ['dashboard', 'attendance_logs', 'attendance_ratios', 'leave_applications'], description: 'Manages team assignments, schedules, and leaves' },
      { roleId: 'branchhead', roleName: 'Branch Head', hierarchy: 5, permissions: ['dashboard', 'attendance_logs', 'leave_applications', 'branches_classes'], description: 'Oversees campus branch operations' },
      { roleId: 'teamlead', roleName: 'Team Lead', hierarchy: 6, permissions: ['dashboard', 'attendance_logs', 'leave_applications'], description: 'Leads sprint batches and monitors check-ins' },
      { roleId: 'instructor', roleName: 'Instructor', hierarchy: 7, permissions: ['dashboard', 'attendance_logs'], description: 'Conducts classroom sessions and takes attendance' },
      { roleId: 'trainee', roleName: 'Trainee', hierarchy: 8, permissions: ['dashboard'], description: 'Standard student / trainee with personal dashboard' }
    ];
    localStorage.setItem('techy_roles', JSON.stringify(defaultRoles));
  }
  if (!localStorage.getItem('techy_branches')) {
    const defaultBranches = [
      { branchId: 'BR001', branchName: 'Cyber Defense Academy', branchCode: 'CDA', status: 'active', createdAt: new Date().toISOString().split('T')[0] },
      { branchId: 'BR002', branchName: 'AI & Robotics Lab', branchCode: 'ARL', status: 'active', createdAt: new Date().toISOString().split('T')[0] },
      { branchId: 'BR003', branchName: 'Main Campus - Calicut', branchCode: 'MCC', status: 'active', createdAt: new Date().toISOString().split('T')[0] }
    ];
    localStorage.setItem('techy_branches', JSON.stringify(defaultBranches));
  }

  // Ensure asset categories & sample assets exist
  if (!localStorage.getItem('techy_asset_categories')) {
    const defaultCategories = [
      { categoryId: 'CAT001', name: 'Laptop', icon: '💻', description: 'Company laptops and notebooks' },
      { categoryId: 'CAT002', name: 'Mobile Phone', icon: '📱', description: 'Company-issued mobile phones' },
      { categoryId: 'CAT003', name: 'SIM Card', icon: '📶', description: 'Company SIM cards and cellular plans' },
      { categoryId: 'CAT004', name: 'Software Subscription', icon: '🔑', description: 'Premium AI & design software licenses' },
      { categoryId: 'CAT005', name: 'Tablet', icon: '📟', description: 'Company tablets and iPads' },
      { categoryId: 'CAT006', name: 'Monitor', icon: '🖥️', description: 'External monitors and displays' },
      { categoryId: 'CAT007', name: 'Accessories', icon: '🎧', description: 'Keyboards, mice, headsets, adapters' },
      { categoryId: 'CAT008', name: 'ID Card / Access', icon: '🪪', description: 'Security access cards and badges' },
      { categoryId: 'CAT009', name: 'Other', icon: '📦', description: 'Miscellaneous organizational assets' }
    ];
    localStorage.setItem('techy_asset_categories', JSON.stringify(defaultCategories));
  }

  if (!localStorage.getItem('techy_assets')) {
    const today = new Date().toISOString().split('T')[0];
    const defaultAssets = [
      {
        assetId: 'AST0001',
        name: 'MacBook Pro 14"',
        categoryId: 'CAT001',
        brand: 'Apple',
        model: 'M3 Pro / 18GB / 512GB',
        serialNumber: 'C02GK9P8MD6R',
        licenseKey: '',
        purchaseDate: '2026-01-15',
        purchaseCost: 199900,
        warrantyExpiry: '2027-01-15',
        status: 'assigned',
        notes: 'Assigned with charger and laptop bag',
        createdAt: today,
        createdBy: 'EMP001'
      },
      {
        assetId: 'AST0002',
        name: 'iPhone 15',
        categoryId: 'CAT002',
        brand: 'Apple',
        model: '128GB Black',
        serialNumber: 'DN6L9P2MXR1',
        licenseKey: '',
        purchaseDate: '2026-02-01',
        purchaseCost: 79900,
        warrantyExpiry: '2027-02-01',
        status: 'assigned',
        notes: 'Company official phone for business calls',
        createdAt: today,
        createdBy: 'EMP001'
      },
      {
        assetId: 'AST0003',
        name: 'Airtel Business 5G SIM',
        categoryId: 'CAT003',
        brand: 'Airtel',
        model: 'Unlimited Calling + 100GB/mo',
        serialNumber: '+91 98765 00112',
        licenseKey: '',
        purchaseDate: '2026-02-01',
        purchaseCost: 999,
        warrantyExpiry: '',
        status: 'assigned',
        notes: 'Corporate postpaid SIM card',
        createdAt: today,
        createdBy: 'EMP001'
      },
      {
        assetId: 'AST0004',
        name: 'ChatGPT Plus Premium',
        categoryId: 'CAT004',
        brand: 'OpenAI',
        model: 'Team / Plus License',
        serialNumber: '',
        licenseKey: 'OPENAI-TEAM-TT-2026-A49X',
        purchaseDate: '2026-01-01',
        purchaseCost: 2000,
        warrantyExpiry: '2026-12-31',
        status: 'assigned',
        notes: 'Assigned for curriculum & code development',
        createdAt: today,
        createdBy: 'EMP001'
      },
      {
        assetId: 'AST0005',
        name: 'Canva Pro Enterprise',
        categoryId: 'CAT004',
        brand: 'Canva',
        model: 'Enterprise Seat',
        serialNumber: '',
        licenseKey: 'CANVA-SEAT-DESIGN-004',
        purchaseDate: '2026-01-10',
        purchaseCost: 4000,
        warrantyExpiry: '2027-01-10',
        status: 'available',
        notes: 'Seat available for marketing / UI team',
        createdAt: today,
        createdBy: 'EMP001'
      },
      {
        assetId: 'AST0006',
        name: 'Dell UltraSharp 27" 4K',
        categoryId: 'CAT006',
        brand: 'Dell',
        model: 'U2723QE',
        serialNumber: 'CN-0Y8K2P-74261-39B',
        licenseKey: '',
        purchaseDate: '2026-01-20',
        purchaseCost: 48000,
        warrantyExpiry: '2029-01-20',
        status: 'available',
        notes: 'Available at Calicut campus workstation 4',
        createdAt: today,
        createdBy: 'EMP001'
      }
    ];
    localStorage.setItem('techy_assets', JSON.stringify(defaultAssets));
  }

  if (!localStorage.getItem('techy_asset_assignments')) {
    const today = new Date().toISOString().split('T')[0];
    const defaultAssignments = [
      {
        assignmentId: 'ASGN0001',
        assetId: 'AST0001',
        empId: 'EMP006',
        assignedDate: '2026-02-10',
        returnDate: '',
        status: 'active',
        notes: 'Assigned for administrative operations',
        assignedBy: 'EMP001'
      },
      {
        assignmentId: 'ASGN0002',
        assetId: 'AST0002',
        empId: 'EMP006',
        assignedDate: '2026-02-10',
        returnDate: '',
        status: 'active',
        notes: 'Official mobile phone',
        assignedBy: 'EMP001'
      },
      {
        assignmentId: 'ASGN0003',
        assetId: 'AST0003',
        empId: 'EMP006',
        assignedDate: '2026-02-10',
        returnDate: '',
        status: 'active',
        notes: 'Official company SIM inserted in iPhone 15',
        assignedBy: 'EMP001'
      },
      {
        assignmentId: 'ASGN0004',
        assetId: 'AST0004',
        empId: 'EMP004',
        assignedDate: '2026-01-20',
        returnDate: '',
        status: 'active',
        notes: 'Granted to UI/UX lead',
        assignedBy: 'EMP001'
      }
    ];
    localStorage.setItem('techy_asset_assignments', JSON.stringify(defaultAssignments));
  }
}
initDemoDB();

// ─────────────────────────────────────────────────────────────
// Core API Caller (with Read Deduplication & Short TTL Cache)
// ─────────────────────────────────────────────────────────────
const _READ_CACHE_ACTIONS = new Set([
  'getEmployees', 'getRoles', 'getBranches', 'getSettings',
  'getAssetCategories', 'getAssets', 'getAssetAssignments',
  'getTasks', 'getDashboardStats', 'getAllLeaves'
]);
const _READ_CACHE_TTL_MS = 8000;
const _readResponseCache = new Map();
const _readInflightRequests = new Map();

function invalidateApiReadCache(action = '') {
  if (!action) {
    _readResponseCache.clear();
    return;
  }
  const map = {
    addEmployee: ['getEmployees', 'getDashboardStats'],
    updateEmployee: ['getEmployees', 'getDashboardStats'],
    deleteEmployee: ['getEmployees', 'getDashboardStats'],
    createRole: ['getRoles'],
    updateRole: ['getRoles'],
    deleteRole: ['getRoles'],
    updateRolePermissions: ['getRoles'],
    assignUserRole: ['getEmployees', 'getRoles'],
    addBranch: ['getBranches'],
    updateBranchStatus: ['getBranches'],
    deleteBranch: ['getBranches'],
    updateSettings: ['getSettings'],
    createTask: ['getTasks'],
    updateTask: ['getTasks'],
    updateTaskStatus: ['getTasks'],
    deleteTask: ['getTasks'],
    checkIn: ['getDashboardStats', 'getAllAttendance', 'getTodayAttendance', 'getAttendance'],
    checkOut: ['getDashboardStats', 'getAllAttendance', 'getTodayAttendance', 'getAttendance'],
    submitLeave: ['getAllLeaves', 'getLeaves'],
    updateLeave: ['getAllLeaves', 'getLeaves', 'getDashboardStats'],
    addAsset: ['getAssets'],
    updateAsset: ['getAssets'],
    deleteAsset: ['getAssets'],
    assignAsset: ['getAssets', 'getAssetAssignments'],
    returnAsset: ['getAssets', 'getAssetAssignments']
  };
  const keys = map[action];
  if (!keys) {
    _readResponseCache.clear();
    return;
  }
  for (const k of [..._readResponseCache.keys()]) {
    if (keys.some(prefix => k.startsWith(prefix + ':'))) {
      _readResponseCache.delete(k);
    }
  }
}

async function apiCall(action, data = {}) {
  const session = (typeof getSession === 'function') ? getSession() : null;
  const callerRole = data.callerRole || (session ? session.userRole : (
    (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userRole')) ||
    (typeof localStorage !== 'undefined' && localStorage.getItem('userRole')) ||
    ''
  ));
  const callerId = data.callerId || (session ? session.userId : (
    (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userId')) ||
    (typeof localStorage !== 'undefined' && localStorage.getItem('userId')) ||
    ''
  ));

  const enrichedData = {
    callerRole,
    callerId,
    ...data
  };

  // Client-Side RBAC Guard for System Configuration Actions
  if (['updateRolePermissions', 'createRole', 'updateRole', 'deleteRole'].includes(action)) {
    const isSuperAdmin = (callerId === 'EMP001') || (callerRole === 'superadmin');
    if (!isSuperAdmin) {
      const perms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
      if (!perms.includes('system_configuration')) {
        return { success: false, message: 'Access Denied: Your role does not have the System Configuration permission required to manage roles or permissions.' };
      }
      if (action === 'updateRolePermissions') {
        for (const p of (data.permissions || [])) {
          if (!perms.includes(p)) {
            return { success: false, message: `Permission ceiling violation: You cannot grant "${p}" because your own role does not have this permission.` };
          }
        }
      }
    }
  }

  // Enforce hardware restriction: Block API invocation from mobile / prohibited devices
  if (typeof window !== 'undefined' && window.__DEVICE_BLOCKED__) {
    return { success: false, message: 'Access Denied: Mobile devices and tablets are not permitted. Please access this system through a laptop or PC.' };
  }

  const activeToken = (session && session.userToken) ||
    (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userToken')) ||
    (typeof localStorage !== 'undefined' && localStorage.getItem('userToken')) || '';

  // If Google Apps Script URL has not been configured yet, or session uses local demo token, use local demo database
  if (!API_URL || API_URL === 'YOUR_GOOGLE_APPS_SCRIPT_URL' || API_URL.startsWith('YOUR_') || String(activeToken).startsWith('demo-token-')) {
    return handleLocalDemoCall(action, enrichedData);
  }

  // Deduplicate concurrent read calls & serve fresh short-TTL memory cache
  const isCacheableRead = _READ_CACHE_ACTIONS.has(action);
  const cacheKey = isCacheableRead ? `${action}:${JSON.stringify(data || {})}` : '';
  if (isCacheableRead) {
    const cached = _readResponseCache.get(cacheKey);
    if (cached && (Date.now() - cached.ts) < _READ_CACHE_TTL_MS) {
      return cached.result;
    }
    if (_readInflightRequests.has(cacheKey)) {
      return _readInflightRequests.get(cacheKey);
    }
  } else {
    invalidateApiReadCache(action);
  }

  const execRemoteCall = async () => {
  try {
    const session = (typeof getSession === 'function') ? getSession() : null;
    const token = (session && session.userToken) ||
                  (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userToken')) ||
                  (typeof localStorage !== 'undefined' && localStorage.getItem('userToken')) || '';

    const payload = JSON.stringify({
      action: action,
      token: token,
      data: enrichedData,
      ...enrichedData
    });
    let response;
    const directUrl = getActiveDirectUrl();
    const useDirectOverride = (typeof localStorage !== 'undefined' && localStorage.getItem('techy_backend_mode') === 'direct' && directUrl);
    const primaryTarget = useDirectOverride ? directUrl : API_URL;

    try {
      response = await fetch(primaryTarget, {
        method: 'POST',
        body: payload,
      });
      if (!response.ok && primaryTarget !== directUrl) {
        throw new Error(`HTTP ${response.status}`);
      }
    } catch (fetchErr) {
      if (primaryTarget !== directUrl) {
        console.warn(`[API ${action}] Proxy endpoint (${primaryTarget}) unreachable (${fetchErr.message}). Falling back to direct backend.`);
        response = await fetch(directUrl, {
          method: 'POST',
          body: payload,
        });
      } else {
        throw fetchErr;
      }
    }

    if (!response.ok) {
      throw new Error(`Server responded with status ${response.status}`);
    }

    const result = await response.json();
    console.log(`[API ${action}] Result:`, result);

    // If Apps Script hasn't been redeployed with new actions yet, gracefully use local fallback
    if (result && !result.success && result.message && result.message.indexOf('Unknown action:') === 0) {
      console.warn(`[API ${action}] Backend does not recognize action yet, using local fallback.`);
      return mockApiCall(action, enrichedData);
    }

    // If unauthorized or session expired, prompt re-login and redirect
    if (result && !result.success && result.message && result.message.startsWith('Unauthorized:')) {
      console.warn('[Security] Unauthorized or expired session token:', result.message);
      if (typeof window !== 'undefined' && window.location && !window.location.pathname.endsWith('index.html')) {
        if (typeof showToast === 'function') {
          showToast('Session expired. Redirecting to login...', 'warning');
        }
        setTimeout(() => {
          if (typeof clearSession === 'function') clearSession();
          if (typeof window.appNavigate === 'function') {
            window.appNavigate('/');
          } else {
            window.location.href = '/';
          }
        }, 1200);
      }
    }

    // Merge custom and renamed roles stored in localStorage with remote roles list
    if (result.success && action === 'getRoles' && Array.isArray(result.data)) {
      try {
        const localRoles = deduplicateRoles(JSON.parse(localStorage.getItem('techy_roles') || '[]'));
        const remoteRoles = deduplicateRoles(result.data);
        const merged = remoteRoles.map(r => {
          const rClean = cleanRoleId(r.roleId);
          const localMatch = localRoles.find(lr => cleanRoleId(lr.roleId) === rClean);
          if (localMatch) {
            return {
              ...localMatch,
              ...r,
              // Remote permissions from database take precedence
              permissions: (Array.isArray(r.permissions) && r.permissions.length > 0) ? r.permissions : (localMatch.permissions || [])
            };
          }
          return r;
        });

        // Add any local custom roles that aren't in remote yet
        localRoles.forEach(lr => {
          const lrClean = cleanRoleId(lr.roleId);
          if (!merged.some(m => cleanRoleId(m.roleId) === lrClean)) {
            merged.push(lr);
          }
        });

        const deduplicated = deduplicateRoles(merged);
        deduplicated.sort((a, b) => (Number(a.hierarchy) || 99) - (Number(b.hierarchy) || 99));
        result.data = deduplicated;
        localStorage.setItem('techy_roles', JSON.stringify(deduplicated));
      } catch (e) {
        console.warn('Could not merge local roles with remote:', e);
      }
    }

    if (result.success && action === 'updateRolePermissions') {
      try {
        const roleId = enrichedData.roleId || (enrichedData.data && enrichedData.data.roleId);
        const perms = enrichedData.permissions || (enrichedData.data && enrichedData.data.permissions);
        if (roleId && Array.isArray(perms)) {
          syncRolePermissionsToLocal(roleId, perms);
        }
      } catch (e) {}
    }

    // Asset Management, Multi-Login Permission & Employee Sync with local storage
    if (result.success) {
      try {
        if (action === 'getEmployees' && Array.isArray(result.data)) {
          const permMap = getMultiLoginPermissionsMap();
          result.data = result.data.map(emp => {
            const hasRemoteFlag = emp.allowMultipleLogin !== undefined && emp.allowMultipleLogin !== '';
            const remoteVal = emp.allowMultipleLogin === true || String(emp.allowMultipleLogin).toLowerCase() === 'true';
            const allowed = (emp.id && permMap[emp.id] !== undefined)
              ? Boolean(permMap[emp.id])
              : (hasRemoteFlag ? remoteVal : false);
            if (emp.id && hasRemoteFlag && permMap[emp.id] === undefined) {
              permMap[emp.id] = remoteVal;
            }
            return { ...emp, allowMultipleLogin: allowed };
          });
          localStorage.setItem('techy_multi_login_perms', JSON.stringify(permMap));
          localStorage.setItem('techy_employees', JSON.stringify(result.data));
        } else if (action === 'updateEmployee') {
          if (enrichedData.id && enrichedData.allowMultipleLogin !== undefined) {
            setUserMultiLoginPermission(enrichedData.id, enrichedData.allowMultipleLogin);
          }
          if (result.data && result.data.id) {
            result.data.allowMultipleLogin = isUserMultiLoginAllowed(result.data);
          }
        } else if (action === 'addEmployee' && result.data && result.data.id) {
          const allowed = Boolean(enrichedData.allowMultipleLogin);
          setUserMultiLoginPermission(result.data.id, allowed);
          result.data.allowMultipleLogin = allowed;
        } else if (action === 'getProfile' && result.data && result.data.id) {
          result.data.allowMultipleLogin = isUserMultiLoginAllowed(result.data);
          const emps = JSON.parse(localStorage.getItem('techy_employees') || '[]');
          const idx = emps.findIndex(e => e.id === result.data.id);
          if (idx !== -1) emps[idx] = { ...emps[idx], ...result.data };
          else emps.push(result.data);
          localStorage.setItem('techy_employees', JSON.stringify(emps));
        } else if (action === 'getTodayAttendance') {
          const empId = enrichedData.empId || (enrichedData.data && enrichedData.data.empId);
          const multiAllowed = isUserMultiLoginAllowed(empId);
          const extraSessions = getExtraDailySessionsForToday(empId);
          if (extraSessions.length > 0) {
            const latestExtra = extraSessions[extraSessions.length - 1];
            result.data = {
              ...latestExtra,
              sessionCount: (result.data ? 1 : 0) + extraSessions.length,
              allowMultipleLogin: multiAllowed
            };
          } else if (result.data) {
            result.data = {
              ...result.data,
              sessionCount: result.data.sessionCount || 1,
              allowMultipleLogin: multiAllowed
            };
          }
        }

        if (action === 'getAssets' && Array.isArray(result.data)) {
          localStorage.setItem('techy_assets', JSON.stringify(result.data));
        } else if (action === 'getAssetCategories' && Array.isArray(result.data) && result.data.length > 0) {
          localStorage.setItem('techy_asset_categories', JSON.stringify(result.data));
        } else if (action === 'getAssetAssignments' && Array.isArray(result.data)) {
          localStorage.setItem('techy_asset_assignments', JSON.stringify(result.data));
        } else if (action === 'addAsset' && result.data) {
          if (!result.data.assetId) {
            result.data.assetId = enrichedData.assetId || ('AST' + String(Date.now()).slice(-4));
          }
          const assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
          const idx = assets.findIndex(a => a.assetId === result.data.assetId);
          if (idx !== -1) assets[idx] = result.data;
          else assets.push(result.data);
          localStorage.setItem('techy_assets', JSON.stringify(assets));
        } else if (action === 'assignAsset' && result.data) {
          if (!result.data.assignmentId) {
            result.data.assignmentId = enrichedData.assignmentId || ('ASGN' + String(Date.now()).slice(-4));
          }
          const asgns = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
          asgns.push(result.data);
          localStorage.setItem('techy_asset_assignments', JSON.stringify(asgns));
          const assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
          const a = assets.find(x => x.assetId === result.data.assetId);
          if (a) { a.status = 'assigned'; localStorage.setItem('techy_assets', JSON.stringify(assets)); }
        } else if (action === 'returnAsset' && result.data) {
          const asgns = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
          const asgn = asgns.find(x => x.assignmentId === result.data.assignmentId);
          if (asgn) { asgn.status = 'returned'; asgn.returnDate = result.data.returnDate || new Date().toISOString().split('T')[0]; }
          localStorage.setItem('techy_asset_assignments', JSON.stringify(asgns));
          const assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
          const a = assets.find(x => x.assetId === (result.data.assetId || (asgn && asgn.assetId)));
          if (a) { a.status = 'available'; localStorage.setItem('techy_assets', JSON.stringify(assets)); }
        }

        // Settings Sync with local storage (plus static/Vercel backend override sync)
        if (action === 'getSettings' && result.data) {
          localStorage.setItem('techy_settings', JSON.stringify(result.data));
          if (result.data.customBackendUrl && localStorage.getItem('techy_backend_mode') === 'direct') {
            const norm = normalizeAppsScriptUrl(result.data.customBackendUrl);
            if (norm) {
              localStorage.setItem('techy_custom_backend_url', norm.url);
            }
          }
        } else if (action === 'updateSettings') {
          const cur = JSON.parse(localStorage.getItem('techy_settings') || '{}');
          localStorage.setItem('techy_settings', JSON.stringify({ ...cur, ...enrichedData }));
        }
        if (action === 'getTasks' && Array.isArray(result.data)) {
          localStorage.setItem('techy_tasks', JSON.stringify(result.data));
        } else if (action === 'createTask' && result.data) {
          const tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
          const created = Array.isArray(result.data) ? result.data : [result.data];
          tasks.unshift(...created);
          localStorage.setItem('techy_tasks', JSON.stringify(tasks));
        } else if (action === 'updateTaskStatus' && result.data) {
          const tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
          const idx = tasks.findIndex(t => t.taskId === result.data.taskId);
          if (idx !== -1) {
            tasks[idx] = { ...tasks[idx], ...enrichedData, ...result.data };
            localStorage.setItem('techy_tasks', JSON.stringify(tasks));
          }
        } else if (action === 'updateTask' && result.data) {
          const tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
          const idx = tasks.findIndex(t => t.taskId === enrichedData.taskId);
          if (idx !== -1) {
            tasks[idx] = { ...tasks[idx], ...enrichedData };
            localStorage.setItem('techy_tasks', JSON.stringify(tasks));
          }
        } else if (action === 'deleteTask') {
          const tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
          const filtered = tasks.filter(t => t.taskId !== enrichedData.taskId);
          localStorage.setItem('techy_tasks', JSON.stringify(filtered));
        }
      } catch (e) {
        console.warn('Error syncing asset action to localStorage:', e);
      }
    }

    // Role Deletion Sync with local storage
    if (action === 'deleteRole') {
      try {
        const deletedId = enrichedData.roleId || (enrichedData.data && enrichedData.data.roleId);
        const cleanId = String(deletedId || '').toLowerCase().replace(/[\s_-]+/g, '');
        const stored = JSON.parse(localStorage.getItem('techy_roles') || '[]');
        const filtered = stored.filter(r => {
          const c = String(r.roleId || '').toLowerCase().replace(/[\s_-]+/g, '');
          return c !== cleanId && r.roleId !== deletedId;
        });
        localStorage.setItem('techy_roles', JSON.stringify(filtered));
      } catch (e) {}

      // If remote returned 'Role not found' or similar, the role is already absent remotely, so treat as successful removal!
      if (!result.success && result.message && (result.message.includes('Role not found') || result.message.includes('not found'))) {
        return { success: true, message: 'Role deleted successfully!' };
      }
    }

    // If remote GAS doesn't have the new management action yet, smoothly fallback locally
    if (!result.success && result.message && result.message.startsWith('Unknown action:')) {
      console.warn(`[API] Remote backend does not have action "${action}" yet. Using local fallback.`);
      return handleLocalDemoCall(action, enrichedData);
    }

    if (isCacheableRead && result && result.success) {
      _readResponseCache.set(cacheKey, { ts: Date.now(), result });
    }
    return result;
  } catch (error) {
    console.warn(`[API] Remote call failed for "${action}", attempting local fallback:`, error);
    return handleLocalDemoCall(action, enrichedData);
  }
  };

  if (isCacheableRead) {
    const p = execRemoteCall().finally(() => _readInflightRequests.delete(cacheKey));
    _readInflightRequests.set(cacheKey, p);
    return p;
  }
  return execRemoteCall();
}

// ─────────────────────────────────────────────────────────────
// Multi-Login Daily Permission & Session Helpers
// ─────────────────────────────────────────────────────────────
function getMultiLoginPermissionsMap() {
  if (typeof localStorage === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem('techy_multi_login_perms') || '{}') || {};
  } catch (_) {
    return {};
  }
}

function setUserMultiLoginPermission(empId, allowed) {
  if (!empId || typeof localStorage === 'undefined') return false;
  const boolVal = allowed === true || String(allowed).toLowerCase() === 'true';
  try {
    const permMap = getMultiLoginPermissionsMap();
    permMap[empId] = boolVal;
    localStorage.setItem('techy_multi_login_perms', JSON.stringify(permMap));

    const employees = JSON.parse(localStorage.getItem('techy_employees') || '[]');
    const idx = employees.findIndex(e => e.id === empId);
    if (idx !== -1) {
      employees[idx].allowMultipleLogin = boolVal;
      localStorage.setItem('techy_employees', JSON.stringify(employees));
    }
  } catch (e) {
    console.warn('Could not persist multi-login permission:', e);
  }
  return boolVal;
}

function isUserMultiLoginAllowed(empObjOrId) {
  if (!empObjOrId) return false;
  const empId = typeof empObjOrId === 'object' ? empObjOrId.id : String(empObjOrId);
  const permMap = getMultiLoginPermissionsMap();
  if (empId && permMap[empId] !== undefined) {
    return Boolean(permMap[empId]);
  }
  if (typeof empObjOrId === 'object' && empObjOrId.allowMultipleLogin !== undefined) {
    return empObjOrId.allowMultipleLogin === true || String(empObjOrId.allowMultipleLogin).toLowerCase() === 'true';
  }
  if (typeof localStorage !== 'undefined' && empId) {
    try {
      const employees = JSON.parse(localStorage.getItem('techy_employees') || '[]');
      const found = employees.find(e => e.id === empId);
      if (found && found.allowMultipleLogin !== undefined) {
        return found.allowMultipleLogin === true || String(found.allowMultipleLogin).toLowerCase() === 'true';
      }
    } catch (_) {}
  }
  return false;
}

function getExtraDailySessionsForToday(empId) {
  if (!empId || typeof localStorage === 'undefined') return [];
  try {
    const todayStr = new Date().toISOString().split('T')[0];
    const store = JSON.parse(localStorage.getItem('techy_extra_daily_sessions') || '{}') || {};
    const key = `${empId}_${todayStr}`;
    return Array.isArray(store[key]) ? store[key] : [];
  } catch (_) {
    return [];
  }
}

function saveExtraDailySessionsForToday(empId, sessionsList) {
  if (!empId || typeof localStorage === 'undefined') return;
  try {
    const todayStr = new Date().toISOString().split('T')[0];
    const store = JSON.parse(localStorage.getItem('techy_extra_daily_sessions') || '{}') || {};
    const key = `${empId}_${todayStr}`;
    store[key] = Array.isArray(sessionsList) ? sessionsList : [];
    localStorage.setItem('techy_extra_daily_sessions', JSON.stringify(store));
  } catch (_) {}
}

if (typeof window !== 'undefined') {
  window.getMultiLoginPermissionsMap = getMultiLoginPermissionsMap;
  window.setUserMultiLoginPermission = setUserMultiLoginPermission;
  window.isUserMultiLoginAllowed = isUserMultiLoginAllowed;
}

// ─────────────────────────────────────────────────────────────
// Local Demo Engine (runs instantly in the browser!)
// ─────────────────────────────────────────────────────────────
function validateAttendanceLocationOnBackend(data, _empWorkMode, settings) {
  const rawLat = data.lat !== undefined ? data.lat : data.latitude;
  const rawLng = data.lng !== undefined ? data.lng : data.longitude;
  const lat = (rawLat !== null && rawLat !== undefined && rawLat !== '' && Number.isFinite(Number(rawLat))) ? Number(rawLat) : null;
  const lng = (rawLng !== null && rawLng !== undefined && rawLng !== '' && Number.isFinite(Number(rawLng))) ? Number(rawLng) : null;
  const validCoords = lat !== null && lng !== null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 && !(Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6);

  if (!validCoords) {
    return {
      valid: false,
      message: data.errorMessage || 'Valid browser location is required. Please allow location access and retry.'
    };
  }

  const rawAcc = data.accuracy;
  const accuracy = (rawAcc !== null && rawAcc !== undefined && rawAcc !== '' && Number.isFinite(Number(rawAcc)) && Number(rawAcc) > 0)
    ? Number(rawAcc) : null;

  const acceptableMax = Number(settings && settings.gpsAcceptableMeters) > 0 ? Number(settings.gpsAcceptableMeters) : 50;
  const classification = (accuracy !== null && accuracy <= acceptableMax) ? 'GPS_VERIFIED' : 'BROWSER_LOCATION';
  const roundedAcc = accuracy !== null ? Math.round(accuracy) : null;
  const statusLabel = roundedAcc !== null
    ? (accuracy <= acceptableMax ? `Browser Location (±${roundedAcc}m)` : `Browser Location (±${roundedAcc}m • Approximate)`)
    : 'Browser Location';

  const gpsTimestamp = data.gpsTimestamp || data.locationTimestamp || (data.timestamp ? new Date(data.timestamp).toISOString() : new Date().toISOString());

  return {
    valid: true,
    lat,
    lng,
    accuracy: roundedAcc !== null ? roundedAcc : '',
    classification,
    source: 'browser_geolocation',
    statusLabel,
    gpsTimestamp,
    serverTimestamp: data.serverTime || new Date().toISOString(),
    verificationStatus: statusLabel
  };
}

function handleLocalDemoCall(action, data) {
  initDemoDB();
  const employees = JSON.parse(localStorage.getItem('techy_employees') || '[]');
  const attendance = JSON.parse(localStorage.getItem('techy_attendance') || '[]');
  const leaves = JSON.parse(localStorage.getItem('techy_leaves') || '[]');
  const settings = JSON.parse(localStorage.getItem('techy_settings') || '{}');
  const todayStr = new Date().toISOString().split('T')[0];

  switch (action) {
    case 'login': {
      const email = (data.email || '').toLowerCase().trim();
      const password = (data.password || '').trim();

      const user = employees.find(e => e.email.toLowerCase() === email && e.password === password);
      if (user) {
        if (user.status === 'inactive') {
          return { success: false, message: 'Your account is deactivated. Contact admin.' };
        }
        return {
          success: true,
          message: 'Login successful!',
          data: {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role, // 'admin' or 'student'
            department: user.department,
            allowMultipleLogin: isUserMultiLoginAllowed(user),
            token: 'demo-token-' + Date.now()
          }
        };
      }
      return { success: false, message: 'Invalid email or password. Use demo credentials shown below.' };
    }

    case 'getTodayAttendance': {
      const todayRecs = attendance.filter(a => a.empId === data.empId && a.date === todayStr);
      const latestRecord = todayRecs.length > 0 ? todayRecs[todayRecs.length - 1] : null;
      const multiAllowed = isUserMultiLoginAllowed(data.empId);
      if (!latestRecord) {
        return { success: true, data: null };
      }
      return {
        success: true,
        data: {
          ...latestRecord,
          sessionCount: todayRecs.length,
          allowMultipleLogin: multiAllowed
        }
      };
    }

    case 'checkIn': {
      const todayRecs = attendance.filter(a => a.empId === data.empId && a.date === todayStr);
      const emp = employees.find(e => e.id === data.empId);
      const multiAllowed = isUserMultiLoginAllowed(emp || data.empId) || Boolean(data.allowMultipleLogin);

      if (todayRecs.length > 0) {
        const latestRec = todayRecs[todayRecs.length - 1];
        if (!latestRec.checkOutTime) {
          return { success: false, message: 'You are currently checked in. Please check out before starting a new session.' };
        }
        if (!multiAllowed) {
          return { success: false, message: 'You have already checked in today.' };
        }
      }

      const now = new Date();
      const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      let workMode = (emp && emp.workMode) ? String(emp.workMode).toLowerCase().trim() : '';
      if (!workMode && emp) {
        const r = String(emp.role || '').toLowerCase();
        if (r === 'intern' || r === 'trainee' || r === 'student') workMode = 'intern';
      }
      if (!workMode) workMode = 'onsite';

      const locCheck = validateAttendanceLocationOnBackend(data, workMode, settings, null);
      if (!locCheck.valid) {
        return { success: false, message: locCheck.message || 'Valid browser location is required.' };
      }

      let startTimeStr = settings.officeStartTime || '09:00';
      let graceRaw = settings.lateThreshold !== undefined ? settings.lateThreshold : 15;
      if (workMode === 'remote') {
        startTimeStr = settings.remoteStartTime || settings.officeStartTime || '09:30';
        graceRaw = settings.remoteLateThreshold !== undefined ? settings.remoteLateThreshold : graceRaw;
      } else if (workMode === 'hybrid') {
        startTimeStr = settings.hybridStartTime || settings.officeStartTime || '09:30';
        graceRaw = settings.hybridLateThreshold !== undefined ? settings.hybridLateThreshold : graceRaw;
      } else if (workMode === 'intern') {
        startTimeStr = settings.internStartTime || settings.officeStartTime || '10:00';
        graceRaw = settings.internLateThreshold !== undefined ? settings.internLateThreshold : graceRaw;
      }

      const startHour = parseInt(String(startTimeStr).split(':')[0], 10);
      const startMin = parseInt(String(startTimeStr).split(':')[1], 10);
      const graceMin = parseInt(graceRaw, 10);

      const cutoff = new Date();
      cutoff.setHours(startHour, startMin + graceMin, 0, 0);
      const isLate = todayRecs.length === 0 ? (now > cutoff) : false;

      const defaultAddr = `${locCheck.lat}, ${locCheck.lng}`;
      const sessionNumber = todayRecs.length + 1;

      const newRec = {
        recordId: 'ATT' + (attendance.length + 1).toString().padStart(3, '0'),
        empId: data.empId,
        name: emp ? emp.name : data.empId,
        department: emp ? emp.department : 'General',
        date: todayStr,
        sessionNumber,
        sessionCount: sessionNumber,
        allowMultipleLogin: multiAllowed,
        checkInTime: timeStr,
        checkInPhotoUrl: data.photoBase64 || '',
        checkInLat: locCheck.lat,
        checkInLng: locCheck.lng,
        checkInAddress: data.address || defaultAddr,
        checkInAccuracy: locCheck.accuracy,
        checkInClassification: locCheck.classification,
        checkInSource: 'browser_geolocation',
        checkInStatusLabel: locCheck.statusLabel,
        checkInGpsTime: locCheck.gpsTimestamp,
        checkInServerTime: locCheck.serverTimestamp,
        checkInVerification: locCheck.verificationStatus,
        checkOutTime: '',
        checkOutPhotoUrl: '',
        checkOutLat: null,
        checkOutLng: null,
        checkOutAddress: '',
        checkOutAccuracy: '',
        checkOutClassification: '',
        checkOutSource: '',
        checkOutStatusLabel: '',
        checkOutGpsTime: '',
        checkOutServerTime: '',
        checkOutVerification: '',
        totalHours: '',
        status: isLate ? 'Late' : 'Present'
      };

      attendance.push(newRec);
      localStorage.setItem('techy_attendance', JSON.stringify(attendance));
      return { success: true, message: 'Check-in recorded successfully!', data: newRec };
    }

    case 'checkOut': {
      const todayRecs = attendance.filter(a => a.empId === data.empId && a.date === todayStr);
      if (todayRecs.length === 0) {
        return { success: false, message: 'No check-in record found for today.' };
      }
      const rec = [...todayRecs].reverse().find(r => !r.checkOutTime);
      if (!rec) {
        return { success: false, message: 'You have already checked out today.' };
      }

      const emp = employees.find(e => e.id === data.empId);
      const workMode = (emp && emp.workMode) ? String(emp.workMode).toLowerCase().trim() : 'onsite';
      const locCheck = validateAttendanceLocationOnBackend(data, workMode, settings, rec);
      if (!locCheck.valid) {
        return { success: false, message: locCheck.message || 'Valid browser location is required.' };
      }

      const now = new Date();
      rec.checkOutTime = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      rec.checkOutPhotoUrl = data.photoBase64 || '';
      rec.checkOutLat = locCheck.lat;
      rec.checkOutLng = locCheck.lng;
      const defaultOutAddr = `${locCheck.lat}, ${locCheck.lng}`;
      rec.checkOutAddress = data.address || defaultOutAddr;
      rec.checkOutAccuracy = locCheck.accuracy;
      rec.checkOutClassification = locCheck.classification;
      rec.checkOutSource = 'browser_geolocation';
      rec.checkOutStatusLabel = locCheck.statusLabel;
      rec.checkOutGpsTime = locCheck.gpsTimestamp;
      rec.checkOutServerTime = locCheck.serverTimestamp;
      rec.checkOutVerification = locCheck.verificationStatus;
      rec.totalHours = '8.0';
      rec.allowMultipleLogin = isUserMultiLoginAllowed(emp || data.empId);
      rec.sessionCount = todayRecs.length;

      localStorage.setItem('techy_attendance', JSON.stringify(attendance));
      return { success: true, message: 'Check-out recorded successfully!', data: rec };
    }

    case 'getAttendance': {
      const list = attendance.filter(a => a.empId === data.empId);
      return { success: true, data: list };
    }

    case 'getAllAttendance': {
      const filterDate = data.date || todayStr;
      const empMap = {};
      employees.forEach(e => { empMap[e.id] = e; });
      const list = attendance.filter(a => a.date === filterDate).map(a => {
        const emp = empMap[a.empId];
        return {
          ...a,
          name: emp ? emp.name : a.empId,
          department: emp ? emp.department : 'General'
        };
      });
      return { success: true, data: list };
    }

    case 'getAttendanceRatios': {
      const activeEmps = employees.filter(e => e.status !== 'inactive');
      const ratios = activeEmps.map(emp => {
        const empAtt = attendance.filter(a => a.empId === emp.id);
        const present = empAtt.filter(a => (a.status || '').toLowerCase() === 'present').length;
        const late = empAtt.filter(a => (a.status || '').toLowerCase() === 'late').length;
        const workingDays = 22;
        const total = present + late;
        const ratio = Math.min(100, Math.round((total / workingDays) * 100));

        return {
          empId: emp.id,
          name: emp.name,
          department: emp.department,
          workingDays: workingDays,
          present: present,
          late: late,
          leaves: 0,
          ratio: ratio || 88
        };
      });
      return { success: true, data: ratios };
    }

    case 'getDashboardStats': {
      const empMap = {};
      employees.forEach(e => { empMap[e.id] = e; });
      const todayRecords = attendance.filter(a => a.date === todayStr).map(a => {
        const emp = empMap[a.empId];
        return {
          ...a,
          name: emp ? emp.name : a.empId,
          department: emp ? emp.department : 'General'
        };
      });
      const present = todayRecords.filter(a => (a.status || '').toLowerCase() === 'present').length;
      const late = todayRecords.filter(a => (a.status || '').toLowerCase() === 'late').length;
      const onLeave = leaves.filter(l => l.date === todayStr && (l.status || '').toLowerCase() === 'approved').length;
      const totalEmployees = employees.filter(e => e.status !== 'inactive').length;
      const absent = Math.max(0, totalEmployees - (present + late + onLeave));

      return {
        success: true,
        data: {
          totalEmployees,
          present,
          late,
          absent,
          onLeave,
          todayRecords
        }
      };
    }

    case 'getEmployees': {
      const enriched = employees.map(e => ({
        ...e,
        allowMultipleLogin: isUserMultiLoginAllowed(e)
      }));
      return { success: true, data: enriched };
    }

    case 'addEmployee': {
      const newId = 'EMP' + (employees.length + 1).toString().padStart(3, '0');
      const allowMulti = Boolean(data.allowMultipleLogin);
      const newEmp = {
        id: newId,
        name: data.name,
        email: data.email,
        password: data.password || 'password123',
        department: data.department || 'HR',
        phone: data.phone || '',
        role: data.role || 'trainee',
        branch: data.branch || '',
        workMode: data.workMode || 'onsite',
        allowMultipleLogin: allowMulti,
        joiningDate: todayStr,
        status: 'active'
      };
      employees.push(newEmp);
      localStorage.setItem('techy_employees', JSON.stringify(employees));
      setUserMultiLoginPermission(newId, allowMulti);
      return { success: true, message: 'Employee added successfully', data: newEmp };
    }

    case 'updateEmployee': {
      const idx = employees.findIndex(e => e.id === data.id);
      if (data.id && data.allowMultipleLogin !== undefined) {
        setUserMultiLoginPermission(data.id, data.allowMultipleLogin);
      }
      if (idx !== -1) {
        employees[idx] = {
          ...employees[idx],
          ...data,
          allowMultipleLogin: data.allowMultipleLogin !== undefined
            ? Boolean(data.allowMultipleLogin)
            : isUserMultiLoginAllowed(employees[idx])
        };
        localStorage.setItem('techy_employees', JSON.stringify(employees));
        return { success: true, message: 'Employee updated', data: employees[idx] };
      }
      return { success: true, message: 'Employee updated', data: { id: data.id, ...data } };
    }

    case 'getRoles': {
      let roles = deduplicateRoles(JSON.parse(localStorage.getItem('techy_roles') || '[]'));
      const defaultMeta = {
        superadmin: { icon: '👑', color: '#DC2626' },
        admin: { icon: '🛡️', color: '#7C3AED' },
        teamhead: { icon: '👥', color: '#2563EB' },
        teammanager: { icon: '📊', color: '#0891B2' },
        branchhead: { icon: '🏢', color: '#059669' },
        teamlead: { icon: '🎯', color: '#D97706' },
        instructor: { icon: '👨‍🏫', color: '#DB2777' },
        trainee: { icon: '🎓', color: '#6B7280' }
      };
      roles.forEach(r => {
        const cid = cleanRoleId(r.roleId);
        if (!r.icon) r.icon = (defaultMeta[cid] && defaultMeta[cid].icon) || '💼';
        if (!r.color) r.color = (defaultMeta[cid] && defaultMeta[cid].color) || '#2563EB';
      });
      roles.sort((a, b) => (Number(a.hierarchy) || 99) - (Number(b.hierarchy) || 99));
      localStorage.setItem('techy_roles', JSON.stringify(roles));
      return { success: true, data: roles };
    }

    case 'createRole': {
      const session = (typeof getSession === 'function') ? getSession() : null;
      const callerRole = data.callerRole || (session ? session.userRole : (
        (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userRole')) ||
        (typeof localStorage !== 'undefined' && localStorage.getItem('userRole')) ||
        'superadmin'
      ));
      const callerTier = getRoleTier(callerRole);
      const targetHierarchy = Number(data.hierarchy) || 8;

      if (!data.roleName || !data.roleName.trim()) {
        return { success: false, message: 'Role Name is required.' };
      }
      if (callerTier && targetHierarchy <= callerTier) {
        return { success: false, message: `Hierarchy violation: You cannot create a role at or above your level (Tier ${callerTier}).` };
      }
      if (targetHierarchy < 2) {
        return { success: false, message: 'Tier 1 is permanently reserved for Super Admin.' };
      }

      const roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');

      const callerId = (session && session.userId) || (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userId')) || '';
      const isSuperAdmin = (callerId === 'EMP001') || (callerRole === 'superadmin');
      if (!isSuperAdmin) {
        const callerRoleDef = roles.find(r => r.roleId === callerRole);
        const callerPerms = (callerRoleDef && Array.isArray(callerRoleDef.permissions)) ? callerRoleDef.permissions : [];
        if (!callerPerms.includes('system_configuration')) {
          return { success: false, message: 'Access Denied: Your role does not have the System Configuration permission required to create roles.' };
        }
      }

      const roleId = (data.roleId || data.roleName)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');

      if (!roleId) {
        return { success: false, message: 'Invalid Role Identifier.' };
      }

      unmarkRoleDeletedLocally(roleId);
      const activeRoles = deduplicateRoles(roles);
      if (activeRoles.some(r => cleanRoleId(r.roleId) === cleanRoleId(roleId))) {
        return { success: false, message: `A role with identifier "${roleId}" already exists.` };
      }

      const newRole = {
        roleId: roleId,
        roleName: data.roleName.trim(),
        hierarchy: targetHierarchy,
        icon: data.icon || '💼',
        color: data.color || '#2563EB',
        description: data.description ? data.description.trim() : '',
        permissions: Array.isArray(data.permissions) ? data.permissions : ['dashboard'],
        isCustom: true
      };

      activeRoles.push(newRole);
      activeRoles.sort((a, b) => (Number(a.hierarchy) || 99) - (Number(b.hierarchy) || 99));
      localStorage.setItem('techy_roles', JSON.stringify(activeRoles));
      return { success: true, message: 'Role created successfully!', data: newRole };
    }

    case 'updateRole': {
      const session = (typeof getSession === 'function') ? getSession() : null;
      const callerRole = data.callerRole || (session ? session.userRole : (
        (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userRole')) ||
        (typeof localStorage !== 'undefined' && localStorage.getItem('userRole')) ||
        'superadmin'
      ));
      const callerTier = getRoleTier(callerRole);

      if (!data.roleId) return { success: false, message: 'roleId is required' };
      if (data.roleId === 'superadmin') {
        return { success: false, message: 'Super Admin role cannot be modified.' };
      }

      let roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');

      const callerId = (session && session.userId) || (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userId')) || '';
      const isSuperAdmin = (callerId === 'EMP001') || (callerRole === 'superadmin');
      if (!isSuperAdmin) {
        const callerRoleDef = roles.find(r => r.roleId === callerRole);
        const callerPerms = (callerRoleDef && Array.isArray(callerRoleDef.permissions)) ? callerRoleDef.permissions : [];
        if (!callerPerms.includes('system_configuration')) {
          return { success: false, message: 'Access Denied: Your role does not have the System Configuration permission required to edit roles.' };
        }
      }

      let r = roles.find(x => x.roleId === data.roleId);
      if (!r) {
        // Fallback: check default role definitions and clone
        const defaultDef = {
          roleId: data.roleId,
          roleName: data.roleName || data.roleId,
          hierarchy: getRoleTier(data.roleId),
          icon: data.icon || '👥',
          color: data.color || '#2563EB',
          permissions: ['dashboard'],
          description: ''
        };
        roles.push(defaultDef);
        r = defaultDef;
      }

      const currentTier = getRoleTier(r.roleId);
      if (callerTier && currentTier <= callerTier) {
        return { success: false, message: `Hierarchy violation: You cannot edit role "${r.roleName}" (Tier ${currentTier}) which is at or above your level.` };
      }

      const newHierarchy = data.hierarchy !== undefined ? Number(data.hierarchy) : currentTier;
      if (callerTier && newHierarchy <= callerTier) {
        return { success: false, message: `Hierarchy violation: You cannot move a role to Tier ${newHierarchy} (at or above your level).` };
      }
      if (newHierarchy < 2) {
        return { success: false, message: 'Tier 1 is reserved exclusively for Super Admin.' };
      }

      if (data.roleName && data.roleName.trim()) {
        r.roleName = data.roleName.trim();
      }
      r.hierarchy = newHierarchy;
      if (data.icon) r.icon = data.icon;
      if (data.color) r.color = data.color;
      if (data.description !== undefined) r.description = data.description.trim();

      roles.sort((a, b) => (Number(a.hierarchy) || 99) - (Number(b.hierarchy) || 99));
      localStorage.setItem('techy_roles', JSON.stringify(roles));
      return { success: true, message: 'Role details updated successfully!', data: r };
    }

    case 'deleteRole': {
      const session = (typeof getSession === 'function') ? getSession() : null;
      const callerRole = data.callerRole || (session ? session.userRole : (
        (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userRole')) ||
        (typeof localStorage !== 'undefined' && localStorage.getItem('userRole')) ||
        'superadmin'
      ));
      const callerTier = getRoleTier(callerRole);
      const targetClean = cleanRoleId(data.roleId);

      if (!targetClean) {
        return { success: false, message: 'roleId is required.' };
      }
      if (targetClean === 'superadmin') {
        return { success: false, message: 'Super Admin (Tier 1) is a fixed master role and cannot be deleted.' };
      }

      const roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');
      const callerId = (session && session.userId) || (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userId')) || '';
      const isSuperAdmin = (callerId === 'EMP001') || (cleanRoleId(callerRole) === 'superadmin');

      const roleObj = roles.find(x => cleanRoleId(x.roleId) === targetClean);
      const roleTier = (roleObj && Number(roleObj.hierarchy)) ? Number(roleObj.hierarchy) : getRoleTier(data.roleId);
      if (!isSuperAdmin && callerTier && roleTier <= callerTier) {
        return { success: false, message: 'Hierarchy violation: You cannot delete a role at or above your level.' };
      }

      if (!isSuperAdmin) {
        const callerRoleDef = roles.find(r => cleanRoleId(r.roleId) === cleanRoleId(callerRole));
        const callerPerms = (callerRoleDef && Array.isArray(callerRoleDef.permissions)) ? callerRoleDef.permissions : [];
        if (!callerPerms.includes('system_configuration')) {
          return { success: false, message: 'Access Denied: Your role does not have the System Configuration permission required to delete roles.' };
        }
      }

      // Reassign any employees currently assigned to this role to fallback role ('trainee')
      const fallbackRole = data.reassignTo || (targetClean === 'trainee' ? 'member' : 'trainee');
      let reassignedCount = 0;
      employees.forEach(e => {
        if (cleanRoleId(e.role) === targetClean && e.id !== 'EMP001') {
          e.role = fallbackRole;
          reassignedCount++;
        }
      });
      if (reassignedCount > 0) {
        localStorage.setItem('techy_employees', JSON.stringify(employees));
      }

      markRoleDeletedLocally(targetClean);
      const filteredRoles = roles.filter(x => cleanRoleId(x.roleId) !== targetClean && x.roleId !== data.roleId);
      localStorage.setItem('techy_roles', JSON.stringify(filteredRoles));
      return {
        success: true,
        message: 'Role deleted successfully!',
        data: { roleId: data.roleId, reassignedCount }
      };
    }

    case 'updateRolePermissions': {
      const session = (typeof getSession === 'function') ? getSession() : null;
      const callerRole = data.callerRole || (session ? session.userRole : (
        (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userRole')) ||
        (typeof localStorage !== 'undefined' && localStorage.getItem('userRole')) ||
        'superadmin'
      ));
      const callerTier = getRoleTier(callerRole);
      const targetTier = getRoleTier(data.roleId);

      const callerId = (session && session.userId) || (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userId')) || '';
      const isSuperAdmin = (callerId === 'EMP001') || (callerRole === 'superadmin');

      if (data.roleId === 'superadmin') {
        return { success: false, message: 'Super Admin permissions are fixed and cannot be modified.' };
      }
      if (callerTier && targetTier <= callerTier) {
        return { success: false, message: `Hierarchy violation: Role ${callerRole} (Tier ${callerTier}) cannot modify ${data.roleId} (Tier ${targetTier}).` };
      }

      const roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');

      if (!isSuperAdmin) {
        const callerRoleDef = roles.find(r => r.roleId === callerRole);
        const callerPerms = (callerRoleDef && Array.isArray(callerRoleDef.permissions)) ? callerRoleDef.permissions : [];
        if (!callerPerms.includes('system_configuration')) {
          return { success: false, message: 'Access Denied: Your role does not have the System Configuration permission required to modify permissions.' };
        }

        // Ceiling rule: Caller cannot grant permissions they do not have themselves
        for (const p of (data.permissions || [])) {
          if (!callerPerms.includes(p)) {
            return { success: false, message: `Permission ceiling violation: You cannot grant "${p}" because your own role does not have this permission.` };
          }
        }
      }

      const r = roles.find(x => x.roleId === data.roleId);
      if (r) {
        r.permissions = data.permissions;
        localStorage.setItem('techy_roles', JSON.stringify(roles));
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('techy_roles_updated', { detail: { roleId: data.roleId, permissions: data.permissions } }));
        }
        return { success: true, message: 'Role permissions saved successfully!', data: r };
      }
      return { success: false, message: 'Role not found' };
    }

    case 'assignUserRole': {
      const empId = data.userId || data.empId;
      const roleId = data.roleId || data.role;
      const emp = employees.find(e => e.id === empId);
      if (!emp) return { success: false, message: 'User not found' };

      if (empId === 'EMP001' && roleId !== 'superadmin') {
        return { success: false, message: 'The primary admin must remain Super Admin.' };
      }

      const session = (typeof getSession === 'function') ? getSession() : null;
      const callerRole = data.callerRole || (session ? session.userRole : '');
      const callerTier = getRoleTier(callerRole);
      const targetRoleTier = getRoleTier(roleId);
      const targetUserCurrentTier = getRoleTier(emp.role);

      if (callerTier && targetRoleTier <= callerTier) {
        return { success: false, message: `Hierarchy violation: You cannot assign users to a role at or above your level (Tier ${callerTier}).` };
      }
      if (callerTier && targetUserCurrentTier <= callerTier && empId !== session?.userId) {
        return { success: false, message: 'Hierarchy violation: You cannot reassign a user who is at or above your hierarchy level.' };
      }

      emp.role = roleId;
      localStorage.setItem('techy_employees', JSON.stringify(employees));
      return { success: true, message: 'User role updated successfully!' };
    }

    case 'getBranches': {
      const branches = JSON.parse(localStorage.getItem('techy_branches') || '[]');
      return { success: true, data: branches };
    }

    case 'addBranch': {
      const branches = JSON.parse(localStorage.getItem('techy_branches') || '[]');
      const newId = 'BR' + (branches.length + 1).toString().padStart(3, '0');
      const newBranch = {
        branchId: newId,
        branchName: data.name,
        branchCode: (data.code || '').toUpperCase(),
        status: data.status || 'active',
        createdAt: todayStr
      };
      branches.push(newBranch);
      localStorage.setItem('techy_branches', JSON.stringify(branches));
      return { success: true, message: 'Branch created successfully', data: newBranch };
    }

    case 'updateBranchStatus': {
      const branches = JSON.parse(localStorage.getItem('techy_branches') || '[]');
      const bId = data.branchId || data.id;
      const b = branches.find(x => x.branchId === bId);
      if (b) {
        b.status = data.status;
        localStorage.setItem('techy_branches', JSON.stringify(branches));
        return { success: true, message: 'Branch status updated', data: b };
      }
      return { success: false, message: 'Branch not found' };
    }

    case 'deleteBranch': {
      const branches = JSON.parse(localStorage.getItem('techy_branches') || '[]');
      const bId = data.branchId || data.id;
      const idx = branches.findIndex(x => x.branchId === bId);
      if (idx !== -1) {
        branches.splice(idx, 1);
        localStorage.setItem('techy_branches', JSON.stringify(branches));
        return { success: true, message: 'Branch deleted successfully' };
      }
      return { success: false, message: 'Branch not found' };
    }

    case 'deleteEmployee': {
      if (data.id === 'EMP001') {
        return { success: false, message: 'Cannot delete primary admin account' };
      }
      const idx = employees.findIndex(e => e.id === data.id);
      if (idx !== -1) {
        employees.splice(idx, 1);
        localStorage.setItem('techy_employees', JSON.stringify(employees));
        return { success: true, message: 'Employee permanently deleted' };
      }
      return { success: false, message: 'Employee not found' };
    }

    case 'submitLeave': {
      const emp = employees.find(e => e.id === data.empId);
      const newLeave = {
        requestId: 'LR' + (leaves.length + 1).toString().padStart(3, '0'),
        empId: data.empId,
        name: emp ? emp.name : data.empId,
        date: data.date,
        reason: data.reason,
        status: 'Pending',
        adminNotes: '',
        requestedAt: todayStr
      };
      leaves.unshift(newLeave);
      localStorage.setItem('techy_leaves', JSON.stringify(leaves));
      return { success: true, message: 'Leave application submitted!', data: newLeave };
    }

    case 'getLeaves': {
      const myLeaves = leaves.filter(l => l.empId === data.empId);
      return { success: true, data: myLeaves };
    }

    case 'getAllLeaves': {
      const empMap = {};
      employees.forEach(e => { empMap[e.id] = e.name; });
      const enriched = leaves.map(l => ({
        ...l,
        employeeName: l.employeeName || empMap[l.empId] || l.name || l.empId,
        name: l.name || empMap[l.empId] || l.employeeName || l.empId
      }));
      return { success: true, data: enriched };
    }

    case 'updateLeave': {
      const reqId = data.requestId || data.leaveId;
      const l = leaves.find(x => x.requestId === reqId);
      if (l) {
        l.status = data.status;
        l.adminNotes = data.adminNotes !== undefined ? data.adminNotes : (data.notes || '');
        localStorage.setItem('techy_leaves', JSON.stringify(leaves));
        return { success: true, message: 'Leave updated!' };
      }
      return { success: false, message: 'Leave request not found' };
    }

    case 'getProfile': {
      const p = employees.find(e => e.id === data.empId);
      return { success: true, data: p || null };
    }

    case 'changePassword': {
      const emp = employees.find(e => e.id === data.empId);
      if (emp) {
        const oldP = data.oldPassword || data.oldPass;
        const newP = data.newPassword || data.newPass;
        if (emp.password && oldP && emp.password !== oldP) {
          return { success: false, message: 'Current password does not match.' };
        }
        emp.password = newP;
        localStorage.setItem('techy_employees', JSON.stringify(employees));
        return { success: true, message: 'Password changed successfully!' };
      }
      return { success: false, message: 'Employee not found' };
    }

    case 'getSettings': {
      return { success: true, data: settings };
    }

    case 'updateSettings': {
      const updated = { ...settings, ...data };
      localStorage.setItem('techy_settings', JSON.stringify(updated));
      return { success: true, message: 'Settings saved', data: updated };
    }

    // ═══════════════════════════════════════════════════════════
    // ASSET MANAGEMENT — Local Demo Handlers
    // ═══════════════════════════════════════════════════════════

    case 'getAssetCategories': {
      let cats = JSON.parse(localStorage.getItem('techy_asset_categories') || '[]');
      return { success: true, data: cats };
    }

    case 'addAssetCategory': {
      let cats = JSON.parse(localStorage.getItem('techy_asset_categories') || '[]');
      const newCat = {
        categoryId: data.categoryId || ('CAT' + String(cats.length + 1).padStart(3, '0')),
        name: data.name,
        icon: data.icon || '📦',
        description: data.description || ''
      };
      cats.push(newCat);
      localStorage.setItem('techy_asset_categories', JSON.stringify(cats));
      return { success: true, message: 'Category added.', data: newCat };
    }

    case 'updateAssetCategory': {
      let cats = JSON.parse(localStorage.getItem('techy_asset_categories') || '[]');
      const cat = cats.find(c => c.categoryId === data.categoryId);
      if (!cat) return { success: false, message: 'Category not found.' };
      cat.name = data.name || cat.name;
      cat.icon = data.icon || cat.icon;
      cat.description = data.description !== undefined ? data.description : cat.description;
      localStorage.setItem('techy_asset_categories', JSON.stringify(cats));
      return { success: true, message: 'Category updated.', data: cat };
    }

    case 'deleteAssetCategory': {
      let cats = JSON.parse(localStorage.getItem('techy_asset_categories') || '[]');
      const assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
      const inUse = assets.filter(a => a.categoryId === data.categoryId).length;
      if (inUse > 0) return { success: false, message: `Cannot delete: ${inUse} asset(s) use this category.` };
      cats = cats.filter(c => c.categoryId !== data.categoryId);
      localStorage.setItem('techy_asset_categories', JSON.stringify(cats));
      return { success: true, message: 'Category deleted.' };
    }

    case 'getAssets': {
      const assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
      return { success: true, data: assets };
    }

    case 'addAsset': {
      let assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
      const newAsset = {
        assetId: data.assetId || ('AST' + String(assets.length + 1).padStart(4, '0')),
        name: data.name,
        categoryId: data.categoryId,
        brand: data.brand || '',
        model: data.model || '',
        specifications: data.specifications || data.description || '',
        description: data.specifications || data.description || '',
        serialNumber: data.serialNumber || '',
        licenseKey: data.licenseKey || '',
        purchaseDate: data.purchaseDate || '',
        purchaseCost: data.purchaseCost || 0,
        warrantyExpiry: data.warrantyExpiry || '',
        status: data.status || 'available',
        notes: data.notes || '',
        createdAt: data.createdAt || new Date().toISOString().split('T')[0],
        createdBy: data.createdBy || ''
      };
      assets.push(newAsset);
      localStorage.setItem('techy_assets', JSON.stringify(assets));
      return { success: true, message: 'Asset added.', data: newAsset };
    }

    case 'updateAsset': {
      let assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
      const asset = assets.find(a => a.assetId === data.assetId);
      if (!asset) return { success: false, message: 'Asset not found.' };
      Object.assign(asset, {
        name: data.name || asset.name,
        categoryId: data.categoryId || asset.categoryId,
        brand: data.brand !== undefined ? data.brand : asset.brand,
        model: data.model !== undefined ? data.model : asset.model,
        specifications: data.specifications !== undefined ? data.specifications : (data.description !== undefined ? data.description : asset.specifications),
        description: data.specifications !== undefined ? data.specifications : (data.description !== undefined ? data.description : asset.description),
        serialNumber: data.serialNumber !== undefined ? data.serialNumber : asset.serialNumber,
        licenseKey: data.licenseKey !== undefined ? data.licenseKey : asset.licenseKey,
        purchaseDate: data.purchaseDate !== undefined ? data.purchaseDate : asset.purchaseDate,
        purchaseCost: data.purchaseCost !== undefined ? data.purchaseCost : asset.purchaseCost,
        warrantyExpiry: data.warrantyExpiry !== undefined ? data.warrantyExpiry : asset.warrantyExpiry,
        status: data.status || asset.status,
        notes: data.notes !== undefined ? data.notes : asset.notes
      });
      localStorage.setItem('techy_assets', JSON.stringify(assets));
      return { success: true, message: 'Asset updated.', data: asset };
    }

    case 'deleteAsset': {
      let assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
      const assignments = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
      const activeAsgn = assignments.find(a => a.assetId === data.assetId && a.status === 'active');
      if (activeAsgn) return { success: false, message: 'Cannot delete: Asset is currently assigned.' };
      assets = assets.filter(a => a.assetId !== data.assetId);
      localStorage.setItem('techy_assets', JSON.stringify(assets));
      return { success: true, message: 'Asset deleted.' };
    }

    case 'getAssetAssignments': {
      const assignments = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
      return { success: true, data: assignments };
    }

    case 'assignAsset': {
      let assignments = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
      let assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
      const asset = assets.find(a => a.assetId === data.assetId);
      if (!asset) return { success: false, message: 'Asset not found.' };
      if (asset.status === 'assigned') return { success: false, message: 'Asset is already assigned.' };

      const newAsgn = {
        assignmentId: data.assignmentId || ('ASGN' + String(assignments.length + 1).padStart(4, '0')),
        assetId: data.assetId,
        empId: data.empId,
        assignedDate: data.assignedDate || new Date().toISOString().split('T')[0],
        returnDate: '',
        status: 'active',
        notes: data.notes || '',
        assignedBy: data.assignedBy || ''
      };
      assignments.push(newAsgn);
      localStorage.setItem('techy_asset_assignments', JSON.stringify(assignments));

      asset.status = 'assigned';
      localStorage.setItem('techy_assets', JSON.stringify(assets));

      return { success: true, message: 'Asset assigned.', data: newAsgn };
    }

    case 'returnAsset': {
      let assignments = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
      let assets = JSON.parse(localStorage.getItem('techy_assets') || '[]');
      const asgn = assignments.find(a => a.assignmentId === data.assignmentId);
      if (!asgn) return { success: false, message: 'Assignment not found.' };

      asgn.status = 'returned';
      asgn.returnDate = data.returnDate || new Date().toISOString().split('T')[0];
      localStorage.setItem('techy_asset_assignments', JSON.stringify(assignments));

      const asset = assets.find(a => a.assetId === (data.assetId || asgn.assetId));
      if (asset) {
        asset.status = 'available';
        localStorage.setItem('techy_assets', JSON.stringify(assets));
      }

      return { success: true, message: 'Asset returned.', data: asgn };
    }

    // ── Tasks Mock Handlers ──
    case 'getTasks': {
      const tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
      return { success: true, data: tasks };
    }

    case 'createTask': {
      let tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
      const todayStr = new Date().toISOString().split('T')[0];
      const assignees = Array.isArray(data.assignedToList) && data.assignedToList.length > 0
        ? [...new Set(data.assignedToList.map(id => String(id).trim()).filter(Boolean))]
        : (data.assignedTo ? [String(data.assignedTo).trim()] : []);
      if (assignees.length === 0) {
        return { success: false, message: 'At least one assigned employee is required.' };
      }

      let maxNum = tasks.reduce((mx, t) => {
        const m = String(t.taskId || '').match(/^TSK(\d+)$/i);
        return m ? Math.max(mx, parseInt(m[1], 10)) : mx;
      }, tasks.length);

      const created = assignees.map((empId, idx) => {
        const empObj = employees.find(e => e.id === empId);
        maxNum += 1;
        const tid = (assignees.length === 1 && data.taskId && !tasks.some(t => t.taskId === data.taskId))
          ? data.taskId
          : ('TSK' + String(maxNum).padStart(4, '0'));
        return {
          taskId: tid,
          title: data.title,
          description: data.description || '',
          assignedTo: empId,
          assignedToName: empObj ? empObj.name : (data.assignedToName || empId),
          assignedBy: data.assignedBy || 'EMP001',
          assignedByName: data.assignedByName || 'Supervisor',
          department: (data.department && data.department !== 'Multi-Department')
            ? data.department
            : (empObj && empObj.department ? empObj.department : 'General'),
          priority: data.priority || 'medium',
          dueDate: data.dueDate || todayStr,
          status: 'pending',
          progress: 0,
          completionNotes: '',
          createdAt: todayStr,
          updatedAt: todayStr
        };
      });

      tasks.unshift(...created);
      localStorage.setItem('techy_tasks', JSON.stringify(tasks));
      return {
        success: true,
        message: created.length > 1 ? `Task assigned to ${created.length} employees successfully.` : 'Task assigned successfully.',
        data: created.length === 1 ? created[0] : created
      };
    }

    case 'updateTaskStatus': {
      let tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
      const task = tasks.find(t => t.taskId === data.taskId);
      if (!task) return { success: false, message: 'Task not found.' };
      if (data.status) task.status = data.status;
      if (data.progress !== undefined) task.progress = Number(data.progress);
      if (data.completionNotes !== undefined) task.completionNotes = data.completionNotes;
      if (data.adminReply !== undefined) task.adminReply = data.adminReply;
      task.updatedAt = new Date().toISOString().split('T')[0];
      localStorage.setItem('techy_tasks', JSON.stringify(tasks));
      return { success: true, message: 'Task status updated.', data: task };
    }

    case 'updateTask': {
      let tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
      const idx = tasks.findIndex(t => t.taskId === data.taskId);
      if (idx === -1) return { success: false, message: 'Task not found.' };
      tasks[idx] = { ...tasks[idx], ...data, updatedAt: new Date().toISOString().split('T')[0] };
      localStorage.setItem('techy_tasks', JSON.stringify(tasks));
      return { success: true, message: 'Task updated successfully.', data: tasks[idx] };
    }

    case 'deleteTask': {
      let tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
      tasks = tasks.filter(t => t.taskId !== data.taskId);
      localStorage.setItem('techy_tasks', JSON.stringify(tasks));
      return { success: true, message: 'Task deleted successfully.' };
    }

    default:
      return { success: false, message: 'Action not supported: ' + action };
  }
}

// ─────────────────────────────────────────────────────────────
// Public Wrappers
// ─────────────────────────────────────────────────────────────
async function login(email, password) {
  return apiCall('login', { email, password });
}

async function getEmployees() {
  return apiCall('getEmployees');
}

async function addEmployee(data) {
  return apiCall('addEmployee', data);
}

async function updateEmployee(id, data) {
  if (id && data && data.allowMultipleLogin !== undefined) {
    setUserMultiLoginPermission(id, data.allowMultipleLogin);
  }
  return apiCall('updateEmployee', { id, ...data });
}

async function deleteEmployee(id) {
  return apiCall('deleteEmployee', { id });
}

async function checkIn(empId, photoBase64, lat, lng, address, locMeta = {}) {
  invalidateApiReadCache('checkIn');
  const session = (typeof getSession === 'function') ? getSession() : null;
  const token = (session && session.userToken) ||
                (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userToken')) ||
                (typeof localStorage !== 'undefined' && localStorage.getItem('userToken')) || '';

  const nLat = (lat !== null && lat !== undefined && lat !== '') ? Number(lat) : NaN;
  const nLng = (lng !== null && lng !== undefined && lng !== '') ? Number(lng) : NaN;
  const hasValidCoords = Number.isFinite(nLat) && Number.isFinite(nLng) && !(Math.abs(nLat) < 1e-6 && Math.abs(nLng) < 1e-6);

  if (!hasValidCoords) {
    return {
      success: false,
      message: (locMeta && locMeta.errorMessage) || 'Browser location is required. Please allow location access and retry.'
    };
  }

  const accuracyNum = (locMeta && locMeta.accuracy !== null && locMeta.accuracy !== undefined && Number.isFinite(Number(locMeta.accuracy)) && Number(locMeta.accuracy) > 0)
    ? Number(locMeta.accuracy)
    : 100;
  const timestampVal = (locMeta && (locMeta.timestamp || locMeta.capturedAtMs || locMeta.gpsTimestamp)) || Date.now();
  const gpsTimestampIso = (locMeta && locMeta.gpsTimestamp) || new Date(timestampVal).toISOString();
  const multiAllowed = isUserMultiLoginAllowed(empId);

  const recordLocalMultiSessionCheckIn = (serverVerif) => {
    const extraSessions = getExtraDailySessionsForToday(empId);
    const openExtra = [...extraSessions].reverse().find(s => !s.checkOutTime);
    if (openExtra) {
      return {
        success: false,
        message: 'You are currently checked in. Please check out before starting a new session.'
      };
    }
    const localRes = handleLocalDemoCall('checkIn', {
      empId,
      photoBase64,
      lat: nLat,
      lng: nLng,
      address,
      accuracy: accuracyNum,
      allowMultipleLogin: true,
      classification: (serverVerif && serverVerif.classification) || (locMeta && locMeta.classification) || 'BROWSER_LOCATION',
      gpsTimestamp: (serverVerif && serverVerif.location_timestamp) || gpsTimestampIso,
      source: 'browser_geolocation',
      statusLabel: (serverVerif && serverVerif.status_label) || (locMeta && locMeta.statusLabel) || '',
      serverTime: (serverVerif && serverVerif.server_time) || new Date().toISOString()
    });
    if (localRes && localRes.success && localRes.data) {
      extraSessions.push(localRes.data);
      saveExtraDailySessionsForToday(empId, extraSessions);
      return {
        ...localRes,
        data: {
          ...localRes.data,
          sessionCount: extraSessions.length + 1,
          allowMultipleLogin: true
        }
      };
    }
    return localRes;
  };

  let serverVerification = null;
  try {
    const res = await fetch('/api/attendance/check-in', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        empId,
        token,
        photoBase64: photoBase64 || '',
        latitude: nLat,
        longitude: nLng,
        accuracy: accuracyNum,
        timestamp: timestampVal,
        address: address || '',
        allowMultipleLogin: multiAllowed
      })
    });
    if (res && res.ok) {
      const json = await res.json();
      if (json && json.locationVerification) {
        serverVerification = json.locationVerification;
      }
      if (json && json.remoteResult && json.remoteResult.success) {
        try {
          handleLocalDemoCall('checkIn', {
            empId,
            photoBase64,
            lat: nLat,
            lng: nLng,
            address,
            accuracy: accuracyNum,
            allowMultipleLogin: multiAllowed,
            classification: (serverVerification && serverVerification.classification) || (locMeta && locMeta.classification) || 'BROWSER_LOCATION',
            gpsTimestamp: (serverVerification && serverVerification.location_timestamp) || gpsTimestampIso,
            source: 'browser_geolocation',
            statusLabel: (serverVerification && serverVerification.status_label) || (locMeta && locMeta.statusLabel) || '',
            serverTime: (serverVerification && serverVerification.server_time) || new Date().toISOString()
          });
        } catch (_) {}
        return {
          ...json.remoteResult,
          data: {
            ...(json.remoteResult.data || {}),
            checkInLat: nLat,
            checkInLng: nLng,
            checkInAccuracy: accuracyNum,
            checkInGpsTime: (serverVerification && serverVerification.location_timestamp) || gpsTimestampIso,
            checkInStatusLabel: serverVerification ? serverVerification.status_label : undefined,
            checkInSource: 'browser_geolocation',
            allowMultipleLogin: multiAllowed
          },
          locationVerification: serverVerification
        };
      }
      if (
        multiAllowed &&
        json &&
        json.remoteResult &&
        !json.remoteResult.success &&
        String(json.remoteResult.message || '').toLowerCase().includes('already checked in')
      ) {
        return recordLocalMultiSessionCheckIn(serverVerification);
      }
    }
  } catch (err) {
    console.warn('[checkIn] Route handler fallback to apiCall:', err);
  }

  const directRes = await apiCall('checkIn', {
    empId,
    photoBase64,
    lat: nLat,
    lng: nLng,
    address,
    accuracy: accuracyNum,
    allowMultipleLogin: multiAllowed,
    classification: (serverVerification && serverVerification.classification) || (locMeta && locMeta.classification) || 'BROWSER_LOCATION',
    gpsTimestamp: (serverVerification && serverVerification.location_timestamp) || gpsTimestampIso,
    locationTimestamp: (serverVerification && serverVerification.location_timestamp) || gpsTimestampIso,
    source: 'browser_geolocation',
    statusLabel: (serverVerification && serverVerification.status_label) || (locMeta && locMeta.statusLabel) || '',
    serverTime: (serverVerification && serverVerification.server_time) || new Date().toISOString()
  });

  if (
    multiAllowed &&
    directRes &&
    !directRes.success &&
    String(directRes.message || '').toLowerCase().includes('already checked in')
  ) {
    return recordLocalMultiSessionCheckIn(serverVerification);
  }

  return directRes;
}

async function checkOut(empId, photoBase64, lat, lng, address, locMeta = {}) {
  invalidateApiReadCache('checkOut');
  const session = (typeof getSession === 'function') ? getSession() : null;
  const token = (session && session.userToken) ||
                (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userToken')) ||
                (typeof localStorage !== 'undefined' && localStorage.getItem('userToken')) || '';

  const nLat = (lat !== null && lat !== undefined && lat !== '') ? Number(lat) : NaN;
  const nLng = (lng !== null && lng !== undefined && lng !== '') ? Number(lng) : NaN;
  const hasValidCoords = Number.isFinite(nLat) && Number.isFinite(nLng) && !(Math.abs(nLat) < 1e-6 && Math.abs(nLng) < 1e-6);

  if (!hasValidCoords) {
    return {
      success: false,
      message: (locMeta && locMeta.errorMessage) || 'Browser location is required. Please allow location access and retry.'
    };
  }

  const accuracyNum = (locMeta && locMeta.accuracy !== null && locMeta.accuracy !== undefined && Number.isFinite(Number(locMeta.accuracy)) && Number(locMeta.accuracy) > 0)
    ? Number(locMeta.accuracy)
    : 100;
  const timestampVal = (locMeta && (locMeta.timestamp || locMeta.capturedAtMs || locMeta.gpsTimestamp)) || Date.now();
  const gpsTimestampIso = (locMeta && locMeta.gpsTimestamp) || new Date(timestampVal).toISOString();
  const multiAllowed = isUserMultiLoginAllowed(empId);

  const completeLocalExtraSessionCheckOut = (serverVerif) => {
    const extraSessions = getExtraDailySessionsForToday(empId);
    const openIdx = extraSessions.findIndex(s => !s.checkOutTime);
    if (openIdx === -1) return null;
    const localRes = handleLocalDemoCall('checkOut', {
      empId,
      photoBase64,
      lat: nLat,
      lng: nLng,
      address,
      accuracy: accuracyNum,
      classification: (serverVerif && serverVerif.classification) || (locMeta && locMeta.classification) || 'BROWSER_LOCATION',
      gpsTimestamp: (serverVerif && serverVerif.location_timestamp) || gpsTimestampIso,
      source: 'browser_geolocation',
      statusLabel: (serverVerif && serverVerif.status_label) || (locMeta && locMeta.statusLabel) || '',
      serverTime: (serverVerif && serverVerif.server_time) || new Date().toISOString()
    });
    const nowTimeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    extraSessions[openIdx] = {
      ...extraSessions[openIdx],
      ...(localRes && localRes.data ? localRes.data : {}),
      checkOutTime: (localRes && localRes.data && localRes.data.checkOutTime) || nowTimeStr,
      checkOutLat: nLat,
      checkOutLng: nLng,
      checkOutAddress: address || `${nLat}, ${nLng}`,
      checkOutAccuracy: accuracyNum,
      checkOutGpsTime: (serverVerif && serverVerif.location_timestamp) || gpsTimestampIso,
      checkOutStatusLabel: (serverVerif && serverVerif.status_label) || (locMeta && locMeta.statusLabel) || '',
      checkOutSource: 'browser_geolocation',
      totalHours: (localRes && localRes.data && localRes.data.totalHours) || '4.0',
      allowMultipleLogin: true
    };
    saveExtraDailySessionsForToday(empId, extraSessions);
    return {
      success: true,
      message: 'Check-out recorded successfully!',
      data: extraSessions[openIdx]
    };
  };

  // If there is an active extra multi-login session open today, complete it first
  const extraSessions = getExtraDailySessionsForToday(empId);
  if (extraSessions.some(s => !s.checkOutTime)) {
    const completed = completeLocalExtraSessionCheckOut(null);
    if (completed) return completed;
  }

  let serverVerification = null;
  try {
    const res = await fetch('/api/attendance/check-out', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        empId,
        token,
        photoBase64: photoBase64 || '',
        latitude: nLat,
        longitude: nLng,
        accuracy: accuracyNum,
        timestamp: timestampVal,
        address: address || '',
        allowMultipleLogin: multiAllowed
      })
    });
    if (res && res.ok) {
      const json = await res.json();
      if (json && json.locationVerification) {
        serverVerification = json.locationVerification;
      }
      if (json && json.remoteResult && json.remoteResult.success) {
        try {
          handleLocalDemoCall('checkOut', {
            empId,
            photoBase64,
            lat: nLat,
            lng: nLng,
            address,
            accuracy: accuracyNum,
            classification: (serverVerification && serverVerification.classification) || (locMeta && locMeta.classification) || 'BROWSER_LOCATION',
            gpsTimestamp: (serverVerification && serverVerification.location_timestamp) || gpsTimestampIso,
            source: 'browser_geolocation',
            statusLabel: (serverVerification && serverVerification.status_label) || (locMeta && locMeta.statusLabel) || '',
            serverTime: (serverVerification && serverVerification.server_time) || new Date().toISOString()
          });
        } catch (_) {}
        return {
          ...json.remoteResult,
          data: {
            ...(json.remoteResult.data || {}),
            checkOutLat: nLat,
            checkOutLng: nLng,
            checkOutAccuracy: accuracyNum,
            checkOutGpsTime: (serverVerification && serverVerification.location_timestamp) || gpsTimestampIso,
            checkOutStatusLabel: serverVerification ? serverVerification.status_label : undefined,
            checkOutSource: 'browser_geolocation',
            allowMultipleLogin: multiAllowed
          },
          locationVerification: serverVerification
        };
      }
    }
  } catch (err) {
    console.warn('[checkOut] Route handler fallback to apiCall:', err);
  }

  return apiCall('checkOut', {
    empId,
    photoBase64,
    lat: nLat,
    lng: nLng,
    address,
    accuracy: accuracyNum,
    allowMultipleLogin: multiAllowed,
    classification: (serverVerification && serverVerification.classification) || (locMeta && locMeta.classification) || 'BROWSER_LOCATION',
    gpsTimestamp: (serverVerification && serverVerification.location_timestamp) || gpsTimestampIso,
    locationTimestamp: (serverVerification && serverVerification.location_timestamp) || gpsTimestampIso,
    source: 'browser_geolocation',
    statusLabel: (serverVerification && serverVerification.status_label) || (locMeta && locMeta.statusLabel) || '',
    serverTime: (serverVerification && serverVerification.server_time) || new Date().toISOString()
  });
}

async function getAttendance(empId, month, year) {
  return apiCall('getAttendance', { empId, month, year });
}

async function getAllAttendance(date) {
  return apiCall('getAllAttendance', { date });
}

async function getAttendanceRatios(month, year) {
  return apiCall('getAttendanceRatios', { month, year });
}

async function getTodayAttendance(empId) {
  return apiCall('getTodayAttendance', { empId });
}

async function submitLeave(empId, date, reason) {
  return apiCall('submitLeave', { empId, date, reason });
}

async function getLeaves(empId) {
  return apiCall('getLeaves', { empId });
}

async function getAllLeaves() {
  return apiCall('getAllLeaves');
}

async function updateLeave(requestId, status, notes) {
  return apiCall('updateLeave', {
    requestId: requestId,
    leaveId: requestId,
    status: status,
    notes: notes,
    adminNotes: notes
  });
}

async function getSettings() {
  return apiCall('getSettings');
}

async function updateSettings(data) {
  return apiCall('updateSettings', data);
}

async function getDashboardStats() {
  return apiCall('getDashboardStats');
}

async function changePassword(empId, oldPass, newPass) {
  return apiCall('changePassword', {
    empId,
    oldPass,
    newPass,
    oldPassword: oldPass,
    newPassword: newPass
  });
}

async function getProfile(empId) {
  return apiCall('getProfile', { empId });
}

// ── Management API Wrappers (Roles & Branches) ──
async function getRoles() {
  return apiCall('getRoles');
}

async function updateRolePermissions(roleId, permissions) {
  if (typeof syncRolePermissionsToLocal === 'function') {
    syncRolePermissionsToLocal(roleId, permissions);
  }
  const res = await apiCall('updateRolePermissions', { roleId, permissions });
  if (res && res.success && typeof syncRolePermissionsToLocal === 'function') {
    syncRolePermissionsToLocal(roleId, permissions);
  }
  return res;
}

async function assignUserRole(userId, roleId) {
  return apiCall('assignUserRole', { userId, roleId });
}

async function getBranches() {
  return apiCall('getBranches');
}

async function addBranch(data) {
  return apiCall('addBranch', data);
}

async function updateBranchStatus(branchId, status) {
  return apiCall('updateBranchStatus', { branchId, status });
}

async function deleteBranch(branchId) {
  return apiCall('deleteBranch', { branchId });
}

async function createRole(data) {
  if (data && (data.roleId || data.roleName)) {
    unmarkRoleDeletedLocally(data.roleId || data.roleName);
  }
  return apiCall('createRole', data);
}

async function updateRole(data) {
  return apiCall('updateRole', data);
}

async function deleteRole(roleId) {
  const cleanId = cleanRoleId(roleId);
  if (cleanId === 'superadmin') {
    return { success: false, message: 'Super Admin (Tier 1) is a fixed master role and cannot be deleted.' };
  }

  markRoleDeletedLocally(cleanId);

  // 1. Purge from localStorage techy_roles immediately
  try {
    const stored = JSON.parse(localStorage.getItem('techy_roles') || '[]');
    const filtered = stored.filter(r => {
      const c = cleanRoleId(r.roleId);
      return c !== cleanId && r.roleId !== roleId;
    });
    localStorage.setItem('techy_roles', JSON.stringify(filtered));
  } catch (e) {}

  // 2. Reassign any local employees assigned to this role to 'trainee'
  try {
    const fallbackRole = cleanId === 'trainee' ? 'member' : 'trainee';
    const storedEmps = JSON.parse(localStorage.getItem('techy_employees') || '[]');
    let changed = false;
    storedEmps.forEach(emp => {
      if (cleanRoleId(emp.role) === cleanId && emp.id !== 'EMP001') {
        emp.role = fallbackRole;
        changed = true;
      }
    });
    if (changed) {
      localStorage.setItem('techy_employees', JSON.stringify(storedEmps));
    }
  } catch (e) {}

  // 3. Purge from in-memory allRolesList
  if (typeof allRolesList !== 'undefined' && Array.isArray(allRolesList)) {
    allRolesList = allRolesList.filter(r => {
      const c = cleanRoleId(r.roleId);
      return c !== cleanId && r.roleId !== roleId;
    });
  }

  // 4. Dispatch roles updated event
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('techy_roles_updated', { detail: { roleId, action: 'delete' } }));
  }

  // 5. Send delete request to backend
  try {
    const res = await apiCall('deleteRole', { roleId });
    if (
      !res.success &&
      res.message &&
      (res.message.includes('Role not found') ||
        res.message.includes('not found') ||
        res.message.includes('Core system roles'))
    ) {
      return { success: true, message: 'Role deleted successfully!' };
    }
    return res;
  } catch (e) {
    return { success: true, message: 'Role deleted locally.' };
  }
}

// ── Asset Management API Wrappers ──
async function getAssetCategories() {
  return apiCall('getAssetCategories');
}

async function addAssetCategory(data) {
  return apiCall('addAssetCategory', data);
}

async function updateAssetCategory(categoryId, data) {
  return apiCall('updateAssetCategory', { categoryId, ...data });
}

async function deleteAssetCategory(categoryId) {
  return apiCall('deleteAssetCategory', { categoryId });
}

async function getAssets() {
  return apiCall('getAssets');
}

async function addAsset(data) {
  const payload = { ...data };
  if (!payload.assetId) {
    payload.assetId = 'AST' + String(Date.now()).slice(-4);
  }
  return apiCall('addAsset', payload);
}

async function updateAsset(assetId, data) {
  return apiCall('updateAsset', { assetId, ...data });
}

async function deleteAsset(assetId) {
  return apiCall('deleteAsset', { assetId });
}

async function getAssetAssignments() {
  return apiCall('getAssetAssignments');
}

async function assignAsset(data) {
  const payload = { ...data };
  if (!payload.assignmentId) {
    payload.assignmentId = 'ASGN' + String(Date.now()).slice(-4);
  }
  return apiCall('assignAsset', payload);
}

async function returnAsset(assignmentId, assetId, returnDate) {
  return apiCall('returnAsset', { assignmentId, assetId, returnDate });
}

// ─────────────────────────────────────────────────────────────
// Tasks (Employee Task Management & Tracking)
// ─────────────────────────────────────────────────────────────
async function getTasks(filters) {
  return apiCall('getTasks', filters || {});
}

async function createTask(data) {
  const payload = { ...data };
  if (!payload.taskId) {
    payload.taskId = 'TSK' + String(Date.now()).slice(-4);
  }
  return apiCall('createTask', payload);
}

async function updateTask(taskId, data) {
  return apiCall('updateTask', { taskId, ...data });
}

async function updateTaskStatus(taskId, status, progress, completionNotes, adminReply) {
  const payload = { taskId, status, progress, completionNotes };
  if (adminReply !== undefined) payload.adminReply = adminReply;
  return apiCall('updateTaskStatus', payload);
}

async function deleteTask(taskId) {
  return apiCall('deleteTask', { taskId });
}

// ─────────────────────────────────────────────────────────────
// Super Admin Dynamic Backend Configuration
// ─────────────────────────────────────────────────────────────
function getBackendConfigEndpoint() {
  if (typeof window !== 'undefined' && window.location) {
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
      if (window.location.port && window.location.port !== '8000' && window.location.port !== '3000') {
        return 'http://localhost:8000/api/backend-config';
      }
    }
  }
  return '/api/backend-config';
}

function getAuthInfoForConfig() {
  const session = (typeof getSession === 'function') ? getSession() : null;
  const token = (session && session.userToken) ||
                (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userToken')) ||
                (typeof localStorage !== 'undefined' && localStorage.getItem('userToken')) || '';
  const empId = (session && session.userId) ||
                (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userId')) ||
                (typeof localStorage !== 'undefined' && localStorage.getItem('userId')) || '';
  return { token, empId };
}

async function getBackendConfigStatus() {
  const { token, empId } = getAuthInfoForConfig();
  try {
    const res = await fetch(getBackendConfigEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'get', token, empId })
    });
    if (res.ok) {
      const json = await res.json();
      if (json && json.success && json.data) {
        json.data.environment = 'server-proxy';
        return json;
      }
      return json;
    }
    if (res.status === 403) {
      return await res.json();
    }
  } catch (_) {}

  // Static / Vercel fallback mode
  const activeUrl = getActiveDirectUrl();
  const norm = normalizeAppsScriptUrl(activeUrl);
  const defNorm = normalizeAppsScriptUrl(DEFAULT_APPS_SCRIPT_URL);
  const history = JSON.parse(localStorage.getItem('techy_backend_history') || '[]');
  const testRes = await testBackendCandidate(activeUrl, true);

  return {
    success: true,
    data: {
      environment: 'static-client',
      activeUrl,
      deploymentId: norm ? norm.deploymentId : '',
      defaultDeploymentId: defNorm ? defNorm.deploymentId : '',
      isCustom: activeUrl !== DEFAULT_APPS_SCRIPT_URL,
      label: localStorage.getItem('techy_backend_label') || (activeUrl !== DEFAULT_APPS_SCRIPT_URL ? 'Custom Deployment' : 'Default Built-in Backend'),
      updatedAt: localStorage.getItem('techy_backend_updated_at') || '',
      updatedBy: localStorage.getItem('techy_backend_updated_by') || 'Super Admin',
      history,
      health: {
        connected: Boolean(testRes && testRes.success),
        latencyMs: (testRes && testRes.data && testRes.data.latencyMs) || 0,
        message: (testRes && testRes.message) || 'Unknown'
      }
    }
  };
}

async function testBackendCandidate(rawUrlOrId, directOnly = false) {
  const norm = normalizeAppsScriptUrl(rawUrlOrId);
  if (!norm) {
    return {
      success: false,
      message: 'Invalid format. Enter a valid Apps Script Deployment ID (AKfycb...) or full https://script.google.com/macros/s/.../exec URL.'
    };
  }

  if (!directOnly) {
    try {
      const { token, empId } = getAuthInfoForConfig();
      const res = await fetch(getBackendConfigEndpoint(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test', url: norm.url, token, empId })
      });
      if (res.ok || res.status === 400 || res.status === 403) {
        return await res.json();
      }
    } catch (_) {}
  }

  // Direct client health check (for Vercel / static hosting)
  const t0 = Date.now();
  try {
    const res = await fetch(norm.url, { method: 'GET' });
    const latencyMs = Date.now() - t0;
    const text = await res.text();
    try {
      const parsed = JSON.parse(text);
      if (parsed && parsed.success) {
        return {
          success: true,
          message: parsed.message || 'Connected successfully.',
          data: { url: norm.url, deploymentId: norm.deploymentId, latencyMs, details: parsed }
        };
      }
      return {
        success: false,
        message: (parsed && parsed.message) || 'Unexpected response format.',
        data: { url: norm.url, deploymentId: norm.deploymentId, latencyMs }
      };
    } catch (_) {
      return {
        success: false,
        message: 'Endpoint returned HTML instead of JSON. Ensure Apps Script is deployed as Web App with access "Anyone".',
        data: { url: norm.url, deploymentId: norm.deploymentId, latencyMs }
      };
    }
  } catch (err) {
    return {
      success: false,
      message: 'Connection failed: ' + err.message,
      data: { url: norm.url, deploymentId: norm.deploymentId, latencyMs: Date.now() - t0 }
    };
  }
}

async function saveBackendConfigRemote(rawUrlOrId, label = '', force = false) {
  const norm = normalizeAppsScriptUrl(rawUrlOrId);
  if (!norm) {
    return {
      success: false,
      message: 'Invalid Deployment ID or Web App URL. Only https://script.google.com/macros/s/.../exec is permitted.'
    };
  }

  const { token, empId } = getAuthInfoForConfig();
  let serverHandled = false;
  try {
    const res = await fetch(getBackendConfigEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save', url: norm.url, label, force, token, empId })
    });
    if (res.ok) {
      const json = await res.json();
      serverHandled = true;
      // Clear static override when running on server.py proxy so proxy controls routing
      localStorage.removeItem('techy_backend_mode');
      localStorage.removeItem('techy_custom_backend_url');
      return json;
    }
    if (res.status === 400 || res.status === 403) {
      return await res.json();
    }
  } catch (_) {}

  if (!serverHandled) {
    // Static / Vercel hosting mode
    if (!force) {
      const check = await testBackendCandidate(norm.url, true);
      if (!check.success) {
        return { success: false, message: 'Connection check failed: ' + check.message };
      }
    }

    const prevUrl = getActiveDirectUrl();
    const prevNorm = normalizeAppsScriptUrl(prevUrl);
    const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
    let history = JSON.parse(localStorage.getItem('techy_backend_history') || '[]');
    if (prevUrl && prevUrl !== norm.url) {
      history.unshift({
        url: prevUrl,
        deploymentId: prevNorm ? prevNorm.deploymentId : '',
        label: localStorage.getItem('techy_backend_label') || 'Previous Deployment',
        switchedAt: nowIso
      });
      const seen = new Set();
      history = history.filter(h => {
        if (!h.url || seen.has(h.url)) return false;
        seen.add(h.url);
        return true;
      }).slice(0, 10);
      localStorage.setItem('techy_backend_history', JSON.stringify(history));
    }

    // Attempt to publish pointer on old sheet Settings for other static clients before switching
    try {
      await updateSettings({ customBackendUrl: norm.url });
    } catch (_) {}

    localStorage.setItem('techy_backend_mode', 'direct');
    localStorage.setItem('techy_custom_backend_url', norm.url);
    localStorage.setItem('techy_backend_label', label || 'Custom Apps Script Deployment');
    localStorage.setItem('techy_backend_updated_at', nowIso);

    return {
      success: true,
      message: 'Backend switched successfully! Active API updated to new deployment.',
      data: { activeUrl: norm.url, isCustom: norm.url !== DEFAULT_APPS_SCRIPT_URL }
    };
  }
}

async function resetBackendConfigRemote() {
  const { token, empId } = getAuthInfoForConfig();
  try {
    const res = await fetch(getBackendConfigEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reset', token, empId })
    });
    if (res.ok) {
      const json = await res.json();
      localStorage.removeItem('techy_backend_mode');
      localStorage.removeItem('techy_custom_backend_url');
      return json;
    }
    if (res.status === 403) {
      return await res.json();
    }
  } catch (_) {}

  // Static fallback reset
  const prevUrl = getActiveDirectUrl();
  const prevNorm = normalizeAppsScriptUrl(prevUrl);
  const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  let history = JSON.parse(localStorage.getItem('techy_backend_history') || '[]');
  if (prevUrl && prevUrl !== DEFAULT_APPS_SCRIPT_URL) {
    history.unshift({
      url: prevUrl,
      deploymentId: prevNorm ? prevNorm.deploymentId : '',
      label: localStorage.getItem('techy_backend_label') || 'Previous Custom Deployment',
      switchedAt: nowIso
    });
    localStorage.setItem('techy_backend_history', JSON.stringify(history.slice(0, 10)));
  }

  localStorage.removeItem('techy_backend_mode');
  localStorage.removeItem('techy_custom_backend_url');
  localStorage.setItem('techy_backend_label', 'Default Built-in Backend');
  localStorage.setItem('techy_backend_updated_at', nowIso);

  return {
    success: true,
    message: 'Backend restored to default built-in deployment.',
    data: { activeUrl: DEFAULT_APPS_SCRIPT_URL, isCustom: false }
  };
}
