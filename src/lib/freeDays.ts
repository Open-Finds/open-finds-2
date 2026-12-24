import { useCallback, useEffect, useState } from 'react';
import { fetchFreeDays, removeFreeDay, setFreeDayKeen, type FreeDay, type FreePart } from './supabase';
import { useCachedState, useRefreshOnReturn } from './cache';
import { localDate } from './planner';

export const FREE_PARTS: { value: FreePart; label: string }[] = [
  { value: 'any', label: 'All day' }, { value: 'morning', label: 'Morning' }, { value: 'afternoon', label: 'Afternoon' }, { value: 'evening', label: 'Evening' },
];

/** YYYY-MM-DD, `n` days after today. */
export function dayFromToday(n: number, now = new Date()): string {
  return localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, 12));
}

/** "Today", "Tomorrow", "Saturday" within the week, then "Sat 3 Jan". */
export function freeDayLabel(day: string, now = new Date()): string {
  if (day === dayFromToday(0, now)) return 'Today';
  if (day === dayFromToday(1, now)) return 'Tomorrow';
  const date = new Date(`${day}T12:00:00`);
  return (day < dayFromToday(7, now) ? date.toLocaleDateString('en-AU', { weekday: 'long' })
    : date.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })).replace(/,/g, '');
}
/** The same inside a sentence: "free today", "free on Saturday evening". */
export function freeWhen({ day, part }: Pick<FreeDay, 'day' | 'part'>, now = new Date()): string {
  const label = freeDayLabel(day, now), time = part === 'any' ? '' : ` ${part}`;
  if (label === 'Today') return part === 'evening' ? 'tonight' : part === 'any' ? 'today' : `this ${part}`;
  if (label === 'Tomorrow') return `tomorrow${time}`;
  return `on ${label}${time}`;
}

/** One entry each, soonest first: the row of people at the top. Me first. */
export function freePeople(days: FreeDay[]): FreeDay[][] {
  const people = new Map<string, FreeDay[]>();
  for (const d of days) people.set(d.user_id, [...(people.get(d.user_id) ?? []), d]);
  return [...people.values()].sort((a, b) => Number(b[0].is_own) - Number(a[0].is_own));
}

/** My free days and my friends'. The last copy shows at once; a failed load keeps it, quietly: the feed says when there is no signal. */
export function useFreeDays(friendIds: string) {
  const [all, setAll] = useCachedState<FreeDay[]>('free-days', []);
  const [problem, setProblem] = useState('');
  const reload = useCallback(async () => { try { setAll(await fetchFreeDays()); } catch { /* the last copy stays */ } }, [setAll]);
  useEffect(() => { void reload(); }, [reload, friendIds]);
  useRefreshOnReturn(() => void reload());
  const today = localDate();
  const days = all.filter((d) => d.day >= today);

  /** Shown at once, and put back when it couldn't be saved. */
  const keen = async (d: FreeDay) => {
    const flip = (on: boolean) => setAll((now) => now.map((x) => x.id === d.id && x.is_keen !== on ? { ...x, is_keen: on, keen_count: Math.max(0, x.keen_count + (on ? 1 : -1)) } : x));
    setProblem(''); flip(!d.is_keen);
    try { await setFreeDayKeen(d.id, !d.is_keen); } catch { flip(d.is_keen); setProblem('That could not be saved. Try again.'); void reload(); }
  };
  const remove = async (d: FreeDay) => {
    setProblem('');
    try { await removeFreeDay(d.id); setAll((now) => now.filter((x) => x.id !== d.id)); } catch { setProblem('That could not be removed. Try again.'); }
  };
  return { days, reload, keen, remove, problem };
}
