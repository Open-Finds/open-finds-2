import { afterEach, describe, expect, it } from 'vitest';
import { formatKm, loadVenuePrefs, saveVenuePrefs, sortVenues, usedDietary } from './venueSort';

const sydney = { lat: -33.87, lon: 151.21 };
const v = (id: string, created: string, lat: number | null, lon: number | null, tags: string[] = []) =>
  ({ id, created_at: created, lat, lon, tags });

const venues = [
  v('parramatta', '2026-12-01T00:00:00Z', -33.815, 151.0),
  v('cbd', '2026-12-03T00:00:00Z', -33.868, 151.209),
  v('nowhere', '2026-12-04T00:00:00Z', null, null),
  v('newcastle', '2026-12-02T00:00:00Z', -32.93, 151.78),
];
const ids = (list: { id: string }[]) => list.map((x) => x.id);

describe('sortVenues', () => {
  it('orders by when the venue was saved', () => {
    expect(ids(sortVenues(venues, 'newest', null).placed)).toEqual(['nowhere', 'cbd', 'newcastle', 'parramatta']);
    expect(ids(sortVenues(venues, 'oldest', null).placed)).toEqual(['parramatta', 'newcastle', 'cbd', 'nowhere']);
  });

  it('orders by distance and puts venues with no location at the bottom', () => {
    expect(ids(sortVenues(venues, 'closest', sydney).placed)).toEqual(['cbd', 'parramatta', 'newcastle']);
    expect(ids(sortVenues(venues, 'furthest', sydney).placed)).toEqual(['newcastle', 'parramatta', 'cbd']);
    expect(ids(sortVenues(venues, 'closest', sydney).unplaced)).toEqual(['nowhere']);
  });

  it('keeps newest first while the location is still unknown', () => {
    const r = sortVenues(venues, 'closest', null);
    expect(ids(r.placed)).toEqual(['nowhere', 'cbd', 'newcastle', 'parramatta']);
    expect(r.unplaced).toEqual([]);
  });
});

describe('formatKm', () => {
  it('rounds to something readable', () => {
    expect(formatKm(0.004)).toBe('10 m');
    expect(formatKm(0.853)).toBe('850 m');
    expect(formatKm(2.14)).toBe('2.1 km');
    expect(formatKm(14.6)).toBe('15 km');
  });
});

describe('usedDietary', () => {
  it('offers only the needs some venue is tagged with', () => {
    expect(usedDietary([{ tags: ['vegan', 'pho'] }, { tags: ['attribute:gluten_free'] }, { tags: null }]))
      .toEqual(['vegan', 'gluten-free']);
  });
});

describe('venue prefs', () => {
  afterEach(() => localStorage.clear());

  it('remembers sort and view, and ignores anything it does not know', () => {
    expect(loadVenuePrefs()).toEqual({ sort: 'newest', view: 'list' });
    saveVenuePrefs({ sort: 'closest', view: 'photo' });
    expect(loadVenuePrefs()).toEqual({ sort: 'closest', view: 'photo' });
    localStorage.setItem('unsaved:saved-venues-view', '{"sort":"weird","view":"grid"}');
    expect(loadVenuePrefs()).toEqual({ sort: 'newest', view: 'grid' });
    localStorage.setItem('unsaved:saved-venues-view', 'not json');
    expect(loadVenuePrefs()).toEqual({ sort: 'newest', view: 'list' });
  });
});
