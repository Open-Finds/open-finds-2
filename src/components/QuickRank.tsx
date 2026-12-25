import { useState } from 'react';
import type { MemoryStop } from '../lib/supabase';
import { dropAt, dropIn, putIn, type Ranked, type Tier } from '../lib/ranking';
import { suburbOf } from '../lib/venuePage';
import { FullPage } from './FullPage';
import { ShopPicture } from './ShopPicture';
import { TierButtons } from './TierButtons';

type Asking = {
  ids: string[]; stops: MemoryStop[]; list: Ranked[]; photoOf: (id: string) => string | null; onChange: (list: Ranked[]) => void;
  /** Off in an album with only 1, 2, 3: then it is just which was better, and `list` has at least one shop. */
  letters?: boolean;
};
/** Where it could go: which half it belongs to is asked until there is one spot left. No tier: anywhere on the list. */
type Duel = { tier: Tier | null; others: string[]; from: number; to: number };

/** One shop at a time: S to D, then which of two was better, so the numbers sort themselves out (founder, 25 Dec 2026). */
export function QuickRank({ onDone, onBack, ...asking }: Asking & { onDone: () => void; onBack: () => void }) {
  const [at, setAt] = useState(0);
  // A new one for each shop, so it starts from the list as it is by then.
  return <One key={asking.ids[at]} {...asking} at={at} onNext={() => { if (at + 1 < asking.ids.length) setAt(at + 1); else onDone(); }} onBack={onBack} />;
}

function One({ ids, at, stops, list, photoOf, letters = true, onChange, onNext, onBack }: Asking & { at: number; onNext: () => void; onBack: () => void }) {
  const [duel, setDuel] = useState<Duel | null>(() => {
    const others = list.filter((r) => r.id !== ids[at]).map((r) => r.id);
    return letters ? null : { tier: null, others, from: 0, to: others.length };
  });
  const shop = stops.find((s) => s.id === ids[at]), other = duel && stops.find((s) => s.id === duel.others[(duel.from + duel.to) >> 1]);
  if (!shop) return null;
  const choose = (tier: Tier) => {
    const others = list.filter((r) => r.tier === tier && r.id !== shop.id).map((r) => r.id);
    // Saved already: leaving in the middle of the questions keeps it in its tier.
    onChange(putIn(list, shop.id, tier));
    if (others.length) setDuel({ tier, others, from: 0, to: others.length }); else onNext();
  };
  const put = (before: string | null) => { onChange(duel!.tier ? dropIn(list, shop.id, duel!.tier, before) : dropAt(list, shop.id, before)); onNext(); };
  const middle = duel ? (duel.from + duel.to) >> 1 : 0;
  const answer = (mine: boolean) => {
    const from = mine ? duel!.from : middle + 1, to = mine ? middle : duel!.to;
    if (from < to) setDuel({ ...duel!, from, to }); else put(duel!.others[from] ?? null);
  };
  return <FullPage title={other ? 'Which was better?' : 'Rank it'} onBack={onBack} action={ids.length > 1 && <span className="text-small text-muted-foreground" aria-live="polite">{at + 1} of {ids.length}</span>}>
    {ids.length > 1 && <div aria-hidden className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width] motion-reduce:transition-none" style={{ width: `${100 * at / ids.length}%` }} /></div>}
    {other ? <>
      <p className="mt-3 text-muted-foreground">{duel.tier ? `Both are in ${duel.tier}. ` : ''}Tap your favourite.</p>
      <div className="mt-3 grid grid-cols-2 gap-3">{[shop, other].map((s, i) => <button key={s.id} type="button" className="flex flex-col items-center rounded-lg border border-border bg-card p-2 pb-3 text-center font-semibold leading-tight" onClick={() => answer(i === 0)}>
        <ShopPicture url={photoOf(s.id)} className="mb-2 aspect-[3/4] w-full" />{s.name}</button>)}</div>
      <button type="button" className="btn-ghost mt-3 min-h-11 w-full" onClick={() => put(duel.others[middle + 1] ?? null)}>Too close to call</button>
      {!duel.tier && <button type="button" className="btn-ghost min-h-11 w-full" onClick={onNext}>{at + 1 < ids.length ? 'Skip for now' : 'Not now'}</button>}
    </> : <>
      <ShopPicture key={shop.id} url={photoOf(shop.id)} className="mt-3 h-[40dvh] w-full rounded-lg" />
      <h2 className="look-heading mt-4 text-title">{shop.name}</h2>
      <p className="mb-4 text-small text-muted-foreground">{[suburbOf(shop.address), 'S is the best, D is never again.'].filter(Boolean).join('. ')}</p>
      <TierButtons value={list.find((r) => r.id === shop.id)?.tier ?? null} name={shop.name} onChoose={choose} />
      <button type="button" className="btn-ghost mt-3 min-h-11 w-full" onClick={onNext}>{at + 1 < ids.length ? 'Skip for now' : 'Not now'}</button>
    </>}
  </FullPage>;
}
