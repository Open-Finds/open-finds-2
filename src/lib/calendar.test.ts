import { describe, it, expect, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { nativeShare } from './nativeShare';

vi.mock('./nativeShare', () => ({ nativeShare: { openCalendarFile: vi.fn() } }));
import { buildGoogleCalendarUrl, buildIcs, buildOutlookCalendarUrl, planToCalendarEvent, saveCalendarFile } from './calendar';
import type { Plan, Stop } from './supabase';

const plan = { id: 'p1', title: 'Friday Night', date: '2026-10-09', location: 'Sydney' } as Plan;
const stops = [
  { name: 'Mr Wong', address: '3 Bridge Ln, Sydney', time: '18:30', sort_order: 1 },
  { name: 'Baxter Inn', address: '152 Clarence St, Sydney', time: '21:00', sort_order: 2 },
] as Stop[];

describe('calendar links', () => {
  it('exports the explicit overnight end and never derives the end from the last stop', () => {
    const explicit = planToCalendarEvent({ ...plan, end_time: '02:00:00', end_date: '2026-10-10' }, stops);
    expect(explicit.end).toEqual(new Date('2026-10-10T02:00:00'));
    const without = planToCalendarEvent(plan, stops);
    expect(without.end.getTime() - without.start.getTime()).toBe(3 * 60 * 60 * 1000);
    expect(plan).not.toHaveProperty('end_time');
  });
  const ev = planToCalendarEvent(plan, stops);

  it('Outlook opens a new event with the plan filled in', () => {
    const url = new URL(buildOutlookCalendarUrl(ev));
    expect(url.origin + url.pathname).toBe('https://outlook.live.com/calendar/0/deeplink/compose');
    expect(url.searchParams.get('subject')).toBe('Friday Night');
    expect(url.searchParams.get('startdt')).toBe(ev.start.toISOString());
    expect(url.searchParams.get('enddt')).toBe(ev.end.toISOString());
    expect(url.searchParams.get('location')).toBe('3 Bridge Ln, Sydney');
    expect(url.searchParams.get('body')).toContain('Baxter Inn');
  });

  it('Google gets the same event', () => {
    const url = new URL(buildGoogleCalendarUrl(ev));
    expect(url.searchParams.get('text')).toBe('Friday Night');
    expect(url.searchParams.get('location')).toBe('3 Bridge Ln, Sydney');
  });
});

describe('all-day events (regression, 23 Dec: they were sent as midnight to 11:59 PM)', () => {
  const allDay = { ...plan, date: '2026-12-31', start_time: '00:00:00', end_time: '23:59:00', end_date: '2027-01-01' } as Plan;
  it('go out as whole days, to the day after the last', () => {
    const ev = planToCalendarEvent(allDay, []);
    const ics = buildIcs([ev]);
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20270102\r\n');
    expect(new URL(buildGoogleCalendarUrl(ev)).searchParams.get('dates')).toBe('20261231/20270102');
    const outlook = new URL(buildOutlookCalendarUrl(ev)).searchParams;
    expect([outlook.get('allday'), outlook.get('startdt'), outlook.get('enddt')]).toEqual(['true', '2026-12-31', '2027-01-02']);
  });
  it('an event with a time is not all day', () => {
    expect(buildIcs([planToCalendarEvent(plan, stops)])).toMatch(/DTSTART:\d{8}T\d{6}Z/);
  });
});

describe('calendar file', () => {
  it('holds every event, each with its own id', () => {
    const ics = buildIcs([planToCalendarEvent(plan, stops), planToCalendarEvent({ ...plan, id: 'p2', title: 'Brunch' }, [])]);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
    expect(ics.match(/UID:.*/g)).toEqual(['UID:plan-p1@openfinds', 'UID:plan-p2@openfinds']);
  });

  it('folds long lines by bytes and never splits an emoji (regression)', () => {
    const title = 'Phở 🍜'.repeat(30);
    const ics = buildIcs([planToCalendarEvent({ ...plan, title }, [])]);
    for (const line of ics.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
      expect(new TextDecoder().decode(new TextEncoder().encode(line))).toBe(line);
    }
    expect(ics.replace(/\r\n /g, '')).toContain(`SUMMARY:${title}`);
  });

  it('opens in the phone’s calendar in the Android app, where a download does nothing (founder, 23 Dec)', async () => {
    const platform = vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    await saveCalendarFile([planToCalendarEvent(plan, stops)], 'Friday: Night!');
    expect(nativeShare.openCalendarFile).toHaveBeenCalledWith({ name: 'Friday Night.ics', ics: expect.stringContaining('SUMMARY:Friday Night') });
    platform.mockRestore();
  });
});
