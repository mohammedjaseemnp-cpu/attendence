/**
 * ============================================================
 * Server-Side Input Validation & Upload Security
 * (lib/inputValidation.ts)
 * ============================================================
 * Enforces strict server-side validation across all API modules:
 * - Attendance (geolocation, address, selfie image MIME/size/magic bytes)
 * - Assets & Categories
 * - Tasks
 * - Leave Requests
 * - Employee Management & Authentication
 * - Admin Settings, Roles, Branches & Calendar
 * - Prototype-pollution key stripping & NUL-byte removal
 */

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const EMAIL_REGEX = /^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const PHONE_REGEX = /^[0-9\s.\-/]{5,25}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const BRANCH_CODE_REGEX = /^[A-Za-z0-9.\-/]{1,20}$/;

export const PASSWORD_DISALLOWED_REGEX = /[-,"']/;
export const GENERAL_TEXT_ALLOWED_REGEX = /^[A-Za-z0-9\s.\-/]*$/;

const VALID_WORK_MODES = new Set(['onsite', 'remote', 'hybrid', 'intern']);
const VALID_ENTITY_STATUSES = new Set(['active', 'inactive']);
const VALID_LEAVE_STATUSES = new Set(['pending', 'approved', 'rejected']);
const VALID_ASSET_STATUSES = new Set(['available', 'assigned', 'damaged', 'lost', 'returned']);
const VALID_TASK_PRIORITIES = new Set(['low', 'medium', 'high', 'urgent']);
const VALID_TASK_STATUSES = new Set(['pending', 'in_progress', 'review', 'completed']);
const VALID_CALENDAR_TYPES = new Set(['holiday', 'working', 'half_day', 'event']);
const VALID_GEOFENCE_MODES = new Set(['flag', 'block', 'enforce', 'off']);
const VALID_DATA_SCOPES = new Set(['all', 'team', 'own']);

export const ALLOWED_SETTING_KEYS = new Set([
  'officeStartTime',
  'officeEndTime',
  'lateThreshold',
  'remoteStartTime',
  'remoteEndTime',
  'remoteLateThreshold',
  'hybridStartTime',
  'hybridEndTime',
  'hybridLateThreshold',
  'internStartTime',
  'internEndTime',
  'internLateThreshold',
  'companyName',
  'gpsGoodMeters',
  'gpsAcceptableMeters',
  'gpsRetryMeters',
  'gpsMaxWaitSec',
  'allowUnverifiedGps',
  'allowManualSelection',
  'officeLat',
  'officeLng',
  'officeRadiusMeters',
  'geofenceMode',
  'maxJumpSpeedKmh',
  'calendarWeekendDays',
]);

export interface ValidationResult {
  valid: boolean;
  message?: string;
}

/**
 * Recursively clones plain JSON objects while removing prototype-pollution keys
 * and stripping NUL control characters from strings.
 */
export function sanitizeJsonPayload<T>(value: T, depth = 0): T {
  if (depth > 16 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.replace(/\u0000/g, '') as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeJsonPayload(item, depth + 1)) as unknown as T;
  }
  if (typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(k)) continue;
      clean[k] = sanitizeJsonPayload(v, depth + 1);
    }
    return clean as T;
  }
  return value;
}

/**
 * Checks whether a YYYY-MM-DD string represents a real calendar date.
 */
export function isValidIsoDate(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  const s = val.trim();
  if (!DATE_REGEX.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Neutralizes spreadsheet formula triggers (=, +, -, @, |, tab, CR, LF) for safe CSV/sheet exports.
 */
export function sanitizeSpreadsheetFormula(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val).replace(/\u0000/g, '');
  if (/^[\t\r\n]/.test(str) || /^[\s\t\r\n]*[=+\-@|]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Validates a base64-encoded image upload (data URI or raw base64):
 * - Rejects non-image MIME types (including image/svg+xml, text/html, application/javascript)
 * - Enforces maximum decoded size of 5 MB
 * - Verifies magic bytes for JPEG, PNG, or WebP (RIFF + WEBP)
 * - Cross-checks declared MIME type against detected binary signature
 */
export function validateImageBase64(photoBase64: unknown): ValidationResult {
  if (photoBase64 === undefined || photoBase64 === null || photoBase64 === '') {
    return { valid: true };
  }
  if (typeof photoBase64 !== 'string') {
    return { valid: false, message: 'Invalid image payload format.' };
  }

  const trimmed = photoBase64.trim();
  if (!trimmed) return { valid: true };

  // Quick length guard before base64 decoding (5MB binary ≈ 6.67MB base64 + header)
  if (trimmed.length > 7_200_000) {
    return { valid: false, message: 'Uploaded photo exceeds the 5MB maximum size limit.' };
  }

  let declaredMime: 'image/jpeg' | 'image/png' | 'image/webp' | null = null;
  let base64Body = trimmed;

  if (trimmed.includes(',')) {
    const commaIdx = trimmed.indexOf(',');
    const header = trimmed.slice(0, commaIdx).trim().toLowerCase();
    base64Body = trimmed.slice(commaIdx + 1).replace(/\s+/g, '');

    if (header === 'data:image/jpeg;base64' || header === 'data:image/jpg;base64') {
      declaredMime = 'image/jpeg';
    } else if (header === 'data:image/png;base64') {
      declaredMime = 'image/png';
    } else if (header === 'data:image/webp;base64') {
      declaredMime = 'image/webp';
    } else {
      return {
        valid: false,
        message: 'Unsupported image format. Only JPEG, PNG, and WebP photos are allowed.',
      };
    }
  } else {
    base64Body = trimmed.replace(/\s+/g, '');
  }

  if (!base64Body || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64Body)) {
    return { valid: false, message: 'Invalid base64 image data.' };
  }

  let buf: Buffer;
  try {
    buf = Buffer.from(base64Body, 'base64');
  } catch {
    return { valid: false, message: 'Unable to decode uploaded image.' };
  }

  if (buf.length < 12 || buf.length > MAX_IMAGE_BYTES) {
    return {
      valid: false,
      message: 'Uploaded photo size is invalid (must be under 5MB).',
    };
  }

  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng =
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a;
  const isWebp =
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50;

  let detectedMime: 'image/jpeg' | 'image/png' | 'image/webp' | null = null;
  if (isJpeg) detectedMime = 'image/jpeg';
  else if (isPng) detectedMime = 'image/png';
  else if (isWebp) detectedMime = 'image/webp';

  if (!detectedMime) {
    return {
      valid: false,
      message: 'File content does not match a valid JPEG, PNG, or WebP image signature.',
    };
  }

  if (declaredMime && declaredMime !== detectedMime) {
    return {
      valid: false,
      message: 'Image MIME type does not match the actual file content.',
    };
  }

  return { valid: true };
}

function checkMaxLen(val: unknown, max: number, label: string): ValidationResult | null {
  if (val === undefined || val === null) return null;
  if (String(val).length > max) {
    return { valid: false, message: `${label} must be ${max} characters or fewer.` };
  }
  return null;
}

export function validatePasswordChars(val: unknown, label = 'Password'): ValidationResult {
  if (val === undefined || val === null || val === '') return { valid: true };
  if (PASSWORD_DISALLOWED_REGEX.test(String(val))) {
    return {
      valid: false,
      message: `${label} cannot contain -, ,, ", or ' symbols.`,
    };
  }
  return { valid: true };
}

export function validateGeneralTextChars(val: unknown, label: string): ValidationResult {
  if (val === undefined || val === null) return { valid: true };
  const s = String(val);
  if (s === '') return { valid: true };
  if (!GENERAL_TEXT_ALLOWED_REGEX.test(s)) {
    return {
      valid: false,
      message: `${label} can only contain letters, numbers, spaces, and - . / symbols.`,
    };
  }
  return { valid: true };
}

function checkText(val: unknown, max: number, label: string): ValidationResult | null {
  const lenErr = checkMaxLen(val, max, label);
  if (lenErr) return lenErr;
  const charRes = validateGeneralTextChars(val, label);
  if (!charRes.valid) return charRes;
  return null;
}

function extractFields(payload: Record<string, unknown>): Record<string, unknown> {
  if (payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)) {
    return { ...payload, ...(payload.data as Record<string, unknown>) };
  }
  return payload;
}

/**
 * Validates incoming `/api` request payloads by action before forwarding
 * to Google Apps Script. Never weakens RBAC/IDOR checks — acts as defense-in-depth
 * input validation at the server boundary.
 */
export function validateApiActionPayload(
  action: string,
  payload: Record<string, unknown>
): ValidationResult {
  const f = extractFields(payload);

  switch (action) {
    case 'login': {
      const email = String(f.email || '').trim();
      const password = String(f.password || '');
      if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
        return { valid: false, message: 'Please enter a valid email address.' };
      }
      if (!password || password.length > 128) {
        return { valid: false, message: 'Password is required (max 128 characters).' };
      }
      const pwCheck = validatePasswordChars(password, 'Password');
      if (!pwCheck.valid) return pwCheck;
      return { valid: true };
    }

    case 'addEmployee':
    case 'updateEmployee': {
      const isAdd = action === 'addEmployee';
      if (isAdd || f.name !== undefined) {
        const name = String(f.name || '').trim();
        if (!name || name.length > 120) {
          return { valid: false, message: 'Employee name is required (1–120 characters).' };
        }
        const nameChars = validateGeneralTextChars(name, 'Employee name');
        if (!nameChars.valid) return nameChars;
      }
      if (isAdd || f.email !== undefined) {
        const email = String(f.email || '').trim();
        if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
          return { valid: false, message: 'A valid email address is required.' };
        }
      }
      if (f.phone !== undefined && String(f.phone).trim() !== '') {
        if (!PHONE_REGEX.test(String(f.phone).trim())) {
          return { valid: false, message: 'Phone number can only contain digits, spaces, and - . / symbols.' };
        }
      }
      if (f.password !== undefined && String(f.password) !== '') {
        const pw = String(f.password || '');
        if (pw.length < 6 || pw.length > 128) {
          return { valid: false, message: 'Password must be between 6 and 128 characters.' };
        }
        const pwCheck = validatePasswordChars(pw, 'Password');
        if (!pwCheck.valid) return pwCheck;
      }
      if (f.workMode !== undefined && String(f.workMode).trim() !== '') {
        if (!VALID_WORK_MODES.has(String(f.workMode).trim().toLowerCase())) {
          return { valid: false, message: 'Invalid work mode.' };
        }
      }
      if (f.status !== undefined && String(f.status).trim() !== '') {
        if (!VALID_ENTITY_STATUSES.has(String(f.status).trim().toLowerCase())) {
          return { valid: false, message: 'Status must be active or inactive.' };
        }
      }
      if (f.joiningDate !== undefined && String(f.joiningDate).trim() !== '') {
        if (!isValidIsoDate(String(f.joiningDate).trim())) {
          return { valid: false, message: 'Joining date must be a valid YYYY-MM-DD date.' };
        }
      }
      if (f.maxDailyLogins !== undefined && f.maxDailyLogins !== null && String(f.maxDailyLogins).trim() !== '') {
        const rawCap = String(f.maxDailyLogins).trim();
        const parsedCap = /^\d+$/.test(rawCap) ? parseInt(rawCap, 10) : NaN;
        if (!Number.isInteger(parsedCap) || (parsedCap !== 0 && (parsedCap < 2 || parsedCap > 20))) {
          return {
            valid: false,
            message: 'Max daily check-ins must be Unlimited (0) or a whole number between 2 and 20.',
          };
        }
      }
      const fieldErr =
        checkText(f.department, 100, 'Department') ||
        checkText(f.branch, 100, 'Branch') ||
        checkMaxLen(f.role, 60, 'Role') ||
        checkMaxLen(f.leaderId, 40, 'Leader ID');
      if (fieldErr) return fieldErr;
      return { valid: true };
    }

    case 'changePassword': {
      const newPw = String(f.newPassword ?? f.newPass ?? '');
      if (newPw.length < 6 || newPw.length > 128) {
        return { valid: false, message: 'New password must be between 6 and 128 characters.' };
      }
      const newPwCheck = validatePasswordChars(newPw, 'New password');
      if (!newPwCheck.valid) return newPwCheck;
      const curPw = f.currentPassword ?? f.oldPassword ?? f.oldPass;
      if (curPw !== undefined) {
        if (String(curPw).length > 128) {
          return { valid: false, message: 'Invalid current password.' };
        }
        const curPwCheck = validatePasswordChars(curPw, 'Current password');
        if (!curPwCheck.valid) return curPwCheck;
      }
      return { valid: true };
    }

    case 'checkIn':
    case 'checkOut': {
      if (f.lat !== undefined && f.lat !== '' && f.lat !== null) {
        const lat = Number(f.lat);
        if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
          return { valid: false, message: 'Invalid latitude coordinate.' };
        }
      }
      if (f.lng !== undefined && f.lng !== '' && f.lng !== null) {
        const lng = Number(f.lng);
        if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
          return { valid: false, message: 'Invalid longitude coordinate.' };
        }
      }
      const addrErr = checkMaxLen(f.address, 500, 'Location address');
      if (addrErr) return addrErr;
      const imgCheck = validateImageBase64(f.photoBase64);
      if (!imgCheck.valid) return imgCheck;
      return { valid: true };
    }

    case 'submitLeave': {
      const dateStr = String(f.date || '').trim();
      const reason = String(f.reason || '').trim();
      if (!isValidIsoDate(dateStr)) {
        return { valid: false, message: 'A valid leave date (YYYY-MM-DD) is required.' };
      }
      if (reason.length < 3 || reason.length > 1000) {
        return { valid: false, message: 'Leave reason must be between 3 and 1000 characters.' };
      }
      const rsnChars = validateGeneralTextChars(reason, 'Leave reason');
      if (!rsnChars.valid) return rsnChars;
      return { valid: true };
    }

    case 'updateLeave': {
      if (!String(f.leaveId || f.requestId || '').trim()) {
        return { valid: false, message: 'Leave ID is required.' };
      }
      const status = String(f.status || '').trim().toLowerCase();
      if (!VALID_LEAVE_STATUSES.has(status)) {
        return { valid: false, message: 'Leave status must be Approved, Rejected, or Pending.' };
      }
      const notesErr = checkText(f.adminNotes ?? f.adminReply ?? f.notes, 1000, 'Admin notes');
      if (notesErr) return notesErr;
      return { valid: true };
    }

    case 'addAsset':
    case 'updateAsset': {
      const isAdd = action === 'addAsset';
      if (isAdd || f.name !== undefined) {
        const name = String(f.name || '').trim();
        if (!name || name.length > 150) {
          return { valid: false, message: 'Asset name is required (1–150 characters).' };
        }
        const nameChars = validateGeneralTextChars(name, 'Asset name');
        if (!nameChars.valid) return nameChars;
      }
      if (isAdd && !String(f.categoryId || '').trim()) {
        return { valid: false, message: 'Asset category is required.' };
      }
      if (f.purchaseCost !== undefined && f.purchaseCost !== '' && f.purchaseCost !== null) {
        const cost = Number(f.purchaseCost);
        if (!Number.isFinite(cost) || cost < 0 || cost > 100_000_000) {
          return { valid: false, message: 'Purchase cost must be a valid non-negative number.' };
        }
      }
      if (f.status !== undefined && String(f.status).trim() !== '') {
        if (!VALID_ASSET_STATUSES.has(String(f.status).trim().toLowerCase())) {
          return { valid: false, message: 'Invalid asset status.' };
        }
      }
      if (f.purchaseDate !== undefined && String(f.purchaseDate).trim() !== '') {
        if (!isValidIsoDate(String(f.purchaseDate).trim())) {
          return { valid: false, message: 'Purchase date must be a valid YYYY-MM-DD date.' };
        }
      }
      if (f.warrantyExpiry !== undefined && String(f.warrantyExpiry).trim() !== '') {
        if (!isValidIsoDate(String(f.warrantyExpiry).trim())) {
          return { valid: false, message: 'Warranty expiry must be a valid YYYY-MM-DD date.' };
        }
      }
      const fieldErr =
        checkText(f.brand, 120, 'Brand') ||
        checkText(f.model, 120, 'Model') ||
        checkText(f.serialNumber, 150, 'Serial number') ||
        checkText(f.licenseKey, 150, 'License key') ||
        checkText(f.specifications, 2000, 'Specifications') ||
        checkText(f.notes, 2000, 'Notes');
      if (fieldErr) return fieldErr;
      return { valid: true };
    }

    case 'assignAsset': {
      if (!String(f.assetId || '').trim() || !String(f.employeeId || f.empId || '').trim()) {
        return { valid: false, message: 'Asset ID and Employee ID are required.' };
      }
      if (f.assignedDate !== undefined && String(f.assignedDate).trim() !== '') {
        if (!isValidIsoDate(String(f.assignedDate).trim())) {
          return { valid: false, message: 'Assigned date must be a valid YYYY-MM-DD date.' };
        }
      }
      const notesErr = checkText(f.notes, 1000, 'Assignment notes');
      if (notesErr) return notesErr;
      return { valid: true };
    }

    case 'addAssetCategory':
    case 'updateAssetCategory': {
      const name = String(f.name || '').trim();
      if (!name || name.length > 100) {
        return { valid: false, message: 'Category name is required (1–100 characters).' };
      }
      const nameChars = validateGeneralTextChars(name, 'Category name');
      if (!nameChars.valid) return nameChars;
      const descErr = checkText(f.description, 500, 'Category description');
      if (descErr) return descErr;
      return { valid: true };
    }

    case 'createTask':
    case 'updateTask': {
      const isCreate = action === 'createTask';
      if (isCreate || f.title !== undefined) {
        const title = String(f.title || '').trim();
        if (!title || title.length > 200) {
          return { valid: false, message: 'Task title is required (1–200 characters).' };
        }
        const titleChars = validateGeneralTextChars(title, 'Task title');
        if (!titleChars.valid) return titleChars;
      }
      if (f.priority !== undefined && String(f.priority).trim() !== '') {
        if (!VALID_TASK_PRIORITIES.has(String(f.priority).trim().toLowerCase())) {
          return { valid: false, message: 'Invalid task priority.' };
        }
      }
      if (f.status !== undefined && String(f.status).trim() !== '') {
        if (!VALID_TASK_STATUSES.has(String(f.status).trim().toLowerCase())) {
          return { valid: false, message: 'Invalid task status.' };
        }
      }
      if (f.progress !== undefined && f.progress !== '' && f.progress !== null) {
        const p = Number(f.progress);
        if (!Number.isFinite(p) || p < 0 || p > 100) {
          return { valid: false, message: 'Task progress must be between 0 and 100.' };
        }
      }
      if (f.dueDate !== undefined && String(f.dueDate).trim() !== '') {
        if (!isValidIsoDate(String(f.dueDate).trim())) {
          return { valid: false, message: 'Due date must be a valid YYYY-MM-DD date.' };
        }
      }
      const fieldErr =
        checkText(f.department, 100, 'Department') ||
        checkText(f.description, 2000, 'Task description') ||
        checkText(f.completionNotes, 2000, 'Completion notes') ||
        checkText(f.adminReply, 2000, 'Admin reply');
      if (fieldErr) return fieldErr;
      return { valid: true };
    }

    case 'updateTaskStatus': {
      if (!String(f.taskId || '').trim()) {
        return { valid: false, message: 'Task ID is required.' };
      }
      if (f.status !== undefined && String(f.status).trim() !== '') {
        if (!VALID_TASK_STATUSES.has(String(f.status).trim().toLowerCase())) {
          return { valid: false, message: 'Invalid task status.' };
        }
      }
      if (f.progress !== undefined && f.progress !== '' && f.progress !== null) {
        const p = Number(f.progress);
        if (!Number.isFinite(p) || p < 0 || p > 100) {
          return { valid: false, message: 'Progress must be between 0 and 100.' };
        }
      }
      const fieldErr =
        checkText(f.completionNotes, 2000, 'Completion notes') ||
        checkText(f.adminReply, 2000, 'Admin reply');
      if (fieldErr) return fieldErr;
      return { valid: true };
    }

    case 'updateSettings': {
      const ignoreKeys = new Set(['action', 'token', 'data']);
      const settingEntries = Object.entries(f).filter(([k]) => !ignoreKeys.has(k));
      if (settingEntries.length === 0) {
        return { valid: false, message: 'No settings provided.' };
      }
      for (const [k, rawVal] of settingEntries) {
        if (!ALLOWED_SETTING_KEYS.has(k)) {
          return { valid: false, message: `Unsupported setting key: ${k}` };
        }
        const strVal = String(rawVal ?? '').trim();
        if (k.endsWith('StartTime') || k.endsWith('EndTime')) {
          if (strVal && !TIME_HHMM_REGEX.test(strVal)) {
            return { valid: false, message: `${k} must be in HH:MM (24-hour) format.` };
          }
        } else if (k.endsWith('Threshold')) {
          const n = Number(strVal);
          if (!Number.isFinite(n) || n < 0 || n > 240) {
            return { valid: false, message: `${k} must be between 0 and 240 minutes.` };
          }
        } else if (k === 'companyName') {
          if (strVal.length > 120) {
            return { valid: false, message: 'Company name must be 120 characters or fewer.' };
          }
          const cnChars = validateGeneralTextChars(strVal, 'Company name');
          if (!cnChars.valid) return cnChars;
        } else if (k === 'geofenceMode') {
          if (strVal && !VALID_GEOFENCE_MODES.has(strVal.toLowerCase())) {
            return { valid: false, message: 'Invalid geofence mode.' };
          }
        } else if (k === 'officeLat' && strVal !== '') {
          const n = Number(strVal);
          if (!Number.isFinite(n) || n < -90 || n > 90) {
            return { valid: false, message: 'Office latitude must be between -90 and 90.' };
          }
        } else if (k === 'officeLng' && strVal !== '') {
          const n = Number(strVal);
          if (!Number.isFinite(n) || n < -180 || n > 180) {
            return { valid: false, message: 'Office longitude must be between -180 and 180.' };
          }
        } else if (
          k === 'gpsGoodMeters' ||
          k === 'gpsAcceptableMeters' ||
          k === 'gpsRetryMeters' ||
          k === 'officeRadiusMeters' ||
          k === 'maxJumpSpeedKmh' ||
          k === 'gpsMaxWaitSec'
        ) {
          const n = Number(strVal);
          if (!Number.isFinite(n) || n < 0 || n > 50000) {
            return { valid: false, message: `${k} must be a valid positive number.` };
          }
        }
      }
      return { valid: true };
    }

    case 'createRole':
    case 'updateRole': {
      const isCreate = action === 'createRole';
      if (isCreate || f.roleName !== undefined) {
        const rn = String(f.roleName || '').trim();
        if (!rn || rn.length > 80) {
          return { valid: false, message: 'Role name is required (1–80 characters).' };
        }
        const rnChars = validateGeneralTextChars(rn, 'Role name');
        if (!rnChars.valid) return rnChars;
      }
      if (f.color !== undefined && String(f.color).trim() !== '') {
        if (!HEX_COLOR_REGEX.test(String(f.color).trim())) {
          return { valid: false, message: 'Role color must be a valid 6-digit hex color.' };
        }
      }
      if (f.hierarchy !== undefined && f.hierarchy !== '' && f.hierarchy !== null) {
        const h = Number(f.hierarchy);
        if (!Number.isInteger(h) || h < 2 || h > 20) {
          return { valid: false, message: 'Role hierarchy tier must be an integer between 2 and 20.' };
        }
      }
      if (f.dataScope !== undefined && String(f.dataScope).trim() !== '') {
        if (!VALID_DATA_SCOPES.has(String(f.dataScope).trim().toLowerCase())) {
          return { valid: false, message: 'Invalid role data scope.' };
        }
      }
      const descErr = checkText(f.description, 300, 'Role description');
      if (descErr) return descErr;
      return { valid: true };
    }

    case 'addBranch': {
      const name = String(f.name || f.branchName || '').trim();
      const code = String(f.code || f.branchCode || '').trim();
      if (!name || name.length > 100) {
        return { valid: false, message: 'Branch name is required (1–100 characters).' };
      }
      const nameChars = validateGeneralTextChars(name, 'Branch name');
      if (!nameChars.valid) return nameChars;
      if (code && !BRANCH_CODE_REGEX.test(code)) {
        return {
          valid: false,
          message: 'Branch code can only contain letters, numbers, and - . / symbols (max 20 characters).',
        };
      }
      if (f.status !== undefined && String(f.status).trim() !== '') {
        if (!VALID_ENTITY_STATUSES.has(String(f.status).trim().toLowerCase())) {
          return { valid: false, message: 'Branch status must be active or inactive.' };
        }
      }
      return { valid: true };
    }

    case 'updateBranchStatus': {
      const status = String(f.status || '').trim().toLowerCase();
      if (!VALID_ENTITY_STATUSES.has(status)) {
        return { valid: false, message: 'Branch status must be active or inactive.' };
      }
      return { valid: true };
    }

    case 'saveCalendarEvent': {
      if (!isValidIsoDate(String(f.date || '').trim())) {
        return { valid: false, message: 'Valid calendar date (YYYY-MM-DD) is required.' };
      }
      if (f.type !== undefined && !VALID_CALENDAR_TYPES.has(String(f.type).trim().toLowerCase())) {
        return { valid: false, message: 'Invalid calendar event type.' };
      }
      const fieldErr =
        checkText(f.title, 120, 'Event title') || checkText(f.notes, 500, 'Event notes');
      if (fieldErr) return fieldErr;
      return { valid: true };
    }

    case 'saveCalendarBatch': {
      if (Array.isArray(f.events) && f.events.length > 0 && !f.startDate) {
        for (const ev of f.events) {
          if (!ev || typeof ev !== 'object') {
            return { valid: false, message: 'Invalid calendar event item.' };
          }
          const evObj = ev as Record<string, unknown>;
          if (!isValidIsoDate(String(evObj.date || '').trim())) {
            return { valid: false, message: 'Valid calendar date (YYYY-MM-DD) is required.' };
          }
          if (evObj.type !== undefined && !VALID_CALENDAR_TYPES.has(String(evObj.type).trim().toLowerCase())) {
            return { valid: false, message: 'Invalid calendar event type.' };
          }
          const evErr =
            checkText(evObj.title, 120, 'Event title') || checkText(evObj.notes, 500, 'Event notes');
          if (evErr) return evErr;
        }
        return { valid: true };
      }
      if (
        !isValidIsoDate(String(f.startDate || '').trim()) ||
        (f.endDate && !isValidIsoDate(String(f.endDate).trim()))
      ) {
        return { valid: false, message: 'Valid startDate and endDate (YYYY-MM-DD) are required.' };
      }
      if (f.type !== undefined && !VALID_CALENDAR_TYPES.has(String(f.type).trim().toLowerCase())) {
        return { valid: false, message: 'Invalid calendar event type.' };
      }
      const fieldErr =
        checkText(f.title, 120, 'Event title') || checkText(f.notes, 500, 'Event notes');
      if (fieldErr) return fieldErr;
      return { valid: true };
    }

    case 'logAuditEvent': {
      const lenErr =
        checkMaxLen(f.module, 80, 'Module') ||
        checkMaxLen(f.actionLabel, 120, 'Action label') ||
        checkMaxLen(f.targetName, 200, 'Target name') ||
        checkMaxLen(f.summary, 1000, 'Summary');
      if (lenErr) return lenErr;
      return { valid: true };
    }

    case 'unlockRateLimit': {
      const formKey = String(f.formKey || '').trim();
      const subjectKey = String(f.subjectKey || '').trim();
      const altSubjectKey = String(f.altSubjectKey || '').trim();
      const validForms = new Set(['all', 'login', 'submitLeave', 'changePassword', 'profileUpdate', 'taskUpdate']);
      if (!validForms.has(formKey)) {
        return { valid: false, message: 'Invalid rate-limit formKey.' };
      }
      if (!subjectKey || subjectKey.length > 254 || altSubjectKey.length > 254) {
        return { valid: false, message: 'Valid subjectKey (1–254 characters) is required.' };
      }
      return { valid: true };
    }

    case 'dismissRateLimitAlert': {
      const alertId = String(f.alertId || '').trim();
      const formKey = String(f.formKey || '').trim();
      const subjectKey = String(f.subjectKey || '').trim();
      const validForms = new Set(['login', 'submitLeave', 'changePassword', 'profileUpdate', 'taskUpdate']);
      if (!alertId && (!validForms.has(formKey) || !subjectKey)) {
        return { valid: false, message: 'Alert ID or formKey and subjectKey are required.' };
      }
      if (alertId.length > 120 || subjectKey.length > 254) {
        return { valid: false, message: 'Alert identifier exceeds maximum length.' };
      }
      return { valid: true };
    }

    case 'checkFormRateLimitStatus': {
      const formKey = String(f.formKey || '').trim();
      const subjectKey = String(f.subjectKey || '').trim();
      const validForms = new Set(['login', 'submitLeave', 'changePassword', 'profileUpdate', 'taskUpdate']);
      if (!validForms.has(formKey)) {
        return { valid: false, message: 'Invalid rate-limit formKey.' };
      }
      if (subjectKey.length > 254) {
        return { valid: false, message: 'subjectKey exceeds maximum length.' };
      }
      return { valid: true };
    }

    default:
      return { valid: true };
  }
}
