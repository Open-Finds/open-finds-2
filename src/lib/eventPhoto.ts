import { supabase, updatePlan, type Plan } from './supabase';

const BUCKET = 'event-photos';
const MAX_SIDE = 1600;

/** Phone photos are large: shrink to at most 1600px and re-encode as JPEG before upload. */
export async function shrinkPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a photo.');
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    if (blob) return blob;
  } catch { /* fall back to the original file */ }
  if (file.size > 5 * 1024 * 1024) throw new Error('That photo is too big. Choose one under 5 MB.');
  return file;
}

/** Uploads a new event photo (host or co-host; the storage rules check) and sets it as the cover. */
export async function setEventPhoto(plan: Plan, file: File): Promise<Plan> {
  const blob = await shrinkPhoto(file);
  const path = `${plan.id}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
  if (error) throw new Error('The photo could not be uploaded. Please try again.');
  const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  const saved = await updatePlan(plan.id, { cover_url: url });
  await removeStoredPhoto(plan.cover_url);
  return saved;
}

/** Back to the default picture. */
export async function clearEventPhoto(plan: Plan): Promise<Plan> {
  const saved = await updatePlan(plan.id, { cover_url: null });
  await removeStoredPhoto(plan.cover_url);
  return saved;
}

// Tidy the old file away; a leftover file is harmless, so failures are ignored.
async function removeStoredPhoto(url?: string | null) {
  const path = url?.split(`/object/public/${BUCKET}/`)[1];
  if (path) await supabase.storage.from(BUCKET).remove([path]).then(() => {}, () => {});
}
