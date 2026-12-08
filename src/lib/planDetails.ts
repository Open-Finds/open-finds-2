import type { PlanDetails } from './planner';
import { localDate } from './planner';
import { endFields } from './eventTiming';

export const DEFAULT_START = '19:00';
/** A finish date with no finish time runs to the end of that day. */
export const END_OF_DAY = '23:59';

/**
 * Everything in the pop-up is optional, so whatever is filled in has to work
 * (founder, 8 Dec: a phone can show a finish date by itself, and that blocked
 * going on). Blanks use the defaults (today, 7:00 pm). A finish date on or
 * before the start day is dropped; a later one with no finish time runs to the
 * end of that day. A finish time at or before the start, on the same day, is
 * the next morning.
 */
export function settleDetails(d: PlanDetails): PlanDetails {
  const date = d.date || localDate();
  const endDate = d.endDate && d.endDate > date ? d.endDate : '';
  const endTime = d.endTime || (endDate ? END_OF_DAY : '');
  return { ...d, endDate, endTime };
}

/** Whether a settled plan ends the morning after it starts. */
export function endsNextDay(d: PlanDetails): boolean {
  const start = d.startTime || DEFAULT_START;
  return !d.endDate && !!d.endTime && d.endTime <= start;
}

/** The problem with these details, or '' when they're fine (only a broken date or time). */
export function detailsProblem(raw: PlanDetails): string {
  const d = settleDetails(raw);
  try {
    endFields({ date: d.date || localDate(), startTime: d.startTime || DEFAULT_START, endTime: d.endTime, endDate: d.endDate, endNextDay: endsNextDay(d) });
    return '';
  } catch (e) { return e instanceof Error ? e.message : 'Check the dates and times.'; }
}

function dayLabel(date: string): string {
  if (date === localDate()) return 'Today';
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/,/g, '');
}
function timeLabel(t: string): string {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** One line for the folded Date and time row, e.g. "Today, 7:00 pm" or "Fri 11 Dec, 6:00 pm – Sun 13 Dec, 11:00 am". */
export function whenSummary(raw: PlanDetails): string {
  const d = settleDetails(raw);
  const start = `${dayLabel(d.date || localDate())}, ${timeLabel(d.startTime || DEFAULT_START)}`;
  if (!d.endTime) return start;
  return `${start} – ${d.endDate ? `${dayLabel(d.endDate)}, ` : ''}${timeLabel(d.endTime)}`;
}
