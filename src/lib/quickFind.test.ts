import { describe, expect, it } from 'vitest';
import { NEW_PER_DAY, countNew, newToday, cardCategory, deckCards, deckKey, distanceLabel, freshFirst, madeBySave, nearbySaves, placeKey, restamp, shortPlace, googleNature, googlePicks, markSeen, natureMatch, pickSuburb, reachKm, reachMinutes, readReach, recentlySeen, widen, roughOrigin, SEEN_LIMIT, viewSearch, type Deck } from './quickFind';
import { tagSuggestions } from './taxonomy';
import type { SavedVenue } from './supabase';

const here = { lat: -33.87, lon: 151.21 };
const venue = (id: string, type: string, lat: number | null, lon: number | null, tags: string[] = []): SavedVenue => ({
  id, name: `Place ${id}`, address: `${id} St`, type: type as SavedVenue['type'], link: null, user_id: 'me', created_at: '',
  lat, lon, tags, collection: null, visited: false, personal_note: null, rating: null,
});

describe('Quick Find', () => {
  it('never offers a Google place the user already saved, and sorts the rest nearest first', () => {
    const saved = [venue('1', 'food', null, null)];
    const found = [
      { name: 'Far Cafe', address: 'x', lat: -33.95, lon: 151.21 },
      { name: 'place 1', address: 'y', lat: -33.87, lon: 151.21 },
      { name: 'Near Cafe', address: 'z', lat: -33.871, lon: 151.21 },
      { name: 'Near  Café', address: 'dupe', lat: -33.871, lon: 151.21 },
    ];
    expect(googlePicks(found, saved, here).map((p) => p.name)).toEqual(['Near Cafe', 'Far Cafe']);
  });

  it('tells walks from parks by name and tags (regression: Nature only showed parks)', () => {
    const is = (name: string, tags: string[] = []) => [natureMatch({ name, tags }, 'walks'), natureMatch({ name, tags }, 'parks')];
    expect(is('Wentworth Falls Track')).toEqual([0, 2]);
    expect(is('Echo Point Lookout')).toEqual([0, 2]);
    expect(is('Royal National Park')).toEqual([0, 2]);
    expect(is('Hyde Park')).toEqual([2, 0]);
    expect(is('Figure Eight Pools')).toEqual([1, 1]);
    expect(is('Figure Eight Pools', ['category:outdoors', 'attribute:coastal_walk'])).toEqual([0, 2]);
    expect(is('Lane Cove National Park picnic area')).toEqual([0, 0]);
  });

  it("keeps Google's order for walks, with plain parks last rather than dropped", () => {
    const found = [
      { name: 'Corner Park', address: 'a', lat: -33.87, lon: 151.21 },
      { name: 'Great Far Walk', address: 'b', lat: -34.2, lon: 151.21 },
      { name: 'Short Near Walk', address: 'c', lat: -33.871, lon: 151.21 },
    ];
    expect(googleNature(googlePicks(found, [], here, 'google'), 'walks').flat().map((p) => p.name)).toEqual(['Great Far Walk', 'Short Near Walk', 'Corner Park']);
  });

  it('labels distances simply', () => {
    expect(distanceLabel(null)).toBeNull();
    expect(distanceLabel(0.01)).toBe('50 m');
    expect(distanceLabel(0.43)).toBe('450 m');
    expect(distanceLabel(2.34)).toBe('2.3 km');
    expect(distanceLabel(14.6)).toBe('15 km');
  });

  it('sends Google only a rough position', () => {
    expect(roughOrigin({ lat: -33.868712, lon: 151.209291 })).toEqual({ lat: -33.87, lon: 151.21 });
  });

  it('rotates through the last 200 places shown, with no time limit (regression: Collingwood Hotel three times)', () => {
    localStorage.clear();
    const places = [{ name: 'Collingwood Hotel', address: '321 Hume Hwy' }, { name: 'Next Door', address: '1 Main St' }, { name: 'Third', address: '2 Main St' }];
    markSeen('me', places[0]);
    expect(freshFirst(places, recentlySeen('me')).map((p) => p.name)).toEqual(['Next Door', 'Third', 'Collingwood Hotel']);
    expect(recentlySeen('someone-else').size).toBe(0);
    // All shown: the one shown longest ago comes first, so it never repeats the last opener.
    markSeen('me', places[1]);
    markSeen('me', places[2]);
    expect(freshFirst(places, recentlySeen('me')).map((p) => p.name)).toEqual(['Collingwood Hotel', 'Next Door', 'Third']);
    markSeen('me', places[0]);
    expect(freshFirst(places, recentlySeen('me'))[0].name).toBe('Next Door');
  });

  it('forgets a place only after 200 newer ones', () => {
    localStorage.clear();
    markSeen('me', { name: 'Collingwood Hotel', address: '321 Hume Hwy' });
    for (let i = 0; i < SEEN_LIMIT - 1; i++) markSeen('me', { name: `Place ${i}`, address: 'x' });
    expect(recentlySeen('me').has('collingwood hotel|321 hume hwy')).toBe(true);
    markSeen('me', { name: 'One more', address: 'x' });
    expect(recentlySeen('me').has('collingwood hotel|321 hume hwy')).toBe(false);
    expect(recentlySeen('me').size).toBe(SEEN_LIMIT);
  });

  it('picks the suburb nearest you, never another country; with no position, the Australian one', () => {
    const uk = { name: 'Liverpool', address: 'Liverpool, UK', lat: 53.41, lon: -2.98 };
    const nsw = { name: 'Liverpool', address: 'Liverpool NSW 2170, Australia', lat: -33.92, lon: 150.92 };
    expect(pickSuburb([uk, nsw], { lat: -33.87, lon: 151.21 })).toBe(nsw);
    expect(pickSuburb([uk, nsw], null)).toBe(nsw);
    expect(pickSuburb([], null)).toBeNull();
  });

  it('lists your saves nearest the chosen area, any category, or your newest with no area', () => {
    const saved = [
      { ...venue('far', 'food', 52.48, -1.9), created_at: '2026-12-01' },
      { ...venue('bar-near', 'bar', -33.921, 150.921), created_at: '2026-11-01' },
      { ...venue('food-mid', 'food', -33.894, 150.936), created_at: '2026-12-03' },
      { ...venue('unplaced', 'food', null, null), created_at: '2026-12-04' },
    ];
    expect(nearbySaves(saved, { lat: -33.92, lon: 150.92 }, 2).map((v) => v.id)).toEqual(['bar-near', 'food-mid']);
    expect(nearbySaves(saved, null, 2).map((v) => v.id)).toEqual(['unplaced', 'food-mid']);
  });

  it('shortens a place for the heading', () => {
    expect(shortPlace('Liverpool NSW 2170, Australia')).toBe('Liverpool');
    expect(shortPlace('Newtown NSW 2042')).toBe('Newtown');
    expect(shortPlace('Anfield Rd, Liverpool L4 0TH, UK')).toBe('Anfield Rd');
  });

  const near = { name: 'Near Cafe', address: 'n', lat: -33.871, lon: 151.21, venueToken: 'old-n' };
  const far = { name: 'Far Cafe', address: 'f', lat: -33.95, lon: 151.21, venueToken: 'old-f' };
  const deck = (over: Partial<Deck> = {}): Deck => ({ view: { kind: 'category', id: 'cafe', nature: 'walks' }, coord: here, places: [far, near], seen: new Map(), decided: [], fetchedAt: 0, ...over });

  it('keeps one steady order of cards, without the ones already decided or saved', () => {
    const names = (d: Deck, saved: SavedVenue[] = []) => deckCards(d, saved).map((p) => p.name);
    expect(names(deck())).toEqual(['Near Cafe', 'Far Cafe']);
    expect(names(deck({ decided: [{ id: 1, key: placeKey(near), action: 'skip', visit: 1 }] }))).toEqual(['Far Cafe']);
    expect(names(deck(), [{ ...venue('x', 'food', null, null), name: 'near cafe' }])).toEqual(['Far Cafe']);
    // A tag keeps Google's best match first; a place asked for by name is shown even when it is already saved.
    expect(names(deck({ view: { kind: 'tag', tag: 'specialty:matcha' } }))).toEqual(['Far Cafe', 'Near Cafe']);
    expect(names(deck({ view: { kind: 'name', text: 'Near Cafe' } }), [{ ...venue('x', 'food', null, null), name: 'near cafe' }])).toEqual(['Far Cafe', 'Near Cafe']);
  });

  it('shows close walks before far ones, even when the close ones were seen before (regression: 45 km came first)', () => {
    const walk = (name: string, lat: number) => ({ name, address: name, lat, lon: 151.21 });
    const [drive, close, closer] = [walk('Big Lookout', -34.3), walk('River Walk', -33.95), walk('Bay Walk', -33.9)];
    const walks = deck({ view: { kind: 'category', id: 'outdoors', nature: 'walks' }, places: [drive, close, closer] });
    expect(deckCards(walks, []).map((p) => p.name)).toEqual(['Bay Walk', 'River Walk', 'Big Lookout']);
    expect(deckCards({ ...walks, seen: new Map([[placeKey(closer), 0]]) }, []).map((p) => p.name)).toEqual(['River Walk', 'Bay Walk', 'Big Lookout']);
  });

  it('mixes in one of your own saves after every third new place: right kind, nearby, and never reordered by a swipe', () => {
    const places = [1, 2, 3, 4].map((n) => ({ name: `New ${n}`, address: `${n}`, lat: -33.87 - n / 1000, lon: 151.21 }));
    const save = (id: string, category: string, lat: number | null) => ({ ...venue(id, 'food', lat, 151.21), name: id, address: id, tags: [`category:${category}`] });
    const mine = [save('Saved B', 'cafe', -33.9), save('Saved A', 'cafe', -33.88), save('A bar', 'bar', -33.88), save('Far cafe', 'cafe', -35), save('Nowhere', 'cafe', null)];
    const names = (d: Deck) => deckCards(d, mine, mine, 25).map((p) => (p.saved ? '*' : '') + p.name);
    expect(names(deck({ places }))).toEqual(['New 1', 'New 2', 'New 3', '*Saved A', 'New 4', '*Saved B']);
    expect(names(deck({ places, decided: [{ id: 1, key: placeKey(places[0]), action: 'skip', visit: 1 }] }))).toEqual(['New 2', 'New 3', '*Saved A', 'New 4', '*Saved B']);
    expect(names(deck({ places, view: { kind: 'name', text: 'New' } })).some((n) => n.startsWith('*'))).toBe(false);
  });

  it('leaves out anything beyond the chosen distance, unless it was asked for by name', () => {
    expect(deckCards(deck(), [], [], 5).map((p) => p.name)).toEqual(['Near Cafe']);
    expect(deckCards(deck({ view: { kind: 'tag', tag: 'specialty:matcha' } }), [], [], 5).map((p) => p.name)).toEqual(['Near Cafe']);
    expect(deckCards(deck({ view: { kind: 'name', text: 'Cafe' } }), [], [], 5)).toHaveLength(2);
  });

  it('widens the way someone is travelling, or changes to driving when it is too far for that', () => {
    const reach = readReach('nobody', 'other');
    expect(reachKm(reach)).toBe(10);
    expect(widen({ ...reach, mode: 'walking' }, 3.2)).toMatchObject({ mode: 'walking', km: { walking: 4 } });
    expect(widen({ ...reach, mode: 'walking' }, 14.1)).toMatchObject({ mode: 'driving', km: { driving: 15, walking: 2 } });
    expect(reachKm(widen(reach, 80))).toBe(Infinity);
    // City speeds would call a 45 km motorway drive over two hours, so it gives no time.
    expect(reachMinutes('driving', 45)).toBeNull();
    expect(reachMinutes('walking', 1)).toBeGreaterThan(10);
  });

  it('ignores a damaged saved distance', () => {
    localStorage.setItem('unsaved:quick-find:reach:other:me', JSON.stringify({ mode: 'rocket', km: { walking: 900, driving: 7 } }));
    expect(readReach('me', 'other')).toEqual({ mode: 'driving', km: { walking: 2, transit: 10, driving: 7 } });
    localStorage.clear();
  });

  it('new stamps never add, drop or reorder cards', () => {
    expect(restamp([far, near], [{ ...near, venueToken: 'new-n' }, { ...near, name: 'Someone New' }]).map((p) => [p.name, p.venueToken]))
      .toEqual([['Far Cafe', 'old-f'], ['Near Cafe', 'new-n']]);
  });

  it('Undo may delete only a save that is certainly its own', () => {
    const at = Date.parse('2026-12-24T10:00:00Z');
    const row = (created_at: string) => ({ id: 'r', created_at });
    expect(madeBySave(row('2026-12-24T10:00:01Z'), new Set(), at)).toBe(true);
    expect(madeBySave(row('2026-12-24T10:00:01Z'), new Set(['r']), at)).toBe(false);
    expect(madeBySave(row('2026-12-01T10:00:00Z'), new Set(), at)).toBe(false);
    expect(madeBySave(row('2026-12-24T10:00:01Z'), null, at)).toBe(false);
    expect(madeBySave(row(''), new Set(), at)).toBe(false);
  });

  it('asks Google in plain words for a tag, and shares one set of cards within about 1 km', () => {
    expect(viewSearch({ kind: 'tag', tag: 'cuisine:middle_eastern' }).query).toBe('middle eastern restaurant');
    expect(viewSearch({ kind: 'tag', tag: 'specialty:ice_cream' }).query).toBe('ice cream');
    const cafe = deck().view;
    expect(deckKey(cafe, here)).toBe(deckKey(cafe, { lat: here.lat + 0.001, lon: here.lon }));
    expect(deckKey(cafe, here)).not.toBe(deckKey(cafe, { lat: here.lat + 0.1, lon: here.lon }));
  });

  it('saves a tag result under the finer category only when Google agrees', () => {
    const matcha = { kind: 'tag', tag: 'specialty:matcha' } as const;
    expect(cardCategory(matcha, { type: 'food' })).toBe('cafe');
    expect(cardCategory(matcha, { type: 'bar' })).toBe('bar');
    expect(cardCategory({ kind: 'tag', tag: 'attribute:hike' }, { type: 'activity' })).toBe('outdoors');
    expect(cardCategory({ kind: 'name', text: 'x' }, { type: null })).toBe('activity');
  });

  it('suggests known tags as you type, the exact one first', () => {
    expect(tagSuggestions('mat')).toEqual(['specialty:matcha']);
    expect(tagSuggestions('walk')[0]).toBe('attribute:walk');
    expect(tagSuggestions('m')).toEqual([]);
    expect(tagSuggestions('newtown')).toEqual([]);
  });
});

describe('new places a day', () => {
  it('counts each place once and starts again the next day', () => {
    localStorage.clear();
    const monday = new Date(2026, 11, 28, 23, 0), tuesday = new Date(2026, 11, 29, 0, 5);
    const place = (n: number) => ({ name: `Cafe ${n}`, address: `${n} St` });
    for (const n of [1, 1, 2]) countNew('me', place(n), monday);
    expect(newToday('me', monday).size).toBe(2);
    expect(newToday('someone', monday).size).toBe(0);
    expect(newToday('me', tuesday).size).toBe(0);
    localStorage.setItem('unsaved:quick-find:new:me', '{oops');
    expect(newToday('me', monday).size).toBe(0);
    expect(NEW_PER_DAY).toBe(5);
  });
});
