/** An album's shops from best to last. One list: its tiers are S to D, its order is 1, 2, 3 (founder, 25 Dec 2026). */
export const TIERS = ['S', 'A', 'B', 'C', 'D'] as const;
export type Tier = typeof TIERS[number];
export type Ranked = { id: string; tier: Tier };

export const TIER_LOOK: Record<Tier, string> = {
  S: 'bg-ai text-ai-foreground', A: 'bg-primary text-primary-foreground', B: 'bg-info text-info-foreground', C: 'bg-warning-soft text-foreground', D: 'bg-muted text-foreground',
};

const sorted = (list: Ranked[]) => TIERS.flatMap((t) => list.filter((r) => r.tier === t));
/** Into a tier, last in it; the one it is in already keeps its spot. */
export const putIn = (list: Ranked[], id: string, tier: Tier) => list.some((r) => r.id === id && r.tier === tier) ? list : sorted([...list.filter((r) => r.id !== id), { id, tier }]);
export const takeOut = (list: Ranked[], id: string) => list.filter((r) => r.id !== id);
/** One up or down. Past the edge of its tier it joins the next one, beside the shop it reached. */
export function moveOne(list: Ranked[], id: string, by: 1 | -1): Ranked[] {
  const at = list.findIndex((r) => r.id === id), to = list[at + by];
  if (at < 0 || !to) return list;
  if (to.tier !== list[at].tier) return list.map((r) => r.id === id ? { id, tier: to.tier } : r);
  const next = [...list];
  [next[at], next[at + by]] = [to, list[at]];
  return next;
}
