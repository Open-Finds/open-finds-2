import { isGoogleMapsLink, searchGooglePlaces, verifyVenuePlaceDetailed, type GooglePlaceChoice } from './apiKeys';
import { isPlacePhoto } from './placePhoto';
import { findBranches } from './aiSaveBranches';
import { withOtherBranches } from './aiSaveOtherBranches';
import { findFromSlides } from './aiSaveSlides';
import { findByName, onlyExactName, sameName } from './aiSaveNameHint';
import { quietLocation } from './geolocation';
import { edgeAuthHeaders } from './edgeAuth';
import { categoryOf } from './taxonomy';
import { captionFromShare, captionPlainText, extractVenuesFromLink, forgetPostRead, hasSourceAddress, mentionedInSource, readPostCaption, type ExtractedVenueItem, type VenueExtractionProgress } from './openai';
import { knownVenueLookup, noteHandles, rememberHandles, saveKnownVenue, typeForCategory, venuesForHandles, venuesForNames, type KnownVenue } from './knownVenues';
import { sharedPlacePath } from './placeLinks';
import { openSharedVenue, supabase, updateSavedVenue, type SavedVenue, type VenueType } from './supabase';
import { shareOrCopy, shareTextOnly } from './invite';
import { ProviderUnavailableError, type ProviderReason } from './providerErrors';
import { attemptIdFor, forgetAttempt } from './attemptId';
import { recommendationPath, stagingSupabase } from './publicRecommendation.js';
import { venueNameKey } from './venueNameKey';
import { shareRecommendationOrigin } from './shareOrigin';

export type PublicVenue = { name: string; address: string; type: VenueType; link: string | null };

export { nativeShare, type AndroidShare } from './nativeShare';

export function sourceUrl(input: string): string {
  const url = new URL(input);
  if (url.protocol !== 'https:' || url.username || url.password || url.href.length > 2048) {
    throw new Error('Share a valid HTTPS link.');
  }
  url.hash = '';
  const host = url.hostname.toLowerCase();
  if (host === 'instagram.com' || host.endsWith('.instagram.com') ||
      host === 'tiktok.com' || host.endsWith('.tiktok.com')) url.search = '';
  return url.href;
}

/**
 * Saves a Google place through save-verified-venue, which links the save to the shared venue record.
 * Null when that is not possible (no stamp, expired stamp, service down): the caller then saves it the usual way.
 */
async function saveVerifiedVenue(venue: SharedVenue, link: string): Promise<SavedVenue | null> {
  try {
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/save-verified-venue`, {
      method: 'POST',
      headers: await edgeAuthHeaders(),
      body: JSON.stringify({
        venueToken: venue.venueToken, name: venue.name, address: venue.address, type: venue.type, link,
        category: categoryOf({ type: venue.type, tags: venue.tags ?? [], name: venue.name }),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const row = await res.json().catch(() => null);
    return row && typeof row.id === 'string' ? row as SavedVenue : null;
  } catch {
    return null;
  }
}

export async function saveSharedVenue(venue: SharedVenue, link: string, position?: { lat: number; lon: number }): Promise<SavedVenue> {
  const { tags, venueToken, knownVenueId, ...details } = venue;
  // A venue The Unsaved already knows (same post or the venue's own account) is saved onto that shared venue, with no
  // Google call. A Google place with its stamp is saved linked to the shared venue; anything else, or any failure there,
  // is saved exactly as before (unlinked), so a venue is never lost.
  const known = knownVenueId && !position ? await saveKnownVenue(knownVenueId, sourceUrl(link), details.type).catch(cause => {
    console.warn('[ai-save] saving the known venue failed; saving it the usual way', cause);
    return null;
  }) : null;
  const linked = known ?? (venueToken && !position ? await saveVerifiedVenue(venue, sourceUrl(link)) : null);
  const { data, error } = linked ? { data: linked, error: null } : await supabase.rpc('save_shared_venue', {
    p_venue: { name: details.name, address: details.address, type: details.type, lat: details.lat ?? null, lon: details.lon ?? null, ...position, link: sourceUrl(link) },
  });
  if (error || !data) throw error ?? new Error('Saving returned no venue.');
  // The save ends this AI Save attempt: the next intentional save of the link starts a new one.
  await forgetAttempt(sourceUrl(link));
  const row = data as SavedVenue;
  // A confirmed save teaches the server which of the post's @accounts is this venue's (see knownVenues).
  if (linked) void rememberHandles(sourceUrl(link), linked);
  // The tags AI Save read (cuisine, dietary, category) are what make "dessert" or "pho" find this venue later.
  // They are added after the save; if that fails the venue is still saved.
  const have = new Set((row.tags ?? []).map(tag => tag.toLowerCase()));
  const missing = (tags ?? []).filter(tag => !have.has(tag.toLowerCase()));
  if (missing.length) {
    try {
      return await updateSavedVenue(row.id, { tags: [...(row.tags ?? []), ...missing] });
    } catch (cause) {
      console.warn('[ai-save] the venue was saved but its tags were not', cause);
    }
  }
  return row;
}

export type SharedVenue = PublicVenue & {
  lat?: number | null; lon?: number | null; tags?: string[]; venueToken?: string;
  /** A shared venue The Unsaved already knows (same post, or the venue's own account): saved onto it without Google. */
  knownVenueId?: string;
  /** false: Google found this place, but the post never names it (the AI found it elsewhere). Missing means named or unknown. */
  mentioned?: boolean;
};

export type SharedVenueProgress = {
  checkedSaved?: boolean;
  /** Venues The Unsaved already has for this post, kept for a reopened screen: from the venue's @account (before any AI) or
   * from the names the AI read (venues_for_names). */
  known?: SharedVenue[];
  /** How the known venues were found. Missing means the venue's account (saved before this field existed). */
  knownFrom?: 'account' | 'name';
  /** A known venue found by name alone (the post gave no place): the screen asks "Not here? Search by name". */
  knownUnsure?: boolean;
  /** How many of this attempt's venues came from our venues, with no Google check or web search. For the result log. */
  fromOurVenues?: number;
  /** The user said the known venues are not what the post is about: the AI runs as before. */
  skipKnown?: boolean;
  /** The post's @accounts were checked against known venues. */
  checkedHandles?: boolean;
  identification?: VenueExtractionProgress;
  candidates?: ExtractedVenueItem[];
  verified?: SharedVenue;
  /** Sent with every request of this attempt, so the server counts it once. Kept across retries and reopened dialogs. */
  attemptId?: string;
  /** The AI with web search has already been asked for this link, so it is not asked again. */
  searched?: boolean;
  /** Only while it runs, for the steps on screen (aiSaveSteps): the venue's name is settled and Google is next. */
  finding?: 'done';
  /** A post that names several venues: each one, checked against Google. Kept so a reopened dialog does not check again. */
  rows?: VenueRow[];
  /** The carousel's slide pictures have been read by the AI, so they are not read (or paid for) again. */
  slidesRead?: boolean;
  /** The name-first Google search has run for this attempt (see aiSaveNameHint). */
  nameSearched?: boolean;
  /** Google's places for the post's venue name when there are several (a chain): kept so a reopened screen offers them again. */
  nameChoices?: ExtractedVenueItem[];
  /** The caption was checked for the chain's other branches (see aiSaveOtherBranches). Runs at most once per attempt. */
  branchesChecked?: boolean;
  /** The venue found and the other branches the caption names: kept so a reopened screen offers them again. */
  branchRows?: VenueRow[];
};

/** One venue from a post that names several: the details to save, and whether Google confirmed them. */
export type VenueRow = {
  venue: SharedVenue; verified: boolean; /** false: the post never names this venue. */ mentioned?: boolean;
  /** Google's closest place when it did not confirm this venue. Offered as "Is this it?", never ticked for the user. */
  suggestion?: GooglePlaceChoice;
  /** The name was read off a picture (a slide or a screenshot), not from words the creator typed. */
  fromPicture?: boolean;
};

/**
 * A venue name the AI copied from an @handle ("connection_n_co.rosebery", "@b_side_cafe") reads to Google as words
 * ("connection n co rosebery"). Any other name is sent as it is.
 */
export function searchableName(name: string): string {
  const trimmed = name.trim();
  const handle = trimmed.startsWith('@') || (!/\s/.test(trimmed) && /[_.]/.test(trimmed));
  if (!handle) return trimmed;
  return trimmed.replace(/^@+/, '').replace(/[_.]+/g, ' ').replace(/\s+/g, ' ').trim() || trimmed;
}

/** The most venues taken from one post. */
export const MAX_VENUES = 10;

/**
 * Checks each venue against Google at the same time. One that Google cannot match stays in the list as the AI read it,
 * unconfirmed, so nothing is lost. Only if every check fails is the failure reported (a service problem).
 */
async function verifyEach(items: ExtractedVenueItem[], link: string, attemptId: string | undefined, identification?: VenueExtractionProgress): Promise<VenueRow[]> {
  const read = (item: ExtractedVenueItem): SharedVenue =>
    ({ name: item.name, address: item.address, type: item.type, link, lat: null, lon: null, tags: item.tags });
  const near = items.some(item => !item.address.trim()) ? await quietLocation() : null;
  const settled = await Promise.allSettled(items.map(async (item): Promise<VenueRow> => {
    if (!item.address.trim()) return byName(item, read(item), near, attemptId, identification);
    const check = await verifyVenuePlaceDetailed({
      name: searchableName(item.name), address: item.address, outdoor: item.type === 'activity',
      addressFromSource: hasSourceAddress(identification, item.address),
    }, attemptId);
    const match = check.match ?? onlyExactName(item.name, check.candidates);
    const mentioned = mentionedInSource(identification, item.name, match?.name ?? item.name);
    return match
      ? { venue: { ...read(item), name: match.name, address: match.address, type: match.type ?? item.type, lat: match.lat, lon: match.lon, venueToken: match.venueToken, ...(mentioned ? {} : { mentioned: false }) }, verified: true, ...(mentioned ? {} : { mentioned: false }) }
      : { venue: read(item), verified: false, ...(mentioned ? {} : { mentioned: false }), ...(check.candidates[0] ? { suggestion: check.candidates[0] } : {}) };
  }));
  const failures = settled.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
  if (failures.length === settled.length) throw failures[0].reason;
  return settled.map((result, index) => result.status === 'fulfilled' ? result.value : { venue: read(items[index]), verified: false });
}

/** What a map calls a natural place, after or before its name. */
const NATURAL = /\b(?:peak|mountain|mountains|mount|mt|summit|nature reserve|national park|state park|waterfalls?|falls|lake|beach|island|valley|pass|cave|canyon|gorge|lookout|walking track|track|trail)\b/gi;
const withoutKind = (name: string) => name.replace(NATURAL, ' ').trim() || name;

/**
 * A venue in a list that the post names but gives no address for (a hashtag such as #wallamanfalls): Google is searched
 * by its name. A place whose name is exactly the venue's, and the only one, is the venue; otherwise Google's closest
 * same-name place is only offered ("Is this it?"), never ticked. One Google search per such venue, no AI.
 */
async function byName(item: ExtractedVenueItem, venue: SharedVenue, near: { lat: number; lon: number } | null,
  attemptId: string | undefined, identification?: VenueExtractionProgress): Promise<VenueRow> {
  const name = searchableName(item.name);
  const places = (await searchGooglePlaces(name, attemptId, near)).filter(place => sameName(name, place));
  const key = venueNameKey;
  const same = places.filter(place => key(place.name) === key(name));
  // Outdoors, Google adds what it is: "Ky Quan San" is its "Ky Quan San Peak". The only answer, with the same name before that word, is it
  // (founder, 30 Dec 2026). A tour or a hostel named after the place never is.
  const exact = same.length || item.type !== 'activity' || places.length !== 1 ? same : places.filter(place => key(withoutKind(place.name)) === key(withoutKind(name)));
  const mentioned = mentionedInSource(identification, item.name);
  const flag = mentioned ? {} : { mentioned: false as const };
  if (exact.length === 1) {
    const [place] = exact;
    return { venue: { ...venue, name: place.name, address: place.address, type: place.type ?? item.type, lat: place.lat, lon: place.lon,
      venueToken: place.venueToken, ...flag }, verified: true, ...flag };
  }
  return { venue, verified: false, ...flag, ...(places[0] ? { suggestion: places[0] } : {}) };
}

/**
 * The AI with web search runs when the plain AI found no address. When the post named several venues, its answer must not
 * shrink that list (it once kept 1 of 4 waterfalls named in hashtags): every venue the plain AI read stays, taking the
 * searched address of the venue with the same name, and venues only the search found are added after them.
 */
export function keepEveryVenue(read: ExtractedVenueItem[], searched: ExtractedVenueItem[]): ExtractedVenueItem[] {
  if (read.length < 2) return searched;
  const key = venueNameKey;
  const same = (a: string, b: string) => { const x = key(a); const y = key(b); return x.length >= 4 && y.length >= 4 && (x.includes(y) || y.includes(x)); };
  const used = new Set<ExtractedVenueItem>();
  const kept = read.map(item => {
    const found = searched.find(other => !used.has(other) && same(item.name, other.name));
    if (!found) return item;
    used.add(found);
    return { ...item, address: item.address.trim() || found.address, lat: item.lat ?? found.lat, lon: item.lon ?? found.lon };
  });
  return [...kept, ...searched.filter(other => !used.has(other))].map((item, index) => ({ ...item, order: index + 1 }));
}

/** The AI found at least one venue with something to look up: a street address or an area. */
function hasAddressEvidence(candidates: ExtractedVenueItem[]): boolean {
  return candidates.length > 0 && candidates.some(item => !!item.address?.trim());
}

function sameVenues(a: ExtractedVenueItem[], b: ExtractedVenueItem[]): boolean {
  return a.length === b.length && a.every((item, index) => item.name === b[index].name && item.address === b[index].address);
}

/**
 * Why AI Save stopped short of a verified venue.
 * - a ProviderReason: the service could not run or refused the call. This says
 *   nothing about the venue, so the screen must not call it unverified.
 * - 'needs_review': nothing was checked yet (several candidates, an ambiguous
 *   caption, or no usable address); the user has to confirm the details first.
 * - 'no_match': Google Places answered and did not match one exact venue.
 * No reason (older callers, other failures) keeps the previous generic wording.
 */
export type SharedVenueIssue = {
  stage: 'identify' | 'verify' | 'lookup';
  cause?: unknown;
  retryable: boolean;
  reason?: ProviderReason | 'needs_review' | 'no_match' | 'ambiguous';
  /** For 'testing_limit': how long until an attempt is available again. */
  retryAfterSeconds?: number;
  /** For 'no_match': the offered places are only Google's closest results, not name matches. */
  weak?: boolean;
  /**
   * The post names only an area ("Thornleigh"), never the place itself: the area is not offered as a venue. The choices,
   * if any, are where the post says a walk starts ("Start: Thornleigh Train Station"), never ticked.
   */
  areaOnly?: { area: string; search: string };
};

export type SharedVenueResult = {
  candidates: ExtractedVenueItem[];
  /** Google places the user can choose from (Confirm the venue). Only ever Google results, never what the AI read. */
  choices?: ExtractedVenueItem[];
  saved?: SavedVenue;
  venue?: SharedVenue;
  /** A post that names several venues (up to MAX_VENUES), each checked against Google. */
  rows?: VenueRow[];
  issue?: SharedVenueIssue;
  /** Found in The Unsaved's own venues: the screen offers to search again. */
  known?: boolean;
  /** How the known venues were found: 'account' before any AI, 'name' from the names the AI read. */
  knownFrom?: 'account' | 'name';
  /** Found by name alone, with no place to confirm it: the screen asks "Not here? Search by name". */
  unsure?: boolean;
};

/** A shared venue as AI Save offers it: Google-confirmed, so it carries its coordinates. */
function asSharedVenue(venue: KnownVenue, link: string): SharedVenue {
  return { name: venue.name, address: venue.address, type: typeForCategory(venue.category), link, lat: venue.lat, lon: venue.lon,
    tags: [], knownVenueId: venue.id };
}

/** Known venues as a result: one is offered on its own, several as a list to tick (all Google-confirmed). */
function knownResult(venues: SharedVenue[], progress: SharedVenueProgress, from: 'account' | 'name' = progress.knownFrom ?? 'account',
  unsure = progress.knownUnsure ?? false): SharedVenueResult {
  progress.known = venues;
  progress.knownFrom = from;
  progress.knownUnsure = unsure;
  const candidates = venues.map((venue, index): ExtractedVenueItem => ({
    name: venue.name, address: venue.address, type: venue.type, order: index + 1, tags: [], lat: venue.lat, lon: venue.lon,
  }));
  const flags = { known: true, knownFrom: from, ...(unsure ? { unsure: true } : {}) };
  if (venues.length === 1) return { venue: venues[0], candidates, ...flags };
  return { rows: venues.map(venue => ({ venue, verified: true })), candidates, ...flags };
}

/**
 * Founder's order (3 Dec 2026): after the cheap AI reads the post, each venue it found is looked up among our Google-confirmed
 * venues. Those are offered with no Google check and no web search; only the rest go on to Google. Returns null when none is
 * ours (or the lookup failed), so AI Save carries on exactly as before.
 *
 * - One venue, ours: offered on its own ("Not here? Search by name" when the post gave no place to confirm it).
 * - Several, all ours: a list to tick. Several, some ours: ours are confirmed, the rest are checked on Google as before.
 */
async function fromOurVenues(candidates: ExtractedVenueItem[], progress: SharedVenueProgress, link: string): Promise<SharedVenueResult | null> {
  const asked = candidates.slice(0, MAX_VENUES).filter(item => item.name?.trim());
  if (!asked.length) return null;
  const found = await venuesForNames(asked).catch(cause => {
    console.warn('[ai-save] our venue lookup failed; checking Google as before', cause);
    return [] as Awaited<ReturnType<typeof venuesForNames>>;
  });
  // Several venues: only a sure match is used; a name with no place is checked on Google like any other.
  // Two branches of one chain can both match the one branch we know: only the first takes it, the rest go to Google.
  const used = new Set<string>();
  const ours = asked.map((item, index) => {
    const venue = found[index];
    if (!venue || (asked.length > 1 && !venue.sure) || used.has(venue.id)) return null;
    used.add(venue.id);
    return { ...asSharedVenue(venue, link), tags: item.tags ?? [] } satisfies SharedVenue;
  });
  const count = ours.filter(Boolean).length;
  if (!count) return null;
  progress.fromOurVenues = count;
  if (asked.length === 1) return knownResult([ours[0]!], progress, 'name', !found[0]!.sure);
  if (count === asked.length) return knownResult(ours as SharedVenue[], progress, 'name', false);
  const rest = asked.filter((_, index) => !ours[index]);
  const checked = await findBranches(await verifyEach(rest, link, progress.attemptId, progress.identification),
    progress.identification, link, progress.attemptId, MAX_VENUES);
  let next = 0;
  progress.rows = asked.map((_, index) => {
    const venue = ours[index];
    return venue ? { venue, verified: true } : checked[next++];
  }).filter((row): row is VenueRow => !!row);
  return { rows: progress.rows, candidates };
}

async function previouslySaved(link: string): Promise<SavedVenue | undefined> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in to save this venue.');
  const { data, error } = await supabase.from('saved_venues').select('*')
    .eq('user_id', session.user.id).eq('link', link).limit(2);
  if (error) throw error;
  return data?.length === 1 ? data[0] as SavedVenue : undefined;
}

/** Reasons that describe the venue. Anything else is a service problem, which the slide step never runs after. */
const VENUE_REASONS = new Set(['needs_review', 'no_match', 'ambiguous']);

/**
 * A whole region rather than a place to go: no street number, and the address is only the name again with its state
 * ("Blue Mountains" / "Blue Mountains, New South Wales"). Taken from a hashtag, it once stopped a carousel's slides
 * from being read, so AI Save offered it instead of the six hikes written on the pictures.
 */
export function regionOnly(name: string, address: string): boolean {
  const key = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const n = key(name);
  // A postcode is still an area ("Thornleigh NSW 2120, Australia"); any other number is a street address.
  return n.length >= 3 && !/\d/.test(address.replace(/\b\d{4}\b/g, '')) && key(address).startsWith(n);
}

/**
 * Where the caption says a walk starts: "📍 Start: Thornleigh Train Station", "Starting point - Spit Bridge",
 * "starts at Bondi Beach". Only the place name, without anything after a line break, "|" or "#".
 */
export function startPointFrom(text: string): string | null {
  const found = /(?:^|[^\p{L}])(?:start(?:ing)?(?:\s+point)?|trail\s?head)\s*[:\-–]\s*([^\n|#]+)/iu.exec(text)
    ?? /(?:^|[^\p{L}])(?:starts?|begins?)\s+(?:at|from)\s+([^\n|#.,!]+)/iu.exec(text);
  const place = found?.[1].replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').replace(/[\s.,;:!-]+$/u, '').trim();
  return place && place.length >= 3 && place.length <= 80 ? place : null;
}

/** Something with an address that is a real place, not just a region. */
const placeToSave = (name: string, address: string | undefined) => !!address?.trim() && !regionOnly(name, address);

/** Nothing in the result can be saved as it is: no venue, no choice, and no venue with an address (a region does not count). */
export function nothingToSave(result: SharedVenueResult): boolean {
  if (result.saved) return false;
  // Only an area (and perhaps "Walk from ..."): the slides may name the walk itself, so they are still read (2 Dec 2026).
  if (result.issue?.areaOnly) return true;
  if (result.choices?.length) return false;
  if (result.venue && placeToSave(result.venue.name, result.venue.address)) return false;
  if (result.issue?.reason && !VENUE_REASONS.has(result.issue.reason)) return false;
  return !result.candidates.some(item => placeToSave(item.name, item.address))
    && !result.rows?.some(row => placeToSave(row.venue.name, row.venue.address));
}

/**
 * The post named only an area (1 Dec 2026: a Thornleigh bushwalk saved as the suburb "Thornleigh NSW 2120"). The area is
 * never offered as the venue. When the caption says where the walk starts, that place is offered (one Google search),
 * as "Walk from ...", for the user to pick; the search box starts with "<area> walk" for outdoor posts.
 */
async function areaResult(area: string, progress: SharedVenueProgress, type: VenueType | undefined): Promise<SharedVenueResult> {
  const identification = progress.identification;
  const text = [captionPlainText(identification?.metadata), captionFromShare(identification?.sharedText)].join('\n');
  const outdoor = type === 'activity' || /\b(?:walk|walks|hike|hikes|hiking|bushwalk|bushwalking|trail|track|trek)\b/i.test(text);
  const search = outdoor ? `${area} walk` : area;
  const start = startPointFrom(text);
  let choices: ExtractedVenueItem[] = [];
  if (start) {
    try {
      const place = (await searchGooglePlaces(start, progress.attemptId)).find(found => sameName(start, found));
      if (place) choices = [{ name: `Walk from ${start}`, address: place.address, type: 'activity', order: 1, tags: ['walk'], lat: place.lat, lon: place.lon }];
    } catch (cause) {
      console.warn('[ai-save] start point search failed', cause);
    }
  }
  return { candidates: choices, choices, issue: { stage: 'verify', retryable: false, reason: 'no_match', weak: true, areaOnly: { area, search } } };
}

export async function identifySharedVenue(input: string, progress: SharedVenueProgress = {}): Promise<SharedVenueResult> {
  if (progress.branchRows) return { rows: progress.branchRows, candidates: progress.candidates ?? [] };
  const result = await identifyFromPost(input, progress);
  // One venue found, but the caption may name the chain's other branches (Makkee Burwood and City, 22 Dec 2026).
  if (result.venue && !result.saved && !result.issue && !progress.branchesChecked) {
    progress.branchesChecked = true;
    try {
      const rows = await withOtherBranches(result.venue, progress.identification, progress.attemptId);
      if (rows) {
        progress.branchRows = rows;
        return { rows, candidates: result.candidates };
      }
    } catch (cause) {
      console.warn('[ai-save] other branches search failed; keeping the one venue', cause);
    }
  }
  // Backup for a carousel whose venues are only on its pictures (see aiSaveSlides). Runs at most once per attempt.
  if (!progress.slidesRead && progress.identification?.metadata?.slides?.length && nothingToSave(result)) {
    progress.slidesRead = true;
    try {
      const rows = await findFromSlides(progress.identification, sourceUrl(input), progress.attemptId, MAX_VENUES);
      if (rows) {
        // Kept, so a reopened screen shows these without asking the AI again.
        progress.rows = rows;
        progress.candidates ??= result.candidates;
        return { rows, candidates: result.candidates };
      }
    } catch (cause) {
      console.warn('[ai-save] slide reading failed; keeping the usual result', cause);
    }
  }
  return result;
}

async function identifyFromPost(input: string, progress: SharedVenueProgress): Promise<SharedVenueResult> {
  let stage: SharedVenueIssue['stage'] = 'identify';
  let link: string | undefined;
  // Each run (the first try, or a Retry) reads the post afresh; within a run it is read once.
  forgetPostRead(progress.identification);
  progress.finding = undefined;
  try {
    link = sourceUrl(input);
    const mapsLink = isGoogleMapsLink(link);
    if (progress.known?.length && !progress.skipKnown) return knownResult(progress.known, progress);
    if (!progress.checkedSaved) {
      // Free, before any AI: this person's own save of the post, then a venue anyone saved from the same post.
      stage = 'lookup';
      let lookup: Awaited<ReturnType<typeof knownVenueLookup>> | null = null;
      try {
        lookup = await knownVenueLookup(link);
      } catch (cause) {
        // The shared lookup is not there yet (or failed): the person's own saves are still checked, as before.
        console.warn('[ai-save] shared venue lookup failed; checking only your saves', cause);
      }
      const mine = lookup ? (lookup.mine.length === 1 ? lookup.mine[0] : undefined) : await previouslySaved(link);
      const others = lookup?.venues ?? [];
      if (mine && others.length <= 1) {
        const { name, address, type, lat, lon, tags } = mine;
        return { saved: mine, venue: { name, address, type, link, lat, lon, tags: tags ?? [] }, candidates: [] };
      }
      progress.checkedSaved = true;
      // Someone else's save of the same post is no longer reused (founder, 3 Dec 2026: one venue has many posts, so the venue
      // names the AI reads are checked against our venues instead; see fromOurVenues). Only the user's own save counts here.
    }
    stage = 'identify';
    progress.attemptId ??= await attemptIdFor(link);
    // Free, before any AI: read the caption, and look for a venue whose own @account it tags.
    if (!mapsLink && !progress.candidates) {
      progress.identification ??= {};
      const handles = await readPostCaption(link, progress.identification, progress.attemptId);
      noteHandles(link, handles);
      if (!progress.checkedHandles && !progress.skipKnown) {
        progress.checkedHandles = true;
        const byAccount = await venuesForHandles(handles).catch(cause => {
          console.warn('[ai-save] venue account lookup failed; asking the AI as before', cause);
          return [];
        });
        if (byAccount.length) return knownResult(byAccount.map(venue => asSharedVenue(venue, link as string)), progress);
      }
    }
    const url = link;
    // Cheapest first: the plain AI reads the evidence; the AI with web search runs only when needed.
    const identify = (search: boolean) => extractVenuesFromLink(url, {
      verifySeparately: true, progress: progress.identification, attemptId: progress.attemptId, search,
    });
    let readByAI = false;
    // Several Google places share the post's venue name: the user picks (see below).
    const nameChoices = (choices: ExtractedVenueItem[]): SharedVenueResult =>
      ({ candidates: choices, choices, issue: { stage: 'verify', retryable: false, reason: 'ambiguous' } });
    if (progress.nameChoices && !progress.verified) return nameChoices(progress.nameChoices);
    if (!mapsLink && !progress.candidates) {
      progress.identification ??= {};
      readByAI = true;
      progress.candidates = await identify(false);
      // Our venues first: a venue The Unsaved already has needs no Google check and no web search.
      if (!progress.skipKnown) {
        stage = 'lookup';
        const ours = await fromOurVenues(progress.candidates, progress, url);
        stage = 'identify';
        if (ours) return ours;
      }
      if (!hasAddressEvidence(progress.candidates)) {
        // Name first: Google's search for the venue name (ranked near the phone) before any AI guess about where it is.
        if (!progress.nameSearched) {
          progress.nameSearched = true;
          stage = 'lookup';
          let byName: Awaited<ReturnType<typeof findByName>> = null;
          try {
            byName = await findByName(progress.candidates, progress.identification, url, progress.attemptId);
          } catch (cause) {
            console.warn('[ai-save] name search failed; carrying on as before', cause);
          }
          stage = 'identify';
          if (byName && 'venue' in byName && regionOnly(byName.venue.name, byName.venue.address)) {
            return areaResult(byName.venue.name, progress, progress.candidates[0]?.type);
          }
          if (byName && 'venue' in byName) {
            progress.verified = byName.venue;
            progress.candidates = [{ ...byName.venue, order: 1, tags: byName.venue.tags ?? [] }];
            return { venue: progress.verified, candidates: progress.candidates };
          }
          if (byName) {
            progress.nameChoices = byName.choices;
            return nameChoices(byName.choices);
          }
        }
        progress.searched = true;
        progress.candidates = keepEveryVenue(progress.candidates, await identify(true));
      }
    }
    if (!mapsLink && progress.candidates?.length) progress.finding = 'done';
    // A post that names several venues: check each one, and let the user tick which to save.
    if (!mapsLink && !progress.verified && (progress.rows || (progress.candidates?.length ?? 0) > 1)) {
      stage = 'verify';
      // findBranches changes nothing unless every venue lacks an address (see aiSaveBranches).
      progress.rows ??= await findBranches(await verifyEach((progress.candidates ?? []).slice(0, MAX_VENUES), url, progress.attemptId, progress.identification),
        progress.identification, url, progress.attemptId, MAX_VENUES);
      return { rows: progress.rows, candidates: progress.candidates ?? [] };
    }
    if (!progress.verified) {
      stage = 'verify';
      let candidates = progress.candidates ?? [];
      for (;;) {
        if (!mapsLink && !candidates.length) {
          progress.candidates = undefined;
          return { candidates, issue: { stage: 'identify', retryable: true } };
        }
        const candidate = candidates.length === 1 ? candidates[0] : undefined;
        const details = mapsLink && !candidate ? { url: link } : candidate?.address && !candidate.requiresManualCorrection
          ? {
            name: candidate.name, address: candidate.address, outdoor: candidate.type === 'activity',
            addressFromSource: hasSourceAddress(progress.identification, candidate.address),
          } : null;
        if (!details) return { candidates, issue: { stage, retryable: false, reason: 'needs_review' } };
        const check = await verifyVenuePlaceDetailed(details, progress.attemptId);
        const match = check.match;
        if (!match) {
          // The plain AI named a venue Google cannot match: ask the AI with web search once, then check Google again.
          // Only for what the AI itself read in this call, never for details the user corrected.
          if (readByAI && !progress.searched && !mapsLink && (check.reason ?? 'no_match') === 'no_match') {
            progress.searched = true;
            progress.finding = undefined;
            stage = 'identify';
            const retry = await identify(true);
            progress.finding = 'done';
            stage = 'verify';
            if (hasAddressEvidence(retry) && !sameVenues(retry, candidates)) {
              candidates = retry;
              progress.candidates = retry;
              continue;
            }
          }
          // Google's places for this search are the choices to offer; nothing is saved from them automatically.
          const choices: ExtractedVenueItem[] = check.candidates.map((place, index) => ({
            name: place.name, address: place.address, type: place.type ?? candidate?.type ?? 'food',
            order: index + 1, tags: [], lat: place.lat, lon: place.lon, venueToken: place.venueToken,
          }));
          return {
            candidates: choices.length ? choices : candidates,
            choices,
            issue: { stage, retryable: false, reason: check.reason ?? 'no_match', ...(check.weak ? { weak: true } : {}) },
          };
        }
        if (regionOnly(match.name, match.address)) return areaResult(match.name, progress, candidate?.type);
        // Google confirms the place exists; whether the post names it is a separate question.
        const mentioned = mentionedInSource(progress.identification, candidate?.name ?? match.name, match.name);
        progress.verified = {
          name: match.name, address: match.address, link,
          type: match.type ?? candidate?.type ?? 'activity', lat: match.lat, lon: match.lon, tags: candidate?.tags ?? [],
          venueToken: match.venueToken, ...(mentioned ? {} : { mentioned: false }),
        };
        progress.candidates ??= [{ ...progress.verified, order: 1, tags: [] }];
        break;
      }
    }
    return { venue: progress.verified, candidates: progress.candidates ?? [] };
  } catch (cause) {
    const candidates = progress.candidates ?? [];
    if (cause instanceof ProviderUnavailableError) {
      if (cause.reason === 'attempt_expired' || cause.reason === 'attempt_limit') {
        // The server will not take this id again, so the next try is a new attempt.
        progress.attemptId = undefined;
        if (link) await forgetAttempt(link);
      }
      // Retrying the identical request can never succeed once it was already seen.
      return {
        candidates,
        issue: { stage, cause, retryable: cause.reason !== 'duplicate', reason: cause.reason, retryAfterSeconds: cause.retryAfterSeconds },
      };
    }
    return { candidates, issue: { stage, cause, retryable: true } };
  }
}

export { shareRecommendationOrigin };

const SHARE_PHOTO_WAIT_MS = 6000;

/** Asks the server to look up a photo for a link's preview. The share goes ahead without one if this fails or is slow. */
async function lookUpPhoto(what: { recommendation_id: string; venue_token?: string } | { venue_id: string }): Promise<void> {
  try {
    await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/venue-photo`, {
      method: 'POST',
      headers: await edgeAuthHeaders(),
      body: JSON.stringify(what),
      signal: AbortSignal.timeout(SHARE_PHOTO_WAIT_MS),
    });
  } catch (cause) {
    console.warn('[ai-save] shared without a photo', cause);
  }
}

type OwnSave = { id: string; venue_id: string | null; photo_url: string | null; photo_checked_at: string | null };

/** The sharer's own save of this venue that is linked to the shared one, if any. */
async function myLinkedSave(venue: PublicVenue): Promise<OwnSave | null> {
  const { data, error } = await supabase.from('saved_venues').select('id, venue_id, photo_url, photo_checked_at')
    .eq('name', venue.name).eq('address', venue.address).limit(5);
  if (error) throw error;
  return ((data ?? []) as OwnSave[]).find(row => row.venue_id) ?? null;
}

/**
 * The shared venue for a Google place that hasn't been saved, from its signed stamp. The stamp goes under its own name,
 * so a server without this option refuses it rather than saving the venue.
 */
async function sharedVenueForStamp(shareToken: string, category: string): Promise<string | null> {
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/save-verified-venue`, {
    method: 'POST', headers: await edgeAuthHeaders(), body: JSON.stringify({ shareToken, category }), signal: AbortSignal.timeout(SHARE_PHOTO_WAIT_MS),
  });
  const id = res.ok ? (await res.json().catch(() => null))?.venue_id : null;
  return typeof id === 'string' ? id : null;
}

/**
 * The one page everyone shares for this place, or null when it has none we can open: then a separate link is published,
 * as before. Never matched by name alone: only the venue's own id, the sharer's linked save, or Google's signed stamp.
 */
async function sharedPage(venue: PublicVenue & Pick<SharedVenue, 'venueToken' | 'knownVenueId'>): Promise<string | null> {
  const quiet = (cause: unknown) => { console.warn('[ai-save] shared venue page unavailable', cause); return null; };
  const own = await myLinkedSave(venue).catch(quiet);
  const id = venue.knownVenueId ?? own?.venue_id
    ?? (venue.venueToken ? await sharedVenueForStamp(venue.venueToken, categoryOf({ type: venue.type, tags: [], name: venue.name })).catch(quiet) : null);
  const page = await openSharedVenue(id);
  if (!page) return null;
  // Before the link goes out, so the chat app's preview has the photo. The same lookup the sharer's own venue card makes.
  if (!page.photo_url && own && own.venue_id === page.id && !own.photo_checked_at) await lookUpPhoto({ venue_id: own.id });
  return sharedPlacePath({ id: page.id, name: page.name ?? venue.name }, venue.link);
}

/**
 * The link to a Google place's one shared page, made if nobody has saved or shared it yet (Quick Find's Share).
 * Null when it has no page that can be opened.
 */
export async function sharedPageLink(venue: PublicVenue & Pick<SharedVenue, 'venueToken'>): Promise<string | null> {
  const origin = shareRecommendationOrigin();
  const page = origin && await sharedPage(venue);
  return page ? origin + page : null;
}

/**
 * The public link for a venue. A Google-confirmed venue sends its one shared page (sharedPage); anything else keeps a
 * link of its own, so a wrong address can't spread. `unverified` adds a flag the public page reads to say Google has not confirmed the address;
 * the flag only changes a label, never what is shown about the venue.
 */
export async function publishVenue({ name, address, type, link, venueToken, knownVenueId }: PublicVenue & Pick<SharedVenue, 'venueToken' | 'knownVenueId'>, savedVenueId?: string, options: { unverified?: boolean } = {}): Promise<string> {
  const origin = shareRecommendationOrigin();
  if (!origin) throw new Error('Public recommendation URL is unavailable.');
  const page = savedVenueId || options.unverified ? null : await sharedPage({ name, address, type, link, venueToken, knownVenueId });
  if (page) return origin + page;
  const { data, error } = savedVenueId
    ? await supabase.rpc('publish_venue_recommendation', { p_venue_id: savedVenueId })
    : await supabase.rpc('publish_standalone_venue_recommendation', { p_venue: { name, address, type, link } });
  if (error || typeof data !== 'string') throw error ?? new Error('No share link returned.');
  // Before the link goes out, so the chat app's preview has the photo. A confirmed address only: a guessed one
  // could show another place.
  if (!savedVenueId && !options.unverified) await lookUpPhoto({ recommendation_id: data, venue_token: venueToken });
  return origin + recommendationPath(data, import.meta.env.VITE_SUPABASE_URL === stagingSupabase) + (options.unverified ? '?u=1' : '');
}

export async function readPublicVenue(id: string): Promise<(PublicVenue & { photo_url?: string }) | null> {
  const { data, error } = await supabase.rpc('read_venue_recommendation', { p_id: id });
  if (error) throw error;
  if (!data) return null;
  const { name, address, type, link, photo_url } = data;
  return { name, address, type, link, ...(isPlacePhoto(photo_url) ? { photo_url } : {}) };
}

export function guestSave(id: string, venue: PublicVenue): void {
  localStorage.setItem('unsaved:guest-venue:' + id, JSON.stringify(venue));
}

export function readGuestSave(id: string): PublicVenue | null {
  try {
    return JSON.parse(localStorage.getItem('unsaved:guest-venue:' + id) ?? 'null') as PublicVenue | null;
  } catch {
    return null;
  }
}

/** Step one of a Quick Share: the optional message, on its own. */
export function sendRecommendationMessage(message: string) {
  return shareTextOnly('Venue recommendation', message);
}

/** Step two: the link alone, so the other app shows it as a preview card instead of a long address. */
export function sendRecommendationLink(url: string, title = 'Venue recommendation') {
  return shareOrCopy(title, '', url);
}

export function sendRecommendation(message: string, url: string) {
  return shareOrCopy('Venue recommendation', message, url);
}

export type { ExtractedVenueItem };
