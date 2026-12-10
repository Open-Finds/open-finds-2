import { localDate } from './planner';

/** The Monday of a day's week. */
export function weekStart(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
}

/** Upcoming events under Today, This week (up to Sunday) and Later; empty groups are left out. */
export function groupEvents<T extends { date: string }>(events: T[], now = new Date()): { label: string; events: T[] }[] {
  const today = localDate(now);
  const monday = weekStart(now);
  const sunday = localDate(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6));
  return [
    { label: 'Today', events: events.filter((e) => e.date <= today) },
    { label: 'This week', events: events.filter((e) => e.date > today && e.date <= sunday) },
    { label: 'Later', events: events.filter((e) => e.date > today && e.date > sunday) },
  ].filter((g) => g.events.length);
}
