import { addPlanStops, deleteStop, fetchAllPlans, fetchStops, fetchStopsForPlans, sortStopsForNight, type Plan, type Stop } from './supabase';
import { localDate, NO_PLACE, venueKey } from './planner';
import { eventStart } from './allDay';
import { planDays } from './planDays';

/** What a plan needs to know about a place. */
export type PlanVenue = { name: string; address: string; link?: string | null };
export type JoinablePlan = { plan: Plan; stops: Stop[]; days: number };
export const STOPS_A_DAY = 6;

/** Plans the person hosts or co-hosts that are still to come, soonest first; "Decide later" ones come last. */
export async function fetchJoinablePlans(): Promise<JoinablePlan[]> {
  const today = localDate();
  // A trip already under way counts until its finish date.
  const plans = (await fetchAllPlans()).filter((p) => !p.canceled && !p.trip_id && (p.date >= today || (!!p.end_date && p.end_date >= today)));
  const stops = await fetchStopsForPlans(plans.map((p) => p.id));
  return plans.sort((a, b) => a.date.localeCompare(b.date)).map((plan) => {
    const rows = sortStopsForNight(stops.get(plan.id) ?? []);
    return { plan, stops: rows, days: planDays(plan, rows) };
  });
}

/** The stand-in for a place not chosen yet doesn't count as a stop once there's a real one. */
const real = (stops: Stop[]) => stops.filter((s) => s.name !== NO_PLACE);
export const stopsOn = (stops: Stop[], day: number) => real(stops).filter((s) => (s.day ?? 1) === day).length;
const missing = (stops: Stop[], venues: PlanVenue[]) => {
  const have = new Set(stops.map(venueKey));
  return venues.filter((v) => { const key = venueKey(v); if (have.has(key)) return false; have.add(key); return true; });
};

/** Why these venues can't go on that day, or '' when they can. All of them go in, or none. */
export function addProblem(stops: Stop[], venues: PlanVenue[], day: number): string {
  const toAdd = missing(stops, venues);
  if (!toAdd.length) return venues.length === 1 ? 'Already in this plan.' : 'All of these are already in this plan.';
  const room = STOPS_A_DAY - stopsOn(stops, day);
  if (room <= 0) return 'Full: six stops is the most for one day.';
  if (toAdd.length > room) return `Only room for ${room} more. Choose fewer venues.`;
  return '';
}

/**
 * Adds venues to the end of a day, with no time (founder, 17 Dec). The plan is
 * read again first, because someone else may have changed it. Returns how many
 * went in; ones already there are skipped.
 */
export async function addVenuesToPlan(plan: Plan, venues: PlanVenue[], day: number): Promise<number> {
  const stops = await fetchStops(plan.id);
  const problem = addProblem(stops, venues, day);
  if (problem) throw new Error(problem);
  const toAdd = missing(stops, venues);
  const next = Math.max(-1, ...stops.map((s) => s.sort_order)) + 1;
  const time = eventStart(plan, sortStopsForNight(stops)) ?? '19:00';
  try {
    await addPlanStops(plan.id, toAdd.map((v, i) => ({ name: v.name, address: v.address, vibe_link: v.link ?? null, time, time_set: false, day, sort_order: next + i })));
  } catch (e) {
    const message = e instanceof Error ? e.message : (e as { message?: string } | null)?.message ?? '';
    if (/up to 6 stops/.test(message)) throw new Error('Full: six stops is the most for one day.');
    throw new Error('Could not add to this plan. Check your connection and try again.');
  }
  for (const s of stops) if (s.name === NO_PLACE) await deleteStop(s.id).catch(() => { /* still there: the plan page can remove it */ });
  return toAdd.length;
}
