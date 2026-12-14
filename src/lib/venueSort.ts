import { distanceKm } from './planner';
import { DIETARY_OPTIONS } from './tour';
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

/** The collections shown on the page: the first `max`, with the chosen one swapped in for the last if it's further down. */
export function shownCollections<C extends { id: string }>(ranked: C[], active: string | null, max = 5): C[] {
  const top = ranked.slice(0, max);
  if (!active || top.some((c) => c.id === active)) return top;
  const chosen = ranked.find((c) => c.id === active);
  return chosen ? [...top.slice(0, max - 1), chosen] : top;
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
