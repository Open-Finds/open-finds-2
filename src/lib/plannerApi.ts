import { createPlan, createStops, fetchStops, fetchPlan, updatePlan, canEditPlan, savePlanStops, type Stop } from './supabase';
import { venueKey, type PlannerDraft } from './planner';
import { MAX_DAYS } from './planDays';
import { endFields, isDate, isTime } from './eventTiming';
import { startAfterStops } from './eventEdit';

export function validateEventDraft(d: PlannerDraft): void {
  if (!d.name.trim() || !isDate(d.date) || !isTime(d.startTime)) throw new Error('Add an event name, valid date and start time.');
  endFields(d);
  const days = new Map<number, string[]>();
  for (const s of d.stops) days.set(s.day ?? 1, [...(days.get(s.day ?? 1) ?? []), venueKey(s)]);
  if (!d.stops.length || [...days.values()].some((keys) => keys.length > 6)) throw new Error('Choose between one and six stops.');
  if ([...days.keys()].some((day) => !Number.isInteger(day) || day < 1 || day > MAX_DAYS)) throw new Error(`A plan can be up to ${MAX_DAYS} days.`);
  // The same place may come back on another day, not twice on one.
  if ([...days.values()].some((keys) => new Set(keys).size !== keys.length)) throw new Error('Remove duplicate venues before confirming.');
  if (d.stops.some((s) => !s.name.trim() || !isTime(s.time))) throw new Error('Every stop needs a name and valid time.');
}
const rows = (d: PlannerDraft) => d.stops.map((s, i) => ({ name: s.name, address: s.address, time: s.time, time_set: s.timeSet !== false, day: s.day ?? 1,
  vibe_link: s.link, sort_order: i, venue_partner_id: s.partnerId ?? null }));

/** Called only from the final confirmation action. A saved pending ID is
 * reused on retry; an ambiguous/partial stop write never creates a second plan. */
export async function confirmPlannerEvent(d: PlannerDraft, host: string, onCreated: (id: string) => void): Promise<string> {
  validateEventDraft(d);
  let id = d.pendingPlanId;
  if (!id) {
    const plan = await createPlan({ title: d.name.trim(), date: d.date, location: d.location.trim() || null,
      host_name: host, type: [...new Set(d.stops.map((s) => s.category))].join(','), status: 'active', start_time: d.startTime, ...endFields(d),
      ...(d.isPublic === false ? { guests_can_invite: false } : {}), ...(d.eventInfo?.trim() ? { event_info: d.eventInfo.trim() } : {}) });
    id = plan.id; onCreated(id);
  }
  const [existing, pending] = await Promise.all([fetchStops(id), d.pendingPlanId ? fetchPlan(id) : Promise.resolve(null)]);
  if (d.pendingPlanId && !pending) throw new Error('The pending event could not be found. Review your events before retrying.');
  if (existing.length) {
    const expected = rows(d);
    if (existing.length !== expected.length || existing.some((s, i) => venueKey(s) !== venueKey(expected[i]) || s.time !== expected[i].time)) {
      throw new Error('This event was partly saved. Open it from Events to review it before trying again.');
    }
  }
  // A pending row reflects an earlier attempt; reconcile details before retrying stops.
  if (pending) await updatePlan(id, { title: d.name.trim(), date: d.date, start_time: d.startTime, location: d.location.trim() || null,
    ...(d.isPublic !== undefined ? { guests_can_invite: d.isPublic } : {}), ...(d.eventInfo?.trim() ? { event_info: d.eventInfo.trim() } : {}),
    type: [...new Set(d.stops.map(s => s.category))].join(','),
    ...(d.endTime ? endFields(d) : pending.end_time || pending.end_date ? { end_time: null, end_date: null } : {}) });
  if (!existing.length) await createStops(id, rows(d));
  return id;
}
export async function savePlannerEdits(d: PlannerDraft, ownerId: string): Promise<string> {
  validateEventDraft(d);
  if (!d.editPlanId) throw new Error('No event to edit.');
  const plan = await fetchPlan(d.editPlanId);
  if (!plan || !await canEditPlan(plan, ownerId)) throw new Error('Only the host or a co-host can edit this plan.');
  const existing = await fetchStops(plan.id);
  const retained = new Set(d.stops.map((s) => s.existingStopId).filter(Boolean));
  // Existing stop IDs must be in this event; never trust a persisted draft ID.
  if ([...retained].some((id) => !existing.some((s) => s.id === id))) throw new Error('The event changed. Reopen it before editing.');
  await updatePlan(plan.id, { title: d.name.trim(), date: d.date, start_time: d.startTime, location: d.location.trim() || null,
    type: d.originalType ?? [...new Set(d.stops.map((s) => s.category))].join(','),
    ...(d.endTime ? endFields(d) : plan.end_time ? { end_time: null, end_date: null } : {}),
    // The first place was given a time, or another one.
    ...startAfterStops(plan, existing, rows(d) as unknown as Stop[]) });
  await savePlanStops(plan.id, rows(d).map((row, i) => ({ ...row, ...(d.stops[i].existingStopId ? { id: d.stops[i].existingStopId } : {}) })));
  return plan.id;
}
