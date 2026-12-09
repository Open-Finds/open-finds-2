/**
 * An event's start time (HH:MM): its first stop's, or its own when it has no venues
 * (founder, 9 Dec: events can be just a date). Undefined when neither is set.
 */
export function startOf(plan: { start_time?: string | null }, firstStopTime?: string | null): string | undefined {
  return (firstStopTime || plan.start_time || undefined)?.slice(0, 5);
}

export function isTime(value: string): boolean { return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value); }
export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00`);
  return Number.isFinite(date.getTime()) && date.getFullYear() === Number(value.slice(0, 4))
    && date.getMonth() + 1 === Number(value.slice(5, 7)) && date.getDate() === Number(value.slice(8, 10));
}
export function nextDate(value: string): string {
  const d = new Date(`${value}T12:00:00`); d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/**
 * The end of an event. `endDate` (a finish date, founder 8 Dec) wins when set;
 * otherwise it ends the same day, or the next morning with `endNextDay`.
 */
export function endFields(d: { date: string; startTime: string; endTime: string; endNextDay: boolean; endDate?: string }) {
  if (!d.endTime) {
    if (d.endDate) throw new Error('Add a finish time, or clear the finish date.');
    return {};
  }
  if (!isDate(d.date) || !isTime(d.startTime) || !isTime(d.endTime)) throw new Error('Enter a valid date, start time and end time.');
  if (d.endDate) {
    if (!isDate(d.endDate) || d.endDate < d.date) throw new Error('The finish date must be on or after the start date.');
    if (d.endDate === d.date && d.endTime <= d.startTime) throw new Error('The finish time must be after the start time.');
    return { end_time: d.endTime, end_date: d.endDate };
  }
  if (!d.endNextDay && d.endTime <= d.startTime) throw new Error('End time must be after the start. Select next day for an overnight event.');
  return { end_time: d.endTime, end_date: d.endNextDay ? nextDate(d.date) : d.date };
}
/** After the end time: "(next day)", or the finish date for events over several days. */
export function endDayNote(date: string, endDate: string | null | undefined): string {
  if (!endDate || endDate <= date) return '';
  if (endDate === nextDate(date)) return ' (next day)';
  return ` (${new Date(`${endDate}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/,/g, '')})`;
}
