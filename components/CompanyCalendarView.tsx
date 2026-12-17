'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Briefcase,
  Calendar as CalendarIcon,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import ScriptRunner from '@/components/ScriptRunner';

export type CalendarDayType = 'holiday' | 'working' | 'half_day' | 'event';

export interface CalendarEventRecord {
  id: string;
  date: string;
  type: CalendarDayType;
  title: string;
  notes?: string;
  updatedBy?: string;
  updatedByRole?: string;
  updatedAt?: string;
}

interface RoleRecord {
  roleId: string;
  roleName: string;
  hierarchy?: number;
  permissions?: string[];
  description?: string;
}

const CALENDAR_SCRIPTS = [
  '/js/device-lock.js',
  '/js/api.js',
  '/js/auth.js',
  '/js/rbac.js',
];

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const TYPE_META: Record<
  CalendarDayType,
  { label: string; shortLabel: string; impact: string; placeholder: string }
> = {
  holiday: {
    label: 'Holiday / Leave Day',
    shortLabel: 'Holiday',
    impact: 'Excluded from required working days and absence counts.',
    placeholder: 'e.g. Republic Day, Eid Holiday, Company Off',
  },
  working: {
    label: 'Working Day',
    shortLabel: 'Working Day',
    impact: 'Counts as a required working day (overrides default weekends).',
    placeholder: 'e.g. Special Working Saturday, Makeup Session',
  },
  half_day: {
    label: 'Half-Day',
    shortLabel: 'Half-Day',
    impact: 'Counts as a scheduled half-day working shift.',
    placeholder: 'e.g. Morning Half-Day, Festival Eve',
  },
  event: {
    label: 'Special Event',
    shortLabel: 'Event',
    impact: 'Visible across the company schedule without changing off-day rules.',
    placeholder: 'e.g. All-Hands Townhall, Hackathon, Orientation',
  },
};

const QUICK_TITLES: Record<CalendarDayType, string[]> = {
  holiday: ['Company Holiday', 'Public Holiday', 'Festival Leave', 'Campus Closed'],
  working: ['Special Working Saturday', 'Makeup Working Day', 'Full Working Day'],
  half_day: ['Half-Day Schedule', 'Festival Eve Half-Day', 'Early Dismissal'],
  event: ['All-Hands Townhall', 'Workshop Day', 'Team Review Day'],
};

function toIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatReadableDate(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function showAppToast(msg: string, type: 'success' | 'error' | 'info' = 'success') {
  if (typeof window !== 'undefined' && typeof (window as any).showToast === 'function') {
    (window as any).showToast(msg, type);
  }
}

export default function CompanyCalendarView({ portal }: { portal: 'admin' | 'student' }) {
  const now = useMemo(() => new Date(), []);
  const todayIso = useMemo(
    () => toIsoDate(now.getFullYear(), now.getMonth(), now.getDate()),
    [now]
  );

  const [scriptsReady, setScriptsReady] = useState(false);
  const [viewYear, setViewYear] = useState<number>(now.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(now.getMonth()); // 0-indexed
  const [events, setEvents] = useState<CalendarEventRecord[]>([]);
  const [weekendDays, setWeekendDays] = useState<number[]>([0, 6]);
  const [loading, setLoading] = useState<boolean>(true);
  const [filterType, setFilterType] = useState<'all' | CalendarDayType>('all');
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);

  const [canManage, setCanManage] = useState<boolean>(false);
  const [canDelegate, setCanDelegate] = useState<boolean>(false);
  const [currentRoleLabel, setCurrentRoleLabel] = useState<string>('');

  // Mark / Edit Day Modal state
  const [markModalOpen, setMarkModalOpen] = useState<boolean>(false);
  const [rangeMode, setRangeMode] = useState<boolean>(false);
  const [formDate, setFormDate] = useState<string>(todayIso);
  const [formEndDate, setFormEndDate] = useState<string>(todayIso);
  const [formType, setFormType] = useState<CalendarDayType>('holiday');
  const [formTitle, setFormTitle] = useState<string>('');
  const [formNotes, setFormNotes] = useState<string>('');
  const [savingMark, setSavingMark] = useState<boolean>(false);
  const [formError, setFormError] = useState<string>('');

  // Role Access Modal state (Super Admin & Admin)
  const [accessModalOpen, setAccessModalOpen] = useState<boolean>(false);
  const [rolesList, setRolesList] = useState<RoleRecord[]>([]);
  const [loadingRoles, setLoadingRoles] = useState<boolean>(false);
  const [togglingRoleId, setTogglingRoleId] = useState<string | null>(null);

  // Weekly Off Settings Modal state
  const [weeklyModalOpen, setWeeklyModalOpen] = useState<boolean>(false);
  const [draftWeekends, setDraftWeekends] = useState<number[]>([0, 6]);
  const [savingWeekends, setSavingWeekends] = useState<boolean>(false);

  const syncPermissions = useCallback(() => {
    if (typeof window === 'undefined') return false;
    const w = window as any;
    const session = typeof w.getSession === 'function' ? w.getSession() : null;
    if (!session || !session.userToken) {
      if (typeof w.checkAuth === 'function') w.checkAuth();
      return false;
    }
    setCanManage(typeof w.canManageCalendar === 'function' ? Boolean(w.canManageCalendar()) : false);
    setCanDelegate(
      typeof w.canDelegateCalendarAccess === 'function' ? Boolean(w.canDelegateCalendarAccess()) : false
    );
    setCurrentRoleLabel(String(session.userRole || '').replace(/[_-]+/g, ' '));
    return true;
  }, []);

  const loadCalendarData = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const w = window as any;
    const session = typeof w.getSession === 'function' ? w.getSession() : null;
    if (!session || !session.userToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [evRes, cfgRes] = await Promise.all([
        typeof w.getCalendarEvents === 'function' ? w.getCalendarEvents() : Promise.resolve(null),
        typeof w.getCalendarConfig === 'function' ? w.getCalendarConfig() : Promise.resolve(null),
      ]);
      if (evRes && evRes.success && Array.isArray(evRes.data)) {
        setEvents(evRes.data);
      } else if (typeof w.getCachedCalendarEvents === 'function') {
        setEvents(w.getCachedCalendarEvents());
      }
      if (cfgRes && cfgRes.success && cfgRes.data && Array.isArray(cfgRes.data.defaultWeekendDays)) {
        setWeekendDays(cfgRes.data.defaultWeekendDays);
      } else if (typeof w.getCachedCalendarConfig === 'function') {
        setWeekendDays(w.getCachedCalendarConfig().defaultWeekendDays || [0, 6]);
      }
    } catch (err) {
      console.error('[Calendar] Failed loading calendar data:', err);
      if (typeof w.getCachedCalendarEvents === 'function') {
        setEvents(w.getCachedCalendarEvents());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const handleScriptsReady = useCallback(() => {
    setScriptsReady(true);
    const hasValidSession = syncPermissions();
    if (!hasValidSession) {
      setLoading(false);
      return;
    }
    loadCalendarData();
    if (typeof window !== 'undefined' && typeof (window as any).getRoles === 'function') {
      (window as any).getRoles().then(() => syncPermissions()).catch(() => {});
    }
  }, [syncPermissions, loadCalendarData]);

  useEffect(() => {
    if (!scriptsReady || typeof window === 'undefined') return;
    const onRolesUpdated = () => syncPermissions();
    const onCalUpdated = () => loadCalendarData();
    window.addEventListener('techy_roles_updated', onRolesUpdated);
    window.addEventListener('techy_calendar_updated', onCalUpdated);
    return () => {
      window.removeEventListener('techy_roles_updated', onRolesUpdated);
      window.removeEventListener('techy_calendar_updated', onCalUpdated);
    };
  }, [scriptsReady, syncPermissions, loadCalendarData]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, CalendarEventRecord> = {};
    events.forEach((ev) => {
      if (ev && ev.date) map[String(ev.date).slice(0, 10)] = ev;
    });
    return map;
  }, [events]);

  const monthPrefix = useMemo(
    () => `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`,
    [viewYear, viewMonth]
  );

  // Build 35 or 42 day grid for the active month
  const calendarCells = useMemo(() => {
    const firstDow = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();
    const cells: Array<{
      iso: string;
      dayNumber: number;
      inCurrentMonth: boolean;
      dow: number;
      isToday: boolean;
      isDefaultWeekend: boolean;
      mark: CalendarEventRecord | null;
      isEffectiveWorking: boolean;
    }> = [];

    // Leading days from previous month
    const prevYear = viewMonth === 0 ? viewYear - 1 : viewYear;
    const prevMo = viewMonth === 0 ? 11 : viewMonth - 1;
    for (let i = firstDow - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const iso = toIsoDate(prevYear, prevMo, d);
      const dow = new Date(prevYear, prevMo, d).getDay();
      const mark = eventsByDate[iso] || null;
      const isDefaultWeekend = weekendDays.includes(dow);
      const isEffectiveWorking = mark
        ? mark.type === 'holiday'
          ? false
          : mark.type === 'working' || mark.type === 'half_day'
          ? true
          : !isDefaultWeekend
        : !isDefaultWeekend;
      cells.push({
        iso,
        dayNumber: d,
        inCurrentMonth: false,
        dow,
        isToday: iso === todayIso,
        isDefaultWeekend,
        mark,
        isEffectiveWorking,
      });
    }

    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = toIsoDate(viewYear, viewMonth, d);
      const dow = new Date(viewYear, viewMonth, d).getDay();
      const mark = eventsByDate[iso] || null;
      const isDefaultWeekend = weekendDays.includes(dow);
      const isEffectiveWorking = mark
        ? mark.type === 'holiday'
          ? false
          : mark.type === 'working' || mark.type === 'half_day'
          ? true
          : !isDefaultWeekend
        : !isDefaultWeekend;
      cells.push({
        iso,
        dayNumber: d,
        inCurrentMonth: true,
        dow,
        isToday: iso === todayIso,
        isDefaultWeekend,
        mark,
        isEffectiveWorking,
      });
    }

    // Trailing days to complete week row
    const remainder = cells.length % 7;
    const trailingNeeded = remainder === 0 ? 0 : 7 - remainder;
    const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
    const nextMo = viewMonth === 11 ? 0 : viewMonth + 1;
    for (let d = 1; d <= trailingNeeded; d++) {
      const iso = toIsoDate(nextYear, nextMo, d);
      const dow = new Date(nextYear, nextMo, d).getDay();
      const mark = eventsByDate[iso] || null;
      const isDefaultWeekend = weekendDays.includes(dow);
      const isEffectiveWorking = mark
        ? mark.type === 'holiday'
          ? false
          : mark.type === 'working' || mark.type === 'half_day'
          ? true
          : !isDefaultWeekend
        : !isDefaultWeekend;
      cells.push({
        iso,
        dayNumber: d,
        inCurrentMonth: false,
        dow,
        isToday: iso === todayIso,
        isDefaultWeekend,
        mark,
        isEffectiveWorking,
      });
    }

    return cells;
  }, [viewYear, viewMonth, eventsByDate, weekendDays, todayIso]);

  // Monthly KPIs
  const monthStats = useMemo(() => {
    const currentCells = calendarCells.filter((c) => c.inCurrentMonth);
    let workingDays = 0;
    let holidays = 0;
    let halfDays = 0;
    let specialEvents = 0;
    let workingOverrides = 0;

    currentCells.forEach((c) => {
      if (c.isEffectiveWorking) workingDays++;
      if (c.mark) {
        if (c.mark.type === 'holiday') holidays++;
        else if (c.mark.type === 'half_day') halfDays++;
        else if (c.mark.type === 'event') specialEvents++;
        else if (c.mark.type === 'working' && c.isDefaultWeekend) workingOverrides++;
      }
    });

    return { workingDays, holidays, halfDays, specialEvents, workingOverrides };
  }, [calendarCells]);

  // Agenda items for the active month
  const monthEvents = useMemo(() => {
    return events
      .filter((ev) => String(ev.date || '').startsWith(monthPrefix))
      .filter((ev) => (filterType === 'all' ? true : ev.type === filterType))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [events, monthPrefix, filterType]);

  const upcomingEvents = useMemo(() => {
    return events
      .filter((ev) => String(ev.date || '') >= todayIso)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 6);
  }, [events, todayIso]);

  const selectedDayCell = useMemo(() => {
    const mark = eventsByDate[selectedDate] || null;
    const parts = selectedDate.split('-').map(Number);
    const dow = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]).getDay() : 1;
    const isDefaultWeekend = weekendDays.includes(dow);
    const isWorking = mark
      ? mark.type === 'holiday'
        ? false
        : mark.type === 'working' || mark.type === 'half_day'
        ? true
        : !isDefaultWeekend
      : !isDefaultWeekend;
    return { iso: selectedDate, mark, isDefaultWeekend, isWorking };
  }, [selectedDate, eventsByDate, weekendDays]);

  const openMarkModalForDate = useCallback(
    (isoDate: string) => {
      const existing = eventsByDate[isoDate];
      setRangeMode(false);
      setFormDate(isoDate);
      setFormEndDate(isoDate);
      setFormError('');
      if (existing) {
        setFormType(existing.type);
        setFormTitle(existing.title || '');
        setFormNotes(existing.notes || '');
      } else {
        const parts = isoDate.split('-').map(Number);
        const dow = new Date(parts[0], parts[1] - 1, parts[2]).getDay();
        const isWknd = weekendDays.includes(dow);
        // Smart default: clicking a weekend defaults to Working Day override; clicking a weekday defaults to Holiday/Leave Day
        setFormType(isWknd ? 'working' : 'holiday');
        setFormTitle('');
        setFormNotes('');
      }
      setMarkModalOpen(true);
    },
    [eventsByDate, weekendDays]
  );

  const handleDateClick = (iso: string, inCurrentMonth: boolean) => {
    setSelectedDate(iso);
    if (!inCurrentMonth) {
      const [y, m] = iso.split('-').map(Number);
      setViewYear(y);
      setViewMonth(m - 1);
    }
    if (canManage) {
      openMarkModalForDate(iso);
    }
  };

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedDate(todayIso);
  };

  const handleSaveMark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setFormError('');

    const w = window as any;
    const cleanTitle = formTitle.trim() || TYPE_META[formType].label;

    if (rangeMode) {
      if (!formDate || !formEndDate) {
        setFormError('Please select both a start date and an end date.');
        return;
      }
      if (formEndDate < formDate) {
        setFormError('End date must be on or after the start date.');
        return;
      }
      const startObj = new Date(formDate + 'T00:00:00');
      const endObj = new Date(formEndDate + 'T00:00:00');
      const days = Math.round((endObj.getTime() - startObj.getTime()) / 86400000) + 1;
      if (days > 31) {
        setFormError('Date range cannot exceed 31 consecutive days.');
        return;
      }
    } else if (!formDate) {
      setFormError('Please select a date.');
      return;
    }

    setSavingMark(true);
    try {
      const res = rangeMode
        ? await w.saveCalendarBatch({
            startDate: formDate,
            endDate: formEndDate,
            type: formType,
            title: cleanTitle,
            notes: formNotes.trim(),
          })
        : await w.saveCalendarEvent({
            date: formDate,
            type: formType,
            title: cleanTitle,
            notes: formNotes.trim(),
          });

      if (res && res.success) {
        showAppToast(res.message || 'Calendar updated successfully.', 'success');
        setMarkModalOpen(false);
        setSelectedDate(formDate);
        const [y, m] = formDate.split('-').map(Number);
        setViewYear(y);
        setViewMonth(m - 1);
        await loadCalendarData();
      } else {
        setFormError((res && res.message) || 'Failed to save calendar mark.');
      }
    } catch (err: any) {
      setFormError(err?.message || 'Unexpected error while saving.');
    } finally {
      setSavingMark(false);
    }
  };

  const handleResetDate = async (isoDate: string) => {
    if (!canManage) return;
    const w = window as any;
    setSavingMark(true);
    try {
      const res = await w.deleteCalendarEvent(isoDate);
      if (res && res.success) {
        showAppToast(`Reset ${formatReadableDate(isoDate)} to default schedule.`, 'info');
        setMarkModalOpen(false);
        await loadCalendarData();
      } else {
        showAppToast((res && res.message) || 'Could not reset calendar day.', 'error');
      }
    } catch (err) {
      console.error(err);
      showAppToast('Failed to reset calendar day.', 'error');
    } finally {
      setSavingMark(false);
    }
  };

  const openRoleAccessModal = async () => {
    if (!canDelegate) return;
    setAccessModalOpen(true);
    setLoadingRoles(true);
    try {
      const w = window as any;
      const res = typeof w.getRoles === 'function' ? await w.getRoles() : null;
      let list: RoleRecord[] = [];
      if (res && res.success && Array.isArray(res.data)) {
        list = res.data;
      } else {
        try {
          list = JSON.parse(localStorage.getItem('techy_roles') || '[]');
        } catch {
          list = [];
        }
      }
      list.sort((a, b) => (Number(a.hierarchy) || 99) - (Number(b.hierarchy) || 99));
      setRolesList(list);
    } finally {
      setLoadingRoles(false);
    }
  };

  const handleToggleRoleCalendarAccess = async (role: RoleRecord) => {
    if (!canDelegate) return;
    const cleanId = String(role.roleId || '').toLowerCase().replace(/[\s_-]+/g, '');
    if (cleanId === 'superadmin' || cleanId === 'admin' || cleanId === 'administrator') return;

    const currentPerms = Array.isArray(role.permissions) ? [...role.permissions] : [];
    const currentlyAllowed = currentPerms.includes('calendar_management');
    const nextPerms = currentlyAllowed
      ? currentPerms.filter((p) => p !== 'calendar_management')
      : [...currentPerms, 'calendar_management'];

    setTogglingRoleId(role.roleId);
    try {
      const w = window as any;
      let res: any = null;
      if (typeof w.updateRolePermissions === 'function') {
        res = await w.updateRolePermissions(role.roleId, nextPerms);
      } else if (typeof w.apiCall === 'function') {
        res = await w.apiCall('updateRolePermissions', { roleId: role.roleId, permissions: nextPerms });
      }

      if (res && res.success) {
        // Keep localStorage cache synchronized immediately
        try {
          const cached = JSON.parse(localStorage.getItem('techy_roles') || '[]');
          const updated = cached.map((r: any) =>
            String(r.roleId || '').toLowerCase() === String(role.roleId || '').toLowerCase()
              ? { ...r, permissions: nextPerms }
              : r
          );
          localStorage.setItem('techy_roles', JSON.stringify(updated));
          window.dispatchEvent(new CustomEvent('techy_roles_updated'));
        } catch {}

        setRolesList((prev) =>
          prev.map((r) => (r.roleId === role.roleId ? { ...r, permissions: nextPerms } : r))
        );
        showAppToast(
          currentlyAllowed
            ? `Revoked calendar editing access from ${role.roleName}.`
            : `Granted calendar editing access to ${role.roleName}.`,
          'success'
        );
      } else {
        showAppToast((res && res.message) || 'Failed to update role permission.', 'error');
      }
    } catch (err) {
      console.error(err);
      showAppToast('Error updating calendar permission.', 'error');
    } finally {
      setTogglingRoleId(null);
    }
  };

  const openWeeklyOffModal = () => {
    if (!canManage) return;
    setDraftWeekends([...weekendDays]);
    setWeeklyModalOpen(true);
  };

  const toggleDraftWeekendDay = (dow: number) => {
    setDraftWeekends((prev) =>
      prev.includes(dow) ? prev.filter((d) => d !== dow) : [...prev, dow].sort((a, b) => a - b)
    );
  };

  const handleSaveWeeklyOffs = async () => {
    if (!canManage) return;
    setSavingWeekends(true);
    try {
      const w = window as any;
      const res = await w.saveCalendarConfig({ defaultWeekendDays: draftWeekends });
      if (res && res.success) {
        setWeekendDays([...draftWeekends]);
        setWeeklyModalOpen(false);
        showAppToast('Default weekly off-days updated.', 'success');
      } else {
        showAppToast((res && res.message) || 'Failed to save weekly off settings.', 'error');
      }
    } catch (err) {
      console.error(err);
      showAppToast('Error saving weekly off settings.', 'error');
    } finally {
      setSavingWeekends(false);
    }
  };

  const weekendSummaryText = useMemo(() => {
    if (weekendDays.length === 0) return 'No default weekly off-days';
    return weekendDays.map((d) => WEEKDAY_FULL[d]).join(' & ');
  }, [weekendDays]);

  return (
    <>
      <div className="cal-page">
        {/* Top Workspace Header */}
        <div className="cal-header">
          <div className="cal-header-copy">
            <h1 className="cal-title">Company Calendar</h1>
            <p className="cal-subtitle">
              Official working days, company holidays, half-days, and events
              <span aria-hidden="true"> · </span>
              <span>Weekly Off: {weekendSummaryText}</span>
              {currentRoleLabel ? (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className={canManage ? 'cal-access-edit' : 'cal-access-view'}>
                    {canManage ? 'Edit Access Enabled' : 'View Only'}
                  </span>
                </>
              ) : null}
            </p>
          </div>

          <div className="cal-header-actions">
            <button
              type="button"
              className="cal-btn cal-btn-ghost"
              onClick={() => loadCalendarData()}
              disabled={loading}
              title="Refresh calendar"
            >
              <RefreshCw size={15} className={loading ? 'cal-spin' : ''} aria-hidden="true" />
              <span>Refresh</span>
            </button>

            {canManage && (
              <button
                type="button"
                className="cal-btn cal-btn-secondary"
                onClick={openWeeklyOffModal}
              >
                <SlidersHorizontal size={15} aria-hidden="true" />
                <span>Weekly Offs</span>
              </button>
            )}

            {canDelegate && (
              <button
                type="button"
                className="cal-btn cal-btn-secondary"
                onClick={openRoleAccessModal}
              >
                <ShieldCheck size={15} aria-hidden="true" />
                <span>Manage Role Access</span>
              </button>
            )}

            {canManage && (
              <button
                type="button"
                className="cal-btn cal-btn-primary"
                onClick={() => openMarkModalForDate(selectedDate || todayIso)}
              >
                <Plus size={16} aria-hidden="true" />
                <span>Mark Day</span>
              </button>
            )}
          </div>
        </div>

        {/* Monthly KPI Summary Strip */}
        <div className="cal-kpi-grid">
          <div className="cal-kpi-card">
            <div className="cal-kpi-top">
              <span className="cal-kpi-label">Working Days</span>
              <span className="cal-kpi-icon is-working" aria-hidden="true">
                <Briefcase size={16} />
              </span>
            </div>
            <div className="cal-kpi-value">{monthStats.workingDays}</div>
            <div className="cal-kpi-foot">
              {monthStats.workingOverrides > 0
                ? `Includes ${monthStats.workingOverrides} special weekend working day${monthStats.workingOverrides > 1 ? 's' : ''}`
                : `Required days in ${MONTH_NAMES[viewMonth]}`}
            </div>
          </div>

          <div className="cal-kpi-card">
            <div className="cal-kpi-top">
              <span className="cal-kpi-label">Holidays &amp; Leave Days</span>
              <span className="cal-kpi-icon is-holiday" aria-hidden="true">
                <Sun size={16} />
              </span>
            </div>
            <div className="cal-kpi-value">{monthStats.holidays}</div>
            <div className="cal-kpi-foot">Excluded from attendance absence counts</div>
          </div>

          <div className="cal-kpi-card">
            <div className="cal-kpi-top">
              <span className="cal-kpi-label">Half-Days</span>
              <span className="cal-kpi-icon is-halfday" aria-hidden="true">
                <Clock size={16} />
              </span>
            </div>
            <div className="cal-kpi-value">{monthStats.halfDays}</div>
            <div className="cal-kpi-foot">Shortened shifts scheduled this month</div>
          </div>

          <div className="cal-kpi-card">
            <div className="cal-kpi-top">
              <span className="cal-kpi-label">Special Events</span>
              <span className="cal-kpi-icon is-event" aria-hidden="true">
                <Flag size={16} />
              </span>
            </div>
            <div className="cal-kpi-value">{monthStats.specialEvents}</div>
            <div className="cal-kpi-foot">Company briefings, trainings &amp; milestones</div>
          </div>
        </div>

        {/* Main Two-Column Calendar Workspace */}
        <div className="cal-workspace">
          {/* Left: Interactive Monthly Calendar Grid */}
          <section className="cal-board-card" aria-label="Monthly calendar">
            <div className="cal-board-toolbar">
              <div className="cal-month-nav">
                <button
                  type="button"
                  className="cal-icon-btn"
                  onClick={handlePrevMonth}
                  aria-label="Previous month"
                >
                  <ChevronLeft size={18} />
                </button>
                <h2 className="cal-month-heading">
                  {MONTH_NAMES[viewMonth]} <span className="cal-year-num">{viewYear}</span>
                </h2>
                <button
                  type="button"
                  className="cal-icon-btn"
                  onClick={handleNextMonth}
                  aria-label="Next month"
                >
                  <ChevronRight size={18} />
                </button>
                <button
                  type="button"
                  className="cal-today-btn"
                  onClick={handleJumpToday}
                >
                  Today
                </button>
              </div>

              <div className="cal-legend" aria-label="Calendar day status key">
                <span className="cal-legend-item">
                  <span className="cal-dot is-holiday" /> Holiday / Leave
                </span>
                <span className="cal-legend-item">
                  <span className="cal-dot is-working" /> Working Override
                </span>
                <span className="cal-legend-item">
                  <span className="cal-dot is-halfday" /> Half-Day
                </span>
                <span className="cal-legend-item">
                  <span className="cal-dot is-event" /> Event
                </span>
              </div>
            </div>

            {canManage && (
              <div className="cal-editor-hint">
                Click any date cell below to mark it as a Holiday/Leave Day, Working Day, Half-Day, or Event.
              </div>
            )}

            <div className="cal-weekdays-row" role="row">
              {WEEKDAY_SHORT.map((wd, idx) => (
                <div
                  key={wd}
                  className={`cal-weekday-head${weekendDays.includes(idx) ? ' is-weekend-col' : ''}`}
                  role="columnheader"
                >
                  {wd}
                </div>
              ))}
            </div>

            <div className="cal-grid" role="grid">
              {calendarCells.map((cell) => {
                const statusClass = cell.mark
                  ? `is-type-${cell.mark.type}`
                  : cell.isDefaultWeekend
                  ? 'is-weekend-off'
                  : 'is-normal-workday';
                const isSelected = cell.iso === selectedDate;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => handleDateClick(cell.iso, cell.inCurrentMonth)}
                    className={`cal-day-cell ${statusClass}${!cell.inCurrentMonth ? ' is-outside' : ''}${cell.isToday ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}${canManage ? ' is-editable' : ''}`}
                    aria-label={`${formatReadableDate(cell.iso)}${cell.mark ? `, ${cell.mark.title}` : ''}`}
                  >
                    <div className="cal-day-top">
                      <span className="cal-day-num">{cell.dayNumber}</span>
                      {cell.isToday && <span className="cal-today-dot" title="Today" />}
                    </div>

                    <div className="cal-day-body">
                      {cell.mark ? (
                        <>
                          <span className={`cal-day-type-tag is-${cell.mark.type}`}>
                            {TYPE_META[cell.mark.type].shortLabel}
                          </span>
                          <span className="cal-day-title">{cell.mark.title}</span>
                        </>
                      ) : cell.isDefaultWeekend ? (
                        <span className="cal-day-off-label">Weekly Off</span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Day Inspector Bar */}
            <div className="cal-selected-bar">
              <div className="cal-selected-info">
                <div className="cal-selected-date-line">
                  <strong>{formatReadableDate(selectedDayCell.iso)}</strong>
                  <span aria-hidden="true"> · </span>
                  <span
                    className={`cal-selected-status ${
                      selectedDayCell.mark
                        ? `is-${selectedDayCell.mark.type}`
                        : selectedDayCell.isWorking
                        ? 'is-working'
                        : 'is-off'
                    }`}
                  >
                    {selectedDayCell.mark
                      ? TYPE_META[selectedDayCell.mark.type].label
                      : selectedDayCell.isWorking
                      ? 'Standard Working Day'
                      : 'Default Weekly Off'}
                  </span>
                </div>
                <p className="cal-selected-desc">
                  {selectedDayCell.mark
                    ? `${selectedDayCell.mark.title}${selectedDayCell.mark.notes ? ` — ${selectedDayCell.mark.notes}` : ''}`
                    : selectedDayCell.isWorking
                    ? 'Regular attendance and office hours apply.'
                    : 'Non-working weekly off-day. No attendance required unless overridden.'}
                </p>
              </div>
              {canManage && (
                <div className="cal-selected-actions">
                  <button
                    type="button"
                    className="cal-btn cal-btn-secondary cal-btn-sm"
                    onClick={() => openMarkModalForDate(selectedDayCell.iso)}
                  >
                    {selectedDayCell.mark ? 'Edit Day' : 'Mark Day'}
                  </button>
                  {selectedDayCell.mark && (
                    <button
                      type="button"
                      className="cal-btn cal-btn-danger-ghost cal-btn-sm"
                      onClick={() => handleResetDate(selectedDayCell.iso)}
                    >
                      Reset
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Right: Monthly Schedule & Upcoming Holidays Panel */}
          <aside className="cal-agenda-card" aria-label="Monthly schedule ledger">
            <div className="cal-agenda-head">
              <div>
                <h3 className="cal-agenda-title">{MONTH_NAMES[viewMonth]} Schedule</h3>
                <p className="cal-agenda-sub">
                  {monthEvents.length} marked {monthEvents.length === 1 ? 'date' : 'dates'} in this view
                </p>
              </div>
            </div>

            {/* Interactive Category Filter Bar */}
            <div className="cal-filter-tabs" role="tablist" aria-label="Filter schedule by type">
              {(
                [
                  ['all', 'All'],
                  ['holiday', 'Holidays'],
                  ['working', 'Working'],
                  ['half_day', 'Half-Day'],
                  ['event', 'Events'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filterType === key}
                  className={`cal-filter-tab${filterType === key ? ' is-active' : ''}`}
                  onClick={() => setFilterType(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="cal-agenda-list">
              {loading ? (
                <div className="cal-agenda-empty">Loading schedule...</div>
              ) : monthEvents.length === 0 ? (
                <div className="cal-agenda-empty">
                  <CalendarDays size={26} className="cal-empty-icon" aria-hidden="true" />
                  <p className="cal-empty-title">No marked days in {MONTH_NAMES[viewMonth]}</p>
                  <p className="cal-empty-copy">
                    {canManage
                      ? 'Click any date on the calendar or use Mark Day to schedule holidays, working overrides, or events.'
                      : 'Standard weekday and weekly-off schedules apply for this month.'}
                  </p>
                  {canManage && (
                    <button
                      type="button"
                      className="cal-btn cal-btn-primary cal-btn-sm"
                      onClick={() => openMarkModalForDate(toIsoDate(viewYear, viewMonth, 1))}
                    >
                      <Plus size={14} aria-hidden="true" /> Mark First Day
                    </button>
                  )}
                </div>
              ) : (
                monthEvents.map((ev) => {
                  const [, mStr, dStr] = ev.date.split('-');
                  const shortMo = MONTH_NAMES[(parseInt(mStr, 10) || 1) - 1]?.slice(0, 3) || '';
                  return (
                    <div
                      key={ev.id || ev.date}
                      className={`cal-agenda-row is-${ev.type}${selectedDate === ev.date ? ' is-selected' : ''}`}
                      onClick={() => setSelectedDate(ev.date)}
                    >
                      <div className={`cal-agenda-datebox is-${ev.type}`}>
                        <span className="cal-agenda-mo">{shortMo}</span>
                        <span className="cal-agenda-dy">{dStr}</span>
                      </div>
                      <div className="cal-agenda-info">
                        <div className="cal-agenda-row-title">{ev.title}</div>
                        <div className="cal-agenda-meta">
                          <span>{TYPE_META[ev.type].label}</span>
                          {ev.updatedBy ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>By {ev.updatedBy}</span>
                            </>
                          ) : null}
                        </div>
                        {ev.notes ? <p className="cal-agenda-notes">{ev.notes}</p> : null}
                      </div>
                      {canManage && (
                        <div className="cal-agenda-row-actions">
                          <button
                            type="button"
                            className="cal-mini-btn"
                            title="Edit date"
                            onClick={(e) => {
                              e.stopPropagation();
                              openMarkModalForDate(ev.date);
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="cal-mini-btn is-danger"
                            title="Reset to default"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleResetDate(ev.date);
                            }}
                          >
                            <Trash2 size={13} aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Upcoming Holidays & Milestones across upcoming months */}
            <div className="cal-upcoming-section">
              <div className="cal-upcoming-heading">
                <CalendarIcon size={14} aria-hidden="true" />
                <span>Upcoming Schedule</span>
              </div>
              {upcomingEvents.length === 0 ? (
                <p className="cal-upcoming-empty">No upcoming holidays or special days scheduled yet.</p>
              ) : (
                <div className="cal-upcoming-list">
                  {upcomingEvents.map((ev) => (
                    <button
                      key={`up-${ev.date}`}
                      type="button"
                      className="cal-upcoming-item"
                      onClick={() => {
                        const [y, m] = ev.date.split('-').map(Number);
                        setViewYear(y);
                        setViewMonth(m - 1);
                        setSelectedDate(ev.date);
                      }}
                    >
                      <span className={`cal-dot is-${ev.type}`} aria-hidden="true" />
                      <span className="cal-upcoming-title">{ev.title}</span>
                      <span className="cal-upcoming-date">{formatReadableDate(ev.date)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>

      {/* Modal 1: Mark / Edit Calendar Day or Range */}
      {markModalOpen && canManage && (
        <div
          className="modal-overlay active"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.48)',
            backdropFilter: 'blur(4px)',
            zIndex: 10000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
          onClick={() => setMarkModalOpen(false)}
        >
          <div
            className="modal-content modal-inner-scroll-card cal-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="calMarkModalTitle"
          >
            <div className="asset-modal-header" style={{ paddingBottom: '0.85rem', borderBottom: '1px solid #EDE9FE', flexShrink: 0 }}>
              <div className="asset-modal-icon-box" aria-hidden="true">
                <CalendarDays size={22} />
              </div>
              <div className="asset-modal-vdivider" aria-hidden="true" />
              <div className="asset-modal-title-wrap">
                <h3 id="calMarkModalTitle" className="asset-modal-title" style={{ margin: 0 }}>
                  {eventsByDate[formDate] && !rangeMode ? 'Edit Calendar Day' : 'Mark Company Calendar'}
                </h3>
                <p className="asset-modal-subtitle">
                  Set holidays, working-day overrides, half-days, or company events
                </p>
              </div>
              <button
                type="button"
                className="cal-modal-close"
                onClick={() => setMarkModalOpen(false)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-inner-scroll-body">
              <form id="calendarMarkForm" onSubmit={handleSaveMark}>
                {/* Single vs Range Toggle */}
                <div className="cal-mode-switch" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={!rangeMode}
                    className={`cal-mode-btn${!rangeMode ? ' is-active' : ''}`}
                    onClick={() => setRangeMode(false)}
                  >
                    Single Day
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rangeMode}
                    className={`cal-mode-btn${rangeMode ? ' is-active' : ''}`}
                    onClick={() => {
                      setRangeMode(true);
                      if (!formEndDate || formEndDate < formDate) setFormEndDate(formDate);
                    }}
                  >
                    Date Range (Multi-Day)
                  </button>
                </div>

                {/* Date Input(s) */}
                <div className={rangeMode ? 'cal-form-grid-2' : 'cal-form-group'}>
                  <div className="cal-form-group">
                    <label htmlFor="calDateInput">{rangeMode ? 'Start Date *' : 'Date *'}</label>
                    <input
                      id="calDateInput"
                      type="date"
                      className="form-control"
                      value={formDate}
                      onChange={(e) => {
                        setFormDate(e.target.value);
                        if (rangeMode && formEndDate < e.target.value) setFormEndDate(e.target.value);
                      }}
                      required
                    />
                  </div>
                  {rangeMode && (
                    <div className="cal-form-group">
                      <label htmlFor="calEndDateInput">End Date *</label>
                      <input
                        id="calEndDateInput"
                        type="date"
                        className="form-control"
                        value={formEndDate}
                        min={formDate}
                        onChange={(e) => setFormEndDate(e.target.value)}
                        required
                      />
                    </div>
                  )}
                </div>

                {/* Day Classification Picker */}
                <div className="cal-form-group">
                  <label>Day Classification *</label>
                  <div className="cal-type-picker">
                    {(['holiday', 'working', 'half_day', 'event'] as CalendarDayType[]).map((t) => (
                      <button
                        key={t}
                        type="button"
                        className={`cal-type-option is-${t}${formType === t ? ' is-selected' : ''}`}
                        onClick={() => setFormType(t)}
                      >
                        <span className="cal-type-option-top">
                          <span className={`cal-dot is-${t}`} />
                          <strong>{TYPE_META[t].label}</strong>
                        </span>
                        <span className="cal-type-option-desc">{TYPE_META[t].impact}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Title + Quick Presets */}
                <div className="cal-form-group">
                  <label htmlFor="calTitleInput">Title / Label *</label>
                  <input
                    id="calTitleInput"
                    type="text"
                    className="form-control"
                    placeholder={TYPE_META[formType].placeholder}
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    required
                  />
                  <div className="cal-quick-presets">
                    {QUICK_TITLES[formType].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className="cal-preset-btn"
                        onClick={() => setFormTitle(preset)}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Notes */}
                <div className="cal-form-group">
                  <label htmlFor="calNotesInput">Notes / Instructions (Optional)</label>
                  <textarea
                    id="calNotesInput"
                    className="form-control"
                    rows={3}
                    placeholder="Add shift timings, branch notices, or event details visible to all users..."
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                  />
                </div>

                {formError && <div className="cal-form-error">{formError}</div>}
              </form>
            </div>

            <div className="cal-modal-footer">
              <div className="cal-modal-footer-left">
                {!rangeMode && eventsByDate[formDate] && (
                  <button
                    type="button"
                    className="cal-btn cal-btn-danger-ghost"
                    onClick={() => handleResetDate(formDate)}
                    disabled={savingMark}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>Reset to Default</span>
                  </button>
                )}
              </div>
              <div className="cal-modal-footer-right">
                <button
                  type="button"
                  className="cal-btn cal-btn-secondary"
                  onClick={() => setMarkModalOpen(false)}
                  disabled={savingMark}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="calendarMarkForm"
                  className="cal-btn cal-btn-primary"
                  disabled={savingMark}
                >
                  <Check size={15} aria-hidden="true" />
                  <span>{savingMark ? 'Saving...' : rangeMode ? 'Save Date Range' : 'Save Schedule'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Manage Role Calendar Access (Super Admin & Admin) */}
      {accessModalOpen && canDelegate && (
        <div
          className="modal-overlay active"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.48)',
            backdropFilter: 'blur(4px)',
            zIndex: 10000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
          onClick={() => setAccessModalOpen(false)}
        >
          <div
            className="modal-content modal-inner-scroll-card cal-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="calAccessModalTitle"
          >
            <div className="asset-modal-header" style={{ paddingBottom: '0.85rem', borderBottom: '1px solid #EDE9FE', flexShrink: 0 }}>
              <div className="asset-modal-icon-box" aria-hidden="true">
                <ShieldCheck size={22} />
              </div>
              <div className="asset-modal-vdivider" aria-hidden="true" />
              <div className="asset-modal-title-wrap">
                <h3 id="calAccessModalTitle" className="asset-modal-title" style={{ margin: 0 }}>
                  Calendar Editor Access by Role
                </h3>
                <p className="asset-modal-subtitle">
                  Grant or revoke permission to mark working days and holidays for other roles
                </p>
              </div>
              <button
                type="button"
                className="cal-modal-close"
                onClick={() => setAccessModalOpen(false)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-inner-scroll-body">
              <p className="cal-access-note">
                Every user can view the Company Calendar from the Main Menu. Enable editing below for any role you want to empower to mark leave days, working days, half-days, or events.
              </p>

              {loadingRoles ? (
                <div className="cal-agenda-empty">Loading organization roles...</div>
              ) : (
                <div className="cal-role-list">
                  {rolesList.map((role) => {
                    const cleanId = String(role.roleId || '').toLowerCase().replace(/[\s_-]+/g, '');
                    const isAlwaysEnabled =
                      cleanId === 'superadmin' || cleanId === 'admin' || cleanId === 'administrator';
                    const hasPerm =
                      isAlwaysEnabled ||
                      (Array.isArray(role.permissions) && role.permissions.includes('calendar_management'));
                    const isBusy = togglingRoleId === role.roleId;

                    return (
                      <div key={role.roleId} className="cal-role-row">
                        <div className="cal-role-info">
                          <div className="cal-role-name">
                            <strong>{role.roleName || role.roleId}</strong>
                            <span className="cal-role-tier">Tier {role.hierarchy || '—'}</span>
                          </div>
                          <div className="cal-role-desc">
                            {role.description || 'Organization role'}
                          </div>
                        </div>

                        <div className="cal-role-control">
                          {isAlwaysEnabled ? (
                            <span className="cal-role-locked">
                              <Lock size={13} aria-hidden="true" /> Always Enabled
                            </span>
                          ) : (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={hasPerm}
                              disabled={isBusy}
                              onClick={() => handleToggleRoleCalendarAccess(role)}
                              className={`cal-switch${hasPerm ? ' is-on' : ''}`}
                              title={hasPerm ? 'Revoke edit access' : 'Grant edit access'}
                            >
                              <span className="cal-switch-thumb" />
                              <span className="cal-switch-text">
                                {isBusy ? 'Saving...' : hasPerm ? 'Can Edit' : 'View Only'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="cal-modal-footer">
              <div className="cal-modal-footer-left">
                {portal === 'admin' && (
                  <Link
                    to="/admin/roles"
                    className="cal-btn cal-btn-ghost cal-btn-sm"
                    onClick={() => setAccessModalOpen(false)}
                  >
                    Open Full Role Matrix
                  </Link>
                )}
              </div>
              <div className="cal-modal-footer-right">
                <button
                  type="button"
                  className="cal-btn cal-btn-primary"
                  onClick={() => setAccessModalOpen(false)}
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Default Weekly Off Configuration */}
      {weeklyModalOpen && canManage && (
        <div
          className="modal-overlay active"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.48)',
            backdropFilter: 'blur(4px)',
            zIndex: 10000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
          onClick={() => setWeeklyModalOpen(false)}
        >
          <div
            className="modal-content modal-inner-scroll-card cal-modal cal-modal-sm"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="calWeeklyModalTitle"
          >
            <div className="asset-modal-header" style={{ paddingBottom: '0.85rem', borderBottom: '1px solid #EDE9FE', flexShrink: 0 }}>
              <div className="asset-modal-icon-box" aria-hidden="true">
                <SlidersHorizontal size={22} />
              </div>
              <div className="asset-modal-vdivider" aria-hidden="true" />
              <div className="asset-modal-title-wrap">
                <h3 id="calWeeklyModalTitle" className="asset-modal-title" style={{ margin: 0 }}>
                  Default Weekly Off-Days
                </h3>
                <p className="asset-modal-subtitle">
                  Choose standard weekly off-days (individual dates can still be overridden)
                </p>
              </div>
              <button
                type="button"
                className="cal-modal-close"
                onClick={() => setWeeklyModalOpen(false)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-inner-scroll-body">
              <div className="cal-weekday-checks">
                {WEEKDAY_FULL.map((dayName, idx) => {
                  const checked = draftWeekends.includes(idx);
                  return (
                    <button
                      key={dayName}
                      type="button"
                      className={`cal-weekday-toggle${checked ? ' is-off' : ''}`}
                      onClick={() => toggleDraftWeekendDay(idx)}
                    >
                      <span>{dayName}</span>
                      <span className="cal-weekday-state">
                        {checked ? 'Weekly Off' : 'Working Day'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="cal-modal-footer">
              <div />
              <div className="cal-modal-footer-right">
                <button
                  type="button"
                  className="cal-btn cal-btn-secondary"
                  onClick={() => setWeeklyModalOpen(false)}
                  disabled={savingWeekends}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="cal-btn cal-btn-primary"
                  onClick={handleSaveWeeklyOffs}
                  disabled={savingWeekends}
                >
                  {savingWeekends ? 'Saving...' : 'Save Weekly Offs'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div id="toastContainer" className="toast-container"></div>
      <ScriptRunner scripts={CALENDAR_SCRIPTS} onReady={handleScriptsReady} />
    </>
  );
}
