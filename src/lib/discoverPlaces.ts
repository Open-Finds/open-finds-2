import type { Coord } from './geolocation';
import { DIETS, noFilter, passesFilter } from './placeFilter';
import type { Pick } from './picks';
import type { Asked } from './plainSearch';
import { distanceLabel, kmFrom, type QuickView } from './quickFind';
import { suburbOf } from './shortPlace';
import type { ForYouPlace, SavedVenue } from './supabase';
import { CATEGORY_LABELS, CATEGORIES, SPECIALTY_PARENTS, categoryOf, tagLabel, tagsOf, type Category } from './taxonomy';

/**
 * Discover's For you: places chosen for this person from what everyone saves, to scroll through, search and filter (founder, 27 Dec
 * 2026). What comes first is worked out in the database (for_you_places): new to them, and every third place a kind they don't usually save.
 */
export type Choices = { categories: Category[]; /** Only places marked with all of these. */ diets: string[]; /** Null: any distance. */ km: number | null };
export const NO_CHOICES: Choices = { categories: [], diets: [], km: null };
export const DISTANCES = [2, 5, 10, 25];
export const howMany = (c: Choices) => c.categories.length + c.diets.length + Number(c.km !== null);
/** Tapped under the search box before anything is typed: for somebody who doesn't know what to type. */
export const IDEAS = ['Cheap eats', 'Date night', 'Late night', 'Brunch', 'Dessert', 'Rooftop', 'Beach'];

/** What the search box and the filter ask for together. A tag also finds the word in a name ("matcha" finds Matcha House). */
export function askFor(asked: Asked, { categories, diets }: Choices): { categories: Category[]; tags: string[] | null; words: string | null; diets: string[] } {
  const [family, name] = asked.tag?.split(':') ?? [];
  // "Noodle soup" finds pho and ramen too.
  const narrower = family === 'specialty' ? Object.keys(SPECIALTY_PARENTS).filter((k) => SPECIALTY_PARENTS[k] === name).map((k) => `specialty:${k}`) : [];
  // In the words a name would use: "kbbq" also finds "Seoul Korean BBQ". Kinds chosen in the filter count inside what was typed: "food" with Cafe chosen is cafes. With nothing in both, the filter was the later choice.
  const both = asked.kinds.filter((k) => categories.includes(k)), kinds = both.length ? both : categories.length ? categories : asked.kinds;
  return { categories: kinds, tags: asked.tag ? [asked.tag, ...narrower] : null, words: asked.tag ? tagLabel(asked.tag).toLowerCase() : asked.name, diets: [...new Set([...asked.diets, ...diets])] };
}

/** Whether one of my own places is what is looked for: the same rules as the search itself, for a place nobody else has. */
export function fitsSearch(v: SavedVenue, asked: Asked, choices: Choices): boolean {
  const { categories, tags, words, diets } = askFor(asked, choices);
  if (categories.length && !categories.includes(categoryOf(v))) return false;
  const own = tagsOf(v), named = !words || ` ${v.name.toLowerCase()}`.includes(` ${words.toLowerCase()}`);
  // A tag or the name is enough, as in the search itself.
  if (!named && !tags?.some((t) => own.includes(t))) return false;
  return !diets.length || passesFilter(v, { ...noFilter(), dietary: diets }, null);
}

/** The same thing asked of Google in Quick Find. Undefined: whatever it usually opens on. */
export function onGoogle(asked: Asked, choices: Choices): QuickView | undefined {
  const { categories } = askFor(asked, choices);
  if (asked.tag) return { kind: 'tag', tag: asked.tag };
  if (asked.name) return { kind: 'name', text: asked.name };
  return categories.length ? { kind: 'category', id: categories[0], nature: 'walks' } : undefined;
}

/** Offered under "Never show me": every kind of place, then food people most often don't eat or don't want. */
export const AVOIDABLE = [...CATEGORIES.map((c) => `category:${c}`), ...['steak', 'seafood', 'bbq', 'korean_bbq', 'burgers', 'buffet', 'curry', 'coffee', 'craft_beer', 'cocktails'].map((s) => `specialty:${s}`),
  ...['american', 'chinese', 'french', 'greek', 'indian', 'italian', 'japanese', 'korean', 'lebanese', 'malaysian', 'mexican', 'middle_eastern', 'spanish', 'thai', 'turkish', 'vietnamese'].map((c) => `cuisine:${c}`)];
export const dietLabel = (key: string) => DIETS.find((d) => d.key === key)?.label ?? key;

/** For the venue page, saving and planning. */
export const placeVenue = (p: ForYouPlace): SavedVenue => ({
  id: p.place_id, venue_id: p.place_id, user_id: '', created_at: '', name: p.name, address: p.address, type: p.type, link: null, lat: p.lat, lon: p.lon,
  tags: p.tags, photo_url: p.photo_url, photo_checked_at: 'public', collection: null, visited: false, personal_note: null, rating: null,
});

/** The few words on the photo, only when they say something (founder, 28 Dec 2026: "because you like" on every place was too much). Never who saved it. */
export function labelOf({ savers, diets }: ForYouPlace, needs: string[]): string | undefined {
  const suits = diets.filter((d) => needs.includes(d)).map((d) => dietLabel(d).toLowerCase());
  return suits.length ? `Marked ${suits.join(', ')}` : savers >= 3 ? `${savers} people saved this` : undefined;
}

/** Places looked at in For you, on this phone, longest ago first, so opening it again shows something new. */
const SEEN_PLACES = 400, seenAt = (userId?: string) => `unsaved:for-you:seen:${userId ?? ''}`;
export function placesSeen(userId?: string): string[] {
  try { const ids: unknown = JSON.parse(localStorage.getItem(seenAt(userId)) ?? '[]'); return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []; } catch { return []; }
}
export function markPlaceSeen(userId: string | undefined, id: string): void {
  try { localStorage.setItem(seenAt(userId), JSON.stringify([...placesSeen(userId).filter((x) => x !== id), id].slice(-SEEN_PLACES))); } catch { /* no storage: nothing is remembered */ }
}

/** "Cafe · Newtown", on every card of a venue. */
export const kindAndPlace = (venue: { type: string; tags?: string[] | null; name?: string; address: string }) => [CATEGORY_LABELS[categoryOf(venue)], suburbOf(venue.address)].filter(Boolean).join(' · ');
/** The same in For you, with the food itself when we know it, and how far: "Matcha · Newtown · 1.2 km". No distance when we don't know where they are. */
export function about(venue: SavedVenue, from: Coord | null, asked?: string[] | null): string {
  const tags = tagsOf(venue).filter((t) => /^(specialty|cuisine):/.test(t)).sort((a, b) => Number(!!asked?.includes(b)) - Number(!!asked?.includes(a)) || Number(b.startsWith('s')) - Number(a.startsWith('s')));
  return [tags[0] ? tagLabel(tags[0]) : CATEGORY_LABELS[categoryOf(venue)], suburbOf(venue.address), distanceLabel(kmFrom(from, venue))].filter(Boolean).join(' · ');
}

export type FeedItem = { id: string; place: ForYouPlace } | { id: string; pick: Pick };
/** One paid place in every eight, never near the top, and none on a list too short for it. */
export const PICK_EVERY = 8;
export function withPicks(places: ForYouPlace[], picks: Pick[]): FeedItem[] {
  return places.flatMap((place, i): FeedItem[] => {
    const nth = (i + 1) / (PICK_EVERY - 1), pick = Number.isInteger(nth) ? picks[nth - 1] : undefined;
    return [{ id: place.place_id, place }, ...(pick ? [{ id: pick.venue.id, pick }] : [])];
  });
}
/** Paid places that fit what is being looked for: close enough, and the right kind. A search or a dietary need shows none. */
export const picksFor = (picks: Pick[], from: Coord, searched: boolean, { categories, diets, km }: Choices): Pick[] => searched || diets.length ? [] : picks
  .filter(({ venue }) => (!categories.length || categories.includes(categoryOf(venue))) && (kmFrom(from, venue) ?? Infinity) <= (km ?? 100))
  .sort((a, b) => kmFrom(from, a.venue)! - kmFrom(from, b.venue)!);
