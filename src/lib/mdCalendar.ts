import { Capacitor } from '@capacitor/core';
import { isAllDay, isUntimed } from './allDay';
import { fold, icsText, planToCalendarEvent, stamp } from './calendar';
import { getShareUrl } from './invite';
import { nativeShare } from './nativeShare';
import { addDays, lastDay } from './planDays';
import { sortStopsForNight, type Plan, type Stop } from './supabase';
import { formatTime } from './time';

/**
 * MD's Settings, tracker 35: a plan in the calendar as the whole plan, and each stop as its own item for as long as
 * that stop lasts (until the next stop starts). Stops with no time are all-day items over their days.
 */

export type CalendarChoice = 'both' | 'plan' | 'stops';

export type CalendarItem = {
  uid: string;
  title: string;
  location: string;
  description: string;
} & ({ allDay: false; start: Date; end: Date } | { allDay: true; startDate: string; endDate: string });

const at = (date: string, time: string) => new Date(`${date}T${time.slice(0, 5)}:00`);
const HOUR = 60 * 60 * 1000;

function planItem(plan: Plan, stops: Stop[]): CalendarItem {
  const ev = planToCalendarEvent(plan, stops);
  const base = { uid: ev.uid, title: ev.title, location: ev.location, description: ev.description };
  // An all-day plan is all day in the calendar too, over every day it's on.
  if (isAllDay(plan, stops)) return { ...base, allDay: true, startDate: plan.date, endDate: addDays(lastDay(plan), 1) };
  return { ...base, allDay: false, start: ev.start, end: ev.end };
}

/** When the plan finishes, if it says. */
function planEnd(plan: Plan): Date | null {
  if (plan.end_time && plan.end_date) return at(plan.end_date, plan.end_time);
  if (plan.end_time) return at(plan.date, plan.end_time);
  return null;
}

export function stopItems(plan: Plan, stops: Stop[]): CalendarItem[] {
  const ordered = sortStopsForNight(stops);
  const link = getShareUrl(plan.id);
  const lastDate = lastDay(plan);
  const end = planEnd(plan);
  return ordered.map((stop, i) => {
    const date = addDays(plan.date, (stop.day ?? 1) - 1);
    const next = ordered[i + 1];
    const nextDate = next ? addDays(plan.date, (next.day ?? 1) - 1) : undefined;
    const base = {
      uid: `stop-${stop.id}@openfinds`,
      title: `${plan.title}: ${stop.name}`,
      location: stop.address ?? '',
      description: [`Stop ${i + 1} of ${ordered.length} on ${plan.title}.`, link].filter(Boolean).join('\n'),
    };
    if (isUntimed(plan, stop)) {
      // Until the day the next stop starts (both days, as a move from one place to the next), or the plan's last day.
      const until = nextDate && nextDate > date ? nextDate : !next && lastDate > date ? lastDate : date;
      return { ...base, allDay: true, startDate: date, endDate: addDays(until, 1) };
    }
    const start = at(date, stop.time);
    const nextStart = next && nextDate && !isUntimed(plan, next) ? at(nextDate, next.time) : null;
    const finish = nextStart && nextStart > start ? nextStart
      : !next && end && end > start ? end
      : nextDate && nextDate > date ? at(nextDate, '10:00')
      : new Date(start.getTime() + 2 * HOUR);
    return { ...base, allDay: false, start, end: finish };
  });
}

export function calendarItems(plan: Plan, stops: Stop[], choice: CalendarChoice): CalendarItem[] {
  const items: CalendarItem[] = [];
  if (choice !== 'stops') items.push(planItem(plan, stops));
  if (choice !== 'plan') items.push(...stopItems(plan, stops));
  return items;
}

const dateOnly = (date: string) => date.replace(/-/g, '');

export function buildIcsItems(items: CalendarItem[]): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//The Unsaved//Plan//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  const now = stamp(new Date());
  for (const item of items) {
    lines.push('BEGIN:VEVENT', `UID:${item.uid}`, `DTSTAMP:${now}`);
    if (item.allDay) lines.push(`DTSTART;VALUE=DATE:${dateOnly(item.startDate)}`, `DTEND;VALUE=DATE:${dateOnly(item.endDate)}`);
    else lines.push(`DTSTART:${stamp(item.start)}`, `DTEND:${stamp(item.end)}`);
    lines.push(`SUMMARY:${icsText(item.title)}`, `LOCATION:${icsText(item.location)}`, `DESCRIPTION:${icsText(item.description)}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

export function googleItemUrl(item: CalendarItem): string {
  const dates = item.allDay ? `${dateOnly(item.startDate)}/${dateOnly(item.endDate)}` : `${stamp(item.start)}/${stamp(item.end)}`;
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: item.title, dates, details: item.description, location: item.location })}`;
}

export function outlookItemUrl(item: CalendarItem): string {
  const times: Record<string, string> = item.allDay
    ? { startdt: item.startDate, enddt: item.endDate, allday: 'true' }
    : { startdt: item.start.toISOString(), enddt: item.end.toISOString() };
  return `https://outlook.live.com/calendar/0/deeplink/compose?${new URLSearchParams({ path: '/calendar/action/compose', rru: 'addevent', subject: item.title, ...times, body: item.description, location: item.location })}`;
}

/** "Sat 21 Dec, 6:00 PM", or "Sat 21 Dec to Mon 23 Dec" for all-day items. */
export function itemWhen(item: CalendarItem): string {
  const day = (d: Date) => d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/,/g, '');
  if (item.allDay) {
    const first = new Date(`${item.startDate}T12:00:00`);
    const last = new Date(`${addDays(item.endDate, -1)}T12:00:00`);
    return item.startDate === addDays(item.endDate, -1) ? day(first) : `${day(first)} to ${day(last)}`;
  }
  const hhmm = (d: Date) => formatTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
  return `${day(item.start)}, ${hhmm(item.start)}`;
}

/**
 * The calendar file. In the Android app a download link does nothing (Michael, 19 Dec), so the phone writes the file
 * and opens it in a calendar app, or offers to share it when there's none. Elsewhere it downloads as before.
 */
export async function openCalendarFile(items: CalendarItem[], name: string): Promise<void> {
  const ics = buildIcsItems(items);
  const file = `${name.replace(/[^\w\- ]+/g, '').trim() || 'plan'}.ics`;
  if (Capacitor.getPlatform() === 'android') {
    await nativeShare.openCalendarFile({ ics, name: file });
    return;
  }
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = file;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
