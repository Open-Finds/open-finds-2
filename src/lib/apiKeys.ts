import { inAttempt } from './inAttempt';
import { edgeAuthHeaders } from './edgeAuth';
import { ProviderUnavailableError, asProviderError, providerFailure } from './providerErrors';
import type { VenueType } from './supabase';
import { CATEGORIES, type Category } from './taxonomy';

/** The starting point typed in couldn't be found. The message is for the user. */
export class LocationNotFoundError extends Error {
  constructor(place: string) {
    super(`We couldn't find "${place}". Try a suburb, a postcode like 2000, or a full address.`);
    this.name = 'LocationNotFoundError';
  }
}
export type VenueDistance = {
  venueKey: string;
  durationSeconds: number | null;
  durationText: string | null;
  error?: boolean;
  lat?: number | null;
  lon?: number | null;
};

export type DestinationInput = string | {
  address: string;
  lat?: number | null;
  lon?: number | null;
};

export type TravelMode = 'driving' | 'walking' | 'transit';
export type OriginInput = string | { lat: number; lon: number };

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;

// Fetches driving times from one origin to multiple destinations via the
// deployed travel-times edge function. The origin can be a street address
// (geocoded server-side) or a {lat, lon} pair (e.g. from device GPS, which
// skips geocoding entirely). Destinations can also include pre-stored
// lat/lon coordinates so the edge function can skip geocoding them.
//
// Returns null when travel times can't be had, and throws
// LocationNotFoundError when the typed origin isn't a place, so the screen
// can say that rather than "nothing within 30 min".
export async function fetchDistanceMatrix(
  origin: OriginInput,
  destinations: DestinationInput[],
  mode: TravelMode = 'driving',
  originIsVenue = false
): Promise<VenueDistance[] | null> {
  const hasOrigin =
    typeof origin === "string"
      ? origin.trim().length > 0
      : origin.lat != null && origin.lon != null;
  if (!hasOrigin || destinations.length === 0) return null;

  const result = await requestTravelTimes(origin, destinations, mode, originIsVenue);
  if (result === 'origin-not-found') {
    throw new LocationNotFoundError(typeof origin === 'string' ? origin.trim() : 'your location');
  }
  return result;
}

async function requestTravelTimes(
  origin: OriginInput,
  destinations: DestinationInput[],
  mode: TravelMode = 'driving',
  originIsVenue = false
): Promise<VenueDistance[] | null | 'origin-not-found'> {
  try {
    const apiUrl = `${SUPABASE_URL}/functions/v1/travel-times`;
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: await edgeAuthHeaders(),
      body: JSON.stringify({ origin, destinations, mode, originIsVenue }),
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      console.warn('[travel-times] edge function HTTP error', { status: res.status });
      return null;
    }

    const data = await res.json();
    if (data?.error) {
      console.warn('[travel-times] edge function returned error', { error: data.error });
      return null;
    }
    if (data?.originError === 'not_found') return 'origin-not-found';

    // Older deployments only calculate driving; never mislabel those estimates.
    if (data?.mode !== mode && (mode !== 'driving' || data?.mode != null)) return null;
    if (originIsVenue && data?.verifiedOrigin !== true) return null;
    const distances = data?.distances;
    if (!Array.isArray(distances)) {
      console.warn('[travel-times] unexpected response shape', { data });
      return null;
    }

    return distances.map((d: Omit<VenueDistance, 'venueKey'>, i: number) => {
      const input = destinations[i];
      const known = typeof input === 'object' && typeof input.lat === 'number' && Number.isFinite(input.lat) && Math.abs(input.lat) <= 90 && typeof input.lon === 'number' && Number.isFinite(input.lon) && Math.abs(input.lon) <= 180;
      if (!known && data?.verifiedCoordinates !== true) return { venueKey: '', durationSeconds: null, durationText: null, error: true };
      return ({
      venueKey: '',
      durationSeconds: typeof d.durationSeconds === 'number' && Number.isFinite(d.durationSeconds) && d.durationSeconds >= 0 ? d.durationSeconds : null,
      durationText: d.durationText ?? null,
      error: d.error ?? false,
      lat: d.lat ?? null,
      lon: d.lon ?? null,
    }); });
  } catch (err) {
    console.warn('[travel-times] fetch failed', { origin, error: err });
    return null;
  }
}

export type ResolvedPlace = {
  name: string | null;
  address: string | null;
  lat: number | null;
  lon: number | null;
  /** From Google's place types, when Google knows them. */
  type: VenueType | null;
  /** 'review': a link to a Google review, which names no place. */
  hint?: 'review';
};

const GOOGLE_DOMAIN = /^(?:[a-z0-9-]+\.)*google\.(?:com|co)(?:\.[a-z]{2})?$|^(?:[a-z0-9-]+\.)*google\.[a-z]{2,3}$/;

/**
 * Any link the Google Maps app, the Maps website or Google search shares for
 * a place: maps.app.goo.gl/…, goo.gl/maps/…, g.co/kgs/…, share.google/…
 * (Google's newer Share button), a place's search result (…/search?kgmid=),
 * and google.com/maps on any country domain (google.com.au/maps/…). Kept in
 * step with the resolve-place edge function.
 */
export function isGoogleMapsLink(url: string): boolean {
  const raw = url.trim();
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    const host = u.hostname.toLowerCase();
    if (host === 'maps.app.goo.gl' || host === 'share.google') return true;
    if (host === 'goo.gl') return u.pathname.startsWith('/maps');
    if (host === 'g.co') return u.pathname.startsWith('/kgs');
    if (!GOOGLE_DOMAIN.test(host)) return false;
    if (u.pathname === '/search' && u.searchParams.has('kgmid')) return true;
    return host.startsWith('maps.') || u.pathname.startsWith('/maps');
  } catch {
    return false;
  }
}

export async function resolveGoogleMapsLink(url: string, attemptId?: string): Promise<ResolvedPlace | null> {
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/resolve-place`, {
      method: 'POST',
      headers: await edgeAuthHeaders(),
      body: JSON.stringify({ url, ...(attemptId ? { attempt_id: attemptId } : {}) }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.error) return null;
    if (data.hint === 'review') return { name: null, address: null, lat: null, lon: null, type: null, hint: 'review' };
    if (!data.name && !data.address && data.lat == null) return null;
    const types: VenueType[] = ['food', 'bar', 'dessert', 'activity'];
    return {
      name: data.name ?? null,
      address: typeof data.address === 'string' ? tidyAddress(data.address) : null,
      lat: data.lat ?? null,
      lon: data.lon ?? null,
      type: types.includes(data.type) ? data.type : null,
    };
  } catch {
    return null;
  }
}

const AU_ADDRESS = /\b(NSW|VIC|QLD|SA|WA|TAS|ACT|NT)\b|\bAustralia\b/i;

/** "28 Princes Hwy, Kogarah NSW 2217" yes; "1-1-3, Chuo City, Tokyo" no. */
export function isAustralianAddress(address: string): boolean {
  return AU_ADDRESS.test(address);
}

/** One comma part with its postcode (2133, 150-0013, 〒150-0013, 90210) taken off. */
function withoutPostcode(part: string): string {
  return part.replace(/〒?\s*\d{3}-\d{4}/g, '').replace(/\b\d{4,5}(-\d{4})?\s*$/, '').trim();
}

/**
 * A real address has a street number; "Croydon Park NSW 2133" or
 * "Nakameguro, Meguro City, Tokyo 153-0061" is only an area. Postcodes don't count.
 */
export function hasStreetNumber(address: string): boolean {
  return address.split(',').some((part) => /\d/.test(withoutPostcode(part)));
}

/** The area part of an address: "1-1-1, Asakusa, Taito City, Tokyo" → "Asakusa, Taito City, Tokyo". */
export function areaOf(address: string): string {
  return address.split(',').map((p) => p.trim()).filter((p) => p && !/\d/.test(withoutPostcode(p))).join(', ');
}

/**
 * Google writes some Japanese addresses big-to-small with full-width digits,
 * even in English: "Japan, 〒150-0013 Tokyo, Shibuya, Ebisu, 1-chōme−6−６ Saito
 * Bldg., １階". This turns them round to "Level 1, 1-chōme-6-6 Saito Bldg.,
 * Ebisu, Shibuya, Tokyo 150-0013, Japan". Anything else comes back as it was.
 */
export function tidyAddress(address: string): string {
  const ascii = address
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[−－]/g, '-')
    .replace(/(^|[\s,])(\d+)階/g, '$1Level $2');
  const m = ascii.match(/^Japan,\s*〒\s*(\d{3}-\d{4})\s*([^,]+),\s*(.+)$/);
  if (!m) return ascii === address ? address : ascii;
  const [, postcode, prefecture, rest] = m;
  const parts = rest.split(',').map((p) => p.trim()).filter(Boolean);
  return [...parts.reverse(), `${prefecture.trim()} ${postcode}`, 'Japan'].join(', ');
}

// Matches that are a place, not a venue: the AI's area words can pull the
// search to the park or neighbourhood a café sits beside.
const AREA_TYPES = new Set([
  'park', 'locality', 'sublocality', 'neighborhood', 'political', 'colloquial_area', 'country',
  'administrative_area_level_1', 'administrative_area_level_2', 'postal_code', 'route', 'natural_feature',
  'transit_station', 'train_station', 'airport',
]);
const GENERIC_WORDS = new Set(['city', 'ward', 'district', 'prefecture', 'street', 'road', 'shop', 'level', 'floor', 'building']);

/**
 * A venue's real address, looked up on Google by its name and city. The AI
 * finds venue names well in any language but can't always find addresses
 * (it invented "1-1-1, Asakusa" for a Tokyo café), so names are checked here.
 *
 * Searched with the name and only the city, not the AI's neighbourhood, and a
 * match has to be a business in the same area, so another branch, or the
 * park next door, isn't picked. Null when nothing fits; the caller keeps what
 * it had.
 */
export async function findVenueAddress(
  name: string,
  aiAddress: string,
): Promise<{ address: string; lat: number; lon: number } | null> {
  const australian = isAustralianAddress(aiAddress);
  const area = areaOf(aiAddress).split(',').map((p) => p.trim()).filter(Boolean);
  // Australia: the suburb part ("Croydon Park NSW 2133"). Elsewhere: the city
  // and the level above it ("Shibuya City, Tokyo"), without the postcode,
  // which the AI gets wrong abroad and which then pulls the search off course.
  const tail = (australian ? area.slice(-1) : area.slice(-2).map(withoutPostcode).filter(Boolean)).join(', ');
  // "茶亭 羽當 (Chatei Hatou)": Google knows the name as written.
  const cleanName = name.replace(/[（(][^)）]*[)）]/g, '').trim() || name;
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/geocode`, {
      method: 'POST',
      headers: await edgeAuthHeaders(),
      body: JSON.stringify({ address: tail ? `${cleanName}, ${tail}` : cleanName }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const found = typeof data?.address === 'string' ? tidyAddress(data.address) : '';
    if (data?.lat == null || data?.lon == null || !hasStreetNumber(found)) return null;
    const types: string[] = Array.isArray(data.types) ? data.types : [];
    const namedLikeAPlace = /\b(park|garden|gardens|beach)\b/i.test(cleanName);
    if (types.some((t) => AREA_TYPES.has(t)) && !(namedLikeAPlace && types.includes('park'))) return null;

    const lower = found.toLowerCase();
    let sameArea: boolean;
    if (australian) {
      const suburb = area[area.length - 1] ?? '';
      const postcode = aiAddress.match(/\b\d{4}\b/)?.[0];
      const suburbName = suburb.replace(/\b(NSW|VIC|QLD|SA|WA|TAS|ACT|NT)\b|\b\d{4}\b/gi, '').trim().toLowerCase();
      sameArea = postcode ? found.includes(postcode) : !!suburbName && lower.includes(suburbName);
    } else {
      const words = tail.toLowerCase().split(/[^a-z\u00c0-\u024f]+/).filter((w) => w.length >= 4 && !GENERIC_WORDS.has(w));
      sameArea = words.length === 0 || words.some((w) => lower.includes(w));
    }
    if (!sameArea) return null;
    return { address: found.replace(/,\s*Australia$/i, ''), lat: data.lat, lon: data.lon };
  } catch {
    return null;
  }
}

/**
 * A Google place the user can choose from. Chosen by the user, so it is not verified by the app.
 * `venueToken` is resolve-place's signed note of Google's details, used to link the save to the shared venue.
 */
export type GooglePlaceChoice = { name: string; address: string; lat: number; lon: number; type?: VenueType | null; venueToken?: string };

export type VerifiedPlace = { name: string; address: string; lat: number; lon: number; type?: VenueType | null; venueToken?: string };

/**
 * A name+address check: `match` only when Google confirmed exactly one place.
 * Otherwise `reason` says whether several places fit ('ambiguous') or none did
 * ('no_match'), and `candidates` are the Google places the user can choose from.
 */
export type VerifyResult = {
  match: VerifiedPlace | null;
  reason?: 'ambiguous' | 'no_match';
  candidates: GooglePlaceChoice[];
  /** The choices are only Google's closest results; nothing resembles the venue name. */
  weak?: boolean;
};

function validChoice(value: unknown): value is GooglePlaceChoice {
  const c = value as Partial<GooglePlaceChoice> | null;
  return !!c && typeof c.name === 'string' && !!c.name.trim() && typeof c.address === 'string' && !!c.address.trim() &&
    Number.isFinite(c.lat) && Number.isFinite(c.lon) && Math.abs(c.lat!) <= 90 && Math.abs(c.lon!) <= 180;
}

export async function verifyVenuePlaceDetailed(
  input: { url: string } | { name: string; address: string; outdoor?: boolean; addressFromSource?: boolean },
  attemptId?: string,
): Promise<VerifyResult> {
  // Anything that stops the check from running is a provider problem, not a
  // verdict on the venue: only a completed answer without `verified: true` is "no match".
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/resolve-place`, {
      method: 'POST',
      headers: await edgeAuthHeaders(),
      body: JSON.stringify({ ...input, verify: true, ...(attemptId ? { attempt_id: attemptId } : {}) }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw asProviderError(error);
  }
  if (!res.ok) throw await providerFailure(res);
  const data = await res.json().catch(() => { throw new ProviderUnavailableError('unavailable', res.status); });
  const candidates = Array.isArray(data?.candidates) ? data.candidates.filter(validChoice) : [];
  if (data?.verified !== true || !data.name || !data.address ||
    !Number.isFinite(data.lat) || !Number.isFinite(data.lon)) {
    const reason = data?.reason === 'ambiguous' ? 'ambiguous' : candidates.length ? 'no_match' : undefined;
    return { match: null, reason, candidates, ...(data?.weak === true && candidates.length ? { weak: true } : {}) };
  }
  return { match: { ...data, address: tidyAddress(data.address) }, candidates: [] };
}

export async function verifyVenuePlace(
  input: { url: string } | { name: string; address: string; outdoor?: boolean; addressFromSource?: boolean },
  attemptId?: string,
): Promise<VerifiedPlace | null> {
  return (await verifyVenuePlaceDetailed(input, attemptId)).match;
}

/**
 * "Change location": Google places matching what the user typed. Nothing is
 * verified or saved by this; the user picks one place and then confirms the save.
 */
export async function searchGooglePlaces(query: string, attemptId?: string, near?: { lat: number; lon: number } | null, limit?: number, /** Only places to go out to: for Discover and Quick Find, never for saving. */ outings = false): Promise<GooglePlaceChoice[]> {
  // Staging refuses a search without an attempt id, so a search box that has none gets one here.
  if (!attemptId) return inAttempt('place-search', (id) => searchGooglePlaces(query, id, near, limit, outings));
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/resolve-place`, {
      method: 'POST',
      headers: await edgeAuthHeaders(),
      // `near`: the phone's rough position, only to rank nearby places first.
      body: JSON.stringify({ search: true, query, ...(near ? { near } : {}), ...(attemptId ? { attempt_id: attemptId } : {}), ...(limit ? { limit } : {}), ...(outings ? { outings } : {}) }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw asProviderError(error);
  }
  if (!res.ok) throw await providerFailure(res);
  const data = await res.json().catch(() => { throw new ProviderUnavailableError('unavailable', res.status); });
  return (Array.isArray(data?.candidates) ? data.candidates.filter(validChoice) : [])
    .map((c: GooglePlaceChoice) => ({ ...c, address: tidyAddress(c.address) }));
}

// Each place is looked up once per phone: Google lookups are limited (staging: 20 a day).
const GEOCODE_CACHE = 'unsaved:geocode-cache';
function cachedGeocode(address: string): { lat: number; lon: number } | null {
  try { return (JSON.parse(localStorage.getItem(GEOCODE_CACHE) ?? '{}') as Record<string, { lat: number; lon: number }>)[address.trim().toLowerCase()] ?? null; } catch { return null; }
}
function rememberGeocode(address: string, coord: { lat: number; lon: number }) {
  try {
    const all = JSON.parse(localStorage.getItem(GEOCODE_CACHE) ?? '{}') as Record<string, { lat: number; lon: number }>;
    const keys = Object.keys(all);
    if (keys.length >= 100) delete all[keys[0]];
    all[address.trim().toLowerCase()] = coord;
    localStorage.setItem(GEOCODE_CACHE, JSON.stringify(all));
  } catch { /* optional */ }
}
export async function geocodeAddress(address: string): Promise<{ lat: number; lon: number } | null> {
  const known = cachedGeocode(address);
  if (known) return known;
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/geocode`, {
      method: 'POST',
      headers: await edgeAuthHeaders(),
      body: JSON.stringify({ address }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.lat == null || data?.lon == null) return null;
    rememberGeocode(address, { lat: data.lat, lon: data.lon });
    return { lat: data.lat, lon: data.lon };
  } catch {
    return null;
  }
}

export type AddressSuggestion = { text: string; main: string; secondary: string; place_id?: string };

/** A picked suggestion in full: street address, the venue's name if it is one, and where it is. */
export type PickedPlace = { address: string | null; name: string | null; lat: number | null; lon: number | null };

export async function fetchPickedPlace(placeId: string): Promise<PickedPlace | null> {
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/address-suggest`, {
      method: 'POST',
      headers: await edgeAuthHeaders(),
      body: JSON.stringify({ place_id: placeId }),
    });
    if (!res.ok) return null;
    return ((await res.json())?.place ?? null) as PickedPlace | null;
  } catch {
    return null;
  }
}

/** Addresses (and places) matching what's been typed so far, nearest first when `near` is known. Empty on any failure. */
let suggestUnavailable = false;
export async function suggestAddresses(
  input: string,
  near?: { lat: number; lon: number } | null,
  signal?: AbortSignal,
): Promise<AddressSuggestion[]> {
  if (input.trim().length < 3 || suggestUnavailable) return [];
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/address-suggest`, {
      method: 'POST',
      headers: await edgeAuthHeaders(),
      body: JSON.stringify({ input, lat: near?.lat, lon: near?.lon }),
      signal,
    });
    // Not deployed here (staging): stop asking on every keystroke.
    if (res.status === 404) suggestUnavailable = true;
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.suggestions) ? data.suggestions as AddressSuggestion[] : [];
  } catch {
    return [];
  }
}

/**
 * A saved venue's photo from Google, looked up once per venue and stored
 * (venue-photo function). Null when Google has none or it couldn't be fetched.
 * Lookups run three at a time so a long list doesn't fire them all at once.
 */
const photoQueue: (() => void)[] = [];
let photoRunning = 0;
/** A Google photo and who took it: their name must be shown with it. */
export type PlacePhoto = { url: string; credit: { name: string; uri: string | null } | null };
/** A photo for a Google place from searchGooglePlaces, by its signed token. Not stored. */
export async function fetchPlacePhoto(venueToken: string): Promise<string | null> {
  return (await placePhoto({ venue_token: venueToken }))?.url ?? null;
}
/** Today's Quick Find searches are used up. */
export class SearchLimitError extends Error {
  constructor(readonly retryAfterSeconds: number) { super('Daily search limit reached'); }
}
/**
 * One Quick Find search for a category or tag: up to 20 places. `next` asks for 20 more (null: no more), `left` is how many searches
 * remain today. `first`: a category the user has few saves in, whose first search of the day always works.
 */
export async function discoverPlaces(query: string, attemptId: string | undefined, near: { lat: number; lon: number }, { first, page, only }: { first?: string; page?: string; /** Leaves out what Google itself calls a park or a walk. */ only?: 'activity' } = {}): Promise<{ places: GooglePlaceChoice[]; next: string | null; left: number | null }> {
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/resolve-place`, {
      method: 'POST',
      headers: await edgeAuthHeaders(),
      body: JSON.stringify({ search: true, discover: true, query, near, limit: 20, ...(attemptId ? { attempt_id: attemptId } : {}), ...(first ? { first } : {}), ...(page ? { page } : {}), ...(only ? { only } : {}) }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw asProviderError(error);
  }
  if (res.status === 429 && (await res.clone().json().catch(() => null))?.code === 'daily_searches') throw new SearchLimitError(Number(res.headers.get('Retry-After')) || 3600);
  if (!res.ok) throw await providerFailure(res);
  const data = await res.json().catch(() => { throw new ProviderUnavailableError('unavailable', res.status); });
  return {
    places: (Array.isArray(data?.candidates) ? data.candidates.filter(validChoice) : []).map((c: GooglePlaceChoice) => ({ ...c, address: tidyAddress(c.address) })),
    next: typeof data?.next === 'string' ? data.next : null,
    left: Number.isInteger(data?.left) ? data.left : null,
  };
}

/** The photo limit is reached: asking again today is pointless. */
export class PhotoLimitError extends Error {}
/** The same for a Quick Find card, with its credit. Null: Google has no photo. Throws when it couldn't be asked, so a slip isn't taken for "no photo". */
export async function fetchQuickFindPhoto(venueToken: string): Promise<PlacePhoto | null> {
  return askPlacePhoto({ venue_token: venueToken, quick_find: true });
}
async function placePhoto(what: { venue_token: string }): Promise<PlacePhoto | null> {
  try { return await askPlacePhoto(what); } catch { return null; }
}
/**
 * Up to 20 Google places for a feed that has run short of new ones (founder, 28 Dec 2026). Once a day for each person, and only so many
 * for everyone together: past that it is refused, and the feed goes on without. `turn`: another kind of place each time.
 */
export async function fetchFeedPlaces(near: { lat: number; lon: number }, turn: number): Promise<(GooglePlaceChoice & { category: Category })[]> {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/resolve-place`, {
    method: 'POST', headers: await edgeAuthHeaders(), body: JSON.stringify({ search: true, feed: true, near, turn }), signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 429) return [];
  if (!res.ok) throw new Error(`Feed places returned ${res.status}`);
  const data = await res.json();
  return (Array.isArray(data?.candidates) ? data.candidates as (GooglePlaceChoice & { category: Category })[] : []).filter((c) => validChoice(c) && CATEGORIES.includes(c.category)).map((c) => ({ ...c, address: tidyAddress(c.address) }));
}
/** Google's photo of a place in For you that has none yet. The server looks once for each place, whoever asks. Null: none, or not now. */
export async function fetchSharedPhoto(placeId: string): Promise<PlacePhoto | null> {
  try { return await askPlacePhoto({ place_id: placeId }); } catch { return null; }
}
/**
 * A new photo for a place whose kept one no longer loads: Google's addresses stop working after about a month (29 Dec 2026). `own`: one of
 * the caller's saves, else a shared place. Asked once for each place while the app is open; a miss may be asked again.
 */
const renewed = new Map<string, Promise<PlacePhoto | null>>();
export function renewPhoto(id: string, own: boolean): Promise<PlacePhoto | null> {
  const asked = renewed.get(id);
  if (asked) return asked;
  const asking = own ? fetchVenuePhoto(id, true).then((url) => url ? { url, credit: null } : null) : fetchSharedPhoto(id);
  renewed.set(id, asking);
  void asking.then((photo) => { if (!photo) renewed.delete(id); });
  return asking;
}
async function askPlacePhoto(what: { venue_token: string; quick_find?: true } | { place_id: string }): Promise<PlacePhoto | null> {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/venue-photo`, {
    method: 'POST',
    headers: await edgeAuthHeaders(),
    body: JSON.stringify(what),
  });
  if (res.status === 429) throw new PhotoLimitError();
  if (!res.ok) throw new Error(`Photo lookup returned ${res.status}`);
  const { url, credit } = (await res.json()) ?? {};
  if (typeof url !== 'string' || !url.startsWith('https://')) return null;
  return { url, credit: typeof credit?.name === 'string' ? { name: credit.name, uri: typeof credit.uri === 'string' && credit.uri.startsWith('https://') ? credit.uri : null } : null };
}

export async function fetchVenuePhoto(venueId: string, refresh = false): Promise<string | null> {
  if (photoRunning >= 3) await new Promise<void>((resolve) => photoQueue.push(resolve));
  photoRunning++;
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/venue-photo`, {
      method: 'POST',
      headers: await edgeAuthHeaders(),
      body: JSON.stringify({ venue_id: venueId, refresh }),
    });
    if (!res.ok) return null;
    return ((await res.json())?.url as string | null) ?? null;
  } catch {
    return null;
  } finally {
    photoRunning--;
    photoQueue.shift()?.();
  }
}
