import { venueNameKey } from './venueNameKey';
import { nameTokens, normalizeAddress, normalizeName, streetKey } from './venueMatch';

/**
 * Same place, or another branch of the same chain? (founder, 21 Dec 2026)
 *
 * "McDonald's Bankstown", "McDonald's Bankstown Central" and "McDonald's Liverpool" are three places of one chain.
 * The chain is the name without its suburb and branch words ("mcdonald"). Two saves of one chain are the same
 * place when Google says so (same shared venue), or, for saves Google never checked, when they are within a short
 * walk or share a street address. Otherwise they are branches.
 */

export type BranchPlace = {
  id?: string;
  name: string;
  address: string;
  lat?: number | null;
  lon?: number | null;
  /** The shared (Google) venue a save is linked to. Two different ones are always two places. */
  venue_id?: string | null;
};

export type Likeness = 'same' | 'maybe' | 'branch';

/** Words that name a branch, not the chain: "McDonald's Bankstown Central", "Guzman y Gomez Westfield". */
const BRANCH_WORDS = new Set([
  'central', 'westfield', 'station', 'plaza', 'city', 'cbd', 'mall', 'square', 'centre', 'center', 'shop', 'store', 'branch',
  'north', 'south', 'east', 'west', 'upper', 'lower', 'village', 'markets', 'market', 'arcade', 'wharf', 'quay', 'airport',
]);
/** Names made only of these say what a place is, not which one ("Sports Club"), so they never make a chain. */
const GENERIC = new Set([
  'club', 'sports', 'leagues', 'league', 'rsl', 'hotel', 'pub', 'tavern', 'inn', 'bowling', 'bowls', 'golf', 'park', 'museum',
  'beach', 'library', 'pool', 'aquatic', 'gym', 'fitness', 'cinema', 'cinemas', 'theatre', 'gallery', 'garden', 'gardens',
  'reserve', 'lookout', 'church', 'school', 'surf', 'life', 'saving', 'of', 'at', 'on', 'in', 'by',
  'japanese', 'chinese', 'thai', 'korean', 'vietnamese', 'italian', 'indian', 'mexican', 'dining', 'food', 'bakery', 'pizza',
  'sushi', 'ramen', 'pho', 'bbq', 'grill', 'dessert', 'desserts', 'tea', 'coffee', 'espresso', 'brewing', 'brewery', 'wine',
]);
const STATES = new Set(['nsw', 'vic', 'qld', 'wa', 'sa', 'tas', 'act', 'nt', 'australia']);
const CITIES = new Set(['sydney', 'melbourne', 'brisbane', 'perth', 'adelaide', 'hobart', 'canberra', 'darwin']);

/**
 * The place part of an address (suburb, state), not the street: everything after the street ("12 King St"), so all of
 * "Eastwood, Sydney NSW" or a bare "Sydney".
 */
function localityTokens(address: string): Set<string> {
  const parts = address.split(',');
  const locality = parts.length > 1 && /\d/.test(parts[0]) ? parts.slice(1).join(' ') : address;
  return new Set(normalizeAddress(locality).split(' ').filter((t) => t && !STATES.has(t) && !/^\d+$/.test(t)));
}

/** The chain's words: the name without its suburb and branch words. Empty when the name is only generic words. */
export function brandTokens(p: Pick<BranchPlace, 'name' | 'address'>): string[] {
  // Numbers stay ("Level 33" isn't "Level 8"); nameTokens would drop a one-digit one.
  const all = normalizeName(p.name).split(' ').filter((t) => /\d/.test(t) || nameTokens(t).length > 0);
  const place = localityTokens(p.address);
  const kept = all.filter((t) => !place.has(t) && !BRANCH_WORDS.has(t));
  const brand = kept.length ? kept : all;
  return brand.some((t) => !GENERIC.has(t) && t.length >= 3) ? [...new Set(brand)].sort() : [];
}

/** One chain, one key ("mcdonald"). Empty: the name can't group with anything. */
export function brandKey(p: Pick<BranchPlace, 'name' | 'address'>): string {
  return brandTokens(p).join(' ');
}

/** How the chain is shown on a grouped card: the name without the branch's own suburb words ("McDonald's"). */
export function brandName(p: Pick<BranchPlace, 'name' | 'address'>): string {
  const brand = new Set(brandTokens(p));
  if (!brand.size) return p.name;
  const words = p.name.split(/\s+/).filter((word) => {
    const tokens = normalizeName(word).split(' ').filter(Boolean);
    return tokens.length === 0 ? false : tokens.some((t) => brand.has(t)) || ['the', 'and', 'a'].includes(tokens[0]);
  });
  const name = words.join(' ').replace(/[\s\-–|·,(]+$/, '').replace(/^(the|and|a)\s+$/i, '').trim();
  return name || p.name;
}

function metres(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

const spot = (p: BranchPlace) => (p.lat != null && p.lon != null ? { lat: p.lat, lon: p.lon } : null);

/** One chain: the same key, or one name's words all inside the other's ("Ishiyama" / "Ishiyama Japanese Dining"). */
export function sameChain(a: BranchPlace, b: BranchPlace): boolean {
  const ka = brandTokens(a);
  const kb = brandTokens(b);
  if (ka.length && kb.length) {
    if (ka.join(' ') === kb.join(' ')) return true;
    const [small, big] = ka.length <= kb.length ? [ka, kb] : [kb, ka];
    return small.some((t) => !GENERIC.has(t)) && small.every((t) => big.includes(t));
  }
  // Generic names ("Bowling Club") only match exactly. Compared with every alphabet kept: two names in Chinese or Korean used
  // to be nothing but spaces here, so any two of them counted as one chain (29 Dec 2026).
  const name = venueNameKey(a.name);
  return !!name && name === venueNameKey(b.name);
}

/** Within this, two saves of one chain are one place (a food court can hold two different chains, never two of one). */
const SAME_SPOT_METRES = 150;

/**
 * Same place, another branch, or null when they aren't one chain at all.
 * 'maybe': one of them has no street address or map pin (an old "Sydney"), so only the person can tell.
 */
export function compareVenues(a: BranchPlace, b: BranchPlace): Likeness | null {
  if (!sameChain(a, b)) return null;
  if (a.venue_id && b.venue_id) return a.venue_id === b.venue_id ? 'same' : 'branch';
  const sa = streetKey(a.address);
  const sb = streetKey(b.address);
  if (sa && sb && sa === sb) return 'same';
  if (normalizeAddress(a.address) === normalizeAddress(b.address)) return 'same';
  const pa = spot(a);
  const pb = spot(b);
  if (pa && pb && sa && sb) return metres(pa, pb) <= SAME_SPOT_METRES ? 'same' : 'branch';
  if (sa && sb) return 'branch';
  // A pin from a real address ("Bankstown Central, North Terrace, Bankstown NSW 2200") can be trusted; one from "Sydney" can't.
  const vague = (address: string) => !/\d/.test(address);
  if (pa && pb && !vague(a.address) && !vague(b.address)) return metres(pa, pb) <= SAME_SPOT_METRES ? 'same' : 'branch';
  // One address is vague ("Sydney", "Burwood, Sydney NSW"). Nearby pins still say same; otherwise ask.
  if (pa && pb && metres(pa, pb) <= SAME_SPOT_METRES) return 'same';
  // "Eastwood, Sydney NSW" and "Burwood, Sydney NSW" share only the city: that's two suburbs.
  const suburbs = (address: string) => {
    const all = localityTokens(address);
    const local = [...all].filter((t) => !CITIES.has(t));
    return new Set(local.length ? local : all);
  };
  const la = suburbs(a.address);
  const lb = suburbs(b.address);
  const shared = [...la].some((t) => lb.has(t)) || la.size === 0 || lb.size === 0;
  return shared ? 'maybe' : 'branch';
}

/**
 * Before AI Save saves a place: the saved venue it's probably the same as, if any.
 * A Google place against a Google-linked save is left to the server (it returns the save it already has), and a
 * different Google place of the same chain is a branch, so neither asks.
 */
export function findSamePlace<V extends BranchPlace>(candidate: BranchPlace & { verified?: boolean }, saved: V[]): { venue: V; likeness: 'same' | 'maybe' } | null {
  let best: { venue: V; likeness: 'same' | 'maybe' } | null = null;
  for (const venue of saved) {
    if (candidate.verified && venue.venue_id && !candidate.venue_id) continue;
    const likeness = compareVenues(candidate, venue);
    if (likeness === 'same') return { venue, likeness };
    if (likeness === 'maybe' && !best) best = { venue, likeness };
  }
  return best;
}

export type BranchGroup<V> = { key: string; name: string; venues: V[] };

/**
 * Saved Venues: a chain with two or more branches becomes one card. Same-place copies stay apart (the duplicates
 * check offers to remove them), and a chain the person split ("Not the same chain") never groups.
 * Returns the list in its order, each item a venue or a group (at the place of its first branch).
 */
export function groupBranches<V extends BranchPlace>(list: V[], split: ReadonlySet<string> = new Set(), canGroup: (v: V) => boolean = () => true): (V | BranchGroup<V>)[] {
  const byKey = new Map<string, V[]>();
  for (const v of list) {
    const key = brandKey(v);
    if (!key || split.has(key) || !canGroup(v)) continue;
    byKey.set(key, [...(byKey.get(key) ?? []), v]);
  }
  const groups = new Map<string, BranchGroup<V>>();
  for (const [key, venues] of byKey) {
    if (venues.length < 2) continue;
    // Only real branches: every pair is told apart. A pair that may be one place goes to the duplicates check instead.
    const branches = venues.every((a, i) => venues.every((b, j) => j <= i || compareVenues(a, b) === 'branch'));
    if (!branches) continue;
    const name = [...venues.map((v) => brandName(v))].sort((x, y) => x.length - y.length)[0];
    groups.set(key, { key, name, venues });
  }
  const placed = new Set<string>();
  const out: (V | BranchGroup<V>)[] = [];
  for (const v of list) {
    const key = brandKey(v);
    const group = key && canGroup(v) ? groups.get(key) : undefined;
    if (!group) { out.push(v); continue; }
    if (placed.has(key)) continue;
    placed.add(key);
    out.push(group);
  }
  return out;
}

export function isBranchGroup<V>(item: V | BranchGroup<V>): item is BranchGroup<V> {
  return !!item && typeof item === 'object' && 'venues' in item && Array.isArray((item as BranchGroup<V>).venues);
}

/** The pair's key for "Keep both", the same whichever way round. */
export function pairKey(a: { id: string }, b: { id: string }): string {
  return [a.id, b.id].sort().join(':');
}

/** Saved venues that are probably one place saved twice, oldest first in each pair, minus pairs marked "Keep both". */
export function possibleDuplicates<V extends BranchPlace & { id: string; created_at?: string }>(saved: V[], kept: ReadonlySet<string> = new Set()): [V, V][] {
  const oldest = [...saved].sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? ''));
  const pairs: [V, V][] = [];
  const paired = new Set<string>();
  for (let i = 0; i < oldest.length; i++) {
    for (let j = i + 1; j < oldest.length; j++) {
      const a = oldest[i];
      const b = oldest[j];
      if (paired.has(b.id) || kept.has(pairKey(a, b))) continue;
      if (compareVenues(a, b) === 'same') { pairs.push([a, b]); paired.add(b.id); }
    }
  }
  return pairs;
}

/** Other saved branches of this venue's chain, nearest first. */
export function otherBranches<V extends BranchPlace & { id: string }>(venue: BranchPlace & { id: string }, saved: V[]): (V & { km: number | null })[] {
  const here = spot(venue);
  return saved
    .filter((v) => v.id !== venue.id && compareVenues(venue, v) === 'branch')
    .map((v) => { const there = spot(v); return { ...v, km: here && there ? metres(here, there) / 1000 : null }; })
    .sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
}

/**
 * "Switch branch": your own saved branches first, then other branches people have saved, nearest first. A place that is
 * this venue, or one already listed, is left out.
 */
export function switchableBranches<V extends BranchPlace & { id: string }>(venue: BranchPlace & { id: string }, mine: V[], shared: V[]): (V & { km: number | null })[] {
  const own = otherBranches(venue, mine);
  const others = otherBranches(venue, shared).filter((b) => !own.some((o) => o.id === b.id || compareVenues(o, b) === 'same'));
  return [...own, ...others.filter((b, i) => !others.slice(0, i).some((a) => compareVenues(a, b) === 'same'))]
    .sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
}

/**
 * Randomise: a chain is one choice, whatever number of branches is saved, and only its nearest branch can be picked
 * (to `centre` when there is one). Keeps the pool's order otherwise. Names that can't group are left alone.
 */
export function oneBranchEach<V extends BranchPlace>(pool: V[], centre?: { lat: number; lon: number } | null): V[] {
  const best = new Map<string, V>();
  const far = (v: V) => { const s = spot(v); return centre && s ? metres(centre, s) : Infinity; };
  for (const v of pool) {
    const key = brandKey(v);
    if (!key) continue;
    const now = best.get(key);
    if (!now || far(v) < far(now)) best.set(key, v);
  }
  return pool.filter((v) => { const key = brandKey(v); return !key || best.get(key) === v; });
}

/** A stop's chain is already in the plan: "never two branches of one chain in one plan". */
export function chainTaken(v: BranchPlace, taken: BranchPlace[]): boolean {
  const key = brandKey(v);
  return !!key && taken.some((t) => brandKey(t) === key);
}

const SPLIT_KEY = 'unsaved:not-same-chain';
const KEPT_KEY = 'unsaved:keep-both';

function readSet(key: string): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}
function addTo(key: string, value: string): Set<string> {
  const set = readSet(key);
  set.add(value);
  try { localStorage.setItem(key, JSON.stringify([...set])); } catch { /* full or blocked: it asks again next time */ }
  return set;
}

/** "Not the same chain" and "Keep both", kept on this phone for now (no database change yet). */
export const splitChains = () => readSet(SPLIT_KEY);
export const splitChain = (key: string) => addTo(SPLIT_KEY, key);
export const keptPairs = () => readSet(KEPT_KEY);
export const keepPair = (key: string) => addTo(KEPT_KEY, key);

/** A grouped chain's card, as the list, grid, photo and card views show it: the chain's name and "3 branches". */
export function groupCardVenue<V extends BranchPlace & { tags?: string[] | null; rating?: number | null; visited?: boolean; personal_note?: string | null }>(group: BranchGroup<V>): V {
  const first = group.venues[0];
  return { ...first, name: group.name, address: `${group.venues.length} branches`, tags: [], rating: null, visited: false, personal_note: null };
}
