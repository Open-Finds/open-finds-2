import type { GooglePlaceChoice } from './apiKeys';
import type { SavedVenue } from './supabase';
import { distanceKm, savedCandidate, venueKey, type PlannerVenue } from './planner';
import { Coffee, Compass, IceCream, Mountain, Music2, Utensils, Wine, type LucideIcon } from 'lucide-react';
import { CATEGORY_LABELS, categoryOf, categoryStorage, type Category } from './taxonomy';
import type { SharedVenue } from './aiSave';
import type { Coord } from './geolocation';

/** Quick Find: pick one category, see one saved place and one new Google place side by side. */

// The planner's seven categories and icons (founder, 4 Dec: they fit the theme better than emoji).
export const QUICK_CATEGORIES: { id: Category; label: string; Icon: LucideIcon; search: string }[] = [
  { id: 'food', label: CATEGORY_LABELS.food, Icon: Utensils, search: 'restaurant' },
  { id: 'dessert', label: CATEGORY_LABELS.dessert, Icon: IceCream, search: 'dessert' },
  { id: 'cafe', label: CATEGORY_LABELS.cafe, Icon: Coffee, search: 'cafe' },
  { id: 'bar', label: CATEGORY_LABELS.bar, Icon: Wine, search: 'bar' },
  { id: 'nightlife', label: CATEGORY_LABELS.nightlife, Icon: Music2, search: 'night club' },
  { id: 'activity', label: CATEGORY_LABELS.activity, Icon: Compass, search: 'things to do' },
  { id: 'outdoors', label: CATEGORY_LABELS.outdoors, Icon: Mountain, search: 'park' },
];

const nameKey = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const hasCoords = (v: { lat: number | null; lon: number | null }): v is { lat: number; lon: number } =>
  Number.isFinite(v.lat) && Number.isFinite(v.lon) && v.lat !== null && v.lon !== null;

/** Distance from the user in km, or null when either side has no position. */
export function kmFrom(origin: Coord | null, place: { lat: number | null; lon: number | null }): number | null {
  return origin && hasCoords(place) ? distanceKm(origin, place) : null;
}

/** Nearest first; places with no position go last, in their original order. */
function byDistance<T extends { lat: number | null; lon: number | null }>(items: T[], origin: Coord | null): T[] {
  return items.map((item, i) => ({ item, i, km: kmFrom(origin, item) }))
    .sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity) || a.i - b.i)
    .map(({ item }) => item);
}

/** The user's saved places in this category, nearest first. */
export function savedPicks(saved: SavedVenue[], category: Category, origin: Coord | null): SavedVenue[] {
  return byDistance(saved.filter((v) => categoryOf(v) === category), origin);
}

/** Google's places, minus any the user has already saved, nearest first. */
export function googlePicks(found: GooglePlaceChoice[], saved: SavedVenue[], origin: Coord | null): GooglePlaceChoice[] {
  const savedNames = new Set(saved.map((v) => nameKey(v.name)));
  const seen = new Set<string>();
  return byDistance(found.filter((p) => {
    const key = nameKey(p.name);
    if (!key || savedNames.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  }), origin);
}

/** A place from either card, ready for the planner. A Google one keeps the category the user picked. */
export function planFromSaved(venue: SavedVenue): PlannerVenue {
  return savedCandidate(venue);
}
export function planFromGoogle(place: GooglePlaceChoice, category: Category): PlannerVenue {
  return {
    id: `quickfind:${venueKey(place)}`, name: place.name, address: place.address, category, link: null,
    source: 'external', lat: place.lat, lon: place.lon, tags: [`category:${category}`], entityKind: 'venue',
  };
}

/** A Google place as a venue to save: its category from the tile picked, and a Maps link as its source. */
export function toSave(place: GooglePlaceChoice, category: Category): { venue: SharedVenue; link: string } {
  const { type, tags } = categoryStorage(category, []);
  const link = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place.name} ${place.address}`)}`;
  return { venue: { name: place.name, address: place.address, type, link, lat: place.lat, lon: place.lon, tags, venueToken: place.venueToken }, link };
}

/** A Google place in the shape the venue page takes (not saved: no owner). Share sends its Google Maps link. */
export function googleVenuePage(place: GooglePlaceChoice, category: Category, photoUrl: string | null): { venue: SavedVenue; shareUrl: string } {
  const { venue, link } = toSave(place, category);
  return {
    venue: {
      id: `quickfind:${venueKey(place)}`, name: place.name, address: place.address, type: venue.type, link, lat: place.lat, lon: place.lon,
      tags: venue.tags ?? [], photo_url: photoUrl, photo_checked_at: 'public',
      user_id: '', created_at: '', collection: null, visited: false, personal_note: null, rating: null,
    },
    shareUrl: link,
  };
}

/**
 * Places shown recently go to the back of the queue, so a new search doesn't open on the same place each time
 * (founder, 5 Dec: Collingwood Hotel three times running). Nearest-first otherwise; nothing is ever dropped.
 */
export const SEEN_HOURS = 6;
const seenKey = (userId: string | undefined) => `unsaved:quick-find:seen:${userId ?? 'signed-out'}`;
export function placeKey(place: { name: string; address: string }): string {
  return `${nameKey(place.name)}|${nameKey(place.address)}`;
}
export function recentlySeen(userId: string | undefined, now = Date.now()): Set<string> {
  try {
    const rows = JSON.parse(localStorage.getItem(seenKey(userId)) ?? '[]') as { k: string; at: number }[];
    return new Set(rows.filter((r) => typeof r.k === 'string' && now - r.at < SEEN_HOURS * 3600_000).map((r) => r.k));
  } catch { return new Set(); }
}
export function markSeen(userId: string | undefined, place: { name: string; address: string }, now = Date.now()): void {
  try {
    const rows = (JSON.parse(localStorage.getItem(seenKey(userId)) ?? '[]') as { k: string; at: number }[])
      .filter((r) => r.k !== placeKey(place) && now - r.at < SEEN_HOURS * 3600_000);
    localStorage.setItem(seenKey(userId), JSON.stringify([...rows, { k: placeKey(place), at: now }].slice(-60)));
  } catch { /* storage unavailable: no rotation */ }
}
export function freshFirst<T extends { name: string; address: string }>(items: T[], seen: Set<string>): T[] {
  return [...items.filter((p) => !seen.has(placeKey(p))), ...items.filter((p) => seen.has(placeKey(p)))];
}

/** "450 m" under a kilometre, "2.3 km" under ten, "14 km" beyond. */
export function distanceLabel(km: number | null): string | null {
  if (km === null || !Number.isFinite(km)) return null;
  if (km < 1) return `${Math.max(50, Math.round(km * 1000 / 50) * 50)} m`;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

/** Sent to Google only to rank nearby places first: rounded to about 1 km. */
export function roughOrigin(origin: Coord): Coord {
  const round = (n: number) => Math.round(n * 100) / 100;
  return { lat: round(origin.lat), lon: round(origin.lon) };
}
