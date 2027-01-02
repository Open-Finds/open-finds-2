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

/**
 * Chosen photos keep their size. The rest are small, go in the first free space, and stretch over the gaps the chosen ones leave.
 * Without any chosen, null: the usual mix of sizes.
 */
export function arrange(ids: string[], sizes: Sizes | null | undefined): Spot[] | null {
  if (!sizes || !ids.some((id) => sizes[id])) return null;
  const taken: boolean[][] = [];
  const free = (x: number, y: number, w: number, h: number) => {
    if (x < 0 || y < 0 || x + w > 3) return false;
    for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) if (taken[r]?.[c]) return false;
    return true;
  };
  const fill = (x: number, y: number, w: number, h: number) => { for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) (taken[r] ??= [false, false, false])[c] = true; };
  const spots = ids.map((id): Spot => {
    const { w, h } = PHOTO_SIZES.find((s) => s.id === sizes[id]) ?? PHOTO_SIZES[0];
    for (let y = 0; ; y++) for (let x = 0; x + w <= 3; x++) if (free(x, y, w, h)) { fill(x, y, w, h); return { x, y, w, h }; }
  });
  const loose = spots.filter((_, i) => !sizes[ids[i]]), rows = taken.length;
  // Sideways first: a wide picture shows more of itself than a thin one.
  for (let grew = true; grew;) {
    grew = false;
    for (const s of loose) {
      if (free(s.x + s.w, s.y, 1, s.h)) { fill(s.x + s.w, s.y, 1, s.h); s.w++; grew = true; }
      else if (free(s.x - 1, s.y, 1, s.h)) { fill(s.x - 1, s.y, 1, s.h); s.x--; s.w++; grew = true; }
    }
  }
  for (let grew = true; grew;) {
    grew = false;
    for (const s of loose) {
      if (s.y + s.h < rows && free(s.x, s.y + s.h, s.w, 1)) { fill(s.x, s.y + s.h, s.w, 1); s.h++; grew = true; }
      else if (free(s.x, s.y - 1, s.w, 1)) { fill(s.x, s.y - 1, s.w, 1); s.y--; s.h++; grew = true; }
    }
  }
  return spots;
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
