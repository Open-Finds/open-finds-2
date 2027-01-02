import { expect, it } from 'vitest';

const files = import.meta.glob('../**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

// Settings and Notifications had Back half hidden under the phone's clock (founder phone test, 26 Dec 2026).
it('keeps every Back button placed at the top of a page below the phone\'s clock', () => {
  const placed = Object.entries(files).flatMap(([file, code]) =>
    [...code.matchAll(/className="([^"]*\b(?:page|photo)-round\b[^"]*)"/g)].map(([, look]) => ({ file, look })).filter(({ look }) => (/\bfixed\b/.test(look) || (/\babsolute\b/.test(look) && look.includes('page-round'))) && !look.includes('top-1/2'))); // Centred in a row (Home's Add friend) is not at the top of a page, nor is an absolute one on a photo.
  expect(placed.length).toBeGreaterThan(1); // The rest use PageHead or FullPage, whose top row leaves room for the clock.
  for (const name of ['FullPage', 'VenueDetails']) expect(files[`../components/${name}.tsx`]).toMatch(/<header className=.*sticky top-0.*safe-area-inset-top/);
  expect(placed.filter(({ look }) => !look.includes('safe-area-inset-top'))).toEqual([]);
});
