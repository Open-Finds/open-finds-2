import type { Coord } from './geolocation';
import { distanceKm } from './planner';
import type { PublicVenue, SavedVenue } from './supabase';
import { categoryOf } from './taxonomy';

/** "You might also like" (founder, 11 Dec 2026): same category, close to the person, nearest first. */
export const ALSO_LIKE_KM = 10;
export const ALSO_LIKE_COUNT = 6;

/** A public venue in the shape the venue page takes; nothing personal in it. */
export const asVenue = (v: PublicVenue): SavedVenue => ({
  id: v.id, name: v.name, address: v.address, type: v.type, link: v.link, lat: v.lat, lon: v.lon,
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
  }).sort((a, b) => a.km - b.km).slice(0, ALSO_LIKE_COUNT);
}

/** Venue pages opened from a suggestion this session: Back returns to the page before, not Home. */
export const openedFromSuggestion = new Set<string>();
