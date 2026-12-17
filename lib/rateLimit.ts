/**
 * ============================================================
 * Multi-Layer Rate Limiting & Anti-Flood Protection Engine
 * ============================================================
 * 1. Universal Anti-Flood Burst Guard (all routes, including admins)
 *    - Sliding 60-second window per client IP & traffic class
 *    - Memory-bounded store (automatic eviction prevents OOM crashes)
 *
 * 2. Strict 3-Per-Day Form Quota (required user forms, midnight reset)
 *    - Failed login attempts: 3 / day per email account (never cross-blocks other users on same laptop/IP)
 *    - Leave request form (`submitLeave`): 3 / day per user
 *    - Change password form (`changePassword`): 3 / day per user
 *    - Profile update form (non-admin `updateEmployee`): 3 / day per user
 *    - Task progress submission (non-admin `updateTaskStatus`): 3 / day per user
 *    - Admins / Super Admins are exempt from 3/day on management forms
 *      (Users, Tasks, Assets, Branches, Roles, Calendar, Settings) while
 *      remaining protected by universal anti-flood burst limits.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DAILY_FORM_LIMIT = 3;

export const BURST_LIMITS = {
  login: { max: 10, windowMs: 60_000, label: 'Login requests' },
  write: { max: 35, windowMs: 60_000, label: 'Form submissions' },
  read: { max: 100, windowMs: 60_000, label: 'API requests' },
} as const;

export type BurstCategory = keyof typeof BURST_LIMITS;

export type DailyFormKey =
  | 'login'
  | 'submitLeave'
  | 'changePassword'
  | 'profileUpdate'
  | 'taskUpdate';

export const ALL_DAILY_FORM_KEYS: DailyFormKey[] = [
  'login',
  'submitLeave',
  'changePassword',
  'profileUpdate',
  'taskUpdate',
];

export const DAILY_FORM_LABELS: Record<DailyFormKey, string> = {
  login: 'Failed login attempts',
  submitLeave: 'Leave requests',
  changePassword: 'Password changes',
  profileUpdate: 'Profile updates',
  taskUpdate: 'Task updates',
};

interface BurstEntry {
  timestamps: number[];
  lastSeen: number;
}

interface DailyEntry {
  count: number;
  dateKey: string;
  resetAt: number;
}

interface BlockedTrackerEntry {
  blockedAttempts: number;
  dateKey: string;
  firstBlockedAt: string;
  lastBlockedAt: string;
  lastMs: number;
}

export type RateLimitAlertStatus = 'active' | 'unlocked' | 'dismissed';

export interface RateLimitAlertRecord {
  alertId: string;
  dateKey: string;
  formKey: DailyFormKey;
  formLabel: string;
  subjectKey: string;
  clientIp: string;
  userId: string;
  userName: string;
  userRole: string;
  email: string;
  blockedAttempts: number;
  repeatCount: number;
  firstBlockedAt: string;
  lastBlockedAt: string;
  status: RateLimitAlertStatus;
  resolvedBy: string;
  resolvedByName: string;
  resolvedAt: string;
  unlockVersion: number;
}

export interface GatewayAuditEntry {
  logId: string;
  timestamp: string;
  dateKey: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  module: string;
  action: string;
  actionLabel: string;
  severity: 'info' | 'success' | 'warning' | 'danger';
  targetType: string;
  targetId: string;
  targetName: string;
  summary: string;
  details: Record<string, unknown>;
}

export interface RateLimitResult {
  allowed: boolean;
  scope: 'burst' | 'daily';
  formKey?: DailyFormKey;
  subjectKey?: string;
  limit: number;
  used: number;
  remaining: number;
  resetAt: string;
  retryAfterSeconds: number;
  waitLabel: string;
  message: string;
}

const MAX_STORE_KEYS = 10_000;
const MAX_GATEWAY_AUDIT_LOGS = 500;
const PERSIST_STATE_PATH = path.join(os.tmpdir(), 'techythrone-ratelimit-state.json');

interface RateLimitSingleton {
  burstStore: Map<string, BurstEntry>;
  dailyStore: Map<string, DailyEntry>;
  blockedTrackerStore: Map<string, BlockedTrackerEntry>;
  alertStore: Map<string, RateLimitAlertRecord>;
  unlockVersionStore: Map<string, number>;
  gatewayAuditStore: GatewayAuditEntry[];
  hydrated: boolean;
  testMode: boolean;
}

const g = globalThis as typeof globalThis & {
  __techyRateLimitSingleton?: RateLimitSingleton;
};

if (!g.__techyRateLimitSingleton) {
  g.__techyRateLimitSingleton = {
    burstStore: new Map<string, BurstEntry>(),
    dailyStore: new Map<string, DailyEntry>(),
    blockedTrackerStore: new Map<string, BlockedTrackerEntry>(),
    alertStore: new Map<string, RateLimitAlertRecord>(),
    unlockVersionStore: new Map<string, number>(),
    gatewayAuditStore: [],
    hydrated: false,
    testMode: false,
  };
}

const singleton = g.__techyRateLimitSingleton;
const burstStore = singleton.burstStore;
const dailyStore = singleton.dailyStore;
const blockedTrackerStore = singleton.blockedTrackerStore;
const alertStore = singleton.alertStore;
const unlockVersionStore = singleton.unlockVersionStore;
const gatewayAuditStore = singleton.gatewayAuditStore;

function ensureStoresHydrated(): void {
  if (singleton.hydrated || singleton.testMode) return;
  singleton.hydrated = true;
  try {
    if (!fs.existsSync(PERSIST_STATE_PATH)) return;
    const raw = fs.readFileSync(PERSIST_STATE_PATH, 'utf-8');
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, any>;
    const now = Date.now();
    const { dateKey } = getCalendarDayBounds(now);

    if (Array.isArray(parsed.daily)) {
      for (const [k, v] of parsed.daily) {
        if (v && v.resetAt > now && v.dateKey === dateKey) {
          dailyStore.set(String(k), v);
        }
      }
    }
    if (Array.isArray(parsed.blocked)) {
      for (const [k, v] of parsed.blocked) {
        if (v && v.dateKey === dateKey) {
          blockedTrackerStore.set(String(k), v);
        }
      }
    }
    if (Array.isArray(parsed.alerts)) {
      for (const [k, v] of parsed.alerts) {
        if (v && (v.dateKey === dateKey || v.status === 'active')) {
          alertStore.set(String(k), v);
        }
      }
    }
    if (Array.isArray(parsed.unlockVersions)) {
      for (const [k, v] of parsed.unlockVersions) {
        if (typeof k === 'string' && k.startsWith(dateKey + ':') && typeof v === 'number') {
          unlockVersionStore.set(k, v);
        }
      }
    }
    if (Array.isArray(parsed.gatewayAudits)) {
      for (const item of parsed.gatewayAudits) {
        if (item && typeof item === 'object' && gatewayAuditStore.length < MAX_GATEWAY_AUDIT_LOGS) {
          gatewayAuditStore.push(item);
        }
      }
    }
  } catch {
    // Ignore corrupt cache files safely
  }
}

function persistRateLimitState(): void {
  if (singleton.testMode) return;
  try {
    const payload = JSON.stringify({
      daily: Array.from(dailyStore.entries()),
      blocked: Array.from(blockedTrackerStore.entries()),
      alerts: Array.from(alertStore.entries()),
      unlockVersions: Array.from(unlockVersionStore.entries()),
      gatewayAudits: gatewayAuditStore.slice(0, MAX_GATEWAY_AUDIT_LOGS),
    });
    fs.writeFileSync(PERSIST_STATE_PATH, payload, 'utf-8');
  } catch {
    // Non-fatal in read-only runtimes
  }
}

function pruneStoreIfNeeded<T>(
  store: Map<string, T>,
  isExpired: (entry: T, now: number) => boolean,
  now: number
): void {
  if (store.size < MAX_STORE_KEYS) return;
  for (const [k, v] of store.entries()) {
    if (isExpired(v, now)) {
      store.delete(k);
    }
  }
  // Hard cap: evict oldest keys if an attacker floods unique spoofed IPs
  while (store.size >= MAX_STORE_KEYS) {
    const oldestKey = store.keys().next().value;
    if (oldestKey === undefined) break;
    store.delete(oldestKey);
  }
}

export function getCalendarDayBounds(nowMs = Date.now()): {
  dateKey: string;
  resetAtMs: number;
  resetAtIso: string;
  retryAfterSeconds: number;
} {
  const now = new Date(nowMs);
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const dateKey = `${year}-${month}-${day}`;

  const nextMidnight = new Date(year, now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  const resetAtMs = nextMidnight.getTime();
  const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));

  return {
    dateKey,
    resetAtMs,
    resetAtIso: nextMidnight.toISOString(),
    retryAfterSeconds,
  };
}

export function formatWaitDuration(retryAfterSeconds: number): string {
  const secs = Math.max(1, Math.ceil(retryAfterSeconds));
  if (secs < 60) {
    return `${secs} second${secs === 1 ? '' : 's'}`;
  }
  const totalMins = Math.ceil(secs / 60);
  if (totalMins < 60) {
    return `${totalMins} minute${totalMins === 1 ? '' : 's'}`;
  }
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (mins === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${mins}m`;
}

export function isAdminRoleName(role?: string | null, userId?: string | null): boolean {
  const uid = String(userId || '').trim().toUpperCase();
  if (uid === 'EMP001') return true;
  const clean = String(role || '')
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
  return clean === 'superadmin' || clean === 'admin' || clean === 'administrator';
}

export function extractClientIp(
  headersOrReq:
    | Request
    | Headers
    | Record<string, string | string[] | undefined>
    | null
    | undefined,
  explicitIp?: string | null
): string {
  if (explicitIp && String(explicitIp).trim()) {
    return sanitizeIpString(explicitIp);
  }

  let getHeader: (name: string) => string | null = () => null;
  if (headersOrReq) {
    if (typeof Request !== 'undefined' && headersOrReq instanceof Request) {
      getHeader = (n) => headersOrReq.headers.get(n);
    } else if (typeof Headers !== 'undefined' && headersOrReq instanceof Headers) {
      getHeader = (n) => headersOrReq.get(n);
    } else if (typeof headersOrReq === 'object') {
      const rec = headersOrReq as Record<string, string | string[] | undefined>;
      getHeader = (n) => {
        const val = rec[n] ?? rec[n.toLowerCase()];
        if (Array.isArray(val)) return val[0] || null;
        return typeof val === 'string' ? val : null;
      };
    }
  }

  // Prefer Express trusted-proxy header if attached by server.ts, then x-forwarded-for / x-real-ip
  const internalIp = getHeader('x-techy-client-ip');
  if (internalIp) return sanitizeIpString(internalIp);

  const xff = getHeader('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return sanitizeIpString(first);
  }

  const realIp = getHeader('x-real-ip') || getHeader('cf-connecting-ip');
  if (realIp) return sanitizeIpString(realIp);

  return 'local-client';
}

function sanitizeIpString(raw: string): string {
  return (
    String(raw || '')
      .trim()
      .replace(/^::ffff:/i, '')
      .replace(/[^a-zA-Z0-9.:_-]/g, '')
      .slice(0, 64) || 'local-client'
  );
}

/**
 * Determine which daily 3/day form bucket (if any) applies to an API action.
 * Admins / Super Admins are exempt on management forms (Users, Tasks, Assets, Branches, Roles, Calendar, Settings).
 */
export function resolveDailyFormKeyForAction(
  action: string,
  callerRole?: string | null,
  callerUserId?: string | null
): DailyFormKey | null {
  const cleanAction = String(action || '').trim();
  const isAdmin = isAdminRoleName(callerRole, callerUserId);

  if (cleanAction === 'login') return 'login';
  if (cleanAction === 'submitLeave') return 'submitLeave';
  if (cleanAction === 'changePassword') return 'changePassword';

  // Management forms are exempt from 3/day cap for Admins & Super Admins
  if (cleanAction === 'updateEmployee' && !isAdmin) return 'profileUpdate';
  if (cleanAction === 'updateTaskStatus' && !isAdmin) return 'taskUpdate';

  return null;
}

/**
 * Determine burst traffic category for an HTTP route / API action.
 */
export function resolveBurstCategory(
  method: string,
  pathname: string,
  action?: string
): BurstCategory {
  const cleanAction = String(action || '').trim();
  if (cleanAction === 'login') return 'login';

  const upperMethod = String(method || 'GET').toUpperCase();
  if (upperMethod === 'GET' || upperMethod === 'HEAD' || upperMethod === 'OPTIONS') {
    return 'read';
  }

  // Read-only POST actions on /api (e.g. getEmployees, getAttendance, getProfile)
  if (
    pathname === '/api' &&
    cleanAction &&
    (cleanAction.startsWith('get') ||
      cleanAction === 'logout' ||
      cleanAction === 'checkFormRateLimitStatus')
  ) {
    return 'read';
  }

  return 'write';
}

/**
 * Check and consume one slot from the sliding-window anti-flood burst limiter.
 */
export function checkBurstRateLimit(
  clientIp: string,
  category: BurstCategory,
  nowMs = Date.now()
): RateLimitResult {
  const cfg = BURST_LIMITS[category];
  const key = `burst:${category}:${sanitizeIpString(clientIp)}`;

  pruneStoreIfNeeded(
    burstStore,
    (entry, now) => now - entry.lastSeen > cfg.windowMs * 2,
    nowMs
  );

  const windowStart = nowMs - cfg.windowMs;
  let entry = burstStore.get(key);
  if (!entry) {
    entry = { timestamps: [], lastSeen: nowMs };
    burstStore.set(key, entry);
  }

  // Filter timestamps inside active sliding window
  entry.timestamps = entry.timestamps.filter((ts) => ts > windowStart);
  entry.lastSeen = nowMs;

  if (entry.timestamps.length >= cfg.max) {
    const oldestInWindow = entry.timestamps[0] || nowMs;
    const resetAtMs = oldestInWindow + cfg.windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));
    const waitLabel = formatWaitDuration(retryAfterSeconds);

    return {
      allowed: false,
      scope: 'burst',
      limit: cfg.max,
      used: entry.timestamps.length,
      remaining: 0,
      resetAt: new Date(resetAtMs).toISOString(),
      retryAfterSeconds,
      waitLabel,
      message: `Too many requests detected. Please wait ${waitLabel} before trying again.`,
    };
  }

  entry.timestamps.push(nowMs);
  const used = entry.timestamps.length;
  const remaining = Math.max(0, cfg.max - used);

  return {
    allowed: true,
    scope: 'burst',
    limit: cfg.max,
    used,
    remaining,
    resetAt: new Date(nowMs + cfg.windowMs).toISOString(),
    retryAfterSeconds: 0,
    waitLabel: '',
    message: '',
  };
}

function buildDailySubjectKeys(
  formKey: DailyFormKey,
  subjectId: string,
  clientIp?: string
): string[] {
  const keys: string[] = [];
  const cleanSubject = String(subjectId || '').trim().toLowerCase();
  const cleanIp = clientIp ? sanitizeIpString(clientIp) : '';

  if (cleanSubject) {
    // Strictly scope the 3/day quota per user account (email for login, userId for forms)
    // so users sharing a browser, laptop, or office Wi-Fi IP never lock each other out.
    keys.push(`daily:${formKey}:subj:${cleanSubject}`);
  } else if (cleanIp) {
    keys.push(`daily:${formKey}:ip:${cleanIp}`);
  }
  return keys;
}

function normalizeTrackerSubject(subjectId?: string | null, clientIp?: string | null): string {
  const cleanSubj = String(subjectId || '').trim().toLowerCase();
  if (cleanSubj) return cleanSubj;
  const cleanIp = clientIp ? sanitizeIpString(clientIp) : 'local-client';
  return `ip:${cleanIp}`;
}

export function recordGatewayAuditLog(entry: Omit<GatewayAuditEntry, 'logId' | 'timestamp' | 'dateKey'> & {
  logId?: string;
  timestamp?: string;
  dateKey?: string;
}): GatewayAuditEntry {
  ensureStoresHydrated();
  const nowIso = entry.timestamp || new Date().toISOString();
  const dateKey = entry.dateKey || nowIso.slice(0, 10);
  const record: GatewayAuditEntry = {
    logId:
      entry.logId ||
      `GW-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    timestamp: nowIso,
    dateKey,
    actorId: String(entry.actorId || 'SYSTEM'),
    actorName: String(entry.actorName || 'System Gateway'),
    actorRole: String(entry.actorRole || 'system'),
    module: String(entry.module || 'Security'),
    action: String(entry.action || 'EVENT'),
    actionLabel: String(entry.actionLabel || entry.action || 'Security Event'),
    severity: entry.severity || 'info',
    targetType: String(entry.targetType || ''),
    targetId: String(entry.targetId || ''),
    targetName: String(entry.targetName || ''),
    summary: String(entry.summary || ''),
    details: entry.details || {},
  };
  gatewayAuditStore.unshift(record);
  if (gatewayAuditStore.length > MAX_GATEWAY_AUDIT_LOGS) {
    gatewayAuditStore.length = MAX_GATEWAY_AUDIT_LOGS;
  }
  persistRateLimitState();
  return record;
}

export function getGatewayAuditLogs(): GatewayAuditEntry[] {
  ensureStoresHydrated();
  return gatewayAuditStore.map((item) => ({ ...item, details: { ...item.details } }));
}

/**
 * Inspect whether a user/IP has already hit the 3/day quota on a required form
 * without incrementing the counter yet.
 */
export function checkDailyFormLimit(
  formKey: DailyFormKey,
  subjectId: string,
  clientIp?: string,
  nowMs = Date.now(),
  limit = DAILY_FORM_LIMIT
): RateLimitResult {
  ensureStoresHydrated();
  const { dateKey, resetAtIso, retryAfterSeconds } = getCalendarDayBounds(nowMs);
  const waitLabel = formatWaitDuration(retryAfterSeconds);
  const cleanSubject = String(subjectId || '').trim().toLowerCase();
  const keys = buildDailySubjectKeys(formKey, subjectId, clientIp);

  let highestUsed = 0;
  for (const key of keys) {
    const entry = dailyStore.get(key);
    if (entry && entry.dateKey === dateKey) {
      if (entry.count > highestUsed) highestUsed = entry.count;
    }
  }

  if (highestUsed >= limit) {
    const label = DAILY_FORM_LABELS[formKey] || 'Form submissions';
    const message =
      formKey === 'login'
        ? (cleanSubject
            ? `Daily login attempt limit reached for ${cleanSubject} (${limit}/${limit} failed attempts today). Try again at 12:00 AM (in ${waitLabel}).`
            : `Daily login attempt limit reached (${limit}/${limit} failed attempts today). Try again at 12:00 AM (in ${waitLabel}).`)
        : `Daily submission limit reached for ${label} (${limit}/${limit} used today). You can submit again at 12:00 AM (in ${waitLabel}).`;

    return {
      allowed: false,
      scope: 'daily',
      formKey,
      subjectKey: cleanSubject,
      limit,
      used: highestUsed,
      remaining: 0,
      resetAt: resetAtIso,
      retryAfterSeconds,
      waitLabel,
      message,
    };
  }

  return {
    allowed: true,
    scope: 'daily',
    formKey,
    subjectKey: cleanSubject,
    limit,
    used: highestUsed,
    remaining: Math.max(0, limit - highestUsed),
    resetAt: resetAtIso,
    retryAfterSeconds: 0,
    waitLabel: '',
    message: '',
  };
}

/**
 * Record one completed daily form submission (or failed login attempt).
 */
export function recordDailyFormSubmission(
  formKey: DailyFormKey,
  subjectId: string,
  clientIp?: string,
  nowMs = Date.now(),
  limit = DAILY_FORM_LIMIT
): RateLimitResult {
  ensureStoresHydrated();
  const { dateKey, resetAtMs, resetAtIso, retryAfterSeconds } = getCalendarDayBounds(nowMs);
  pruneStoreIfNeeded(dailyStore, (entry, now) => entry.resetAt <= now, nowMs);

  const cleanSubject = String(subjectId || '').trim().toLowerCase();
  const keys = buildDailySubjectKeys(formKey, subjectId, clientIp);
  let highestUsed = 0;

  for (const key of keys) {
    const existing = dailyStore.get(key);
    if (existing && existing.dateKey === dateKey) {
      existing.count += 1;
      existing.resetAt = resetAtMs;
      if (existing.count > highestUsed) highestUsed = existing.count;
    } else {
      dailyStore.set(key, { count: 1, dateKey, resetAt: resetAtMs });
      if (1 > highestUsed) highestUsed = 1;
    }
  }

  persistRateLimitState();

  const remaining = Math.max(0, limit - highestUsed);
  const waitLabel = formatWaitDuration(retryAfterSeconds);

  return {
    allowed: highestUsed <= limit,
    scope: 'daily',
    formKey,
    subjectKey: cleanSubject,
    limit,
    used: highestUsed,
    remaining,
    resetAt: resetAtIso,
    retryAfterSeconds: remaining === 0 ? retryAfterSeconds : 0,
    waitLabel: remaining === 0 ? waitLabel : '',
    message: '',
  };
}

/**
 * Immediately notify Admins when an account reaches 3/3 failed login attempts today
 * so the Admin sees the active alert and exact Login ID even before blocked retries happen.
 */
export function recordLoginLimitReached(params: {
  email: string;
  clientIp?: string;
  userId?: string;
  userName?: string;
  userRole?: string;
  nowMs?: number;
}): RateLimitAlertRecord {
  ensureStoresHydrated();
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const { dateKey } = getCalendarDayBounds(nowMs);
  const cleanEmail = String(params.email || '').trim().toLowerCase();
  const cleanSubject = normalizeTrackerSubject(cleanEmail, params.clientIp);
  const cleanIp = params.clientIp ? sanitizeIpString(params.clientIp) : '';
  const trackerKey = `${dateKey}:login:${cleanSubject}`;

  const existingAlert = alertStore.get(trackerKey);
  const currentUnlockVer = unlockVersionStore.get(trackerKey) || 0;
  const resolvedUserId = String(params.userId || existingAlert?.userId || '').trim();
  const resolvedEmail = String(params.email || existingAlert?.email || cleanEmail).trim().toLowerCase();
  const resolvedName = String(
    params.userName ||
      existingAlert?.userName ||
      resolvedEmail ||
      cleanSubject
  ).trim();
  const resolvedRole = String(params.userRole || existingAlert?.userRole || '').trim();
  const isNewAlert = !existingAlert || existingAlert.status !== 'active';

  const alert: RateLimitAlertRecord = {
    alertId:
      existingAlert?.alertId ||
      `RLA-${dateKey.replace(/-/g, '')}-LOGIN-${cleanSubject.replace(/[^a-z0-9]/gi, '').slice(0, 12).toUpperCase() || 'USR'}`,
    dateKey,
    formKey: 'login',
    formLabel: DAILY_FORM_LABELS.login,
    subjectKey: cleanSubject,
    clientIp: cleanIp || existingAlert?.clientIp || '',
    userId: resolvedUserId,
    userName: resolvedName,
    userRole: resolvedRole,
    email: resolvedEmail || cleanSubject,
    blockedAttempts: Math.max(0, existingAlert?.blockedAttempts || 0),
    repeatCount: Math.max(0, existingAlert?.repeatCount || 0),
    firstBlockedAt: existingAlert?.firstBlockedAt || nowIso,
    lastBlockedAt: nowIso,
    status: 'active',
    resolvedBy: '',
    resolvedByName: '',
    resolvedAt: '',
    unlockVersion: Math.max(existingAlert?.unlockVersion || 0, currentUnlockVer),
  };

  alertStore.set(trackerKey, alert);

  if (isNewAlert) {
    const loginId = resolvedEmail || cleanSubject;
    const displaySubject =
      resolvedName && loginId && resolvedName.toLowerCase() !== loginId.toLowerCase()
        ? `${resolvedName} (Login ID: ${loginId})`
        : `Login ID "${loginId}"`;

    recordGatewayAuditLog({
      timestamp: nowIso,
      dateKey,
      actorId: resolvedUserId || cleanSubject,
      actorName: resolvedName || cleanSubject,
      actorRole: resolvedRole || 'guest',
      module: 'Rate Limits',
      action: 'RATE_LIMIT_LOGIN_LOCKED',
      actionLabel: 'Login Limit Reached (3/3)',
      severity: 'warning',
      targetType: 'RateLimit',
      targetId: cleanSubject,
      targetName: `${DAILY_FORM_LABELS.login} (${loginId})`,
      summary: `${displaySubject} reached 3/3 failed login attempts today and is now locked until reset.`,
      details: {
        alertId: alert.alertId,
        formKey: 'login',
        formLabel: DAILY_FORM_LABELS.login,
        subjectKey: cleanSubject,
        loginId,
        email: resolvedEmail || cleanSubject,
        ...(resolvedUserId ? { userId: resolvedUserId } : {}),
        ...(resolvedRole ? { userRole: resolvedRole } : {}),
        clientIp: alert.clientIp,
        limit: DAILY_FORM_LIMIT,
        used: DAILY_FORM_LIMIT,
      },
    });
  } else {
    persistRateLimitState();
  }

  return { ...alert };
}

/**
 * Track attempts made AFTER hitting the daily limit.
 * - For login: alerts Admins immediately whenever the account exceeds 3/3 and is retried (blockedAttempts >= 1).
 * - For user forms: alerts Admins when a user repeatedly tries after seeing the limit block (blockedAttempts >= 2).
 */
export function recordBlockedDailyAttempt(params: {
  formKey: DailyFormKey;
  subjectId: string;
  clientIp?: string;
  userId?: string;
  userName?: string;
  userRole?: string;
  email?: string;
  nowMs?: number;
}): {
  blockedAttempts: number;
  repeatCount: number;
  alertTriggered: boolean;
  alert: RateLimitAlertRecord | null;
} {
  ensureStoresHydrated();
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const { dateKey } = getCalendarDayBounds(nowMs);
  const cleanSubject = normalizeTrackerSubject(
    params.subjectId || params.email || params.userId,
    params.clientIp
  );
  const cleanIp = params.clientIp ? sanitizeIpString(params.clientIp) : '';
  const trackerKey = `${dateKey}:${params.formKey}:${cleanSubject}`;

  pruneStoreIfNeeded(
    blockedTrackerStore,
    (entry) => entry.dateKey !== dateKey,
    nowMs
  );
  pruneStoreIfNeeded(
    alertStore,
    (entry) => entry.dateKey !== dateKey && entry.status !== 'active',
    nowMs
  );

  let tracker = blockedTrackerStore.get(trackerKey);
  if (!tracker || tracker.dateKey !== dateKey) {
    tracker = {
      blockedAttempts: 1,
      dateKey,
      firstBlockedAt: nowIso,
      lastBlockedAt: nowIso,
      lastMs: nowMs,
    };
  } else {
    tracker.blockedAttempts += 1;
    tracker.lastBlockedAt = nowIso;
    tracker.lastMs = nowMs;
  }
  blockedTrackerStore.set(trackerKey, tracker);

  const isLoginForm = params.formKey === 'login';
  const repeatCount = isLoginForm
    ? tracker.blockedAttempts
    : Math.max(0, tracker.blockedAttempts - 1);

  if (!isLoginForm && tracker.blockedAttempts < 2) {
    persistRateLimitState();
    return {
      blockedAttempts: tracker.blockedAttempts,
      repeatCount: 0,
      alertTriggered: false,
      alert: null,
    };
  }

  const formLabel = DAILY_FORM_LABELS[params.formKey] || params.formKey;
  const existingAlert = alertStore.get(trackerKey);
  const currentUnlockVer = unlockVersionStore.get(trackerKey) || 0;
  const resolvedUserId = String(
    params.userId || existingAlert?.userId || (!isLoginForm ? params.subjectId : '')
  ).trim();
  const resolvedEmail = String(
    params.email || existingAlert?.email || (isLoginForm ? params.subjectId : '')
  ).trim();
  const resolvedName = String(
    params.userName ||
      existingAlert?.userName ||
      resolvedEmail ||
      resolvedUserId ||
      cleanSubject
  ).trim();
  const resolvedRole = String(params.userRole || existingAlert?.userRole || '').trim();

  const alert: RateLimitAlertRecord = {
    alertId:
      existingAlert?.alertId ||
      `RLA-${dateKey.replace(/-/g, '')}-${params.formKey.toUpperCase()}-${cleanSubject.replace(/[^a-z0-9]/gi, '').slice(0, 12).toUpperCase() || 'IP'}`,
    dateKey,
    formKey: params.formKey,
    formLabel,
    subjectKey: cleanSubject,
    clientIp: cleanIp || existingAlert?.clientIp || '',
    userId: resolvedUserId,
    userName: resolvedName,
    userRole: resolvedRole,
    email: resolvedEmail,
    blockedAttempts: tracker.blockedAttempts,
    repeatCount,
    firstBlockedAt: existingAlert?.firstBlockedAt || tracker.firstBlockedAt,
    lastBlockedAt: nowIso,
    status: 'active',
    resolvedBy: '',
    resolvedByName: '',
    resolvedAt: '',
    unlockVersion: Math.max(existingAlert?.unlockVersion || 0, currentUnlockVer),
  };
  alertStore.set(trackerKey, alert);

  const shouldAuditMilestone = isLoginForm
    ? (tracker.blockedAttempts === 1 || tracker.blockedAttempts === 3 || tracker.blockedAttempts === 5 || tracker.blockedAttempts === 10 || tracker.blockedAttempts === 25)
    : (tracker.blockedAttempts === 2 || tracker.blockedAttempts === 5 || tracker.blockedAttempts === 10 || tracker.blockedAttempts === 25);

  if (shouldAuditMilestone) {
    const loginId = isLoginForm ? (resolvedEmail || cleanSubject) : '';
    const displaySubject =
      isLoginForm
        ? (resolvedName && loginId && resolvedName.toLowerCase() !== loginId.toLowerCase()
            ? `${resolvedName} (Login ID: ${loginId})`
            : `Login ID "${loginId}"`)
        : `${resolvedName || cleanSubject}${resolvedUserId && resolvedName !== resolvedUserId ? ` (${resolvedUserId})` : ''}`;

    recordGatewayAuditLog({
      timestamp: nowIso,
      dateKey,
      actorId: resolvedUserId || cleanSubject,
      actorName: resolvedName || cleanSubject,
      actorRole: resolvedRole || (isLoginForm ? 'guest' : 'user'),
      module: 'Rate Limits',
      action: 'RATE_LIMIT_REPEAT_BLOCKED',
      actionLabel: 'Repeat Limit Violation',
      severity: repeatCount >= 5 ? 'danger' : 'warning',
      targetType: 'RateLimit',
      targetId: cleanSubject,
      targetName: `${formLabel} (${loginId || resolvedName || cleanSubject})`,
      summary: `${displaySubject} repeatedly attempted ${formLabel} after reaching the 3/day limit (${repeatCount} blocked ${repeatCount === 1 ? 'retry' : 'retries'} today).`,
      details: {
        alertId: alert.alertId,
        formKey: params.formKey,
        formLabel,
        subjectKey: cleanSubject,
        ...(loginId ? { loginId } : {}),
        ...(resolvedEmail ? { email: resolvedEmail } : {}),
        ...(resolvedUserId ? { userId: resolvedUserId } : {}),
        ...(resolvedRole ? { userRole: resolvedRole } : {}),
        clientIp: alert.clientIp,
        blockedAttempts: tracker.blockedAttempts,
        repeatCount,
      },
    });
  } else {
    persistRateLimitState();
  }

  return {
    blockedAttempts: tracker.blockedAttempts,
    repeatCount,
    alertTriggered: true,
    alert: { ...alert },
  };
}

export function getRateLimitAlerts(
  includeResolved = false,
  nowMs = Date.now()
): RateLimitAlertRecord[] {
  ensureStoresHydrated();
  const { dateKey } = getCalendarDayBounds(nowMs);
  const out: RateLimitAlertRecord[] = [];
  for (const alert of alertStore.values()) {
    if (alert.dateKey !== dateKey && alert.status !== 'active') continue;
    if (!includeResolved && alert.status !== 'active') continue;
    out.push({ ...alert });
  }
  out.sort((a, b) => {
    if (a.status === 'active' && b.status !== 'active') return -1;
    if (a.status !== 'active' && b.status === 'active') return 1;
    return String(b.lastBlockedAt).localeCompare(String(a.lastBlockedAt));
  });
  return out;
}

export function getFormRateLimitUnlockVersion(
  formKey: DailyFormKey,
  subjectId: string,
  nowMs = Date.now()
): number {
  ensureStoresHydrated();
  const { dateKey } = getCalendarDayBounds(nowMs);
  const cleanSubject = String(subjectId || '').trim().toLowerCase();
  if (!cleanSubject) return 0;
  return unlockVersionStore.get(`${dateKey}:${formKey}:${cleanSubject}`) || 0;
}

/**
 * Grant ANY user or admin 3 fresh submissions/login attempts today for a blocked form (or 'all' forms)
 * and mark matching alerts as unlocked.
 */
export function unlockDailyFormQuota(params: {
  formKey: DailyFormKey | 'all';
  subjectKey: string;
  altSubjectKey?: string;
  clientIp?: string;
  adminId: string;
  adminName?: string;
  adminRole?: string;
  nowMs?: number;
  skipAuditLog?: boolean;
}): {
  unlocked: boolean;
  unlockVersion: number;
  alert: RateLimitAlertRecord | null;
} {
  ensureStoresHydrated();
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const { dateKey } = getCalendarDayBounds(nowMs);
  const cleanSubj = normalizeTrackerSubject(params.subjectKey, params.clientIp);
  const cleanAlt = String(params.altSubjectKey || '').trim().toLowerCase();
  const candidateSubjects = Array.from(new Set([cleanSubj, cleanAlt].filter(Boolean)));
  const formsToClear: DailyFormKey[] =
    params.formKey === 'all' ? ALL_DAILY_FORM_KEYS : [params.formKey];

  let firstUpdatedAlert: RateLimitAlertRecord | null = null;

  const clearSingleQuota = (fKey: DailyFormKey, subj: string) => {
    const cleanS = String(subj || '').trim().toLowerCase();
    if (!cleanS) return;
    if (cleanS.startsWith('ip:')) {
      dailyStore.delete(`daily:${fKey}:ip:${cleanS.slice(3)}`);
    } else {
      dailyStore.delete(`daily:${fKey}:subj:${cleanS}`);
    }
    const tKey = `${dateKey}:${fKey}:${cleanS}`;
    blockedTrackerStore.delete(tKey);
    unlockVersionStore.set(tKey, nowMs);
  };

  for (const fKey of formsToClear) {
    for (const s of candidateSubjects) {
      clearSingleQuota(fKey, s);
    }
  }

  for (const [k, item] of alertStore.entries()) {
    if (!formsToClear.includes(item.formKey)) continue;
    if (item.dateKey !== dateKey && item.status !== 'active') continue;

    const itemSubj = String(item.subjectKey || '').trim().toLowerCase();
    const itemEmail = String(item.email || '').trim().toLowerCase();
    const itemUid = String(item.userId || '').trim().toLowerCase();
    const isMatch = candidateSubjects.some(
      (s) => s === itemSubj || (itemEmail && s === itemEmail) || (itemUid && s === itemUid)
    );
    if (!isMatch) continue;

    clearSingleQuota(item.formKey, itemSubj);
    if (item.formKey === 'login' && item.clientIp && item.clientIp !== 'local-client') {
      dailyStore.delete(`daily:login:ip:${sanitizeIpString(item.clientIp)}`);
    }

    if (item.status === 'active' || !firstUpdatedAlert) {
      item.status = 'unlocked';
      item.resolvedBy = params.adminId;
      item.resolvedByName = params.adminName || params.adminId;
      item.resolvedAt = nowIso;
      item.unlockVersion = nowMs;
      alertStore.set(k, item);
      if (!firstUpdatedAlert) firstUpdatedAlert = { ...item };
    }
  }

  if (params.clientIp && params.clientIp !== 'local-client' && formsToClear.includes('login')) {
    dailyStore.delete(`daily:login:ip:${sanitizeIpString(params.clientIp)}`);
  }

  if (!params.skipAuditLog) {
    const formLabel =
      params.formKey === 'all'
        ? 'All Login & Form Quotas'
        : DAILY_FORM_LABELS[params.formKey] || params.formKey;
    const resolvedEmail =
      firstUpdatedAlert?.email ||
      candidateSubjects.find((s) => s.includes('@')) ||
      '';
    const resolvedUid =
      firstUpdatedAlert?.userId ||
      candidateSubjects.find((s) => !s.includes('@') && !s.startsWith('ip:'))?.toUpperCase() ||
      '';
    const targetDisplay = firstUpdatedAlert?.userName || resolvedEmail || resolvedUid || cleanSubj;

    recordGatewayAuditLog({
      timestamp: nowIso,
      dateKey,
      actorId: params.adminId,
      actorName: params.adminName || params.adminId,
      actorRole: params.adminRole || 'admin',
      module: 'Rate Limits',
      action: 'RATE_LIMIT_OVERRIDE_GRANTED',
      actionLabel: 'Request Permission Granted',
      severity: 'success',
      targetType: 'RateLimit',
      targetId: cleanSubj,
      targetName: `${formLabel} (${targetDisplay})`,
      summary: `${params.adminName || params.adminId} reset today's ${formLabel} quota (0/3) for ${targetDisplay} to allow requesting again.`,
      details: {
        formKey: params.formKey,
        formLabel,
        subjectKey: cleanSubj,
        ...(resolvedEmail ? { loginId: resolvedEmail, email: resolvedEmail } : {}),
        ...(resolvedUid ? { userId: resolvedUid } : {}),
        ...(firstUpdatedAlert?.userRole ? { userRole: firstUpdatedAlert.userRole } : {}),
        unlockVersion: nowMs,
        alertId: firstUpdatedAlert?.alertId || '',
      },
    });
  } else {
    persistRateLimitState();
  }

  return {
    unlocked: true,
    unlockVersion: nowMs,
    alert: firstUpdatedAlert,
  };
}

export function dismissRateLimitAlert(params: {
  alertId?: string;
  formKey?: DailyFormKey;
  subjectKey?: string;
  adminId: string;
  adminName?: string;
  adminRole?: string;
  nowMs?: number;
  skipAuditLog?: boolean;
}): { dismissed: boolean; alert: RateLimitAlertRecord | null } {
  ensureStoresHydrated();
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const { dateKey } = getCalendarDayBounds(nowMs);

  let target: RateLimitAlertRecord | null = null;
  if (params.formKey && params.subjectKey) {
    const cleanSubj = normalizeTrackerSubject(params.subjectKey);
    target = alertStore.get(`${dateKey}:${params.formKey}:${cleanSubj}`) || null;
  }
  if (!target && params.alertId) {
    for (const item of alertStore.values()) {
      if (item.alertId === params.alertId) {
        target = item;
        break;
      }
    }
  }
  if (!target) {
    return { dismissed: false, alert: null };
  }

  target.status = 'dismissed';
  target.resolvedBy = params.adminId;
  target.resolvedByName = params.adminName || params.adminId;
  target.resolvedAt = nowIso;

  if (!params.skipAuditLog) {
    recordGatewayAuditLog({
      timestamp: nowIso,
      dateKey: target.dateKey,
      actorId: params.adminId,
      actorName: params.adminName || params.adminId,
      actorRole: params.adminRole || 'admin',
      module: 'Rate Limits',
      action: 'RATE_LIMIT_ALERT_DISMISSED',
      actionLabel: 'Rate-Limit Alert Dismissed',
      severity: 'info',
      targetType: 'RateLimit',
      targetId: target.subjectKey,
      targetName: `${target.formLabel} (${target.userName || target.subjectKey})`,
      summary: `${params.adminName || params.adminId} dismissed rate-limit alert for ${target.userName || target.subjectKey} (${target.formLabel}).`,
      details: {
        alertId: target.alertId,
        formKey: target.formKey,
        subjectKey: target.subjectKey,
        ...(target.email ? { loginId: target.email, email: target.email } : {}),
      },
    });
  } else {
    persistRateLimitState();
  }

  return { dismissed: true, alert: { ...target } };
}

/**
 * Clear failed login counter after a successful login.
 */
export function clearDailyFailedLogins(email: string, clientIp?: string, nowMs = Date.now()): void {
  ensureStoresHydrated();
  const keys = buildDailySubjectKeys('login', email, clientIp);
  for (const key of keys) {
    dailyStore.delete(key);
  }
  const { dateKey } = getCalendarDayBounds(nowMs);
  const cleanSubj = normalizeTrackerSubject(email, clientIp);
  blockedTrackerStore.delete(`${dateKey}:login:${cleanSubj}`);
  persistRateLimitState();
}

/**
 * Build a standardized HTTP 429 Too Many Requests Web Response with Retry-After and X-RateLimit-* headers.
 */
export function buildRateLimitResponse(
  result: RateLimitResult,
  repeatInfo?: {
    blockedAttempts?: number;
    repeatCount?: number;
    alertTriggered?: boolean;
  }
): Response {
  return Response.json(
    {
      success: false,
      statusCode: 429,
      errorCode: 'RATE_LIMITED',
      message: result.message,
      data: {
        rateLimited: true,
        scope: result.scope,
        formKey: result.formKey || null,
        subjectKey: result.subjectKey || '',
        ...(result.formKey === 'login' && result.subjectKey ? { email: result.subjectKey } : {}),
        limit: result.limit,
        used: result.used,
        remaining: 0,
        resetAt: result.resetAt,
        retryAfterSeconds: result.retryAfterSeconds,
        waitLabel: result.waitLabel,
        blockedAttempts: repeatInfo?.blockedAttempts ?? 1,
        repeatCount: repeatInfo?.repeatCount ?? 0,
        alertTriggered: Boolean(repeatInfo?.alertTriggered),
      },
    },
    {
      status: 429,
      headers: {
        'Cache-Control': 'no-store',
        'Retry-After': String(result.retryAfterSeconds),
        'X-RateLimit-Limit': String(result.limit),
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': result.resetAt,
      },
    }
  );
}

/**
 * Attach non-blocking rate-limit quota headers onto a Response when helpful.
 */
export function buildRateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': result.resetAt,
  };
}

/**
 * Reset all in-memory rate limit buckets (intended for automated tests).
 */
export function resetRateLimitStoresForTest(): void {
  singleton.testMode = true;
  singleton.hydrated = true;
  burstStore.clear();
  dailyStore.clear();
  blockedTrackerStore.clear();
  alertStore.clear();
  unlockVersionStore.clear();
  gatewayAuditStore.length = 0;
}
