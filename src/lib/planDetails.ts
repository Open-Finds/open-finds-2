import type { PlanDetails } from './planner';
import { localDate } from './planner';
import { endFields } from './eventTiming';

export const DEFAULT_START = '19:00';

/**
 * The problem with these details, or '' when they're fine. Blanks use the
 * defaults (today, 7:00 pm); a finish time at or before the start with no
 * finish date is the next morning.
 */
export function detailsProblem(d: PlanDetails): string {
  const date = d.date || localDate();
  const startTime = d.startTime || DEFAULT_START;
  try {
    endFields({ date, startTime, endTime: d.endTime, endDate: d.endDate, endNextDay: !d.endDate && !!d.endTime && d.endTime <= startTime });
    return '';
  } catch (e) { return e instanceof Error ? e.message : 'Check the dates and times.'; }
}
