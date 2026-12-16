import { sortStopsForNight, updatePlan, updateStop, type Plan, type Stop } from './supabase';
import { endFields, isDate, isTime } from './eventTiming';
import { minutesAfter } from './planner';
import { NO_DATE, isUndecided } from './noDate';
import { ALL_DAY_END, ALL_DAY_START, eventStart, isAllDay, isUntimed } from './allDay';

/** What the Event summary lets a host change in place (founder, 7 Dec). */
/** `date` blank: to be decided. Both times blank: all day. `endDate` blank: ends the same day, or the next morning when the end time is before the start. */
export type EventDetails = { title: string; date: string; startTime: string; endTime: string; endDate: string; location: string; info: string };

const toMinutes = (time: string) => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };

export function detailsOf(plan: Plan, stops: Stop[]): EventDetails {
  const allDay = isAllDay(plan, stops);
  return { title: plan.title, date: isUndecided(plan) ? '' : plan.date, startTime: allDay ? '' : eventStart(plan, sortStopsForNight(stops)) ?? '19:00',
    endTime: allDay ? '' : plan.end_time?.slice(0, 5) ?? '', endDate: !isUndecided(plan) && plan.end_time && plan.end_date && plan.end_date > plan.date ? plan.end_date : '', location: plan.location ?? '', info: plan.event_info ?? '' };
}

/**
 * Saves the event's details. A new start moves the stop times people chose by
 * the same amount, keeping the gaps. Blank stop times stay blank (founder,
 * 17 Dec); underneath they hold the event's start, for older apps.
 */
export async function saveEventDetails(plan: Plan, stops: Stop[], details: EventDetails): Promise<{ plan: Plan; stops: Stop[] }> {
  if (!details.date && details.endDate) throw new Error('Choose the date first, or clear the finish date.');
  const v = { ...details, date: details.date || NO_DATE };
  const title = v.title.trim();
  if (!title) throw new Error('Add an event name.');
  if (!isDate(v.date)) throw new Error('Choose a valid date.');
  const allDay = !v.startTime && !v.endTime;
  if (!allDay && !isTime(v.startTime)) throw new Error('Choose a valid start time.');
  if (v.endTime && !isTime(v.endTime)) throw new Error('Choose a valid end time.');
  const ordered = sortStopsForNight(stops);
  // Left out on a database without event info yet.
  const info = plan.event_info === undefined ? {} : { event_info: v.info.trim() || null };
  if (allDay) {
    if (v.endDate && v.endDate < v.date) throw new Error('The finish date must be on or after the start date.');
    const saved = await updatePlan(plan.id, { title, date: v.date, location: v.location.trim() || null, ...info, start_time: ALL_DAY_START, end_time: ALL_DAY_END, end_date: v.endDate || v.date });
    const moved = isAllDay(plan, stops) ? ordered : await Promise.all(ordered.map((s) => updateStop(s.id, { time: ALL_DAY_START, time_set: false })));
    return { plan: saved, stops: moved };
  }
  // An all-day event has no start to move from, so stop times already chosen stay as they are.
  const wasAllDay = isAllDay(plan, stops);
  const shift = wasAllDay ? 0 : toMinutes(v.startTime) - toMinutes(eventStart(plan, ordered) ?? v.startTime);
  // With no finish date, an end time at or before the start is the next morning.
  const end = v.endTime || v.endDate ? endFields({ date: v.date, startTime: v.startTime, endTime: v.endTime, endDate: v.endDate, endNextDay: !v.endDate && v.endTime <= v.startTime })
    : plan.end_time || plan.end_date ? { end_time: null, end_date: null } : {};
  const saved = await updatePlan(plan.id, { title, date: v.date, location: v.location.trim() || null, ...info, start_time: v.startTime, ...end });
  const moved = await Promise.all(ordered.map((s) => {
    const blank = isUntimed(plan, s);
    const time = blank ? v.startTime : minutesAfter(s.time.slice(0, 5), shift);
    return time === s.time.slice(0, 5) && (!blank || s.time_set === false) ? s : updateStop(s.id, blank ? { time, time_set: false } : { time });
  }));
  return { plan: saved, stops: moved };
}

/** An event password is 6 to 64 characters (founder, 9 Dec: 4 was guessable); empty means none. */
export function passwordProblem(value: string): string {
  const v = value.trim();
  return v && (v.length < 6 || v.length > 64) ? 'Use 6 to 64 characters.' : '';
}
