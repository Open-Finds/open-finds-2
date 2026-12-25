import { useState } from 'react';
import type { MemoryStop } from '../lib/supabase';
import { dropIn, putIn, type Ranked, type Tier } from '../lib/ranking';
import { suburbOf } from '../lib/venuePage';
import { FullPage } from './FullPage';
import { ShopPicture } from './ShopPicture';
import { TierButtons } from './TierButtons';

/** Its neighbours in the tier it was put in: which half it belongs to is asked until there is one spot left. */
type Duel = { tier: Tier; others: string[]; from: number; to: number };

/** One shop at a time: S to D, then which of two was better, so the numbers sort themselves out (founder, 25 Dec 2026). */
export function QuickRank({ ids, stops, list, photoOf, onChange, onDone, onBack }: {
  ids: string[]; stops: MemoryStop[]; list: Ranked[]; photoOf: (id: string) => string | null; onChange: (list: Ranked[]) => void; onDone: () => void; onBack: () => void;
}) {
  const [at, setAt] = useState(0);
  const [duel, setDuel] = useState<Duel | null>(null);
  const shop = stops.find((s) => s.id === ids[at]), other = duel && stops.find((s) => s.id === duel.others[(duel.from + duel.to) >> 1]);
  const next = () => { setDuel(null); if (at + 1 < ids.length) setAt(at + 1); else onDone(); };
  if (!shop) return null;
  const choose = (tier: Tier) => {
    const others = list.filter((r) => r.tier === tier && r.id !== shop.id).map((r) => r.id);
    // Saved already: leaving in the middle of the questions keeps it in its tier.
    onChange(putIn(list, shop.id, tier));
    if (others.length) setDuel({ tier, others, from: 0, to: others.length }); else next();
  };
  const answer = (mine: boolean) => {
    const mid = (duel!.from + duel!.to) >> 1, from = mine ? duel!.from : mid + 1, to = mine ? mid : duel!.to;
    if (from < to) { setDuel({ ...duel!, from, to }); return; }
    onChange(dropIn(list, shop.id, duel!.tier, duel!.others[from] ?? null)); next();
  };
  const tie = () => { onChange(dropIn(list, shop.id, duel!.tier, duel!.others[((duel!.from + duel!.to) >> 1) + 1] ?? null)); next(); };
  return <FullPage title={other ? 'Which was better?' : 'Rank it'} onBack={onBack} action={ids.length > 1 && <span className="text-small text-muted-foreground" aria-live="polite">{at + 1} of {ids.length}</span>}>
    {ids.length > 1 && <div aria-hidden className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width] motion-reduce:transition-none" style={{ width: `${100 * at / ids.length}%` }} /></div>}
    {other ? <>
      <p className="mt-3 text-muted-foreground">Both are in {duel.tier}. Tap your favourite.</p>
      <div className="mt-3 grid grid-cols-2 gap-3">{[shop, other].map((s, i) => <button key={s.id} type="button" className="flex flex-col items-center rounded-lg border border-border bg-card p-2 pb-3 text-center font-semibold leading-tight" onClick={() => answer(i === 0)}>
        <ShopPicture url={photoOf(s.id)} className="mb-2 aspect-[3/4] w-full" />{s.name}</button>)}</div>
      <button type="button" className="btn-ghost mt-3 min-h-11 w-full" onClick={tie}>Too close to call</button>
    </> : <>
      <ShopPicture key={shop.id} url={photoOf(shop.id)} className="mt-3 h-[40dvh] w-full rounded-lg" />
      <h2 className="look-heading mt-4 text-title">{shop.name}</h2>
      <p className="mb-4 text-small text-muted-foreground">{[suburbOf(shop.address), 'S is the best, D is never again.'].filter(Boolean).join('. ')}</p>
      <TierButtons value={list.find((r) => r.id === shop.id)?.tier ?? null} name={shop.name} onChoose={choose} />
      <button type="button" className="btn-ghost mt-3 min-h-11 w-full" onClick={next}>{at + 1 < ids.length ? 'Skip for now' : 'Not now'}</button>
    </>}
  </FullPage>;
}
