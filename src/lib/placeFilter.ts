import { DIETARY_OPTIONS } from './dietary';
import type { Coord } from './geolocation';
import { distanceKm } from './planner';
import type { SavedVenue } from './supabase';
import { normalizeTags, tagLabel, tagsOf } from './taxonomy';
import { matchesDietary, plainWords, searchWords } from './venueSearch';

/** Sort and filter for the Saved places page in Create plan (founder, 22 Dec 2026). Sorting orders; filtering hides. */
export type PlaceSort = 'name' | 'date' | 'near';
/** Each way of sorting with its two directions: tapping the same one again flips it. */
export const PLACE_SORTS: Record<PlaceSort, { label: string; first: string; flipped: string }> = {
  name: { label: 'Name', first: 'A to Z', flipped: 'Z to A' },
  date: { label: 'Date saved', first: 'Old to new', flipped: 'New to old' },
  near: { label: 'Distance', first: 'Nearest first', flipped: 'Furthest first' },
};

/** `km` and `mine` are 0, and `been` null, when they don't matter. */
export type PlaceFilter = { km: number; been: boolean | null; mine: number; cuisine: string[]; goodFor: string[]; dietary: string[] };
export const noFilter = (): PlaceFilter => ({ km: 0, been: null, mine: 0, cuisine: [], goodFor: [], dietary: [] });
export const MAX_KM = 30;

export const GOOD_FOR: { key: string; label: string }[] = [
  { key: 'budget_friendly', label: 'Budget friendly' }, { key: 'fine_dining', label: 'Fine dining' }, { key: 'casual', label: 'Casual' },
  { key: 'date_night', label: 'Date night' }, { key: 'family_friendly', label: 'Family friendly' },
  { key: 'outdoor_seating', label: 'Outdoor seating' }, { key: 'late_night', label: 'Late night' },
];
const DIET_WORDS: Record<string, string> = { 'gluten-free': 'Gluten free', 'dairy-free': 'Dairy free', 'egg-free': 'Egg free', 'nut-allergy': 'Nut free', 'soy-allergy': 'Soy free', 'shellfish-allergy': 'Shellfish free' };
export const DIETS = DIETARY_OPTIONS.map((o) => ({ key: o.key as string, label: DIET_WORDS[o.key] ?? o.label }));
/** "Nut free" is saved as "nut-allergy", but a tag typed by hand often says "nut-free" (or "nut free"). */
const hasDiet = (tags: string[], key: string) => {
  const dashed = tags.map((t) => t.replace(/ /g, '-'));
  return matchesDietary(dashed, [key]) || (key.endsWith('-allergy') && matchesDietary(dashed, [key.replace('-allergy', '-free')]));
};

type Place = Pick<SavedVenue, 'name' | 'created_at' | 'lat' | 'lon' | 'tags' | 'visited' | 'rating'> & { type?: string };
export const kmFrom = (at: Coord | null, v: { lat: number | null; lon: number | null }): number | null =>
  (at && v.lat != null && v.lon != null ? distanceKm(at, { lat: v.lat, lon: v.lon }) : null);

/** The cuisines these venues are tagged with, most used first. */
export function cuisinesOf(venues: { tags: string[] | null; name?: string; type?: string }[]): { key: string; label: string }[] {
  const n = new Map<string, number>();
  for (const v of venues) for (const t of tagsOf({ ...v, type: v.type ?? 'activity' })) if (t.startsWith('cuisine:')) n.set(t, (n.get(t) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([key]) => ({ key, label: tagLabel(key) }));
}

/** Any of the cuisines; every "good for" and every dietary need. A distance can't be checked without a place to measure from. */
export function passesFilter(v: Place, f: PlaceFilter, at: Coord | null): boolean {
  if (f.km && at) { const km = kmFrom(at, v); if (km == null || km > f.km) return false; }
  if (f.been !== null && !!v.visited !== f.been) return false;
  if (f.mine && (v.rating ?? 0) < f.mine) return false;
  if (!f.cuisine.length && !f.goodFor.length && !f.dietary.length) return true;
  const tags = tagsOf({ ...v, type: v.type ?? 'activity' });
  return (!f.cuisine.length || f.cuisine.some((c) => tags.includes(c))) && f.goodFor.every((g) => tags.includes(`attribute:${g}`)) && f.dietary.every((d) => hasDiet(tags, d));
}

/** Places with no map pin go last whichever way a distance sort runs. */
export function sortPlaces<T extends Place>(list: T[], sort: PlaceSort, flipped: boolean, at: Coord | null): T[] {
  const way = flipped ? -1 : 1;
  if (sort === 'name') return [...list].sort((a, b) => way * a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
  if (sort === 'date') return [...list].sort((a, b) => way * ((Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0)));
  return list.map((v) => ({ v, km: kmFrom(at, v) }))
    .sort((a, b) => (a.km == null || b.km == null ? Number(a.km == null) - Number(b.km == null) : way * (a.km - b.km))).map((x) => x.v);
}

/** The filters that are on, each as words with the filter that is left when it is taken off. */
export function activeFilters(f: PlaceFilter): { label: string; without: PlaceFilter }[] {
  const each = (key: 'cuisine' | 'goodFor' | 'dietary', label: (k: string) => string) =>
    f[key].map((k) => ({ label: label(k), without: { ...f, [key]: f[key].filter((x) => x !== k) } }));
  return [
    ...(f.km ? [{ label: `Within ${f.km} km`, without: { ...f, km: 0 } }] : []),
    ...(f.been !== null ? [{ label: f.been ? 'Been before' : 'Not been yet', without: { ...f, been: null } }] : []),
    ...(f.mine ? [{ label: `You rated ${f.mine}${f.mine < 5 ? '+' : ''}`, without: { ...f, mine: 0 } }] : []),
    ...each('cuisine', tagLabel),
    ...each('goodFor', (k) => GOOD_FOR.find((g) => g.key === k)?.label ?? k),
    ...each('dietary', (k) => DIETS.find((d) => d.key === k)?.label ?? k),
  ];
}

/** The tags of a venue that a search's words are found in, to show why it came up. */
export function matchedTags(tags: string[] | null, query: string): string[] {
  const words = searchWords(query);
  return words.length ? [...new Set(normalizeTags(tags ?? []).filter((t) => !t.startsWith('category:')).map(tagLabel))]
    .filter((label) => words.some((w) => plainWords(label).includes(w))) : [];
}

// The collections opened most recently, on this phone only.
const recentKey = (owner: string) => `unsaved:recent-collections:${owner}`;
export function recentCollections(owner: string): string[] {
  try { const v: unknown = JSON.parse(localStorage.getItem(recentKey(owner)) ?? '[]'); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; }
}
export function rememberCollection(owner: string, id: string): string[] {
  const next = [id, ...recentCollections(owner).filter((x) => x !== id)].slice(0, 20);
  try { localStorage.setItem(recentKey(owner), JSON.stringify(next)); } catch { /* optional */ }
  return next;
}
