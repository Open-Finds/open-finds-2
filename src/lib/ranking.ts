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

/** Dropped in a tier, before one of its shops, or last in it (founder, 25 Dec 2026: drag to reorder). */
export function dropIn(list: Ranked[], id: string, tier: Tier, before: string | null): Ranked[] {
  const rest = list.filter((r) => r.id !== id), at = before === null ? -1 : rest.findIndex((r) => r.id === before && r.tier === tier);
  return sorted(at < 0 ? [...rest, { id, tier }] : [...rest.slice(0, at), { id, tier }, ...rest.slice(at)]);
}
/** Dropped in the 1, 2, 3 list. It keeps its letter when that still fits between the two beside it, or takes the nearest one that does. */
export function dropAt(list: Ranked[], id: string, before: string | null): Ranked[] {
  const rest = list.filter((r) => r.id !== id), found = before === null ? -1 : rest.findIndex((r) => r.id === before), at = found < 0 ? rest.length : found;
  const above = rest[at - 1], below = rest[at], now = list.find((r) => r.id === id) ?? above ?? below;
  const best = above ? TIERS.indexOf(above.tier) : 0, worst = below ? TIERS.indexOf(below.tier) : TIERS.length - 1;
  return [...rest.slice(0, at), { id, tier: TIERS[Math.min(worst, Math.max(best, now ? TIERS.indexOf(now.tier) : 0))] }, ...rest.slice(at)];
}
export const sameRanking = (a: Ranked[], b: Ranked[]) => a.length === b.length && a.every((r, i) => r.id === b[i].id && r.tier === b[i].tier);
