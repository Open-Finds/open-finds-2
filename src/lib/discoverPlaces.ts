import type { Coord } from './geolocation';
import { DIETS } from './placeFilter';
import type { Pick } from './picks';
import { distanceLabel, kmFrom, type QuickView } from './quickFind';
import { suburbOf } from './shortPlace';
import type { ForYouPlace, SavedVenue } from './supabase';
import { CATEGORY_LABELS, CATEGORIES, SPECIALTY_PARENTS, categoryOf, displayTags, normalizeTags, tagLabel, type Category } from './taxonomy';

/**
 * Discover's For you: places chosen for this person from what everyone saves, to scroll through, search and filter (founder, 27 Dec
 * 2026). What comes first, and why, is worked out in the database (for_you_places).
 */
export type Choices = { categories: Category[]; /** Only places marked with all of these. */ diets: string[]; /** Null: any distance. */ km: number | null };
export const NO_CHOICES: Choices = { categories: [], diets: [], km: null };
export const DISTANCES = [2, 5, 10, 25];
export const howMany = (c: Choices) => c.categories.length + c.diets.length + Number(c.km !== null);
/** Tapped under the search box before anything is typed. Tags the app gives places by itself. */
export const POPULAR = ['specialty:matcha', 'specialty:pho', 'specialty:ramen', 'specialty:brunch', 'specialty:gelato', 'specialty:cocktails', 'specialty:korean_bbq'];

/** What a typed word asks for: a known food or tag ("matcha", which also finds Matcha House), else the start of a word in a name. */
export function searchFor(text: string): { tags: string[] | null; words: string | null } {
  const words = text.trim();
  if (!words) return { tags: null, words: null };
  const [tag] = normalizeTags([words]);
  if (!tag || !/^(cuisine|specialty|attribute):/.test(tag)) return { tags: null, words };
  const [family, name] = tag.split(':');
  // "Noodle soup" finds pho and ramen too.
  const narrower = family === 'specialty' ? Object.keys(SPECIALTY_PARENTS).filter((k) => SPECIALTY_PARENTS[k] === name).map((k) => `specialty:${k}`) : [];
  return { tags: [tag, ...narrower], words };
}

/** The same thing asked of Google in Quick Find. Undefined: whatever it usually opens on. */
export function onGoogle(text: string, { categories }: Choices): QuickView | undefined {
  const { tags, words } = searchFor(text);
  if (tags) return { kind: 'tag', tag: tags[0] };
  if (words) return { kind: 'name', text: words };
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

const KINDS: Record<Category, string> = { food: 'food spots', dessert: 'desserts', cafe: 'cafes', bar: 'bars', nightlife: 'nights out', activity: 'things to do', outdoors: 'nature' };
/** "Japanese food", "matcha", "date night places", "cafes". */
function liking(tag: string): string {
  const [family, name] = tag.split(':'), label = tagLabel(tag);
  if (family === 'category') return KINDS[name as Category] ?? label;
  if (family === 'cuisine') return `${label} food`;
  const plain = label.toLowerCase().replace('korean bbq', 'Korean BBQ').replace(/^bbq/, 'BBQ');
  return family === 'attribute' ? `${plain} places` : plain;
}
/** Why this place is here. About them, never about who saved it. */
export function why({ because, savers, diets, is_mine }: ForYouPlace, needs: string[]): { title: string; line: string } {
  const suits = diets.filter((d) => needs.includes(d)).map((d) => dietLabel(d).toLowerCase());
  const line = is_mine ? 'In your places' : suits.length ? `Marked ${suits.join(', ')} by someone who saved it` : savers ? `${savers} people saved this` : '';
  if (because) return { title: `Because you like ${liking(because)}`, line: line || 'From The Unsaved' };
  return savers ? { title: 'Popular on The Unsaved', line } : { title: 'From The Unsaved', line: line || 'Somewhere new for you' };
}

/** "Matcha · Newtown · 1.2 km". No distance when we don't know where they are. */
export function about(venue: SavedVenue, from: Coord | null, asked?: string[] | null): string {
  const tags = displayTags(venue.tags ?? []).filter((t) => /^(specialty|cuisine):/.test(t)).sort((a, b) => Number(!!asked?.includes(b)) - Number(!!asked?.includes(a)) || Number(b.startsWith('s')) - Number(a.startsWith('s')));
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
export const picksFor = (picks: Pick[], from: Coord, text: string, { categories, diets, km }: Choices): Pick[] => text.trim() || diets.length ? [] : picks
  .filter(({ venue }) => (!categories.length || categories.includes(categoryOf(venue))) && (kmFrom(from, venue) ?? Infinity) <= (km ?? 100))
  .sort((a, b) => kmFrom(from, a.venue)! - kmFrom(from, b.venue)!);
