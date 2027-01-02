import type { Coord } from './geolocation';
import { distanceKm } from './planner';
import type { PublicVenue, SavedVenue } from './supabase';
import { categoryOf } from './taxonomy';

/**
 * "You might also like" (founder, 11 Dec 2026): the closest venues of the same category, however far
 * (the distance shows on each; 100 km only stops one city suggesting another). Six show: the two
 * closest always, the rest taking turns among the twelve closest, so pages don't all suggest the same.
 */
export const ALSO_LIKE_KM = 100;
export const ALSO_LIKE_POOL = 12;
export const ALSO_LIKE_COUNT = 6;
export const ALSO_LIKE_ALWAYS = 2;

/**
 * A public venue in the shape the venue page takes; nothing personal in it. Its id is a shared venue's (suggestions,
 * branches and Quick Share), so a save of it is linked there; the server refuses an id that isn't one.
 */
export const asVenue = (v: PublicVenue): SavedVenue => ({
  id: v.id, venue_id: v.id, name: v.name, address: v.address, type: v.type, link: v.link, lat: v.lat, lon: v.lon,
  tags: v.tags ?? [], photo_url: v.photo_url, photo_checked_at: 'public',
  user_id: '', created_at: '', collection: null, visited: false, personal_note: null, rating: null,
});

const placeKey = (v: { name: string; address: string }) => `${v.name.trim().toLowerCase()}|${v.address.trim().toLowerCase()}`;

/** The person's own saves win over the same place from The Unsaved, so it opens as theirs. */
export function alsoLike(venue: SavedVenue, saved: SavedVenue[], shared: SavedVenue[], origin: Coord): { venue: SavedVenue; km: number }[] {
  const category = categoryOf(venue);
  const seen = new Set([placeKey(venue)]);
  return [...saved, ...shared].flatMap((v) => {
    const key = placeKey(v);
    if (v.id === venue.id || seen.has(key) || categoryOf(v) !== category || v.lat == null || v.lon == null) return [];
    const km = distanceKm(origin, { lat: v.lat, lon: v.lon });
    if (km > ALSO_LIKE_KM) return [];
    seen.add(key);
    return [{ venue: v, km }];
  }).sort((a, b) => a.km - b.km).slice(0, ALSO_LIKE_POOL);
}

/** The six to show: the closest two, then those not shown lately (or longest ago), nearest first again. */
export function takeTurns<T extends { venue: SavedVenue; km: number }>(closest: T[], seen: string[]): T[] {
  const lastShown = (p: T) => seen.lastIndexOf(placeKey(p.venue));
  const rest = closest.slice(ALSO_LIKE_ALWAYS).sort((a, b) => lastShown(a) - lastShown(b) || a.km - b.km);
  return [...closest.slice(0, ALSO_LIKE_ALWAYS), ...rest.slice(0, ALSO_LIKE_COUNT - ALSO_LIKE_ALWAYS)].sort((a, b) => a.km - b.km);
}

/** Suggestions shown on this phone, longest ago first. */
const SEEN_KEY = 'unsaved:also-like:seen';
export function suggestionsSeen(): string[] {
  try {
    const rows: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]');
    return Array.isArray(rows) ? rows.filter((r): r is string => typeof r === 'string') : [];
  } catch { return []; }
}
export function markSuggestionsSeen(venues: SavedVenue[]) {
  try {
    const keys = venues.map(placeKey);
    localStorage.setItem(SEEN_KEY, JSON.stringify([...suggestionsSeen().filter((k) => !keys.includes(k)), ...keys].slice(-200)));
  } catch { /* private mode: no turns */ }
}

/** Venue pages opened from a suggestion this session: Back returns to the page before, not Home. */
export const openedFromSuggestion = new Set<string>();
