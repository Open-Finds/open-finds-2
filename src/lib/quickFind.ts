import type { GooglePlaceChoice } from './apiKeys';
import type { SavedVenue } from './supabase';
import { distanceKm } from './planner';
import { categoryOf, type Category } from './taxonomy';
import type { Coord } from './geolocation';

/** Quick Find: pick one category, see one saved place and one new Google place side by side. */
export const QUICK_CATEGORIES: { id: Category; label: string; emoji: string; search: string }[] = [
  { id: 'food', label: 'Dinner', emoji: '🍔', search: 'restaurant' },
  { id: 'cafe', label: 'Cafe', emoji: '☕', search: 'cafe' },
  { id: 'dessert', label: 'Dessert', emoji: '🍰', search: 'dessert' },
  { id: 'bar', label: 'Drinks', emoji: '🍸', search: 'bar' },
  { id: 'activity', label: 'Activity', emoji: '🎯', search: 'things to do' },
  { id: 'outdoors', label: 'Nature', emoji: '🏞️', search: 'park' },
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
