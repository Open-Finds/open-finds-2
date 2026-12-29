/**
 * A venue name reduced for comparing: no accents, case, spaces or symbols, and "&", "and" and "n" all dropped, so
 * "Marble & Flame", "Marble and Flame" and the handle "marble_and_flame" are the same name (4 Dec 2026: Google's
 * "&" against the caption's "and" hid a food truck that Google had found).
 */
/** Letters that are not a plain letter with a mark, so taking marks off leaves them: "Phở Đông" is written "Pho Dong" (29 Dec 2026). */
const OWN_LETTERS: Record<string, string> = { đ: 'd', ð: 'd', ø: 'o', ł: 'l', æ: 'ae', œ: 'oe', ß: 'ss', ı: 'i' };
export const plainLetters = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[đðøłæœßı]/g, (c) => OWN_LETTERS[c]);

const JOINING_WORDS = new Set(['and', 'n']);

export function venueNameKey(value: string): string {
  return plainLetters(value)
    .split(/[^\p{L}\p{N}]+/u).filter(word => word && !JOINING_WORDS.has(word)).join('');
}
