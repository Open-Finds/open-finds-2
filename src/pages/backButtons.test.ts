import { expect, it } from 'vitest';

const files = import.meta.glob('../**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

// Settings and Notifications had Back half hidden under the phone's clock (founder phone test, 26 Dec 2026).
it('keeps every Back button placed at the top of a page below the phone\'s clock', () => {
  const placed = Object.entries(files).flatMap(([file, code]) =>
    [...code.matchAll(/className="([^"]*\bpage-round\b[^"]*)"/g)].map(([, look]) => ({ file, look })).filter(({ look }) => /\b(absolute|fixed)\b/.test(look) && !look.includes('top-1/2'))); // Centred in a row (Home's Add friend) is not at the top of a page.
  expect(placed.length).toBeGreaterThan(4);
  expect(placed.filter(({ look }) => !look.includes('safe-area-inset-top'))).toEqual([]);
});
