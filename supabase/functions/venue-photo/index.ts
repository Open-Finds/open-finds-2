import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { json, preflight } from "../_shared/cors.ts";
import { requireUser, serviceClient } from "../_shared/auth.ts";
import { consumeRateLimit } from "../_shared/ratelimit.ts";
import { isAdmin } from "../_shared/admin.ts";
import { getGoogleMapsApiKey } from "../_shared/maps.ts";
import { isStagingProviderTarget } from "../_shared/stagingProviders.ts";
import { verifyPhotoToken, verifyVenueToken } from "../_shared/venueToken.ts";

/**
 * Staging reads the Google key from this function's own environment, as
 * resolve-place does. A missing staging key fails closed rather than falling
 * back to the database table. Elsewhere the shared secret is used, unchanged.
 */
async function photoMapsKey(): Promise<string> {
  if (isStagingProviderTarget()) {
    const stagingKey = Deno.env.get("GOOGLE_MAPS_API_KEY")?.trim();
    if (!stagingKey) throw new Error("Staging Google Maps key not configured");
    return stagingKey;
  }
  return getGoogleMapsApiKey();
}

/**
 * A photo for one of the caller's saved venues, from Google Places, looked up
 * once and stored on the venue (saved_venues.photo_url). `refresh` looks again,
 * for when a stored photo address has stopped working.
 *
 * Costs a photo lookup the first time per venue, plus a Places Text Search when
 * the save has no Google place id, so it's capped per user.
 *
 * `recommendation_id` does the same for a Quick Share link the caller published
 * without saving the venue, so its chat preview can show the place.
 */
const RATE_LIMIT = 200;
const RATE_WINDOW_SECONDS = 60 * 60;
/** Quick Find photos per person per day (24 Dec 2026): 60 at first, which one short session of swiping used up. */
const QUICK_FIND_DAILY_LIMIT = 150;
const DAY_SECONDS = 24 * 60 * 60;
/** Places looked up for For you in a day, for everyone together. Each is looked up once, so this is only a safety net on the cost. */
const PLACE_PHOTO_DAILY_LIMIT = 200;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * The Google place a save is linked to (AI Save's confirmed saves), or its own picture if it has one, or neither.
 * Any problem reading it, including a database without the shared venues table,
 * just means the place is searched for by name as before.
 */
async function linkedPlace(db: ReturnType<typeof serviceClient>, savedVenueId: string): Promise<{ placeId: string | null; picture: string | null }> {
  try {
    const { data: saved } = await db.from("saved_venues").select("venue_id").eq("id", savedVenueId).maybeSingle();
    if (!saved?.venue_id) return { placeId: null, picture: null };
    const picture = await pictureOf(db, saved.venue_id);
    if (picture) return { placeId: null, picture };
    const { data: place } = await db.from("venues").select("google_place_id").eq("id", saved.venue_id).maybeSingle();
    return { placeId: place?.google_place_id ?? null, picture: null };
  } catch {
    return { placeId: null, picture: null };
  }
}

/**
 * The picture an admin picked from someone's review for this shared venue (place_covers, 20270116120000), or null. It comes before
 * Google's: it costs nothing. Service role justification: the table is closed; only the public address of a public picture is read.
 */
async function pictureOf(db: ReturnType<typeof serviceClient>, venueId: string): Promise<string | null> {
  try {
    const { data } = await db.from("place_covers").select("url").eq("place_id", venueId).maybeSingle();
    return typeof data?.url === "string" ? data.url : null;
  } catch {
    return null;
  }
}

/** The same, by the place's Google id. */
async function pictureOfGooglePlace(googlePlaceId: string): Promise<string | null> {
  try {
    const db = serviceClient();
    const { data } = await db.from("venues").select("id").eq("google_place_id", googlePlaceId).maybeSingle();
    return data?.id ? await pictureOf(db, data.id) : null;
  } catch {
    return null;
  }
}

type PlacePhoto = { name: string; authorAttributions?: { displayName?: unknown; uri?: unknown }[] };

/** Who took the photo: Google requires their name wherever it is shown. A link is passed on only when it is Google's own. */
function photoCredit(photo: PlacePhoto): { name: string; uri: string | null } | null {
  const author = Array.isArray(photo.authorAttributions) ? photo.authorAttributions[0] : undefined;
  if (typeof author?.displayName !== "string" || !author.displayName.trim()) return null;
  const uri = typeof author.uri === "string" ? author.uri.replace(/^\/\//, "https://") : "";
  return { name: author.displayName.trim().slice(0, 100), uri: /^https:\/\/(?:www\.|maps\.)?google\.com\//.test(uri) ? uri : null };
}

/**
 * The first photo of a known place. Asking Place Details for `photos` alone is
 * in Google's free "IDs Only" tier, so no search is paid for. Photo names expire
 * and may not be kept, so one is read fresh each time and used straight away.
 * `undefined` means the place could not be read (for example an outdated id).
 */
async function photoForPlace(placeId: string, apiKey: string): Promise<PlacePhoto | null | undefined> {
  const details = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
    headers: { "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "photos" },
  });
  if (!details.ok) {
    console.warn("[venue-photo] place details failed", details.status);
    return undefined;
  }
  const photo = (await details.json())?.photos?.[0] as PlacePhoto | undefined;
  return photo?.name ? photo : null;
}

async function photoNameForPlace(placeId: string, apiKey: string): Promise<string | null | undefined> {
  const photo = await photoForPlace(placeId, apiKey);
  return photo && photo.name;
}

async function photoNameFromSearch(name: string, address: string, apiKey: string): Promise<string | null> {
  const search = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "places.photos" },
    body: JSON.stringify({ textQuery: `${name} ${address}`, pageSize: 1, languageCode: "en" }),
  });
  if (!search.ok) {
    console.warn("[venue-photo] text search failed", search.status);
    return null;
  }
  return ((await search.json())?.places?.[0]?.photos?.[0]?.name as string | undefined) ?? null;
}

async function findPhoto(
  venue: { name: string; address: string }, placeId: string | null, apiKey: string,
): Promise<string | null> {
  let photoName = placeId ? await photoNameForPlace(placeId, apiKey) : undefined;
  if (photoName === undefined) photoName = await photoNameFromSearch(venue.name, venue.address, apiKey);
  if (!photoName) return null;
  return photoUrl(photoName, apiKey);
}

/** Whether a stored photo address still answers. Google's expire. Only its photo server is asked, or our own place-photos. */
async function photoStillLoads(url: string): Promise<boolean> {
  const ours = `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/place-photos/`;
  if (!/^https:\/\/lh\d\.googleusercontent\.com\//.test(url) && !(ours.startsWith("https://") && url.startsWith(ours))) return false;
  try {
    return (await fetch(url, { method: "HEAD", redirect: "error", signal: AbortSignal.timeout(3000) })).ok;
  } catch {
    return false;
  }
}

const same = (a: unknown, b: unknown) =>
  typeof a === "string" && typeof b === "string" && a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Adds a photo to the caller's own Quick Share link. The place looked up is the
 * one in the published link, never one named in this request.
 *
 * Service role justification: no signed-in role may read or write
 * venue_recommendations. The caller's session is verified, and every read and
 * write below is limited to a link that same user published.
 */
async function sharePhoto(req: Request, userId: string, id: string, venueToken: unknown): Promise<Response> {
  const db = serviceClient();
  const { data: share } = await db.from("venue_recommendations").select("snapshot")
    .eq("id", id).eq("publisher_id", userId).maybeSingle();
  const snapshot = share?.snapshot as { name: string; address: string; photo_url?: string | null } | undefined;
  if (!snapshot) return json(req, { error: "Not found" }, 404);
  // Looked up before: a place without a photo is not paid for twice.
  if (snapshot.photo_url === null) return json(req, { url: null });
  if (snapshot.photo_url && await photoStillLoads(snapshot.photo_url)) return json(req, { url: snapshot.photo_url });

  // The caller's own save of the same place may already have a photo, which costs nothing.
  const { data: saved } = await db.from("saved_venues").select("photo_url")
    .eq("user_id", userId).eq("name", snapshot.name).eq("address", snapshot.address)
    .not("photo_url", "is", null).limit(1).maybeSingle();
  let url: string | null = saved?.photo_url && await photoStillLoads(saved.photo_url) ? saved.photo_url : null;

  if (!url) {
    const limit = await consumeRateLimit("venue-photo", userId, RATE_LIMIT, RATE_WINDOW_SECONDS);
    if (!limit.allowed) return json(req, { url: null }, 429, { "Retry-After": String(limit.retryAfter) });
    // The signed Google place from AI Save's check, when it is for this venue: no paid search then.
    const place = await verifyVenueToken(venueToken, userId);
    const placeId = place && (same(place.address, snapshot.address) || same(place.name, snapshot.name))
      ? place.google_place_id : null;
    url = (placeId && await pictureOfGooglePlace(placeId)) || await findPhoto(snapshot, placeId, await photoMapsKey());
  }
  await db.from("venue_recommendations").update({ snapshot: { ...snapshot, photo_url: url } })
    .eq("id", id).eq("publisher_id", userId);
  return json(req, { url });
}

/**
 * Quick Find: a photo for a Google place the caller was just shown by resolve-place's search, not saved.
 * Only a signed, unexpired place issued to this caller is looked up, so this cannot fetch photos for
 * arbitrary place ids. A Quick Find stamp already names the photo; otherwise, or when that name no longer works, Place
 * Details for `photos` (Google's free tier) is asked. The photo itself is paid, so it shares the hourly cap. Nothing is stored.
 *
 * `quickFind`: the app says this is for a Quick Find card, which also has a daily limit. AI Save's few photos use the
 * same lookup and must not run out because someone swiped a lot, so they don't count. The hourly cap covers every call.
 */
async function placePhoto(req: Request, userId: string, venueToken: unknown, quickFind: boolean): Promise<Response> {
  const place = await verifyPhotoToken(venueToken, userId);
  if (!place) return json(req, { error: "Not found" }, 404);
  // Asked side by side: a card is waiting for its photo.
  const [picture, limit, daily, apiKey] = await Promise.all([
    pictureOfGooglePlace(place.google_place_id),
    consumeRateLimit("venue-photo", userId, RATE_LIMIT, RATE_WINDOW_SECONDS),
    // A cost limit, so it fails closed: the card shows its category icon instead.
    quickFind ? consumeRateLimit("quick-find-photo", userId, QUICK_FIND_DAILY_LIMIT, DAY_SECONDS, { failClosed: true }) : null,
    photoMapsKey(),
  ]);
  // Somebody's own photo of it, picked by an admin. Free, so no limit stops it.
  if (picture) return json(req, { url: picture });
  // Only once the daily limit is reached, so nobody else waits for this check.
  const refused = !limit.allowed ? limit : daily && !daily.allowed && !(await isAdmin(userId)) ? daily : null;
  if (refused) return json(req, { url: null }, 429, { "Retry-After": String(refused.retryAfter) });

  if (place.photo === null) return json(req, { url: null });
  let photo: PlacePhoto | null | undefined = place.photo &&
    { name: place.photo.name, authorAttributions: [{ displayName: place.photo.by, uri: place.photo.uri }] };
  let url = photo ? await photoUrl(photo.name, apiKey) : null;
  if (!url) {
    photo = await photoForPlace(place.google_place_id, apiKey);
    url = photo ? await photoUrl(photo.name, apiKey) : null;
  }
  const credit = url && photo ? photoCredit(photo) : null;
  return json(req, { url, ...(credit ? { credit } : {}) });
}

/**
 * For you: Google's photo of a shared venue, with its photographer's name, kept in place_photos so it is paid for once, whoever asks and
 * however often (founder, 28 Dec 2026: some places had no photo). It is only looked for again when the kept one has stopped working.
 *
 * Service role justification: place_photos is closed and written only here. The caller's session is verified, the place must be one that
 * For you shows (confirmed, and saved by somebody who does not hide it), and nothing about who saved it is read or returned.
 */
async function sharedPlacePhoto(req: Request, userId: string, id: string): Promise<Response> {
  const db = serviceClient();
  const { data: venue } = await db.from("venues").select("id, google_place_id, verification, not_for_discover").eq("id", id).maybeSingle();
  if (!venue || venue.verification !== "google_verified" || venue.not_for_discover) return json(req, { error: "Not found" }, 404);
  const { data: shown } = await db.from("saved_venues").select("id").eq("venue_id", id).eq("activity_hidden", false).limit(1).maybeSingle();
  if (!shown) return json(req, { error: "Not found" }, 404);
  const picture = await pictureOf(db, id);
  if (picture) return json(req, { url: picture });

  const answer = (row: { url: string | null; by_name: string | null; by_link: string | null }) =>
    json(req, { url: row.url, ...(row.url && row.by_name ? { credit: { name: row.by_name, uri: row.by_link } } : {}) });
  const { data: kept } = await db.from("place_photos").select("url, by_name, by_link, checked_at").eq("place_id", id).maybeSingle();
  if (kept && (!kept.url || await photoStillLoads(kept.url))) return answer(kept);

  // Cost limits, so they fail closed: the card keeps its icon.
  const limits = [await consumeRateLimit("venue-photo", userId, RATE_LIMIT, RATE_WINDOW_SECONDS, { failClosed: true })];
  if (limits[0].allowed) limits.push(await consumeRateLimit("place-photo", "everyone", PLACE_PHOTO_DAILY_LIMIT, DAY_SECONDS, { failClosed: true }));
  const refused = limits.find((limit) => !limit.allowed);
  if (refused) return json(req, { url: null }, 429, { "Retry-After": String(refused.retryAfter) });

  // Only the first of two people asking at once pays: the other's claim changes nothing.
  const checked_at = new Date().toISOString();
  const { data: claimed } = kept
    ? await db.from("place_photos").update({ checked_at }).eq("place_id", id).eq("checked_at", kept.checked_at).select("place_id")
    : await db.from("place_photos").upsert({ place_id: id, checked_at }, { onConflict: "place_id", ignoreDuplicates: true }).select("place_id");
  if (!claimed?.length) return json(req, { url: null });

  let failed = true;
  try {
    const apiKey = await photoMapsKey();
    const photo = await photoForPlace(venue.google_place_id, apiKey);
    const url = photo ? await photoUrl(photo.name, apiKey) : null;
    // Null: Google has none. Anything else without an address is a slip, and may be tried again.
    failed = photo === undefined || (!!photo && !url);
    if (!failed) {
      const credit = url && photo ? photoCredit(photo) : null;
      const row = { url, by_name: credit?.name ?? null, by_link: credit?.uri ?? null };
      const { error } = await db.from("place_photos").update(row).eq("place_id", id);
      if (error) console.error("[venue-photo] place photo not kept", error.code);
      return answer(row);
    }
  } finally {
    // The kept address that stopped working goes too: a place without a photo is honest.
    if (failed) await db.from("place_photos").delete().eq("place_id", id);
  }
  return json(req, { url: null }, 502);
}

/** A photo's temporary address on Google's photo server, or null. The key goes in a header, never the URL. */
async function photoUrl(photoName: string, apiKey: string): Promise<string | null> {
  const media = await fetch(`https://places.googleapis.com/v1/${photoName}/media?maxWidthPx=800&skipHttpRedirect=true`, {
    headers: { "X-Goog-Api-Key": apiKey },
  });
  if (!media.ok) return null;
  return ((await media.json())?.photoUri as string | undefined) ?? null;
}

Deno.serve(async (req: Request) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);

  try {
    const auth = await requireUser(req);
    if (!auth.ok) return json(req, { error: auth.error }, auth.status);

    const { venue_id, refresh, recommendation_id, venue_token, quick_find, place_id } = await req.json().catch(() => ({}));
    if (typeof recommendation_id === "string") return await sharePhoto(req, auth.user.id, recommendation_id, venue_token);
    if (typeof venue_id !== "string" && typeof venue_token === "string") return await placePhoto(req, auth.user.id, venue_token, quick_find === true);
    if (typeof venue_id !== "string" && typeof place_id === "string") {
      return UUID.test(place_id) ? await sharedPlacePhoto(req, auth.user.id, place_id) : json(req, { error: "Not found" }, 404);
    }
    if (typeof venue_id !== "string") return json(req, { error: "venue_id is required" }, 400);

    const db = serviceClient();
    const { data: venue } = await db
      .from("saved_venues")
      .select("id, name, address, photo_url, photo_checked_at")
      .eq("id", venue_id)
      .eq("user_id", auth.user.id)
      .maybeSingle();
    if (!venue) return json(req, { error: "Not found" }, 404);
    if (venue.photo_checked_at && !refresh) return json(req, { url: venue.photo_url ?? null });

    const { placeId, picture } = await linkedPlace(db, venue.id);
    if (picture) {
      await db.from("saved_venues").update({ photo_url: picture, photo_checked_at: new Date().toISOString() }).eq("id", venue.id);
      return json(req, { url: picture });
    }
    const limit = await consumeRateLimit("venue-photo", auth.user.id, RATE_LIMIT, RATE_WINDOW_SECONDS);
    if (!limit.allowed) return json(req, { url: null }, 429, { "Retry-After": String(limit.retryAfter) });

    const url = await findPhoto(venue, placeId, await photoMapsKey());
    await db.from("saved_venues").update({ photo_url: url, photo_checked_at: new Date().toISOString() }).eq("id", venue.id);
    return json(req, { url });
  } catch (err) {
    console.error("[venue-photo] internal error", String(err));
    return json(req, { error: "Internal error" }, 500);
  }
});
