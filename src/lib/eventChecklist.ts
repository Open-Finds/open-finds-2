import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { existingPlanKey } from './myRsvp';

/**
 * An event's checklist (founder, 20 Dec). It's kept in its own table, md_plan_extras, first made for Michael's app and
 * added to the live database on 19 Dec. Only the host and co-hosts read the whole list and change it (the table's own
 * rules); everyone who can open the event sees its shared items through md_guest_checklist (20 Dec, tracker 41).
 */
export type ChecklistItem = {
  id: string; text: string; done: boolean;
  /** A heading such as Essential or Optional: no tick box. */
  kind?: 'heading';
  /** false: only the host and co-hosts see it. Missing means guests see it. */
  shared?: boolean;
  /** Anyone can tick it, to say they've got it; it shows ticked for everyone (Michael's app, tracker 41). */
  contribute?: boolean;
};

export const CHECKLIST_MAX = 100;
export const CHECKLIST_TEXT_MAX = 200;

function cleanItem(item: Partial<ChecklistItem> & { id: string; text: string }): ChecklistItem {
  const out: ChecklistItem = { id: item.id.slice(0, 100), text: item.text.slice(0, CHECKLIST_TEXT_MAX), done: item.done === true };
  if (item.kind === 'heading') { out.kind = 'heading'; out.done = false; }
  if (item.shared === false) out.shared = false;
  if (item.contribute === true && !out.kind) out.contribute = true;
  return out;
}

const isItem = (item: unknown): item is Partial<ChecklistItem> & { id: string; text: string } =>
  !!item && typeof item === 'object' && typeof (item as ChecklistItem).id === 'string' && !!(item as ChecklistItem).id && typeof (item as ChecklistItem).text === 'string';

export function cleanChecklist(value: unknown): ChecklistItem[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter(isItem).slice(0, CHECKLIST_MAX).map(cleanItem);
}

/* ── What guests see (the database's md_guest_checklist): shared items only, with who has got each one. ── */

export type ChecklistTaker = { name: string; contributed: boolean; note: string | null; mine: boolean };
export type ChecklistMark = { done: boolean; note: string | null; noteShared: boolean };
/** done: for an "anyone can tick it" item, someone has got it; for any other item, this person ticked it. */
export type SharedChecklistItem = ChecklistItem & { takers: ChecklistTaker[]; mine: ChecklistMark | null };
export type SharedChecklist = { items: SharedChecklistItem[] | null; stopDays: unknown };

const text = (value: unknown, max: number) => typeof value === 'string' ? value.slice(0, max) : null;

export function cleanSharedItems(value: unknown): SharedChecklistItem[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter(isItem).slice(0, CHECKLIST_MAX).map(raw => {
    const item = raw as Record<string, unknown>;
    const takers = Array.isArray(item.takers) ? (item.takers as Record<string, unknown>[]).filter(t => t && typeof t === 'object').slice(0, 100)
      .map(t => ({ name: text(t.name, 80) || 'Someone', contributed: t.contributed === true, note: text(t.note, 500), mine: t.mine === true })) : [];
    const m = item.mine && typeof item.mine === 'object' ? item.mine as Record<string, unknown> : null;
    return { ...cleanItem(raw), done: raw.kind === 'heading' ? false : item.done === true, takers,
      mine: m ? { done: m.done === true, note: text(m.note, 500), noteShared: m.note_shared === true } : null };
  });
}

/** Anyone who can open the event, signed in or not (a private event's password pass is sent too). Null: they can't see it. */
export async function fetchSharedChecklist(planId: string): Promise<SharedChecklist | null> {
  const key = existingPlanKey(planId);
  const { data, error } = await supabase.rpc('md_guest_checklist', { p_plan: planId, ...(key ? { p_guest_key: key } : {}) });
  if (error) throw error;
  if (!data || typeof data !== 'object') return null;
  const raw = data as { items?: unknown; stop_days?: unknown };
  return { items: cleanSharedItems(raw.items), stopDays: raw.stop_days ?? {} };
}

export async function fetchChecklist(planId: string): Promise<ChecklistItem[] | null> {
  const { data, error } = await supabase.from('md_plan_extras').select('checklist').eq('plan_id', planId).maybeSingle();
  if (error) throw error;
  return cleanChecklist(data?.checklist);
}

/** Saves the whole list; null removes it. Nothing else in the row is touched. */
export async function saveChecklist(planId: string, checklist: ChecklistItem[] | null): Promise<void> {
  const { error } = await supabase.from('md_plan_extras').upsert({ plan_id: planId, checklist: cleanChecklist(checklist), updated_at: new Date().toISOString() }, { onConflict: 'plan_id' });
  if (error) throw error;
}

/* ── The switch in Settings > Advanced settings: off by default, kept on this phone or browser. ── */

const KEY = 'unsaved:checklist-on';
const CHANGED = 'unsaved-checklist-setting';

export function checklistOn(): boolean {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

export function setChecklistOn(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY);
    window.dispatchEvent(new Event(CHANGED));
  } catch { /* storage unavailable: it stays off */ }
}

export function useChecklistOn(): boolean {
  const [on, setOn] = useState(checklistOn);
  useEffect(() => {
    const refresh = () => setOn(checklistOn());
    window.addEventListener(CHANGED, refresh);
    window.addEventListener('storage', refresh);
    return () => { window.removeEventListener(CHANGED, refresh); window.removeEventListener('storage', refresh); };
  }, []);
  return on;
}
