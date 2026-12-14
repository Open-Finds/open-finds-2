import { afterEach, describe, expect, it } from 'vitest';
import { formatKm, loadVenuePrefs, rankCollections, saveVenuePrefs, shownCollections, sortVenues, usedDietary } from './venueSort';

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

describe('collections order', () => {
  const c = (id: string, created: string) => ({ id, created_at: created });
  const cols = [c('old', '2026-11-01T00:00:00Z'), c('busy', '2026-10-01T00:00:00Z'), c('new', '2026-12-10T00:00:00Z'), c('d', '2026-09-01T00:00:00Z'),
    c('e', '2026-09-02T00:00:00Z'), c('f', '2026-09-03T00:00:00Z'), c('g', '2026-09-04T00:00:00Z')];
  const added = { busy: '2026-12-12T00:00:00Z', old: '2026-11-05T00:00:00Z' };

  it('puts the collection most recently added to first, counting a new empty one from when it was made', () => {
    expect(rankCollections(cols, added).map((x) => x.id)).toEqual(['busy', 'new', 'old', 'g', 'f', 'e', 'd']);
  });

  it('shows five, swapping in the chosen one when it is further down', () => {
    const ranked = rankCollections(cols, added);
    expect(shownCollections(ranked, null).map((x) => x.id)).toEqual(['busy', 'new', 'old', 'g', 'f']);
    expect(shownCollections(ranked, 'new').map((x) => x.id)).toEqual(['busy', 'new', 'old', 'g', 'f']);
    expect(shownCollections(ranked, 'd').map((x) => x.id)).toEqual(['busy', 'new', 'old', 'g', 'd']);
  });
});
