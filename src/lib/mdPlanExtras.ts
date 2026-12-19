import { supabase } from './supabase';
import { existingPlanKey } from './myRsvp';
import { cleanChecklist, fetchSharedChecklist, type ChecklistItem, type SharedChecklistItem } from './eventChecklist';

// One checklist for both apps: the item shape and its clean-up live in eventChecklist.ts (main app, 20 Dec).
export { CHECKLIST_MAX, CHECKLIST_TEXT_MAX, cleanChecklist } from './eventChecklist';
export type { ChecklistItem, SharedChecklistItem, ChecklistMark, ChecklistTaker } from './eventChecklist';

/**
 * MD's Settings, tracker 21: the event's checklist, in its own table (supabase/staging-only/md_plan_extras.sql). Tracker 19's
 * dates for stops were kept here too, until the main app got days and blank times of its own (17 Dec 2026).
 */
/** Tracker 36: when you leave a stop. Kept in the table's stop_days column, one entry per stop. */
export type StopEnd = { endDate?: string; endTime?: string };
export type StopEnds = Record<string, StopEnd>;
export type PlanExtras = { checklist: ChecklistItem[] | null; stopEnds: StopEnds };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;

export function cleanStopEnds(value: unknown): StopEnds {
  const out: StopEnds = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const [id, raw] of Object.entries(value as Record<string, unknown>).slice(0, 200)) {
    if (!raw || typeof raw !== 'object') continue;
    const { endDate, endTime } = raw as Record<string, unknown>;
    const end: StopEnd = {};
    if (typeof endDate === 'string' && DATE.test(endDate)) end.endDate = endDate;
    if (typeof endTime === 'string' && TIME.test(endTime.slice(0, 5))) end.endTime = endTime.slice(0, 5);
    if (end.endDate || end.endTime) out[id.slice(0, 64)] = end;
  }
  return out;
}

export async function fetchPlanExtras(planId: string): Promise<PlanExtras> {
  const { data, error } = await supabase.from('md_plan_extras').select('checklist, stop_days').eq('plan_id', planId).maybeSingle();
  if (error) throw error;
  return { checklist: cleanChecklist(data?.checklist), stopEnds: cleanStopEnds(data?.stop_days) };
}

/** Saves every stop's finish (tracker 36). Only the stops still on the plan are kept. */
export async function saveStopEnds(planId: string, ends: StopEnds, stopIds: string[]): Promise<StopEnds> {
  const kept = cleanStopEnds(Object.fromEntries(Object.entries(ends).filter(([id]) => stopIds.includes(id))));
  const { error } = await supabase.from('md_plan_extras').upsert({ plan_id: planId, stop_days: kept, updated_at: new Date().toISOString() }, { onConflict: 'plan_id' });
  if (error) throw error;
  return kept;
}

export async function saveChecklist(planId: string, checklist: ChecklistItem[] | null): Promise<void> {
  const { error } = await supabase.from('md_plan_extras').upsert({ plan_id: planId, checklist: cleanChecklist(checklist), updated_at: new Date().toISOString() }, { onConflict: 'plan_id' });
  if (error) throw error;
}

/** Tracker 41: what a guest sees (shared items only, with who has got each), and the stops' finish times. */
export async function fetchSharedExtras(planId: string): Promise<{ items: SharedChecklistItem[] | null; stopEnds: StopEnds } | null> {
  const shared = await fetchSharedChecklist(planId);
  return shared ? { items: shared.items, stopEnds: cleanStopEnds(shared.stopDays) } : null;
}

/** Tracker 41: your own tick and note on a shared item. Ticking an "anyone can tick it" item tells everyone you've got it. */
export async function markChecklistItem(planId: string, itemId: string, mark: { done: boolean; note: string | null; noteShared: boolean }): Promise<void> {
  const key = existingPlanKey(planId);
  const { error } = await supabase.rpc('md_mark_checklist_item', { p_plan: planId, p_item: itemId, p_done: mark.done,
    p_note: mark.note ?? null, p_note_shared: mark.noteShared, ...(key ? { p_guest_key: key } : {}) });
  if (error) throw error;
}
