import { useEffect, useState } from 'react';
import { supabase } from './supabase';

/**
 * An event's checklist (founder, 20 Dec). It's kept in its own table, md_plan_extras, first made for Michael's app and
 * added to the live database on 19 Dec. Only signed-in people who can see the event can read it, and only its host and
 * co-hosts can change it (the table's own rules).
 */
export type ChecklistItem = { id: string; text: string; done: boolean };

export const CHECKLIST_MAX = 100;
export const CHECKLIST_TEXT_MAX = 200;

export function cleanChecklist(value: unknown): ChecklistItem[] | null {
  if (!Array.isArray(value)) return null;
  return (value as Partial<ChecklistItem>[]).filter(item => typeof item?.id === 'string' && typeof item.text === 'string')
    .slice(0, CHECKLIST_MAX).map(item => ({ id: item.id!, text: item.text!.slice(0, CHECKLIST_TEXT_MAX), done: item.done === true }));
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
