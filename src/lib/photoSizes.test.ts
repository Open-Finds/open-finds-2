import { expect, it, vi } from 'vitest';
vi.mock('./supabase', () => ({}));
import { arrange, gapsIn, movedInto, PHOTO_SIZES, sizeShown, sizesAsShown, type Sizes } from './photoSizes';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
it('leaves an album alone until a size is chosen', () => {
  expect(arrange(ids(5), {})).toBeNull(); expect(arrange(ids(5), null)).toBeNull(); expect(arrange(ids(5), { gone: 'full' })).toBeNull();
  expect(sizeShown(ids(5), {}, 'p0')).toBe('big');
});
const boxes = (list: { x: number; y: number; w: number; h: number }[]) => list.map((s) => [s.x, s.y, s.w, s.h]);
it('leaves gaps instead of stretching the others (founder, 2 Jan)', () => {
  const spots = arrange(ids(3), { p0: 'big', p1: 'small', p2: 'wide' })!;
  expect(boxes(spots)).toEqual([[0, 0, 2, 2], [2, 0, 1, 1], [0, 2, 3, 2]]);
  expect(gapsIn(spots)).toEqual([{ x: 2, y: 1, w: 1, h: 1, before: 2 }]);
  // A photo put in there fills it, and the rest stays where it was.
  expect(boxes(arrange(['p0', 'p1', 'new', 'p2'], { p0: 'big', p1: 'small', p2: 'wide' })!)).toEqual([[0, 0, 2, 2], [2, 0, 1, 1], [2, 1, 1, 1], [0, 2, 3, 2]]);
  expect(gapsIn(arrange(ids(1), { p0: 'tall' })!)).toEqual([{ x: 2, y: 0, w: 1, h: 3, before: 1 }]);
  expect(movedInto(ids(4), 'p0', { x: 0, y: 0, w: 1, h: 1, before: 3 })).toEqual(['p1', 'p2', 'p0', 'p3']);
  expect(movedInto(ids(3), 'p0', { x: 0, y: 0, w: 1, h: 1, before: 3 })).toEqual(['p1', 'p2', 'p0']);
});
it('choosing the first size keeps every other photo exactly as the app showed it', () => {
  for (let n = 1; n <= 50; n++) {
    const kept = sizesAsShown(ids(n)), spots = arrange(ids(n), kept)!;
    ids(n).forEach((id, i) => { expect(PHOTO_SIZES.find((s) => s.id === kept[id])).toMatchObject({ w: spots[i].w, h: spots[i].h }); expect(sizeShown(ids(n), {}, id)).toBe(kept[id]); });
    expect(gapsIn(spots)).toEqual([]);
  }
});
it('never changes a chosen size, lays two on one space, or goes over the side', () => {
  let seed = 7; const dice = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
  for (let run = 0; run < 400; run++) {
    const all = ids(1 + dice(50)), sizes: Sizes = { [all[0]]: PHOTO_SIZES[dice(6)].id };
    all.forEach((id) => { if (!dice(4)) sizes[id] = PHOTO_SIZES[dice(6)].id; });
    const used = new Set<string>(), spots = arrange(all, sizes)!, gaps = gapsIn(spots);
    spots.forEach((s, i) => { const want = PHOTO_SIZES.find((x) => x.id === sizes[all[i]]) ?? PHOTO_SIZES[0]; expect([s.w, s.h]).toEqual([want.w, want.h]); });
    [...spots, ...gaps].forEach((s) => {
      expect(s.x >= 0 && s.y >= 0 && s.x + s.w <= 3).toBe(true);
      for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) { expect(used.has(`${x},${y}`)).toBe(false); used.add(`${x},${y}`); }
    });
    // Photos and gaps together cover every space, and a small one added at a gap lands in it with the rest untouched.
    expect(used.size % 3).toBe(0);
    for (const g of gaps) {
      const after = arrange([...all.slice(0, g.before), 'new', ...all.slice(g.before)], sizes)!;
      expect(boxes([after[g.before]])).toEqual([[g.x, g.y, 1, 1]]); expect(after.filter((_, i) => i !== g.before)).toEqual(spots);
    }
  }
});
