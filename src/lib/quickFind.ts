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
 * Rotation (founder, 5 Dec): the last 200 places shown are remembered on the phone, with no time limit.
 * Places not among them come first (nearest first); remembered ones follow, the longest-ago shown first,
 * so a search never opens on the place it opened on last time. Nothing is ever dropped.
 */
export const SEEN_LIMIT = 200;
const seenKey = (userId: string | undefined) => `unsaved:quick-find:seen:${userId ?? 'signed-out'}`;
export function placeKey(place: { name: string; address: string }): string {
  return `${nameKey(place.name)}|${nameKey(place.address)}`;
}
function readSeen(userId: string | undefined): string[] {
  try {
    const rows = JSON.parse(localStorage.getItem(seenKey(userId)) ?? '[]') as unknown[];
    return rows.map((r) => (typeof r === 'string' ? r : (r as { k?: unknown })?.k)).filter((k): k is string => typeof k === 'string');
  } catch { return []; }
}
/** Shown places, oldest first: the position is how long ago (0 = longest ago). */
export function recentlySeen(userId: string | undefined): Map<string, number> {
  return new Map(readSeen(userId).map((k, i) => [k, i]));
}
export function markSeen(userId: string | undefined, place: { name: string; address: string }): void {
  try {
    const key = placeKey(place);
    const rows = [...readSeen(userId).filter((k) => k !== key), key].slice(-SEEN_LIMIT);
    localStorage.setItem(seenKey(userId), JSON.stringify(rows));
  } catch { /* storage unavailable: no rotation */ }
}
export function freshFirst<T extends { name: string; address: string }>(items: T[], seen: Map<string, number>): T[] {
  const fresh = items.filter((p) => !seen.has(placeKey(p)));
  const shown = items.filter((p) => seen.has(placeKey(p))).sort((a, b) => seen.get(placeKey(a))! - seen.get(placeKey(b))!);
  return [...fresh, ...shown];
}

/**
 * The suburb someone typed, among Google's matches: the one nearest to them, so "Liverpool" is Liverpool NSW for
 * someone in Sydney, never the UK. With no idea where they are, an Australian match is preferred (the app's home).
 */
export function pickSuburb<T extends { address: string; lat: number; lon: number }>(matches: T[], near: Coord | null): T | null {
  if (!matches.length) return null;
  if (near) return [...matches].sort((a, b) => distanceKm(near, a) - distanceKm(near, b))[0];
  return matches.find((m) => /\b(Australia|NSW|VIC|QLD|ACT|TAS|SA|WA|NT)\b/.test(m.address)) ?? matches[0];
}

/**
 * Under the categories (founder, 5 Dec): your saved places nearest the chosen area, any category. With no
 * area yet, your newest saves. Your own saves only, so it costs nothing.
 */
export function nearbySaves(saved: SavedVenue[], origin: Coord | null, count = 6): SavedVenue[] {
  if (!origin) return [...saved].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, count);
  return saved.filter((v) => hasCoords(v)).sort((a, b) => (kmFrom(origin, a) ?? Infinity) - (kmFrom(origin, b) ?? Infinity)).slice(0, count);
}

/** "Liverpool NSW 2170, Australia" → "Liverpool". */
export function shortPlace(label: string): string {
  return label.split(',')[0].replace(/\s+(NSW|VIC|QLD|ACT|TAS|SA|WA|NT)\b.*$/, '').trim() || label;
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
