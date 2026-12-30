import { supabase } from './supabase';
import type { Crop } from './crop';
import { readyVideo } from './video';
import { keepVideo } from './videoStore';
import { readCached, writeCached } from './cache';

/** Photos and videos on friends' posts and memories: a private bucket, readable only by people who can see the post (20261222120000). */
const BUCKET = 'post-photos';
/** Photos on reviews of places: others see one only after an admin has passed it (20270115120000). */
export const REVIEW_PHOTOS = 'review-photos';
/** How many can be chosen at once. */
export const PHOTOS_AT_ONCE = 20;
/** The photo each place shows on its cards, picked by an admin from someone's review: public, so a smaller copy (20270116120000). */
export const PLACE_PHOTOS = 'place-photos';
const LONG_SIDE = 1600;
const MAX_BYTES = 2 * 1024 * 1024;

/** A fresh, smaller JPEG, of all of it or the part that was chosen. The original is never sent: phone photos carry the place they were taken. */
export async function smallerPhoto(file: File, crop: Crop = { x: 0, y: 0, w: 1, h: 1 }, longSide = LONG_SIDE, maxBytes = MAX_BYTES): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a photo.');
  try {
    const bitmap = await createImageBitmap(file);
    const w = bitmap.width * crop.w, h = bitmap.height * crop.h, scale = Math.min(1, longSide / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const context = canvas.getContext('2d')!;
    // See-through pictures would turn black as a JPEG.
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, bitmap.width * crop.x, bitmap.height * crop.y, w, h, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    // A very busy picture can still be too big for the bucket: once more, plainer.
    for (const quality of [0.82, 0.6]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= maxBytes) return blob;
    }
  } catch { /* said below */ }
  throw new Error('That photo could not be opened. Try a different one.');
}

const VIDEO_KINDS: Record<string, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
const KIND = (blob: Blob) => VIDEO_KINDS[blob.type.split(';')[0]];
export const isVideo = (name: string) => /\.(mp4|mov|webm)$/.test(name);

/** A photo made smaller, or a short video. Throws what to tell the person. */
export async function readyMedia(file: File): Promise<Blob> {
  return file.type.startsWith('video/') ? readyVideo(file) : smallerPhoto(file);
}

/** A few at a time: twenty at once is too much for a phone connection. Each gets a few tries before it counts as failed. */
const AT_A_TIME = 3, TRIES = 3;
/** Files that arrived when others did not wait this long for Try again, then go. */
const KEPT_MS = 10 * 60_000;
/** Each file keeps its name until all of them are in, so trying again sends only the ones that are missing. */
const under = new WeakMap<Blob, { name: string; bucket: string; there: boolean }>();

async function sendOne(photo: Blob, name: string, bucket: string): Promise<boolean> {
  for (let tried = 0; tried < TRIES; tried++) {
    if (tried) await new Promise((r) => { setTimeout(r, 600 * tried); });
    const error = await supabase.storage.from(bucket).upload(name, photo, { contentType: KIND(photo) ? photo.type.split(';')[0] : 'image/jpeg', upsert: false })
      .then((r) => r.error as { message?: string; statusCode?: string | number } | null, (e: { message?: string }) => e);
    // There already: it had arrived, and only the answer was lost.
    if (!error || /already exists|duplicate/i.test(error.message ?? '')) return true;
    // Too big or the wrong kind will not change by asking again.
    if (['400', '413', '415'].includes(String((error as { statusCode?: string | number }).statusCode))) return false;
  }
  return false;
}

/**
 * Uploads them all to the person's own folder. Returns their names, for the post. `onSent` says how many are in, for the screen (founder,
 * 30 Dec 2026: 18 photos failed three times without a word, because one slow photo threw all of them away). When some can't be sent the rest
 * stay for a while, and calling this again with the same photos sends only what is missing.
 */
export async function uploadPostPhotos(userId: string, photos: Blob[], bucket = BUCKET, onSent?: (sent: number, all: number) => void): Promise<string[]> {
  const files = photos.map((photo) => {
    const before = under.get(photo);
    if (before?.bucket === bucket && before.name.startsWith(`${userId}/`)) return before;
    const file = { name: `${userId}/${crypto.randomUUID()}.${KIND(photo) ?? 'jpg'}`, bucket, there: false };
    under.set(photo, file);
    return file;
  });
  const count = () => files.filter((f) => f.there).length, waiting = photos.map((_, i) => i).filter((i) => !files[i].there);
  let stopped = false;
  onSent?.(count(), files.length);
  await Promise.all(Array.from({ length: AT_A_TIME }, async () => {
    for (let i = waiting.shift(); i !== undefined && !stopped; i = waiting.shift()) {
      files[i].there = await sendOne(photos[i], files[i].name, bucket);
      if (files[i].there) onSent?.(count(), files.length); else stopped = true;
    }
  }));
  const names = files.map((f) => f.name);
  if (count() < files.length) {
    // Nobody came back for them: a leftover can be seen by nobody else, but it takes up space.
    setTimeout(() => { const left = photos.filter((p, i) => files[i].there && under.get(p) === files[i]); left.forEach((p) => under.delete(p)); void removePostPhotos(files.filter((_, i) => left.includes(photos[i])).map((f) => f.name), bucket); }, KEPT_MS);
    throw new Error(count() ? `The photos could not all be sent: ${count()} of ${files.length} are in. Check your connection and try again, and only the rest are sent.` : 'The photos could not be sent. Check your connection and try again.');
  }
  photos.forEach((photo) => under.delete(photo));
  // Mine play at once: they never have to come back down.
  photos.forEach((photo, i) => { if (KIND(photo)) void keepVideo(names[i], photo); });
  return names;
}

/** Copies files of my own, or none: each photo in an album has one to itself. Returns the new names, in the same order. */
export async function copyPostPhotos(userId: string, names: string[]): Promise<string[]> {
  const copies = names.map((name) => `${userId}/${crypto.randomUUID()}.${name.split('.').pop()}`), results: boolean[] = [];
  for (let i = 0; i < names.length && !results.includes(false); i += 4) {
    results.push(...await Promise.all(names.slice(i, i + 4).map((name, n) => supabase.storage.from(BUCKET).copy(name, copies[i + n]).then(({ error }) => !error, () => false))));
  }
  if (results.includes(false)) {
    await removePostPhotos(copies.filter((_, i) => results[i]));
    throw new Error('The photos could not be copied. Check your connection and try again.');
  }
  return copies;
}

// A leftover file can be seen by nobody else, so failures are ignored.
export async function removePostPhotos(names: string[], bucket = BUCKET): Promise<void> {
  if (names.length) await supabase.storage.from(bucket).remove(names).then(() => {}, () => {});
}

const HOUR = 3600;
/** Kept on the phone with the rest of the last copy, so opening the app shows the same pictures without fetching them again. */
const LINKS = 'post-photo-links';
type Links = Record<string, { url: string; until: number }>;

/** Links that work for an hour, in the same order; null for one that can't be shown. */
export async function postPhotoLinks(names: string[], bucket = BUCKET): Promise<(string | null)[]> {
  const now = Date.now();
  let links: Links = readCached<Links>(LINKS) ?? {};
  const fresh = (name: string) => { const link = links[name]; return link && link.until > now ? link.url : null; };
  const missing = names.filter((name) => !fresh(name));
  if (missing.length) {
    const { data, error } = await supabase.storage.from(bucket).createSignedUrls(missing, HOUR);
    if (error) throw error;
    // Read again: another list may have added its own meanwhile. Links that ran out are dropped.
    links = Object.fromEntries(Object.entries(readCached<Links>(LINKS) ?? {}).filter(([, link]) => link.until > now));
    data.forEach(({ signedUrl }, i) => { if (signedUrl) links[missing[i]] = { url: signedUrl, until: now + (HOUR - 300) * 1000 }; });
    writeCached(LINKS, links);
  }
  return names.map(fresh);
}
