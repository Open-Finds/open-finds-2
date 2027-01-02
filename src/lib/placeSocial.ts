import { PLACE_PHOTOS, REVIEW_PHOTOS, removePostPhotos, smallerPhoto, uploadPostPhotos } from './postPhotos';
import { supabase } from './supabase';
import type { Category } from './taxonomy';

/** Likes and reviews on places (founder, 27 Dec 2026). Every place here is a shared venue; a save's own id works too, the database finds its venue. */
export type PlaceSocial = { place_id: string; likes: number; liked: boolean; reviews: number; stars: number | null };
export type PlaceReview = {
  id: string; /** First name only. */ by_name: string; is_own: boolean; stars: number; body: string; photos: string[];
  /** How many of my photos nobody else sees yet. */ waiting: number; created_at: string; edited: boolean;
};
export const REVIEW_MAX = 500;
export const REVIEW_PHOTOS_EACH = 3;

const isId = (id: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as T;
}

/** Null: a place Google has not confirmed, which has no likes or reviews. Works signed out. */
export async function fetchPlaceSocial(id: string): Promise<PlaceSocial | null> {
  return isId(id) ? (await call<PlaceSocial[] | null>('place_social', { p_id: id }))?.[0] ?? null : null;
}
export const fetchPlaceReviews = async (id: string) => await call<PlaceReview[] | null>('place_review_list', { p_id: id }) ?? [];
export const setPlaceLiked = (id: string, liked: boolean) => call<void>('set_place_liked', { p_id: id, p_liked: liked });
/** "Not for me": it never comes back in For you. */
export const setPlaceHidden = (id: string, hidden: boolean) => call<void>('set_place_hidden', { p_id: id, p_hidden: hidden });
/** What can be wrong with a place, from its "…". */
export type PlaceProblem = 'kind' | 'closed' | 'details' | 'not_a_place';
/** It leaves my own feed at once; an admin decides for everyone. */
export const reportPlace = (id: string, reason: PlaceProblem) => call<void>('report_place', { p_id: id, p_reason: reason });
export const reportReview = (id: string) => call<void>('report_place_review', { p_review_id: id });
/** Everything this person wrote, or comes to write, goes out of my sight. */
export const setReviewerBlocked = (reviewId: string, blocked: boolean) => call<void>('set_reviewer_blocked', { p_review_id: reviewId, p_blocked: blocked });

/**
 * Files nobody uses any more, of my own photos (or any, for an admin). A leftover costs next to nothing, so a failure waits for the next time.
 */
async function tidyPlacePictures(): Promise<void> {
  try { await removePostPhotos(await call<string[] | null>('place_pictures_to_delete', {}) ?? [], PLACE_PHOTOS); } catch { /* next time */ }
}

/** Mine, new or changed. The form says a photo may become the place's picture (`p_shared`): keep that line. `kept` are photos it already had; `was` are all of those, so the ones left out are deleted. */
export async function saveReview(id: string, { stars, body, kept, fresh, was }: { stars: number; body: string; kept: string[]; fresh: Blob[]; was: string[] }): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in first');
  const sent = await uploadPostPhotos(session.user.id, fresh, REVIEW_PHOTOS);
  try { await call('save_place_review', { p_id: id, p_stars: stars, p_body: body, p_photos: [...kept, ...sent], p_shared: true }); }
  catch (e) { void removePostPhotos(sent, REVIEW_PHOTOS); throw e; }
  const gone = was.filter((name) => !kept.includes(name));
  if (gone.length) { void removePostPhotos(gone, REVIEW_PHOTOS); void tidyPlacePictures(); }
}
export async function deleteReview(id: string): Promise<void> {
  const gone = await call<string[] | null>('delete_place_review', { p_review_id: id }) ?? [];
  if (gone.length) { void removePostPhotos(gone, REVIEW_PHOTOS); void tidyPlacePictures(); }
}

/** Kinds of place and food they never want in For you. */
export async function fetchAvoid(): Promise<string[]> {
  const { data, error } = await supabase.from('feed_tastes').select('avoid').maybeSingle();
  if (error) throw error;
  return (data as { avoid: string[] } | null)?.avoid ?? [];
}
export async function saveAvoid(userId: string, avoid: string[]): Promise<void> {
  const { error } = await supabase.from('feed_tastes').upsert({ user_id: userId, avoid }, { onConflict: 'user_id' });
  if (error) throw error;
}

/** Admins only (the database enforces it): reported reviews, and photos nobody has looked at yet. */
export type ReviewToCheck = { id: string; place: string; by_name: string; stars: number; body: string; photos: string[]; waiting: string[]; reports: number; created_at: string;
  place_id: string; /** The photos that may become the place's picture: their owner was told. */ shared: string[] };
export const fetchReviewsToCheck = async () => await call<ReviewToCheck[] | null>('reviews_to_check', {}) ?? [];
export const settleReviewPhoto = async (id: string, photo: string, ok: boolean) => { await call<void>('settle_review_photo', { p_review_id: id, p_photo: photo, p_ok: ok }); if (!ok) void tidyPlacePictures(); };
export const settleReviewReport = async (id: string, remove: boolean) => { await call<void>('settle_review_report', { p_review_id: id, p_remove: remove }); if (remove) void tidyPlacePictures(); };

/** Admins: places somebody says are wrong. */
export type PlaceToCheck = { place_id: string; name: string; address: string; category: Category; reasons: PlaceProblem[]; reports: number; savers: number; created_at: string };
export const fetchPlacesToCheck = async () => await call<PlaceToCheck[] | null>('places_to_check', {}) ?? [];
/** Not kept: out of Discover for everyone. Nobody loses their save. A kind set here is never changed by Google again. */
export const settlePlace = (id: string, keep: boolean, category?: Category) => call<void>('settle_place', { p_id: id, p_keep: keep, p_category: category ?? null });

/** Admins: the passed photos a place's picture can be picked from. `used`: it is the picture now. */
export type PlacePicture = { place_id: string; place: string; review_id: string; photo: string; by_name: string; used: boolean };
export async function fetchPlacePictures(): Promise<PlacePicture[]> {
  void tidyPlacePictures();
  return await call<PlacePicture[] | null>('place_pictures', {}) ?? [];
}
/** On cards it is small, and it is sent again and again: about a tenth of the size of the review's own. */
const PICTURE_SIDE = 1000, PICTURE_BYTES = 1024 * 1024;
/** From now on the place shows this photo everywhere, and Google is not asked for one. Passes the photo too. */
export async function usePicture({ place_id, review_id, photo }: Pick<PlacePicture, 'place_id' | 'review_id' | 'photo'>): Promise<void> {
  const { data, error } = await supabase.storage.from(REVIEW_PHOTOS).download(photo);
  if (error || !data) throw error ?? new Error('No photo');
  const small = await smallerPhoto(new File([data], 'photo.jpg', { type: 'image/jpeg' }), undefined, PICTURE_SIDE, PICTURE_BYTES);
  const files = supabase.storage.from(PLACE_PHOTOS), file = `${place_id}/${crypto.randomUUID()}.jpg`;
  // Its name is never used again, so phones may keep it for a month.
  const sent = await files.upload(file, small, { contentType: 'image/jpeg', upsert: false, cacheControl: '2592000' });
  if (sent.error) throw sent.error;
  try { await call('set_place_picture', { p_review_id: review_id, p_photo: photo, p_url: files.getPublicUrl(file).data.publicUrl }); }
  catch (e) { void removePostPhotos([file], PLACE_PHOTOS); throw e; }
  void tidyPlacePictures();
}
/** Back to Google's photo. */
export async function clearPicture(placeId: string): Promise<void> { await call('clear_place_picture', { p_place_id: placeId }); void tidyPlacePictures(); }
