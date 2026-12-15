import { deleteStop, fetchAllPlans, fetchStops, insertStop, sortStopsForNight, updateStop, type Plan } from './supabase';
import { ALL_DAY_START, isAllDay } from './allDay';
import { eventPhase } from './eventNow';
import { minutesAfter, NO_PLACE, venueKey } from './planner';

export const MAX_PLAN_STOPS = 6;
const GAP_MINUTES = 90;

/** The plans a place can join: yours or co-hosted, not canceled, not over, and not part of a trip. Soonest first. */
export async function plansToJoin(): Promise<Plan[]> {
  return (await fetchAllPlans()).filter(plan => !plan.canceled && !plan.trip_id && eventPhase(plan) !== 'past');
}

/** Adds a place as the plan's last stop, 90 minutes after the one before. Returns its time (empty for an all-day plan). */
export async function addVenueToPlan(plan: Plan, venue: { name: string; address: string; link?: string | null }): Promise<string> {
  const all = sortStopsForNight(await fetchStops(plan.id));
  const stops = all.filter(stop => stop.name !== NO_PLACE);
  if (stops.some(stop => venueKey(stop) === venueKey(venue))) throw new Error(`${venue.name} is already in this plan.`);
  if (stops.length >= MAX_PLAN_STOPS) throw new Error(`This plan already has ${MAX_PLAN_STOPS} stops, the most a plan can have.`);
  const allDay = isAllDay(plan, all);
  const last = stops[stops.length - 1];
  // The "to be confirmed" stand-in gives up its place, and its time.
  const standIn = stops.length ? undefined : all[0];
  const time = allDay ? ALL_DAY_START : last ? minutesAfter(last.time, GAP_MINUTES) : standIn?.time.slice(0, 5) ?? '19:00';
  const row = { name: venue.name, address: venue.address, time, vibe_link: venue.link ?? null, sort_order: all.length };
  if (standIn) {
    await updateStop(standIn.id, { ...row, sort_order: 0 });
    for (const extra of all.slice(1)) await deleteStop(extra.id);
  } else await insertStop(plan.id, row);
  return allDay ? '' : time;
}
