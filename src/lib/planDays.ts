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
