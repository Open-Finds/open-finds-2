import { parseLocalDate } from './time';

/** With no finish time, how long after it starts an event still counts as happening now. */
const USUAL_HOURS = 3;

type Timed = { date: string; end_date?: string | null; end_time?: string | null; startTime?: string };

function at(date: string, time: string): number {
  const day = parseLocalDate(date);
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes).getTime();
}

/**
 * MD's Settings, tracker 14: where an event is now. It is past only once it has ended: at its finish time, which can be the
 * next day, or at the end of its day when it has none.
 */
export function eventPhase(event: Timed, now = Date.now()): 'upcoming' | 'now' | 'past' {
  const start = at(event.date, event.startTime ?? '00:00');
  if (event.end_time) {
    let end = at(event.end_date || event.date, event.end_time);
    // Finishing "before" it starts means the next morning.
    if (end <= start) { const next = new Date(end); next.setDate(next.getDate() + 1); end = next.getTime(); }
    // All day is stored as ending at 23:59, so the last minute counts.
    if (event.end_time.startsWith('23:59')) end += 60_000;
    return now >= end ? 'past' : now >= start ? 'now' : 'upcoming';
  }
  const usual = event.startTime ? start + USUAL_HOURS * 3_600_000 : start;
  if (now >= Math.max(usual, at(event.date, '24:00'))) return 'past';
  return event.startTime && now >= start && now < usual ? 'now' : 'upcoming';
}
