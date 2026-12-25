/** An album's shops from best to last. Everyone in the album has their own, and each is one list: its tiers are S to D, its order is 1, 2, 3 (founder, 25 Dec 2026). */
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
/** One number up or down. Its letter follows when it has to. */
export function moveOne(list: Ranked[], id: string, by: 1 | -1): Ranked[] {
  const at = list.findIndex((r) => r.id === id);
  return at < 0 || !list[at + by] ? list : dropAt(list, id, list[by < 0 ? at - 1 : at + 2]?.id ?? null);
}
export const sameRanking = (a: Ranked[], b: Ranked[]) => a.length === b.length && a.every((r, i) => r.id === b[i].id && r.tier === b[i].tier);

/** Someone in the album and their own ranking: me first, then whoever made it. */
export type Ranker = { id: string; name: string; me: boolean; host: boolean; list: Ranked[] };
const ENDS = ['th', 'st', 'nd', 'rd'];
export const nth = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ENDS[n % 10] ?? 'th'}`;
/** One list, or everyone's beside each other. */
export type Who = 'all' | string;

/** `spot` is 0 for the best. `by`: whose best it is, with everyone's side by side. */
export type CoverShop = Ranked & { spot: number; by: Omit<Ranker, 'list' | 'host'>[] };
/**
 * The three shops at the top of the album. For one person their best three. For everyone, each person's best one, the
 * same shop once with all of them on it, the one most agree on first; then what is left from the maker's own list.
 */
export function coverShops(rankers: Ranker[], who: Who): CoverShop[] {
  const one = who === 'all' ? rankers.length === 1 ? rankers[0] : null : rankers.find((r) => r.id === who);
  if (one || who !== 'all') return (one?.list ?? []).slice(0, 3).map((r, spot) => ({ ...r, spot, by: [] }));
  const best = new Map<string, CoverShop>();
  for (const { list, id, name, me } of rankers) {
    const top = list[0], had = top && best.get(top.id);
    if (!top) continue;
    if (had) { had.by.push({ id, name, me }); if (TIERS.indexOf(top.tier) < TIERS.indexOf(had.tier)) had.tier = top.tier; } else best.set(top.id, { ...top, spot: 0, by: [{ id, name, me }] });
  }
  const tops = [...best.values()].sort((a, b) => b.by.length - a.by.length).slice(0, 3);
  const next = rankers.find((r) => r.host && r.list.length) ?? rankers.find((r) => r.list.length);
  return [...tops, ...(next?.list ?? []).map((r, spot) => ({ ...r, spot, by: [] })).filter((r) => !best.has(r.id)).slice(0, 3 - tops.length)];
}
/** One letter's shops, each once with whoever put it there: mine first, in my order. */
export function inTier(rankers: Ranker[], tier: Tier): { id: string; by: Ranker[] }[] {
  const shops = new Map<string, Ranker[]>();
  for (const who of rankers) for (const r of who.list) if (r.tier === tier) shops.set(r.id, [...(shops.get(r.id) ?? []), who]);
  return [...shops].map(([id, by]) => ({ id, by }));
}
