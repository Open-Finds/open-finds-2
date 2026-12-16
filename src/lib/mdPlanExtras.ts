import { sortStopsForNight, supabase, type Stop } from './supabase';
import { isDate } from './eventTiming';

/**
 * MD's Settings, trackers 19 and 21: each stop's day (or no set time), and the event's checklist. Kept in their own table
 * (supabase/staging-only/md_plan_extras.sql), so the main app's plans and stops are unchanged.
 */
export type StopDay = { date?: string; noTime?: boolean };
export type StopDays = Record<string, StopDay>;
export type ChecklistItem = { id: string; text: string; done: boolean };
export type PlanExtras = { days: StopDays; checklist: ChecklistItem[] | null };
/** A stop with its day worked out; `no_time` hides the time wherever the app shows one (see isUntimed). */
export type DayStop = Stop & { day: string; no_time: boolean };

export const CHECKLIST_MAX = 100;
export const CHECKLIST_TEXT_MAX = 200;

export function cleanDays(value: unknown): StopDays {
  const days: StopDays = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return days;
  for (const [id, raw] of Object.entries(value as Record<string, StopDay | null>)) {
    const date = typeof raw?.date === 'string' && isDate(raw.date) ? raw.date : undefined;
    if (date || raw?.noTime === true) days[id] = { ...(date ? { date } : {}), ...(raw?.noTime === true ? { noTime: true } : {}) };
  }
  return days;
}

export function cleanChecklist(value: unknown): ChecklistItem[] | null {
  if (!Array.isArray(value)) return null;
  return (value as Partial<ChecklistItem>[]).filter(item => typeof item?.id === 'string' && typeof item.text === 'string')
    .slice(0, CHECKLIST_MAX).map(item => ({ id: item.id!, text: item.text!.slice(0, CHECKLIST_TEXT_MAX), done: item.done === true }));
}

export async function fetchPlanExtras(planId: string): Promise<PlanExtras> {
  const { data, error } = await supabase.from('md_plan_extras').select('stop_days, checklist').eq('plan_id', planId).maybeSingle();
  if (error) throw error;
  return { days: cleanDays(data?.stop_days), checklist: cleanChecklist(data?.checklist) };
}

/** Only the half being changed is sent, so a checklist edit never undoes a co-host's date edit. */
async function save(planId: string, half: { stop_days: StopDays } | { checklist: ChecklistItem[] | null }): Promise<void> {
  const { error } = await supabase.from('md_plan_extras').upsert({ plan_id: planId, ...half, updated_at: new Date().toISOString() }, { onConflict: 'plan_id' });
  if (error) throw error;
}
export const saveStopDays = (planId: string, days: StopDays) => save(planId, { stop_days: cleanDays(days) });
export const saveChecklist = (planId: string, checklist: ChecklistItem[] | null) => save(planId, { checklist: cleanChecklist(checklist) });

/** Every stop with its day: its own, or the event's first day. In day order, then time; stops with no set time close their day. */
export function withDays(stops: Stop[], days: StopDays, planDate: string): DayStop[] {
  return sortStopsForNight(stops.map(stop => ({ ...stop, day: days[stop.id]?.date ?? planDate, no_time: !!days[stop.id]?.noTime })));
}

/** The finish an event needs so its last day isn't after it has ended; null when it already fits. */
export function endFor(planDate: string, endDate: string | null | undefined, endTime: string | null | undefined, dates: string[]): { end_date: string; end_time: string } | null {
  const last = [planDate, ...dates].sort().pop()!;
  return last > (endDate && endTime ? endDate : planDate) ? { end_date: last, end_time: endTime?.slice(0, 5) || '23:59' } : null;
}

/** The event moved to another date: its stops' days move by the same number of days. */
export function shiftDays(days: StopDays, from: string, to: string): StopDays {
  const utc = (date: string) => Date.parse(`${date}T00:00:00Z`);
  const by = utc(to) - utc(from);
  if (!by) return days;
  return Object.fromEntries(Object.entries(days).map(([id, day]) => [id, day.date ? { ...day, date: new Date(utc(day.date) + by).toISOString().slice(0, 10) } : day]));
}

export const shortDay = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
