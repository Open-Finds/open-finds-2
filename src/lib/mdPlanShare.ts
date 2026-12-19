import { eventStart, isAllDay, isUntimed } from './allDay';
import { NO_DATE_LABEL, isUndecided } from './noDate';
import { formatTime, parseLocalDate } from './time';
import { addDays } from './planDays';
import { sortStops, type Plan, type Stop } from './supabase';

const dayLabel = (date: string) => parseLocalDate(date).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/,/g, '');

/** What a plan fills into a Quick Share layout (MD's Settings, tracker 34). {stops} is one line per stop. */
export function planLayoutValues(plan: Plan, stops: Stop[], url: string) {
  const ordered = sortStops(stops);
  const undecided = isUndecided(plan);
  const allDay = isAllDay(plan, ordered);
  const start = eventStart(plan, ordered);
  const trip = ordered.some(s => (s.day ?? 1) > 1);
  const date = undecided ? NO_DATE_LABEL
    : plan.end_date && plan.end_date !== plan.date ? `${dayLabel(plan.date)} to ${dayLabel(plan.end_date)}` : dayLabel(plan.date);
  const stopLines = ordered.map(s => {
    const when = [
      trip && !undecided ? dayLabel(addDays(plan.date, (s.day ?? 1) - 1)) : '',
      isUntimed(plan, s) ? '' : formatTime(s.time),
    ].filter(Boolean).join(' ');
    return `• ${when ? `${when} ` : ''}${[s.name, s.address].filter(Boolean).join(', ')}`;
  });
  return {
    name: plan.title,
    address: plan.location?.trim() || ordered.find(s => s.address)?.address || '',
    date,
    time: allDay || !start ? '' : formatTime(start),
    link: url,
    page: url,
    stops: stopLines.join('\n'),
  };
}

/** The message sent: yours, then the password on a private plan, then the link. */
export function savedMessageText(message: string, password: string | null, url: string): string {
  return [message.trim(), password ? `Password: ${password}` : '', url].filter(Boolean).join('\n\n');
}
