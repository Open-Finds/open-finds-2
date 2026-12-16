/**
 * An event with no time set is all day (founder, 10 Dec). It's stored with the
 * columns there are: every stop at 00:00 and the event ending at 23:59.
 */
export const ALL_DAY_START = '00:00';
export const ALL_DAY_END = '23:59';

/** `no_time` (MD's Settings, tracker 19): the host said this stop has no set time. */
type Timed = { time: string; no_time?: boolean };
type Ends = { end_time?: string | null };

/** A stop with no time of its own, so its 12:00 AM isn't shown. */
export function isUntimed(plan: Ends, stop: Timed): boolean {
  if (stop.no_time) return true;
  return stop.time.startsWith(ALL_DAY_START) && !!plan.end_time?.startsWith(ALL_DAY_END);
}

export function isAllDay(plan: Ends, stops: Timed[]): boolean {
  return stops.length > 0 && stops.every((s) => isUntimed(plan, s));
}
