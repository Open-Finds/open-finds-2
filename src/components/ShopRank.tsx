import { ArrowDown, ArrowUp, Plus } from 'lucide-react';
import type { MemoryStop } from '../lib/supabase';
import { dropAt, moveOne, nth, putIn, TIER_LOOK, type Ranked, type Ranker } from '../lib/ranking';
import type { RankView } from './RankBoard';
import { TierButtons } from './TierButtons';

const step = 'grid size-12 place-items-center rounded-md bg-info-soft text-info disabled:opacity-40';
/** Under a photo: where everyone has its shop, and my own letter or number to change (founder, 25 Dec 2026). */
export function ShopRank({ stop, view, rankers, onChange, error }: { stop: MemoryStop; view: RankView; rankers: Ranker[]; onChange?: (list: Ranked[]) => void; error: string }) {
  const list = rankers.find((r) => r.me)?.list ?? [], spot = list.findIndex((r) => r.id === stop.id), mine = list[spot];
  return <section aria-label="Ranking" className="grid gap-3">
    {(rankers.length > 1 || !onChange) && <ul className="flex flex-wrap gap-x-4 gap-y-2">{rankers.map((r) => { const at = r.list.findIndex((x) => x.id === stop.id), tier = r.list[at]?.tier;
      return <li key={r.id} className="flex items-center gap-2 text-small font-semibold"><span className={`look-heading grid h-9 min-w-9 place-items-center rounded-sm px-1.5 ${at < 0 ? 'border-2 border-dashed border-input text-muted-foreground' : view === 'tiers' ? TIER_LOOK[tier!] : 'bg-muted'}`}>{at < 0 ? '?' : view === 'tiers' ? tier : nth(at + 1)}</span>
        <span>{r.me ? 'You' : r.name.trim().split(/\s+/)[0]}{at < 0 && <span className="sr-only">, not ranked yet</span>}</span></li>; })}</ul>}
    {onChange && (view === 'tiers' ? <div><p className="mb-2 text-label">{mine ? 'Change your letter' : 'Give it your letter'}</p><TierButtons compact value={mine?.tier ?? null} name={stop.name} onChoose={(t) => onChange(putIn(list, stop.id, t))} /></div>
      : !mine ? <button type="button" className="btn-outline min-h-11 w-full text-info" onClick={() => onChange(dropAt(list, stop.id, null))}><Plus size={18} aria-hidden />Add to my list</button>
      : <div className="flex items-center gap-2"><p className="flex-1 font-semibold" aria-live="polite">Your number {spot + 1} of {list.length}</p>
        <button type="button" className={step} aria-label="Move up one" disabled={!spot} onClick={() => onChange(moveOne(list, stop.id, -1))}><ArrowUp size={20} aria-hidden /></button>
        <button type="button" className={step} aria-label="Move down one" disabled={spot === list.length - 1} onClick={() => onChange(moveOne(list, stop.id, 1))}><ArrowDown size={20} aria-hidden /></button></div>)}
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
  </section>;
}
