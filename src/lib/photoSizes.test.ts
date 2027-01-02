import { expect, it, vi } from 'vitest';
vi.mock('./supabase', () => ({}));
import { arrange, PHOTO_SIZES, sizeShown, type Sizes } from './photoSizes';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
it('leaves an album alone until a size is chosen', () => {
  expect(arrange(ids(5), {})).toBeNull(); expect(arrange(ids(5), null)).toBeNull(); expect(arrange(ids(5), { gone: 'full' })).toBeNull();
  expect(sizeShown(ids(5), {}, 'p0')).toBe('big');
});
it('puts the rest around a chosen one, as in the mock-up', () => {
  expect(arrange(ids(8), { p0: 'tall', p4: 'strip' })!.map((s) => [s.x, s.y, s.w, s.h])).toEqual([[0, 0, 2, 3], [2, 0, 1, 1], [2, 1, 1, 1], [2, 2, 1, 1], [0, 3, 3, 1], [0, 4, 1, 1], [1, 4, 1, 1], [2, 4, 1, 1]]);
  // One left over fills its row, and one beside a big one is as high.
  expect(arrange(ids(2), { p0: 'strip' })![1]).toEqual({ x: 0, y: 1, w: 3, h: 1 });
  expect(arrange(ids(2), { p0: 'big' })![1]).toEqual({ x: 2, y: 0, w: 1, h: 2 });
});
it('never changes a chosen size, lays two on one space, or goes over the side', () => {
  let seed = 7; const dice = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
  for (let run = 0; run < 400; run++) {
    const all = ids(1 + dice(50)), sizes: Sizes = { [all[0]]: PHOTO_SIZES[dice(6)].id };
    all.forEach((id) => { if (!dice(4)) sizes[id] = PHOTO_SIZES[dice(6)].id; });
    const used = new Set<string>();
    arrange(all, sizes)!.forEach((s, i) => {
      const want = PHOTO_SIZES.find((x) => x.id === sizes[all[i]]);
      if (want) expect([s.w, s.h]).toEqual([want.w, want.h]);
      expect(s.x >= 0 && s.y >= 0 && s.x + s.w <= 3).toBe(true);
      for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) { expect(used.has(`${x},${y}`)).toBe(false); used.add(`${x},${y}`); }
    });
  }
});
