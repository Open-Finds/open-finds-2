import { describe, expect, it } from 'vitest';
import { venueNameKey } from './venueNameKey';
import { sameName } from './aiSaveNameHint';

const place = (name: string) => ({ name, address: '1 Test Rd, Bankstown NSW 2200', lat: 1, lon: 2 });

describe('venueNameKey', () => {
  it('treats "&", "and" and "n" as the same', () => {
    const want = venueNameKey('Marble & Flame');
    expect(venueNameKey('Marble and Flame')).toBe(want);
    expect(venueNameKey('marble_and_flame')).toBe(want);
    expect(venueNameKey('Marble n Flame')).toBe(want);
    expect(venueNameKey("Fish 'n' Chips")).toBe(venueNameKey('Fish & Chips'));
  });

  it('keeps "and" inside a word, accents and case aside', () => {
    expect(venueNameKey('Sandbar')).toBe('sandbar');
    expect(venueNameKey('Café Andaluz')).toBe('cafeandaluz');
  });
});

describe('sameName with "&"', () => {
  // 4 Dec 2026: the caption named only @marble_and_flame; Google lists "Marble & Flame".
  it('matches a handle written with "and" to a Google name written with "&"', () => {
    expect(sameName('marble and flame', place('Marble & Flame'))).toBe(true);
    expect(sameName('Marble & Flame Bankstown', place('Marble and Flame'))).toBe(true);
  });
});
