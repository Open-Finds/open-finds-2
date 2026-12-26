import type { Plan, Stop } from './supabase';

export const MAX_DAYS = 28;

const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

/** `date` moved by whole days, as YYYY-MM-DD. */
export function addDays(date: string, days: number): string {
  return new Date((dayNumber(date) + days) * 86_400_000).toISOString().slice(0, 10);
}

/**
 * How many days a plan has: from its start to its finish date, and never fewer
 * than its stops use. A night out that ends the next morning is one day.
 */
export function planDays(plan: Pick<Plan, 'date' | 'end_date' | 'end_time'>, stops: Pick<Stop, 'day'>[]): number {
  let span = plan.end_date ? dayNumber(plan.end_date) - dayNumber(plan.date) + 1 : 1;
  if (span === 2 && plan.end_time && plan.end_time < '12:00') span = 1;
  return Math.min(MAX_DAYS, Math.max(1, span, ...stops.map((s) => s.day ?? 1)));
}

/** The plan's last day. A night out that ends the next morning has only one. */
export function lastDay(plan: Pick<Plan, 'date' | 'end_date' | 'end_time'>): string {
  const n = planDays(plan, []);
  return n > 1 && plan.end_date ? plan.end_date : plan.date;
}
/** Today or still to come: a trip counts until its last day. */
export const isUpcoming = (plan: Pick<Plan, 'date' | 'end_date' | 'end_time'>, today: string) => lastDay(plan) >= today;
export const coversDay = (plan: Pick<Plan, 'date' | 'end_date' | 'end_time'>, day: string) => plan.date <= day && day <= lastDay(plan);
/** Every date it's on, for the calendar's dots. */
export const datesOf = (plan: Pick<Plan, 'date' | 'end_date' | 'end_time'>) => Array.from({ length: planDays(plan, []) }, (_, i) => addDays(plan.date, i));

/** "Day 2 · Tue 5 Jan", or "Day 2" while there is no date. */
export function dayHeading(date: string | null, day: number): string {
  if (!date) return `Day ${day}`;
  return `Day ${day} · ${new Date(`${addDays(date, day - 1)}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/,/g, '')}`;
}
