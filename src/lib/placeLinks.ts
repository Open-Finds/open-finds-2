import { supabase } from './supabase';
import { placeCode, placePath, publicPostLink, shortPlacePath } from './publicRecommendation.js';

/** How long Share waits for a short link before it sends the long one. */
const WAIT_MS = 2500;
const inTime = <T,>(work: PromiseLike<T>): Promise<T | null> => Promise.race([
  Promise.resolve(work).catch(() => null), new Promise<null>((done) => { setTimeout(() => done(null), WAIT_MS); })]);

/**
 * The path that is sent for a shared venue: short and readable (/p/pho-vien-x7k2m), with the post it was found on kept behind
 * the code. The long one (/place/<id>?post=…) if that can't be made in time: sharing never fails or waits for it.
 */
export async function sharedPlacePath(place: { id: string; name: string }, post?: string | null): Promise<string> {
  try {
    const made = await inTime(supabase.rpc('short_place_link', { p_venue: place.id, p_post: publicPostLink(post) }));
    const code = placeCode(made?.data);
    if (code) return shortPlacePath(place.name, code);
  } catch { /* the long link still works */ }
  return placePath(place.id, post);
}

/** Google's own id for a shared venue, for links that open it on Google Maps. Null when it isn't known. */
export async function googlePlaceId(venueId: string): Promise<string | null> {
  try {
    const { data } = await supabase.rpc('google_place_id_of', { p_venue: venueId });
    return typeof data === 'string' && /^[A-Za-z0-9_-]{10,300}$/.test(data) ? data : null;
  } catch { return null; }
}
