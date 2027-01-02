import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchPhotoSizes, savePhotoSizes } from './supabase';
import { mosaic, type Span } from './albums';
import { readCached, writeCached } from './cache';

/** How big a photo shows in All photos, three spaces across, like widgets (founder, 2 Jan 2027). */
export const PHOTO_SIZES = [
  { id: 'small', name: 'Small', w: 1, h: 1 }, { id: 'strip', name: 'Strip', w: 3, h: 1 }, { id: 'big', name: 'Big', w: 2, h: 2 },
  { id: 'tall', name: 'Tall', w: 2, h: 3 }, { id: 'wide', name: 'Wide', w: 3, h: 2 }, { id: 'full', name: 'Full', w: 3, h: 3 },
] as const;
export type PhotoSize = typeof PHOTO_SIZES[number]['id'];
/** The chosen ones. A photo without one is arranged by the app. */
export type Sizes = Record<string, PhotoSize>;
/** Where a photo goes: its first column and row, from 0. */
export type Spot = { x: number; y: number; w: number; h: number };

/** An empty space between the photos, and the photo that comes after it (as many as there are photos: after the last one). */
export type Gap = Spot & { before: number };

/**
 * One after the other, each in its own size: nothing stretches or jumps ahead to fill a hole, so a photo only ever changes
 * size when someone picks another one (founder, 2 Jan 2027). One without a size is small. Without any chosen, null: the usual mix.
 */
export function arrange(ids: string[], sizes: Sizes | null | undefined): Spot[] | null {
  if (!sizes || !ids.some((id) => sizes[id])) return null;
  const taken: boolean[][] = [];
  const free = (x: number, y: number, w: number, h: number) => {
    for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) if (taken[r]?.[c]) return false;
    return true;
  };
  let from = 0;
  return ids.map((id): Spot => {
    const { w, h } = PHOTO_SIZES.find((s) => s.id === sizes[id]) ?? PHOTO_SIZES[0];
    for (let at = from; ; at++) {
      const x = at % 3, y = Math.floor(at / 3);
      if (x + w > 3 || !free(x, y, w, h)) continue;
      for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) (taken[r] ??= [false, false, false])[c] = true;
      from = at;
      return { x, y, w, h };
    }
  });
}

/** The empty spaces arranged photos leave, as few and as large as they go. A small photo put in before `before` lands in its first corner. */
export function gapsIn(spots: Spot[]): Gap[] {
  const rows = Math.max(0, ...spots.map((s) => s.y + s.h)), gaps: Gap[] = [];
  const over = (s: Spot, x: number, y: number) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h;
  const next = (x: number, y: number) => { const at = spots.findIndex((s) => s.y * 3 + s.x > y * 3 + x); return at < 0 ? spots.length : at; };
  const empty = (x: number, y: number) => x < 3 && y < rows && ![...spots, ...gaps].some((s) => over(s, x, y));
  for (let y = 0; y < rows; y++) for (let x = 0; x < 3; x++) {
    if (!empty(x, y)) continue;
    const before = next(x, y), same = (c: number, r: number) => empty(c, r) && next(c, r) === before;
    let w = 1, h = 1;
    while (same(x + w, y)) w++;
    while (Array.from({ length: w }, (_, i) => x + i).every((c) => same(c, y + h))) h++;
    gaps.push({ x, y, w, h, before });
  }
  return gaps;
}

/** The sizes the app's own mix shows these at, to keep them as they are when the first one is chosen. */
export const sizesAsShown = (ids: string[]): Sizes => Object.fromEntries(mosaic(ids.length).map((s, i) => [ids[i], PHOTO_SIZES.find((p) => p.w === s.w && p.h === s.h)?.id ?? 'small']));

/** The order with one photo moved into a gap. */
export function movedInto(ids: string[], id: string, gap: Gap): string[] {
  const before = ids[gap.before];
  if (before === id) return ids;
  const rest = ids.filter((x) => x !== id), at = before ? rest.indexOf(before) : rest.length;
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

/** The size a photo shows at now, chosen or not; null when it is none of the six. */
export function sizeShown(ids: string[], sizes: Sizes | null, id: string): PhotoSize | null {
  const at = ids.indexOf(id), now: Span | Spot | undefined = (arrange(ids, sizes) ?? mosaic(ids.length))[at];
  return PHOTO_SIZES.find((s) => s.w === now?.w && s.h === now?.h)?.id ?? null;
}

/**
 * The chosen sizes of an album, as they were last time until they are read; `ready` once they are, so they can be changed.
 * A change shows at once and is saved behind the scenes, one after the other.
 */
export function usePhotoSizes(postId: string) {
  const key = `photo-sizes:${postId}`;
  const [sizes, setSizes] = useState<Sizes | null>(() => readCached<Sizes>(key) ?? null), [ready, setReady] = useState(false);
  const now = useRef<Sizes>(sizes ?? {}), queue = useRef<Promise<unknown>>(Promise.resolve()), waiting = useRef(0), live = useRef(true);
  const show = useCallback((next: Sizes) => { now.current = next; setSizes(next); }, []);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const reload = useCallback(async () => {
    const read = Object.fromEntries((await fetchPhotoSizes(postId)).map((p) => [p.photo_id, p.size])) as Sizes;
    // What is on its way is newer than what was read.
    if (waiting.current) return;
    writeCached(key, read);
    if (live.current) { show(read); setReady(true); }
  }, [postId, key, show]);
  useEffect(() => { void reload().catch(() => {}); }, [reload]);
  /** These photos get these sizes; null lets the app arrange one. Says whether it was saved. */
  const change = (wanted: Record<string, PhotoSize | null>): Promise<boolean> => {
    show(Object.fromEntries(Object.entries({ ...now.current, ...wanted }).filter(([, size]) => size)) as Sizes);
    waiting.current++;
    const job = queue.current.then(async () => {
      let saved = true;
      try { await savePhotoSizes(postId, wanted); } catch { saved = false; }
      // The last one puts right whatever could not be saved.
      if (!--waiting.current) await reload().catch(() => {});
      return saved;
    });
    queue.current = job;
    return job;
  };
  return { sizes, ready, change };
}
