import { REVIEW_PHOTOS, removePostPhotos, uploadPostPhotos } from './postPhotos';
import { supabase } from './supabase';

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
export const reportReview = (id: string) => call<void>('report_place_review', { p_review_id: id });
/** Everything this person wrote, or comes to write, goes out of my sight. */
export const setReviewerBlocked = (reviewId: string, blocked: boolean) => call<void>('set_reviewer_blocked', { p_review_id: reviewId, p_blocked: blocked });

/** Mine, new or changed. `kept` are photos it already had; `was` are all of those, so the ones left out are deleted. */
export async function saveReview(id: string, { stars, body, kept, fresh, was }: { stars: number; body: string; kept: string[]; fresh: Blob[]; was: string[] }): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in first');
  const sent = await uploadPostPhotos(session.user.id, fresh, REVIEW_PHOTOS);
  try { await call('save_place_review', { p_id: id, p_stars: stars, p_body: body, p_photos: [...kept, ...sent] }); }
  catch (e) { void removePostPhotos(sent, REVIEW_PHOTOS); throw e; }
  void removePostPhotos(was.filter((name) => !kept.includes(name)), REVIEW_PHOTOS);
}
export async function deleteReview(id: string): Promise<void> {
  void removePostPhotos(await call<string[] | null>('delete_place_review', { p_review_id: id }) ?? [], REVIEW_PHOTOS);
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
export type ReviewToCheck = { id: string; place: string; by_name: string; stars: number; body: string; photos: string[]; waiting: string[]; reports: number; created_at: string };
export const fetchReviewsToCheck = async () => await call<ReviewToCheck[] | null>('reviews_to_check', {}) ?? [];
export const settleReviewPhoto = (id: string, photo: string, ok: boolean) => call<void>('settle_review_photo', { p_review_id: id, p_photo: photo, p_ok: ok });
export const settleReviewReport = (id: string, remove: boolean) => call<void>('settle_review_report', { p_review_id: id, p_remove: remove });
