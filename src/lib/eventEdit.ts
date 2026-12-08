import { sortStopsForNight, updatePlan, updateStop, type Plan, type Stop } from './supabase';
import { endFields, isDate, isTime } from './eventTiming';
import { minutesAfter } from './planner';

/** What the Event summary lets a host change in place (founder, 7 Dec). */
export type EventDetails = { title: string; date: string; startTime: string; endTime: string; location: string };

const toMinutes = (time: string) => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };

export function detailsOf(plan: Plan, stops: Stop[]): EventDetails {
  return { title: plan.title, date: plan.date, startTime: sortStopsForNight(stops)[0]?.time.slice(0, 5) ?? '19:00',
    endTime: plan.end_time?.slice(0, 5) ?? '', location: plan.location ?? '' };
}

/**
 * Saves the event's details. The start time is the first stop's time, so a new
 * start moves every stop by the same amount and keeps the gaps between them.
 */
export async function saveEventDetails(plan: Plan, stops: Stop[], v: EventDetails): Promise<{ plan: Plan; stops: Stop[] }> {
  const title = v.title.trim();
  if (!title) throw new Error('Add an event name.');
  if (!isDate(v.date)) throw new Error('Choose a valid date.');
  if (!isTime(v.startTime)) throw new Error('Choose a valid start time.');
  if (v.endTime && !isTime(v.endTime)) throw new Error('Choose a valid end time.');
  const ordered = sortStopsForNight(stops);
  const oldStart = ordered[0]?.time.slice(0, 5) ?? v.startTime;
  const shift = toMinutes(v.startTime) - toMinutes(oldStart);
  // An end time at or before the start is the next morning.
  const end = v.endTime ? endFields({ date: v.date, startTime: v.startTime, endTime: v.endTime, endNextDay: v.endTime <= v.startTime })
    : plan.end_time || plan.end_date ? { end_time: null, end_date: null } : {};
  const saved = await updatePlan(plan.id, { title, date: v.date, location: v.location.trim() || null, ...end });
  const moved = shift ? await Promise.all(ordered.map((s) => updateStop(s.id, { time: minutesAfter(s.time.slice(0, 5), shift) }))) : ordered;
  return { plan: saved, stops: moved };
}

/** An event password is 4 to 64 characters; empty means none. */
export function passwordProblem(value: string): string {
  const v = value.trim();
  return v && (v.length < 4 || v.length > 64) ? 'Use 4 to 64 characters.' : '';
}
