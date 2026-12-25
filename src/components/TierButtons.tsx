import { TIER_LOOK, TIERS, type Tier } from '../lib/ranking';

/** S to D as buttons: where a shop goes. */
export function TierButtons({ value, name, compact, onChoose }: { /** One slim row, where something else matters more. */ compact?: boolean; value: Tier | null; name: string; onChoose: (tier: Tier) => void }) {
  return <div role="group" aria-label={`Rank ${name}`} className="grid grid-cols-5 gap-2">{TIERS.map((t) => <button key={t} type="button" aria-pressed={value === t} aria-label={`Put ${name} in ${t}`} onClick={() => onChoose(t)}
    className={`look-heading grid ${compact ? 'min-h-11' : 'min-h-14'} place-items-center rounded-md text-title ${TIER_LOOK[t]} ${value === t ? 'ring-2 ring-foreground ring-offset-2 ring-offset-background' : ''}`}>{t}</button>)}</div>;
}
