import { addDays, lastDay, MAX_DAYS, planDays } from './planDays';
import { isUndecided } from './noDate';
import { updatePlan, updateStop, type Plan, type Stop } from './supabase';

/**
 * MD's Settings, tracker 37: a stop's own date. Stops keep the day number they already have (day 1 is the plan's
 * date), so no new database field is needed. A date outside the plan makes the plan longer to fit it.
 */

const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

/** The stop's date, or '' while the plan has no date yet. */
export function stopDateOf(plan: Pick<Plan, 'date'>, stop: Pick<Stop, 'day'>): string {
  return isUndecided(plan) ? '' : addDays(plan.date, (stop.day ?? 1) - 1);
}

export type StopDateChange = {
  /** What changes on the plan, when the date is outside it. */
  plan: Partial<Pick<Plan, 'date' | 'end_date'>> | null;
  /** The new day of every stop whose day changes. */
  days: Map<string, number>;
};

/** Works out the changes, without saving. Throws when the plan would be longer than the app allows. */
export function fitStopDate(plan: Plan, stops: Stop[], stopId: string, date: string): StopDateChange {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Choose a valid date.');
  const days = new Map<string, number>();
  const last = lastDay(plan);
  const totalBefore = planDays(plan, stops);
  if (date < plan.date) {
    // Earlier than the plan: it now starts that day, and every other stop keeps its own date.
    const shift = dayNumber(plan.date) - dayNumber(date);
    if (totalBefore + shift > MAX_DAYS) throw new Error(`A plan can be up to ${MAX_DAYS} days. Choose a later date.`);
    for (const s of stops) days.set(s.id, s.id === stopId ? 1 : (s.day ?? 1) + shift);
    return { plan: { date, end_date: plan.end_date && plan.end_date > last ? plan.end_date : addDays(plan.date, totalBefore - 1) }, days };
  }
  const day = dayNumber(date) - dayNumber(plan.date) + 1;
  if (day > MAX_DAYS) throw new Error(`A plan can be up to ${MAX_DAYS} days. Choose an earlier date.`);
  const stop = stops.find(s => s.id === stopId);
  if ((stop?.day ?? 1) !== day) days.set(stopId, day);
  // Later than the plan: it now finishes that day.
  return { plan: date > last && date > addDays(plan.date, totalBefore - 1) ? { end_date: date } : null, days };
}

/** Saves the stop's new date (and the plan's, when it had to grow). */
export async function moveStopToDate(plan: Plan, stops: Stop[], stopId: string, date: string): Promise<{ plan: Plan; stops: Stop[] }> {
  const change = fitStopDate(plan, stops, stopId, date);
  const savedPlan = change.plan ? await updatePlan(plan.id, change.plan) : plan;
  const savedStops = await Promise.all(stops.map(s => {
    const day = change.days.get(s.id);
    return day === undefined || day === (s.day ?? 1) ? s : updateStop(s.id, { day });
  }));
  return { plan: savedPlan, stops: savedStops };
}
