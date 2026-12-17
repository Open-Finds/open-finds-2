import { localDate } from './planner';
import { NO_DATE_LABEL, isUndecided } from './noDate';

/** The Monday of a day's week. */
export function weekStart(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
}

/** Upcoming events under Date to be decided (first, so they aren't forgotten), Today, This week (up to Sunday) and Later; empty groups are left out. */
export function groupEvents<T extends { date: string }>(all: T[], now = new Date()): { label: string; events: T[] }[] {
  const events = all.filter((e) => !isUndecided(e));
  const today = localDate(now);
  const monday = weekStart(now);
  const sunday = localDate(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6));
  return [
    { label: NO_DATE_LABEL, events: all.filter(isUndecided) },
    { label: 'Today', events: events.filter((e) => e.date <= today) },
    { label: 'This week', events: events.filter((e) => e.date > today && e.date <= sunday) },
    { label: 'Later', events: events.filter((e) => e.date > today && e.date > sunday) },
  ].filter((g) => g.events.length);
}
