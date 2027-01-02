import { afterEach, describe, expect, it } from 'vitest';
import { collectionCovers, formatKm, loadCollectionSort, loadVenuePrefs, pageCollections, rankCollections, saveCollectionSort, saveVenuePrefs, sortCollections, sortVenues, usedDietary } from './venueSort';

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

  it('puts the chosen collection first on the page line so it is always in view', () => {
    const ranked = rankCollections(cols, added);
    expect(pageCollections(ranked, null).map((x) => x.id)).toEqual(['busy', 'new', 'old', 'g', 'f', 'e', 'd']);
    expect(pageCollections(ranked, 'd').map((x) => x.id)).toEqual(['d', 'busy', 'new', 'old', 'g', 'f', 'e']);
  });
});

describe('All collections window', () => {
  const c = (id: string, name: string, created: string) => ({ id, name, created_at: created });
  const cols = [c('a', 'zoo', '2026-12-01T00:00:00Z'), c('b', 'Apple', '2026-11-01T00:00:00Z'), c('d', 'item 10', '2026-10-01T00:00:00Z'), c('e', 'item 9', '2026-09-01T00:00:00Z')];
  const ids = (list: { id: string }[]) => list.map((x) => x.id);

  it('sorts A to Z (ignoring case, numbers in order), newest, most saved, or custom', () => {
    expect(ids(sortCollections(cols, 'az', {}, {}, {}))).toEqual(['b', 'e', 'd', 'a']);
    expect(ids(sortCollections(cols, 'newest', { e: '2026-12-13T00:00:00Z' }, {}, {}))).toEqual(['e', 'a', 'b', 'd']);
    expect(ids(sortCollections(cols, 'most', {}, { d: 9, b: 3, a: 3 }, {}))).toEqual(['d', 'a', 'b', 'e']);
    // Never-dragged ones come after the dragged ones, most recent first.
    expect(ids(sortCollections(cols, 'custom', {}, {}, { d: 0, b: 1 }))).toEqual(['d', 'b', 'a', 'e']);
  });

  it('remembers the window sort on the device', () => {
    localStorage.clear();
    expect(loadCollectionSort()).toBe('newest');
    saveCollectionSort('custom');
    expect(loadCollectionSort()).toBe('custom');
    localStorage.setItem('unsaved:collections-sort', 'weird');
    expect(loadCollectionSort()).toBe('newest');
  });

  it('covers each collection with its newest venue that has a photo', () => {
    const venues = [
      { id: 'v1', created_at: '2026-12-01', photo_url: 'old.jpg' },
      { id: 'v2', created_at: '2026-12-05', photo_url: 'new.jpg' },
      { id: 'v3', created_at: '2026-12-09', photo_url: null },
    ];
    expect(collectionCovers(venues, { v1: ['x', 'y'], v2: ['x'], v3: ['x', 'z'] })).toEqual({ x: 'new.jpg', y: 'old.jpg' });
  });
});
