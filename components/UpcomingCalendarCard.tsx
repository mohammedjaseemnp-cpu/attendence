'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ArrowRight } from 'lucide-react';
import type { CalendarDayType, CalendarEventRecord } from '@/components/CompanyCalendarView';

const TYPE_LABELS: Record<CalendarDayType, string> = {
  holiday: 'Holiday / Leave',
  working: 'Working Override',
  half_day: 'Half-Day',
  event: 'Special Event',
};

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function formatDayOfWeek(iso: string): string {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3) return '';
  return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('en-US', {
    weekday: 'short',
  });
}

function getDaysUntilLabel(iso: string): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3) return '';
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  const diff = Math.round((target.getTime() - today.getTime()) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff > 1) return `In ${diff} days`;
  return '';
}

export default function UpcomingCalendarCard({ portal }: { portal: 'admin' | 'student' }) {
  const [items, setItems] = useState<CalendarEventRecord[]>([]);
  const [canManage, setCanManage] = useState(false);

  const refresh = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const w = window as any;

    if (typeof w.canManageCalendar === 'function') {
      setCanManage(Boolean(w.canManageCalendar()));
    }

    // Immediate render from local cache
    if (typeof w.getUpcomingCalendarEvents === 'function') {
      setItems(w.getUpcomingCalendarEvents(5));
    }

    // Background sync with backend (only when authenticated)
    const activeSession = typeof w.getSession === 'function' ? w.getSession() : null;
    if (activeSession && activeSession.userToken && typeof w.getCalendarEvents === 'function') {
      try {
        await w.getCalendarEvents();
        if (typeof w.getUpcomingCalendarEvents === 'function') {
          setItems(w.getUpcomingCalendarEvents(5));
        }
      } catch {
        // non-blocking
      }
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = window.setTimeout(refresh, 450);
    const onUpdated = () => refresh();
    window.addEventListener('techy_calendar_updated', onUpdated);
    window.addEventListener('techy_roles_updated', onUpdated);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('techy_calendar_updated', onUpdated);
      window.removeEventListener('techy_roles_updated', onUpdated);
    };
  }, [refresh]);

  const calendarPath = portal === 'admin' ? '/admin/calendar' : '/student/calendar';

  return (
    <div className="card cal-dash-card" style={{ marginBottom: '1.5rem' }}>
      <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
        <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', margin: 0 }}>
          <CalendarDays size={18} strokeWidth={2.2} style={{ color: 'var(--primary)' }} aria-hidden="true" />
          Upcoming Holidays &amp; Company Schedule
        </h3>
        <Link to={calendarPath} className="btn btn-secondary btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', whiteSpace: 'nowrap' }}>
          <span>{canManage ? 'Manage Calendar' : 'Open Calendar'}</span>
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
      <div className="card-body">
        {items.length === 0 ? (
          <div className="cal-dash-empty">
            No upcoming holidays or special working days scheduled yet.{' '}
            <Link to={calendarPath} className="cal-dash-link">
              {canManage ? 'Mark company dates on the calendar' : 'View full calendar'}
            </Link>
          </div>
        ) : (
          <div className="cal-dash-grid">
            {items.map((ev) => {
              const [, mStr, dStr] = String(ev.date || '').split('-');
              const moName = SHORT_MONTHS[(parseInt(mStr, 10) || 1) - 1] || '';
              const countdown = getDaysUntilLabel(ev.date);
              const dow = formatDayOfWeek(ev.date);
              return (
                <Link key={ev.id || ev.date} to={calendarPath} className={`cal-dash-item is-${ev.type}`}>
                  <div className={`cal-dash-date is-${ev.type}`}>
                    <span className="cal-dash-mo">{moName}</span>
                    <span className="cal-dash-dy">{dStr}</span>
                  </div>
                  <div className="cal-dash-content">
                    <div className="cal-dash-title">{ev.title}</div>
                    <div className="cal-dash-meta">
                      <span>{TYPE_LABELS[ev.type] || ev.type}</span>
                      {dow ? (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>{dow}</span>
                        </>
                      ) : null}
                      {countdown ? (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="cal-dash-countdown">{countdown}</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
