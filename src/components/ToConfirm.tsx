import { ChevronRight, MapPin } from 'lucide-react';
import type { AiSaveItem } from '../lib/aiSaveInbox';
import { venueNameKey } from '../lib/venueNameKey';

const same = (v: { name: string; address: string }) => `${venueNameKey(v.name)}|${venueNameKey(v.address)}`;
/** Rows of a post that are not saved: neither from this list nor in my places already, such as from another phone. */
const left = (item: AiSaveItem, mine: Set<string>) => (item.result?.rows ?? []).filter((r, i) => !item.saved?.[i] && !mine.has(same(r.venue)));

/** How many places of a post are still to be confirmed: read, but not saved because Google had no sure answer. */
export function toConfirm(item: AiSaveItem, mine = new Set<string>()): number {
  if (!item.finished || !item.result) return 0;
  const { rows, venue, choices } = item.result;
  // A list whose sure ones were saved: what is left. One nobody has looked at yet is all of it.
  if (rows?.length) return item.doneAt ? 0 : left(item, mine).length;
  return (venue && !mine.has(same(venue))) || (!venue && choices?.length) ? 1 : 0;
}

/**
 * On Places: posts with places that still need a look, one tap from being saved (founder, 30 Dec 2026: "remind user to confirm in places page").
 * They wait under Notifications too, but that is not where somebody looks for a place they thought they had saved.
 */
export function ToConfirm({ items, saved = [], onOpen }: { items: AiSaveItem[]; /** My places. */ saved?: { name: string; address: string }[]; onOpen: (item: AiSaveItem) => void }) {
  const mine = new Set(saved.map(same)), waiting = items.map((item) => ({ item, n: toConfirm(item, mine) })).filter(({ n }) => n), first = waiting[0];
  if (!first) return null;
  const all = waiting.reduce((sum, { n }) => sum + n, 0), names = first.item.result?.rows?.length ? left(first.item, mine).map((r) => r.venue.name) : [first.item.result?.venue?.name ?? 'Choose the right one'];
  return <button type="button" onClick={() => onOpen(first.item)} className="mt-3 flex min-h-14 w-full items-center gap-3 rounded-lg bg-ai-soft px-4 py-2 text-left text-ai-soft-foreground">
    <MapPin size={20} className="shrink-0" aria-hidden />
    <span className="min-w-0 flex-1"><span className="block text-label">{all} {all === 1 ? 'place' : 'places'} to confirm</span><span className="block truncate text-small">{names.join(', ')}</span></span>
    <ChevronRight size={20} className="shrink-0" aria-hidden /></button>;
}
