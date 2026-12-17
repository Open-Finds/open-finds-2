import { describe, expect, it } from 'vitest';
import { distanceLabel, freshFirst, nearbySaves, shortPlace, googleNature, googlePicks, markSeen, natureMatch, pickSuburb, recentlySeen, roughOrigin, savedNature, savedPicks, SEEN_LIMIT } from './quickFind';
import type { SavedVenue } from './supabase';

const here = { lat: -33.87, lon: 151.21 };
const venue = (id: string, type: string, lat: number | null, lon: number | null, tags: string[] = []): SavedVenue => ({
  id, name: `Place ${id}`, address: `${id} St`, type: type as SavedVenue['type'], link: null, user_id: 'me', created_at: '',
  lat, lon, tags, collection: null, visited: false, personal_note: null, rating: null,
});

describe('Quick Find', () => {
  it('shows saved places from the chosen category only, nearest first, unplaced last', () => {
    const saved = [venue('far', 'food', -33.95, 151.21), venue('none', 'food', null, null), venue('near', 'food', -33.871, 151.21), venue('bar', 'bar', -33.87, 151.21)];
    expect(savedPicks(saved, 'food', here).map((v) => v.id)).toEqual(['near', 'far', 'none']);
  });

  it('keeps saved order when location is off', () => {
    const saved = [venue('a', 'food', -33.95, 151.21), venue('b', 'food', -33.871, 151.21)];
    expect(savedPicks(saved, 'food', null).map((v) => v.id)).toEqual(['a', 'b']);
  });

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

  it('puts clear nature matches first, keeps unclear saves, and leaves the other kind out', () => {
    const named = (name: string) => ({ ...venue(name, 'activity', null, null, ['category:outdoors']), name });
    const groups = savedNature([named('Bondi'), named('Hyde Park'), named('Spit Bridge Walk')], 'walks');
    expect(groups.flat().map((v) => v.name)).toEqual(['Spit Bridge Walk', 'Bondi']);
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

  it('with nothing saved in the searched suburb, shows the closest saved place nearby, never a far one first', () => {
    const liverpoolNsw = { lat: -33.92, lon: 150.92 };
    const saved = [
      venue('birmingham', 'food', 52.48, -1.9),
      venue('bankstown', 'food', -33.917, 151.035),
      venue('cabramatta', 'food', -33.894, 150.936),
      venue('no-position', 'food', null, null),
    ];
    expect(savedPicks(saved, 'food', liverpoolNsw).map((v) => v.id)).toEqual(['cabramatta', 'bankstown', 'birmingham', 'no-position']);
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
});
