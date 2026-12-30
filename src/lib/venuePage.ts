import { shareRecommendationOrigin } from './shareOrigin';
import { sharedPlacePath } from './placeLinks';
import { openSharedVenue } from './supabase';
import { placePath, recommendationPath, stagingSupabase } from './publicRecommendation.js';

/** Small readers for the venue page. */

/** Shown wherever a venue's address has not been matched on Google Maps (founder wording, 2 Dec 2026). */
export const UNCHECKED_ADDRESS_NOTICE = 'Address not checked yet. Confirm it before you go.';
/** The same warning on the person's own saved venue (founder wording, 2 Dec 2026). */
export const OWN_UNCHECKED_ADDRESS_NOTICE = 'Verify before you go!';

/** A saved venue gets coordinates only from a Google match, so no coordinates means nobody has checked the address. */
export const addressUnchecked = (venue: { lat?: number | null; lon?: number | null }) => venue.lat == null || venue.lon == null;

/** "12 Liverpool Rd, Ashfield NSW 2131, Australia" → "Ashfield, NSW". */
export function suburbOf(address: string): string {
  const parts = address.split(',').map((p) => p.trim()).filter((p) => p && !/^australia$/i.test(p));
  const withState = [...parts].reverse().find((p) => /\b(NSW|VIC|QLD|SA|WA|TAS|ACT|NT)\b/.test(p));
  if (withState) {
    const m = withState.replace(/\s*\d{4}\s*$/, '').match(/^(.*?)\s+(NSW|VIC|QLD|SA|WA|TAS|ACT|NT)$/);
    if (m && m[1] && !/^\d/.test(m[1])) return `${m[1]}, ${m[2]}`;
  }
  return parts.length > 1 ? parts[parts.length - 1].replace(/\s*\d{4}\s*$/, '') : address;
}

/** Where a saved link came from, for "Originally spotted on …". */
export function sourceOf(url: string): { name: string; video: boolean } {
  const host = (() => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } })();
  if (/instagram\.com$/.test(host)) return { name: 'Instagram', video: true };
  if (/tiktok\.com$/.test(host)) return { name: 'TikTok', video: true };
  if (/youtube\.com$|youtu\.be$/.test(host)) return { name: 'YouTube', video: true };
  if (/facebook\.com$|fb\.watch$/.test(host)) return { name: 'Facebook', video: true };
  if (/google\.[a-z.]+$|goo\.gl$/.test(host) && /maps|goo\.gl/.test(url)) return { name: 'Google Maps', video: false };
  return { name: host || 'the web', video: false };
}

/**
 * The address anyone can open to see a venue's page, signed in or not. The
 * Android app's own address (https://localhost) means nothing to anyone else,
 * so the public website's address is used when one is set (the same one Quick
 * Share links use). /place/ is answered by api/place.js, which gives chat apps
 * a preview (a "#" link can't have one) and then opens /#/place/ in the app.
 */
export const venuePageUrl = (id: string, post?: string | null) => (shareRecommendationOrigin() ?? window.location.origin) + placePath(id, post);

/**
 * What Share sends for a venue: the shared venue's own page when Google confirmed it, so every share of a place is one
 * page that outlives anyone's save. Otherwise (unconfirmed, or that page can't be opened) this save's own page, as before.
 */
export async function venueShareUrl(venue: { id: string; venue_id?: string | null; link?: string | null }): Promise<string> {
  const shared = await openSharedVenue(venue.venue_id);
  return shared ? (shareRecommendationOrigin() ?? window.location.origin) + await sharedPlacePath(shared, venue.link) : venuePageUrl(venue.id);
}

/** A Quick Share link again, for passing on from its own page. */
export const quickShareUrl = (id: string, unverified = false) => (shareRecommendationOrigin() ?? window.location.origin)
  + recommendationPath(id, import.meta.env.VITE_SUPABASE_URL === stagingSupabase) + (unverified ? '?u=1' : '');
