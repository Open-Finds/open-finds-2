import { supabase } from './supabase';

/**
 * MD's Settings, tracker 21: the event's checklist, in its own table (supabase/staging-only/md_plan_extras.sql). Tracker 19's
 * dates for stops were kept here too, until the main app got days and blank times of its own (17 Dec 2026).
 */
export type ChecklistItem = { id: string; text: string; done: boolean };
export type PlanExtras = { checklist: ChecklistItem[] | null };

export const CHECKLIST_MAX = 100;
export const CHECKLIST_TEXT_MAX = 200;

export function cleanChecklist(value: unknown): ChecklistItem[] | null {
  if (!Array.isArray(value)) return null;
  return (value as Partial<ChecklistItem>[]).filter(item => typeof item?.id === 'string' && typeof item.text === 'string')
    .slice(0, CHECKLIST_MAX).map(item => ({ id: item.id!, text: item.text!.slice(0, CHECKLIST_TEXT_MAX), done: item.done === true }));
}

export async function fetchPlanExtras(planId: string): Promise<PlanExtras> {
  const { data, error } = await supabase.from('md_plan_extras').select('checklist').eq('plan_id', planId).maybeSingle();
  if (error) throw error;
  return { checklist: cleanChecklist(data?.checklist) };
}

export async function saveChecklist(planId: string, checklist: ChecklistItem[] | null): Promise<void> {
  const { error } = await supabase.from('md_plan_extras').upsert({ plan_id: planId, checklist: cleanChecklist(checklist), updated_at: new Date().toISOString() }, { onConflict: 'plan_id' });
  if (error) throw error;
}
