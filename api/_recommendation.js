// Shared by the public venue pages and their share images. Files starting with "_" are not deployed as routes.
const productionOrigin = 'https://theunsaved.app';
const stagingOrigin = 'https://theunsaved-git-feature-ai-save-quick-share-date-planner.vercel.app';
const stagingSupabase = 'https://crpkzysdtnoomzimibhe.supabase.co';
const stagingBranch = 'feature/ai-save-quick-share';

export const validId = id => typeof id === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id);

const unavailable = { error: { status: 503, message: 'Venue recommendations are unavailable' } };
const notFound = { error: { status: 404, message: 'Recommendation not found' } };

/** Calls one of the two anonymous read functions. Returns { data, origin, staging } or { error }. */
async function readPublic(fn, id, body = { p_id: id }) {
  if (!validId(id)) return notFound;
  return callPublic(fn, body);
}

async function callPublic(fn, body) {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;
  const staging = url === stagingSupabase;
  if (!url || !key || (process.env.VERCEL_GIT_COMMIT_REF === stagingBranch && !staging)) return unavailable;
  try {
    const response = await fetch(new URL('/rest/v1/rpc/' + fn, url), {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return unavailable;
    return { data: await response.json(), staging, origin: staging ? stagingOrigin : productionOrigin };
  } catch {
    return unavailable;
  }
}

/**
 * Reads a published recommendation. Returns { venue, origin, staging } or { error: { status, message } }.
 * The messages are the ones the page has always used.
 */
export async function loadRecommendation(id) {
  const { data, error, staging, origin } = await readPublic('read_venue_recommendation', id);
  if (error) return { error };
  return data ? { venue: data, staging, origin } : notFound;
}

/** Reads a saved venue's public facts (the /place/ link). Same shape as loadRecommendation. */
export async function loadPlace(id) {
  const { data, error, staging, origin } = await readPublic('get_public_venue', id);
  if (error) return { error };
  const venue = Array.isArray(data) ? data[0] : null;
  return venue ? { venue, staging, origin } : { error: { status: 404, message: 'Venue not found' } };
}

/** The place and post behind a short link's checked code (/p/, open_place_link). Returns { id, post } or { error }. */
export async function openPlaceLink(code) {
  const { data, error } = await callPublic('open_place_link', { p_code: code });
  if (error) return { error };
  const link = Array.isArray(data) ? data[0] : null;
  return validId(link?.venue_id) ? { id: link.venue_id, post: link.post ?? null } : { error: { status: 404, message: 'Venue not found' } };
}

/**
 * Reads a shared event for its link preview (the /e/ link). get_shared_plan
 * answers anonymous readers with only { private: true } for a private event,
 * so a forwarded link never shows a private event's name or photo.
 * Returns { event: { private } | { private: false, plan, time }, staging, origin } or { error }.
 */
export async function loadEvent(id) {
  const { data, error, staging, origin } = await readPublic('get_shared_plan', id, { p_plan_id: id });
  if (error) return { error };
  if (!data) return { error: { status: 404, message: 'Event not found' } };
  if (data.private || !data.plan) return { event: { private: true }, staging, origin };
  const stops = Array.isArray(data.stops) ? data.stops : [];
  // The event's own start; older events only have their first stop's time. Same rules as src/lib/allDay.ts.
  const start = data.plan.start_time ?? stops[0]?.time ?? null;
  const allDay = data.plan.end_time?.startsWith('23:59') && (data.plan.start_time ? [start] : stops.map((s) => s.time)).every((t) => t?.startsWith('00:00'));
  return { event: { private: false, plan: data.plan, time: allDay ? null : start }, staging, origin };
}

/**
 * An event's cover photo is only used when it is in this project's own
 * event-photos bucket (the database checks the same shape), so the server
 * never fetches an address someone typed.
 */
export function eventPhoto(value) {
  const base = process.env.VITE_SUPABASE_URL;
  try {
    const url = new URL(value);
    const own = new URL(base);
    return url.origin === own.origin && !url.username && !url.password &&
      /^\/storage\/v1\/object\/public\/event-photos\/[0-9a-f-]{36}\/[^/]+$/.test(url.pathname) ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * A stored photo is only used when it is on Google's photo server, or in our own bucket of pictures an admin picked. Owners can edit
 * their own venue rows, so any other address could point our server (or a visitor)
 * anywhere.
 */
export function googlePhoto(value) {
  try {
    const url = new URL(value);
    const ours = /^(wfrlkifdlgmlbffumglt|crpkzysdtnoomzimibhe)\.supabase\.co$/.test(url.hostname) &&
      /^\/storage\/v1\/object\/public\/place-photos\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/.test(url.pathname);
    return url.protocol === 'https:' && (ours || /^lh\d\.googleusercontent\.com$/.test(url.hostname)) &&
      !url.username && !url.password && !url.port ? url.href : null;
  } catch {
    return null;
  }
}

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/**
 * The photo itself, ready to draw into the preview card, or null if it can't be used.
 * Google's photo addresses can expire.
 */
export async function loadPhoto(value, check = googlePhoto) {
  const url = check(value);
  if (!url) return null;
  try {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(4000) });
    const type = String(response.headers.get('content-type')).split(';')[0];
    // The card renderer reads JPEG and PNG.
    if (!response.ok || !['image/jpeg', 'image/png'].includes(type)) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    return bytes.length && bytes.length <= MAX_PHOTO_BYTES ? `data:${type};base64,${bytes.toString('base64')}` : null;
  } catch {
    return null;
  }
}

/** The link flags an address Google has not confirmed with ?u=1. It only changes a label. */
export const isUnverified = req => req.query?.u === '1';
