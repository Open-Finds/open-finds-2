import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';

const BUCKET = 'profile-photos';
const SIDE = 512;

/**
 * The person's picture: the one they chose in the app, or else their Google one.
 * Their own is kept as `profile_photo`, because signing in with Google writes over `avatar_url`.
 */
export function profilePhotoUrl(user: Pick<User, 'user_metadata'> | null | undefined): string | null {
  const meta = user?.user_metadata ?? {};
  return [meta.profile_photo, meta.avatar_url, meta.picture].find(url => typeof url === 'string' && /^https:\/\//i.test(url)) ?? null;
}

/**
 * The middle square of the photo, small, as a fresh JPEG. The original is never sent: phone photos carry the place
 * they were taken, and this picture's web address is public.
 */
async function squarePhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a photo.');
  try {
    const bitmap = await createImageBitmap(file);
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIDE;
    const context = canvas.getContext('2d')!;
    // See-through pictures would turn black as a JPEG.
    context.fillStyle = 'white';
    context.fillRect(0, 0, SIDE, SIDE);
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIDE, SIDE);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (blob) return blob;
  } catch { /* said below */ }
  throw new Error('That photo could not be opened. Try a different one.');
}

/** Uploads the photo to the person's own folder (the storage rules check) and makes it their picture everywhere. */
export async function setProfilePhoto(user: User, file: File): Promise<void> {
  const blob = await squarePhoto(file);
  const path = `${user.id}/${crypto.randomUUID()}.jpg`;
  const failed = 'The photo could not be saved. Please try again.';
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw new Error(failed);
  const { error: notSaved } = await supabase.auth.updateUser({ data: { profile_photo: supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl } });
  if (notSaved) { await removeStored(path); throw new Error(failed); }
  await removeStored(storedPath(user));
}

/** Back to their Google picture, or their initial. */
export async function clearProfilePhoto(user: User): Promise<void> {
  const { error } = await supabase.auth.updateUser({ data: { profile_photo: null } });
  if (error) throw new Error('The photo could not be removed. Please try again.');
  await removeStored(storedPath(user));
}

const storedPath = (user: User) => String(user.user_metadata?.profile_photo ?? '').split(`/object/public/${BUCKET}/`)[1];

// A leftover file is harmless, so failures are ignored.
async function removeStored(path?: string) {
  if (path) await supabase.storage.from(BUCKET).remove([path]).then(() => {}, () => {});
}
