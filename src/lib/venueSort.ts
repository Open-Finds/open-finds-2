import { distanceKm } from './planner';
import { DIETARY_OPTIONS } from './dietary';
import { matchesDietary } from './venueSearch';
import type { Coord } from './geolocation';

/** How the Saved Venues page orders and draws venues (founder, 14 Dec). */
export const SORTS = ['newest', 'oldest', 'closest', 'furthest'] as const;
export type VenueSort = typeof SORTS[number];
export const SORT_LABELS: Record<VenueSort, string> = { newest: 'Newest', oldest: 'Oldest', closest: 'Closest', furthest: 'Furthest' };

export const VIEWS = ['list', 'grid', 'large', 'photo'] as const;
export type VenueView = typeof VIEWS[number];
export const VIEW_LABELS: Record<VenueView, string> = { list: 'List', grid: 'Grid', large: 'Large', photo: 'Photos' };

export const needsLocation = (sort: VenueSort) => sort === 'closest' || sort === 'furthest';

type Sortable = { created_at: string; lat: number | null; lon: number | null };

/**
 * Orders venues. For Closest and Furthest, venues with no saved location can't be placed:
 * they come back in `unplaced`, shown at the bottom under "No location" rather than in a wrong spot.
 * Without an origin yet, distance sorts keep the newest-first order.
 */
export function sortVenues<T extends Sortable>(venues: T[], sort: VenueSort, origin: Coord | null): { placed: T[]; unplaced: T[] } {
  const time = (v: T) => Date.parse(v.created_at) || 0;
  if (!needsLocation(sort) || !origin) {
    const placed = [...venues].sort((a, b) => sort === 'oldest' ? time(a) - time(b) : time(b) - time(a));
    return { placed, unplaced: [] };
  }
  const placed: { v: T; km: number }[] = [];
  const unplaced: T[] = [];
  for (const v of venues) {
    if (v.lat == null || v.lon == null) unplaced.push(v);
    else placed.push({ v, km: distanceKm(origin, { lat: v.lat, lon: v.lon }) });
  }
  placed.sort((a, b) => sort === 'closest' ? a.km - b.km : b.km - a.km);
  return { placed: placed.map((p) => p.v), unplaced: unplaced.sort((a, b) => time(b) - time(a)) };
}

/** "850 m", "2.1 km", "14 km". */
export function formatKm(km: number): string {
  if (km < 1) return `${Math.max(10, Math.round(km * 100) * 10)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

export function venueKm(origin: Coord | null, v: { lat: number | null; lon: number | null }): number | null {
  return origin && v.lat != null && v.lon != null ? distanceKm(origin, { lat: v.lat, lon: v.lon }) : null;
}

/** The dietary buttons worth showing: only needs that at least one of these venues is tagged with. */
export function usedDietary(venues: { tags: string[] | null }[]): string[] {
  return DIETARY_OPTIONS.map((o) => o.key).filter((key) => venues.some((v) => matchesDietary(v.tags, [key])));
}

/**
 * Collections, most recently added to first (founder, 14 Dec). A collection nothing has been added to
 * counts from when it was made, so a new one comes first.
 */
export function rankCollections<C extends { id: string; created_at: string }>(collections: C[], lastAdded: Record<string, string>): C[] {
  const when = (c: C) => Math.max(Date.parse(lastAdded[c.id] ?? '') || 0, Date.parse(c.created_at) || 0);
  return [...collections].sort((a, b) => when(b) - when(a));
}

/** The collections for the page's single line: the chosen one first so it's always in view, then the rest in order. */
export function pageCollections<C extends { id: string }>(ranked: C[], active: string | null): C[] {
  const chosen = active ? ranked.find((c) => c.id === active) : undefined;
  return chosen ? [chosen, ...ranked.filter((c) => c !== chosen)] : ranked;
}

/** How the All collections window orders them (founder, 14 Dec). Remembered on the device. */
export const COLLECTION_SORTS = ['az', 'newest', 'most', 'custom'] as const;
export type CollectionSort = typeof COLLECTION_SORTS[number];
export const COLLECTION_SORT_LABELS: Record<CollectionSort, string> = { az: 'A–Z', newest: 'Newest', most: 'Most saved', custom: 'Custom' };

export function sortCollections<C extends { id: string; name: string; created_at: string }>(
  collections: C[], sort: CollectionSort, lastAdded: Record<string, string>, counts: Record<string, number>, positions: Record<string, number>,
): C[] {
  const recent = rankCollections(collections, lastAdded);
  const recency = new Map(recent.map((c, i) => [c.id, i]));
  const byRecent = (a: C, b: C) => recency.get(a.id)! - recency.get(b.id)!;
  const list = [...collections];
  switch (sort) {
    case 'az': return list.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
    case 'most': return list.sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0) || byRecent(a, b));
    // Ones never dragged (new, or shared since) sit after the ordered ones, most recent first.
    case 'custom': return list.sort((a, b) => (positions[a.id] ?? Infinity) - (positions[b.id] ?? Infinity) || byRecent(a, b));
    default: return recent;
  }
}

const COLLECTION_SORT_KEY = 'unsaved:collections-sort';
export function loadCollectionSort(): CollectionSort {
  try {
    const v = localStorage.getItem(COLLECTION_SORT_KEY) as CollectionSort | null;
    return v && COLLECTION_SORTS.includes(v) ? v : 'newest';
  } catch { return 'newest'; }
}
export function saveCollectionSort(sort: CollectionSort) {
  try { localStorage.setItem(COLLECTION_SORT_KEY, sort); } catch { /* private mode */ }
}

/** Each collection's cover: the photo of its newest venue that has one (from your own venues). */
export function collectionCovers(venues: { id: string; created_at: string; photo_url?: string | null }[], memberships: Record<string, string[]>): Record<string, string> {
  const newest: Record<string, { at: string; url: string }> = {};
  for (const v of venues) {
    if (!v.photo_url) continue;
    for (const cid of memberships[v.id] ?? []) {
      if (!newest[cid] || v.created_at > newest[cid].at) newest[cid] = { at: v.created_at, url: v.photo_url };
    }
  }
  return Object.fromEntries(Object.entries(newest).map(([cid, n]) => [cid, n.url]));
}

const PREFS_KEY ='unsaved:saved-venues-view';
export type VenuePrefs = { sort: VenueSort; view: VenueView };
const DEFAULT_PREFS: VenuePrefs = { sort: 'newest', view: 'list' };

/** Sort and view, remembered on this device (founder, 14 Dec). */
export function loadVenuePrefs(): VenuePrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<VenuePrefs> | null;
    return {
      sort: SORTS.includes(raw?.sort as VenueSort) ? raw!.sort as VenueSort : DEFAULT_PREFS.sort,
      view: VIEWS.includes(raw?.view as VenueView) ? raw!.view as VenueView : DEFAULT_PREFS.view,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveVenuePrefs(prefs: VenuePrefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* private mode: forget it */ }
}
