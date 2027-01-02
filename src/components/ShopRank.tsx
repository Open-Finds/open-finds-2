import { Crown } from 'lucide-react';
import { nth, TIER_LOOK, type Ranker } from '../lib/ranking';
import type { RankView } from './RankBoard';
import { Face } from './Face';

const SHOWN = 5;
/** On an open photo: the letter or number everyone gave its shop, each with their face. It is changed in the ranking (founder, 26 Dec 2026). */
export function ShopRank({ id, view, rankers }: { id: string; view: RankView; rankers: Ranker[] }) {
  const placed = rankers.flatMap((who) => { const at = who.list.findIndex((r) => r.id === id); return at < 0 ? [] : [{ who, at, tier: who.list[at].tier }]; });
  if (!placed.length) return null;
  return <ul aria-label="Ranking" className="flex items-center gap-3">{placed.slice(0, SHOWN).map(({ who, at, tier }) => <li key={who.id} className="relative">
    <span className="sr-only">{who.me ? 'You' : who.name}: {view === 'tiers' ? tier : nth(at + 1)}</span>
    <span aria-hidden className={`look-heading grid h-10 min-w-10 place-items-center rounded-sm px-1.5 text-heading tabular-nums ${view === 'tiers' ? TIER_LOOK[tier] : 'bg-card text-card-foreground'}`}>{view === 'tiers' ? tier : at ? at + 1 : <Crown size={22} strokeWidth={2.5} className="text-info" />}</span>
    {rankers.length > 1 && <Face name={who.me ? 'You' : who.name} className="absolute -bottom-1.5 -right-2 size-6 border-2 border-card text-xs" />}</li>)}
    {placed.length > SHOWN && <li className="text-small font-bold">+{placed.length - SHOWN}</li>}</ul>;
}
