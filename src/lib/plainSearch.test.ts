import { describe, expect, it } from 'vitest';
import { clearCache, resetCacheForTests } from './cache';
import { forgetSearches, placeGuesses, recentSearches, rememberSearch, tiktokSearch, understand, whatOf } from './plainSearch';

const said = (text: string, mine?: string[]) => { const { tag, kindLabel, diets, name, place, nearMe, missed } = understand(text, mine); return Object.fromEntries(Object.entries({ tag, kindLabel, diets, name, place, nearMe, missed }).filter(([, v]) => v && (!Array.isArray(v) || v.length))); };

describe('a sentence is understood (founder, 30 Dec 2026)', () => {
  it.each([
    ['food in sydney', { kindLabel: 'Food', place: 'Sydney' }],
    ['Food in Sydney!', { kindLabel: 'Food', place: 'Sydney' }],
    ['ramen in newtown', { tag: 'specialty:ramen', place: 'Newtown' }],
    ['best ramen newtown', { tag: 'specialty:ramen', place: 'Newtown' }],
    ['surry hills brunch', { tag: 'specialty:brunch', place: 'Surry Hills' }],
    ['newtown', { place: 'Newtown' }],
    ['best places in newtown', { place: 'Newtown' }],
    ['cheap eats', { tag: 'attribute:budget_friendly' }],
    ['date night bars in surry hills', { tag: 'attribute:date_night', kindLabel: 'Bar', place: 'Surry Hills' }],
    ['ramen restaurants', { tag: 'specialty:ramen' }],
    ['japanese dessert', { tag: 'cuisine:japanese', kindLabel: 'Dessert' }],
    ['burger', { tag: 'specialty:burgers' }], ['beaches', { tag: 'attribute:beach' }], ['cafes', { kindLabel: 'Cafe' }],
    ['K-BBQ in Strathfield', { tag: 'specialty:korean_bbq', place: 'Strathfield' }], ['cheap korean barbecue', { tag: 'specialty:korean_bbq', missed: ['budget friendly'] }],
    ['vegan brunch near me', { tag: 'specialty:brunch', diets: ['vegan'], nearMe: true }],
    ['gluten-free pizza', { tag: 'specialty:pizza', diets: ['gluten-free'] }],
    ['things to do this weekend', { kindLabel: 'Things to do', missed: ['this weekend'] }],
    ['raves in sydney tonight', { kindLabel: 'Nightlife', place: 'Sydney', missed: ['tonight'] }],
    ['late night ramen', { tag: 'specialty:ramen', missed: ['late night'] }],
    ['sushi in wollongong', { tag: 'specialty:sushi', place: 'Wollongong' }],
    ['hike blue mountain', { tag: 'attribute:hike', place: 'Blue Mountains' }], ['blue mountains hikes', { tag: 'attribute:hike', place: 'Blue Mountains' }], ['activity near me', { kindLabel: 'Activity', nearMe: true }],
    ['messina in newtown', { name: 'messina', place: 'Newtown' }],
  ])('%s', (text, want) => expect(said(text)).toEqual(want));

  it('knows a suburb they have places in', () => expect(said('ramen katoomba', ['Katoomba'])).toEqual({ tag: 'specialty:ramen', place: 'Katoomba' }));
});

describe('a venue’s name stays a name', () => {
  it.each(['Hole in the Wall', 'Gelato Messina', 'Chat Thai', 'Bar Reggio', 'Newtown Hotel', 'share value', 'The Place', 'Breakfast at Tiffany', 'Place 1', '???', 'Mary’s'])('%s', (text) => {
    const asked = understand(text);
    // "Breakfast at Tiffany" may be a place we don't know: the page looks it up, and goes back to the name.
    if (asked.place) expect(asked.place).toBe('tiffany'); else expect(said(text)).toEqual({ name: text });
  });
  it('nothing typed asks for nothing', () => expect(said('  ')).toEqual({}));
});

it('says what is looked for in a few words', () => {
  expect(['food in sydney', 'ramen', 'date night bar', 'messina in newtown', 'newtown'].map((t) => whatOf(understand(t)))).toEqual(['Food', 'Ramen', 'Date Night · Bar', '“messina”', null]);
});

it('guesses the suburb while they type, and only for something it understands', () => {
  expect(placeGuesses('ramen in newt')).toEqual([{ text: 'ramen in Newtown', what: 'Ramen', place: 'Newtown' }]);
  expect(placeGuesses('food in s').map((g) => g.place)).toEqual(['Sydney', 'St Leonards']);
  expect(placeGuesses('best ramen newtown').map((g) => g.place)).toEqual(['Newtown']);
  expect(placeGuesses('hole in the w')).toEqual([]); expect(placeGuesses('ramen')).toEqual([]); expect(placeGuesses('')).toEqual([]);
});

it('what was searched lately: newest first, each once, four at most, cleared by hand and by signing out', () => {
  resetCacheForTests(); ['a', 'b', 'c', 'd', 'e', 'B'].forEach(rememberSearch);
  expect(recentSearches()).toEqual(['B', 'e', 'd', 'c']); forgetSearches(); expect(recentSearches()).toEqual([]);
  rememberSearch('ramen'); clearCache(); expect(recentSearches()).toEqual([]);
});

it('opens TikTok with the same words', () => expect(tiktokSearch('ramen & beer')).toBe('https://www.tiktok.com/search?q=ramen%20%26%20beer'));
