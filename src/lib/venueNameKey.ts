/**
 * A venue name reduced for comparing: no accents, case, spaces or symbols, and "&", "and" and "n" all dropped, so
 * "Marble & Flame", "Marble and Flame" and the handle "marble_and_flame" are the same name (4 Dec 2026: Google's
 * "&" against the caption's "and" hid a food truck that Google had found).
 */
const JOINING_WORDS = new Set(['and', 'n']);

export function venueNameKey(value: string): string {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .split(/[^\p{L}\p{N}]+/u).filter(word => word && !JOINING_WORDS.has(word)).join('');
}
