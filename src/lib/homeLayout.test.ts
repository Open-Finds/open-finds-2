import { renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { moveTile, ORIGINAL, placeTiles, readTiles, spotProps, useHomeLayout, type Tile } from './homeLayout';

const save = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('./supabase', () => ({ saveHomeLayout: save }));
beforeEach(() => { localStorage.clear(); save.mockClear(); });
const t = (s: string) => readTiles(s.split(' '))!;
const spots = (tiles: Tile[]) => placeTiles(tiles).placed.map((p) => `${p.id} ${p.row},${p.col}`);

it('our own Home: The Unsaved on the right, Albums and Visited on its left (founder, 27 Dec)', () => {
  const { rows } = placeTiles(ORIGINAL);
  expect(rows).toEqual(['big', 'slim', 'big', 'small', 'small', 'big']);
  expect(spots(ORIGINAL)).toEqual(['next 0,0', 'friends 1,0', 'places 2,0', 'albums 3,0', 'find 3,1', 'visited 4,0', 'ranks 5,0']);
});
it('every small one is the same size, the week and Visited too (founder, 26 Dec: they were hard to place)', () => {
  for (const pair of ['week:small visited:small', 'albums:small visited:small', 'friends:small week:small']) {
    const { placed, rows } = placeTiles(t(pair));
    expect(rows).toEqual(['small']);
    expect(placed.map((p) => spotProps(p).style.gridColumn)).toEqual([1, 2]);
  }
});
it('a small one fills the gap a wide one left, and nothing ever overlaps', () => {
  expect(spots(t('week:small places:wide albums:small'))).toEqual(['week 0,0', 'albums 0,1', 'places 1,0']);
  const ids = ['ranks', 'next', 'places', 'find', 'albums', 'friends', 'week', 'visited'], sizes = ['small', 'tall', 'wide'];
  for (let n = 0; n < 3 ** 8; n += 7) {
    const tiles = readTiles(ids.map((id, i) => `${id}:${sizes[Math.floor(n / 3 ** i) % 3]}`))!, used = new Set<string>();
    for (const p of placeTiles(tiles).placed) for (let r = 0; r < (p.size === 'tall' ? 2 : 1); r++) for (const c of p.size === 'wide' ? [0, 1] : [p.col]) {
      const cell = `${p.row + r},${c}`; expect(used.has(cell)).toBe(false); used.add(cell);
    }
  }
});
it('The Unsaved is never the small size: its words and two ways to swipe would not fit', () => {
  // The ranking somebody chose for Home (founder, 30 Dec 2026).
  expect(readTiles(['ranks:wide:11111111-1111-4111-8111-111111111111', 'places:wide:x'])).toEqual([{ id: 'ranks', size: 'wide', of: '11111111-1111-4111-8111-111111111111' }, { id: 'places', size: 'wide' }]);
  expect(readTiles(['find:small'])).toEqual([{ id: 'find', size: 'tall' }]);
});
it('leaves out what it does not know, and anything twice', () => {
  expect(readTiles(['places:huge', 'later:wide', 'places:wide', 'toString:wide', 7])).toEqual([{ id: 'places', size: 'small' }]);
  expect(readTiles('x')).toBeNull();
});
it('moves one, and the others make room', () => {
  expect(moveTile(t('next:wide friends:wide places:tall'), 'next', 2).map((x) => x.id)).toEqual(['friends', 'places', 'next']);
});
it('the newest arrangement wins, and one the account missed is sent again', () => {
  const user = (at: number) => ({ id: 'me', user_metadata: { home_layout: { at, tiles: ['albums:wide'] } } });
  localStorage.setItem('home-layout:me', JSON.stringify({ at: 5, tiles: ['week:wide'] }));
  expect(renderHook(() => useHomeLayout(user(9))).result.current.tiles).toEqual([{ id: 'albums', size: 'wide' }]);
  expect(save).not.toHaveBeenCalled();
  expect(renderHook(() => useHomeLayout(user(2))).result.current.tiles).toEqual([{ id: 'week', size: 'wide' }]);
  expect(save).toHaveBeenCalledWith({ at: 5, tiles: ['week:wide'] });
  expect(renderHook(() => useHomeLayout({ id: 'new' })).result.current.tiles).toBe(ORIGINAL);
});
