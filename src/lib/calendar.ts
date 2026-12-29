import { Capacitor } from '@capacitor/core';
import { nativeShare } from './nativeShare';
import { addDays, lastDay } from './planDays';
import { localDate } from './planner';
import { sortStops, type Plan, type Stop } from './supabase';
import { formatTime } from './time';
import { eventStart, isAllDay, isUntimed } from './allDay';

/**
 * Calendar export for a plan.
 *
 * Two targets, because "add to calendar" means different things per platform:
 * - Google Calendar: a prefilled web link, which is what the app offered before.
 * - Apple Calendar / Outlook / anything else: an .ics file. On iPhone, opening
 *   one prompts "Add to Calendar" natively — there is no URL scheme that does
 *   the equivalent, so a file is the only path to the built-in calendar.
 */

const DEFAULT_START = '19:00';
const DEFAULT_DURATION_HOURS = 3;

export type CalendarEvent = {
  title: string;
  /** No time set: `start` is midnight on the first day and `end` midnight after the last, as calendars expect. */
  allDay: boolean;
  start: Date;
  end: Date;
  location: string;
  description: string;
  /** Used as the iCalendar UID so re-importing updates rather than duplicates. */
  uid: string;
};

/**
 * Derives the calendar event from a plan. Starts when the event does
 * (or 7pm), ends after the last stop's time (or three hours later).
 */
export function planToCalendarEvent(plan: Plan, stops: Stop[]): CalendarEvent {
  const ordered = sortStops(stops);
  const allDay = isAllDay(plan, ordered);
  const firstTime = eventStart(plan, ordered) ?? DEFAULT_START;

  const start = new Date(`${plan.date}T${allDay ? '00:00' : firstTime}:00`);
  let end: Date;
  if (allDay) {
    end = new Date(`${addDays(lastDay(plan), 1)}T00:00:00`);
  } else if (plan.end_time && plan.end_date) {
    end = new Date(`${plan.end_date}T${plan.end_time.slice(0, 5)}:00`);
  } else {
    // Export-only default duration, never displayed or persisted as an event end.
    end = new Date(start.getTime() + DEFAULT_DURATION_HOURS * 60 * 60 * 1000);
  }

  const itinerary = ordered.length
    ? ordered.map((s, i) => `${i + 1}. ${isUntimed(plan, s) ? '' : `${formatTime(s.time)} — `}${[s.name, s.address].filter(Boolean).join(', ')}`).join('\n')
    : '';
  const meet = plan.location?.trim();
  const description = [meet && `Meet first: ${meet}`, plan.event_info?.trim(), itinerary].filter(Boolean).join('\n\n');

  return {
    title: plan.title,
    allDay,
    start,
    end,
    // Where to be at that time: the place to meet, when that comes before the first stop. Else the stop, which has a street address.
    location: (meet && !allDay && !(ordered[0] && !isUntimed(plan, ordered[0]) && ordered[0].time.slice(0, 5) === firstTime) ? meet : ordered.find((s) => s.address)?.address) ?? meet ?? '',
    description,
    uid: `plan-${plan.id}@openfinds`,
  };
}

/** UTC timestamp in the compact form both Google and iCalendar accept. */
export function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** An all-day event's day, "20261224", whatever the time zone. */
function dayStamp(d: Date): string {
  return localDate(d).replace(/-/g, '');
}

export function buildGoogleCalendarUrl(ev: CalendarEvent): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: ev.title,
    dates: ev.allDay ? `${dayStamp(ev.start)}/${dayStamp(ev.end)}` : `${stamp(ev.start)}/${stamp(ev.end)}`,
    details: ev.description,
    location: ev.location,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** Outlook.com's "new event" page, prefilled. Work (Microsoft 365) users can take the .ics. */
export function buildOutlookCalendarUrl(ev: CalendarEvent): string {
  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: ev.title,
    startdt: ev.allDay ? localDate(ev.start) : ev.start.toISOString(),
    enddt: ev.allDay ? localDate(ev.end) : ev.end.toISOString(),
    ...(ev.allDay ? { allday: 'true' } : {}),
    body: ev.description,
    location: ev.location,
  });
  return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
}

/** Escapes the characters iCalendar treats as structural (RFC 5545 §3.3.11). */
export function icsText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Folds lines at 75 octets as the spec requires, never through the middle of an emoji or accented letter. */
export function fold(line: string): string {
  const bytes = new TextEncoder();
  const out: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const length = bytes.encode(char).length;
    if (size + length > 75) { out.push(current); current = ' '; size = 1; }
    current += char;
    size += length;
  }
  out.push(current);
  return out.join('\r\n');
}

/** One calendar file with one event or many. */
export function buildIcs(events: CalendarEvent[]): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//The Unsaved//Plan//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...events.flatMap((ev) => [
      'BEGIN:VEVENT',
      `UID:${ev.uid}`,
      `DTSTAMP:${stamp(new Date())}`,
      ev.allDay ? `DTSTART;VALUE=DATE:${dayStamp(ev.start)}` : `DTSTART:${stamp(ev.start)}`,
      ev.allDay ? `DTEND;VALUE=DATE:${dayStamp(ev.end)}` : `DTEND:${stamp(ev.end)}`,
      `SUMMARY:${icsText(ev.title)}`,
      `LOCATION:${icsText(ev.location)}`,
      `DESCRIPTION:${icsText(ev.description)}`,
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** True on iPhone/iPad/Mac, where the built-in calendar only accepts a file. */
export function prefersIcs(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (ua.includes('Mac') && 'ontouchend' in document);
  const isMac = /Macintosh/.test(ua);
  return isIOS || isMac;
}

/**
 * Hands the .ics to the browser. iOS Safari opens it straight into the
 * Add-to-Calendar sheet; desktop browsers save it and the OS calendar opens it.
 */
function downloadIcs(ics: string, filename: string): void {
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the navigation a tick before revoking, or Safari can lose the blob.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Gives the person the file: the Android app opens it in the phone's calendar (a download link does nothing there), a browser downloads it. */
export async function saveCalendarFile(events: CalendarEvent[], name: string): Promise<void> {
  const fileName = `${name.replace(/[^\w\- ]+/g, '').trim() || 'plan'}.ics`;
  const ics = buildIcs(events);
  if (Capacitor.getPlatform() === 'android') await nativeShare.openCalendarFile({ ics, name: fileName });
  else downloadIcs(ics, fileName);
}
