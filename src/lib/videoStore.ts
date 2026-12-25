import { cacheOwner, readCached, VIDEO_CACHE, writeCached } from './cache';

/**
 * Videos kept on this phone, so one that was opened, sent, or in an album just looked at plays at once (founder,
 * 25 Dec 2026). Kept by name: the link to a video is a new one every hour. Emptied on signing out, with the rest of the cache.
 */
const SIZES = 'video-sizes', ROOM = 250 * 1024 * 1024;
/** How many of an album's videos are fetched before anyone asks for them. */
const AHEAD = 12;
type Sizes = [name: string, bytes: number][];
const at = (name: string) => `https://kept.videos/${encodeURIComponent(name)}`;
const open = async () => (typeof caches === 'undefined' ? null : caches.open(VIDEO_CACHE));

/** Newest last. The ones not watched for the longest make room. */
export function makeRoom(sizes: Sizes, room = ROOM): { keep: Sizes; drop: string[] } {
  let left = room;
  const keep: Sizes = [], drop: string[] = [];
  for (const one of [...sizes].reverse()) if (drop.length === 0 && one[1] <= left) { keep.unshift(one); left -= one[1]; } else drop.push(one[0]);
  return { keep, drop };
}

async function read(name: string): Promise<Blob | null> {
  try {
    const found = await (await open())?.match(at(name));
    if (!found) return null;
    const sizes = readCached<Sizes>(SIZES) ?? [], mine = sizes.find(([n]) => n === name);
    if (mine) writeCached(SIZES, [...sizes.filter((s) => s !== mine), mine]);
    return await found.blob();
  } catch { return null; }
}

/** Never throws: a phone without room just loads it again next time. */
export async function keepVideo(name: string, blob: Blob): Promise<void> {
  if (blob.size > ROOM / 2) return;
  try {
    const store = await open();
    if (!store) return;
    await store.put(at(name), new Response(blob, { headers: { 'content-type': blob.type } }));
    const { keep, drop } = makeRoom([...(readCached<Sizes>(SIZES) ?? []).filter(([n]) => n !== name), [name, blob.size]]);
    writeCached(SIZES, keep);
    await Promise.all(drop.map((n) => store.delete(at(n))));
  } catch { /* no room, or not allowed */ }
}

const loading = new Map<string, { video: Promise<Blob>; stop: () => void }>();
/** The whole video: from this phone, or fetched once however many ask, and then kept. */
export function wholeVideo(name: string, url: string): Promise<Blob> {
  const before = loading.get(name);
  if (before) return before.video;
  const stop = new AbortController(), who = cacheOwner();
  const video = (async () => {
    const kept = await read(name);
    if (kept) return kept;
    const answer = await fetch(url, { signal: stop.signal });
    if (!answer.ok) throw new Error('not there');
    const blob = await answer.blob();
    // Not after signing out meanwhile.
    if (who === cacheOwner()) void keepVideo(name, blob);
    return blob;
  })().finally(() => { loading.delete(name); });
  loading.set(name, { video, stop: () => stop.abort() });
  return video;
}
/** It plays from its link now: two downloads of the same video would slow each other down. */
export const stopLoading = (name: string) => loading.get(name)?.stop();

/** Fetches an album's videos quietly, one at a time. Returns how to stop. Not when the phone is saving data. */
export function fetchAhead(videos: { name: string; url: string }[]): () => void {
  let live = true;
  if (typeof caches === 'undefined' || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return () => {};
  void (async () => {
    for (const { name, url } of videos.slice(0, AHEAD)) {
      if (!live) return;
      try { if (!await (await open())!.match(at(name))) await wholeVideo(name, url); } catch { /* it loads when it is opened */ }
    }
  })();
  return () => { live = false; };
}
