import type { Coord } from './geolocation';
import { nameList } from './friendActivity';
import type { Pick } from './picks';
import { distanceLabel, kmFrom, type QuickView } from './quickFind';
import { suburbOf } from './shortPlace';
import type { DiscoverPlace, SavedVenue } from './supabase';
import { CATEGORY_LABELS, SPECIALTY_PARENTS, categoryOf, displayTags, normalizeTags, tagLabel, type Category } from './taxonomy';

/** Discover's For you: places friends and other people saved, to scroll through, search and filter (founder, 27 Dec 2026). */
export type Choices = { /** Only what friends saved. */ friends: boolean; categories: Category[]; /** Null: any distance. */ km: number | null };
export const NO_CHOICES: Choices = { friends: false, categories: [], km: null };
export const DISTANCES = [2, 5, 10, 25];
export const howMany = (c: Choices) => Number(c.friends) + c.categories.length + Number(c.km !== null);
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

/** For the venue page, saving and planning. A place Google has not confirmed keeps no shared id, so a save of it is a plain copy. */
export const placeVenue = (p: DiscoverPlace): SavedVenue => ({
  id: p.place_id ?? `friend:${p.key}`, venue_id: p.place_id, user_id: '', created_at: '', name: p.name, address: p.address, type: p.type, link: null, lat: p.lat, lon: p.lon,
  tags: p.tags, photo_url: p.photo_url, photo_checked_at: 'public', collection: null, visited: false, personal_note: null, rating: null,
});

const first = (name: string) => name.trim().split(/\s+/)[0];
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
/** Why this place is here. Friends by name; everyone else is only a number. */
export function why({ friends, savers }: DiscoverPlace): { title: string; line: string } {
  if (!friends.length) return { title: 'From The Unsaved', line: `${people(savers)} saved this` };
  const names = friends.length < 3 ? nameList(friends.map((f) => ({ name: first(f.name) }))) : `${first(friends[0].name)} and ${friends.length - 1} friends`;
  const went = friends.filter((f) => f.visited), others = savers - friends.length;
  return { title: `${names} saved this`, line: went.length ? `${nameList(went.slice(0, 2).map((f) => ({ name: first(f.name) })))} went here` : others > 0 ? `So did ${people(others)} on The Unsaved` : 'From your friends' };
}

/** "Matcha · Newtown · 1.2 km". No distance when we don't know where they are. */
export function about(venue: SavedVenue, from: Coord | null, asked?: string[] | null): string {
  const tags = displayTags(venue.tags ?? []).filter((t) => /^(specialty|cuisine):/.test(t)).sort((a, b) => Number(!!asked?.includes(b)) - Number(!!asked?.includes(a)) || Number(b.startsWith('s')) - Number(a.startsWith('s')));
  return [tags[0] ? tagLabel(tags[0]) : CATEGORY_LABELS[categoryOf(venue)], suburbOf(venue.address), distanceLabel(kmFrom(from, venue))].filter(Boolean).join(' · ');
}

export type FeedItem = { id: string; place: DiscoverPlace } | { id: string; pick: Pick };
/** One paid place in every eight, never near the top, and none on a list too short for it. */
export const PICK_EVERY = 8;
export function withPicks(places: DiscoverPlace[], picks: Pick[]): FeedItem[] {
  return places.flatMap((place, i): FeedItem[] => {
    const nth = (i + 1) / (PICK_EVERY - 1), pick = Number.isInteger(nth) ? picks[nth - 1] : undefined;
    return [{ id: place.key, place }, ...(pick ? [{ id: pick.venue.id, pick }] : [])];
  });
}
/** Paid places that fit what is being looked for: close enough, and the right kind. A search or "friends" shows none. */
export const picksFor = (picks: Pick[], from: Coord, text: string, { friends, categories, km }: Choices): Pick[] => text.trim() || friends ? [] : picks
  .filter(({ venue }) => (!categories.length || categories.includes(categoryOf(venue))) && (kmFrom(from, venue) ?? Infinity) <= (km ?? 100))
  .sort((a, b) => kmFrom(from, a.venue)! - kmFrom(from, b.venue)!);
