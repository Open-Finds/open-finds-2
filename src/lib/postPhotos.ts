import { supabase } from './supabase';

/** Photos on friends' posts: a private bucket, readable only by people who can see the post (20261222120000). */
const BUCKET = 'post-photos';
export const MAX_POST_PHOTOS = 8;
const LONG_SIDE = 1600;
const MAX_BYTES = 2 * 1024 * 1024;

/** A fresh, smaller JPEG. The original is never sent: phone photos carry the place they were taken. */
export async function smallerPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a photo.');
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d')!;
    // See-through pictures would turn black as a JPEG.
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    // A very busy picture can still be too big for the bucket: once more, plainer.
    for (const quality of [0.82, 0.6]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= MAX_BYTES) return blob;
    }
  } catch { /* said below */ }
  throw new Error('That photo could not be opened. Try a different one.');
}

/** Uploads them all to the person's own folder, or none. Returns their names, for the post. */
export async function uploadPostPhotos(userId: string, photos: Blob[]): Promise<string[]> {
  const names = photos.map(() => `${userId}/${crypto.randomUUID()}.jpg`);
  const results = await Promise.all(photos.map((photo, i) => supabase.storage.from(BUCKET)
    .upload(names[i], photo, { contentType: 'image/jpeg', upsert: false }).then(({ error }) => !error, () => false)));
  if (results.includes(false)) {
    await removePostPhotos(names.filter((_, i) => results[i]));
    throw new Error('The photos could not be sent. Check your connection and try again.');
  }
  return names;
}

// A leftover file can be seen by nobody else, so failures are ignored.
export async function removePostPhotos(names: string[]): Promise<void> {
  if (names.length) await supabase.storage.from(BUCKET).remove(names).then(() => {}, () => {});
}

const HOUR = 3600;
const links = new Map<string, { url: string; until: number }>();

/** Links that work for an hour, in the same order; null for one that can't be shown. */
export async function postPhotoLinks(names: string[]): Promise<(string | null)[]> {
  const fresh = (name: string) => { const link = links.get(name); return link && link.until > Date.now() ? link.url : null; };
  const missing = names.filter((name) => !fresh(name));
  if (missing.length) {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(missing, HOUR);
    if (error) throw error;
    data.forEach(({ signedUrl }, i) => { if (signedUrl) links.set(missing[i], { url: signedUrl, until: Date.now() + (HOUR - 300) * 1000 }); });
  }
  return names.map(fresh);
}
