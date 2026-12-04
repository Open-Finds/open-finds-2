import { describe, expect, it } from 'vitest';
import { distanceLabel, freshFirst, googlePicks, markSeen, recentlySeen, roughOrigin, savedPicks, SEEN_HOURS } from './quickFind';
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

  it('puts places shown recently at the back, so a new search does not open on the same place (regression: Collingwood Hotel three times)', () => {
    localStorage.clear();
    const places = [{ name: 'Collingwood Hotel', address: '321 Hume Hwy' }, { name: 'Next Door', address: '1 Main St' }, { name: 'Third', address: '2 Main St' }];
    const now = 1_000_000_000;
    markSeen('me', places[0], now);
    expect(freshFirst(places, recentlySeen('me', now + 60_000)).map((p) => p.name)).toEqual(['Next Door', 'Third', 'Collingwood Hotel']);
    expect(recentlySeen('someone-else', now).size).toBe(0);
    // After a while it comes back to its nearest-first spot.
    expect(freshFirst(places, recentlySeen('me', now + SEEN_HOURS * 3600_000 + 1)).map((p) => p.name)).toEqual(['Collingwood Hotel', 'Next Door', 'Third']);
  });
});
