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

// ── HTML Escaping & Safe URL Utilities (Globally available for all pages) ──
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escapeJsAttr(str) {
  if (str === null || str === undefined) return '';
  const jsEscaped = String(str)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
    .replace(/</g, '\\x3c')
    .replace(/>/g, '\\x3e');
  return jsEscaped
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;');
}

function sanitizeImageUrl(url) {
  if (!url) return '';
  const s = String(url).trim();
  if (!s || /[\u0000-\u001F\u007F]/.test(s)) return '';
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(s)) {
    return s;
  }
  if (/^https?:\/\/[^\s"'<>`]+$/i.test(s)) {
    return s;
  }
  return '';
}

function sanitizeExternalUrl(url) {
  if (!url) return '';
  const s = String(url).trim();
  if (!s || /[\u0000-\u001F\u007F]/.test(s)) return '';
  if (/^https?:\/\/[^\s"'<>`]+$/i.test(s)) {
    return s;
  }
  return '';
}

function formatSafeCoord(val, maxAbs = 180) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || Math.abs(n) > maxAbs) return null;
  return n;
}

const CLIENT_ALLOWED_SETTING_KEYS = new Set([
  'officeStartTime', 'officeEndTime', 'lateThreshold',
  'remoteStartTime', 'remoteEndTime', 'remoteLateThreshold',
  'hybridStartTime', 'hybridEndTime', 'hybridLateThreshold',
  'internStartTime', 'internEndTime', 'internLateThreshold',
  'companyName', 'gpsGoodMeters', 'gpsAcceptableMeters',
  'gpsRetryMeters', 'gpsMaxWaitSec', 'allowUnverifiedGps',
  'allowManualSelection', 'officeLat', 'officeLng',
  'officeRadiusMeters', 'geofenceMode', 'maxJumpSpeedKmh',
  'calendarWeekendDays'
]);

function isValidIsoDateClient(val) {
  if (typeof val !== 'string') return false;
  const s = val.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function validateImageDataUrlClient(photoBase64) {
  if (photoBase64 === undefined || photoBase64 === null || photoBase64 === '') return null;
  if (typeof photoBase64 !== 'string') return 'Invalid image upload format.';
  const trimmed = photoBase64.trim();
  if (!trimmed) return null;
  if (trimmed.length > 7200000) return 'Uploaded photo exceeds the 5MB maximum size limit.';

  let declaredMime = null;
  let body = trimmed;
  if (trimmed.includes(',')) {
    const idx = trimmed.indexOf(',');
    const header = trimmed.slice(0, idx).trim().toLowerCase();
    body = trimmed.slice(idx + 1).replace(/\s+/g, '');
    if (header === 'data:image/jpeg;base64' || header === 'data:image/jpg;base64') declaredMime = 'image/jpeg';
    else if (header === 'data:image/png;base64') declaredMime = 'image/png';
    else if (header === 'data:image/webp;base64') declaredMime = 'image/webp';
    else return 'Unsupported image format. Only JPEG, PNG, and WebP photos are allowed.';
  } else {
    body = trimmed.replace(/\s+/g, '');
  }

  if (!body || !/^[A-Za-z0-9+/]+={0,2}$/.test(body)) return 'Invalid base64 image data.';

  let bytes = null;
  try {
    if (typeof atob === 'function') {
      const bin = atob(body.slice(0, 64));
      bytes = Array.from(bin, (ch) => ch.charCodeAt(0));
    } else if (typeof Buffer !== 'undefined') {
      const buf = Buffer.from(body.slice(0, 64), 'base64');
      bytes = Array.from(buf);
    }
  } catch (_) {
    return 'Unable to decode uploaded image.';
  }

  const approxBytes = Math.floor((body.length * 3) / 4);
  if (approxBytes < 12 || approxBytes > 5 * 1024 * 1024) {
    return 'Uploaded photo size is invalid (must be under 5MB).';
  }
  if (!bytes || bytes.length < 12) return 'Uploaded image file is truncated or invalid.';

  const isJpeg = bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF;
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47 &&
    bytes[4] === 0x0D && bytes[5] === 0x0A && bytes[6] === 0x1A && bytes[7] === 0x0A;
  const isWebp = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;

  const detectedMime = isJpeg ? 'image/jpeg' : (isPng ? 'image/png' : (isWebp ? 'image/webp' : null));
  if (!detectedMime) return 'File content does not match a valid JPEG, PNG, or WebP image signature.';
  if (declaredMime && declaredMime !== detectedMime) return 'Image MIME type does not match the actual file content.';
  return null;
}

function validateClientActionInput(action, raw) {
  const d = (raw && typeof raw === 'object') ? raw : {};
  const emailRe = /^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
  const phoneRe = /^[0-9\s.\-/]{5,25}$/;
  const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;
  const hexRe = /^#[0-9a-fA-F]{6}$/;
  const passwordDisallowedRe = /[-,"']/;
  const generalTextAllowedRe = /^[A-Za-z0-9\s.\-/]*$/;
  const maxLen = (v, n, lbl) => (v !== undefined && v !== null && String(v).length > n ? `${lbl} must be ${n} characters or fewer.` : null);
  const checkPwChars = (v, lbl) => (v !== undefined && v !== null && passwordDisallowedRe.test(String(v)) ? `${lbl || 'Password'} cannot contain -, ,, ", or ' symbols.` : null);
  const checkTextChars = (v, lbl) => (v !== undefined && v !== null && String(v) !== '' && !generalTextAllowedRe.test(String(v)) ? `${lbl} can only contain letters, numbers, spaces, and - . / symbols.` : null);
  const checkText = (v, n, lbl) => maxLen(v, n, lbl) || checkTextChars(v, lbl);

  if (action === 'login') {
    const email = String(d.email || '').trim();
    const pw = String(d.password || '');
    if (!email || email.length > 254 || !emailRe.test(email)) return 'Please enter a valid email address.';
    if (!pw || pw.length > 128) return 'Password is required (max 128 characters).';
    return checkPwChars(pw, 'Password');
  }
  if (action === 'addEmployee' || action === 'updateEmployee') {
    const isAdd = action === 'addEmployee';
    if (isAdd || d.name !== undefined) {
      const nm = String(d.name || '').trim();
      if (!nm || nm.length > 120) return 'Employee name is required (1–120 characters).';
      const nmErr = checkTextChars(nm, 'Employee name');
      if (nmErr) return nmErr;
    }
    if (isAdd || d.email !== undefined) {
      const em = String(d.email || '').trim();
      if (!em || em.length > 254 || !emailRe.test(em)) return 'A valid email address is required.';
    }
    if (d.phone !== undefined && String(d.phone).trim() !== '' && !phoneRe.test(String(d.phone).trim())) {
      return 'Phone number can only contain digits, spaces, and - . / symbols.';
    }
    if (d.password !== undefined && String(d.password) !== '') {
      const pw = String(d.password || '');
      if (pw.length < 6 || pw.length > 128) return 'Password must be between 6 and 128 characters.';
      const pwErr = checkPwChars(pw, 'Password');
      if (pwErr) return pwErr;
    }
    if (d.workMode !== undefined && String(d.workMode).trim() !== '' && !['onsite', 'remote', 'hybrid', 'intern'].includes(String(d.workMode).trim().toLowerCase())) {
      return 'Invalid work mode.';
    }
    if (d.status !== undefined && String(d.status).trim() !== '' && !['active', 'inactive'].includes(String(d.status).trim().toLowerCase())) {
      return 'Status must be active or inactive.';
    }
    if (d.joiningDate !== undefined && String(d.joiningDate).trim() !== '' && !isValidIsoDateClient(String(d.joiningDate).trim())) {
      return 'Joining date must be a valid YYYY-MM-DD date.';
    }
    if (d.maxDailyLogins !== undefined && d.maxDailyLogins !== null && String(d.maxDailyLogins).trim() !== '') {
      const rawCap = String(d.maxDailyLogins).trim();
      const parsedCap = /^\d+$/.test(rawCap) ? parseInt(rawCap, 10) : NaN;
      if (!Number.isInteger(parsedCap) || (parsedCap !== 0 && (parsedCap < 2 || parsedCap > 20))) {
        return 'Max daily check-ins must be Unlimited (0) or a whole number between 2 and 20.';
      }
    }
    return checkText(d.department, 100, 'Department') || checkText(d.branch, 100, 'Branch') || maxLen(d.role, 60, 'Role');
  }
  if (action === 'changePassword') {
    const npw = String(d.newPassword || '');
    if (npw.length < 6 || npw.length > 128) return 'New password must be between 6 and 128 characters.';
    return checkPwChars(npw, 'New password') || checkPwChars(d.currentPassword, 'Current password');
  }
  if (action === 'checkIn' || action === 'checkOut') {
    if (d.lat !== undefined && d.lat !== '' && d.lat !== null) {
      const lat = Number(d.lat);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) return 'Invalid latitude coordinate.';
    }
    if (d.lng !== undefined && d.lng !== '' && d.lng !== null) {
      const lng = Number(d.lng);
      if (!Number.isFinite(lng) || lng < -180 || lng > 180) return 'Invalid longitude coordinate.';
    }
    return maxLen(d.address, 500, 'Location address') || validateImageDataUrlClient(d.photoBase64);
  }
  if (action === 'submitLeave') {
    if (!isValidIsoDateClient(String(d.date || '').trim())) return 'A valid leave date (YYYY-MM-DD) is required.';
    const rsn = String(d.reason || '').trim();
    if (rsn.length < 3 || rsn.length > 1000) return 'Leave reason must be between 3 and 1000 characters.';
    return checkTextChars(rsn, 'Leave reason');
  }
  if (action === 'updateLeave') {
    const st = String(d.status || '').trim().toLowerCase();
    if (!['approved', 'rejected', 'pending'].includes(st)) return 'Leave status must be Approved, Rejected, or Pending.';
    return checkText(d.adminNotes !== undefined ? d.adminNotes : d.adminReply, 1000, 'Admin notes');
  }
  if (action === 'addAsset' || action === 'updateAsset') {
    if (action === 'addAsset' || d.name !== undefined) {
      const nm = String(d.name || '').trim();
      if (!nm || nm.length > 150) return 'Asset name is required (1–150 characters).';
      const nmErr = checkTextChars(nm, 'Asset name');
      if (nmErr) return nmErr;
    }
    if (d.purchaseCost !== undefined && d.purchaseCost !== '' && d.purchaseCost !== null) {
      const cost = Number(d.purchaseCost);
      if (!Number.isFinite(cost) || cost < 0 || cost > 100000000) return 'Purchase cost must be a valid non-negative number.';
    }
    if (d.status !== undefined && String(d.status).trim() !== '' && !['available', 'assigned', 'damaged', 'lost', 'returned'].includes(String(d.status).trim().toLowerCase())) {
      return 'Invalid asset status.';
    }
    if (d.purchaseDate !== undefined && String(d.purchaseDate).trim() !== '' && !isValidIsoDateClient(String(d.purchaseDate).trim())) {
      return 'Purchase date must be a valid YYYY-MM-DD date.';
    }
    if (d.warrantyExpiry !== undefined && String(d.warrantyExpiry).trim() !== '' && !isValidIsoDateClient(String(d.warrantyExpiry).trim())) {
      return 'Warranty expiry must be a valid YYYY-MM-DD date.';
    }
    return checkText(d.brand, 120, 'Brand') || checkText(d.model, 120, 'Model') || checkText(d.serialNumber, 150, 'Serial number') || checkText(d.licenseKey, 150, 'License key') || checkText(d.specifications, 2000, 'Specifications') || checkText(d.notes, 2000, 'Notes');
  }
  if (action === 'assignAsset') {
    return checkText(d.notes, 1000, 'Assignment notes');
  }
  if (action === 'addAssetCategory' || action === 'updateAssetCategory') {
    const nm = String(d.name || '').trim();
    if (!nm || nm.length > 100) return 'Category name is required (1–100 characters).';
    return checkTextChars(nm, 'Category name') || checkText(d.description, 500, 'Category description');
  }
  if (action === 'createTask' || action === 'updateTask' || action === 'updateTaskStatus') {
    if (action === 'createTask' || d.title !== undefined) {
      const ttl = String(d.title || '').trim();
      if (!ttl || ttl.length > 200) return 'Task title is required (1–200 characters).';
      const ttlErr = checkTextChars(ttl, 'Task title');
      if (ttlErr) return ttlErr;
    }
    if (d.priority !== undefined && String(d.priority).trim() !== '' && !['low', 'medium', 'high', 'urgent'].includes(String(d.priority).trim().toLowerCase())) {
      return 'Invalid task priority.';
    }
    if (d.status !== undefined && String(d.status).trim() !== '' && !['pending', 'in_progress', 'review', 'completed'].includes(String(d.status).trim().toLowerCase())) {
      return 'Invalid task status.';
    }
    if (d.progress !== undefined && d.progress !== '' && d.progress !== null) {
      const prg = Number(d.progress);
      if (!Number.isFinite(prg) || prg < 0 || prg > 100) return 'Task progress must be between 0 and 100.';
    }
    if (d.dueDate !== undefined && String(d.dueDate).trim() !== '' && !isValidIsoDateClient(String(d.dueDate).trim())) {
      return 'Due date must be a valid YYYY-MM-DD date.';
    }
    return checkText(d.department, 100, 'Department') || checkText(d.description, 2000, 'Task description') || checkText(d.completionNotes, 2000, 'Completion notes') || checkText(d.adminReply, 2000, 'Admin reply');
  }
  if (action === 'updateSettings') {
    const ignore = new Set(['action', 'token', 'data', '_auth', '_verifiedAuth', 'callerId', 'callerRole']);
    for (const [k, rawVal] of Object.entries(d)) {
      if (ignore.has(k)) continue;
      if (!CLIENT_ALLOWED_SETTING_KEYS.has(k)) return `Unsupported setting key: ${k}`;
      const sv = String(rawVal ?? '').trim();
      if ((k.endsWith('StartTime') || k.endsWith('EndTime')) && sv && !timeRe.test(sv)) {
        return `${k} must be in HH:MM (24-hour) format.`;
      }
      if (k.endsWith('Threshold')) {
        const tn = Number(sv);
        if (!Number.isFinite(tn) || tn < 0 || tn > 240) return `${k} must be between 0 and 240 minutes.`;
      }
      if (k === 'companyName') {
        if (sv.length > 120) return 'Company name must be 120 characters or fewer.';
        const cnErr = checkTextChars(sv, 'Company name');
        if (cnErr) return cnErr;
      }
      if (k === 'geofenceMode' && sv && !['flag', 'block', 'off'].includes(sv.toLowerCase())) return 'Invalid geofence mode.';
      if (k === 'officeLat' && sv !== '') {
        const lat = Number(sv);
        if (!Number.isFinite(lat) || lat < -90 || lat > 90) return 'Office latitude must be between -90 and 90.';
      }
      if (k === 'officeLng' && sv !== '') {
        const lng = Number(sv);
        if (!Number.isFinite(lng) || lng < -180 || lng > 180) return 'Office longitude must be between -180 and 180.';
      }
    }
    return null;
  }
  if (action === 'createRole' || action === 'updateRole') {
    if (action === 'createRole' || d.roleName !== undefined) {
      const rn = String(d.roleName || '').trim();
      if (!rn || rn.length > 80) return 'Role name is required (1–80 characters).';
      const rnErr = checkTextChars(rn, 'Role name');
      if (rnErr) return rnErr;
    }
    if (d.color !== undefined && String(d.color).trim() !== '' && !hexRe.test(String(d.color).trim())) {
      return 'Role color must be a valid 6-digit hex color.';
    }
    return checkText(d.description, 300, 'Role description');
  }
  if (action === 'addBranch') {
    const bnm = String(d.name || d.branchName || '').trim();
    const bcd = String(d.code || d.branchCode || '').trim();
    if (!bnm || bnm.length > 100) return 'Branch name is required (1–100 characters).';
    const bnmErr = checkTextChars(bnm, 'Branch name');
    if (bnmErr) return bnmErr;
    if (bcd && !/^[A-Za-z0-9.\-/]{1,20}$/.test(bcd)) return 'Branch code can only contain letters, numbers, and - . / symbols (max 20 characters).';
    return null;
  }
  if (action === 'updateBranchStatus') {
    const bst = String(d.status || '').trim().toLowerCase();
    if (bst !== 'active' && bst !== 'inactive') return 'Branch status must be active or inactive.';
    return null;
  }
  if (action === 'saveCalendarEvent' || action === 'saveCalendarBatch') {
    const topErr = checkText(d.title, 120, 'Event title') || checkText(d.notes, 500, 'Event notes');
    if (topErr) return topErr;
    if (Array.isArray(d.events)) {
      for (const ev of d.events) {
        if (ev && typeof ev === 'object') {
          const evErr = checkText(ev.title, 120, 'Event title') || checkText(ev.notes, 500, 'Event notes');
          if (evErr) return evErr;
        }
      }
    }
    return null;
  }
  return null;
}

if (typeof window !== 'undefined') {
  window.escapeHtml = escapeHtml;
  window.escapeJsAttr = escapeJsAttr;
  window.sanitizeImageUrl = sanitizeImageUrl;
  window.sanitizeExternalUrl = sanitizeExternalUrl;
  window.formatSafeCoord = formatSafeCoord;
  window.validateImageDataUrlClient = validateImageDataUrlClient;
  window.validateClientActionInput = validateClientActionInput;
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

function normalizeRoleDataScope(roleId, rawScope) {
  const cid = cleanRoleId(roleId);
  if (cid === 'superadmin' || cid === 'admin' || cid === 'administrator') return 'all';
  if (!cid || cid === 'trainee' || cid === 'student') return 'self';
  const tier = getRoleTier(cid);
  if (tier <= 2) return 'all';
  if (tier >= 8) return 'self';
  return 'team';
}

function getRoleScopesMap() {
  if (typeof localStorage === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem('techy_role_scopes') || '{}') || {};
  } catch (_) {
    return {};
  }
}

function setRoleScopeLocal(roleId, dataScope) {
  const cid = cleanRoleId(roleId);
  if (!cid || typeof localStorage === 'undefined') return;
  const norm = normalizeRoleDataScope(cid, dataScope);
  try {
    const map = getRoleScopesMap();
    map[cid] = norm;
    localStorage.setItem('techy_role_scopes', JSON.stringify(map));
    const roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');
    const r = roles.find(x => cleanRoleId(x.roleId) === cid);
    if (r) {
      r.dataScope = norm;
      localStorage.setItem('techy_roles', JSON.stringify(roles));
    }
    const session = (typeof getSession === 'function') ? getSession() : null;
    if (session && cleanRoleId(session.userRole) === cid) {
      sessionStorage.setItem('userDataScope', norm);
      localStorage.setItem('userDataScope', norm);
    }
  } catch (_) {}
}

function getLeaderAssignmentsMap() {
  if (typeof localStorage === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem('techy_leader_map') || '{}') || {};
  } catch (_) {
    return {};
  }
}

function setEmployeeLeaderLocal(empId, leaderId) {
  if (!empId || typeof localStorage === 'undefined') return;
  const cleanEmpId = String(empId).trim();
  const cleanLeader = String(leaderId || '').trim();
  try {
    const map = getLeaderAssignmentsMap();
    map[cleanEmpId] = cleanLeader;
    localStorage.setItem('techy_leader_map', JSON.stringify(map));
    const emps = JSON.parse(localStorage.getItem('techy_employees') || '[]');
    const target = emps.find(e => String(e.id) === cleanEmpId);
    if (target) {
      target.leaderId = cleanLeader;
      localStorage.setItem('techy_employees', JSON.stringify(emps));
    }
  } catch (_) {}
}

function wouldCreateLeaderCycle(empId, candidateLeaderId, employeesList) {
  const target = String(empId || '').trim().toUpperCase();
  const cand = String(candidateLeaderId || '').trim().toUpperCase();
  if (!cand) return false;
  if (target === cand) return true;
  const list = Array.isArray(employeesList) ? employeesList : [];
  const leaderMap = getLeaderAssignmentsMap();
  const parentOf = {};
  list.forEach(e => {
    if (!e || !e.id) return;
    const idU = String(e.id).trim().toUpperCase();
    const lid = (leaderMap[e.id] !== undefined ? leaderMap[e.id] : e.leaderId) || '';
    if (lid) parentOf[idU] = String(lid).trim().toUpperCase();
  });
  let cursor = cand;
  const visited = new Set([target]);
  while (cursor) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = parentOf[cursor] || '';
  }
  return false;
}

function resolveCallerTeamScope(authOrData, employeesOverride) {
  const verifiedAuth = (authOrData && authOrData._verifiedAuth) ? authOrData._verifiedAuth : null;
  const session = (typeof getSession === 'function') ? getSession() : null;
  const callerId = String(
    (verifiedAuth && verifiedAuth.empId) ||
    (session && session.userId) ||
    (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userId')) ||
    (typeof localStorage !== 'undefined' && localStorage.getItem('userId')) ||
    ''
  ).trim();
  const callerRole = String(
    (verifiedAuth && verifiedAuth.role) ||
    (session && session.userRole) ||
    (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userRole')) ||
    (typeof localStorage !== 'undefined' && localStorage.getItem('userRole')) ||
    ''
  ).trim();

  const cleanRole = cleanRoleId(callerRole);
  const tier = getRoleTier(callerRole);
  const isSuperAdmin = callerId.toUpperCase() === 'EMP001' || cleanRole === 'superadmin' || tier === 1;
  const isAdmin = isSuperAdmin || cleanRole === 'admin' || cleanRole === 'administrator' || tier <= 2;

  if (!callerId) {
    return { scope: 'self', isScoped: true, callerId: '', callerRole: '', allowedIds: new Set() };
  }

  if (isAdmin) {
    return { scope: 'all', isScoped: false, callerId, callerRole, allowedIds: null };
  }

  const scope = normalizeRoleDataScope(callerRole);

  if (scope === 'self') {
    return {
      scope: 'self',
      isScoped: true,
      callerId,
      callerRole,
      allowedIds: new Set([callerId.toUpperCase()])
    };
  }

  const allowedIds = (typeof getScopedEmployeeIdsForUser === 'function')
    ? getScopedEmployeeIdsForUser(callerId, employeesOverride)
    : (() => {
        const set = new Set([callerId.toUpperCase()]);
        const list = Array.isArray(employeesOverride) ? employeesOverride : [];
        const leaderMap = getLeaderAssignmentsMap();
        list.forEach(emp => {
          if (!emp || !emp.id) return;
          const assignedLeader = String(
            (leaderMap[emp.id] !== undefined ? leaderMap[emp.id] : emp.leaderId) || ''
          ).trim().toUpperCase();
          if (assignedLeader && assignedLeader === callerId.toUpperCase()) {
            set.add(String(emp.id).trim().toUpperCase());
          }
        });
        return set;
      })();

  return { scope: 'team', isScoped: true, callerId, callerRole, allowedIds };
}

function applyTeamScopeToReadResult(action, result, enrichedData) {
  if (!result || !result.success) return result;
  const empsSource = (action === 'getEmployees' && Array.isArray(result.data)) ? result.data : undefined;
  const scopeInfo = resolveCallerTeamScope(enrichedData, empsSource);
  if (!scopeInfo.isScoped || !scopeInfo.allowedIds) return result;

  const allowed = scopeInfo.allowedIds;
  const hasId = (id) => Boolean(id) && allowed.has(String(id).trim().toUpperCase());

  if (action === 'getEmployees' && Array.isArray(result.data)) {
    result.data = result.data.filter(e => e && hasId(e.id));
  } else if (action === 'getAllAttendance' && Array.isArray(result.data)) {
    result.data = result.data.filter(r => r && hasId(r.empId));
  } else if (action === 'getAttendanceRatios' && Array.isArray(result.data)) {
    result.data = result.data.filter(r => r && hasId(r.empId || r.id));
  } else if (action === 'getAllLeaves' && Array.isArray(result.data)) {
    result.data = result.data.filter(l => l && hasId(l.empId));
  } else if (action === 'getTasks' && Array.isArray(result.data)) {
    result.data = result.data.filter(t => t && hasId(t.assignedTo));
  } else if (action === 'getAssetAssignments' && Array.isArray(result.data)) {
    result.data = result.data.filter(a => a && hasId(a.empId));
  } else if (action === 'getAssets' && Array.isArray(result.data)) {
    const asgns = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
    const teamAssetIds = new Set(
      asgns
        .filter(a => a && a.status === 'active' && hasId(a.empId))
        .map(a => String(a.assetId))
    );
    result.data = result.data.filter(a => a && (teamAssetIds.has(String(a.assetId)) || hasId(a.assignedTo)));
  } else if (action === 'getDashboardStats' && result.data && typeof result.data === 'object') {
    const emps = JSON.parse(localStorage.getItem('techy_employees') || '[]');
    const scopedEmps = emps.filter(e => e && hasId(e.id) && e.status !== 'inactive');
    const todayRecords = Array.isArray(result.data.todayRecords)
      ? result.data.todayRecords.filter(r => r && hasId(r.empId))
      : [];
    const uniquePresentIds = new Set();
    const uniqueLateIds = new Set();
    todayRecords.forEach(r => {
      const st = String(r.status || '').toLowerCase();
      const idU = String(r.empId || '').trim().toUpperCase();
      if (st === 'late') uniqueLateIds.add(idU);
      else if (st === 'present') uniquePresentIds.add(idU);
    });
    const present = uniquePresentIds.size;
    const late = uniqueLateIds.size;
    const totalEmployees = scopedEmps.length || allowed.size;
    const leaves = JSON.parse(localStorage.getItem('techy_leaves') || '[]');
    const todayStr = new Date().toISOString().split('T')[0];
    const onLeave = leaves.filter(l => l && hasId(l.empId) && l.date === todayStr && String(l.status || '').toLowerCase() === 'approved').length;
    const absent = Math.max(0, totalEmployees - (present + late + onLeave));
    result.data = {
      ...result.data,
      totalEmployees,
      present,
      late,
      absent,
      onLeave,
      todayRecords
    };
  }
  return result;
}

function syncRolePermissionsToLocal(roleId, permissions, dataScope) {
  try {
    const roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');
    const cleanId = String(roleId || '').toLowerCase().replace(/[\s_-]/g, '');
    let r = roles.find(x => (x.roleId || '').toLowerCase().replace(/[\s_-]/g, '') === cleanId);
    const resolvedScope = dataScope !== undefined
      ? normalizeRoleDataScope(cleanId, dataScope)
      : (r ? normalizeRoleDataScope(cleanId, r.dataScope) : normalizeRoleDataScope(cleanId));
    if (r) {
      r.permissions = Array.isArray(permissions) ? [...permissions] : [];
      r.dataScope = resolvedScope;
    } else {
      roles.push({
        roleId: roleId,
        roleName: roleId.charAt(0).toUpperCase() + roleId.slice(1),
        hierarchy: getRoleTier(roleId),
        permissions: Array.isArray(permissions) ? [...permissions] : [],
        dataScope: resolvedScope
      });
    }
    localStorage.setItem('techy_roles', JSON.stringify(roles));
    if (dataScope !== undefined) {
      setRoleScopeLocal(roleId, resolvedScope);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('techy_roles_updated', { detail: { roleId, permissions, dataScope: resolvedScope } }));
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
      { roleId: 'superadmin', roleName: 'Super Admin', hierarchy: 1, dataScope: 'all', permissions: ['dashboard', 'user_management', 'team_management', 'calendar_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management', 'audit_trail', 'branches_classes', 'settings', 'system_configuration'], description: 'Master administrator with full permissions' },
      { roleId: 'admin', roleName: 'Admin', hierarchy: 2, dataScope: 'all', permissions: ['dashboard', 'user_management', 'team_management', 'calendar_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management', 'audit_trail', 'branches_classes', 'settings'], description: 'Platform admin managing users, logs, and settings' },
      { roleId: 'teamhead', roleName: 'Team Head', hierarchy: 3, dataScope: 'all', permissions: ['dashboard', 'user_management', 'team_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'], description: 'Supervises department heads and operational teams' },
      { roleId: 'teammanager', roleName: 'Team Manager', hierarchy: 4, dataScope: 'all', permissions: ['dashboard', 'team_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'task_management'], description: 'Manages team assignments, schedules, and leaves' },
      { roleId: 'branchhead', roleName: 'Branch Head', hierarchy: 5, dataScope: 'all', permissions: ['dashboard', 'attendance_logs', 'leave_applications', 'branches_classes', 'task_management'], description: 'Oversees campus branch operations' },
      { roleId: 'teamlead', roleName: 'Team Lead', hierarchy: 6, dataScope: 'team', permissions: ['dashboard', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'], description: 'Leads assigned team members and monitors attendance, tasks, assets, and leaves' },
      { roleId: 'instructor', roleName: 'Instructor', hierarchy: 7, dataScope: 'team', permissions: ['dashboard', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'], description: 'Mentors assigned cohort and views only their team attendance, tasks, assets, and leaves' },
      { roleId: 'trainee', roleName: 'Trainee', hierarchy: 8, dataScope: 'all', permissions: ['dashboard', 'task_management'], description: 'Standard student / trainee with personal dashboard' }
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
      { roleId: 'superadmin', roleName: 'Super Admin', hierarchy: 1, dataScope: 'all', permissions: ['dashboard', 'user_management', 'team_management', 'calendar_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management', 'audit_trail', 'branches_classes', 'settings', 'system_configuration'], description: 'Master administrator with full permissions' },
      { roleId: 'admin', roleName: 'Admin', hierarchy: 2, dataScope: 'all', permissions: ['dashboard', 'user_management', 'team_management', 'calendar_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management', 'audit_trail', 'branches_classes', 'settings'], description: 'Platform admin managing users, logs, and settings' },
      { roleId: 'teamhead', roleName: 'Team Head', hierarchy: 3, dataScope: 'all', permissions: ['dashboard', 'user_management', 'team_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'], description: 'Supervises department heads and operational teams' },
      { roleId: 'teammanager', roleName: 'Team Manager', hierarchy: 4, dataScope: 'all', permissions: ['dashboard', 'team_management', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'task_management'], description: 'Manages team assignments, schedules, and leaves' },
      { roleId: 'branchhead', roleName: 'Branch Head', hierarchy: 5, dataScope: 'all', permissions: ['dashboard', 'attendance_logs', 'leave_applications', 'branches_classes', 'task_management'], description: 'Oversees campus branch operations' },
      { roleId: 'teamlead', roleName: 'Team Lead', hierarchy: 6, dataScope: 'team', permissions: ['dashboard', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'], description: 'Leads assigned team members and monitors attendance, tasks, assets, and leaves' },
      { roleId: 'instructor', roleName: 'Instructor', hierarchy: 7, dataScope: 'team', permissions: ['dashboard', 'attendance_logs', 'attendance_ratios', 'leave_applications', 'asset_management', 'task_management'], description: 'Mentors assigned cohort and views only their team attendance, tasks, assets, and leaves' },
      { roleId: 'trainee', roleName: 'Trainee', hierarchy: 8, dataScope: 'all', permissions: ['dashboard', 'task_management'], description: 'Standard student / trainee with personal dashboard' }
    ];
    localStorage.setItem('techy_roles', JSON.stringify(defaultRoles));
  }

  // Ensure Company Calendar storage exists with sensible initial entries
  if (!localStorage.getItem('techy_calendar_config')) {
    localStorage.setItem('techy_calendar_config', JSON.stringify({
      defaultWeekendDays: [0, 6],
      updatedBy: 'System',
      updatedAt: new Date().toISOString()
    }));
  }
  if (!localStorage.getItem('techy_calendar_events')) {
    const now = new Date();
    const yr = now.getFullYear();
    const mo = String(now.getMonth() + 1).padStart(2, '0');
    const nextMoDate = new Date(yr, now.getMonth() + 1, 1);
    const nextYr = nextMoDate.getFullYear();
    const nextMo = String(nextMoDate.getMonth() + 1).padStart(2, '0');
    // Pick a Saturday in the current month for a sample Working Day override
    let sampleSatDay = 12;
    for (let d = 10; d <= 20; d++) {
      if (new Date(yr, now.getMonth(), d).getDay() === 6) { sampleSatDay = d; break; }
    }
    const sampleEvents = [
      {
        id: `CAL_${yr}_${mo}_25`,
        date: `${yr}-${mo}-25`,
        type: 'holiday',
        title: 'Company Holiday',
        notes: 'All offices and campuses closed. Excluded from attendance absence counts.',
        updatedBy: 'Super Admin',
        updatedByRole: 'superadmin',
        updatedAt: new Date().toISOString()
      },
      {
        id: `CAL_${yr}_${mo}_${String(sampleSatDay).padStart(2, '0')}`,
        date: `${yr}-${mo}-${String(sampleSatDay).padStart(2, '0')}`,
        type: 'working',
        title: 'Special Working Saturday',
        notes: 'Project review & sprint showcase day — standard office hours apply.',
        updatedBy: 'Super Admin',
        updatedByRole: 'superadmin',
        updatedAt: new Date().toISOString()
      },
      {
        id: `CAL_${nextYr}_${nextMo}_01`,
        date: `${nextYr}-${nextMo}-01`,
        type: 'event',
        title: 'Monthly All-Hands Townhall',
        notes: 'Academy roadmap & team milestones briefing at 10:30 AM.',
        updatedBy: 'Admin',
        updatedByRole: 'admin',
        updatedAt: new Date().toISOString()
      }
    ];
    localStorage.setItem('techy_calendar_events', JSON.stringify(sampleEvents));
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
      { categoryId: 'CAT001', name: 'Laptop', icon: 'laptop', description: 'Company laptops and notebooks' },
      { categoryId: 'CAT002', name: 'Mobile Phone', icon: 'smartphone', description: 'Company-issued mobile phones' },
      { categoryId: 'CAT003', name: 'SIM Card', icon: 'wifi', description: 'Company SIM cards and cellular plans' },
      { categoryId: 'CAT004', name: 'Software Subscription', icon: 'key', description: 'Premium AI & design software licenses' },
      { categoryId: 'CAT005', name: 'Tablet', icon: 'tablet', description: 'Company tablets and iPads' },
      { categoryId: 'CAT006', name: 'Monitor', icon: 'monitor', description: 'External monitors and displays' },
      { categoryId: 'CAT007', name: 'Accessories', icon: 'headphones', description: 'Keyboards, mice, headsets, adapters' },
      { categoryId: 'CAT008', name: 'ID Card / Access', icon: 'id-card', description: 'Security access cards and badges' },
      { categoryId: 'CAT009', name: 'Other', icon: 'package', description: 'Miscellaneous organizational assets' }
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
  'getTasks', 'getDashboardStats', 'getAllLeaves',
  'getCalendarEvents', 'getCalendarConfig'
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
    updateEmployee: ['getEmployees', 'getDashboardStats', 'getAttendanceRatios'],
    deleteEmployee: ['getEmployees', 'getDashboardStats', 'getAttendanceRatios'],
    assignTeamMembers: ['getEmployees', 'getDashboardStats', 'getAttendanceRatios', 'getAllAttendance'],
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
    returnAsset: ['getAssets', 'getAssetAssignments'],
    saveCalendarEvent: ['getCalendarEvents', 'getAttendanceRatios', 'getDashboardStats'],
    saveCalendarBatch: ['getCalendarEvents', 'getAttendanceRatios', 'getDashboardStats'],
    deleteCalendarEvent: ['getCalendarEvents', 'getAttendanceRatios', 'getDashboardStats'],
    saveCalendarConfig: ['getCalendarConfig', 'getCalendarEvents', 'getAttendanceRatios']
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

  // Never rely on client-supplied callerRole/callerId for authorization;
  // keep payload clean so the backend derives identity solely from the verified token.
  const enrichedData = {
    ...data
  };
  delete enrichedData._auth;
  delete enrichedData._verifiedAuth;
  delete enrichedData.__proto__;
  delete enrichedData.constructor;
  delete enrichedData.prototype;

  // Frontend input validation (defense-in-depth; backend also enforces independently)
  const clientValidationErr = validateClientActionInput(action, enrichedData);
  if (clientValidationErr) {
    return { success: false, statusCode: 400, errorCode: 'INVALID_INPUT', message: clientValidationErr };
  }

  // Client-Side RBAC Guard for System Configuration Actions
  if (['updateRolePermissions', 'createRole', 'updateRole', 'deleteRole'].includes(action)) {
    const isSuperAdmin = (callerId === 'EMP001') || (cleanRoleId(callerRole) === 'superadmin');
    if (!isSuperAdmin) {
      const perms = (typeof getCurrentUserPermissions === 'function') ? getCurrentUserPermissions() : [];
      const hasSysConfig = perms.includes('system_configuration');
      let isCalendarOnlyDelegation = false;

      if (!hasSysConfig && action === 'updateRolePermissions' && data.dataScope === undefined) {
        const callerClean = cleanRoleId(callerRole);
        const callerTier = getRoleTier(callerRole);
        const targetTier = getRoleTier(data.roleId);
        const isAdminDelegator = (callerClean === 'admin' || callerTier === 2) && perms.includes('calendar_management');
        if (isAdminDelegator && targetTier > callerTier) {
          try {
            const cachedRoles = JSON.parse(localStorage.getItem('techy_roles') || '[]');
            const targetRoleDef = cachedRoles.find(r => cleanRoleId(r.roleId) === cleanRoleId(data.roleId));
            if (targetRoleDef && Array.isArray(targetRoleDef.permissions) && Array.isArray(data.permissions)) {
              const prevWithoutCal = targetRoleDef.permissions.filter(p => p !== 'calendar_management').sort().join(',');
              const nextWithoutCal = data.permissions.filter(p => p !== 'calendar_management').sort().join(',');
              isCalendarOnlyDelegation = (prevWithoutCal === nextWithoutCal);
            }
          } catch (_) {}
        }
      }

      if (!hasSysConfig && !isCalendarOnlyDelegation) {
        return { success: false, message: 'Access Denied: Your role does not have the System Configuration permission required to manage roles or permissions.' };
      }
      if (action === 'updateRolePermissions' && !isCalendarOnlyDelegation) {
        for (const p of (data.permissions || [])) {
          if (!perms.includes(p)) {
            return { success: false, message: `Permission ceiling violation: You cannot grant "${p}" because your own role does not have this permission.` };
          }
        }
      }
    }
  }

  // Mobile, tablet, and desktop devices are all allowed to call APIs

  const activeToken = (session && session.userToken) ||
    (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userToken')) ||
    (typeof localStorage !== 'undefined' && localStorage.getItem('userToken')) || '';

  const auditSnap = captureAuditSnapshot(action, enrichedData);

  // If Google Apps Script URL has not been configured yet, or session uses local demo token, use local demo database
  if (!API_URL || API_URL === 'YOUR_GOOGLE_APPS_SCRIPT_URL' || API_URL.startsWith('YOUR_') || String(activeToken).startsWith('demo-token-')) {
    const localRes = handleLocalDemoCall(action, enrichedData);
    if (localRes && localRes.success) {
      recordAuditForMutation(action, enrichedData, localRes, auditSnap, false);
    }
    return localRes;
  }

  // Prevent doomed unauthenticated network requests from logging red 401 errors in browser console
  const isPublicStatusCheck =
    action === 'checkFormRateLimitStatus' && String(enrichedData.formKey || '').trim() === 'login';
  if (action !== 'login' && !isPublicStatusCheck && !activeToken) {
    return {
      success: false,
      statusCode: 401,
      errorCode: 'UNAUTHORIZED',
      message: 'Unauthorized: Missing session token. Please log in.'
    };
  }

  // Deduplicate concurrent read calls & serve fresh short-TTL memory cache (isolated per callerId)
  const isCacheableRead = _READ_CACHE_ACTIONS.has(action);
  const cacheScopeId = String(callerId || 'anon').trim().toUpperCase();
  const cacheKey = isCacheableRead ? `${cacheScopeId}:${action}:${JSON.stringify(data || {})}` : '';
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
    const isSameOriginProxy = primaryTarget === API_URL && typeof API_URL === 'string' && API_URL.startsWith('/');
    const reqHeaders = isSameOriginProxy
      ? {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      : undefined;

    try {
      response = await fetch(primaryTarget, {
        method: 'POST',
        ...(reqHeaders ? { headers: reqHeaders } : {}),
        body: payload,
      });
      // Do NOT trigger a cross-origin browser fallback to script.google.com when the same-origin
      // /api proxy already responded (avoids cascading CORS console errors in the browser).
      if (!response.ok && response.status >= 500) {
        const errBody = await response.json().catch(() => null);
        if (errBody && typeof errBody === 'object') {
          return {
            success: false,
            statusCode: response.status,
            errorCode: errBody.errorCode || 'REMOTE_ERROR',
            message: errBody.message || `Server responded with status ${response.status}`
          };
        }
        return {
          success: false,
          statusCode: response.status,
          errorCode: 'REMOTE_ERROR',
          message: `Server responded with status ${response.status}`
        };
      }
    } catch (fetchErr) {
      if (primaryTarget !== directUrl && !isSameOriginProxy) {
        console.warn(`[API ${action}] Proxy endpoint (${primaryTarget}) unreachable (${fetchErr.message}). Falling back to direct backend.`);
        response = await fetch(directUrl, {
          method: 'POST',
          body: payload,
        });
      } else {
        throw fetchErr;
      }
    }

    if (!response.ok && response.status >= 500) {
      throw new Error(`Server responded with status ${response.status}`);
    }

    const result = await response.json();
    if (result && typeof result === 'object' && !result.statusCode && !response.ok) {
      result.statusCode = response.status;
    }
    console.log(`[API ${action}] Result:`, result);

    // If Apps Script hasn't been redeployed with new actions yet, gracefully use local fallback
    if (result && !result.success && result.message && result.message.indexOf('Unknown action:') === 0) {
      console.warn(`[API ${action}] Backend does not recognize action yet, using local fallback.`);
      const fallbackRes = handleLocalDemoCall(action, enrichedData);
      if (fallbackRes && fallbackRes.success) {
        recordAuditForMutation(action, enrichedData, fallbackRes, auditSnap, false);
      }
      return fallbackRes;
    }

    // Persist login daily lock & alert Admins if the 3rd failed attempt carries rateLimit metadata (even when status is 401)
    if (result && !result.success && action === 'login' && result.rateLimit && result.rateLimit.resetAt) {
      const loginSubj = String(result.rateLimit.subjectKey || result.rateLimit.email || enrichedData.email || '').trim().toLowerCase();
      if (loginSubj) {
        saveClientFormRateLimitLock('login', loginSubj, {
          ...result.rateLimit,
          subjectKey: loginSubj,
          email: loginSubj,
          message: result.message
        });
      }
      if (result.rateLimit.alertTriggered && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('techy_rate_alerts_updated'));
      }
    }

    // If unauthorized or session expired (401), prompt re-login and redirect
    if (
      result &&
      !result.success &&
      (response.status === 401 || result.statusCode === 401 || (result.message && result.message.startsWith('Unauthorized:')))
    ) {
      console.warn('[Security] Unauthorized or expired session token:', result.message);
      if (typeof window !== 'undefined' && window.location && !window.location.pathname.endsWith('index.html') && window.location.pathname !== '/') {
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
      return result;
    }

    // For authoritative 403 Forbidden, 404 Not Found, or 429 Rate Limited responses, return immediately without local fallback
    if (
      result &&
      !result.success &&
      (
        response.status === 403 ||
        response.status === 404 ||
        response.status === 429 ||
        result.statusCode === 403 ||
        result.statusCode === 404 ||
        result.statusCode === 429 ||
        result.errorCode === 'RATE_LIMITED'
      )
    ) {
      if (response.status === 429 || result.statusCode === 429 || result.errorCode === 'RATE_LIMITED') {
        const rateMeta = (result.data && result.data.resetAt) ? result.data : (result.rateLimit || null);
        if (rateMeta && rateMeta.scope !== 'burst' && rateMeta.formKey && rateMeta.resetAt) {
          const subjectKey = rateMeta.formKey === 'login'
            ? String(rateMeta.subjectKey || rateMeta.email || enrichedData.email || '').trim().toLowerCase()
            : String(rateMeta.subjectKey || callerId || enrichedData.empId || '').trim().toUpperCase();
          if (subjectKey) {
            saveClientFormRateLimitLock(rateMeta.formKey, subjectKey, {
              ...rateMeta,
              subjectKey,
              ...(rateMeta.formKey === 'login' ? { email: subjectKey } : {}),
              message: result.message
            });
          }
        }
        if (result.data && result.data.alertTriggered && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
          window.dispatchEvent(new CustomEvent('techy_rate_alerts_updated'));
        }
      }
      return result;
    }

    // Also persist login daily lock when the 3rd failed attempt carries rateLimit metadata
    if (result && !result.success && action === 'login' && result.rateLimit && result.rateLimit.resetAt) {
      const loginSubj = String(result.rateLimit.subjectKey || result.rateLimit.email || enrichedData.email || '').trim().toLowerCase();
      if (loginSubj) {
        saveClientFormRateLimitLock('login', loginSubj, {
          ...result.rateLimit,
          subjectKey: loginSubj,
          email: loginSubj,
          message: result.message
        });
      }
    }
    if (result && result.success && action === 'login') {
      _readResponseCache.clear();
      clearClientFormRateLimitLock('login', String(enrichedData.email || '').trim().toLowerCase());
    }
    if (action === 'logout') {
      _readResponseCache.clear();
    }

    // Merge custom and renamed roles stored in localStorage with remote roles list
    if (result.success && action === 'getRoles' && Array.isArray(result.data)) {
      try {
        const localRoles = deduplicateRoles(JSON.parse(localStorage.getItem('techy_roles') || '[]'));
        const remoteRoles = deduplicateRoles(result.data);
        const scopeMap = getRoleScopesMap();
        const merged = remoteRoles.map(r => {
          const rClean = cleanRoleId(r.roleId);
          const localMatch = localRoles.find(lr => cleanRoleId(lr.roleId) === rClean);
          const remoteScope = (r.dataScope === 'team' || r.dataScope === 'all') ? r.dataScope : '';
          const resolvedScope = normalizeRoleDataScope(
            rClean,
            remoteScope || scopeMap[rClean] || (localMatch && localMatch.dataScope)
          );
          if (localMatch) {
            return {
              ...localMatch,
              ...r,
              dataScope: resolvedScope,
              // Remote permissions from database take precedence
              permissions: (Array.isArray(r.permissions) && r.permissions.length > 0) ? r.permissions : (localMatch.permissions || [])
            };
          }
          return { ...r, dataScope: resolvedScope };
        });

        // Add any local custom roles that aren't in remote yet
        localRoles.forEach(lr => {
          const lrClean = cleanRoleId(lr.roleId);
          if (!merged.some(m => cleanRoleId(m.roleId) === lrClean)) {
            merged.push({
              ...lr,
              dataScope: normalizeRoleDataScope(lrClean, scopeMap[lrClean] || lr.dataScope)
            });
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
        const dataScope = enrichedData.dataScope !== undefined ? enrichedData.dataScope : (enrichedData.data && enrichedData.data.dataScope);
        if (roleId && Array.isArray(perms)) {
          syncRolePermissionsToLocal(roleId, perms, dataScope);
        } else if (roleId && dataScope !== undefined) {
          setRoleScopeLocal(roleId, dataScope);
        }
      } catch (e) {}
    }

    if (result.success && (action === 'createRole' || action === 'updateRole')) {
      try {
        const roleId = enrichedData.roleId || (result.data && result.data.roleId);
        const dataScope = enrichedData.dataScope !== undefined ? enrichedData.dataScope : (result.data && result.data.dataScope);
        if (roleId && dataScope !== undefined) {
          setRoleScopeLocal(roleId, dataScope);
          if (result.data) result.data.dataScope = normalizeRoleDataScope(roleId, dataScope);
        }
      } catch (e) {}
    }

    // Asset Management, Multi-Login Permission, Leader Assignments & Employee Sync with local storage
    if (result.success) {
      try {
        if (action === 'login' && result.data && result.data.id) {
          if (result.data.allowMultipleLogin !== undefined) {
            const remoteLoginMulti = result.data.allowMultipleLogin === true || String(result.data.allowMultipleLogin).trim().toLowerCase() === 'true';
            setUserMultiLoginPermission(result.data.id, remoteLoginMulti);
            result.data.allowMultipleLogin = remoteLoginMulti;
          }
          if (result.data.maxDailyLogins !== undefined && result.data.maxDailyLogins !== null && String(result.data.maxDailyLogins).trim() !== '') {
            const remoteLoginMax = normalizeMaxDailyLogins(result.data.maxDailyLogins);
            setUserMaxDailyLogins(result.data.id, remoteLoginMax);
            result.data.maxDailyLogins = remoteLoginMax;
          }
        } else if (action === 'getEmployees' && Array.isArray(result.data)) {
          const permMap = getMultiLoginPermissionsMap();
          const limitsMap = getMultiLoginLimitsMap();
          const leaderMap = getLeaderAssignmentsMap();
          const enrichedEmployees = result.data.map(emp => {
            const empIdStr = emp && emp.id ? String(emp.id).trim() : '';
            const empIdUpper = empIdStr.toUpperCase();
            const hasRemoteFlag = emp.allowMultipleLogin !== undefined && emp.allowMultipleLogin !== null && String(emp.allowMultipleLogin).trim() !== '';
            const remoteVal = emp.allowMultipleLogin === true || String(emp.allowMultipleLogin).trim().toLowerCase() === 'true';
            const localCached = empIdStr
              ? (permMap[empIdUpper] !== undefined ? permMap[empIdUpper] : permMap[empIdStr])
              : undefined;
            // Server (Google Sheets) is authoritative whenever it returns an explicit allowMultipleLogin value
            const allowed = hasRemoteFlag ? remoteVal : (localCached !== undefined ? Boolean(localCached) : false);
            if (empIdStr && hasRemoteFlag) {
              permMap[empIdStr] = remoteVal;
              if (empIdUpper !== empIdStr) permMap[empIdUpper] = remoteVal;
            }
            const hasRemoteCap = emp.maxDailyLogins !== undefined && emp.maxDailyLogins !== null && String(emp.maxDailyLogins).trim() !== '';
            const remoteCapVal = normalizeMaxDailyLogins(emp.maxDailyLogins);
            const localCachedCap = empIdStr
              ? (limitsMap[empIdUpper] !== undefined ? limitsMap[empIdUpper] : limitsMap[empIdStr])
              : undefined;
            const resolvedMaxDaily = hasRemoteCap
              ? remoteCapVal
              : (localCachedCap !== undefined ? normalizeMaxDailyLogins(localCachedCap) : 0);
            if (empIdStr && hasRemoteCap) {
              limitsMap[empIdStr] = remoteCapVal;
              if (empIdUpper !== empIdStr) limitsMap[empIdUpper] = remoteCapVal;
            }
            const hasRemoteLeader = emp.leaderId !== undefined && emp.leaderId !== null && String(emp.leaderId).trim() !== '';
            const resolvedLeader = hasRemoteLeader
              ? String(emp.leaderId).trim()
              : (empIdStr && leaderMap[empIdStr] !== undefined ? String(leaderMap[empIdStr] || '').trim() : '');
            if (empIdStr && hasRemoteLeader && leaderMap[empIdStr] === undefined) {
              leaderMap[empIdStr] = resolvedLeader;
            }
            return { ...emp, allowMultipleLogin: allowed, maxDailyLogins: resolvedMaxDaily, leaderId: resolvedLeader };
          });
          localStorage.setItem('techy_multi_login_perms', JSON.stringify(permMap));
          localStorage.setItem('techy_multi_login_limits', JSON.stringify(limitsMap));
          localStorage.setItem('techy_leader_map', JSON.stringify(leaderMap));
          const scopeCheck = resolveCallerTeamScope(enrichedData, enrichedEmployees);
          if (!scopeCheck.isScoped) {
            localStorage.setItem('techy_employees', JSON.stringify(enrichedEmployees));
          }
          result.data = enrichedEmployees;
        } else if (action === 'updateEmployee') {
          const hasResultMulti = result.data && result.data.allowMultipleLogin !== undefined && result.data.allowMultipleLogin !== null && String(result.data.allowMultipleLogin).trim() !== '';
          const targetId = (result.data && result.data.id) || enrichedData.id;
          if (targetId && hasResultMulti) {
            const serverMulti = result.data.allowMultipleLogin === true || String(result.data.allowMultipleLogin).trim().toLowerCase() === 'true';
            setUserMultiLoginPermission(targetId, serverMulti);
            result.data.allowMultipleLogin = serverMulti;
          } else if (targetId && enrichedData.allowMultipleLogin !== undefined) {
            const reqMulti = enrichedData.allowMultipleLogin === true || String(enrichedData.allowMultipleLogin).trim().toLowerCase() === 'true';
            setUserMultiLoginPermission(targetId, reqMulti);
            if (result.data) result.data.allowMultipleLogin = reqMulti;
          }
          const hasResultCap = result.data && result.data.maxDailyLogins !== undefined && result.data.maxDailyLogins !== null && String(result.data.maxDailyLogins).trim() !== '';
          if (targetId && hasResultCap) {
            const serverCap = normalizeMaxDailyLogins(result.data.maxDailyLogins);
            setUserMaxDailyLogins(targetId, serverCap);
            result.data.maxDailyLogins = serverCap;
          } else if (targetId && enrichedData.maxDailyLogins !== undefined) {
            const reqCap = normalizeMaxDailyLogins(enrichedData.maxDailyLogins);
            setUserMaxDailyLogins(targetId, reqCap);
            if (result.data) result.data.maxDailyLogins = reqCap;
          }
          if (enrichedData.id && enrichedData.leaderId !== undefined) {
            setEmployeeLeaderLocal(enrichedData.id, enrichedData.leaderId);
          }
          if (result.data && result.data.id && enrichedData.leaderId !== undefined) {
            result.data.leaderId = String(enrichedData.leaderId || '').trim();
          }
        } else if (action === 'addEmployee' && result.data && result.data.id) {
          const rawMulti = result.data.allowMultipleLogin !== undefined ? result.data.allowMultipleLogin : enrichedData.allowMultipleLogin;
          const allowed = rawMulti === true || String(rawMulti).trim().toLowerCase() === 'true';
          setUserMultiLoginPermission(result.data.id, allowed);
          result.data.allowMultipleLogin = allowed;
          const rawCap = result.data.maxDailyLogins !== undefined ? result.data.maxDailyLogins : enrichedData.maxDailyLogins;
          const resolvedCap = normalizeMaxDailyLogins(rawCap);
          setUserMaxDailyLogins(result.data.id, resolvedCap);
          result.data.maxDailyLogins = resolvedCap;
          if (enrichedData.leaderId !== undefined) {
            setEmployeeLeaderLocal(result.data.id, enrichedData.leaderId);
            result.data.leaderId = String(enrichedData.leaderId || '').trim();
          }
        } else if (action === 'assignTeamMembers') {
          const lid = String(enrichedData.leaderId || '').trim();
          const addIds = Array.isArray(enrichedData.addMemberIds) ? enrichedData.addMemberIds : [];
          const removeIds = Array.isArray(enrichedData.removeMemberIds) ? enrichedData.removeMemberIds : [];
          addIds.forEach(id => setEmployeeLeaderLocal(id, lid));
          removeIds.forEach(id => setEmployeeLeaderLocal(id, ''));
          const emps = JSON.parse(localStorage.getItem('techy_employees') || '[]');
          if (Array.isArray(emps) && emps.length > 0) {
            const addSet = new Set(addIds.map(x => String(x).trim()));
            const remSet = new Set(removeIds.map(x => String(x).trim()));
            emps.forEach(e => {
              if (!e || !e.id) return;
              const eid = String(e.id).trim();
              if (addSet.has(eid)) e.leaderId = lid;
              else if (remSet.has(eid)) e.leaderId = '';
            });
            localStorage.setItem('techy_employees', JSON.stringify(emps));
          }
        } else if (action === 'getProfile' && result.data && result.data.id) {
          if (result.data.allowMultipleLogin !== undefined && result.data.allowMultipleLogin !== null && String(result.data.allowMultipleLogin).trim() !== '') {
            const serverProfileMulti = result.data.allowMultipleLogin === true || String(result.data.allowMultipleLogin).trim().toLowerCase() === 'true';
            result.data.allowMultipleLogin = serverProfileMulti;
            setUserMultiLoginPermission(result.data.id, serverProfileMulti);
          } else {
            result.data.allowMultipleLogin = isUserMultiLoginAllowed(result.data);
          }
          if (result.data.maxDailyLogins !== undefined && result.data.maxDailyLogins !== null && String(result.data.maxDailyLogins).trim() !== '') {
            const serverProfileCap = normalizeMaxDailyLogins(result.data.maxDailyLogins);
            result.data.maxDailyLogins = serverProfileCap;
            setUserMaxDailyLogins(result.data.id, serverProfileCap);
          } else {
            result.data.maxDailyLogins = getUserMaxDailyLogins(result.data);
          }
          const emps = JSON.parse(localStorage.getItem('techy_employees') || '[]');
          const idx = emps.findIndex(e => String(e.id || '').trim().toUpperCase() === String(result.data.id).trim().toUpperCase());
          if (idx !== -1) emps[idx] = { ...emps[idx], ...result.data };
          else emps.push(result.data);
          localStorage.setItem('techy_employees', JSON.stringify(emps));
        } else if (action === 'getTodayAttendance') {
          const empId = enrichedData.empId || (enrichedData.data && enrichedData.data.empId) || (result.data && result.data.empId);
          const hasServerMulti = result.data && result.data.allowMultipleLogin !== undefined && result.data.allowMultipleLogin !== null && String(result.data.allowMultipleLogin).trim() !== '';
          const serverMultiAllowed = hasServerMulti
            ? (result.data.allowMultipleLogin === true || String(result.data.allowMultipleLogin).trim().toLowerCase() === 'true')
            : undefined;
          if (empId && serverMultiAllowed !== undefined) {
            setUserMultiLoginPermission(empId, serverMultiAllowed);
          }
          const hasServerCap = result.data && result.data.maxDailyLogins !== undefined && result.data.maxDailyLogins !== null && String(result.data.maxDailyLogins).trim() !== '';
          const serverMaxDaily = hasServerCap
            ? normalizeMaxDailyLogins(result.data.maxDailyLogins)
            : undefined;
          if (empId && serverMaxDaily !== undefined) {
            setUserMaxDailyLogins(empId, serverMaxDaily);
          }
          const extraSessions = getExtraDailySessionsForToday(empId);
          const baseSessions = (result.data && Array.isArray(result.data.todaySessions))
            ? result.data.todaySessions
            : (result.data ? [result.data] : []);
          const mergedToday = mergeUniqueAttendanceSessions(baseSessions, extraSessions);
          if (mergedToday.length > 0) {
            result.data = buildTodayAttendancePayload(mergedToday, empId, serverMultiAllowed, serverMaxDaily);
            saveTodayAttendanceMirror(empId, result.data);
          } else {
            clearTodayAttendanceMirrorIfEmpty(empId);
          }
        } else if (action === 'getAttendance') {
          const empId = enrichedData.empId || (enrichedData.data && enrichedData.data.empId);
          const month = enrichedData.month || (enrichedData.data && enrichedData.data.month);
          const year = enrichedData.year || (enrichedData.data && enrichedData.data.year);
          const remoteList = Array.isArray(result.data) ? result.data : (result.data && Array.isArray(result.data.records) ? result.data.records : []);
          const localExtras = getAllExtraDailySessions({ empId, month, year });
          const mergedList = mergeUniqueAttendanceSessions(remoteList, localExtras);
          if (Array.isArray(result.data)) {
            result.data = mergedList;
          } else if (result.data && Array.isArray(result.data.records)) {
            result.data.records = mergedList;
          }
        } else if (action === 'getAllAttendance') {
          const targetDate = enrichedData.date || (enrichedData.data && enrichedData.data.date) || new Date().toISOString().split('T')[0];
          const remoteList = Array.isArray(result.data) ? result.data : (result.data && Array.isArray(result.data.records) ? result.data.records : []);
          const localExtras = getAllExtraDailySessions({ date: targetDate });
          const mergedList = mergeUniqueAttendanceSessions(remoteList, localExtras);
          if (Array.isArray(result.data)) {
            result.data = mergedList;
          } else if (result.data && Array.isArray(result.data.records)) {
            result.data.records = mergedList;
          }
        } else if (action === 'getDashboardStats' && result.data) {
          const todayStrNow = new Date().toISOString().split('T')[0];
          const remoteToday = Array.isArray(result.data.todayRecords) ? result.data.todayRecords : [];
          const localExtrasToday = getAllExtraDailySessions({ date: todayStrNow });
          const mergedTodayAll = mergeUniqueAttendanceSessions(remoteToday, localExtrasToday);
          result.data.todayRecords = mergedTodayAll;
          result.data.totalSessionsToday = mergedTodayAll.length;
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
      const fallbackRes = handleLocalDemoCall(action, enrichedData);
      if (fallbackRes && fallbackRes.success) {
        recordAuditForMutation(action, enrichedData, fallbackRes, auditSnap, false);
      }
      return fallbackRes;
    }

    // Merge remote AuditLogs with any locally recorded entries
    if (result && result.success && action === 'getAuditLogs') {
      try {
        result.data = mergeAndNormalizeAuditLogs(Array.isArray(result.data) ? result.data : []);
      } catch (e) {}
    }

    // Defense-in-depth team scope filtering for scoped roles (even if remote GAS hasn't been redeployed yet)
    if (result && result.success) {
      try {
        applyTeamScopeToReadResult(action, result, enrichedData);
      } catch (e) {}
    }

    // Record Audit Trail entry for successful administrative/operational mutations
    if (result && result.success) {
      recordAuditForMutation(action, enrichedData, result, auditSnap, true);
    }

    if (isCacheableRead && result && result.success) {
      _readResponseCache.set(cacheKey, { ts: Date.now(), result });
    }
    return result;
  } catch (error) {
    console.warn(`[API] Remote call failed for "${action}", attempting fallback:`, error);
    const isLiveRemoteSession = Boolean(activeToken && !String(activeToken).startsWith('demo-token-'));
    if (isLiveRemoteSession && action !== 'login') {
      return {
        success: false,
        statusCode: 502,
        errorCode: 'REMOTE_ERROR',
        message: (error && error.message) ? `Backend request failed: ${error.message}` : 'Backend communication error. Please try again.'
      };
    }
    const fallbackRes = handleLocalDemoCall(action, enrichedData);
    if (fallbackRes && fallbackRes.success) {
      recordAuditForMutation(action, enrichedData, fallbackRes, auditSnap, false);
    }
    return fallbackRes;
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
  const cleanId = String(empId).trim();
  const upperId = cleanId.toUpperCase();
  const boolVal = allowed === true || String(allowed).trim().toLowerCase() === 'true';
  try {
    const permMap = getMultiLoginPermissionsMap();
    permMap[cleanId] = boolVal;
    if (upperId && upperId !== cleanId) {
      permMap[upperId] = boolVal;
    }
    localStorage.setItem('techy_multi_login_perms', JSON.stringify(permMap));

    const employees = JSON.parse(localStorage.getItem('techy_employees') || '[]');
    const idx = employees.findIndex(e => String(e && e.id || '').trim().toUpperCase() === upperId);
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
  // Prefer explicit allowMultipleLogin carried on a fresh employee/attendance object over stale localStorage
  if (typeof empObjOrId === 'object' && empObjOrId.allowMultipleLogin !== undefined && empObjOrId.allowMultipleLogin !== null && String(empObjOrId.allowMultipleLogin).trim() !== '') {
    return empObjOrId.allowMultipleLogin === true || String(empObjOrId.allowMultipleLogin).trim().toLowerCase() === 'true';
  }
  const rawId = typeof empObjOrId === 'object' ? empObjOrId.id : String(empObjOrId);
  const empId = String(rawId || '').trim();
  const empUpper = empId.toUpperCase();
  const permMap = getMultiLoginPermissionsMap();
  if (empId && permMap[empId] !== undefined) {
    return Boolean(permMap[empId]);
  }
  if (empUpper && permMap[empUpper] !== undefined) {
    return Boolean(permMap[empUpper]);
  }
  if (typeof localStorage !== 'undefined' && empUpper) {
    try {
      const employees = JSON.parse(localStorage.getItem('techy_employees') || '[]');
      const found = employees.find(e => String(e && e.id || '').trim().toUpperCase() === empUpper);
      if (found && found.allowMultipleLogin !== undefined && found.allowMultipleLogin !== null && String(found.allowMultipleLogin).trim() !== '') {
        return found.allowMultipleLogin === true || String(found.allowMultipleLogin).trim().toLowerCase() === 'true';
      }
    } catch (_) {}
  }
  return false;
}

function normalizeMaxDailyLogins(val) {
  if (val === undefined || val === null || String(val).trim() === '') return 0;
  const n = parseInt(String(val).trim(), 10);
  if (!Number.isFinite(n) || n < 2) return 0;
  return Math.min(20, n);
}

function getMultiLoginLimitsMap() {
  if (typeof localStorage === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem('techy_multi_login_limits') || '{}') || {};
  } catch (_) {
    return {};
  }
}

function setUserMaxDailyLogins(empId, maxLogins) {
  const normalized = normalizeMaxDailyLogins(maxLogins);
  if (!empId || typeof localStorage === 'undefined') return normalized;
  const cleanId = String(empId).trim();
  const upperId = cleanId.toUpperCase();
  try {
    const limitsMap = getMultiLoginLimitsMap();
    limitsMap[cleanId] = normalized;
    if (upperId && upperId !== cleanId) {
      limitsMap[upperId] = normalized;
    }
    localStorage.setItem('techy_multi_login_limits', JSON.stringify(limitsMap));

    const employees = JSON.parse(localStorage.getItem('techy_employees') || '[]');
    const idx = employees.findIndex(e => String(e && e.id || '').trim().toUpperCase() === upperId);
    if (idx !== -1) {
      employees[idx].maxDailyLogins = normalized;
      localStorage.setItem('techy_employees', JSON.stringify(employees));
    }
  } catch (e) {
    console.warn('Could not persist max daily logins:', e);
  }
  return normalized;
}

function getUserMaxDailyLogins(empObjOrId) {
  if (!empObjOrId) return 0;
  if (typeof empObjOrId === 'object' && empObjOrId.maxDailyLogins !== undefined && empObjOrId.maxDailyLogins !== null && String(empObjOrId.maxDailyLogins).trim() !== '') {
    return normalizeMaxDailyLogins(empObjOrId.maxDailyLogins);
  }
  const rawId = typeof empObjOrId === 'object' ? (empObjOrId.id || empObjOrId.empId) : String(empObjOrId);
  const empId = String(rawId || '').trim();
  const empUpper = empId.toUpperCase();
  const limitsMap = getMultiLoginLimitsMap();
  if (empId && limitsMap[empId] !== undefined) {
    return normalizeMaxDailyLogins(limitsMap[empId]);
  }
  if (empUpper && limitsMap[empUpper] !== undefined) {
    return normalizeMaxDailyLogins(limitsMap[empUpper]);
  }
  if (typeof localStorage !== 'undefined' && empUpper) {
    try {
      const employees = JSON.parse(localStorage.getItem('techy_employees') || '[]');
      const found = employees.find(e => String(e && e.id || '').trim().toUpperCase() === empUpper);
      if (found && found.maxDailyLogins !== undefined && found.maxDailyLogins !== null && String(found.maxDailyLogins).trim() !== '') {
        return normalizeMaxDailyLogins(found.maxDailyLogins);
      }
    } catch (_) {}
  }
  return 0;
}

function getLocalTodayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeAttendanceDateKey(val) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(val).trim();
  if (!s) return '';
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return s.split('T')[0];
}

function stripLargePhotoData(rec) {
  if (!rec || typeof rec !== 'object') return rec;
  const copy = {};
  Object.keys(rec).forEach(k => {
    if (k === 'todaySessions') return;
    const v = rec[k];
    if (typeof v === 'string' && v.startsWith('data:image/') && v.length > 256) {
      copy[k] = '';
    } else {
      copy[k] = v;
    }
  });
  return copy;
}

function buildTodayAttendancePayload(sessionsList, empId, explicitMultiAllowed, explicitMaxDailyLogins) {
  const cleanSessions = (Array.isArray(sessionsList) ? sessionsList : [])
    .filter(s => s && typeof s === 'object' && s.checkInTime && String(s.checkInTime).trim() !== '')
    .map((s, idx, arr) => {
      const copy = {};
      Object.keys(s).forEach(k => {
        if (k !== 'todaySessions') copy[k] = s[k];
      });
      copy.date = normalizeAttendanceDateKey(copy.date) || getLocalTodayDateString();
      copy.sessionNumber = idx + 1;
      copy.totalSessions = arr.length;
      return copy;
    });

  if (cleanSessions.length === 0) return null;

  // Prefer the latest open session (no checkOutTime) so the UI never hides an active session behind a closed one
  const openSession = [...cleanSessions].reverse().find(
    s => !s.checkOutTime || String(s.checkOutTime).trim() === ''
  );
  const preferred = openSession || cleanSessions[cleanSessions.length - 1];
  const outCount = cleanSessions.filter(
    s => s.checkOutTime && String(s.checkOutTime).trim() !== ''
  ).length;
  const totalHrs = cleanSessions.reduce(
    (sum, s) => sum + parseHoursNumeric(s.totalHours, s.checkInTime, s.checkOutTime, s.checkInServerTime, s.checkOutServerTime),
    0
  );

  let resolvedMultiAllowed;
  if (typeof explicitMultiAllowed === 'boolean') {
    resolvedMultiAllowed = explicitMultiAllowed;
  } else if (preferred.allowMultipleLogin !== undefined && preferred.allowMultipleLogin !== null && String(preferred.allowMultipleLogin).trim() !== '') {
    resolvedMultiAllowed = preferred.allowMultipleLogin === true || String(preferred.allowMultipleLogin).trim().toLowerCase() === 'true';
  } else {
    resolvedMultiAllowed = isUserMultiLoginAllowed(empId || preferred.empId);
  }

  let resolvedMaxDailyLogins;
  if (explicitMaxDailyLogins !== undefined && explicitMaxDailyLogins !== null && String(explicitMaxDailyLogins).trim() !== '') {
    resolvedMaxDailyLogins = normalizeMaxDailyLogins(explicitMaxDailyLogins);
  } else if (preferred.maxDailyLogins !== undefined && preferred.maxDailyLogins !== null && String(preferred.maxDailyLogins).trim() !== '') {
    resolvedMaxDailyLogins = normalizeMaxDailyLogins(preferred.maxDailyLogins);
  } else {
    resolvedMaxDailyLogins = getUserMaxDailyLogins(empId || preferred.empId);
  }

  const remainingLogins = (resolvedMultiAllowed && resolvedMaxDailyLogins >= 2)
    ? Math.max(0, resolvedMaxDailyLogins - cleanSessions.length)
    : null;
  const dailyLimitReached = Boolean(
    resolvedMultiAllowed &&
    resolvedMaxDailyLogins >= 2 &&
    cleanSessions.length >= resolvedMaxDailyLogins &&
    outCount >= cleanSessions.length
  );

  return {
    ...preferred,
    sessionNumber: preferred.sessionNumber || cleanSessions.length,
    sessionCount: cleanSessions.length,
    checkInCount: cleanSessions.length,
    checkOutCount: outCount,
    totalDailyHours: Math.round(totalHrs * 100) / 100,
    todaySessions: cleanSessions,
    allowMultipleLogin: resolvedMultiAllowed,
    maxDailyLogins: resolvedMaxDailyLogins,
    remainingLogins,
    dailyLimitReached
  };
}

function saveTodayAttendanceMirror(empId, record) {
  if (!empId || !record || typeof localStorage === 'undefined') return;
  try {
    const todayLocal = getLocalTodayDateString();
    const empKey = String(empId).trim().toUpperCase();
    const storeKey = `${empKey}_${todayLocal}`;
    const rawStore = JSON.parse(localStorage.getItem('techy_today_attendance_mirror') || '{}') || {};
    // Prune stale dates
    const nextStore = {};
    Object.keys(rawStore).forEach(k => {
      if (k.endsWith(`_${todayLocal}`)) nextStore[k] = rawStore[k];
    });

    const incomingSessions = Array.isArray(record.todaySessions) && record.todaySessions.length > 0
      ? record.todaySessions.map(stripLargePhotoData)
      : [stripLargePhotoData(record)];

    const existingList = Array.isArray(nextStore[storeKey]) ? nextStore[storeKey] : [];
    const updatedList = [...existingList];

    incomingSessions.forEach(inc => {
      if (!inc || !inc.checkInTime) return;
      let matchIdx = -1;
      if (inc.recordId) {
        matchIdx = updatedList.findIndex(x => x && x.recordId && String(x.recordId) === String(inc.recordId));
      }
      if (matchIdx === -1 && inc.checkOutTime) {
        matchIdx = updatedList.findIndex(x => x && (!x.checkOutTime || String(x.checkOutTime).trim() === ''));
      }
      if (matchIdx === -1) {
        matchIdx = updatedList.findIndex(
          x => x && String(x.checkInTime || '').trim().toLowerCase() === String(inc.checkInTime || '').trim().toLowerCase()
        );
      }
      if (matchIdx !== -1) {
        updatedList[matchIdx] = { ...updatedList[matchIdx], ...inc };
      } else {
        updatedList.push(inc);
      }
    });

    nextStore[storeKey] = updatedList;
    localStorage.setItem('techy_today_attendance_mirror', JSON.stringify(nextStore));
  } catch (_) {}
}

function clearTodayAttendanceMirrorIfEmpty(empId) {
  if (!empId || typeof localStorage === 'undefined') return;
  try {
    const todayLocal = getLocalTodayDateString();
    const storeKey = `${String(empId).trim().toUpperCase()}_${todayLocal}`;
    const rawStore = JSON.parse(localStorage.getItem('techy_today_attendance_mirror') || '{}') || {};
    if (storeKey in rawStore) {
      delete rawStore[storeKey];
      localStorage.setItem('techy_today_attendance_mirror', JSON.stringify(rawStore));
    }
  } catch (_) {}
}

function getTodayAttendanceMirror(empId) {
  if (!empId || typeof localStorage === 'undefined') return null;
  try {
    const todayLocal = getLocalTodayDateString();
    const storeKey = `${String(empId).trim().toUpperCase()}_${todayLocal}`;
    const rawStore = JSON.parse(localStorage.getItem('techy_today_attendance_mirror') || '{}') || {};
    const list = Array.isArray(rawStore[storeKey]) ? rawStore[storeKey] : [];
    if (list.length === 0) return null;
    return buildTodayAttendancePayload(list, empId);
  } catch (_) {
    return null;
  }
}

function getExtraDailySessionsForToday(empId) {
  if (!empId || typeof localStorage === 'undefined') return [];
  try {
    const todayLocal = getLocalTodayDateString();
    const todayUtc = new Date().toISOString().split('T')[0];
    const store = JSON.parse(localStorage.getItem('techy_extra_daily_sessions') || '{}') || {};
    const primary = Array.isArray(store[`${empId}_${todayLocal}`]) ? store[`${empId}_${todayLocal}`] : [];
    if (todayUtc !== todayLocal && Array.isArray(store[`${empId}_${todayUtc}`])) {
      return mergeUniqueAttendanceSessions(primary, store[`${empId}_${todayUtc}`]);
    }
    return primary;
  } catch (_) {
    return [];
  }
}

function saveExtraDailySessionsForToday(empId, sessionsList) {
  if (!empId || typeof localStorage === 'undefined') return;
  try {
    const todayLocal = getLocalTodayDateString();
    const store = JSON.parse(localStorage.getItem('techy_extra_daily_sessions') || '{}') || {};
    const key = `${empId}_${todayLocal}`;
    store[key] = Array.isArray(sessionsList) ? sessionsList : [];
    localStorage.setItem('techy_extra_daily_sessions', JSON.stringify(store));
  } catch (_) {}
}

function getAllExtraDailySessions(filter = {}) {
  if (typeof localStorage === 'undefined') return [];
  try {
    const store = JSON.parse(localStorage.getItem('techy_extra_daily_sessions') || '{}') || {};
    const out = [];
    Object.keys(store).forEach(key => {
      const list = Array.isArray(store[key]) ? store[key] : [];
      list.forEach(item => {
        if (!item) return;
        const dStr = String(item.date || '').split('T')[0];
        if (filter.empId && String(item.empId || '').trim() !== String(filter.empId).trim()) return;
        if (filter.date && dStr !== String(filter.date).split('T')[0]) return;
        if (filter.month && filter.year && dStr) {
          const parts = dStr.split('-');
          if (parts.length < 2) return;
          if (parseInt(parts[0], 10) !== parseInt(filter.year, 10) || parseInt(parts[1], 10) !== parseInt(filter.month, 10)) return;
        }
        out.push(item);
      });
    });
    return out;
  } catch (_) {
    return [];
  }
}

function parseClockToMinutes(timeStr) {
  if (!timeStr) return null;
  const raw = String(timeStr).trim();
  if (!raw) return null;
  // ISO timestamp string
  if (raw.includes('T') && !isNaN(Date.parse(raw))) {
    const d = new Date(raw);
    return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  }
  const m12 = raw.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (m12) {
    let h = parseInt(m12[1], 10);
    const min = parseInt(m12[2], 10);
    const sec = m12[3] ? parseInt(m12[3], 10) : 0;
    const ap = m12[4].toUpperCase();
    if (ap === 'PM' && h < 12) h += 12;
    if (ap === 'AM' && h === 12) h = 0;
    return h * 60 + min + sec / 60;
  }
  const m24 = raw.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (m24) {
    const h = parseInt(m24[1], 10);
    const min = parseInt(m24[2], 10);
    const sec = m24[3] ? parseInt(m24[3], 10) : 0;
    return h * 60 + min + sec / 60;
  }
  return null;
}

function parseHoursNumeric(totalHoursVal, checkInTime, checkOutTime, checkInServerTime, checkOutServerTime) {
  if (totalHoursVal !== undefined && totalHoursVal !== null && String(totalHoursVal).trim() !== '') {
    const str = String(totalHoursVal).trim();
    const hm = str.match(/(\d+)\s*h(?:\s*(\d+)\s*m)?/i);
    if (hm) {
      return (parseInt(hm[1], 10) || 0) + ((parseInt(hm[2], 10) || 0) / 60);
    }
    const num = parseFloat(str);
    if (Number.isFinite(num) && num >= 0) return num;
  }
  if (checkInServerTime && checkOutServerTime) {
    const t1 = Date.parse(checkInServerTime);
    const t2 = Date.parse(checkOutServerTime);
    if (!isNaN(t1) && !isNaN(t2) && t2 >= t1) {
      return Math.round(((t2 - t1) / 3600000) * 100) / 100;
    }
  }
  if (checkInTime && checkOutTime) {
    const m1 = parseClockToMinutes(checkInTime);
    const m2 = parseClockToMinutes(checkOutTime);
    if (m1 !== null && m2 !== null && m2 >= m1) {
      return Math.round(((m2 - m1) / 60) * 100) / 100;
    }
  }
  return 0;
}

function formatSessionHours(hoursNum) {
  const n = Number(hoursNum);
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n < 1) {
    const mins = Math.max(1, Math.round(n * 60));
    return `${mins}m (${n.toFixed(2)} hrs)`;
  }
  const rounded = Math.round(n * 100) / 100;
  const hrs = Math.floor(rounded);
  const mins = Math.round((rounded - hrs) * 60);
  if (mins === 0) return `${hrs}.0 hrs`;
  if (mins === 60) return `${hrs + 1}.0 hrs`;
  return `${hrs}h ${String(mins).padStart(2, '0')}m`;
}

function mergeUniqueAttendanceSessions(primaryList, extraList) {
  const base = Array.isArray(primaryList) ? [...primaryList] : [];
  const extras = Array.isArray(extraList) ? extraList : [];
  if (extras.length === 0) return base;
  const seenKeys = new Set();
  const makeKey = (r) => {
    const d = String((r && r.date) || '').split('T')[0];
    const eid = String((r && r.empId) || '').trim().toUpperCase();
    const cin = String((r && r.checkInTime) || '').trim().toLowerCase();
    return `${eid}|${d}|${cin}`;
  };
  base.forEach(r => {
    if (!r) return;
    if (r.recordId) seenKeys.add('id:' + String(r.recordId));
    seenKeys.add(makeKey(r));
  });
  extras.forEach(r => {
    if (!r) return;
    const kId = r.recordId ? ('id:' + String(r.recordId)) : '';
    const kComp = makeKey(r);
    if ((kId && seenKeys.has(kId)) || seenKeys.has(kComp)) return;
    if (kId) seenKeys.add(kId);
    seenKeys.add(kComp);
    base.push(r);
  });
  return base;
}

function groupAttendanceSessions(records, mode = 'byEmployee') {
  const groups = {};
  (records || []).forEach((r, originalIndex) => {
    if (!r) return;
    const dateKey = String(r.date || '').split('T')[0];
    const empKey = String(r.empId || '').trim();
    const key = mode === 'byDate' ? dateKey : (mode === 'byEmployeeDate' ? `${empKey}|${dateKey}` : empKey);
    if (!key) return;
    if (!groups[key]) groups[key] = [];
    groups[key].push({ ...r, _origIdx: originalIndex });
  });

  const result = {};
  Object.keys(groups).forEach(key => {
    const list = groups[key].sort((a, b) => {
      const tA = a.checkInServerTime ? Date.parse(a.checkInServerTime) : NaN;
      const tB = b.checkInServerTime ? Date.parse(b.checkInServerTime) : NaN;
      if (!isNaN(tA) && !isNaN(tB) && tA !== tB) return tA - tB;
      const mA = parseClockToMinutes(a.checkInTime);
      const mB = parseClockToMinutes(b.checkInTime);
      if (mA !== null && mB !== null && mA !== mB) return mA - mB;
      return (a._origIdx || 0) - (b._origIdx || 0);
    });

    let checkOutCount = 0;
    let totalHoursNum = 0;
    const enrichedSessions = list.map((s, idx) => {
      const hasOut = Boolean(s.checkOutTime && String(s.checkOutTime).trim() !== '');
      if (hasOut) checkOutCount++;
      const hrs = hasOut
        ? parseHoursNumeric(s.totalHours, s.checkInTime, s.checkOutTime, s.checkInServerTime, s.checkOutServerTime)
        : 0;
      totalHoursNum += hrs;
      return {
        ...s,
        sessionNumber: idx + 1,
        totalSessions: list.length,
        sessionHoursNumeric: Math.round(hrs * 100) / 100,
        sessionHoursFormatted: hasOut ? formatSessionHours(hrs) : 'Active'
      };
    });

    const firstSession = enrichedSessions[0];
    const latestSession = enrichedSessions[enrichedSessions.length - 1];
    const latestCompleted = [...enrichedSessions].reverse().find(s => s.checkOutTime && String(s.checkOutTime).trim() !== '') || null;
    const activeSessionCount = enrichedSessions.length - checkOutCount;
    const roundedTotalHours = Math.round(totalHoursNum * 100) / 100;
    const firstStatus = firstSession.status || 'Present';

    result[key] = {
      key,
      empId: firstSession.empId,
      name: firstSession.name || latestSession.name || firstSession.empId,
      department: firstSession.department || latestSession.department || 'General',
      date: String(firstSession.date || '').split('T')[0],
      sessions: enrichedSessions,
      sessionCount: enrichedSessions.length,
      checkInCount: enrichedSessions.length,
      checkOutCount,
      activeSessionCount,
      hasActiveSession: activeSessionCount > 0,
      firstSession,
      latestSession,
      latestCompleted,
      status: firstStatus,
      totalHoursNumeric: roundedTotalHours,
      totalHoursFormatted: roundedTotalHours > 0
        ? formatSessionHours(roundedTotalHours)
        : (activeSessionCount > 0 ? 'In progress' : '—')
    };
  });
  return result;
}

function _attFormatTimeSafe(val) {
  if (typeof window !== 'undefined' && typeof window.formatTime === 'function') {
    return window.formatTime(val);
  }
  if (!val) return '--:--';
  const s = String(val).trim();
  if (!s) return '--:--';
  if (s.includes('T') && !isNaN(Date.parse(s))) {
    return new Date(s).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return s;
}

function _attFormatDateSafe(val) {
  if (typeof window !== 'undefined' && typeof window.formatDate === 'function') {
    return window.formatDate(val);
  }
  if (!val) return '—';
  const d = new Date(String(val).split('T')[0] + 'T00:00:00');
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function _attToThumbUrl(url) {
  if (!url) return '';
  const s = String(url).trim();
  if (s.startsWith('data:image/')) return s;
  const m = s.match(/(?:\/d\/|[?&]id=)([a-zA-Z0-9_-]{10,})/);
  if (m && s.includes('drive.google.com')) {
    return `https://drive.google.com/thumbnail?id=${m[1]}&sz=w200`;
  }
  return s;
}

function renderSessionCountCellHtml(group, groupKey, onClickFnName) {
  if (!group || !Array.isArray(group.sessions) || group.sessions.length === 0) {
    return '<span style="color:#9CA3AF; font-size:0.8rem;">0 In · 0 Out</span>';
  }
  const inCount = group.checkInCount || group.sessions.length;
  const outCount = group.checkOutCount || 0;
  const activeCount = Math.max(0, inCount - outCount);
  const isMulti = inCount > 1;
  const safeKey = escapeJsAttr(groupKey || '');
  const safeFn = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(String(onClickFnName || '')) ? String(onClickFnName) : 'void';
  const btnLabel = isMulti
    ? `View ${inCount} Sessions`
    : 'Session #1 Details';
  return `
    <div class="att-session-cell">
      <div class="att-session-counts">
        <span class="att-in-num">${inCount} In</span>
        <span class="att-sep" aria-hidden="true">·</span>
        <span class="att-out-num">${outCount} Out</span>
      </div>
      ${activeCount > 0 ? `<div class="att-session-active-note">${activeCount} active now</div>` : ''}
      <button type="button" class="att-session-trigger ${isMulti ? '' : 'is-single'}" onclick="${safeFn}('${safeKey}')">
        ${typeof lucideIcon === 'function' ? lucideIcon('layers', 12) : ''}
        <span>${btnLabel}</span>
      </button>
    </div>
  `;
}

function renderInlineSessionTimesHtml(sessions, field, groupKey, onClickFnName) {
  const list = Array.isArray(sessions) ? sessions : [];
  if (list.length === 0) return '<span style="color:#9CA3AF;">--:--</span>';
  if (list.length === 1) {
    const val = list[0][field];
    return `<div style="font-weight:600; color:#1F2937; font-variant-numeric:tabular-nums;">${escapeHtml(val ? _attFormatTimeSafe(val) : '--:--')}</div>`;
  }
  const maxVisible = 3;
  const visible = list.slice(0, maxVisible);
  const hiddenCount = list.length - visible.length;
  const safeKey = escapeJsAttr(groupKey || '');
  const safeFn = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(String(onClickFnName || '')) ? String(onClickFnName) : 'void';
  const rowsHtml = visible.map((s) => {
    const tVal = s[field];
    const tDisplay = tVal
      ? `<span style="font-weight:600; color:#1F2937;">${escapeHtml(_attFormatTimeSafe(tVal))}</span>`
      : `<span style="color:#D97706; font-weight:600; font-size:0.76rem;">Active</span>`;
    return `<div class="att-inline-time-row"><span class="att-inline-session-idx">#${Number(s.sessionNumber) || 1}</span>${tDisplay}</div>`;
  }).join('');
  const moreHtml = hiddenCount > 0
    ? `<button type="button" class="att-inline-more-link" onclick="${safeFn}('${safeKey}')">+${hiddenCount} more session${hiddenCount > 1 ? 's' : ''}</button>`
    : '';
  return `<div class="att-inline-time-list">${rowsHtml}${moreHtml}</div>`;
}

function openAttendanceSessionsModal(group, options = {}) {
  if (typeof document === 'undefined' || !group) return;
  const modal = document.getElementById('attendanceSessionsModal');
  const titleEl = document.getElementById('sessionsModalTitle');
  const subtitleEl = document.getElementById('sessionsModalSubtitle');
  const inEl = document.getElementById('sessionsModalCheckIns');
  const outEl = document.getElementById('sessionsModalCheckOuts');
  const actEl = document.getElementById('sessionsModalActive');
  const hrsEl = document.getElementById('sessionsModalTotalHours');
  const listEl = document.getElementById('sessionsModalList');
  const footerNoteEl = document.getElementById('sessionsModalFooterNote');

  if (!modal || !listEl) return;

  const sessions = Array.isArray(group.sessions) ? group.sessions : [];
  const personName = options.personName || group.name || group.empId || 'User';
  const empIdLabel = options.empId || group.empId || '';
  const deptLabel = options.department || group.department || '';
  const dateLabel = _attFormatDateSafe(options.date || group.date);

  if (titleEl) {
    titleEl.textContent = options.title || `${personName} — Daily Check-In & Check-Out Sessions`;
  }
  if (subtitleEl) {
    const parts = [dateLabel];
    if (empIdLabel) parts.push(`ID: ${empIdLabel}`);
    if (deptLabel) parts.push(deptLabel);
    subtitleEl.textContent = parts.join(' · ');
  }
  if (inEl) inEl.textContent = String(group.checkInCount || sessions.length);
  if (outEl) outEl.textContent = String(group.checkOutCount || 0);
  if (actEl) actEl.textContent = String(group.activeSessionCount || 0);
  if (hrsEl) hrsEl.textContent = group.totalHoursFormatted || '—';
  if (footerNoteEl) {
    footerNoteEl.textContent = `${sessions.length} session${sessions.length === 1 ? '' : 's'} logged on ${dateLabel}`;
  }

  const renderModalLocBlock = (addr, lat, lng, cls, acc, ver, extra, hasTime) => {
    const meta = {
      statusLabel: extra.statusLabel,
      officeMatch: extra.officeMatch,
      branchName: extra.branchName,
      accuracy: acc,
      classification: cls,
      verification: ver,
      lat,
      lng,
      flags: extra.flags,
      errorMessage: extra.errorMessage
    };
    const safeAddr = (typeof sanitizeLegacyLocationAddress === 'function')
      ? sanitizeLegacyLocationAddress(addr, meta)
      : (addr || (lat && lng ? `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}` : 'Location recorded'));
    const badgeHtml = (typeof formatPhase5StatusBadgeHtml === 'function')
      ? formatPhase5StatusBadgeHtml(meta)
      : '';
    if (!hasTime && !lat && !lng && !addr) {
      return '<div class="att-session-io-addr" style="color:#94A3B8;">Not checked out yet</div>';
    }
    const safeLat = formatSafeCoord(lat, 90);
    const safeLng = formatSafeCoord(lng, 180);
    const mapLink = (safeLat !== null && safeLng !== null)
      ? `<a href="https://www.openstreetmap.org/?mlat=${safeLat}&mlon=${safeLng}#map=17/${safeLat}/${safeLng}" target="_blank" rel="noopener noreferrer" class="loc-badge ui-icon-inline" style="font-size:0.74rem;">
          ${typeof lucideIcon === 'function' ? lucideIcon('map-pin', 12) : ''} Map (${safeLat.toFixed(4)}, ${safeLng.toFixed(4)})
        </a>`
      : '';
    return `
      <div class="att-session-io-addr">${escapeHtml(safeAddr)}</div>
      <div class="att-session-io-actions">
        ${mapLink}
        ${badgeHtml}
      </div>
    `;
  };

  const renderModalPhotoBtn = (url, titleText, captionText) => {
    const validUrl = sanitizeImageUrl(url);
    if (!validUrl) return '';
    const thumb = sanitizeImageUrl(_attToThumbUrl(validUrl));
    const safeUrl = escapeJsAttr(validUrl);
    const safeTitle = escapeJsAttr(titleText || '');
    const safeCaption = escapeJsAttr(captionText || '');
    return `
      <button type="button" onclick="window.viewAttendancePhoto && window.viewAttendancePhoto('${safeUrl}', '${safeTitle}', '${safeCaption}')" style="background:#F5F3FF; border:1px solid #DDD6FE; padding:3px 8px 3px 4px; border-radius:7px; cursor:pointer; color:#6D28D9; font-weight:600; font-size:0.75rem; display:inline-flex; align-items:center; gap:5px; margin-top:4px; width:fit-content;">
        ${thumb ? `<img src="${escapeHtml(thumb)}" alt="Photo" loading="lazy" style="width:22px; height:22px; border-radius:5px; object-fit:cover; background:#E5E7EB;" onerror="this.style.display='none'">` : ''}
        <span>View Photo</span>
      </button>
    `;
  };

  listEl.innerHTML = sessions.map((s) => {
    const num = s.sessionNumber || 1;
    const hasOut = Boolean(s.checkOutTime && String(s.checkOutTime).trim() !== '');
    const stLower = String(s.status || 'Present').toLowerCase();
    const statusClass = !hasOut ? 'is-open' : (stLower === 'late' ? 'is-late' : 'is-present');
    const statusLabel = !hasOut
      ? `${s.status || 'Present'} · Active Session`
      : (s.status || 'Present');

    const inTimeFmt = _attFormatTimeSafe(s.checkInTime);
    const outTimeFmt = hasOut ? _attFormatTimeSafe(s.checkOutTime) : 'Active — Not checked out';

    const inExtra = {
      statusLabel: s.checkInStatusLabel,
      officeMatch: s.checkInOfficeMatch,
      branchName: s.checkInBranchName,
      flags: s.checkInFlags,
      errorMessage: s.checkInErrorMessage
    };
    const outExtra = {
      statusLabel: s.checkOutStatusLabel,
      officeMatch: s.checkOutOfficeMatch,
      branchName: s.checkOutBranchName,
      flags: s.checkOutFlags,
      errorMessage: s.checkOutErrorMessage
    };

    const inLocHtml = renderModalLocBlock(s.checkInAddress, s.checkInLat, s.checkInLng, s.checkInClassification, s.checkInAccuracy, s.checkInVerification, inExtra, Boolean(s.checkInTime));
    const outLocHtml = renderModalLocBlock(s.checkOutAddress, s.checkOutLat, s.checkOutLng, s.checkOutClassification, s.checkOutAccuracy, s.checkOutVerification, outExtra, hasOut);

    const inPhotoHtml = renderModalPhotoBtn(s.checkInPhotoUrl, `${personName} — Session #${num} Check-In`, `Session #${num} checked in at ${inTimeFmt} on ${dateLabel}`);
    const outPhotoHtml = renderModalPhotoBtn(s.checkOutPhotoUrl, `${personName} — Session #${num} Check-Out`, `Session #${num} checked out at ${outTimeFmt} on ${dateLabel}`);

    const durLabel = hasOut
      ? (s.sessionHoursFormatted || formatSessionHours(parseHoursNumeric(s.totalHours, s.checkInTime, s.checkOutTime, s.checkInServerTime, s.checkOutServerTime)))
      : 'In progress';

    return `
      <div class="att-session-entry">
        <div class="att-session-entry-head">
          <div class="att-session-entry-label">
            <span class="att-session-num-tag">#${num}</span>
            <span>Session ${num}</span>
            <span style="color:#CBD5E1;" aria-hidden="true">·</span>
            <span class="att-session-meta-inline ${statusClass}">${escapeHtml(statusLabel)}</span>
          </div>
          <div class="att-session-duration">${escapeHtml(durLabel)}</div>
        </div>
        <div class="att-session-io-grid">
          <div class="att-session-io-col">
            <div class="att-session-io-kicker">Check-In #${num}</div>
            <div class="att-session-io-time">${escapeHtml(inTimeFmt)}</div>
            ${inPhotoHtml}
            ${inLocHtml}
          </div>
          <div class="att-session-io-col">
            <div class="att-session-io-kicker">Check-Out #${num}</div>
            <div class="att-session-io-time" style="${hasOut ? '' : 'color:#D97706; font-size:0.86rem;'}">${escapeHtml(outTimeFmt)}</div>
            ${outPhotoHtml}
            ${outLocHtml}
          </div>
        </div>
      </div>
    `;
  }).join('');

  modal.style.display = 'flex';
}

if (typeof window !== 'undefined') {
  window.getMultiLoginPermissionsMap = getMultiLoginPermissionsMap;
  window.setUserMultiLoginPermission = setUserMultiLoginPermission;
  window.isUserMultiLoginAllowed = isUserMultiLoginAllowed;
  window.getExtraDailySessionsForToday = getExtraDailySessionsForToday;
  window.getAllExtraDailySessions = getAllExtraDailySessions;
  window.parseHoursNumeric = parseHoursNumeric;
  window.formatSessionHours = formatSessionHours;
  window.groupAttendanceSessions = groupAttendanceSessions;
  window.mergeUniqueAttendanceSessions = mergeUniqueAttendanceSessions;
  window.renderSessionCountCellHtml = renderSessionCountCellHtml;
  window.renderInlineSessionTimesHtml = renderInlineSessionTimesHtml;
  window.openAttendanceSessionsModal = openAttendanceSessionsModal;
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

function demoErrorResponse(statusCode, errorCode, message) {
  return { success: false, statusCode, errorCode, message };
}

function demoUnauthorized(message) {
  return demoErrorResponse(401, 'UNAUTHORIZED', message || 'Unauthorized: Please log in to continue.');
}

function demoForbidden(message) {
  return demoErrorResponse(403, 'FORBIDDEN', message || 'Forbidden: You do not have permission to perform this action.');
}

function demoNotFound(message) {
  return demoErrorResponse(404, 'NOT_FOUND', message || 'Record not found.');
}

function sanitizeDemoEmployee(emp) {
  if (!emp || typeof emp !== 'object') return emp;
  const copy = { ...emp };
  delete copy.password;
  return copy;
}

function sanitizeDemoAsset(asset, isAdmin) {
  if (!asset || typeof asset !== 'object') return asset;
  const copy = { ...asset };
  if (!isAdmin) {
    delete copy.licenseKey;
    delete copy.purchaseCost;
  }
  return copy;
}

function getDemoSessionsMap() {
  if (typeof localStorage === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem('techy_demo_sessions') || '{}') || {};
  } catch (_) {
    return {};
  }
}

function issueDemoSessionToken(empId) {
  const rand = Math.random().toString(36).slice(2, 10);
  const token = `demo-token-${String(empId).trim()}-${Date.now()}-${rand}`;
  try {
    const map = getDemoSessionsMap();
    map[token] = { empId: String(empId).trim(), issuedAt: Date.now() };
    localStorage.setItem('techy_demo_sessions', JSON.stringify(map));
  } catch (_) {}
  return token;
}

function revokeDemoSessionToken(token) {
  if (!token || typeof localStorage === 'undefined') return;
  try {
    const map = getDemoSessionsMap();
    if (map[token]) {
      delete map[token];
      localStorage.setItem('techy_demo_sessions', JSON.stringify(map));
    }
  } catch (_) {}
}

function resolveDemoSessionAuth(data, employees) {
  const hasExplicitToken = Boolean(data && typeof data === 'object' && Object.prototype.hasOwnProperty.call(data, 'token'));
  const session = (typeof getSession === 'function') ? getSession() : null;
  const token = String(
    hasExplicitToken
      ? (data.token || '')
      : ((session && session.userToken) ||
         (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userToken')) ||
         (typeof localStorage !== 'undefined' && localStorage.getItem('userToken')) ||
         '')
  ).trim();

  if (!token) return null;

  const sessionsMap = getDemoSessionsMap();
  let empId = '';
  if (sessionsMap[token] && sessionsMap[token].empId) {
    empId = String(sessionsMap[token].empId).trim();
  } else if (!hasExplicitToken && token.startsWith('demo-token-')) {
    // Backwards-compatible fallback for already-signed-in browser tabs using legacy demo-token-<ts>
    empId = String(
      (session && session.userId) ||
      (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userId')) ||
      (typeof localStorage !== 'undefined' && localStorage.getItem('userId')) ||
      ''
    ).trim();
  }

  if (!empId) return null;

  const emp = employees.find(e => String(e.id || '').trim().toUpperCase() === empId.toUpperCase());
  if (!emp || String(emp.status || 'active').toLowerCase() === 'inactive') {
    return null;
  }

  const cleanRole = cleanRoleId(emp.role);
  const tier = getRoleTier(emp.role);
  const isSuperAdmin = emp.id.toUpperCase() === 'EMP001' || cleanRole === 'superadmin' || tier === 1;
  const isAdmin = isSuperAdmin || cleanRole === 'admin' || cleanRole === 'administrator' || tier <= 2;
  const isStaff = isAdmin || (tier >= 3 && tier <= 7);
  const isEmployee = !isStaff;
  const scope = isAdmin ? 'all' : (isStaff ? 'team' : 'self');

  return {
    empId: emp.id,
    name: emp.name || emp.id,
    email: emp.email || '',
    role: emp.role || 'trainee',
    cleanRole,
    department: emp.department || '',
    tier,
    scope,
    isSuperAdmin,
    isAdmin,
    isStaff,
    isEmployee,
    token
  };
}

function demoCallerHasPerm(auth, permId) {
  if (!auth) return false;
  if (auth.isAdmin) return true;
  if (auth.isEmployee) return false;
  try {
    const roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');
    const found = roles.find(r => cleanRoleId(r.roleId) === auth.cleanRole);
    return Boolean(found && Array.isArray(found.permissions) && found.permissions.includes(permId));
  } catch (_) {
    return false;
  }
}

// ═══════════════════════════════════════════════════════════
//  RATE LIMITING (3/DAY FORM QUOTAS & RESET-TIME UI HELPERS)
// ═══════════════════════════════════════════════════════════
const CLIENT_DAILY_FORM_LIMIT = 3;
const CLIENT_RATE_LOCK_KEY = 'techy_rate_limit_locks';
const DEMO_RATE_COUNTER_KEY = 'techy_demo_rate_limits';
const DEMO_RATE_BLOCKED_KEY = 'techy_demo_blocked_attempts';
const DEMO_RATE_ALERTS_KEY = 'techy_demo_rate_limit_alerts';
const DEMO_RATE_UNLOCK_VER_KEY = 'techy_demo_rate_unlock_versions';

const CLIENT_FORM_RATE_LABELS = {
  login: 'Failed login attempts',
  submitLeave: 'Leave requests',
  changePassword: 'Password changes',
  profileUpdate: 'Profile updates',
  taskUpdate: 'Task updates'
};

function getClientDayBounds(nowMs) {
  const now = new Date(nowMs || Date.now());
  const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  const retryAfterSeconds = Math.max(1, Math.ceil((nextMidnight.getTime() - now.getTime()) / 1000));
  return {
    dateKey,
    resetAtMs: nextMidnight.getTime(),
    resetAt: nextMidnight.toISOString(),
    retryAfterSeconds,
    waitLabel: formatClientWaitDuration(retryAfterSeconds)
  };
}

function formatClientWaitDuration(secs) {
  const s = Math.max(1, Math.ceil(Number(secs) || 1));
  if (s < 60) return `${s} second${s === 1 ? '' : 's'}`;
  const mins = Math.ceil(s / 60);
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'}`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function formatLocalResetClock(resetAtIso) {
  try {
    const dt = new Date(resetAtIso);
    if (isNaN(dt.getTime())) return '12:00 AM';
    return dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch (_) {
    return '12:00 AM';
  }
}

function isRateLimitResponse(res) {
  if (!res || typeof res !== 'object' || res.success === true) return false;
  return Boolean(
    res.statusCode === 429 ||
    res.errorCode === 'RATE_LIMITED' ||
    (res.data && res.data.rateLimited) ||
    (res.rateLimit && res.rateLimit.rateLimited)
  );
}

function extractRateLimitMeta(res, fallbackFormKey) {
  const raw = (res && res.data && res.data.resetAt) ? res.data : (res && res.rateLimit ? res.rateLimit : null);
  const bounds = getClientDayBounds();
  const resetAt = (raw && raw.resetAt) || bounds.resetAt;
  const resetMs = new Date(resetAt).getTime();
  const retryAfterSeconds = Number.isFinite(resetMs)
    ? Math.max(1, Math.ceil((resetMs - Date.now()) / 1000))
    : ((raw && raw.retryAfterSeconds) || bounds.retryAfterSeconds);
  const formKey = (raw && raw.formKey) || fallbackFormKey || null;
  const subjectKey = String((raw && (raw.subjectKey || raw.email)) || '').trim();
  return {
    rateLimited: true,
    scope: (raw && raw.scope) || 'daily',
    formKey,
    subjectKey,
    email: String((raw && raw.email) || (formKey === 'login' ? subjectKey : '')).trim(),
    limit: (raw && raw.limit) || CLIENT_DAILY_FORM_LIMIT,
    used: (raw && raw.used) || CLIENT_DAILY_FORM_LIMIT,
    remaining: 0,
    blockedAttempts: Number((raw && raw.blockedAttempts) || 0),
    repeatCount: Number((raw && raw.repeatCount) || 0),
    alertTriggered: Boolean(raw && raw.alertTriggered),
    resetAt,
    retryAfterSeconds,
    waitLabel: formatClientWaitDuration(retryAfterSeconds),
    resetClock: formatLocalResetClock(resetAt),
    message: (res && res.message) || (raw && raw.message) || ''
  };
}

function saveClientFormRateLimitLock(formKey, subjectKey, meta) {
  try {
    const cleanSubj = String(subjectKey || '').trim().toLowerCase();
    if (!formKey || !cleanSubj || !meta || !meta.resetAt) return;
    const map = JSON.parse(localStorage.getItem(CLIENT_RATE_LOCK_KEY) || '{}');
    map[`${formKey}:${cleanSubj}`] = {
      ...meta,
      formKey,
      subjectKey: String(meta.subjectKey || cleanSubj).trim(),
      ...(formKey === 'login' ? { email: String(meta.email || cleanSubj).trim().toLowerCase() } : {}),
      savedAt: Date.now()
    };
    localStorage.setItem(CLIENT_RATE_LOCK_KEY, JSON.stringify(map));
  } catch (_) {}
}

function getClientFormRateLimitLock(formKey, subjectKey) {
  try {
    const cleanSubj = String(subjectKey || '').trim().toLowerCase();
    if (!formKey || !cleanSubj) return null;
    const map = JSON.parse(localStorage.getItem(CLIENT_RATE_LOCK_KEY) || '{}');
    const key = `${formKey}:${cleanSubj}`;
    const entry = map[key];
    if (!entry || !entry.resetAt) return null;
    const resetMs = new Date(entry.resetAt).getTime();
    if (!Number.isFinite(resetMs) || resetMs <= Date.now()) {
      delete map[key];
      localStorage.setItem(CLIENT_RATE_LOCK_KEY, JSON.stringify(map));
      return null;
    }
    const retryAfterSeconds = Math.max(1, Math.ceil((resetMs - Date.now()) / 1000));
    return {
      ...entry,
      retryAfterSeconds,
      waitLabel: formatClientWaitDuration(retryAfterSeconds),
      resetClock: formatLocalResetClock(entry.resetAt)
    };
  } catch (_) {
    return null;
  }
}

function clearClientFormRateLimitLock(formKey, subjectKey) {
  try {
    const cleanSubj = String(subjectKey || '').trim().toLowerCase();
    if (!formKey || !cleanSubj) return;
    const map = JSON.parse(localStorage.getItem(CLIENT_RATE_LOCK_KEY) || '{}');
    delete map[`${formKey}:${cleanSubj}`];
    localStorage.setItem(CLIENT_RATE_LOCK_KEY, JSON.stringify(map));
  } catch (_) {}
}

function renderFormRateLimitBanner(formOrContainer, rateMeta, submitBtn) {
  if (typeof document === 'undefined' || !formOrContainer || !rateMeta) return;
  const host = formOrContainer;
  let banner = host.querySelector('.techy-rate-limit-banner');
  if (!banner) {
    banner = document.createElement('div');
    banner.className = 'techy-rate-limit-banner';
    banner.setAttribute('role', 'alert');
    if (submitBtn && submitBtn.parentNode === host) {
      host.insertBefore(banner, submitBtn);
    } else if (submitBtn && submitBtn.parentNode && host.contains(submitBtn.parentNode)) {
      submitBtn.parentNode.insertBefore(banner, submitBtn);
    } else {
      host.appendChild(banner);
    }
  }

  const isLogin = rateMeta.formKey === 'login';
  const isBurst = rateMeta.scope === 'burst';
  const resetClock = rateMeta.resetClock || formatLocalResetClock(rateMeta.resetAt);
  const waitLabel = rateMeta.waitLabel || formatClientWaitDuration(rateMeta.retryAfterSeconds || 60);
  const formLabel = CLIENT_FORM_RATE_LABELS[rateMeta.formKey] || 'Form submissions';
  const limitNum = rateMeta.limit || CLIENT_DAILY_FORM_LIMIT;
  const sessionObj = typeof getSession === 'function' ? getSession() : null;
  const displaySubjectId = String(
    rateMeta.email || rateMeta.subjectKey || (!isLogin && sessionObj && sessionObj.userId) || ''
  ).trim();

  const titleText = isBurst
    ? 'Too many requests'
    : (isLogin ? 'Daily login attempt limit reached' : `Daily limit reached (${limitNum}/${limitNum})`);
  const detailText = isBurst
    ? `Please wait ${waitLabel} before submitting again.`
    : (isLogin
        ? `3 failed attempts reached today. Try again at ${resetClock} (in ${waitLabel}).`
        : `${formLabel} are limited to ${limitNum} per day. Resets at ${resetClock} (in ${waitLabel}).`);

  const bg = isLogin ? '#FEF2F2' : '#FFFBEB';
  const border = isLogin ? '#FCA5A5' : '#FDE68A';
  const text = isLogin ? '#991B1B' : '#92400E';
  const sub = isLogin ? '#B91C1C' : '#B45309';

  banner.style.cssText = `margin:0 0 12px 0;padding:10px 12px;border-radius:8px;background:${bg};border:1px solid ${border};color:${text};font-size:0.82rem;line-height:1.45;display:flex;align-items:flex-start;gap:8px;font-variant-numeric:tabular-nums;`;
  banner.textContent = '';

  const iconSpan = document.createElement('span');
  iconSpan.style.cssText = 'flex-shrink:0;margin-top:1px;display:inline-flex;';
  iconSpan.innerHTML = typeof lucideIcon === 'function' ? lucideIcon('shield-alert', 15) : '!';

  const bodyDiv = document.createElement('div');
  const titleEl = document.createElement('div');
  titleEl.style.cssText = 'font-weight:700;';
  titleEl.textContent = titleText;
  bodyDiv.appendChild(titleEl);

  if (displaySubjectId) {
    const idEl = document.createElement('div');
    idEl.style.cssText = `font-weight:700;color:${text};margin-top:2px;word-break:break-all;`;
    idEl.textContent = isLogin ? `Login ID: ${displaySubjectId}` : `Account ID: ${displaySubjectId}`;
    bodyDiv.appendChild(idEl);
  }

  const descEl = document.createElement('div');
  descEl.style.cssText = `color:${sub};margin-top:2px;`;
  descEl.textContent = detailText;
  bodyDiv.appendChild(descEl);
  banner.appendChild(iconSpan);
  banner.appendChild(bodyDiv);

  if (submitBtn) {
    // Keep clickable so repeat attempts register with the limiter (triggering Admin alert) and Admin unlocks work immediately
    submitBtn.disabled = false;
    submitBtn.setAttribute('data-rate-limited', 'true');
    submitBtn.classList.add('is-rate-limited');
  }
}

function clearFormRateLimitBanner(formOrContainer, submitBtn) {
  if (typeof document === 'undefined' || !formOrContainer) return;
  const banner = formOrContainer.querySelector('.techy-rate-limit-banner');
  if (banner) banner.remove();
  if (submitBtn && submitBtn.getAttribute('data-rate-limited') === 'true') {
    submitBtn.disabled = false;
    submitBtn.removeAttribute('data-rate-limited');
    submitBtn.classList.remove('is-rate-limited');
  }
}

function checkDemoDailyRateLimit(formKey, subjectKey, limit = CLIENT_DAILY_FORM_LIMIT) {
  const bounds = getClientDayBounds();
  const cleanSubj = String(subjectKey || '').trim().toLowerCase();
  if (!cleanSubj) {
    return { allowed: true, used: 0, remaining: limit, bounds };
  }
  const key = `${bounds.dateKey}:${formKey}:${cleanSubj}`;
  let used = 0;
  try {
    const store = JSON.parse(localStorage.getItem(DEMO_RATE_COUNTER_KEY) || '{}');
    used = Number(store[key] || 0);
  } catch (_) {}
  if (used >= limit) {
    const label = CLIENT_FORM_RATE_LABELS[formKey] || 'Form submissions';
    const message = formKey === 'login'
      ? `Daily login attempt limit reached for ${cleanSubj} (${limit}/${limit} failed attempts today). Try again at 12:00 AM (in ${bounds.waitLabel}).`
      : `Daily submission limit reached for ${label} (${limit}/${limit} used today). You can submit again at 12:00 AM (in ${bounds.waitLabel}).`;
    return {
      allowed: false,
      response: {
        success: false,
        statusCode: 429,
        errorCode: 'RATE_LIMITED',
        message,
        data: {
          rateLimited: true,
          scope: 'daily',
          formKey,
          subjectKey: cleanSubj,
          ...(formKey === 'login' ? { email: cleanSubj } : {}),
          limit,
          used,
          remaining: 0,
          resetAt: bounds.resetAt,
          retryAfterSeconds: bounds.retryAfterSeconds,
          waitLabel: bounds.waitLabel
        }
      }
    };
  }
  return { allowed: true, used, remaining: Math.max(0, limit - used), bounds };
}

function recordDemoDailyRateLimit(formKey, subjectKey, limit = CLIENT_DAILY_FORM_LIMIT) {
  const bounds = getClientDayBounds();
  const cleanSubj = String(subjectKey || '').trim().toLowerCase();
  if (!cleanSubj) {
    return {
      limit,
      used: 0,
      remaining: limit,
      resetAt: bounds.resetAt,
      retryAfterSeconds: 0,
      waitLabel: ''
    };
  }
  const key = `${bounds.dateKey}:${formKey}:${cleanSubj}`;
  let nextCount = 1;
  try {
    const store = JSON.parse(localStorage.getItem(DEMO_RATE_COUNTER_KEY) || '{}');
    // Prune older calendar days
    Object.keys(store).forEach(k => {
      if (!k.startsWith(bounds.dateKey + ':')) delete store[k];
    });
    nextCount = Number(store[key] || 0) + 1;
    store[key] = nextCount;
    localStorage.setItem(DEMO_RATE_COUNTER_KEY, JSON.stringify(store));
  } catch (_) {}
  return {
    limit,
    used: nextCount,
    remaining: Math.max(0, limit - nextCount),
    resetAt: bounds.resetAt,
    retryAfterSeconds: bounds.retryAfterSeconds,
    waitLabel: bounds.waitLabel
  };
}

function clearDemoDailyRateLimit(formKey, subjectKey) {
  const bounds = getClientDayBounds();
  const cleanSubj = String(subjectKey || '').trim().toLowerCase();
  if (!cleanSubj) return;
  const key = `${bounds.dateKey}:${formKey}:${cleanSubj}`;
  try {
    const store = JSON.parse(localStorage.getItem(DEMO_RATE_COUNTER_KEY) || '{}');
    delete store[key];
    localStorage.setItem(DEMO_RATE_COUNTER_KEY, JSON.stringify(store));
  } catch (_) {}
  try {
    const blk = JSON.parse(localStorage.getItem(DEMO_RATE_BLOCKED_KEY) || '{}');
    delete blk[key];
    localStorage.setItem(DEMO_RATE_BLOCKED_KEY, JSON.stringify(blk));
  } catch (_) {}
}

function getDemoUnlockVersion(formKey, subjectKey) {
  try {
    const bounds = getClientDayBounds();
    const cleanSubj = String(subjectKey || '').trim().toLowerCase();
    if (!cleanSubj) return 0;
    const map = JSON.parse(localStorage.getItem(DEMO_RATE_UNLOCK_VER_KEY) || '{}');
    return Number(map[`${bounds.dateKey}:${formKey}:${cleanSubj}`] || 0);
  } catch (_) {
    return 0;
  }
}

function bumpDemoUnlockVersion(formKey, subjectKey) {
  const ts = Date.now();
  try {
    const bounds = getClientDayBounds(ts);
    const cleanSubj = String(subjectKey || '').trim().toLowerCase();
    if (!cleanSubj) return ts;
    const map = JSON.parse(localStorage.getItem(DEMO_RATE_UNLOCK_VER_KEY) || '{}');
    Object.keys(map).forEach(k => {
      if (!k.startsWith(bounds.dateKey + ':')) delete map[k];
    });
    map[`${bounds.dateKey}:${formKey}:${cleanSubj}`] = ts;
    localStorage.setItem(DEMO_RATE_UNLOCK_VER_KEY, JSON.stringify(map));
  } catch (_) {}
  return ts;
}

function recordDemoLoginLimitReached(email, meta = {}) {
  const bounds = getClientDayBounds();
  const cleanSubj = String(email || meta.email || meta.subjectKey || 'anon').trim().toLowerCase();
  const formLabel = CLIENT_FORM_RATE_LABELS.login || 'Failed login attempts';
  const emps = readLocalJsonSafe('techy_employees', []);
  const matchedEmp = Array.isArray(emps)
    ? emps.find(e =>
        e && (
          String(e.id || '').trim().toLowerCase() === cleanSubj ||
          String(e.email || '').trim().toLowerCase() === cleanSubj
        )
      )
    : null;

  const resolvedUserId = String(meta.userId || (matchedEmp && matchedEmp.id) || '').trim();
  const resolvedEmail = String(meta.email || (matchedEmp && matchedEmp.email) || cleanSubj).trim().toLowerCase();
  const resolvedName = String(meta.userName || (matchedEmp && matchedEmp.name) || resolvedEmail || cleanSubj).trim();
  const resolvedRole = String(meta.userRole || (matchedEmp && matchedEmp.role) || 'guest').trim();
  const nowIso = new Date().toISOString();
  const unlockVersion = getDemoUnlockVersion('login', cleanSubj);

  let alertId = `RLA-${bounds.dateKey.replace(/-/g, '')}-LOGIN-${cleanSubj.replace(/[^a-z0-9]/gi, '').slice(0, 12).toUpperCase() || 'USR'}`;
  let wasActive = false;
  try {
    const alerts = readLocalJsonSafe(DEMO_RATE_ALERTS_KEY, []);
    const list = Array.isArray(alerts) ? alerts.filter(a => a && (a.dateKey === bounds.dateKey || a.status === 'active')) : [];
    const idx = list.findIndex(a => a.dateKey === bounds.dateKey && a.formKey === 'login' && String(a.subjectKey || '').toLowerCase() === cleanSubj);
    const existing = idx !== -1 ? list[idx] : null;
    if (existing && existing.alertId) alertId = existing.alertId;
    wasActive = Boolean(existing && existing.status === 'active');
    const record = {
      alertId,
      dateKey: bounds.dateKey,
      formKey: 'login',
      formLabel,
      subjectKey: cleanSubj,
      userId: resolvedUserId,
      userName: resolvedName,
      userRole: resolvedRole,
      email: resolvedEmail || cleanSubj,
      blockedAttempts: Math.max(0, Number((existing && existing.blockedAttempts) || 0)),
      repeatCount: Math.max(0, Number((existing && existing.repeatCount) || 0)),
      firstBlockedAt: (existing && existing.firstBlockedAt) || nowIso,
      lastBlockedAt: nowIso,
      status: 'active',
      resolvedBy: '',
      resolvedByName: '',
      resolvedAt: '',
      unlockVersion: Math.max(Number((existing && existing.unlockVersion) || 0), unlockVersion)
    };
    if (idx !== -1) list[idx] = record;
    else list.unshift(record);
    localStorage.setItem(DEMO_RATE_ALERTS_KEY, JSON.stringify(list));
  } catch (_) {}

  if (!wasActive) {
    const loginId = resolvedEmail || cleanSubj;
    const actorDisplay = (matchedEmp && matchedEmp.name && loginId && matchedEmp.name.toLowerCase() !== loginId.toLowerCase())
      ? `${matchedEmp.name} (Login ID: ${loginId})`
      : `Login ID "${loginId}"`;

    saveLocalAuditLog({
      logId: generateAuditLogId(),
      timestamp: nowIso,
      actorId: resolvedUserId || cleanSubj,
      actorName: resolvedName || cleanSubj,
      actorRole: resolvedRole,
      module: 'Rate Limits',
      action: 'RATE_LIMIT_LOGIN_LOCKED',
      actionLabel: 'Login Limit Reached (3/3)',
      severity: 'warning',
      targetType: 'RateLimit',
      targetId: cleanSubj,
      targetName: `${formLabel} (${loginId})`,
      summary: `${actorDisplay} reached 3/3 failed login attempts today and is now locked until reset.`,
      details: {
        alertId,
        formKey: 'login',
        formLabel,
        subjectKey: cleanSubj,
        loginId,
        email: loginId,
        ...(resolvedUserId ? { userId: resolvedUserId } : {}),
        ...(resolvedRole ? { userRole: resolvedRole } : {}),
        limit: CLIENT_DAILY_FORM_LIMIT,
        used: CLIENT_DAILY_FORM_LIMIT
      }
    });
  }

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('techy_rate_alerts_updated'));
  }

  return { alertId };
}

function recordDemoRepeatBlockedAttempt(formKey, subjectKey, meta = {}) {
  const bounds = getClientDayBounds();
  const cleanSubj = String(subjectKey || 'anon').trim().toLowerCase();
  const key = `${bounds.dateKey}:${formKey}:${cleanSubj}`;
  let blockedAttempts = 1;
  try {
    const blk = JSON.parse(localStorage.getItem(DEMO_RATE_BLOCKED_KEY) || '{}');
    Object.keys(blk).forEach(k => {
      if (!k.startsWith(bounds.dateKey + ':')) delete blk[k];
    });
    blockedAttempts = Number(blk[key] || 0) + 1;
    blk[key] = blockedAttempts;
    localStorage.setItem(DEMO_RATE_BLOCKED_KEY, JSON.stringify(blk));
  } catch (_) {}

  const isLoginForm = formKey === 'login';
  const repeatCount = isLoginForm ? blockedAttempts : Math.max(0, blockedAttempts - 1);
  if (!isLoginForm && blockedAttempts < 2) {
    return { blockedAttempts, repeatCount: 0, alertTriggered: false };
  }

  const formLabel = CLIENT_FORM_RATE_LABELS[formKey] || formKey;
  const emps = readLocalJsonSafe('techy_employees', []);
  const matchedEmp = Array.isArray(emps)
    ? emps.find(e =>
        e && (
          String(e.id || '').trim().toLowerCase() === cleanSubj ||
          String(e.email || '').trim().toLowerCase() === cleanSubj
        )
      )
    : null;

  const resolvedUserId = String(meta.userId || (matchedEmp && matchedEmp.id) || (!isLoginForm ? cleanSubj.toUpperCase() : '')).trim();
  const resolvedEmail = String(meta.email || (matchedEmp && matchedEmp.email) || (isLoginForm ? cleanSubj : '')).trim();
  const resolvedName = String(meta.userName || (matchedEmp && matchedEmp.name) || resolvedEmail || resolvedUserId || cleanSubj).trim();
  const resolvedRole = String(meta.userRole || (matchedEmp && matchedEmp.role) || (isLoginForm ? 'guest' : 'user')).trim();
  const nowIso = new Date().toISOString();
  const unlockVersion = getDemoUnlockVersion(formKey, cleanSubj);

  let alertId = `RLA-${bounds.dateKey.replace(/-/g, '')}-${String(formKey).toUpperCase()}-${cleanSubj.replace(/[^a-z0-9]/gi, '').slice(0, 12).toUpperCase() || 'USR'}`;
  try {
    const alerts = readLocalJsonSafe(DEMO_RATE_ALERTS_KEY, []);
    const list = Array.isArray(alerts) ? alerts.filter(a => a && (a.dateKey === bounds.dateKey || a.status === 'active')) : [];
    const idx = list.findIndex(a => a.dateKey === bounds.dateKey && a.formKey === formKey && String(a.subjectKey || '').toLowerCase() === cleanSubj);
    const existing = idx !== -1 ? list[idx] : null;
    if (existing && existing.alertId) alertId = existing.alertId;
    const record = {
      alertId,
      dateKey: bounds.dateKey,
      formKey,
      formLabel,
      subjectKey: cleanSubj,
      userId: resolvedUserId,
      userName: resolvedName,
      userRole: resolvedRole,
      email: resolvedEmail,
      blockedAttempts,
      repeatCount,
      firstBlockedAt: (existing && existing.firstBlockedAt) || nowIso,
      lastBlockedAt: nowIso,
      status: 'active',
      resolvedBy: '',
      resolvedByName: '',
      resolvedAt: '',
      unlockVersion: Math.max(Number((existing && existing.unlockVersion) || 0), unlockVersion)
    };
    if (idx !== -1) list[idx] = record;
    else list.unshift(record);
    localStorage.setItem(DEMO_RATE_ALERTS_KEY, JSON.stringify(list));
  } catch (_) {}

  const shouldAuditMilestone = isLoginForm
    ? (blockedAttempts === 1 || blockedAttempts === 3 || blockedAttempts === 5 || blockedAttempts === 10 || blockedAttempts === 25)
    : (blockedAttempts === 2 || blockedAttempts === 5 || blockedAttempts === 10 || blockedAttempts === 25);

  if (shouldAuditMilestone) {
    const loginId = isLoginForm ? (resolvedEmail || cleanSubj) : '';
    const actorDisplay = isLoginForm
      ? (matchedEmp && matchedEmp.name && loginId && matchedEmp.name.toLowerCase() !== loginId.toLowerCase()
          ? `${matchedEmp.name} (Login ID: ${loginId})`
          : `Login ID "${loginId}"`)
      : `${resolvedName || cleanSubj}${resolvedUserId && resolvedName !== resolvedUserId ? ` (${resolvedUserId})` : ''}`;

    saveLocalAuditLog({
      logId: generateAuditLogId(),
      timestamp: nowIso,
      actorId: resolvedUserId || cleanSubj,
      actorName: resolvedName || cleanSubj,
      actorRole: resolvedRole,
      module: 'Rate Limits',
      action: 'RATE_LIMIT_REPEAT_BLOCKED',
      actionLabel: 'Repeat Limit Violation',
      severity: repeatCount >= 5 ? 'danger' : 'warning',
      targetType: 'RateLimit',
      targetId: cleanSubj,
      targetName: `${formLabel} (${loginId || resolvedName || cleanSubj})`,
      summary: `${actorDisplay} repeatedly attempted ${formLabel} after reaching the 3/day limit (${repeatCount} blocked ${repeatCount === 1 ? 'retry' : 'retries'} today).`,
      details: {
        alertId,
        formKey,
        formLabel,
        subjectKey: cleanSubj,
        ...(loginId ? { loginId } : {}),
        ...(resolvedEmail ? { email: resolvedEmail } : {}),
        ...(resolvedUserId ? { userId: resolvedUserId } : {}),
        ...(resolvedRole ? { userRole: resolvedRole } : {}),
        blockedAttempts,
        repeatCount
      }
    });
  }

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('techy_rate_alerts_updated'));
  }

  return { blockedAttempts, repeatCount, alertTriggered: true, alertId };
}

function buildDemoBlockedResponse(formKey, subjectKey, rateCheckRes, meta = {}) {
  const repeatInfo = recordDemoRepeatBlockedAttempt(formKey, subjectKey, meta);
  const res = {
    ...rateCheckRes.response,
    data: {
      ...(rateCheckRes.response.data || {}),
      blockedAttempts: repeatInfo.blockedAttempts,
      repeatCount: repeatInfo.repeatCount,
      alertTriggered: repeatInfo.alertTriggered
    }
  };
  saveClientFormRateLimitLock(formKey, subjectKey, { ...res.data, message: res.message });
  return res;
}

if (typeof window !== 'undefined') {
  window.isRateLimitResponse = isRateLimitResponse;
  window.extractRateLimitMeta = extractRateLimitMeta;
  window.saveClientFormRateLimitLock = saveClientFormRateLimitLock;
  window.getClientFormRateLimitLock = getClientFormRateLimitLock;
  window.clearClientFormRateLimitLock = clearClientFormRateLimitLock;
  window.renderFormRateLimitBanner = renderFormRateLimitBanner;
  window.clearFormRateLimitBanner = clearFormRateLimitBanner;
}

function handleLocalDemoCall(action, rawData) {
  initDemoDB();
  const data = (rawData && typeof rawData === 'object') ? { ...rawData } : {};
  // Strip untrusted client spoofing & prototype-pollution fields before routing
  delete data._auth;
  delete data._verifiedAuth;
  delete data.callerId;
  delete data.callerRole;
  delete data.__proto__;
  delete data.constructor;
  delete data.prototype;

  const employees = JSON.parse(localStorage.getItem('techy_employees') || '[]');
  const attendance = JSON.parse(localStorage.getItem('techy_attendance') || '[]');
  const leaves = JSON.parse(localStorage.getItem('techy_leaves') || '[]');
  const settings = JSON.parse(localStorage.getItem('techy_settings') || '{}');
  const todayStr = getLocalTodayDateString();

  if (action === 'login') {
    const loginErr = validateClientActionInput('login', data);
    if (loginErr) return { success: false, statusCode: 400, errorCode: 'INVALID_INPUT', message: loginErr };
    const email = (data.email || '').toLowerCase().trim();
    const password = (data.password || '').trim();

    const loginRate = checkDemoDailyRateLimit('login', email, CLIENT_DAILY_FORM_LIMIT);
    if (!loginRate.allowed) {
      return buildDemoBlockedResponse('login', email, loginRate, { email });
    }

    const user = employees.find(e => e.email.toLowerCase() === email && e.password === password);
    if (user) {
      if (String(user.status || 'active').toLowerCase() === 'inactive') {
        return demoUnauthorized('Your account is deactivated. Contact admin.');
      }
      clearDemoDailyRateLimit('login', email);
      clearClientFormRateLimitLock('login', email);
      const issuedToken = issueDemoSessionToken(user.id);
      return {
        success: true,
        message: 'Login successful!',
        data: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          department: user.department,
          leaderId: user.leaderId || '',
          dataScope: normalizeRoleDataScope(user.role),
          allowMultipleLogin: isUserMultiLoginAllowed(user),
          maxDailyLogins: getUserMaxDailyLogins(user),
          token: issuedToken
        }
      };
    }
    const recordedFail = recordDemoDailyRateLimit('login', email, CLIENT_DAILY_FORM_LIMIT);
    if (recordedFail.remaining === 0) {
      const reached = recordDemoLoginLimitReached(email);
      const lockMeta = {
        rateLimited: true,
        scope: 'daily',
        formKey: 'login',
        subjectKey: email,
        email,
        limit: recordedFail.limit,
        used: recordedFail.used,
        remaining: 0,
        resetAt: recordedFail.resetAt,
        retryAfterSeconds: recordedFail.retryAfterSeconds,
        waitLabel: recordedFail.waitLabel,
        alertTriggered: true,
        alertId: reached.alertId
      };
      const msg = `Invalid email or password. Daily login attempt limit reached for ${email} (${recordedFail.used}/${recordedFail.limit} today). Try again at 12:00 AM (in ${recordedFail.waitLabel}).`;
      saveClientFormRateLimitLock('login', email, { ...lockMeta, message: msg });
      return {
        success: false,
        statusCode: 401,
        errorCode: 'UNAUTHORIZED',
        message: msg,
        rateLimit: lockMeta
      };
    }
    return demoUnauthorized('Invalid email or password. Use demo credentials shown below.');
  }

  if (action === 'checkFormRateLimitStatus' && String(data.formKey || '').trim() === 'login') {
    const cleanEmail = String(data.subjectKey || '').trim().toLowerCase();
    const st = checkDemoDailyRateLimit('login', cleanEmail, CLIENT_DAILY_FORM_LIMIT);
    const unlockVer = getDemoUnlockVersion('login', cleanEmail);
    return {
      success: true,
      data: {
        locked: !st.allowed,
        formKey: 'login',
        subjectKey: cleanEmail,
        ...(cleanEmail ? { email: cleanEmail } : {}),
        scope: 'daily',
        limit: CLIENT_DAILY_FORM_LIMIT,
        used: st.allowed ? st.used : CLIENT_DAILY_FORM_LIMIT,
        remaining: st.allowed ? st.remaining : 0,
        resetAt: st.allowed ? st.bounds.resetAt : st.response.data.resetAt,
        retryAfterSeconds: st.allowed ? 0 : st.response.data.retryAfterSeconds,
        waitLabel: st.allowed ? '' : st.response.data.waitLabel,
        unlockVersion: unlockVer
      }
    };
  }

  // Require valid authenticated demo session for every non-login action
  const auth = resolveDemoSessionAuth(data, employees);
  if (!auth) {
    return demoUnauthorized('Unauthorized: Invalid, expired, or inactive session. Please log in.');
  }
  data._verifiedAuth = auth;
  const scope = resolveCallerTeamScope(data, employees);
  const canAccessEmployee = (targetEmpId) => {
    if (!targetEmpId) return false;
    if (!scope.isScoped) return true;
    return Boolean(scope.allowedIds && scope.allowedIds.has(String(targetEmpId).trim().toUpperCase()));
  };

  // ── Centralized Role-Based Access Control (HTTP 403) ──
  if (['addEmployee', 'updateEmployee', 'deleteEmployee'].includes(action) && !auth.isAdmin && !demoCallerHasPerm(auth, 'user_management')) {
    return demoForbidden('Forbidden: User Management privileges required.');
  }
  if (action === 'assignTeamMembers' && !auth.isAdmin && !demoCallerHasPerm(auth, 'user_management') && !demoCallerHasPerm(auth, 'team_management')) {
    return demoForbidden('Forbidden: Team Management privileges required.');
  }
  if (['createRole', 'updateRole', 'deleteRole', 'updateRolePermissions', 'assignUserRole'].includes(action) && !auth.isAdmin && !demoCallerHasPerm(auth, 'system_configuration') && !demoCallerHasPerm(auth, 'user_management')) {
    return demoForbidden('Forbidden: Role Management privileges required.');
  }
  if (['addBranch', 'updateBranchStatus', 'deleteBranch'].includes(action) && !auth.isAdmin && !demoCallerHasPerm(auth, 'branches_classes')) {
    return demoForbidden('Forbidden: Branch Management privileges required.');
  }
  if (['addAssetCategory', 'updateAssetCategory', 'deleteAssetCategory', 'addAsset', 'updateAsset', 'deleteAsset', 'assignAsset', 'returnAsset'].includes(action) && !auth.isAdmin) {
    return demoForbidden('Forbidden: Company-wide Asset Management privileges required.');
  }
  if (action === 'updateSettings' && !auth.isAdmin && !demoCallerHasPerm(auth, 'settings') && !demoCallerHasPerm(auth, 'system_configuration')) {
    return demoForbidden('Forbidden: System Settings privileges required.');
  }
  if ((action === 'getAuditLogs' || action === 'getRateLimitAlerts') && !auth.isAdmin && !demoCallerHasPerm(auth, 'audit_trail')) {
    return demoForbidden('Forbidden: Audit Trail privileges required.');
  }
  if ((action === 'unlockRateLimit' || action === 'dismissRateLimitAlert') && !auth.isAdmin) {
    return demoForbidden('Forbidden: Administrator privileges required to manage rate-limit permissions.');
  }
  if (['saveCalendarEvent', 'saveCalendarBatch', 'deleteCalendarEvent', 'saveCalendarConfig'].includes(action) && !auth.isAdmin && !demoCallerHasPerm(auth, 'calendar_management')) {
    return demoForbidden('Forbidden: Calendar Management privileges required.');
  }
  if (action === 'updateLeave' && !auth.isStaff) {
    return demoForbidden('Forbidden: Supervisory permissions required to review or update leave requests.');
  }
  if (['getEmployees', 'getAllAttendance', 'getAttendanceRatios', 'getDashboardStats', 'getAllLeaves'].includes(action) && !auth.isStaff) {
    return demoForbidden('Forbidden: Restricted to team leaders and administrators.');
  }
  if (['createTask', 'updateTask', 'deleteTask'].includes(action) && !auth.isStaff) {
    return demoForbidden('Forbidden: Only team leaders and administrators can create, edit, or delete tasks.');
  }

  // ── Self-Identity & Object-Level Guards ──
  if (action === 'checkIn' || action === 'checkOut') {
    if (!auth.isAdmin && data.empId && String(data.empId).trim().toUpperCase() !== auth.empId.toUpperCase()) {
      return demoForbidden('Forbidden: You can only check in/out for your own account.');
    }
    data.empId = auth.empId;
  }
  if (action === 'submitLeave') {
    if (!auth.isAdmin && data.empId && String(data.empId).trim().toUpperCase() !== auth.empId.toUpperCase()) {
      return demoForbidden('Forbidden: You can only submit leave requests for yourself.');
    }
    data.empId = auth.empId;
  }
  if (action === 'changePassword') {
    const targetPwEmpId = String(data.empId || auth.empId).trim();
    if (!auth.isSuperAdmin && targetPwEmpId.toUpperCase() !== auth.empId.toUpperCase()) {
      return demoForbidden('Forbidden: You can only change your own password.');
    }
    data.empId = targetPwEmpId;
  }
  if (['getProfile', 'getLeaves', 'getTodayAttendance', 'getAttendance'].includes(action)) {
    const reqEmpId = String(data.empId || data.id || '').trim();
    if (!reqEmpId) {
      data.empId = auth.empId;
      if (action === 'getProfile') data.id = auth.empId;
    } else if (!canAccessEmployee(reqEmpId)) {
      return demoNotFound('Record not found.');
    }
  }

  // ── Input & Upload Validation (HTTP 400) ──
  const demoInputErr = validateClientActionInput(action, data);
  if (demoInputErr) {
    return { success: false, statusCode: 400, errorCode: 'INVALID_INPUT', message: demoInputErr };
  }

  switch (action) {

    case 'getTodayAttendance': {
      const targetIdUpper = String(data.empId || '').trim().toUpperCase();
      const todayRecs = attendance.filter(
        a => String(a.empId || '').trim().toUpperCase() === targetIdUpper && normalizeAttendanceDateKey(a.date) === todayStr
      );
      const payload = buildTodayAttendancePayload(todayRecs, data.empId);
      return { success: true, data: payload };
    }

    case 'checkIn': {
      const targetIdUpper = String(data.empId || '').trim().toUpperCase();
      const todayRecs = attendance.filter(
        a => String(a.empId || '').trim().toUpperCase() === targetIdUpper && normalizeAttendanceDateKey(a.date) === todayStr
      );
      const emp = employees.find(e => String(e.id || '').trim().toUpperCase() === targetIdUpper);
      // Never trust client-supplied data.allowMultipleLogin / data.maxDailyLogins; always check stored permission
      const multiAllowed = isUserMultiLoginAllowed(emp || data.empId);
      const maxDailyLogins = getUserMaxDailyLogins(emp || data.empId);

      if (todayRecs.length > 0) {
        const openRec = [...todayRecs].reverse().find(r => !r.checkOutTime || String(r.checkOutTime).trim() === '');
        if (openRec) {
          return {
            success: false,
            data: buildTodayAttendancePayload(todayRecs, data.empId, multiAllowed, maxDailyLogins),
            message: 'You have an active session open today. Please check out before checking in again.'
          };
        }
        if (!multiAllowed) {
          return {
            success: false,
            data: buildTodayAttendancePayload(todayRecs, data.empId, false, maxDailyLogins),
            message: 'You have already checked in today.'
          };
        }
        if (maxDailyLogins >= 2 && todayRecs.length >= maxDailyLogins) {
          return {
            success: false,
            data: buildTodayAttendancePayload(todayRecs, data.empId, true, maxDailyLogins),
            message: `Daily check-in limit reached (${todayRecs.length}/${maxDailyLogins} sessions completed today).`
          };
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
        checkInCount: sessionNumber,
        allowMultipleLogin: multiAllowed,
        maxDailyLogins,
        remainingLogins: (multiAllowed && maxDailyLogins >= 2) ? Math.max(0, maxDailyLogins - sessionNumber) : null,
        dailyLimitReached: false,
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
      const targetIdUpper = String(data.empId || '').trim().toUpperCase();
      const todayRecs = attendance.filter(
        a => String(a.empId || '').trim().toUpperCase() === targetIdUpper && normalizeAttendanceDateKey(a.date) === todayStr
      );
      if (todayRecs.length === 0) {
        return { success: false, message: 'No check-in record found for today.' };
      }
      const rec = [...todayRecs].reverse().find(r => !r.checkOutTime || String(r.checkOutTime).trim() === '');
      if (!rec) {
        return {
          success: false,
          data: buildTodayAttendancePayload(todayRecs, data.empId),
          message: 'You have already checked out today.'
        };
      }

      const emp = employees.find(e => String(e.id || '').trim().toUpperCase() === targetIdUpper);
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
      const computedHrs = parseHoursNumeric(null, rec.checkInTime, rec.checkOutTime, rec.checkInServerTime, rec.checkOutServerTime);
      rec.totalHours = computedHrs > 0 ? String(Math.round(computedHrs * 100) / 100) : '0.02';
      rec.allowMultipleLogin = isUserMultiLoginAllowed(emp || data.empId);
      rec.maxDailyLogins = getUserMaxDailyLogins(emp || data.empId);
      rec.sessionNumber = todayRecs.indexOf(rec) + 1;
      rec.sessionCount = todayRecs.length;
      rec.checkInCount = todayRecs.length;
      rec.checkOutCount = todayRecs.filter(r => r.checkOutTime && String(r.checkOutTime).trim() !== '').length;
      rec.remainingLogins = (rec.allowMultipleLogin && rec.maxDailyLogins >= 2) ? Math.max(0, rec.maxDailyLogins - todayRecs.length) : null;
      rec.dailyLimitReached = Boolean(rec.allowMultipleLogin && rec.maxDailyLogins >= 2 && todayRecs.length >= rec.maxDailyLogins && rec.checkOutCount >= todayRecs.length);

      localStorage.setItem('techy_attendance', JSON.stringify(attendance));
      return { success: true, message: `Check-out recorded successfully (Session #${rec.sessionNumber})!`, data: rec };
    }

    case 'getAttendance': {
      if (data.empId && !canAccessEmployee(data.empId)) {
        return demoNotFound('Record not found.');
      }
      let list = attendance.filter(a => {
        if (a.empId !== data.empId) return false;
        if (data.month && data.year && a.date) {
          const parts = String(a.date).split('T')[0].split('-');
          if (parts.length < 2) return false;
          return parseInt(parts[0], 10) === parseInt(data.year, 10) && parseInt(parts[1], 10) === parseInt(data.month, 10);
        }
        return true;
      });
      const extraLocals = getAllExtraDailySessions({ empId: data.empId, month: data.month, year: data.year });
      list = mergeUniqueAttendanceSessions(list, extraLocals);
      return { success: true, data: list };
    }

    case 'getAllAttendance': {
      const filterDate = data.date || todayStr;
      const scope = resolveCallerTeamScope(data, employees);
      const empMap = {};
      employees.forEach(e => { empMap[e.id] = e; });
      const baseList = attendance.filter(a => String(a.date || '').split('T')[0] === filterDate);
      const extraLocals = getAllExtraDailySessions({ date: filterDate });
      const list = mergeUniqueAttendanceSessions(baseList, extraLocals)
        .filter(a => !scope.isScoped || scope.allowedIds.has(String(a.empId || '').trim().toUpperCase()))
        .map(a => {
          const emp = empMap[a.empId];
          return {
            ...a,
            name: emp ? emp.name : (a.name || a.empId),
            department: emp ? emp.department : (a.department || 'General')
          };
        });
      return { success: true, data: list };
    }

    case 'getAttendanceRatios': {
      const scope = resolveCallerTeamScope(data, employees);
      const nowD = new Date();
      const targetYear = parseInt(data.year, 10) || nowD.getFullYear();
      const targetMonth = parseInt(data.month, 10) || (nowD.getMonth() + 1);
      const calMetrics = getCalendarWorkingDayMetrics(targetYear, targetMonth);
      const workingDays = calMetrics.totalWorkingDays || 22;
      const leavesAll = JSON.parse(localStorage.getItem('techy_leaves') || '[]');

      const activeEmps = employees.filter(e =>
        e.status !== 'inactive' &&
        (!scope.isScoped || scope.allowedIds.has(String(e.id || '').trim().toUpperCase()))
      );
      const ratios = activeEmps.map(emp => {
        const empAtt = attendance.filter(a => {
          if (a.empId !== emp.id || !a.date) return false;
          const parts = String(a.date).split('-');
          return parts.length >= 2 && parseInt(parts[0], 10) === targetYear && parseInt(parts[1], 10) === targetMonth;
        });
        const empDayMap = {};
        empAtt.forEach(a => {
          const dStr = String(a.date).split('T')[0];
          if (!empDayMap[dStr]) {
            empDayMap[dStr] = (a.status || '').toLowerCase() === 'late' ? 'late' : 'present';
          }
        });
        const empLeaves = leavesAll.filter(l => {
          if (l.empId !== emp.id || String(l.status || '').toLowerCase() !== 'approved' || !l.date) return false;
          const parts = String(l.date).split('-');
          const dStr = String(l.date).split('T')[0];
          return parts.length >= 2 && parseInt(parts[0], 10) === targetYear && parseInt(parts[1], 10) === targetMonth && !empDayMap[dStr];
        }).length;
        const present = Object.values(empDayMap).filter(st => st === 'present').length;
        const late = Object.values(empDayMap).filter(st => st === 'late').length;
        const total = present + late;
        const absent = Math.max(0, workingDays - total - empLeaves);
        const ratio = workingDays > 0 ? Math.min(100, Math.round(((total + empLeaves) / workingDays) * 100)) : 0;

        return {
          empId: emp.id,
          name: emp.name,
          department: emp.department,
          workingDays: workingDays,
          holidays: calMetrics.holidayCount,
          present: present,
          late: late,
          absent: absent,
          leaves: empLeaves,
          leaveDays: empLeaves,
          totalSessions: empAtt.length,
          ratio: ratio
        };
      });
      return { success: true, data: ratios };
    }

    case 'getDashboardStats': {
      const scope = resolveCallerTeamScope(data, employees);
      const empMap = {};
      employees.forEach(e => { empMap[e.id] = e; });
      const scopedEmployees = employees.filter(e =>
        !scope.isScoped || scope.allowedIds.has(String(e.id || '').trim().toUpperCase())
      );
      const baseToday = attendance.filter(a => String(a.date || '').split('T')[0] === todayStr);
      const extraToday = getAllExtraDailySessions({ date: todayStr });
      const todayRecords = mergeUniqueAttendanceSessions(baseToday, extraToday)
        .filter(a => !scope.isScoped || scope.allowedIds.has(String(a.empId || '').trim().toUpperCase()))
        .map(a => {
          const emp = empMap[a.empId];
          return {
            ...a,
            name: emp ? emp.name : (a.name || a.empId),
            department: emp ? emp.department : (a.department || 'General')
          };
        });
      const empTodayStatus = {};
      todayRecords.forEach(r => {
        if (!empTodayStatus[r.empId]) {
          empTodayStatus[r.empId] = (r.status || '').toLowerCase() === 'late' ? 'late' : 'present';
        }
      });
      const present = Object.values(empTodayStatus).filter(st => st === 'present').length;
      const late = Object.values(empTodayStatus).filter(st => st === 'late').length;
      const onLeave = leaves.filter(l =>
        l.date === todayStr &&
        (l.status || '').toLowerCase() === 'approved' &&
        (!scope.isScoped || scope.allowedIds.has(String(l.empId || '').trim().toUpperCase()))
      ).length;
      const totalEmployees = scopedEmployees.filter(e => e.status !== 'inactive').length;
      const absent = Math.max(0, totalEmployees - (present + late + onLeave));

      return {
        success: true,
        data: {
          totalEmployees,
          present,
          late,
          absent,
          onLeave,
          totalSessionsToday: todayRecords.length,
          todayRecords
        }
      };
    }

    case 'getEmployees': {
      const leaderMap = getLeaderAssignmentsMap();
      const enriched = employees
        .filter(e => !scope.isScoped || scope.allowedIds.has(String(e.id || '').trim().toUpperCase()))
        .map(e => sanitizeDemoEmployee({
          ...e,
          leaderId: leaderMap[e.id] !== undefined ? String(leaderMap[e.id] || '').trim() : String(e.leaderId || '').trim(),
          allowMultipleLogin: isUserMultiLoginAllowed(e)
        }));
      return { success: true, data: enriched };
    }

    case 'addEmployee': {
      const targetRole = data.role || 'trainee';
      if (!auth.isSuperAdmin && getRoleTier(targetRole) <= auth.tier) {
        return demoForbidden('Forbidden: Cannot create a user at or above your own role level.');
      }
      const newId = 'EMP' + (employees.length + 1).toString().padStart(3, '0');
      const allowMulti = auth.isAdmin ? Boolean(data.allowMultipleLogin) : false;
      const maxDaily = auth.isAdmin ? normalizeMaxDailyLogins(data.maxDailyLogins) : 0;
      const leaderId = auth.isAdmin ? String(data.leaderId || '').trim() : auth.empId;
      const newEmp = {
        id: newId,
        name: data.name,
        email: data.email,
        password: data.password || 'password123',
        department: data.department || 'HR',
        phone: data.phone || '',
        role: targetRole,
        branch: data.branch || '',
        workMode: data.workMode || 'onsite',
        leaderId: leaderId,
        allowMultipleLogin: allowMulti,
        maxDailyLogins: maxDaily,
        joiningDate: todayStr,
        status: 'active'
      };
      employees.push(newEmp);
      localStorage.setItem('techy_employees', JSON.stringify(employees));
      setUserMultiLoginPermission(newId, allowMulti);
      setUserMaxDailyLogins(newId, maxDaily);
      setEmployeeLeaderLocal(newId, leaderId);
      return { success: true, message: 'Employee added successfully', data: sanitizeDemoEmployee(newEmp) };
    }

    case 'updateEmployee': {
      const idx = employees.findIndex(e => e.id === data.id);
      if (idx === -1) {
        return demoNotFound('Employee not found.');
      }
      if (!canAccessEmployee(data.id)) {
        return demoNotFound('Employee not found.');
      }
      const existingEmp = employees[idx];
      if (!auth.isSuperAdmin) {
        if (String(existingEmp.id).toUpperCase() === 'EMP001') {
          return demoForbidden('Forbidden: Primary Super Admin account cannot be modified.');
        }
        if (getRoleTier(existingEmp.role) <= auth.tier && String(existingEmp.id).toUpperCase() !== auth.empId.toUpperCase()) {
          return demoForbidden('Forbidden: You cannot modify an employee at or above your hierarchy level.');
        }
        if (data.role !== undefined && getRoleTier(data.role) <= auth.tier) {
          return demoForbidden('Forbidden: You cannot assign a role at or above your hierarchy level.');
        }
      }
      if (data.leaderId !== undefined && data.leaderId !== '') {
        if (wouldCreateLeaderCycle(data.id, data.leaderId, employees)) {
          return { success: false, statusCode: 400, message: 'Invalid Reporting Leader: An employee cannot report to themselves or create a circular reporting loop.' };
        }
      }
      // Prevent non-admin team leaders from altering role, leaderId, allowMultipleLogin, maxDailyLogins, or status
      const safePatch = { ...data };
      delete safePatch._verifiedAuth;
      delete safePatch.token;
      if (!auth.isAdmin) {
        delete safePatch.role;
        delete safePatch.leaderId;
        delete safePatch.allowMultipleLogin;
        delete safePatch.maxDailyLogins;
        delete safePatch.status;
        delete safePatch.password;
      }
      if (auth.isAdmin && data.id && data.allowMultipleLogin !== undefined) {
        setUserMultiLoginPermission(data.id, data.allowMultipleLogin);
      }
      if (auth.isAdmin && data.id && data.maxDailyLogins !== undefined) {
        setUserMaxDailyLogins(data.id, data.maxDailyLogins);
      }
      if (auth.isAdmin && data.id && data.leaderId !== undefined) {
        setEmployeeLeaderLocal(data.id, data.leaderId);
      }
      if (!auth.isAdmin) {
        const profileRate = checkDemoDailyRateLimit('profileUpdate', auth.empId, CLIENT_DAILY_FORM_LIMIT);
        if (!profileRate.allowed) {
          return buildDemoBlockedResponse('profileUpdate', auth.empId, profileRate, {
            userId: auth.empId,
            userName: auth.name,
            userRole: auth.role
          });
        }
      }
      employees[idx] = {
        ...existingEmp,
        ...safePatch,
        leaderId: (auth.isAdmin && data.leaderId !== undefined) ? String(data.leaderId || '').trim() : String(existingEmp.leaderId || '').trim(),
        allowMultipleLogin: (auth.isAdmin && data.allowMultipleLogin !== undefined)
          ? Boolean(data.allowMultipleLogin)
          : isUserMultiLoginAllowed(existingEmp),
        maxDailyLogins: (auth.isAdmin && data.maxDailyLogins !== undefined)
          ? normalizeMaxDailyLogins(data.maxDailyLogins)
          : getUserMaxDailyLogins(existingEmp)
      };
      localStorage.setItem('techy_employees', JSON.stringify(employees));
      if (!auth.isAdmin) {
        recordDemoDailyRateLimit('profileUpdate', auth.empId, CLIENT_DAILY_FORM_LIMIT);
      }
      return { success: true, message: 'Employee updated', data: sanitizeDemoEmployee(employees[idx]) };
    }

    case 'assignTeamMembers': {
      const leaderId = String(data.leaderId || '').trim();
      const addIds = Array.isArray(data.addMemberIds) ? data.addMemberIds.map(x => String(x).trim()).filter(Boolean) : [];
      const removeIds = Array.isArray(data.removeMemberIds) ? data.removeMemberIds.map(x => String(x).trim()).filter(Boolean) : [];

      if (!auth.isAdmin) {
        if (leaderId && leaderId.toUpperCase() !== auth.empId.toUpperCase()) {
          return demoForbidden('Forbidden: Team leaders can only manage their own team roster.');
        }
        for (const mid of [...addIds, ...removeIds]) {
          const emp = employees.find(e => String(e.id) === mid);
          if (!emp) return demoNotFound('Employee not found.');
          const curLeader = String(emp.leaderId || '').trim().toUpperCase();
          if (curLeader && curLeader !== auth.empId.toUpperCase()) {
            return demoNotFound('Employee not found.');
          }
        }
      }

      if (leaderId) {
        for (const mid of addIds) {
          if (wouldCreateLeaderCycle(mid, leaderId, employees)) {
            return { success: false, statusCode: 400, message: `Cannot assign ${mid} under ${leaderId}: self-reporting or circular team chain detected.` };
          }
        }
      }

      let updatedCount = 0;
      addIds.forEach(mid => {
        const emp = employees.find(e => String(e.id) === mid);
        if (emp) {
          emp.leaderId = leaderId;
          updatedCount++;
        }
        setEmployeeLeaderLocal(mid, leaderId);
      });
      removeIds.forEach(mid => {
        const emp = employees.find(e => String(e.id) === mid);
        if (emp && (!leaderId || String(emp.leaderId || '') === leaderId)) {
          emp.leaderId = '';
          updatedCount++;
        }
        setEmployeeLeaderLocal(mid, '');
      });
      localStorage.setItem('techy_employees', JSON.stringify(employees));
      return {
        success: true,
        message: `Team roster updated (${updatedCount} member${updatedCount === 1 ? '' : 's'} updated).`,
        data: { leaderId, addMemberIds: addIds, removeMemberIds: removeIds, updatedCount }
      };
    }

    case 'getRoles': {
      let roles = deduplicateRoles(JSON.parse(localStorage.getItem('techy_roles') || '[]'));
      const scopeMap = getRoleScopesMap();
      const defaultMeta = {
        superadmin: { icon: 'crown', color: '#6D28D9' },
        admin: { icon: 'shield', color: '#6D28D9' },
        teamhead: { icon: 'users', color: '#6D28D9' },
        teammanager: { icon: 'bar-chart', color: '#6D28D9' },
        branchhead: { icon: 'building', color: '#6D28D9' },
        teamlead: { icon: 'target', color: '#6D28D9' },
        instructor: { icon: 'book-open', color: '#6D28D9' },
        trainee: { icon: 'graduation-cap', color: '#6D28D9' }
      };
      roles.forEach(r => {
        const cid = cleanRoleId(r.roleId);
        if (!r.icon) r.icon = (defaultMeta[cid] && defaultMeta[cid].icon) || 'briefcase';
        if (!r.color) r.color = (defaultMeta[cid] && defaultMeta[cid].color) || '#6D28D9';
        r.dataScope = normalizeRoleDataScope(cid, scopeMap[cid] || r.dataScope);
      });
      roles.sort((a, b) => (Number(a.hierarchy) || 99) - (Number(b.hierarchy) || 99));
      localStorage.setItem('techy_roles', JSON.stringify(roles));
      return { success: true, data: roles };
    }

    case 'createRole': {
      const callerRole = auth.role;
      const callerTier = auth.tier;
      const targetHierarchy = Number(data.hierarchy) || 8;

      if (!data.roleName || !data.roleName.trim()) {
        return { success: false, statusCode: 400, message: 'Role Name is required.' };
      }
      if (callerTier && targetHierarchy <= callerTier) {
        return demoForbidden(`Hierarchy violation: You cannot create a role at or above your level (Tier ${callerTier}).`);
      }
      if (targetHierarchy < 2) {
        return demoForbidden('Tier 1 is permanently reserved for Super Admin.');
      }

      const roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');
      if (!auth.isSuperAdmin && !demoCallerHasPerm(auth, 'system_configuration')) {
        return demoForbidden('Access Denied: Your role does not have the System Configuration permission required to create roles.');
      }

      const roleId = (data.roleId || data.roleName)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');

      if (!roleId) {
        return { success: false, statusCode: 400, message: 'Invalid Role Identifier.' };
      }

      unmarkRoleDeletedLocally(roleId);
      const activeRoles = deduplicateRoles(roles);
      if (activeRoles.some(r => cleanRoleId(r.roleId) === cleanRoleId(roleId))) {
        return { success: false, statusCode: 400, message: `A role with identifier "${roleId}" already exists.` };
      }

      const newRole = {
        roleId: roleId,
        roleName: data.roleName.trim(),
        hierarchy: targetHierarchy,
        icon: data.icon || 'briefcase',
        color: data.color || '#2563EB',
        description: data.description ? data.description.trim() : '',
        dataScope: normalizeRoleDataScope(roleId, data.dataScope),
        permissions: Array.isArray(data.permissions) ? data.permissions : ['dashboard'],
        isCustom: true
      };

      activeRoles.push(newRole);
      activeRoles.sort((a, b) => (Number(a.hierarchy) || 99) - (Number(b.hierarchy) || 99));
      localStorage.setItem('techy_roles', JSON.stringify(activeRoles));
      setRoleScopeLocal(roleId, newRole.dataScope);
      return { success: true, message: 'Role created successfully!', data: newRole };
    }

    case 'updateRole': {
      const callerTier = auth.tier;

      if (!data.roleId) return { success: false, statusCode: 400, message: 'roleId is required' };
      if (cleanRoleId(data.roleId) === 'superadmin') {
        return demoForbidden('Super Admin role cannot be modified.');
      }

      let roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');
      if (!auth.isSuperAdmin && !demoCallerHasPerm(auth, 'system_configuration')) {
        return demoForbidden('Access Denied: Your role does not have the System Configuration permission required to edit roles.');
      }

      let r = roles.find(x => x.roleId === data.roleId);
      if (!r) {
        return demoNotFound('Role not found.');
      }

      const currentTier = getRoleTier(r.roleId);
      if (!auth.isSuperAdmin && callerTier && currentTier <= callerTier) {
        return demoForbidden(`Hierarchy violation: You cannot edit role "${r.roleName}" (Tier ${currentTier}) which is at or above your level.`);
      }

      const newHierarchy = data.hierarchy !== undefined ? Number(data.hierarchy) : currentTier;
      if (!auth.isSuperAdmin && callerTier && newHierarchy <= callerTier) {
        return demoForbidden(`Hierarchy violation: You cannot move a role to Tier ${newHierarchy} (at or above your level).`);
      }
      if (newHierarchy < 2) {
        return demoForbidden('Tier 1 is reserved exclusively for Super Admin.');
      }

      if (data.roleName && data.roleName.trim()) {
        r.roleName = data.roleName.trim();
      }
      r.hierarchy = newHierarchy;
      if (data.icon) r.icon = data.icon;
      if (data.color) r.color = data.color;
      if (data.description !== undefined) r.description = data.description.trim();
      if (data.dataScope !== undefined) {
        r.dataScope = normalizeRoleDataScope(r.roleId, data.dataScope);
        setRoleScopeLocal(r.roleId, r.dataScope);
      }

      roles.sort((a, b) => (Number(a.hierarchy) || 99) - (Number(b.hierarchy) || 99));
      localStorage.setItem('techy_roles', JSON.stringify(roles));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('techy_roles_updated', { detail: { roleId: r.roleId, dataScope: r.dataScope } }));
      }
      return { success: true, message: 'Role details updated successfully!', data: r };
    }

    case 'deleteRole': {
      const callerTier = auth.tier;
      const targetClean = cleanRoleId(data.roleId);

      if (!targetClean) {
        return { success: false, statusCode: 400, message: 'roleId is required.' };
      }
      if (targetClean === 'superadmin') {
        return demoForbidden('Super Admin (Tier 1) is a fixed master role and cannot be deleted.');
      }

      const roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');
      const roleObj = roles.find(x => cleanRoleId(x.roleId) === targetClean);
      const roleTier = (roleObj && Number(roleObj.hierarchy)) ? Number(roleObj.hierarchy) : getRoleTier(data.roleId);
      if (!auth.isSuperAdmin && callerTier && roleTier <= callerTier) {
        return demoForbidden('Hierarchy violation: You cannot delete a role at or above your level.');
      }

      if (!auth.isSuperAdmin && !demoCallerHasPerm(auth, 'system_configuration')) {
        return demoForbidden('Access Denied: Your role does not have the System Configuration permission required to delete roles.');
      }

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
      const callerRole = auth.role;
      const callerTier = auth.tier;
      const targetTier = getRoleTier(data.roleId);

      if (cleanRoleId(data.roleId) === 'superadmin') {
        return demoForbidden('Super Admin permissions are fixed and cannot be modified.');
      }
      if (!auth.isSuperAdmin && callerTier && targetTier <= callerTier) {
        return demoForbidden(`Hierarchy violation: Role ${callerRole} (Tier ${callerTier}) cannot modify ${data.roleId} (Tier ${targetTier}).`);
      }

      const roles = JSON.parse(localStorage.getItem('techy_roles') || '[]');
      const targetRoleObj = roles.find(x => x.roleId === data.roleId);
      if (!auth.isSuperAdmin) {
        const callerRoleDef = roles.find(r => cleanRoleId(r.roleId) === auth.cleanRole);
        const callerPerms = (callerRoleDef && Array.isArray(callerRoleDef.permissions)) ? callerRoleDef.permissions : [];
        const hasSysConfig = callerPerms.includes('system_configuration');
        const isAdminDelegator = (auth.cleanRole === 'admin' || callerTier === 2) && callerPerms.includes('calendar_management');
        let isCalendarOnlyDelegation = false;

        if (!hasSysConfig && isAdminDelegator && data.dataScope === undefined && targetRoleObj && Array.isArray(targetRoleObj.permissions) && Array.isArray(data.permissions)) {
          const prevWithoutCal = targetRoleObj.permissions.filter(p => p !== 'calendar_management').sort().join(',');
          const nextWithoutCal = data.permissions.filter(p => p !== 'calendar_management').sort().join(',');
          isCalendarOnlyDelegation = (prevWithoutCal === nextWithoutCal);
        }

        if (!hasSysConfig && !isCalendarOnlyDelegation) {
          return demoForbidden('Access Denied: Your role does not have the System Configuration permission required to modify permissions.');
        }

        if (!isCalendarOnlyDelegation) {
          for (const p of (data.permissions || [])) {
            if (!callerPerms.includes(p)) {
              return demoForbidden(`Permission ceiling violation: You cannot grant "${p}" because your own role does not have this permission.`);
            }
          }
        }
      }

      const r = targetRoleObj;
      if (r) {
        r.permissions = data.permissions;
        if (data.dataScope !== undefined) {
          r.dataScope = normalizeRoleDataScope(r.roleId, data.dataScope);
          setRoleScopeLocal(r.roleId, r.dataScope);
        }
        localStorage.setItem('techy_roles', JSON.stringify(roles));
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('techy_roles_updated', { detail: { roleId: data.roleId, permissions: data.permissions, dataScope: r.dataScope } }));
        }
        return { success: true, message: 'Role permissions saved successfully!', data: r };
      }
      return demoNotFound('Role not found.');
    }

    case 'assignUserRole': {
      const empId = data.userId || data.empId;
      const roleId = data.roleId || data.role;
      const emp = employees.find(e => e.id === empId);
      if (!emp || !canAccessEmployee(empId)) return demoNotFound('User not found.');

      if (empId === 'EMP001' && roleId !== 'superadmin') {
        return demoForbidden('The primary admin must remain Super Admin.');
      }

      const callerTier = auth.tier;
      const targetRoleTier = getRoleTier(roleId);
      const targetUserCurrentTier = getRoleTier(emp.role);

      if (!auth.isSuperAdmin && callerTier && targetRoleTier <= callerTier) {
        return demoForbidden(`Hierarchy violation: You cannot assign users to a role at or above your level (Tier ${callerTier}).`);
      }
      if (!auth.isSuperAdmin && callerTier && targetUserCurrentTier <= callerTier && empId !== auth.empId) {
        return demoForbidden('Hierarchy violation: You cannot reassign a user who is at or above your hierarchy level.');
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
      if (String(data.id || '').toUpperCase() === 'EMP001') {
        return demoForbidden('Cannot delete primary admin account.');
      }
      const idx = employees.findIndex(e => e.id === data.id);
      if (idx === -1 || !canAccessEmployee(data.id)) {
        return demoNotFound('Employee not found.');
      }
      if (!auth.isSuperAdmin && getRoleTier(employees[idx].role) <= auth.tier) {
        return demoForbidden('Forbidden: Cannot delete an employee at or above your hierarchy level.');
      }
      employees.splice(idx, 1);
      localStorage.setItem('techy_employees', JSON.stringify(employees));
      return { success: true, message: 'Employee permanently deleted' };
    }

    case 'submitLeave': {
      const leaveRate = checkDemoDailyRateLimit('submitLeave', auth.empId, CLIENT_DAILY_FORM_LIMIT);
      if (!leaveRate.allowed) {
        return buildDemoBlockedResponse('submitLeave', auth.empId, leaveRate, {
          userId: auth.empId,
          userName: auth.name,
          userRole: auth.role
        });
      }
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
      recordDemoDailyRateLimit('submitLeave', auth.empId, CLIENT_DAILY_FORM_LIMIT);
      return { success: true, message: 'Leave application submitted!', data: newLeave };
    }

    case 'getLeaves': {
      if (data.empId && !canAccessEmployee(data.empId)) {
        return demoNotFound('Record not found.');
      }
      const myLeaves = leaves.filter(l => l.empId === data.empId);
      return { success: true, data: myLeaves };
    }

    case 'getAllLeaves': {
      const empMap = {};
      employees.forEach(e => { empMap[e.id] = e.name; });
      const enriched = leaves
        .filter(l => !scope.isScoped || scope.allowedIds.has(String(l.empId || '').trim().toUpperCase()))
        .map(l => ({
          ...l,
          employeeName: l.employeeName || empMap[l.empId] || l.name || l.empId,
          name: l.name || empMap[l.empId] || l.employeeName || l.empId
        }));
      return { success: true, data: enriched };
    }

    case 'updateLeave': {
      const reqId = data.requestId || data.leaveId;
      const l = leaves.find(x => x.requestId === reqId);
      if (!l) {
        return demoNotFound('Leave request not found.');
      }
      const targetUpper = String(l.empId || '').trim().toUpperCase();
      if (scope.isScoped && !scope.allowedIds.has(targetUpper)) {
        return demoNotFound('Leave request not found.');
      }
      if (!auth.isAdmin && targetUpper === auth.empId.toUpperCase()) {
        return demoForbidden('Forbidden: You cannot approve or reject your own leave request.');
      }
      const allowedStatuses = ['Approved', 'Rejected', 'Pending'];
      const cleanStatus = allowedStatuses.find(s => s.toLowerCase() === String(data.status || '').toLowerCase());
      if (!cleanStatus) {
        return { success: false, statusCode: 400, message: 'Invalid leave status. Allowed values: Approved, Rejected, Pending.' };
      }
      l.status = cleanStatus;
      l.adminNotes = data.adminNotes !== undefined ? data.adminNotes : (data.notes || '');
      localStorage.setItem('techy_leaves', JSON.stringify(leaves));
      return { success: true, message: 'Leave updated!' };
    }

    case 'getProfile': {
      const targetId = data.empId || data.id || auth.empId;
      if (!canAccessEmployee(targetId)) {
        return demoNotFound('Profile not found.');
      }
      const p = employees.find(e => e.id === targetId);
      if (!p) return demoNotFound('Profile not found.');
      return { success: true, data: sanitizeDemoEmployee(p) };
    }

    case 'changePassword': {
      const emp = employees.find(e => e.id === data.empId);
      if (!emp) {
        return demoNotFound('Employee not found.');
      }
      const oldP = data.oldPassword || data.oldPass;
      const newP = data.newPassword || data.newPass;
      if (emp.password && oldP && emp.password !== oldP) {
        return { success: false, statusCode: 400, message: 'Current password does not match.' };
      }
      const pwRate = checkDemoDailyRateLimit('changePassword', auth.empId, CLIENT_DAILY_FORM_LIMIT);
      if (!pwRate.allowed) {
        return buildDemoBlockedResponse('changePassword', auth.empId, pwRate, {
          userId: auth.empId,
          userName: auth.name,
          userRole: auth.role
        });
      }
      emp.password = newP;
      localStorage.setItem('techy_employees', JSON.stringify(employees));
      recordDemoDailyRateLimit('changePassword', auth.empId, CLIENT_DAILY_FORM_LIMIT);
      return { success: true, message: 'Password changed successfully!' };
    }

    case 'getSettings': {
      return { success: true, data: settings };
    }

    case 'updateSettings': {
      const safeSettings = { ...data };
      delete safeSettings._verifiedAuth;
      delete safeSettings.token;
      const updated = { ...settings, ...safeSettings };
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
        icon: data.icon || 'package',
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
      if (data.empId && !canAccessEmployee(data.empId)) {
        return demoNotFound('Record not found.');
      }
      if (scope.isScoped) {
        const asgns = JSON.parse(localStorage.getItem('techy_asset_assignments') || '[]');
        const targetIds = data.empId ? new Set([String(data.empId).trim().toUpperCase()]) : scope.allowedIds;
        const allowedAssetIds = new Set(
          asgns
            .filter(a => a.status === 'active' && targetIds.has(String(a.empId || '').trim().toUpperCase()))
            .map(a => String(a.assetId))
        );
        return {
          success: true,
          data: assets
            .filter(a => allowedAssetIds.has(String(a.assetId)))
            .map(a => sanitizeDemoAsset(a, auth.isAdmin))
        };
      }
      return { success: true, data: assets.map(a => sanitizeDemoAsset(a, auth.isAdmin)) };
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
      if (data.empId && !canAccessEmployee(data.empId)) {
        return demoNotFound('Record not found.');
      }
      let filtered = assignments;
      if (scope.isScoped) {
        filtered = filtered.filter(a => scope.allowedIds.has(String(a.empId || '').trim().toUpperCase()));
      }
      if (data.empId) {
        const reqU = String(data.empId).trim().toUpperCase();
        filtered = filtered.filter(a => String(a.empId || '').trim().toUpperCase() === reqU);
      }
      return { success: true, data: filtered };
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
      const reqEmp = String(data.empId || data.assignedTo || '').trim();
      if (reqEmp && !canAccessEmployee(reqEmp)) {
        return demoNotFound('Record not found.');
      }
      let filtered = tasks;
      if (scope.isScoped) {
        filtered = filtered.filter(t => scope.allowedIds.has(String(t.assignedTo || '').trim().toUpperCase()));
      }
      if (reqEmp) {
        filtered = filtered.filter(t => String(t.assignedTo || '').trim().toUpperCase() === reqEmp.toUpperCase());
      }
      return { success: true, data: filtered };
    }

    case 'createTask': {
      let tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
      const todayStr = new Date().toISOString().split('T')[0];
      const assignees = Array.isArray(data.assignedToList) && data.assignedToList.length > 0
        ? [...new Set(data.assignedToList.map(id => String(id).trim()).filter(Boolean))]
        : (data.assignedTo ? [String(data.assignedTo).trim()] : []);
      if (assignees.length === 0) {
        return { success: false, statusCode: 400, message: 'At least one assigned employee is required.' };
      }

      if (scope.isScoped) {
        const unauthorized = assignees.find(id => !scope.allowedIds.has(String(id).trim().toUpperCase()));
        if (unauthorized) {
          return demoNotFound('Employee not found.');
        }
      }

      let maxNum = tasks.reduce((mx, t) => {
        const m = String(t.taskId || '').match(/^TSK(\d+)$/i);
        return m ? Math.max(mx, parseInt(m[1], 10)) : mx;
      }, tasks.length);

      const created = assignees.map((empId) => {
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
          assignedToName: empObj ? empObj.name : empId,
          assignedBy: auth.empId,
          assignedByName: auth.name,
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
      if (!task) return demoNotFound('Task not found.');
      if (scope.isScoped && !scope.allowedIds.has(String(task.assignedTo || '').trim().toUpperCase())) {
        return demoNotFound('Task not found.');
      }
      if (!auth.isAdmin) {
        const taskRate = checkDemoDailyRateLimit('taskUpdate', auth.empId, CLIENT_DAILY_FORM_LIMIT);
        if (!taskRate.allowed) {
          return buildDemoBlockedResponse('taskUpdate', auth.empId, taskRate, {
            userId: auth.empId,
            userName: auth.name,
            userRole: auth.role
          });
        }
      }
      if (data.status) task.status = data.status;
      if (data.progress !== undefined) task.progress = Number(data.progress);
      if (data.completionNotes !== undefined) task.completionNotes = data.completionNotes;
      // Only leaders/admins may write supervisor review replies
      if (data.adminReply !== undefined && auth.isStaff) {
        task.adminReply = data.adminReply;
      }
      task.updatedAt = new Date().toISOString().split('T')[0];
      localStorage.setItem('techy_tasks', JSON.stringify(tasks));
      if (!auth.isAdmin) {
        recordDemoDailyRateLimit('taskUpdate', auth.empId, CLIENT_DAILY_FORM_LIMIT);
      }
      return { success: true, message: 'Task status updated.', data: task };
    }

    case 'updateTask': {
      let tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
      const idx = tasks.findIndex(t => t.taskId === data.taskId);
      if (idx === -1) return demoNotFound('Task not found.');
      if (scope.isScoped) {
        const curTarget = String(tasks[idx].assignedTo || '').trim().toUpperCase();
        const nextTarget = String(data.assignedTo || tasks[idx].assignedTo || '').trim().toUpperCase();
        if (!scope.allowedIds.has(curTarget) || !scope.allowedIds.has(nextTarget)) {
          return demoNotFound('Task not found.');
        }
      }
      const safePatch = { ...data };
      delete safePatch._verifiedAuth;
      delete safePatch.token;
      tasks[idx] = { ...tasks[idx], ...safePatch, updatedAt: new Date().toISOString().split('T')[0] };
      localStorage.setItem('techy_tasks', JSON.stringify(tasks));
      return { success: true, message: 'Task updated successfully.', data: tasks[idx] };
    }

    case 'deleteTask': {
      let tasks = JSON.parse(localStorage.getItem('techy_tasks') || '[]');
      const existing = tasks.find(t => t.taskId === data.taskId);
      if (!existing) return demoNotFound('Task not found.');
      if (scope.isScoped && !scope.allowedIds.has(String(existing.assignedTo || '').trim().toUpperCase())) {
        return demoNotFound('Task not found.');
      }
      tasks = tasks.filter(t => t.taskId !== data.taskId);
      localStorage.setItem('techy_tasks', JSON.stringify(tasks));
      return { success: true, message: 'Task deleted successfully.' };
    }

    case 'getAuditLogs': {
      let merged = mergeAndNormalizeAuditLogs([]);
      if (scope.isScoped && scope.allowedIds) {
        merged = merged.filter(e =>
          scope.allowedIds.has(String(e.actorId || '').trim().toUpperCase()) ||
          scope.allowedIds.has(String(e.targetId || '').trim().toUpperCase())
        );
      }
      return { success: true, data: merged };
    }

    case 'logAuditEvent': {
      const entry = saveLocalAuditLog({
        ...data,
        actorId: auth.empId,
        actorName: auth.name,
        actorRole: auth.role
      });
      return { success: true, data: entry };
    }

    case 'checkFormRateLimitStatus': {
      const formKey = String(data.formKey || '').trim();
      if (!CLIENT_FORM_RATE_LABELS[formKey]) {
        return { success: false, statusCode: 400, message: 'Invalid rate-limit formKey.' };
      }
      const subjectKey = formKey === 'login' ? String(data.subjectKey || '').trim().toLowerCase() : auth.empId;
      const st = checkDemoDailyRateLimit(formKey, subjectKey, CLIENT_DAILY_FORM_LIMIT);
      const unlockVer = getDemoUnlockVersion(formKey, subjectKey);
      return {
        success: true,
        data: {
          locked: !st.allowed,
          formKey,
          subjectKey,
          ...(formKey === 'login' && subjectKey ? { email: subjectKey } : {}),
          scope: 'daily',
          limit: CLIENT_DAILY_FORM_LIMIT,
          used: st.allowed ? st.used : CLIENT_DAILY_FORM_LIMIT,
          remaining: st.allowed ? st.remaining : 0,
          resetAt: st.allowed ? st.bounds.resetAt : st.response.data.resetAt,
          retryAfterSeconds: st.allowed ? 0 : st.response.data.retryAfterSeconds,
          waitLabel: st.allowed ? '' : st.response.data.waitLabel,
          unlockVersion: unlockVer
        }
      };
    }

    case 'getRateLimitAlerts': {
      const bounds = getClientDayBounds();
      const includeResolved = Boolean(data && data.includeResolved);
      const rawAlerts = readLocalJsonSafe(DEMO_RATE_ALERTS_KEY, []);
      const filtered = (Array.isArray(rawAlerts) ? rawAlerts : [])
        .filter(a => a && (a.dateKey === bounds.dateKey || a.status === 'active'))
        .filter(a => includeResolved || a.status === 'active')
        .sort((a, b) => {
          if (a.status === 'active' && b.status !== 'active') return -1;
          if (a.status !== 'active' && b.status === 'active') return 1;
          return String(b.lastBlockedAt || '').localeCompare(String(a.lastBlockedAt || ''));
        });
      return { success: true, data: filtered };
    }

    case 'unlockRateLimit': {
      const formKey = String(data.formKey || '').trim();
      const subjectKey = String(data.subjectKey || '').trim().toLowerCase();
      const altSubjectKey = String(data.altSubjectKey || '').trim().toLowerCase();
      const isAllForms = formKey === 'all';
      if ((!isAllForms && !CLIENT_FORM_RATE_LABELS[formKey]) || !subjectKey) {
        return { success: false, statusCode: 400, message: 'Valid formKey and subjectKey are required.' };
      }
      const formsToClear = isAllForms ? Object.keys(CLIENT_FORM_RATE_LABELS) : [formKey];
      const candidateSubjects = Array.from(new Set([subjectKey, altSubjectKey].filter(Boolean)));
      const bounds = getClientDayBounds();
      let unlockVersion = Date.now();

      formsToClear.forEach((fk) => {
        candidateSubjects.forEach((subj) => {
          clearDemoDailyRateLimit(fk, subj);
          clearClientFormRateLimitLock(fk, subj);
          unlockVersion = Math.max(unlockVersion, bumpDemoUnlockVersion(fk, subj));
        });
      });

      const nowIso = new Date(unlockVersion).toISOString();
      let targetLabel = subjectKey;

      try {
        const alerts = readLocalJsonSafe(DEMO_RATE_ALERTS_KEY, []);
        const list = Array.isArray(alerts) ? alerts : [];
        list.forEach(a => {
          if (!a) return;
          const aSubj = String(a.subjectKey || '').toLowerCase();
          const aEmail = String(a.email || '').toLowerCase();
          const aUid = String(a.userId || '').toLowerCase();
          const formMatches = formsToClear.includes(a.formKey);
          const subjMatches = candidateSubjects.some(s => s === aSubj || (aEmail && s === aEmail) || (aUid && s === aUid));
          if ((a.dateKey === bounds.dateKey || a.status === 'active') && formMatches && subjMatches) {
            clearDemoDailyRateLimit(a.formKey, aSubj);
            clearClientFormRateLimitLock(a.formKey, aSubj);
            bumpDemoUnlockVersion(a.formKey, aSubj);
            a.status = 'unlocked';
            a.resolvedBy = auth.empId;
            a.resolvedByName = auth.name;
            a.resolvedAt = nowIso;
            a.unlockVersion = unlockVersion;
            if (a.userName) targetLabel = a.userName;
          }
        });
        localStorage.setItem(DEMO_RATE_ALERTS_KEY, JSON.stringify(list));
      } catch (_) {}

      const empMatch = employees.find(e =>
        candidateSubjects.includes(String(e.id || '').toLowerCase()) ||
        candidateSubjects.includes(String(e.email || '').toLowerCase())
      );
      if (empMatch && empMatch.name) targetLabel = empMatch.name;

      const resolvedEmail = (empMatch && empMatch.email) || candidateSubjects.find(s => s.includes('@')) || '';
      const resolvedUid = (empMatch && empMatch.id) || candidateSubjects.find(s => !s.includes('@'))?.toUpperCase() || '';
      const formLabel = isAllForms ? 'All Login & Form Quotas' : (CLIENT_FORM_RATE_LABELS[formKey] || formKey);
      const auditEntry = saveLocalAuditLog({
        logId: generateAuditLogId(),
        timestamp: nowIso,
        actorId: auth.empId,
        actorName: auth.name,
        actorRole: auth.role,
        module: 'Rate Limits',
        action: 'RATE_LIMIT_OVERRIDE_GRANTED',
        actionLabel: 'Request Permission Granted',
        severity: 'success',
        targetType: 'RateLimit',
        targetId: subjectKey,
        targetName: `${formLabel} (${targetLabel})`,
        summary: `${auth.name} reset today's ${formLabel} quota (0/3) for ${targetLabel} to allow requesting again.`,
        details: {
          formKey,
          formLabel,
          subjectKey,
          ...(resolvedEmail ? { loginId: resolvedEmail, email: resolvedEmail } : {}),
          ...(resolvedUid ? { userId: resolvedUid } : {}),
          ...(empMatch && empMatch.role ? { userRole: empMatch.role } : {}),
          unlockVersion
        }
      });

      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('techy_rate_alerts_updated'));
      }

      return {
        success: true,
        message: 'Permission granted. User quota reset to 0/3 for today.',
        data: {
          unlocked: true,
          formKey,
          subjectKey,
          ...(altSubjectKey ? { altSubjectKey } : {}),
          unlockVersion,
          resolvedBy: auth.empId,
          resolvedByName: auth.name,
          resolvedAt: nowIso,
          auditLogId: auditEntry ? auditEntry.logId : ''
        }
      };
    }

    case 'dismissRateLimitAlert': {
      const alertId = String(data.alertId || '').trim();
      const formKey = String(data.formKey || '').trim();
      const subjectKey = String(data.subjectKey || '').trim().toLowerCase();
      const bounds = getClientDayBounds();
      const nowIso = new Date().toISOString();
      let dismissedItem = null;

      try {
        const alerts = readLocalJsonSafe(DEMO_RATE_ALERTS_KEY, []);
        const list = Array.isArray(alerts) ? alerts : [];
        list.forEach(a => {
          const matchId = alertId && a && a.alertId === alertId;
          const matchKey = formKey && subjectKey && a && a.dateKey === bounds.dateKey && a.formKey === formKey && String(a.subjectKey || '').toLowerCase() === subjectKey;
          if (matchId || matchKey) {
            a.status = 'dismissed';
            a.resolvedBy = auth.empId;
            a.resolvedByName = auth.name;
            a.resolvedAt = nowIso;
            dismissedItem = a;
          }
        });
        localStorage.setItem(DEMO_RATE_ALERTS_KEY, JSON.stringify(list));
      } catch (_) {}

      if (dismissedItem) {
        saveLocalAuditLog({
          logId: generateAuditLogId(),
          timestamp: nowIso,
          actorId: auth.empId,
          actorName: auth.name,
          actorRole: auth.role,
          module: 'Rate Limits',
          action: 'RATE_LIMIT_ALERT_DISMISSED',
          actionLabel: 'Rate-Limit Alert Dismissed',
          severity: 'info',
          targetType: 'RateLimit',
          targetId: dismissedItem.subjectKey,
          targetName: `${dismissedItem.formLabel} (${dismissedItem.userName || dismissedItem.subjectKey})`,
          summary: `${auth.name} dismissed rate-limit alert for ${dismissedItem.userName || dismissedItem.subjectKey}.`,
          details: { alertId: dismissedItem.alertId, formKey: dismissedItem.formKey }
        });
      }

      return {
        success: true,
        message: 'Alert dismissed.',
        data: { dismissed: Boolean(dismissedItem), resolvedBy: auth.empId, resolvedByName: auth.name, resolvedAt: nowIso }
      };
    }

    case 'getCalendarEvents': {
      let events = [];
      try {
        events = JSON.parse(localStorage.getItem('techy_calendar_events') || '[]');
      } catch (_) { events = []; }
      if (data && data.year) {
        const yr = String(data.year);
        const mo = data.month ? String(data.month).padStart(2, '0') : '';
        events = events.filter(ev => {
          const d = String(ev.date || '');
          if (mo) return d.startsWith(`${yr}-${mo}-`);
          return d.startsWith(`${yr}-`);
        });
      }
      events.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
      return { success: true, data: events };
    }

    case 'saveCalendarEvent': {
      if (typeof canManageCalendar === 'function' && !canManageCalendar()) {
        return { success: false, message: 'Forbidden: Your role does not have permission to edit the Company Calendar.' };
      }
      const dateStr = String(data.date || '').trim().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        return { success: false, message: 'Please provide a valid date (YYYY-MM-DD).' };
      }
      const validTypes = ['holiday', 'working', 'half_day', 'event'];
      const type = validTypes.includes(String(data.type || '').toLowerCase()) ? String(data.type).toLowerCase() : 'holiday';
      const title = String(data.title || '').trim() || (
        type === 'holiday' ? 'Company Holiday' :
        type === 'working' ? 'Special Working Day' :
        type === 'half_day' ? 'Half-Day Schedule' : 'Company Event'
      );
      const notes = String(data.notes || '').trim();
      let events = [];
      try { events = JSON.parse(localStorage.getItem('techy_calendar_events') || '[]'); } catch (_) { events = []; }
      const id = `CAL_${dateStr.replace(/-/g, '_')}`;
      const record = {
        id,
        date: dateStr,
        type,
        title,
        notes,
        updatedBy: auth.name,
        updatedByRole: auth.role,
        updatedAt: new Date().toISOString()
      };
      const idx = events.findIndex(e => String(e.date || '').slice(0, 10) === dateStr);
      if (idx !== -1) events[idx] = record;
      else events.push(record);
      events.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
      localStorage.setItem('techy_calendar_events', JSON.stringify(events));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('techy_calendar_updated', { detail: { date: dateStr, record } }));
      }
      return { success: true, data: record, message: `Marked ${dateStr} as ${title}.` };
    }

    case 'saveCalendarBatch': {
      if (typeof canManageCalendar === 'function' && !canManageCalendar()) {
        return { success: false, message: 'Forbidden: Your role does not have permission to edit the Company Calendar.' };
      }
      const startStr = String(data.startDate || '').trim().slice(0, 10);
      const endStr = String(data.endDate || startStr).trim().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(startStr) || !/^\d{4}-\d{2}-\d{2}$/.test(endStr)) {
        return { success: false, message: 'Please provide valid start and end dates.' };
      }
      const startD = new Date(startStr + 'T00:00:00');
      const endD = new Date(endStr + 'T00:00:00');
      if (endD < startD) {
        return { success: false, message: 'End date must be on or after the start date.' };
      }
      const diffDays = Math.round((endD - startD) / 86400000) + 1;
      if (diffDays > 31) {
        return { success: false, message: 'You can mark up to 31 consecutive days at once.' };
      }
      const validTypes = ['holiday', 'working', 'half_day', 'event'];
      const type = validTypes.includes(String(data.type || '').toLowerCase()) ? String(data.type).toLowerCase() : 'holiday';
      const title = String(data.title || '').trim() || (
        type === 'holiday' ? 'Company Holiday' :
        type === 'working' ? 'Special Working Day' :
        type === 'half_day' ? 'Half-Day Schedule' : 'Company Event'
      );
      const notes = String(data.notes || '').trim();
      const session = (typeof getSession === 'function') ? getSession() : null;
      let events = [];
      try { events = JSON.parse(localStorage.getItem('techy_calendar_events') || '[]'); } catch (_) { events = []; }

      const saved = [];
      for (let i = 0; i < diffDays; i++) {
        const cur = new Date(startD.getTime());
        cur.setDate(startD.getDate() + i);
        const curStr = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
        const record = {
          id: `CAL_${curStr.replace(/-/g, '_')}`,
          date: curStr,
          type,
          title,
          notes,
          updatedBy: auth.name,
          updatedByRole: auth.role,
          updatedAt: new Date().toISOString()
        };
        const idx = events.findIndex(e => String(e.date || '').slice(0, 10) === curStr);
        if (idx !== -1) events[idx] = record;
        else events.push(record);
        saved.push(record);
      }
      events.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
      localStorage.setItem('techy_calendar_events', JSON.stringify(events));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('techy_calendar_updated', { detail: { count: saved.length } }));
      }
      return { success: true, data: saved, message: `Updated ${saved.length} calendar day${saved.length === 1 ? '' : 's'}.` };
    }

    case 'deleteCalendarEvent': {
      if (typeof canManageCalendar === 'function' && !canManageCalendar()) {
        return { success: false, message: 'Forbidden: Your role does not have permission to edit the Company Calendar.' };
      }
      const targetDate = String(data.date || '').trim().slice(0, 10);
      const targetId = String(data.id || '').trim();
      let events = [];
      try { events = JSON.parse(localStorage.getItem('techy_calendar_events') || '[]'); } catch (_) { events = []; }
      const next = events.filter(e => {
        if (targetDate && String(e.date || '').slice(0, 10) === targetDate) return false;
        if (targetId && e.id === targetId) return false;
        return true;
      });
      localStorage.setItem('techy_calendar_events', JSON.stringify(next));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('techy_calendar_updated', { detail: { deleted: targetDate || targetId } }));
      }
      return { success: true, message: 'Calendar day reset to default schedule.' };
    }

    case 'getCalendarConfig': {
      let cfg = { defaultWeekendDays: [0, 6] };
      try {
        const stored = JSON.parse(localStorage.getItem('techy_calendar_config') || 'null');
        if (stored && Array.isArray(stored.defaultWeekendDays)) cfg = stored;
      } catch (_) {}
      return { success: true, data: cfg };
    }

    case 'saveCalendarConfig': {
      if (typeof canManageCalendar === 'function' && !canManageCalendar()) {
        return { success: false, message: 'Forbidden: Your role does not have permission to update calendar settings.' };
      }
      const days = Array.isArray(data.defaultWeekendDays)
        ? data.defaultWeekendDays.map(n => parseInt(n, 10)).filter(n => !isNaN(n) && n >= 0 && n <= 6)
        : [0, 6];
      const session = (typeof getSession === 'function') ? getSession() : null;
      const cfg = {
        defaultWeekendDays: [...new Set(days)],
        updatedBy: (session && session.userName) || 'Admin',
        updatedAt: new Date().toISOString()
      };
      localStorage.setItem('techy_calendar_config', JSON.stringify(cfg));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('techy_calendar_updated', { detail: { config: cfg } }));
      }
      return { success: true, data: cfg, message: 'Weekly off schedule saved.' };
    }

    case 'logout':
      revokeDemoSessionToken(auth.token);
      return {
        success: true,
        data: {
          loggedOut: true,
          userId: auth.empId,
          userName: auth.name,
          userRole: auth.role
        },
        message: 'Logged out successfully.'
      };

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
  const res = await apiCall('updateEmployee', { id, ...data });
  if (res && res.success && id && data) {
    if (data.allowMultipleLogin !== undefined) {
      const resolvedVal = (res.data && res.data.allowMultipleLogin !== undefined)
        ? (res.data.allowMultipleLogin === true || String(res.data.allowMultipleLogin).trim().toLowerCase() === 'true')
        : (data.allowMultipleLogin === true || String(data.allowMultipleLogin).trim().toLowerCase() === 'true');
      setUserMultiLoginPermission(id, resolvedVal);
    }
    if (data.maxDailyLogins !== undefined) {
      const resolvedCap = (res.data && res.data.maxDailyLogins !== undefined)
        ? normalizeMaxDailyLogins(res.data.maxDailyLogins)
        : normalizeMaxDailyLogins(data.maxDailyLogins);
      setUserMaxDailyLogins(id, resolvedCap);
    }
  }
  return res;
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

  const isLocalDemoMode = !API_URL || API_URL === 'YOUR_GOOGLE_APPS_SCRIPT_URL' || API_URL.startsWith('YOUR_') || String(token).startsWith('demo-token-');

  let serverVerification = null;
  if (!isLocalDemoMode) {
    if (!token) {
      return {
        success: false,
        statusCode: 401,
        errorCode: 'UNAUTHORIZED',
        message: 'Unauthorized: Please sign in first.'
      };
    }
    try {
      const res = await fetch('/api/attendance/check-in', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          empId,
          token,
          photoBase64: photoBase64 || '',
          latitude: nLat,
          longitude: nLng,
          accuracy: accuracyNum,
          timestamp: timestampVal,
          address: address || ''
        })
      });
      const ct = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
      const isJsonRes = ct.toLowerCase().includes('application/json');
      const json = isJsonRes ? await res.json().catch(() => null) : null;

      if (res && (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 413 || (res.status === 404 && json))) {
        return json || { success: false, statusCode: res.status, message: 'Check-in request rejected.' };
      }
      if (res && res.ok && json) {
        if (json.locationVerification) {
          serverVerification = json.locationVerification;
        }
        const remote = (json.remoteResult && typeof json.remoteResult === 'object') ? json.remoteResult : json;
        if (remote && remote.success) {
          const remoteRaw = remote.data || json.data || {};
          const hasServerMulti = remoteRaw.allowMultipleLogin !== undefined && remoteRaw.allowMultipleLogin !== null && String(remoteRaw.allowMultipleLogin).trim() !== '';
          const serverMultiVal = hasServerMulti
            ? (remoteRaw.allowMultipleLogin === true || String(remoteRaw.allowMultipleLogin).trim().toLowerCase() === 'true')
            : multiAllowed;
          if (hasServerMulti) {
            setUserMultiLoginPermission(empId, serverMultiVal);
          }
          const hasServerCap = remoteRaw.maxDailyLogins !== undefined && remoteRaw.maxDailyLogins !== null && String(remoteRaw.maxDailyLogins).trim() !== '';
          const serverMaxDaily = hasServerCap
            ? normalizeMaxDailyLogins(remoteRaw.maxDailyLogins)
            : getUserMaxDailyLogins(empId);
          if (hasServerCap) {
            setUserMaxDailyLogins(empId, serverMaxDaily);
          }
          const mergedData = {
            ...remoteRaw,
            empId: (remote.data && remote.data.empId) || empId,
            date: normalizeAttendanceDateKey((remote.data && remote.data.date) || getLocalTodayDateString()),
            checkInLat: nLat,
            checkInLng: nLng,
            checkInAddress: (remote.data && remote.data.checkInAddress) || address || `${nLat}, ${nLng}`,
            checkInAccuracy: accuracyNum,
            checkInGpsTime: (serverVerification && serverVerification.location_timestamp) || gpsTimestampIso,
            checkInStatusLabel: serverVerification ? serverVerification.status_label : undefined,
            checkInSource: 'browser_geolocation',
            allowMultipleLogin: serverMultiVal,
            maxDailyLogins: serverMaxDaily
          };
          saveTodayAttendanceMirror(empId, mergedData);
          invalidateApiReadCache('checkIn');
          return {
            ...remote,
            success: true,
            data: mergedData,
            locationVerification: serverVerification
          };
        }

        // Handle authoritative backend rejection without double-submitting or faking local sessions
        const rejectMsg = String((remote && remote.message) || json.message || 'Check-in rejected by server.');
        const existingData = (remote && remote.data) || json.data || null;
        if (rejectMsg.toLowerCase().includes('already checked in')) {
          setUserMultiLoginPermission(empId, false);
          if (existingData && typeof existingData === 'object') {
            existingData.allowMultipleLogin = false;
          }
        } else if (existingData && existingData.allowMultipleLogin !== undefined) {
          setUserMultiLoginPermission(empId, existingData.allowMultipleLogin);
        }
        if (existingData && existingData.maxDailyLogins !== undefined && existingData.maxDailyLogins !== null && String(existingData.maxDailyLogins).trim() !== '') {
          setUserMaxDailyLogins(empId, existingData.maxDailyLogins);
        }
        if (existingData && existingData.checkInTime) {
          saveTodayAttendanceMirror(empId, existingData);
        }
        invalidateApiReadCache('checkIn');
        return {
          ...remote,
          success: false,
          message: rejectMsg,
          data: existingData,
          locationVerification: serverVerification
        };
      }
    } catch (err) {
      console.warn('[checkIn] Route handler fallback to apiCall:', err);
    }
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
    isLocalDemoMode &&
    multiAllowed &&
    directRes &&
    !directRes.success &&
    String(directRes.message || '').toLowerCase().includes('already checked in')
  ) {
    return recordLocalMultiSessionCheckIn(serverVerification);
  }

  if (directRes && !directRes.success && String(directRes.message || '').toLowerCase().includes('already checked in')) {
    setUserMultiLoginPermission(empId, false);
    if (directRes.data && typeof directRes.data === 'object') {
      directRes.data.allowMultipleLogin = false;
    }
  } else if (directRes && directRes.data && directRes.data.allowMultipleLogin !== undefined) {
    setUserMultiLoginPermission(empId, directRes.data.allowMultipleLogin);
  }
  if (directRes && directRes.data && directRes.data.maxDailyLogins !== undefined && directRes.data.maxDailyLogins !== null && String(directRes.data.maxDailyLogins).trim() !== '') {
    setUserMaxDailyLogins(empId, directRes.data.maxDailyLogins);
  }

  if (directRes && directRes.data && directRes.data.checkInTime) {
    saveTodayAttendanceMirror(empId, directRes.data);
  }
  invalidateApiReadCache('checkIn');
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
    const nowIso = (serverVerif && serverVerif.server_time) || new Date().toISOString();
    const nowTimeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const prevRec = extraSessions[openIdx] || {};
    const finalOutTime = (localRes && localRes.data && localRes.data.checkOutTime) || nowTimeStr;
    const computedSessionHrs = parseHoursNumeric(
      localRes && localRes.data ? localRes.data.totalHours : null,
      prevRec.checkInTime,
      finalOutTime,
      prevRec.checkInServerTime,
      nowIso
    );
    extraSessions[openIdx] = {
      ...prevRec,
      ...(localRes && localRes.data ? localRes.data : {}),
      checkOutTime: finalOutTime,
      checkOutPhotoUrl: photoBase64 || (localRes && localRes.data && localRes.data.checkOutPhotoUrl) || '',
      checkOutLat: nLat,
      checkOutLng: nLng,
      checkOutAddress: address || `${nLat}, ${nLng}`,
      checkOutAccuracy: accuracyNum,
      checkOutGpsTime: (serverVerif && serverVerif.location_timestamp) || gpsTimestampIso,
      checkOutServerTime: nowIso,
      checkOutStatusLabel: (serverVerif && serverVerif.status_label) || (locMeta && locMeta.statusLabel) || '',
      checkOutSource: 'browser_geolocation',
      totalHours: computedSessionHrs > 0 ? String(Math.round(computedSessionHrs * 100) / 100) : '0.02',
      allowMultipleLogin: true
    };
    saveExtraDailySessionsForToday(empId, extraSessions);
    saveTodayAttendanceMirror(empId, extraSessions[openIdx]);
    invalidateApiReadCache('checkOut');
    return {
      success: true,
      message: 'Check-out recorded successfully!',
      data: extraSessions[openIdx]
    };
  };

  const isLocalDemoMode = !API_URL || API_URL === 'YOUR_GOOGLE_APPS_SCRIPT_URL' || API_URL.startsWith('YOUR_') || String(token).startsWith('demo-token-');

  // In local demo mode only, if there is an active extra multi-login session open today, complete it first
  if (isLocalDemoMode) {
    const extraSessions = getExtraDailySessionsForToday(empId);
    if (extraSessions.some(s => !s.checkOutTime)) {
      const completed = completeLocalExtraSessionCheckOut(null);
      if (completed) return completed;
    }
  }

  let serverVerification = null;
  if (!isLocalDemoMode) {
    if (!token) {
      return {
        success: false,
        statusCode: 401,
        errorCode: 'UNAUTHORIZED',
        message: 'Unauthorized: Please sign in first.'
      };
    }
    try {
      const res = await fetch('/api/attendance/check-out', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          empId,
          token,
          photoBase64: photoBase64 || '',
          latitude: nLat,
          longitude: nLng,
          accuracy: accuracyNum,
          timestamp: timestampVal,
          address: address || ''
        })
      });
      const ct = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
      const isJsonRes = ct.toLowerCase().includes('application/json');
      const json = isJsonRes ? await res.json().catch(() => null) : null;

      if (res && (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 413 || (res.status === 404 && json))) {
        return json || { success: false, statusCode: res.status, message: 'Check-out request rejected.' };
      }
      if (res && res.ok && json) {
        if (json.locationVerification) {
          serverVerification = json.locationVerification;
        }
        const remote = (json.remoteResult && typeof json.remoteResult === 'object') ? json.remoteResult : json;
        if (remote && remote.success) {
          const remoteRaw = remote.data || json.data || {};
          const hasServerMulti = remoteRaw.allowMultipleLogin !== undefined && remoteRaw.allowMultipleLogin !== null && String(remoteRaw.allowMultipleLogin).trim() !== '';
          const serverMultiVal = hasServerMulti
            ? (remoteRaw.allowMultipleLogin === true || String(remoteRaw.allowMultipleLogin).trim().toLowerCase() === 'true')
            : multiAllowed;
          if (hasServerMulti) {
            setUserMultiLoginPermission(empId, serverMultiVal);
          }
          const hasServerCap = remoteRaw.maxDailyLogins !== undefined && remoteRaw.maxDailyLogins !== null && String(remoteRaw.maxDailyLogins).trim() !== '';
          const serverMaxDaily = hasServerCap
            ? normalizeMaxDailyLogins(remoteRaw.maxDailyLogins)
            : getUserMaxDailyLogins(empId);
          if (hasServerCap) {
            setUserMaxDailyLogins(empId, serverMaxDaily);
          }
          const mergedData = {
            ...remoteRaw,
            empId: (remote.data && remote.data.empId) || empId,
            date: normalizeAttendanceDateKey((remote.data && remote.data.date) || getLocalTodayDateString()),
            checkOutLat: nLat,
            checkOutLng: nLng,
            checkOutAddress: (remote.data && remote.data.checkOutAddress) || address || `${nLat}, ${nLng}`,
            checkOutAccuracy: accuracyNum,
            checkOutGpsTime: (serverVerification && serverVerification.location_timestamp) || gpsTimestampIso,
            checkOutStatusLabel: serverVerification ? serverVerification.status_label : undefined,
            checkOutSource: 'browser_geolocation',
            allowMultipleLogin: serverMultiVal,
            maxDailyLogins: serverMaxDaily
          };
          saveTodayAttendanceMirror(empId, mergedData);
          invalidateApiReadCache('checkOut');
          return {
            ...remote,
            success: true,
            data: mergedData,
            locationVerification: serverVerification
          };
        }

        // Authoritative backend rejection — return cleanly without double-submitting
        const rejectMsg = String((remote && remote.message) || json.message || 'Check-out rejected by server.');
        const existingData = (remote && remote.data) || json.data || null;
        if (existingData && existingData.checkInTime) {
          saveTodayAttendanceMirror(empId, existingData);
        }
        invalidateApiReadCache('checkOut');
        return {
          ...remote,
          success: false,
          message: rejectMsg,
          data: existingData,
          locationVerification: serverVerification
        };
      }
    } catch (err) {
      console.warn('[checkOut] Route handler fallback to apiCall:', err);
    }
  }

  const directOutRes = await apiCall('checkOut', {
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

  if (directOutRes && directOutRes.data && directOutRes.data.allowMultipleLogin !== undefined) {
    setUserMultiLoginPermission(empId, directOutRes.data.allowMultipleLogin);
  }
  if (directOutRes && directOutRes.data && directOutRes.data.maxDailyLogins !== undefined && directOutRes.data.maxDailyLogins !== null && String(directOutRes.data.maxDailyLogins).trim() !== '') {
    setUserMaxDailyLogins(empId, directOutRes.data.maxDailyLogins);
  }

  if (directOutRes && directOutRes.data && directOutRes.data.checkInTime) {
    saveTodayAttendanceMirror(empId, directOutRes.data);
  }
  invalidateApiReadCache('checkOut');
  return directOutRes;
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

async function getTodayAttendance(empId, options = {}) {
  if (options && options.force) {
    invalidateApiReadCache('checkIn');
  }
  const primaryRes = await apiCall('getTodayAttendance', { empId });

  // Return authoritative auth/scope errors directly
  if (primaryRes && !primaryRes.success && (primaryRes.statusCode === 401 || primaryRes.statusCode === 403 || primaryRes.statusCode === 404)) {
    return primaryRes;
  }

  // Happy path: remote returned an active/completed record for today
  if (primaryRes && primaryRes.success && primaryRes.data && primaryRes.data.checkInTime) {
    return primaryRes;
  }

  // Resilient recovery: if remote getTodayAttendance failed (e.g., older Apps Script circular JSON bug)
  // OR returned empty during a forced refresh/state-mismatch sync, cross-check via getAttendance()
  const primaryFailed = !primaryRes || !primaryRes.success;
  const shouldCrossCheckHistory = primaryFailed || Boolean(options && options.force) || Boolean(getTodayAttendanceMirror(empId));

  if (shouldCrossCheckHistory && empId) {
    try {
      const now = new Date();
      const todayLocal = getLocalTodayDateString();
      const todayUtc = now.toISOString().split('T')[0];
      const histRes = await apiCall('getAttendance', {
        empId,
        month: now.getMonth() + 1,
        year: now.getFullYear()
      });
      if (histRes && histRes.success && histRes.data) {
        const list = Array.isArray(histRes.data)
          ? histRes.data
          : (Array.isArray(histRes.data.records) ? histRes.data.records : []);
        const empUpper = String(empId).trim().toUpperCase();
        let todayRows = list.filter(
          r => r && String(r.empId || empId).trim().toUpperCase() === empUpper && normalizeAttendanceDateKey(r.date) === todayLocal
        );
        if (todayRows.length === 0 && todayUtc !== todayLocal) {
          todayRows = list.filter(
            r => r && String(r.empId || empId).trim().toUpperCase() === empUpper && normalizeAttendanceDateKey(r.date) === todayUtc
          );
        }
        const extraSessions = getExtraDailySessionsForToday(empId);
        const merged = mergeUniqueAttendanceSessions(todayRows, extraSessions);
        if (merged.length > 0) {
          const recovered = buildTodayAttendancePayload(merged, empId);
          if (recovered) {
            saveTodayAttendanceMirror(empId, recovered);
            return { success: true, data: recovered, recoveredFromHistory: true };
          }
        }
      }
    } catch (recoverErr) {
      console.warn('[getTodayAttendance] History recovery failed:', recoverErr);
    }
  }

  // If primary failed and history recovery also failed, fall back to today's mirror if available
  if (primaryFailed) {
    const mirrored = getTodayAttendanceMirror(empId);
    if (mirrored) {
      return { success: true, data: mirrored, recoveredFromMirror: true };
    }
  }

  return primaryRes;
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

async function updateRolePermissions(roleId, permissions, dataScope) {
  const payload = { roleId, permissions };
  if (dataScope !== undefined) payload.dataScope = dataScope;
  const res = await apiCall('updateRolePermissions', payload);
  if (res && res.success && typeof syncRolePermissionsToLocal === 'function') {
    syncRolePermissionsToLocal(roleId, permissions, dataScope);
  }
  return res;
}

async function assignTeamMembers(leaderId, addMemberIds, removeMemberIds) {
  return apiCall('assignTeamMembers', {
    leaderId: leaderId || '',
    addMemberIds: Array.isArray(addMemberIds) ? addMemberIds : [],
    removeMemberIds: Array.isArray(removeMemberIds) ? removeMemberIds : []
  });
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
// Audit Trail Engine (Automatic Activity Logging & Retrieval)
// ─────────────────────────────────────────────────────────────
const AUDIT_LOGS_STORAGE_KEY = 'techy_audit_logs';
const AUDIT_LOGS_MAX_ENTRIES = 1000;

const AUDITABLE_ACTIONS = new Set([
  'login', 'logout',
  'addEmployee', 'updateEmployee', 'deleteEmployee', 'assignUserRole', 'assignTeamMembers',
  'createTask', 'updateTask', 'updateTaskStatus', 'deleteTask',
  'createRole', 'updateRole', 'updateRolePermissions', 'deleteRole',
  'addBranch', 'updateBranchStatus', 'deleteBranch',
  'addAssetCategory', 'updateAssetCategory', 'deleteAssetCategory',
  'addAsset', 'updateAsset', 'deleteAsset', 'assignAsset', 'returnAsset',
  'updateLeave', 'updateSettings'
]);

function readLocalJsonSafe(key, fallback) {
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

function resolveEmployeeLabel(empId, fallbackName) {
  if (!empId) return fallbackName || 'Unknown User';
  const emps = readLocalJsonSafe('techy_employees', []);
  const found = Array.isArray(emps)
    ? emps.find(e => String(e.id || '').toUpperCase() === String(empId).toUpperCase())
    : null;
  if (found && found.name) return found.name;
  return fallbackName || empId;
}

function getCurrentAuditActor(enrichedData) {
  const session = (typeof getSession === 'function') ? getSession() : null;
  const actorId = (session && session.userId) || (enrichedData && enrichedData.callerId) || 'SYSTEM';
  const actorName = (session && session.userName) || resolveEmployeeLabel(actorId, 'Administrator');
  const actorRole = (session && session.userRole) || (enrichedData && enrichedData.callerRole) || 'Admin';
  return { actorId, actorName, actorRole };
}

function captureAuditSnapshot(action, enrichedData) {
  if (!AUDITABLE_ACTIONS.has(action)) return null;
  try {
    const d = enrichedData || {};
    if (action === 'updateEmployee' || action === 'deleteEmployee' || action === 'assignUserRole') {
      const targetId = d.id || d.userId || d.empId;
      const emps = readLocalJsonSafe('techy_employees', []);
      return emps.find(e => String(e.id) === String(targetId)) || null;
    }
    if (action === 'updateTask' || action === 'updateTaskStatus' || action === 'deleteTask') {
      const tasks = readLocalJsonSafe('techy_tasks', []);
      return tasks.find(t => String(t.taskId) === String(d.taskId)) || null;
    }
    if (action === 'updateRole' || action === 'updateRolePermissions' || action === 'deleteRole') {
      const roles = readLocalJsonSafe('techy_roles', []);
      const clean = String(d.roleId || '').toLowerCase().replace(/[\s_-]+/g, '');
      return roles.find(r => String(r.roleId || '').toLowerCase().replace(/[\s_-]+/g, '') === clean) || null;
    }
    if (action === 'updateBranchStatus' || action === 'deleteBranch') {
      const branches = readLocalJsonSafe('techy_branches', []);
      return branches.find(b => String(b.branchId) === String(d.branchId)) || null;
    }
    if (action === 'updateAsset' || action === 'deleteAsset' || action === 'assignAsset') {
      const assets = readLocalJsonSafe('techy_assets', []);
      return assets.find(a => String(a.assetId) === String(d.assetId)) || null;
    }
    if (action === 'returnAsset') {
      const asgns = readLocalJsonSafe('techy_asset_assignments', []);
      return asgns.find(a => String(a.assignmentId) === String(d.assignmentId)) || null;
    }
    if (action === 'updateAssetCategory' || action === 'deleteAssetCategory') {
      const cats = readLocalJsonSafe('techy_asset_categories', []);
      return cats.find(c => String(c.categoryId) === String(d.categoryId)) || null;
    }
    if (action === 'updateLeave') {
      const leaves = readLocalJsonSafe('techy_leaves', []);
      const reqId = d.requestId || d.leaveId;
      return leaves.find(l => String(l.requestId || l.leaveId || l.id) === String(reqId)) || null;
    }
    if (action === 'updateSettings') {
      return readLocalJsonSafe('techy_settings', {});
    }
  } catch (_) {}
  return null;
}

function generateAuditLogId() {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `AUD-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

function normalizeAuditEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  let parsedDetails = raw.details || {};
  if (typeof parsedDetails === 'string') {
    try {
      parsedDetails = JSON.parse(parsedDetails);
    } catch (_) {
      parsedDetails = { note: parsedDetails };
    }
  }
  return {
    logId: String(raw.logId || generateAuditLogId()),
    timestamp: raw.timestamp || new Date().toISOString(),
    actorId: String(raw.actorId || 'SYSTEM'),
    actorName: String(raw.actorName || resolveEmployeeLabel(raw.actorId, 'Administrator')),
    actorRole: String(raw.actorRole || 'Admin'),
    module: String(raw.module || 'System'),
    action: String(raw.action || 'SYSTEM_EVENT'),
    actionLabel: String(raw.actionLabel || raw.action || 'Activity'),
    severity: String(raw.severity || 'info'),
    targetType: String(raw.targetType || 'Record'),
    targetId: String(raw.targetId || ''),
    targetName: String(raw.targetName || ''),
    summary: String(raw.summary || ''),
    details: parsedDetails,
    historical: Boolean(raw.historical)
  };
}

function saveLocalAuditLog(entry) {
  const normalized = normalizeAuditEntry(entry);
  if (!normalized || typeof localStorage === 'undefined') return normalized;
  try {
    const existing = readLocalJsonSafe(AUDIT_LOGS_STORAGE_KEY, []);
    const list = Array.isArray(existing) ? existing : [];
    const existsIdx = list.findIndex(item => item && item.logId === normalized.logId);
    if (existsIdx !== -1) {
      list[existsIdx] = normalized;
    } else {
      list.unshift(normalized);
    }
    localStorage.setItem(AUDIT_LOGS_STORAGE_KEY, JSON.stringify(list.slice(0, AUDIT_LOGS_MAX_ENTRIES)));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('techy_audit_updated', { detail: normalized }));
    }
  } catch (e) {
    console.warn('[AuditTrail] Could not persist audit log locally:', e);
  }
  return normalized;
}

function buildHistoricalAuditEntries(existingLogs) {
  const derived = [];
  const loggedTaskIds = new Set();
  const loggedAsgnIds = new Set();

  existingLogs.forEach(l => {
    if (l.action === 'TASK_ASSIGNED' && l.targetId) loggedTaskIds.add(String(l.targetId));
    if (l.action === 'ASSET_ASSIGNED' && l.targetId) loggedAsgnIds.add(String(l.targetId));
    if (l.details && l.details.assignmentId) loggedAsgnIds.add(String(l.details.assignmentId));
  });

  // Derive genuine historical Task assignment entries from existing Tasks data
  const tasks = readLocalJsonSafe('techy_tasks', []);
  if (Array.isArray(tasks)) {
    tasks.forEach(t => {
      if (!t || !t.taskId || loggedTaskIds.has(String(t.taskId))) return;
      const actorId = t.assignedBy || 'EMP001';
      const actorName = t.assignedByName || resolveEmployeeLabel(actorId, 'Administrator');
      const assigneeName = t.assignedToName || resolveEmployeeLabel(t.assignedTo, t.assignedTo || 'Employee');
      const rawDate = t.createdAt || t.updatedAt || new Date().toISOString().split('T')[0];
      const ts = String(rawDate).includes('T') ? rawDate : `${rawDate}T09:00:00.000Z`;
      derived.push(normalizeAuditEntry({
        logId: `AUD-HIST-TASK-${t.taskId}`,
        timestamp: ts,
        actorId,
        actorName,
        actorRole: actorId === 'EMP001' ? 'Super Admin' : 'Supervisor',
        module: 'Tasks',
        action: 'TASK_ASSIGNED',
        actionLabel: 'Assigned Task',
        severity: 'success',
        targetType: 'Task',
        targetId: t.taskId,
        targetName: t.title || t.taskId,
        summary: `Assigned task "${t.title || t.taskId}" to ${assigneeName} (${t.assignedTo || '—'})${t.priority ? ` · Priority: ${String(t.priority).toUpperCase()}` : ''}`,
        details: {
          taskId: t.taskId,
          title: t.title || '',
          assignedTo: t.assignedTo || '',
          assignedToName: assigneeName,
          department: t.department || 'General',
          priority: t.priority || 'medium',
          dueDate: t.dueDate || '',
          status: t.status || 'pending'
        },
        historical: true
      }));
    });
  }

  // Derive genuine historical Asset assignment entries from existing AssetAssignments data
  const asgns = readLocalJsonSafe('techy_asset_assignments', []);
  if (Array.isArray(asgns)) {
    asgns.forEach(a => {
      if (!a || !a.assignmentId || loggedAsgnIds.has(String(a.assignmentId))) return;
      const actorId = a.assignedBy || 'EMP001';
      const actorName = resolveEmployeeLabel(actorId, 'Administrator');
      const empName = a.employeeName || resolveEmployeeLabel(a.employeeId, a.employeeId || 'Employee');
      const rawDate = a.assignedDate || new Date().toISOString().split('T')[0];
      const ts = String(rawDate).includes('T') ? rawDate : `${rawDate}T09:00:00.000Z`;
      derived.push(normalizeAuditEntry({
        logId: `AUD-HIST-ASGN-${a.assignmentId}`,
        timestamp: ts,
        actorId,
        actorName,
        actorRole: actorId === 'EMP001' ? 'Super Admin' : 'Admin',
        module: 'Assets',
        action: 'ASSET_ASSIGNED',
        actionLabel: 'Assigned Asset',
        severity: 'success',
        targetType: 'Asset',
        targetId: a.assetId || a.assignmentId,
        targetName: a.assetName || a.assetId || 'Asset',
        summary: `Assigned asset "${a.assetName || a.assetId}" to ${empName} (${a.employeeId || '—'})`,
        details: {
          assignmentId: a.assignmentId,
          assetId: a.assetId || '',
          assetName: a.assetName || '',
          employeeId: a.employeeId || '',
          employeeName: empName,
          assignedDate: a.assignedDate || '',
          status: a.status || 'active'
        },
        historical: true
      }));
    });
  }

  return derived.filter(Boolean);
}

function mergeAndNormalizeAuditLogs(remoteLogs) {
  const localLogs = readLocalJsonSafe(AUDIT_LOGS_STORAGE_KEY, []);
  const byId = new Map();

  if (Array.isArray(remoteLogs)) {
    remoteLogs.forEach(item => {
      const n = normalizeAuditEntry(item);
      if (n) byId.set(n.logId, n);
    });
  }

  if (Array.isArray(localLogs)) {
    localLogs.forEach(item => {
      const n = normalizeAuditEntry(item);
      if (n && !byId.has(n.logId)) {
        byId.set(n.logId, n);
      }
    });
  }

  const persistedLogs = Array.from(byId.values());
  if (typeof localStorage !== 'undefined' && Array.isArray(remoteLogs) && remoteLogs.length > 0) {
    try {
      const sortedPersisted = [...persistedLogs].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      localStorage.setItem(AUDIT_LOGS_STORAGE_KEY, JSON.stringify(sortedPersisted.slice(0, AUDIT_LOGS_MAX_ENTRIES)));
    } catch (_) {}
  }

  const historical = buildHistoricalAuditEntries(persistedLogs);
  historical.forEach(h => {
    if (h && !byId.has(h.logId)) {
      byId.set(h.logId, h);
    }
  });

  return Array.from(byId.values()).sort((a, b) => {
    const ta = new Date(a.timestamp).getTime() || 0;
    const tb = new Date(b.timestamp).getTime() || 0;
    return tb - ta;
  });
}

function buildAuditEventsForAction(action, d, result, prev) {
  const actor = getCurrentAuditActor(d);
  const now = new Date().toISOString();
  const base = {
    timestamp: now,
    actorId: actor.actorId,
    actorName: actor.actorName,
    actorRole: actor.actorRole
  };

  switch (action) {
    case 'login': {
      const u = (result && result.data) || {};
      const uid = u.id || actor.actorId || 'USER';
      const uName = u.name || uid;
      const uRole = u.role || 'trainee';
      return [{
        logId: u.auditLogId || generateAuditLogId(),
        timestamp: now,
        actorId: uid,
        actorName: uName,
        actorRole: uRole,
        module: 'Authentication',
        action: 'USER_LOGIN',
        actionLabel: 'User Logged In',
        severity: 'success',
        targetType: 'Session',
        targetId: uid,
        targetName: uName,
        summary: `${uName} (${uid}) logged in (${uRole}).`,
        details: { userId: uid, email: u.email || d.email || '', role: uRole, department: u.department || '' }
      }];
    }

    case 'logout': {
      const outData = (result && result.data) || {};
      const uid = outData.userId || actor.actorId || 'USER';
      const uName = outData.userName || actor.actorName || uid;
      const uRole = outData.userRole || actor.actorRole || 'trainee';
      return [{
        logId: outData.auditLogId || generateAuditLogId(),
        timestamp: now,
        actorId: uid,
        actorName: uName,
        actorRole: uRole,
        module: 'Authentication',
        action: 'USER_LOGOUT',
        actionLabel: 'User Logged Out',
        severity: 'info',
        targetType: 'Session',
        targetId: uid,
        targetName: uName,
        summary: `${uName} (${uid}) logged out (${uRole}).`,
        details: { userId: uid, role: uRole }
      }];
    }

    case 'addEmployee': {
      const created = (result && result.data) || d || {};
      const targetId = created.id || d.id || '';
      const targetName = created.name || d.name || targetId || 'New User';
      const role = created.role || d.role || 'trainee';
      const dept = created.department || d.department || 'General';
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Users',
        action: 'USER_CREATED',
        actionLabel: 'Created User',
        severity: 'success',
        targetType: 'User',
        targetId,
        targetName,
        summary: `Created user ${targetName}${targetId ? ` (${targetId})` : ''} with role ${role} in ${dept}`,
        details: { userId: targetId, name: targetName, email: created.email || d.email || '', role, department: dept, branch: d.branch || created.branch || '', workMode: d.workMode || created.workMode || 'onsite' }
      }];
    }

    case 'updateEmployee': {
      const targetId = d.id || (prev && prev.id) || '';
      const targetName = d.name || (prev && prev.name) || resolveEmployeeLabel(targetId, targetId);
      const prevStatus = String((prev && prev.status) || '').toLowerCase();
      const nextStatus = d.status !== undefined ? String(d.status).toLowerCase() : '';
      const isDeactivating = nextStatus && ['inactive', 'deactivated', 'suspended'].includes(nextStatus) && prevStatus !== nextStatus;
      const isActivating = nextStatus === 'active' && prevStatus && prevStatus !== 'active';

      if (isDeactivating) {
        return [{
          ...base,
          logId: generateAuditLogId(),
          module: 'Users',
          action: 'USER_DEACTIVATED',
          actionLabel: 'Deactivated User',
          severity: 'warning',
          targetType: 'User',
          targetId,
          targetName,
          summary: `Deactivated user ${targetName}${targetId ? ` (${targetId})` : ''}`,
          details: { userId: targetId, name: targetName, previousStatus: prevStatus || 'active', newStatus: nextStatus, department: (prev && prev.department) || d.department || '' }
        }];
      }
      if (isActivating) {
        return [{
          ...base,
          logId: generateAuditLogId(),
          module: 'Users',
          action: 'USER_ACTIVATED',
          actionLabel: 'Activated User',
          severity: 'success',
          targetType: 'User',
          targetId,
          targetName,
          summary: `Reactivated user ${targetName}${targetId ? ` (${targetId})` : ''}`,
          details: { userId: targetId, name: targetName, previousStatus: prevStatus, newStatus: 'active', department: (prev && prev.department) || d.department || '' }
        }];
      }

      const ignoredKeys = new Set(['id', 'callerId', 'callerRole', 'password', 'token']);
      const changedFields = Object.keys(d || {}).filter(k => !ignoredKeys.has(k) && d[k] !== undefined);
      const fieldText = changedFields.length > 0 ? ` (${changedFields.slice(0, 4).join(', ')})` : '';
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Users',
        action: 'USER_UPDATED',
        actionLabel: 'Updated User',
        severity: 'info',
        targetType: 'User',
        targetId,
        targetName,
        summary: `Updated profile details for ${targetName}${targetId ? ` (${targetId})` : ''}${fieldText}`,
        details: {
          userId: targetId,
          name: targetName,
          changedFields,
          previousRole: prev && prev.role ? prev.role : undefined,
          newRole: d.role || undefined,
          department: d.department || (prev && prev.department) || ''
        }
      }];
    }

    case 'deleteEmployee': {
      const targetId = d.id || (prev && prev.id) || '';
      const targetName = (prev && prev.name) || resolveEmployeeLabel(targetId, targetId);
      const role = (prev && prev.role) || '';
      const dept = (prev && prev.department) || '';
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Users',
        action: 'USER_DELETED',
        actionLabel: 'Deleted User',
        severity: 'danger',
        targetType: 'User',
        targetId,
        targetName,
        summary: `Permanently deleted user ${targetName}${targetId ? ` (${targetId})` : ''}${role ? ` · Role: ${role}` : ''}`,
        details: { userId: targetId, name: targetName, email: (prev && prev.email) || '', role, department: dept }
      }];
    }

    case 'assignUserRole': {
      const targetId = d.userId || '';
      const targetName = (prev && prev.name) || resolveEmployeeLabel(targetId, targetId);
      const prevRole = (prev && prev.role) || 'unknown';
      const nextRole = d.roleId || '';
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Roles',
        action: 'ROLE_ASSIGNED',
        actionLabel: 'Changed User Role',
        severity: 'info',
        targetType: 'User',
        targetId,
        targetName,
        summary: `Changed role of ${targetName}${targetId ? ` (${targetId})` : ''} from ${prevRole} to ${nextRole}`,
        details: { userId: targetId, name: targetName, previousRole: prevRole, newRole: nextRole }
      }];
    }

    case 'assignTeamMembers': {
      const leaderId = d.leaderId || '';
      const leaderName = leaderId ? resolveEmployeeLabel(leaderId, leaderId) : 'Unassigned';
      const addIds = Array.isArray(d.addMemberIds) ? d.addMemberIds : [];
      const removeIds = Array.isArray(d.removeMemberIds) ? d.removeMemberIds : [];
      const parts = [];
      if (addIds.length > 0) parts.push(`assigned ${addIds.length} member${addIds.length === 1 ? '' : 's'}`);
      if (removeIds.length > 0) parts.push(`removed ${removeIds.length} member${removeIds.length === 1 ? '' : 's'}`);
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Users',
        action: 'TEAM_UPDATED',
        actionLabel: 'Updated Team Roster',
        severity: 'info',
        targetType: 'Team',
        targetId: leaderId || 'UNASSIGNED',
        targetName: leaderName,
        summary: `Updated team for ${leaderName}${leaderId ? ` (${leaderId})` : ''}: ${parts.join(' and ') || 'roster updated'}`,
        details: {
          leaderId,
          leaderName,
          addedMembers: addIds.map(id => `${resolveEmployeeLabel(id, id)} (${id})`),
          removedMembers: removeIds.map(id => `${resolveEmployeeLabel(id, id)} (${id})`)
        }
      }];
    }

    case 'createTask': {
      const createdList = Array.isArray(result && result.data)
        ? result.data
        : [(result && result.data) || d];
      return createdList.map(t => {
        const taskId = (t && t.taskId) || d.taskId || '';
        const title = (t && t.title) || d.title || 'Untitled Task';
        const empId = (t && t.assignedTo) || (Array.isArray(d.assignedTo) ? d.assignedTo[0] : d.assignedTo) || '';
        const empName = (t && t.assignedToName) || resolveEmployeeLabel(empId, empId || 'Employee');
        const priority = String((t && t.priority) || d.priority || 'medium').toUpperCase();
        const dueDate = (t && t.dueDate) || d.dueDate || '';
        return {
          ...base,
          logId: generateAuditLogId(),
          module: 'Tasks',
          action: 'TASK_ASSIGNED',
          actionLabel: 'Assigned Task',
          severity: 'success',
          targetType: 'Task',
          targetId: taskId,
          targetName: title,
          summary: `Assigned task "${title}"${taskId ? ` (${taskId})` : ''} to ${empName}${empId ? ` (${empId})` : ''} · Priority: ${priority}${dueDate ? ` · Due: ${dueDate}` : ''}`,
          details: { taskId, title, assignedTo: empId, assignedToName: empName, department: (t && t.department) || d.department || 'General', priority, dueDate }
        };
      });
    }

    case 'updateTask': {
      const taskId = d.taskId || (prev && prev.taskId) || '';
      const title = d.title || (prev && prev.title) || taskId;
      const empId = d.assignedTo || (prev && prev.assignedTo) || '';
      const empName = resolveEmployeeLabel(empId, (prev && prev.assignedToName) || empId);
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Tasks',
        action: 'TASK_UPDATED',
        actionLabel: 'Updated Task',
        severity: 'info',
        targetType: 'Task',
        targetId: taskId,
        targetName: title,
        summary: `Updated task "${title}"${taskId ? ` (${taskId})` : ''}${empName ? ` assigned to ${empName}` : ''}`,
        details: { taskId, title, assignedTo: empId, assignedToName: empName, priority: d.priority || (prev && prev.priority) || '', dueDate: d.dueDate || (prev && prev.dueDate) || '' }
      }];
    }

    case 'updateTaskStatus': {
      const taskId = d.taskId || (prev && prev.taskId) || '';
      const title = (prev && prev.title) || taskId;
      const status = d.status || (prev && prev.status) || 'updated';
      const progress = d.progress !== undefined ? `${d.progress}%` : '';
      const replyNote = d.adminReply ? ` · Reply: "${d.adminReply}"` : '';
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Tasks',
        action: 'TASK_STATUS_UPDATED',
        actionLabel: 'Updated Task Status',
        severity: status === 'completed' ? 'success' : 'info',
        targetType: 'Task',
        targetId: taskId,
        targetName: title,
        summary: `Updated task "${title}" (${taskId}) to ${String(status).replace('_', ' ')}${progress ? ` (${progress})` : ''}${replyNote}`,
        details: { taskId, title, previousStatus: prev && prev.status, newStatus: status, progress: d.progress, completionNotes: d.completionNotes || '', adminReply: d.adminReply || '' }
      }];
    }

    case 'deleteTask': {
      const taskId = d.taskId || (prev && prev.taskId) || '';
      const title = (prev && prev.title) || taskId;
      const empId = (prev && prev.assignedTo) || '';
      const empName = (prev && prev.assignedToName) || resolveEmployeeLabel(empId, empId);
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Tasks',
        action: 'TASK_DELETED',
        actionLabel: 'Deleted Task',
        severity: 'danger',
        targetType: 'Task',
        targetId: taskId,
        targetName: title,
        summary: `Deleted task "${title}" (${taskId})${empName ? ` previously assigned to ${empName}` : ''}`,
        details: { taskId, title, assignedTo: empId, assignedToName: empName, department: (prev && prev.department) || '' }
      }];
    }

    case 'createRole': {
      const roleId = d.roleId || (result && result.data && result.data.roleId) || '';
      const roleName = d.roleName || roleId;
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Roles',
        action: 'ROLE_CREATED',
        actionLabel: 'Created Role',
        severity: 'success',
        targetType: 'Role',
        targetId: roleId,
        targetName: roleName,
        summary: `Created role "${roleName}" (Tier ${d.hierarchy || '—'})`,
        details: { roleId, roleName, hierarchy: d.hierarchy, permissions: d.permissions || [] }
      }];
    }

    case 'updateRole': {
      const roleId = d.roleId || (prev && prev.roleId) || '';
      const roleName = d.roleName || (prev && prev.roleName) || roleId;
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Roles',
        action: 'ROLE_UPDATED',
        actionLabel: 'Updated Role',
        severity: 'info',
        targetType: 'Role',
        targetId: roleId,
        targetName: roleName,
        summary: `Updated role "${roleName}" configuration`,
        details: { roleId, roleName, hierarchy: d.hierarchy }
      }];
    }

    case 'updateRolePermissions': {
      const roleId = d.roleId || '';
      const roleName = (prev && prev.roleName) || roleId;
      const perms = Array.isArray(d.permissions) ? d.permissions : [];
      const scopeSuffix = d.dataScope ? ` · Scope: ${d.dataScope === 'team' ? 'Assigned Team Only' : 'Company-Wide'}` : '';
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Roles',
        action: 'ROLE_PERMISSIONS_UPDATED',
        actionLabel: 'Updated Permissions',
        severity: 'warning',
        targetType: 'Role',
        targetId: roleId,
        targetName: roleName,
        summary: `Updated permissions for role "${roleName}" (${perms.length} active modules)${scopeSuffix}`,
        details: { roleId, roleName, previousPermissions: (prev && prev.permissions) || [], newPermissions: perms, dataScope: d.dataScope || (prev && prev.dataScope) || 'all' }
      }];
    }

    case 'deleteRole': {
      const roleId = d.roleId || '';
      const roleName = (prev && prev.roleName) || roleId;
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Roles',
        action: 'ROLE_DELETED',
        actionLabel: 'Deleted Role',
        severity: 'danger',
        targetType: 'Role',
        targetId: roleId,
        targetName: roleName,
        summary: `Deleted role "${roleName}" (${roleId})`,
        details: { roleId, roleName }
      }];
    }

    case 'addBranch': {
      const created = (result && result.data) || d || {};
      const branchId = created.branchId || d.branchId || '';
      const branchName = created.branchName || d.branchName || branchId;
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Branches',
        action: 'BRANCH_CREATED',
        actionLabel: 'Created Branch',
        severity: 'success',
        targetType: 'Branch',
        targetId: branchId,
        targetName: branchName,
        summary: `Created branch "${branchName}"${created.branchCode || d.branchCode ? ` (${created.branchCode || d.branchCode})` : ''}`,
        details: { branchId, branchName, branchCode: created.branchCode || d.branchCode || '' }
      }];
    }

    case 'updateBranchStatus': {
      const branchId = d.branchId || '';
      const branchName = (prev && prev.branchName) || branchId;
      const isDeact = String(d.status || '').toLowerCase() !== 'active';
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Branches',
        action: 'BRANCH_STATUS_UPDATED',
        actionLabel: isDeact ? 'Deactivated Branch' : 'Activated Branch',
        severity: isDeact ? 'warning' : 'success',
        targetType: 'Branch',
        targetId: branchId,
        targetName: branchName,
        summary: `${isDeact ? 'Deactivated' : 'Activated'} branch "${branchName}" (${branchId})`,
        details: { branchId, branchName, previousStatus: prev && prev.status, newStatus: d.status }
      }];
    }

    case 'deleteBranch': {
      const branchId = d.branchId || '';
      const branchName = (prev && prev.branchName) || branchId;
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Branches',
        action: 'BRANCH_DELETED',
        actionLabel: 'Deleted Branch',
        severity: 'danger',
        targetType: 'Branch',
        targetId: branchId,
        targetName: branchName,
        summary: `Deleted branch "${branchName}" (${branchId})`,
        details: { branchId, branchName }
      }];
    }

    case 'addAsset': {
      const created = (result && result.data) || d || {};
      const assetId = created.assetId || d.assetId || '';
      const assetName = created.name || d.name || assetId;
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Assets',
        action: 'ASSET_ADDED',
        actionLabel: 'Added Asset',
        severity: 'success',
        targetType: 'Asset',
        targetId: assetId,
        targetName: assetName,
        summary: `Added asset "${assetName}" (${assetId})${d.category ? ` in ${d.category}` : ''}`,
        details: { assetId, name: assetName, category: d.category || '', serialNumber: d.serialNumber || '' }
      }];
    }

    case 'updateAsset': {
      const assetId = d.assetId || '';
      const assetName = d.name || (prev && prev.name) || assetId;
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Assets',
        action: 'ASSET_UPDATED',
        actionLabel: 'Updated Asset',
        severity: 'info',
        targetType: 'Asset',
        targetId: assetId,
        targetName: assetName,
        summary: `Updated asset "${assetName}" (${assetId})`,
        details: { assetId, name: assetName, status: d.status || (prev && prev.status) || '' }
      }];
    }

    case 'deleteAsset': {
      const assetId = d.assetId || '';
      const assetName = (prev && prev.name) || assetId;
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Assets',
        action: 'ASSET_DELETED',
        actionLabel: 'Deleted Asset',
        severity: 'danger',
        targetType: 'Asset',
        targetId: assetId,
        targetName: assetName,
        summary: `Deleted asset "${assetName}" (${assetId})`,
        details: { assetId, name: assetName, serialNumber: (prev && prev.serialNumber) || '' }
      }];
    }

    case 'assignAsset': {
      const assetId = d.assetId || '';
      const assetName = d.assetName || (prev && prev.name) || assetId;
      const empId = d.employeeId || '';
      const empName = d.employeeName || resolveEmployeeLabel(empId, empId);
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Assets',
        action: 'ASSET_ASSIGNED',
        actionLabel: 'Assigned Asset',
        severity: 'success',
        targetType: 'Asset',
        targetId: assetId,
        targetName: assetName,
        summary: `Assigned asset "${assetName}" (${assetId}) to ${empName}${empId ? ` (${empId})` : ''}`,
        details: { assignmentId: d.assignmentId || '', assetId, assetName, employeeId: empId, employeeName: empName, assignedDate: d.assignedDate || '' }
      }];
    }

    case 'returnAsset': {
      const assetId = d.assetId || (prev && prev.assetId) || '';
      const assetName = (prev && prev.assetName) || assetId;
      const empName = (prev && prev.employeeName) || resolveEmployeeLabel(prev && prev.employeeId, '');
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Assets',
        action: 'ASSET_RETURNED',
        actionLabel: 'Returned Asset',
        severity: 'warning',
        targetType: 'Asset',
        targetId: assetId,
        targetName: assetName,
        summary: `Marked asset "${assetName}" (${assetId}) as returned${empName ? ` from ${empName}` : ''}`,
        details: { assignmentId: d.assignmentId || '', assetId, assetName, employeeName: empName, returnDate: d.returnDate || '' }
      }];
    }

    case 'addAssetCategory':
    case 'updateAssetCategory':
    case 'deleteAssetCategory': {
      const catId = d.categoryId || (result && result.data && result.data.categoryId) || '';
      const catName = d.name || (prev && prev.name) || catId;
      const verb = action === 'addAssetCategory' ? 'Created' : (action === 'deleteAssetCategory' ? 'Deleted' : 'Updated');
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Assets',
        action: action === 'addAssetCategory' ? 'ASSET_CATEGORY_CREATED' : (action === 'deleteAssetCategory' ? 'ASSET_CATEGORY_DELETED' : 'ASSET_CATEGORY_UPDATED'),
        actionLabel: `${verb} Asset Category`,
        severity: action === 'deleteAssetCategory' ? 'danger' : (action === 'addAssetCategory' ? 'success' : 'info'),
        targetType: 'Asset Category',
        targetId: catId,
        targetName: catName,
        summary: `${verb} asset category "${catName}"`,
        details: { categoryId: catId, name: catName }
      }];
    }

    case 'updateLeave': {
      const reqId = d.requestId || d.leaveId || '';
      const empName = (prev && (prev.employeeName || prev.name)) || resolveEmployeeLabel(prev && prev.empId, reqId);
      const status = String(d.status || '').toLowerCase();
      const isApproved = status === 'approved';
      const isRejected = status === 'rejected';
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Leaves',
        action: isApproved ? 'LEAVE_APPROVED' : (isRejected ? 'LEAVE_REJECTED' : 'LEAVE_UPDATED'),
        actionLabel: isApproved ? 'Approved Leave' : (isRejected ? 'Rejected Leave' : 'Updated Leave'),
        severity: isApproved ? 'success' : (isRejected ? 'warning' : 'info'),
        targetType: 'Leave Request',
        targetId: reqId,
        targetName: empName,
        summary: `${isApproved ? 'Approved' : (isRejected ? 'Rejected' : 'Updated')} leave request (${reqId}) for ${empName}${d.notes ? ` · Note: "${d.notes}"` : ''}`,
        details: { requestId: reqId, employeeName: empName, leaveDate: (prev && prev.date) || '', status: d.status, notes: d.notes || '' }
      }];
    }

    case 'updateSettings': {
      const changedKeys = Object.keys(d || {}).filter(k => !['callerId', 'callerRole', 'token'].includes(k));
      return [{
        ...base,
        logId: generateAuditLogId(),
        module: 'Settings',
        action: 'SETTINGS_UPDATED',
        actionLabel: 'Updated Settings',
        severity: 'warning',
        targetType: 'Settings',
        targetId: 'SYSTEM_SETTINGS',
        targetName: 'Company Settings',
        summary: `Updated company/system settings${changedKeys.length ? ` (${changedKeys.slice(0, 4).join(', ')})` : ''}`,
        details: { changedKeys }
      }];
    }

    default:
      return [];
  }
}

function sendRemoteAuditLogAsync(entry, overrideToken) {
  try {
    const session = (typeof getSession === 'function') ? getSession() : null;
    const token = overrideToken ||
      (session && session.userToken) ||
      (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('userToken')) ||
      (typeof localStorage !== 'undefined' && localStorage.getItem('userToken')) || '';
    if (!token || String(token).startsWith('demo-token-')) return;
    if (!API_URL || API_URL === 'YOUR_GOOGLE_APPS_SCRIPT_URL' || API_URL.startsWith('YOUR_')) return;

    const directUrl = getActiveDirectUrl();
    const useDirectOverride = (typeof localStorage !== 'undefined' && localStorage.getItem('techy_backend_mode') === 'direct' && directUrl);
    const targetUrl = useDirectOverride ? directUrl : API_URL;
    const isSameOriginProxy = typeof targetUrl === 'string' && targetUrl.startsWith('/');

    fetch(targetUrl, {
      method: 'POST',
      ...(isSameOriginProxy ? {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      } : {}),
      body: JSON.stringify({
        action: 'logAuditEvent',
        token,
        data: entry,
        ...entry
      })
    }).catch(() => {});
  } catch (_) {}
}

function recordAuditForMutation(action, enrichedData, result, prevSnapshot, shouldSyncRemote) {
  if (!AUDITABLE_ACTIONS.has(action)) return;
  try {
    const alreadyLoggedOnServer = Boolean(result && result.data && result.data.auditLogId);
    const overrideToken = (action === 'login' && result && result.data && result.data.token) ? result.data.token : undefined;
    const events = buildAuditEventsForAction(action, enrichedData, result, prevSnapshot);
    events.forEach(ev => {
      const saved = saveLocalAuditLog(ev);
      if (shouldSyncRemote && !alreadyLoggedOnServer && saved) {
        sendRemoteAuditLogAsync(saved, overrideToken);
      }
    });
  } catch (e) {
    console.warn('[AuditTrail] Error recording audit event:', e);
  }
}

function recordManualAuditEvent(eventPartial) {
  const actor = getCurrentAuditActor({});
  const entry = saveLocalAuditLog({
    logId: generateAuditLogId(),
    timestamp: new Date().toISOString(),
    actorId: actor.actorId,
    actorName: actor.actorName,
    actorRole: actor.actorRole,
    ...eventPartial
  });
  if (entry) sendRemoteAuditLogAsync(entry);
  return entry;
}

async function getAuditLogs(filters = {}) {
  return apiCall('getAuditLogs', filters || {});
}

async function logAuditEvent(entry) {
  const saved = saveLocalAuditLog(entry);
  sendRemoteAuditLogAsync(saved);
  return { success: true, data: saved };
}

async function getRateLimitAlerts(includeResolved = false) {
  return apiCall('getRateLimitAlerts', { includeResolved: Boolean(includeResolved) });
}

async function unlockRateLimit(formKey, subjectKey, extra = {}) {
  const altSubjectKey = extra && extra.altSubjectKey ? String(extra.altSubjectKey).trim() : '';
  const payload = { formKey, subjectKey, ...(altSubjectKey ? { altSubjectKey } : {}) };
  const res = await apiCall('unlockRateLimit', payload);
  if (res && res.success) {
    const forms = formKey === 'all' ? Object.keys(CLIENT_FORM_RATE_LABELS) : [formKey];
    forms.forEach((fk) => {
      clearClientFormRateLimitLock(fk, subjectKey);
      if (altSubjectKey) clearClientFormRateLimitLock(fk, altSubjectKey);
    });
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('techy_rate_alerts_updated'));
    }
  }
  return res;
}

async function dismissRateLimitAlert(alertId, formKey, subjectKey) {
  return apiCall('dismissRateLimitAlert', { alertId, formKey, subjectKey });
}

async function checkFormRateLimitStatus(formKey, subjectKey) {
  return apiCall('checkFormRateLimitStatus', { formKey, subjectKey });
}

async function syncFormRateLimitLock(formKey, subjectKey, formOrContainer, submitBtn) {
  const saved = getClientFormRateLimitLock(formKey, subjectKey);
  if (!saved) return { locked: false };
  try {
    const res = await checkFormRateLimitStatus(formKey, subjectKey);
    if (res && res.success && res.data) {
      const unlockedByServer = !res.data.locked || Number(res.data.unlockVersion || 0) > Number(saved.unlockVersion || 0);
      if (unlockedByServer) {
        clearClientFormRateLimitLock(formKey, subjectKey);
        if (formOrContainer) {
          clearFormRateLimitBanner(formOrContainer, submitBtn);
        }
        return { locked: false, unlocked: true, unlockVersion: res.data.unlockVersion || 0 };
      }
    }
  } catch (_) {}
  return { locked: true, lock: saved };
}

if (typeof window !== 'undefined') {
  window.getRateLimitAlerts = getRateLimitAlerts;
  window.unlockRateLimit = unlockRateLimit;
  window.dismissRateLimitAlert = dismissRateLimitAlert;
  window.checkFormRateLimitStatus = checkFormRateLimitStatus;
  window.syncFormRateLimitLock = syncFormRateLimitLock;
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
  if (!token) {
    return { success: false, statusCode: 401, message: 'Unauthorized: Please sign in first.' };
  }
  try {
    const res = await fetch(getBackendConfigEndpoint(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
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
    if (res.status === 401 || res.status === 403) {
      return await res.json();
    }
  } catch (_) {}

  // Static / Vercel fallback mode
  const activeUrl = getActiveDirectUrl();
  const norm = normalizeAppsScriptUrl(activeUrl);
  const defNorm = normalizeAppsScriptUrl(DEFAULT_APPS_SCRIPT_URL);
  let history = [];
  try {
    const parsedHistory = JSON.parse(localStorage.getItem('techy_backend_history') || '[]');
    if (Array.isArray(parsedHistory)) history = parsedHistory;
  } catch (_) {}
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
      if (!token) {
        return { success: false, statusCode: 401, message: 'Unauthorized: Please sign in first.' };
      }
      const res = await fetch(getBackendConfigEndpoint(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ action: 'test', url: norm.url, token, empId })
      });
      if (res.ok || res.status === 400 || res.status === 401 || res.status === 403) {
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
  if (!token) {
    return { success: false, statusCode: 401, message: 'Unauthorized: Please sign in first.' };
  }
  let serverHandled = false;
  try {
    const res = await fetch(getBackendConfigEndpoint(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ action: 'save', url: norm.url, label, force, token, empId })
    });
    if (res.ok) {
      const json = await res.json();
      serverHandled = true;
      // Clear static override when running on server.py proxy so proxy controls routing
      localStorage.removeItem('techy_backend_mode');
      localStorage.removeItem('techy_custom_backend_url');
      if (json && json.success) {
        recordManualAuditEvent({
          module: 'Backend',
          action: 'BACKEND_UPDATED',
          actionLabel: 'Switched Backend',
          severity: 'warning',
          targetType: 'Backend',
          targetId: norm.deploymentId || 'BACKEND_API',
          targetName: label || 'Google Apps Script Deployment',
          summary: `Switched backend API deployment to "${label || norm.deploymentId || 'Custom URL'}"`,
          details: { label: label || '', deploymentId: norm.deploymentId || '', url: norm.url }
        });
      }
      return json;
    }
    if (res.status === 400 || res.status === 401 || res.status === 403) {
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

    recordManualAuditEvent({
      module: 'Backend',
      action: 'BACKEND_UPDATED',
      actionLabel: 'Switched Backend',
      severity: 'warning',
      targetType: 'Backend',
      targetId: norm.deploymentId || 'BACKEND_API',
      targetName: label || 'Google Apps Script Deployment',
      summary: `Switched backend API deployment to "${label || norm.deploymentId || 'Custom URL'}"`,
      details: { label: label || '', deploymentId: norm.deploymentId || '', url: norm.url }
    });

    return {
      success: true,
      message: 'Backend switched successfully! Active API updated to new deployment.',
      data: { activeUrl: norm.url, isCustom: norm.url !== DEFAULT_APPS_SCRIPT_URL }
    };
  }
}

async function resetBackendConfigRemote() {
  const { token, empId } = getAuthInfoForConfig();
  if (!token) {
    return { success: false, statusCode: 401, message: 'Unauthorized: Please sign in first.' };
  }
  try {
    const res = await fetch(getBackendConfigEndpoint(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ action: 'reset', token, empId })
    });
    if (res.ok) {
      const json = await res.json();
      localStorage.removeItem('techy_backend_mode');
      localStorage.removeItem('techy_custom_backend_url');
      if (json && json.success) {
        recordManualAuditEvent({
          module: 'Backend',
          action: 'BACKEND_UPDATED',
          actionLabel: 'Reset Backend',
          severity: 'warning',
          targetType: 'Backend',
          targetId: 'BACKEND_API',
          targetName: 'Default Built-in Backend',
          summary: 'Restored backend API deployment to default built-in configuration',
          details: { action: 'reset' }
        });
      }
      return json;
    }
    if (res.status === 401 || res.status === 403) {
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

  recordManualAuditEvent({
    module: 'Backend',
    action: 'BACKEND_UPDATED',
    actionLabel: 'Reset Backend',
    severity: 'warning',
    targetType: 'Backend',
    targetId: 'BACKEND_API',
    targetName: 'Default Built-in Backend',
    summary: 'Restored backend API deployment to default built-in configuration',
    details: { action: 'reset' }
  });

  return {
    success: true,
    message: 'Backend restored to default built-in deployment.',
    data: { activeUrl: DEFAULT_APPS_SCRIPT_URL, isCustom: false }
  };
}

// ─────────────────────────────────────────────────────────────
// Company Calendar API Wrappers & Synchronous Schedule Helpers
// ─────────────────────────────────────────────────────────────

function getCachedCalendarEvents() {
  try {
    const raw = JSON.parse(localStorage.getItem('techy_calendar_events') || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch (_) {
    return [];
  }
}

function getCachedCalendarConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem('techy_calendar_config') || 'null');
    if (raw && Array.isArray(raw.defaultWeekendDays)) return raw;
  } catch (_) {}
  return { defaultWeekendDays: [0, 6] };
}

function getCalendarDayMap(eventsOverride) {
  const list = Array.isArray(eventsOverride) ? eventsOverride : getCachedCalendarEvents();
  const map = {};
  list.forEach(ev => {
    if (ev && ev.date) {
      map[String(ev.date).slice(0, 10)] = ev;
    }
  });
  return map;
}

/**
 * Determine whether a YYYY-MM-DD date is a required company working day.
 * - Marked 'holiday' => NOT a working day (excluded from absences)
 * - Marked 'working' or 'half_day' => IS a working day (even on a weekend!)
 * - Marked 'event' => follows default weekday/weekend rule
 * - Unmarked => working day if day-of-week is not in defaultWeekendDays
 */
function isCompanyWorkingDay(dateStr, dayMapOverride, configOverride) {
  const clean = String(dateStr || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return true;
  const map = dayMapOverride || getCalendarDayMap();
  const mark = map[clean];
  if (mark) {
    const t = String(mark.type || '').toLowerCase();
    if (t === 'holiday') return false;
    if (t === 'working' || t === 'half_day') return true;
  }
  const cfg = configOverride || getCachedCalendarConfig();
  const weekendDays = Array.isArray(cfg.defaultWeekendDays) ? cfg.defaultWeekendDays : [0, 6];
  const parts = clean.split('-').map(Number);
  const dow = new Date(parts[0], parts[1] - 1, parts[2]).getDay();
  return !weekendDays.includes(dow);
}

/**
 * Compute working-day & holiday counts for a given year and 1-based month.
 * Optionally pass `upToDate` (Date) to also compute elapsed working days strictly before today (or <= today).
 */
function getCalendarWorkingDayMetrics(year, month, upToDate, inclusiveUpTo = false) {
  const map = getCalendarDayMap();
  const cfg = getCachedCalendarConfig();
  const daysInMonth = new Date(year, month, 0).getDate();
  let totalWorkingDays = 0;
  let elapsedWorkingDays = 0;
  let holidayCount = 0;
  let workingOverrideCount = 0;
  let halfDayCount = 0;
  let eventCount = 0;
  const weekendDays = Array.isArray(cfg.defaultWeekendDays) ? cfg.defaultWeekendDays : [0, 6];

  const cutoff = upToDate ? new Date(upToDate.getFullYear(), upToDate.getMonth(), upToDate.getDate()) : null;

  for (let d = 1; d <= daysInMonth; d++) {
    const dateObj = new Date(year, month - 1, d);
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const mark = map[dateStr];
    const isDefaultWeekend = weekendDays.includes(dateObj.getDay());

    if (mark) {
      if (mark.type === 'holiday') holidayCount++;
      else if (mark.type === 'half_day') halfDayCount++;
      else if (mark.type === 'event') eventCount++;
      else if (mark.type === 'working' && isDefaultWeekend) workingOverrideCount++;
    }

    const isWorking = isCompanyWorkingDay(dateStr, map, cfg);
    if (isWorking) {
      totalWorkingDays++;
      if (cutoff) {
        const isElapsed = inclusiveUpTo ? dateObj <= cutoff : dateObj < cutoff;
        if (isElapsed) elapsedWorkingDays++;
      }
    }
  }

  return {
    totalWorkingDays,
    elapsedWorkingDays,
    holidayCount,
    workingOverrideCount,
    halfDayCount,
    eventCount,
    dayMap: map,
    config: cfg
  };
}

function getUpcomingCalendarEvents(limit = 6) {
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const events = getCachedCalendarEvents();
  return events
    .filter(ev => ev && ev.date && String(ev.date).slice(0, 10) >= todayStr)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .slice(0, limit);
}

async function getCalendarEvents(year, month) {
  const res = await apiCall('getCalendarEvents', { year, month });
  if (res && res.success && Array.isArray(res.data)) {
    if (!year && !month) {
      localStorage.setItem('techy_calendar_events', JSON.stringify(res.data));
    } else {
      // Merge fetched month/year entries into local cache so synchronous helpers stay fresh
      const existing = getCachedCalendarEvents();
      const byDate = {};
      existing.forEach(ev => { if (ev && ev.date) byDate[String(ev.date).slice(0, 10)] = ev; });
      res.data.forEach(ev => { if (ev && ev.date) byDate[String(ev.date).slice(0, 10)] = ev; });
      const merged = Object.values(byDate).sort((a, b) => String(a.date).localeCompare(String(b.date)));
      localStorage.setItem('techy_calendar_events', JSON.stringify(merged));
    }
  }
  return res;
}

async function saveCalendarEvent(payload) {
  const res = await apiCall('saveCalendarEvent', payload);
  if (res && res.success) {
    try {
      const record = (res.data && res.data.date) ? res.data : {
        id: 'CAL_' + String(payload.date || '').replace(/-/g, '_'),
        date: String(payload.date || '').slice(0, 10),
        type: String(payload.type || 'holiday').toLowerCase(),
        title: String(payload.title || '').trim(),
        notes: String(payload.notes || '').trim(),
        updatedAt: new Date().toISOString()
      };
      if (record.date) {
        const existing = getCachedCalendarEvents().filter(e => String(e.date || '').slice(0, 10) !== String(record.date).slice(0, 10));
        existing.push(record);
        existing.sort((a, b) => String(a.date).localeCompare(String(b.date)));
        localStorage.setItem('techy_calendar_events', JSON.stringify(existing));
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('techy_calendar_updated', { detail: { events: existing } }));
        }
      }
    } catch (_) {}
    if (typeof recordManualAuditEvent === 'function') {
      recordManualAuditEvent({
        module: 'Calendar',
        action: 'CALENDAR_UPDATED',
        actionLabel: 'Marked Calendar Day',
        severity: 'info',
        targetType: 'Calendar',
        targetId: payload.date || 'CAL',
        targetName: payload.title || payload.type || 'Calendar Day',
        summary: `Marked ${payload.date} as ${payload.type} (${payload.title || ''})`,
        details: { date: payload.date, type: payload.type, title: payload.title }
      });
    }
  }
  return res;
}

async function saveCalendarBatch(payload) {
  const res = await apiCall('saveCalendarBatch', payload);
  if (res && res.success) {
    try {
      if (Array.isArray(res.data) && res.data.length > 0) {
        const byDate = {};
        getCachedCalendarEvents().forEach(ev => {
          if (ev && ev.date) byDate[String(ev.date).slice(0, 10)] = ev;
        });
        res.data.forEach(ev => {
          if (ev && ev.date) byDate[String(ev.date).slice(0, 10)] = ev;
        });
        const merged = Object.values(byDate).sort((a, b) => String(a.date).localeCompare(String(b.date)));
        localStorage.setItem('techy_calendar_events', JSON.stringify(merged));
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('techy_calendar_updated', { detail: { events: merged } }));
        }
      }
    } catch (_) {}
    if (typeof recordManualAuditEvent === 'function') {
      recordManualAuditEvent({
        module: 'Calendar',
        action: 'CALENDAR_UPDATED',
        actionLabel: 'Marked Calendar Range',
        severity: 'info',
        targetType: 'Calendar',
        targetId: `${payload.startDate}_to_${payload.endDate}`,
        targetName: payload.title || payload.type || 'Calendar Range',
        summary: `Marked ${payload.startDate} to ${payload.endDate} as ${payload.type} (${payload.title || ''})`,
        details: { startDate: payload.startDate, endDate: payload.endDate, type: payload.type, title: payload.title }
      });
    }
  }
  return res;
}

async function deleteCalendarEvent(dateOrId) {
  const payload = /^\d{4}-\d{2}-\d{2}$/.test(String(dateOrId || ''))
    ? { date: dateOrId }
    : { id: dateOrId };
  const res = await apiCall('deleteCalendarEvent', payload);
  if (res && res.success) {
    try {
      const target = String(dateOrId || '').trim();
      const filtered = getCachedCalendarEvents().filter(e =>
        String(e.date || '').slice(0, 10) !== target && String(e.id || '') !== target
      );
      localStorage.setItem('techy_calendar_events', JSON.stringify(filtered));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('techy_calendar_updated', { detail: { events: filtered } }));
      }
    } catch (_) {}
    if (typeof recordManualAuditEvent === 'function') {
      recordManualAuditEvent({
        module: 'Calendar',
        action: 'CALENDAR_CLEARED',
        actionLabel: 'Reset Calendar Day',
        severity: 'info',
        targetType: 'Calendar',
        targetId: String(dateOrId || ''),
        targetName: String(dateOrId || ''),
        summary: `Reset calendar day ${dateOrId} back to default schedule`,
        details: payload
      });
    }
  }
  return res;
}

async function getCalendarConfig() {
  const res = await apiCall('getCalendarConfig');
  if (res && res.success && res.data) {
    localStorage.setItem('techy_calendar_config', JSON.stringify(res.data));
  }
  return res;
}

async function saveCalendarConfig(payload) {
  const res = await apiCall('saveCalendarConfig', payload);
  if (res && res.success && res.data) {
    localStorage.setItem('techy_calendar_config', JSON.stringify(res.data));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('techy_calendar_updated', { detail: { config: res.data } }));
    }
  }
  return res;
}

if (typeof window !== 'undefined') {
  window.getCachedCalendarEvents = getCachedCalendarEvents;
  window.getCachedCalendarConfig = getCachedCalendarConfig;
  window.getCalendarDayMap = getCalendarDayMap;
  window.isCompanyWorkingDay = isCompanyWorkingDay;
  window.getCalendarWorkingDayMetrics = getCalendarWorkingDayMetrics;
  window.getUpcomingCalendarEvents = getUpcomingCalendarEvents;
  window.getCalendarEvents = getCalendarEvents;
  window.saveCalendarEvent = saveCalendarEvent;
  window.saveCalendarBatch = saveCalendarBatch;
  window.deleteCalendarEvent = deleteCalendarEvent;
  window.getCalendarConfig = getCalendarConfig;
  window.saveCalendarConfig = saveCalendarConfig;
}

