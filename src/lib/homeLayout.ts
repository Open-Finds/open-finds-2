import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { saveHomeLayout } from './supabase';

/**
 * Everyone can make Home their own (founder, 26 Dec 2026): which widgets, in what order, and how big. Kept on the phone and with
 * the account, so another phone shows the same. Someone who never changed it has our own, and gets our next one too.
 */
export type Size = 'small' | 'tall' | 'wide';
export type WidgetId = 'next' | 'friends' | 'places' | 'find' | 'albums' | 'week' | 'visited' | 'ranks';
export type Tile = { id: WidgetId; size: Size; /** Rankings: the album whose ranking it shows. Left out: always the newest (founder, 30 Dec 2026). */ of?: string };

export const WIDGETS: Record<WidgetId, { title: string; about: string; sizes: Size[] }> = {
  ranks: { title: 'Rankings', about: 'Your best three, from the ranking you choose', sizes: ['small', 'tall', 'wide'] },
  next: { title: 'Next plan', about: 'What is coming up, and who is going', sizes: ['small', 'tall', 'wide'] },
  places: { title: 'Saved places', about: 'What you saved last, ready to plan', sizes: ['small', 'tall', 'wide'] },
  find: { title: 'The Unsaved', about: 'Somewhere new, picked for you', sizes: ['tall', 'wide'] },
  albums: { title: 'Albums', about: 'Your newest album', sizes: ['small', 'tall', 'wide'] },
  friends: { title: 'Friends', about: 'Your friends and their requests', sizes: ['small', 'wide'] },
  week: { title: 'Plans', about: 'Your next seven days', sizes: ['small', 'wide'] },
  visited: { title: 'Visited', about: 'How many saves you have been to, and the quokka', sizes: ['small', 'wide'] },
};
/** The founder's own (27 Dec 2026): The Unsaved on the right, under the thumb of most people, the small ones on its left. No week: the event at the top is enough. */
export const ORIGINAL: Tile[] = [
  { id: 'next', size: 'wide' }, { id: 'friends', size: 'wide' }, { id: 'places', size: 'wide' },
  { id: 'albums', size: 'small' }, { id: 'find', size: 'tall' }, { id: 'visited', size: 'small' }, { id: 'ranks', size: 'wide' },
];
export const sameTiles = (a: Tile[], b: Tile[]) => a.length === b.length && a.every((t, i) => t.id === b[i].id && t.size === b[i].size && t.of === b[i].of);

/** To another place in the order; the others move up. */
export function moveTile(tiles: Tile[], id: WidgetId, to: number): Tile[] {
  const moved = tiles.find((t) => t.id === id), rest = tiles.filter((t) => t.id !== id);
  return moved ? [...rest.slice(0, to), moved, ...rest.slice(to)] : tiles;
}

/** Only a few lines high, so across the whole width they need less than a photo. */
const SLIM: WidgetId[] = ['friends', 'week', 'visited'];
/** `big`: a wide photo. `small`: half as high as a tall one. `slim`: as high as what is in it. */
type Row = 'big' | 'small' | 'slim';
export type Placed = Tile & { col: number; row: number };
/**
 * Two across. Every small one is the same size, half across, so any two fit side by side (founder, 26 Dec 2026). Each goes in the first space it fits, so a later small one fills a gap. `loose`: a wide one whose words decide its
 * height for now.
 */
export function placeTiles(tiles: Tile[], loose: WidgetId[] = []): { placed: Placed[]; rows: Row[] } {
  const taken: (Placed | undefined)[][] = [], placed: Placed[] = [];
  for (const tile of tiles) {
    const cols = tile.size === 'wide' ? [0, 1] : [0], high = tile.size === 'tall' ? 2 : 1;
    const free = (row: number, col: number) => cols.every((c) => Array.from({ length: high }, (_, h) => taken[row + h]?.[col + c]).every((t) => !t));
    for (let row = 0; ; row++) {
      const col = tile.size === 'wide' ? (free(row, 0) ? 0 : -1) : [0, 1].find((c) => free(row, c)) ?? -1;
      if (col < 0) continue;
      const spot = { ...tile, col, row };
      for (let h = 0; h < high; h++) for (const c of cols) (taken[row + h] ??= [])[col + c] = spot;
      placed.push(spot);
      break;
    }
  }
  const rows = taken.map((row): Row => {
    const on = row.filter((t): t is Placed => !!t);
    if (on.every((t) => t.size === 'wide' && (SLIM.includes(t.id) || loose.includes(t.id)))) return 'slim';
    return on[0].size === 'wide' ? 'big' : 'small';
  });
  // As they are read: from the top, left before right.
  return { placed: placed.sort((a, b) => a.row - b.row || a.col - b.col), rows };
}

/** Home's grid, and where one tile goes in it. */
export const gridStyle = (rows: Row[]): CSSProperties => ({ gridTemplateRows: rows.map((r) => r === 'slim' ? 'auto' : `var(--home-${r})`).join(' ') });
export const spotProps = (t: Placed) => ({
  style: { gridColumn: t.size === 'wide' ? '1 / 3' : t.col + 1, gridRow: `${t.row + 1} / span ${t.size === 'tall' ? 2 : 1}` } as CSSProperties,
});

/** `tiles` is null for our own. `at`: when it was changed; the newest one wins. */
type Kept = { at: number; tiles: string[] | null };
const write = (tiles: Tile[]) => tiles.map((t) => `${t.id}:${t.size}${t.of ? `:${t.of}` : ''}`);
/** Anything it doesn't know, such as a widget from a newer version, is left out. */
export function readTiles(rows: unknown): Tile[] | null {
  if (!Array.isArray(rows)) return null;
  const seen = new Set<string>();
  return rows.flatMap((row): Tile[] => {
    const [id, size, of] = String(row).split(':') as [WidgetId, Size, string?];
    if (!Object.prototype.hasOwnProperty.call(WIDGETS, id) || seen.has(id)) return [];
    seen.add(id);
    return [{ id, size: WIDGETS[id].sizes.includes(size) ? size : WIDGETS[id].sizes[0], ...(id === 'ranks' && /^[0-9a-f-]{36}$/i.test(of ?? '') ? { of } : {}) }];
  });
}
const asKept = (value: unknown): Kept | null => {
  const v = value as Kept | null | undefined;
  return v && typeof v === 'object' && typeof v.at === 'number' && (v.tiles === null || Array.isArray(v.tiles)) ? v : null;
};
const newer = (a: Kept | null, b: Kept | null) => !a ? b : !b ? a : b.at > a.at ? b : a;
const key = (userId: string) => `home-layout:${userId}`;
const onPhone = (userId?: string) => { try { return userId ? asKept(JSON.parse(localStorage.getItem(key(userId)) ?? 'null')) : null; } catch { return null; } };

const PAUSE = 800;
export function useHomeLayout(user: { id: string; user_metadata?: Record<string, unknown> } | undefined) {
  const userId = user?.id, account = asKept(user?.user_metadata?.home_layout);
  const [changed, setChanged] = useState<{ userId?: string; kept: Kept } | null>(null);
  const phone = useMemo(() => onPhone(userId), [userId]);
  const kept = newer(newer(account, phone), changed && changed.userId === userId ? changed.kept : null);
  const tiles = useMemo(() => (kept?.tiles && readTiles(kept.tiles)) ?? ORIGINAL, [kept?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  // Several quick changes are one save, and one that failed is tried again the next time Home opens: the phone has it.
  const waiting = useRef<Kept | null>(null), timer = useRef<number>();
  const send = useCallback(() => {
    window.clearTimeout(timer.current);
    const now = waiting.current; waiting.current = null;
    if (now) void saveHomeLayout(now).catch(() => {});
  }, []);
  useEffect(() => { if (phone && phone.at > (account?.at ?? 0)) { waiting.current = phone; send(); } return send; }, [phone]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = useCallback((next: Tile[]) => {
    if (!userId) return;
    const now: Kept = { at: Date.now(), tiles: sameTiles(next, ORIGINAL) ? null : write(next) };
    try { localStorage.setItem(key(userId), JSON.stringify(now)); } catch { /* no storage */ }
    setChanged({ userId, kept: now });
    waiting.current = now; window.clearTimeout(timer.current); timer.current = window.setTimeout(send, PAUSE);
  }, [userId, send]);
  return { tiles, change };
}
