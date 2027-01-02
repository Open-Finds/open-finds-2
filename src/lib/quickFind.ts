import type { GooglePlaceChoice } from './apiKeys';
import type { SavedVenue } from './supabase';
import { distanceKm, savedCandidate, venueKey, type PlannerVenue } from './planner';
import { Car, Coffee, Compass, Footprints, IceCream, Mountain, Music2, TrainFront, TreePine, Utensils, Wine, type LucideIcon } from 'lucide-react';
import { CATEGORIES, CATEGORY_LABELS, categoryOf, categoryStorage, tagLabel, type Category } from './taxonomy';
import type { SharedVenue } from './aiSave';
import type { Coord } from './geolocation';
import type { TravelMode } from './apiKeys';
import { estimateSeconds } from './travel';

/** Quick Find: new places from Google near you, one card at a time, to save or skip (founder, 24 Dec 2026). */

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

/**
 * Nature is two different outings (founder, 16 Dec): hikes and views, or a family park. Each has its own Google search
 * ("park" alone only ever found the nearest local park).
 */
export type NatureKind = 'walks' | 'parks';
export const NATURE_KINDS: { id: NatureKind; label: string; Icon: LucideIcon; search: string }[] = [
  { id: 'walks', label: 'Walks and lookouts', Icon: Mountain, search: 'hiking trails, walking tracks and scenic lookouts' },
  { id: 'parks', label: 'Parks and picnics', Icon: TreePine, search: 'family parks, playgrounds and picnic areas' },
];
const WALK_WORDS = /\b(?:hik(?:e|es|ing)|(?:bush)?walk(?:s|ing)?|walkway|trails?|tracks?|trek|look ?outs?|viewpoint|waterfalls?|falls|summit|gorge|canyon|national park|state park)\b/;
const PARK_WORDS = /\b(?:parks?|parklands?|picnics?|playgrounds?|gardens?|botanic(?:al)?)\b/;
/** 0: its name or tags say it is this kind. 1: they don't say. 2: they only say the other kind. */
export function natureMatch(place: { name: string; tags?: string[] | null }, kind: NatureKind): 0 | 1 | 2 {
  const text = nameKey([place.name, ...(place.tags ?? [])].join(' | '));
  const walk = WALK_WORDS.test(text);
  // A national park is somewhere to hike, not the local park.
  const park = PARK_WORDS.test(text.replace(/\b(?:national|state) parks?\b/g, ' '));
  if (!walk && !park) return 1;
  return (kind === 'walks' ? walk : park) ? 0 : 2;
}
/** Google's answers for one kind: any that are plainly the other kind go last, never dropped. */
export function googleNature(list: GooglePlaceChoice[], kind: NatureKind): GooglePlaceChoice[][] {
  return [list.filter((p) => natureMatch(p, kind) < 2), list.filter((p) => natureMatch(p, kind) === 2)];
}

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

/** Google's places, minus any the user has already saved, nearest first (or in Google's own order: a good walk is worth the drive). */
export function googlePicks(found: GooglePlaceChoice[], saved: SavedVenue[], origin: Coord | null, order: 'nearest' | 'google' = 'nearest'): GooglePlaceChoice[] {
  const savedNames = new Set(saved.map((v) => nameKey(v.name)));
  const seen = new Set<string>();
  const fresh = found.filter((p) => {
    const key = nameKey(p.name);
    if (!key || savedNames.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return order === 'google' ? fresh : byDistance(fresh, origin);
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

/** A Google place in the shape the venue page takes (not saved: no owner). `shareUrl`: its Google Maps link, for when it has no shared page. */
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
/** The place Home's The Unsaved tile shows. Kept until the app is opened or refreshed again, so it does not change on every visit to Home. */
export const homeFind: { now: { userId?: string; venue: SavedVenue } | null } = { now: null };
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

/** Until they say where: the app starts in Sydney, in Discover, Quick Find and Surprise me. No question before the first place. */
export const SYDNEY = { coord: { lat: -33.8688, lon: 151.2093 }, label: 'Sydney' };

/** What the cards show: a category, a tag someone searched, or a place looked up by name. */
export type QuickView =
  | { kind: 'category'; id: Category; nature: NatureKind }
  | { kind: 'tag'; tag: string }
  | { kind: 'name'; text: string };

/** "Hike" alone finds shops for hikers. */
const OUTDOOR_SEARCH: Record<string, string> = { hike: 'hiking trails', walk: 'walking tracks', coastal_walk: 'coastal walks', loop_track: 'loop walking tracks', lookout: 'scenic lookouts', picnic: 'picnic areas', swimming: 'swimming spots', camping: 'campgrounds' };

/** The words sent to Google for a view, and how many places to ask for. */
export function viewSearch(view: QuickView): { query: string; limit: number } {
  if (view.kind === 'name') return { query: view.text, limit: 5 };
  if (view.kind === 'tag') {
    const [family, words] = view.tag.split(':');
    const text = words.replace(/_/g, ' ');
    return { query: OUTDOOR_SEARCH[words] ?? (family === 'cuisine' ? `${text} restaurant` : text), limit: 20 };
  }
  if (view.id === 'outdoors') return { query: NATURE_KINDS.find((k) => k.id === view.nature)!.search, limit: 20 };
  return { query: QUICK_CATEGORIES.find((c) => c.id === view.id)!.search, limit: 20 };
}
/** The same words near the same rough place are the same set of cards. */
export function deckKey(view: QuickView, origin: Coord): string {
  const { query, limit } = viewSearch(view);
  const { lat, lon } = roughOrigin(origin);
  return `${query.toLowerCase()}|${limit}|${lat},${lon}`;
}
export function viewTitle(view: QuickView): string {
  if (view.kind === 'name') return `\u201c${view.text}\u201d`;
  return view.kind === 'tag' ? tagLabel(view.tag) : CATEGORY_LABELS[view.id];
}

const TAG_CATEGORIES: Record<string, Category> = {
  matcha: 'cafe', coffee: 'cafe', brunch: 'cafe', bakery: 'cafe', gelato: 'dessert', ice_cream: 'dessert', cocktails: 'bar', craft_beer: 'bar',
  hike: 'outdoors', walk: 'outdoors', loop_track: 'outdoors', lookout: 'outdoors', waterfall: 'outdoors', beach: 'outdoors',
  picnic: 'outdoors', coastal_walk: 'outdoors', camping: 'outdoors',
};
/** The category a card is saved under: the one tapped, else Google's type, made finer by the tag when the two agree. */
export function cardCategory(view: QuickView, place: Pick<GooglePlaceChoice, 'type'>): Category {
  if (view.kind === 'category') return view.id;
  const fromTag = view.kind === 'tag' ? TAG_CATEGORIES[view.tag.split(':')[1]] ?? (/^(cuisine|specialty):/.test(view.tag) ? 'food' : undefined) : undefined;
  if (fromTag && (!place.type || categoryStorage(fromTag, []).type === place.type)) return fromTag;
  return categoryOf({ type: place.type ?? 'activity' });
}

/** One set of cards. Its order is fixed when it arrives, so going back to it finds the same card. */
/** `open`: one of your saved places, looked at and passed. Nothing was saved, so Undo never deletes anything. */
export type Decision = { id: number; key: string; action: 'save' | 'skip' | 'open'; visit: number };
export type Deck = { view: QuickView; coord: Coord; places: GooglePlaceChoice[]; seen: Map<string, number>; decided: Decision[]; fetchedAt: number;
  /** Places other people have saved nearby. */
  shared?: SavedVenue[];
  /** Each "20 more", in the order asked for, and what asks for the next. */
  more?: GooglePlaceChoice[][]; next?: string | null;
  /** Made with no searches left today, so it has nothing from Google. */
  limited?: boolean;
  /** Only the free cards so far: Google is asked once someone swipes or chooses something. */
  held?: boolean;
  /** What had been swiped and what was on top when Google's places joined, in order: they stay there, so Undo still goes back one. */
  pinned?: string[] };
/** A place's stamp lasts 60 minutes; an older set is fetched again so a save still links to the shared venue. */
export const DECK_MAX_AGE_MS = 50 * 60 * 1000;

/**
 * How far to look (founder, 24 Dec): walking, public transport or driving, each with its own distance in 1 km steps.
 * It sorts through the places Google already sent, so changing it is free. Kept on this phone only.
 */
export type Reach = { mode: TravelMode; km: Record<TravelMode, number> };
export const REACH_MODES: { id: TravelMode; label: string; by: string; Icon: LucideIcon; max: number }[] = [
  { id: 'walking', label: 'Walk', by: 'walk', Icon: Footprints, max: 10 },
  { id: 'transit', label: 'Public transport', by: 'by public transport', Icon: TrainFront, max: 30 },
  { id: 'driving', label: 'Drive', by: 'drive', Icon: Car, max: 51 },
];
const DRIVE_ANY = 51;
/** The chosen distance; the far end of the driving slider means any distance. */
export const reachKm = ({ mode, km }: Reach): number => mode === 'driving' && km.driving >= DRIVE_ANY ? Infinity : km[mode];
export const reachLabel = (reach: Reach): string => Number.isFinite(reachKm(reach)) ? `${reachKm(reach)} km` : 'Any distance';
/** A rough time with no lookup: a straight line made longer, at a city speed. Null for a long drive, where motorways make it far too slow. */
export function reachMinutes(mode: TravelMode, km: number): number | null {
  if (mode === 'driving' && km > FAR_KM) return null;
  const minutes = estimateSeconds({ lat: 0, lon: 0 }, { lat: km / 111.195, lon: 0 }, mode) / 60;
  return minutes < 10 ? Math.max(1, Math.round(minutes)) : Math.round(minutes / 5) * 5;
}
/** A good walk is worth more of a trip than a coffee, so Nature starts further out and is remembered by itself. */
export type ReachFor = 'nature' | 'other';
export const reachFor = (view: QuickView): ReachFor => view.kind === 'category' && view.id === 'outdoors' ? 'nature' : 'other';
const reachStore = (userId: string | undefined, what: ReachFor) => `unsaved:quick-find:reach:${what}:${userId ?? 'signed-out'}`;
export function readReach(userId: string | undefined, what: ReachFor): Reach {
  const km = { walking: 2, transit: 10, driving: what === 'nature' ? 25 : 10 };
  try {
    const kept = JSON.parse(localStorage.getItem(reachStore(userId, what)) ?? 'null') as Partial<Reach> | null;
    for (const { id, max } of REACH_MODES) {
      const n = kept?.km?.[id];
      if (Number.isInteger(n) && n! >= 1 && n! <= max) km[id] = n!;
    }
    return { mode: REACH_MODES.find((m) => m.id === kept?.mode)?.id ?? 'driving', km };
  } catch { return { mode: 'driving', km }; }
}
export function rememberReach(userId: string | undefined, what: ReachFor, reach: Reach): void {
  try { localStorage.setItem(reachStore(userId, what), JSON.stringify(reach)); } catch { /* storage unavailable */ }
}
/** The smallest change that reaches a place this far away: the same way of travelling if it can, else driving. */
export function widen(reach: Reach, km: number): Reach {
  const need = Math.max(1, Math.ceil(km));
  const mode = need <= REACH_MODES.find((m) => m.id === reach.mode)!.max ? reach.mode : 'driving';
  return { mode, km: { ...reach.km, [mode]: Math.min(need, DRIVE_ANY) } };
}

/** Further than this is a trip, not "near you". */
export const FAR_KM = 25;
/** A new place from Google, one other people have saved (`shared`, labelled On The Unsaved), or one of the user's own saves (`saved`, labelled From Saved). */
export type QuickCard = GooglePlaceChoice & { saved?: SavedVenue; shared?: SavedVenue };
export const SAVED_CARDS = 6;
/** With fewer saves than this in a category, its first search of the day always works, even past the daily limit. */
export const FEW_SAVES = 5;

const fitsNature = (view: QuickView, v: SavedVenue) => view.kind !== 'category' || view.id !== 'outdoors' || natureMatch(v, view.nature) < 2;
export const cardOf = (v: SavedVenue, kind: 'saved' | 'shared'): QuickCard => ({ name: v.name, address: v.address, lat: v.lat!, lon: v.lon!, [kind]: v });

/** The user's own saves that fit what is being looked for, nearest first, ones not shown lately before the rest. They cost nothing. */
export function savedCards({ view, coord, seen }: Deck, mine: SavedVenue[], within = Infinity): QuickCard[] {
  if (view.kind === 'name') return [];
  const fits = mine.filter((v) => {
    const km = kmFrom(coord, v);
    if (km === null || km > within) return false;
    return view.kind === 'tag' ? !!v.tags?.includes(view.tag) : categoryOf(v) === view.id && fitsNature(view, v);
  });
  return freshFirst(byDistance(fits, coord), seen).map((v) => cardOf(v, 'saved'));
}

/** Google and The Unsaved can write one address two ways, so the same name close by is the same place. */
const samePlace = (a: GooglePlaceChoice, b: SavedVenue) => nameKey(a.name) === nameKey(b.name) && (kmFrom(a, b) ?? Infinity) < 0.3;

/** Spreads each kind evenly through the cards, so none of them comes in a block (founder, 25 Dec: "mix it up"). Somewhere new is always first. */
function mixUp(...kinds: QuickCard[][]): QuickCard[] {
  const mixed = kinds.flatMap((cards, kind) => cards.map((card, i) => ({ card, kind, at: (i + 0.5) / cards.length })))
    .sort((a, b) => a.at - b.at || a.kind - b.kind).map(({ card }) => card);
  const first = mixed.findIndex((c) => !c.saved);
  return first > 0 ? [mixed[first], ...mixed.slice(0, first), ...mixed.slice(first + 1)] : mixed;
}

/**
 * The cards still to decide, in order: new places from Google, places other people have saved and `mine` (the user's own
 * saves), mixed together. Then each "20 more". Places already saved are never shown as new, unless someone asked for the
 * place by name. `within`: the distance chosen, in km. A place asked for by name is shown wherever it is.
 * `out`: no searches left today, so all of the user's own saves follow, not only a few.
 */
export function deckCards(deck: Deck, saved: SavedVenue[], mine: SavedVenue[] = [], within = Infinity, out = false): QuickCard[] {
  const { view } = deck;
  const byName = view.kind === 'name';
  const far = (p: GooglePlaceChoice) => (kmFrom(deck.coord, p) ?? Infinity) > FAR_KM;
  const near = (p: GooglePlaceChoice) => byName || (kmFrom(deck.coord, p) ?? 0) <= within;
  const inOrder = (found: GooglePlaceChoice[]): QuickCard[] => {
    const picks = googlePicks(found, byName ? [] : saved, deck.coord, view.kind === 'category' ? 'nearest' : 'google');
    if (byName) return picks;
    const groups = view.kind === 'category' && view.id === 'outdoors' ? googleNature(picks, view.nature) : [picks];
    // Somewhere close that was shown before still comes ahead of somewhere new an hour away (founder, 24 Dec: a 45 km walk came first).
    return (view.kind === 'tag' ? groups : groups.flatMap((g) => [g.filter((p) => !far(p)), g.filter(far)])).flatMap((group) => freshFirst(group, deck.seen));
  };
  const others = (deck.shared ?? []).filter((v) => fitsNature(view, v) && !saved.some((s) => s.venue_id === v.id));
  // The same place from both is one card, with its label and its free photo.
  const found: QuickCard[] = inOrder(deck.places).map((p) => { const shared = others.find((v) => samePlace(p, v)); return shared ? { ...p, shared } : p; });
  const members = inOrder(others.filter((v) => !found.some((p) => p.shared === v)).map((v) => cardOf(v, 'shared')));
  const own = savedCards(deck, mine, within);
  const cards = [...mixUp(found.filter(near), members.filter(near), own.slice(0, SAVED_CARDS)), ...(out ? own.slice(SAVED_CARDS) : [])];
  const had = new Set([...found, ...members].map((p) => nameKey(p.name)));
  for (const more of deck.more ?? []) {
    const extra = inOrder(more).filter((p) => !had.has(nameKey(p.name)));
    for (const p of extra) had.add(nameKey(p.name));
    cards.push(...extra.filter(near));
  }
  // Taken out last, so a swipe never reorders what is left.
  const done = new Set(deck.decided.map((d) => d.key));
  const isOne = (p: QuickCard, keys: { has: (key: string) => boolean }) => keys.has(placeKey(p)) || (!!p.shared && keys.has(placeKey(p.shared)));
  const left = cards.filter((p) => !isOne(p, done));
  if (!deck.pinned?.length) return left;
  const pinned = deck.pinned.flatMap((key) => left.find((p) => isOne(p, new Set([key]))) ?? []);
  return [...pinned, ...left.filter((p) => !pinned.includes(p))];
}

/** The same places with new stamps. Ones Google left out this time keep their old stamp. */
export function restamp(places: GooglePlaceChoice[], again: GooglePlaceChoice[]): GooglePlaceChoice[] {
  const fresh = new Map(again.map((p) => [placeKey(p), p.venueToken]));
  return places.map((p) => ({ ...p, venueToken: fresh.get(placeKey(p)) ?? p.venueToken }));
}

/** Whether saving made a new row (Undo may remove it) or found one saved before (Undo never does). When unsure, it was there before. */
export function madeBySave(row: { id: string; created_at: string }, known: Set<string> | null, startedAt: number): boolean {
  return !!known && !known.has(row.id) && Date.parse(row.created_at) > startedAt - 5 * 60 * 1000;
}

/** The last place searched from is the default next time (founder, 4 Dec). Kept on this phone only. */
export type Remembered = { source: 'device'; coord?: Coord } | { source: 'suburb'; query: string; label: string; coord: Coord };
const areaKey = (userId: string | undefined) => `unsaved:quick-find:place:${userId ?? 'signed-out'}`;
export function readPlace(userId: string | undefined): Remembered | null {
  try {
    const value = JSON.parse(localStorage.getItem(areaKey(userId)) ?? 'null') as Remembered | null;
    if (value?.source === 'device') {
      return Number.isFinite(value.coord?.lat) && Number.isFinite(value.coord?.lon) ? value : { source: 'device' };
    }
    if (value?.source === 'suburb' && typeof value.query === 'string' && typeof value.label === 'string'
      && Number.isFinite(value.coord?.lat) && Number.isFinite(value.coord?.lon)) return value;
  } catch { /* unreadable or unavailable storage: no default */ }
  return null;
}
export function rememberPlace(userId: string | undefined, value: Remembered) {
  try { localStorage.setItem(areaKey(userId), JSON.stringify(value)); } catch { /* storage unavailable */ }
}
/** The category shown last is where Quick Find opens next time; Cafe the first time. Kept on this phone only. */
const viewKey = (userId: string | undefined) => `unsaved:quick-find:category:${userId ?? 'signed-out'}`;
export function readView(userId: string | undefined): Extract<QuickView, { kind: 'category' }> {
  try {
    const value = JSON.parse(localStorage.getItem(viewKey(userId)) ?? 'null') as { id?: Category; nature?: NatureKind } | null;
    if (value?.id && CATEGORIES.includes(value.id)) return { kind: 'category', id: value.id, nature: value.nature === 'parks' ? 'parks' : 'walks' };
  } catch { /* unreadable or unavailable storage: the default */ }
  return { kind: 'category', id: 'cafe', nature: 'walks' };
}
export function rememberView(userId: string | undefined, id: Category, nature: NatureKind) {
  try { localStorage.setItem(viewKey(userId), JSON.stringify({ id, nature })); } catch { /* storage unavailable */ }
}
