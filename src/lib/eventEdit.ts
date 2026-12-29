import { sortStopsForNight, updatePlan, updateStop, type Plan, type Stop } from './supabase';
import { endFields, isDate, isTime } from './eventTiming';
import { minutesAfter } from './planner';
import { addDays, planDays } from './planDays';
import { NO_DATE, isUndecided } from './noDate';
import { ALL_DAY_END, ALL_DAY_START, eventStart, isAllDay, isUntimed } from './allDay';

/** What the Event summary lets a host change in place (founder, 7 Dec). */
/** `date` blank: to be decided. Both times blank: all day. `days`: how long it runs; an end time at or before the start is the next morning. There is no finish date to choose (founder, 22 Dec). */
export type EventDetails = { title: string; date: string; startTime: string; endTime: string; days: number; location: string; info: string };

const toMinutes = (time: string) => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };

export function detailsOf(plan: Plan, stops: Stop[]): EventDetails {
  const allDay = isAllDay(plan, stops);
  return { title: plan.title, date: isUndecided(plan) ? '' : plan.date, startTime: allDay ? '' : eventStart(plan, sortStopsForNight(stops)) ?? '19:00',
    endTime: allDay ? '' : plan.end_time?.slice(0, 5) ?? '', days: planDays(plan, stops), location: plan.location ?? '', info: plan.event_info ?? '' };
}

/**
 * Saves the event's details. A new start moves the stop times people chose by
 * the same amount, keeping the gaps. Blank stop times stay blank (founder,
 * 17 Dec); underneath they hold the event's start, for older apps.
 */
export async function saveEventDetails(plan: Plan, stops: Stop[], details: EventDetails,
  /** MD's Settings, tracker 36: the plan's times change, the stops' stay as they are. */
  opts: { keepStops?: boolean } = {}): Promise<{ plan: Plan; stops: Stop[] }> {
  const v = { ...details, date: details.date || NO_DATE };
  const lastStopDay = Math.max(1, ...stops.map((s) => s.day ?? 1));
  if (v.days < lastStopDay) throw new Error(`This plan has stops up to day ${lastStopDay}. Remove those stops first.`);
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
    const saved = await updatePlan(plan.id, { title, date: v.date, location: v.location.trim() || null, ...info, start_time: ALL_DAY_START, end_time: ALL_DAY_END, end_date: addDays(v.date, v.days - 1) });
    const moved = opts.keepStops || isAllDay(plan, stops) ? ordered : await Promise.all(ordered.map((s) => updateStop(s.id, { time: ALL_DAY_START, time_set: false })));
    return { plan: saved, stops: moved };
  }
  // An all-day event has no start to move from, so stop times already chosen stay as they are.
  const wasAllDay = isAllDay(plan, stops);
  const shift = wasAllDay ? 0 : toMinutes(v.startTime) - toMinutes(eventStart(plan, ordered) ?? v.startTime);
  // A plan over several days keeps all of them when its start moves.
  if (v.days > 1 && !v.endTime) v.endTime = ALL_DAY_END;
  const before = detailsOf(plan, stops);
  // One that already ran to 11 am the next day stays that way until its times change.
  const keepsEnd = v.days === before.days && v.startTime === before.startTime && v.endTime === before.endTime && !!plan.end_date && plan.end_date > plan.date;
  const end = v.endTime ? endFields({ date: v.date, startTime: v.startTime, endTime: v.endTime, endNextDay: keepsEnd || v.endTime <= v.startTime,
    endDate: v.days > 1 ? addDays(v.date, v.days - 1) : undefined })
    : plan.end_time || plan.end_date ? { end_time: null, end_date: null } : {};
  const saved = await updatePlan(plan.id, { title, date: v.date, location: v.location.trim() || null, ...info, start_time: v.startTime, ...end });
  if (opts.keepStops) return { plan: saved, stops: ordered };
  const moved = await Promise.all(ordered.map((s) => {
    const blank = isUntimed(plan, s);
    const time = blank ? v.startTime : minutesAfter(s.time.slice(0, 5), shift);
    return time === s.time.slice(0, 5) && (!blank || s.time_set === false) ? s : updateStop(s.id, blank ? { time, time_set: false } : { time });
  }));
  return { plan: saved, stops: moved };
}

/**
 * The first place's time is when a one-day plan starts, unless the host chose another start, such as a time to meet first (founder,
 * 30 Dec 2026: the app has the time, so it should not say "All day"). What to change on the plan after its stops changed, or null.
 */
export function startAfterStops(plan: Plan, before: Stop[], after: Stop[]): Partial<Plan> | null {
  if (planDays(plan, after) > 1) return null;
  const timeOf = (stops: Stop[]) => { const [one] = sortStopsForNight(stops); return one && !isUntimed(plan, one) ? one.time.slice(0, 5) : ''; };
  const was = timeOf(before), now = timeOf(after), allDay = isAllDay(plan, before);
  // A start of its own stays.
  if (was === now || (!allDay && plan.start_time?.slice(0, 5) !== was)) return null;
  if (!now) return plan.end_time ? null : { start_time: ALL_DAY_START, end_time: ALL_DAY_END, end_date: plan.date };
  if (allDay) return { start_time: now, end_time: null, end_date: null };
  return plan.end_time && plan.end_date === plan.date && plan.end_time.slice(0, 5) <= now ? null : { start_time: now };
}

/** An event password is 6 to 64 characters (founder, 9 Dec: 4 was guessable); empty means none. */
export function passwordProblem(value: string): string {
  const v = value.trim();
  return v && (v.length < 6 || v.length > 64) ? 'Use 6 to 64 characters.' : '';
}
