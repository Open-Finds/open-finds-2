import { beforeEach, describe, expect, it } from 'vitest';
import { activeFilters, cuisinesOf, matchedTags, noFilter, passesFilter, recentCollections, rememberCollection, sortPlaces } from './placeFilter';
import { matchesVenueSearch } from './venueSearch';

const place = (name: string, over: object = {}) => ({ name, created_at: '2026-01-01', lat: -33.9 as number | null, lon: 151 as number | null, tags: [] as string[], visited: false, rating: null as number | null, ...over });
const here = { lat: -33.9, lon: 151 };
beforeEach(() => localStorage.clear());

describe('passesFilter', () => {
  it('any cuisine, but every dietary need and every "good for"', () => {
    const v = place('A', { tags: ['vietnamese', 'vegan', 'nut-allergy', 'casual'] });
    expect(passesFilter(v, { ...noFilter(), cuisine: ['cuisine:italian', 'cuisine:vietnamese'] }, null)).toBe(true);
    expect(passesFilter(v, { ...noFilter(), dietary: ['vegan', 'nut-allergy'] }, null)).toBe(true);
    expect(passesFilter(v, { ...noFilter(), dietary: ['vegan', 'halal'] }, null)).toBe(false);
    expect(passesFilter(v, { ...noFilter(), goodFor: ['casual', 'date_night'] }, null)).toBe(false);
  });
  it('reads "nut free" typed by hand as nut free', () => {
    expect(passesFilter(place('A', { tags: ['Nut free'] }), { ...noFilter(), dietary: ['nut-allergy'] }, null)).toBe(true);
  });
  it('visited, own rating and distance', () => {
    expect(passesFilter(place('A', { visited: true, rating: 4 }), { ...noFilter(), been: true, mine: 4 }, null)).toBe(true);
    expect(passesFilter(place('A', { rating: 3 }), { ...noFilter(), mine: 4 }, null)).toBe(false);
    expect(passesFilter(place('A'), { ...noFilter(), been: true }, null)).toBe(false);
    expect(passesFilter(place('Far', { lat: -34.5 }), { ...noFilter(), km: 5 }, here)).toBe(false);
    expect(passesFilter(place('No pin', { lat: null, lon: null }), { ...noFilter(), km: 5 }, here)).toBe(false);
  });
});

it('sorts both ways, with places that have no map pin always last', () => {
  const list = [place('b', { lat: -34, created_at: '2026-01-03' }), place('No pin', { lat: null, lon: null, created_at: '2026-01-02' }), place('A')];
  const names = (...a: [Parameters<typeof sortPlaces>[1], boolean]) => sortPlaces(list, ...a, here).map((v) => v.name);
  expect(names('name', false)).toEqual(['A', 'b', 'No pin']);
  expect(names('name', true)).toEqual(['No pin', 'b', 'A']);
  expect(names('date', false)).toEqual(['A', 'No pin', 'b']);
  expect(names('near', false)).toEqual(['A', 'b', 'No pin']);
  expect(names('near', true)).toEqual(['b', 'A', 'No pin']);
});

it('lists the filters that are on, each with what is left without it', () => {
  const on = activeFilters({ ...noFilter(), km: 5, been: false, dietary: ['nut-allergy'] });
  expect(on.map((f) => f.label)).toEqual(['Within 5 km', 'Not been yet', 'Nut free']);
  expect(on[2].without).toEqual({ ...noFilter(), km: 5, been: false });
});

it('cuisines come from the saves, most used first', () => {
  expect(cuisinesOf([{ tags: ['thai'] }, { tags: ['vietnamese'] }, { tags: ['cuisine:vietnamese'] }, { tags: null }]).map((c) => c.label)).toEqual(['Vietnamese', 'Thai']);
});

it('search finds tags however take away is written, and says which tag matched', () => {
  const v = { name: 'Roll House', address: '1 King St, Newtown NSW 2042', type: 'food', tags: ['take-away', 'cheap eats', 'fine dining'] };
  for (const q of ['takeaway', 'take away', 'Take-Away, newtown', 'cheap eats', 'fine dining', 'food']) expect(matchesVenueSearch(v, q), q).toBe(true);
  expect(matchesVenueSearch(v, 'takeaway bondi')).toBe(false);
  expect(matchedTags(v.tags, 'cheap')).toEqual(['cheap eats']);
});

it('remembers the collections opened last, newest first', () => {
  rememberCollection('me', 'a'); rememberCollection('me', 'b'); rememberCollection('me', 'a');
  expect(recentCollections('me')).toEqual(['a', 'b']);
  expect(recentCollections('someone-else')).toEqual([]);
});
