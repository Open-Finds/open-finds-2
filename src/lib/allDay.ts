/**
 * An event with no time set is all day (founder, 10 Dec). It's stored with the
 * columns there are: starting at 00:00 and ending at 23:59.
 */
export const ALL_DAY_START = '00:00';
export const ALL_DAY_END = '23:59';

type Timed = { time: string; time_set?: boolean };
type Event = { start_time?: string | null; end_time?: string | null };

/**
 * When the event starts, as HH:MM. Events made before 17 Dec 2026 have no start
 * of their own: theirs is the first stop's time. Pass the stops in order.
 */
export function eventStart(plan: Event, stops: Timed[]): string | undefined {
  return (plan.start_time || stops[0]?.time)?.slice(0, 5) || undefined;
}

/**
 * A stop with no time to show: nobody chose one (founder, 17 Dec: stop times
 * start blank), or it's an older all-day event's stop, stored as 00:00.
 */
export function isUntimed(plan: Event, stop: Timed): boolean {
  return stop.time_set === false || (stop.time.startsWith(ALL_DAY_START) && !!plan.end_time?.startsWith(ALL_DAY_END));
}

export function isAllDay(plan: Event, stops: Timed[]): boolean {
  if (!plan.end_time?.startsWith(ALL_DAY_END)) return false;
  if (plan.start_time) return plan.start_time.startsWith(ALL_DAY_START);
  return stops.length > 0 && stops.every((s) => s.time.startsWith(ALL_DAY_START));
}
