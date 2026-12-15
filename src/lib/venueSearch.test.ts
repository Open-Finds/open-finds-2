import { describe, expect, it } from 'vitest';
import { matchesDietary, matchesVenueSearch } from './venueSearch';

const pho = { name: 'Pho Ha Noi', address: '12 Restwell St, Bankstown NSW 2200', type: 'food', tags: ['cuisine:vietnamese'] };
const cafe = { name: 'Kopi Corner', address: '3 Macquarie St, Liverpool NSW 2170', type: 'food', tags: ['category:cafe'] };
const walk = { name: 'East Rim Walk', address: 'Blue Mountains NSW', type: 'activity', tags: ['category:outdoors'] };

it('matches suburbs, dishes, categories and collection names', () => {
  expect(matchesVenueSearch(pho, 'bankstown')).toBe(true);
  expect(matchesVenueSearch(pho, 'pho')).toBe(true);
  expect(matchesVenueSearch(cafe, 'Liverpool')).toBe(true);
  expect(matchesVenueSearch(cafe, 'cafe')).toBe(true);
  expect(matchesVenueSearch(walk, 'nature')).toBe(true);
  expect(matchesVenueSearch(walk, 'hikes', 'Melbourne hikes')).toBe(true);
  expect(matchesVenueSearch(pho, 'cafe')).toBe(false);
});
it('needs every word to match, and an empty search matches everything', () => {
  expect(matchesVenueSearch(pho, 'pho bankstown')).toBe(true);
  expect(matchesVenueSearch(pho, 'pho liverpool')).toBe(false);
  expect(matchesVenueSearch(pho, '   ')).toBe(true);
});

describe('matchesDietary (Saved page dietary buttons, 12 Dec)', () => {
  it('needs every chosen tag, and reads underscores as dashes', () => {
    expect(matchesDietary(['vegan', 'attribute:gluten_free'], ['vegan', 'gluten-free'])).toBe(true);
    expect(matchesDietary(['vegan'], ['vegan', 'halal'])).toBe(false);
    expect(matchesDietary(null, ['vegan'])).toBe(false);
    expect(matchesDietary(null, [])).toBe(true);
  });
});
