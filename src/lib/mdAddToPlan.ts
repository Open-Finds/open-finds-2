import { deleteStop, fetchAllPlans, fetchStops, insertStop, sortStopsForNight, updateStop, type Plan } from './supabase';
import { STOPS_A_DAY } from './addToPlan';
import { ALL_DAY_START, isAllDay } from './allDay';
import { eventPhase } from './eventNow';
import { planDays } from './planDays';
import { minutesAfter, NO_PLACE, venueKey } from './planner';

const GAP_MINUTES = 90;

/** MD's Settings, tracker 16. The plans a place can join: yours or co-hosted, not canceled, not over, and not part of a trip. Soonest first. */
export async function plansToJoin(): Promise<Plan[]> {
  return (await fetchAllPlans()).filter(plan => !plan.canceled && !plan.trip_id && eventPhase(plan) !== 'past');
}

/**
 * Adds a place as the last stop of the plan's last day, 90 minutes after the one before. Returns its time (empty when it has
 * none: an all-day plan, or the stop before it has none).
 */
export async function addVenueToPlan(plan: Plan, venue: { name: string; address: string; link?: string | null }): Promise<string> {
  const all = sortStopsForNight(await fetchStops(plan.id));
  const stops = all.filter(stop => stop.name !== NO_PLACE);
  if (stops.some(stop => venueKey(stop) === venueKey(venue))) throw new Error(`${venue.name} is already in this plan.`);
  const day = planDays(plan, all);
  const thatDay = stops.filter(stop => (stop.day ?? 1) === day);
  if (thatDay.length >= STOPS_A_DAY) throw new Error(day > 1
    ? `The last day of this plan already has ${STOPS_A_DAY} stops, the most a day can have.`
    : `This plan already has ${STOPS_A_DAY} stops, the most a plan can have.`);
  const last = thatDay[thatDay.length - 1];
  // The "to be confirmed" stand-in gives up its place, and its time.
  const standIn = stops.length ? undefined : all[0];
  const before = last ?? standIn;
  const untimed = isAllDay(plan, all) || before?.time_set === false || (day > 1 && !before);
  const time = isAllDay(plan, all) ? ALL_DAY_START : last ? minutesAfter(last.time, GAP_MINUTES) : standIn?.time.slice(0, 5) ?? plan.start_time?.slice(0, 5) ?? '19:00';
  const row = { name: venue.name, address: venue.address, time, time_set: !untimed, day, vibe_link: venue.link ?? null, sort_order: all.length };
  if (standIn) {
    await updateStop(standIn.id, { ...row, sort_order: 0 });
    for (const extra of all.slice(1)) await deleteStop(extra.id);
  } else await insertStop(plan.id, row);
  return untimed ? '' : time;
}
