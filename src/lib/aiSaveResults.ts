import { supabase } from './supabase';

/**
 * AI Save results: one row per attempt, so the success rate can be tracked (table `ai_save_results`).
 * It records what AI Save did, how the venue was found, the signals that need no tap (the person edited the result, used
 * "None of these match", pasted a caption) and each venue the person marked wrong ('dislike'; a 'like' is an undone one, or a 👍 from before 17 Dec 2026). The post's caption is never stored.
 * Writing a result must never get in the way of saving a venue, so every failure here is swallowed.
 */

export type Platform = 'tiktok' | 'instagram' | 'facebook' | 'youtube' | 'maps' | 'website' | 'other';
export type PostKind = 'video' | 'photo' | 'post' | 'unknown';
export type Outcome = 'confirmed' | 'chosen' | 'searched' | 'unconfirmed' | 'manual' | 'multiple' | 'not_saved';
export type FoundBy = 'caption' | 'shared_text' | 'pasted_caption' | 'ai' | 'manual';
export type Rating = 'like' | 'dislike';
export type Reason = 'wrong_venue' | 'wrong_address' | 'missing_venue' | 'other';
/** What a search ended with, before the person did anything. */
export type SearchOutcome = 'found' | 'no_caption' | 'not_found' | 'service_problem' | 'limit' | 'already_saved';

export const SEARCH_OUTCOME_LABELS: Record<SearchOutcome | 'unfinished', string> = {
  found: 'Found a venue', no_caption: 'No caption', not_found: 'No venue in the post', service_problem: 'Service problem',
  limit: 'Hit a limit', already_saved: 'Already saved', unfinished: 'Cut off or still running',
};

/** The person's answer on one venue. */
export type FeedbackValue = { rating: Rating; reason?: Reason; note?: string };
/** That answer with the venue it was about, as the database holds it. */
export type VenueRating = FeedbackValue & { name: string; address: string };

export const REASON_LABELS: Record<Reason, string> = {
  wrong_venue: 'Wrong venue', wrong_address: 'Wrong address', missing_venue: 'Missed a venue', other: 'Something else',
};

/** A row as the database holds it. */
export type AiSaveResult = {
  user_id: string;
  attempt_id: string;
  created_at: string;
  updated_at: string;
  platform: Platform;
  post_kind: PostKind;
  link: string | null;
  outcome: Outcome;
  found_by: FoundBy;
  venue_name: string | null;
  /** The address the person saved. */
  venue_address: string | null;
  /** AI Save's first answer, before the person changed anything. */
  ai_venue_name: string | null;
  ai_venue_address: string | null;
  venue_count: number;
  saved_venue_id: string | null;
  edited: boolean;
  used_none_of_these: boolean;
  used_pasted_caption: boolean;
  duration_ms: number | null;
  rating: Rating | null;
  reason: Reason | null;
  note: string | null;
  /** What the search ended with; null while running, if cut off, or for rows from before 2 Dec 2026. */
  search_outcome: SearchOutcome | null;
  used_screenshots: boolean;
  /** One entry per venue rated. Missing on rows written before venues were rated one by one. */
  venue_ratings?: VenueRating[] | null;
  /** The last error code shown in this attempt (src/lib/aiSaveErrors.ts). Missing on rows from before 20 Dec 2026. */
  error_code?: string | null;
};

/** What the app sends. Fields left out are left as they are (so a later write cannot clear an earlier thumbs up). */
export type AiSaveResultInput = {
  attemptId: string;
  platform: Platform;
  postKind: PostKind;
  link?: string;
  outcome: Outcome;
  foundBy: FoundBy;
  venueName?: string;
  venueAddress?: string;
  /** AI Save's first answer, so a correction shows what was wrong (names and addresses only, never the caption). */
  aiVenueName?: string;
  aiVenueAddress?: string;
  venueCount?: number;
  savedVenueId?: string;
  edited: boolean;
  usedNoneOfThese: boolean;
  usedPastedCaption: boolean;
  durationMs?: number;
  rating?: Rating;
  reason?: Reason;
  note?: string;
  usedScreenshots?: boolean;
  /** The ratings on each venue. When given, they also decide the attempt's own rating (any 👎 makes it 👎). */
  venueRatings?: VenueRating[];
};

/** Which site a link is on, and whether it is a video, a photo post or unknown (a short link does not say). */
export function describeLink(link: string): { platform: Platform; postKind: PostKind } {
  let url: URL;
  try { url = new URL(link); } catch { return { platform: 'other', postKind: 'unknown' }; }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const path = url.pathname.toLowerCase();
  const on = (domain: string) => host === domain || host.endsWith('.' + domain);
  if (on('tiktok.com')) return { platform: 'tiktok', postKind: path.includes('/photo/') ? 'photo' : path.includes('/video/') ? 'video' : 'unknown' };
  if (on('instagram.com')) return { platform: 'instagram', postKind: /^\/(?:[^/]+\/)?(?:reels?|tv)\//.test(path) ? 'video' : /^\/(?:[^/]+\/)?p\//.test(path) ? 'post' : 'unknown' };
  if (on('facebook.com') || host === 'fb.watch' || host === 'fb.me') return { platform: 'facebook', postKind: path.includes('/reel') || path.includes('/watch') || host === 'fb.watch' ? 'video' : 'unknown' };
  if (on('youtube.com') || host === 'youtu.be') return { platform: 'youtube', postKind: 'video' };
  if (host === 'maps.app.goo.gl' || (on('google.com') && path.startsWith('/maps')) || host === 'goo.gl') return { platform: 'maps', postKind: 'unknown' };
  return { platform: 'website', postKind: 'unknown' };
}

type PostText = { ogDescription?: string | null; metaDescription?: string | null; oembedTitle?: string | null } | undefined;

/** Where the caption AI Save worked from came from: the server read it, TikTok sent it with the share, or the person pasted it. */
export function foundByFrom(meta: PostText, sharedCaption: string, pasted: boolean): FoundBy {
  if (pasted) return 'pasted_caption';
  const text = [meta?.ogDescription, meta?.oembedTitle, meta?.metaDescription].find(value => !!value?.trim())?.trim();
  if (!text) return 'ai';
  return sharedCaption && sharedCaption.trim() === text ? 'shared_text' : 'caption';
}

function clip(value: string | undefined, max: number): string | undefined {
  const text = value?.trim();
  return text ? text.slice(0, max) : undefined;
}

/**
 * The rating columns to write. Nothing at all when there is no rating (so an earlier one is left alone); a 👍 clears any
 * earlier reason and note, which the database only allows beside a 👎.
 */
function ratingColumns(input: AiSaveResultInput): Partial<Pick<AiSaveResult, 'rating' | 'reason' | 'note' | 'venue_ratings'>> {
  const rated = input.venueRatings ?? [];
  const overall: FeedbackValue | undefined = rated.find(item => item.rating === 'dislike') ?? rated[0]
    ?? (input.rating ? { rating: input.rating, reason: input.reason, note: input.note } : undefined);
  if (!overall) return {};
  const disliked = overall.rating === 'dislike';
  return {
    rating: overall.rating,
    reason: disliked ? overall.reason ?? null : null,
    note: disliked ? clip(overall.note, 200) ?? null : null,
    venue_ratings: rated.length ? rated.slice(0, 20).map(item => ({
      name: item.name.slice(0, 200), address: item.address.slice(0, 300), rating: item.rating,
      ...(item.rating === 'dislike' ? { reason: item.reason, note: clip(item.note, 200) } : {}),
    })) : undefined,
  };
}

/** Saves (or updates) this attempt's result. True when it was written; never throws. */
export async function recordAiSaveResult(input: AiSaveResultInput): Promise<boolean> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return false;
    const row = {
      user_id: session.user.id,
      attempt_id: input.attemptId,
      platform: input.platform,
      post_kind: input.postKind,
      link: clip(input.link, 2048),
      outcome: input.outcome,
      found_by: input.foundBy,
      venue_name: clip(input.venueName, 200),
      venue_address: clip(input.venueAddress, 500),
      ai_venue_name: clip(input.aiVenueName, 200),
      ai_venue_address: clip(input.aiVenueAddress, 500),
      venue_count: Math.max(0, Math.min(20, input.venueCount ?? 1)),
      saved_venue_id: input.savedVenueId,
      edited: input.edited,
      used_none_of_these: input.usedNoneOfThese,
      used_pasted_caption: input.usedPastedCaption,
      duration_ms: input.durationMs === undefined ? undefined : Math.max(0, Math.min(3_600_000, Math.round(input.durationMs))),
      ...ratingColumns(input),
      used_screenshots: input.usedScreenshots || undefined,
    };
    const { error } = await supabase.from('ai_save_results').upsert(row, { onConflict: 'user_id,attempt_id' });
    if (error) { console.warn('[ai-save] result not recorded', error.code ?? error.message); return false; }
    return true;
  } catch (cause) {
    console.warn('[ai-save] result not recorded', cause);
    return false;
  }
}

/**
 * Writes the attempt's row the moment its search starts, so an attempt that finds nothing and is closed still counts.
 * Never overwrites a row that already exists (opening the same attempt again keeps what it recorded). Never throws.
 */
export async function recordAiSaveStart(input: { attemptId: string; link: string }): Promise<boolean> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return false;
    const { platform, postKind } = describeLink(input.link);
    const { error } = await supabase.from('ai_save_results').upsert({
      user_id: session.user.id, attempt_id: input.attemptId, platform, post_kind: postKind,
      link: clip(input.link, 2048), outcome: 'not_saved', found_by: 'ai',
    }, { onConflict: 'user_id,attempt_id', ignoreDuplicates: true });
    if (error) { console.warn('[ai-save] start not recorded', error.code ?? error.message); return false; }
    return true;
  } catch (cause) {
    console.warn('[ai-save] start not recorded', cause);
    return false;
  }
}

/** Adds what the search ended with to the attempt's row (written by recordAiSaveStart). Leaves the outcome alone. Never throws. */
export async function recordAiSaveSearch(input: {
  attemptId: string; searchOutcome: SearchOutcome; foundBy: FoundBy; aiVenueName?: string; aiVenueAddress?: string;
  venueCount: number; durationMs: number;
  /** Venues found among our own (no Google, no web search), and whether the AI with web search ran: to measure the saving. */
  fromOurVenues?: number; usedWebSearch?: boolean;
}): Promise<boolean> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return false;
    const { error } = await supabase.from('ai_save_results').update({
      search_outcome: input.searchOutcome,
      found_by: input.foundBy,
      ai_venue_name: clip(input.aiVenueName, 200) ?? null,
      ai_venue_address: clip(input.aiVenueAddress, 500) ?? null,
      venue_count: Math.max(0, Math.min(20, input.venueCount)),
      duration_ms: Math.max(0, Math.min(3_600_000, Math.round(input.durationMs))),
      // Written only when there is something to say, so an app running before migration 20261203150000 still records the rest.
      ...(input.fromOurVenues ? { from_our_venues: Math.max(0, Math.min(20, input.fromOurVenues)) } : {}),
      ...(input.usedWebSearch ? { used_web_search: true } : {}),
    }).eq('user_id', session.user.id).eq('attempt_id', input.attemptId);
    if (error) { console.warn('[ai-save] search not recorded', error.code ?? error.message); return false; }
    return true;
  } catch (cause) {
    console.warn('[ai-save] search not recorded', cause);
    return false;
  }
}

/**
 * Notes on the attempt's row the error code the person was shown (see src/lib/aiSaveErrors.ts), so a report of "it
 * didn't work" can be looked up. The last code wins. Never throws.
 */
export async function recordAiSaveError(input: { attemptId: string; code: string }): Promise<boolean> {
  try {
    if (!/^[A-Z][A-Z0-9-]{1,31}$/.test(input.code)) return false;
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return false;
    const { error } = await supabase.from('ai_save_results').update({ error_code: input.code })
      .eq('user_id', session.user.id).eq('attempt_id', input.attemptId);
    if (error) { console.warn('[ai-save] error code not recorded', error.code ?? error.message); return false; }
    return true;
  } catch (cause) {
    console.warn('[ai-save] error code not recorded', cause);
    return false;
  }
}

/** Attempts have been recorded from the moment they start since this time; older rows exist only for saves and thumbs. */
export const ATTEMPTS_RECORDED_FROM = '2026-12-01T01:00:00Z';

/** Rows recorded from the start of their attempt, so they include searches that found nothing. */
export const fromStart = (rows: AiSaveResult[]) => rows.filter(row => row.created_at >= ATTEMPTS_RECORDED_FROM);

/** Whether an attempt ended with a venue saved: through AI Save itself or from screenshots. */
export const wasSaved = (row: Pick<AiSaveResult, 'outcome' | 'used_screenshots'>) => row.outcome !== 'not_saved' || row.used_screenshots;

/** Of every attempt started (since ATTEMPTS_RECORDED_FROM), how many ended with a venue saved. */
export function savedRate(rows: AiSaveResult[]): number | null {
  const started = fromStart(rows);
  return percent(started.filter(wasSaved).length, started.length);
}

/** How the searches started since ATTEMPTS_RECORDED_FROM ended. `unfinished`: cut off, or still running. */
export function searchOutcomes(rows: AiSaveResult[]): Partial<Record<SearchOutcome | 'unfinished', number>> {
  const counts: Partial<Record<SearchOutcome | 'unfinished', number>> = {};
  for (const row of fromStart(rows)) {
    const key = row.search_outcome ?? 'unfinished';
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/** The latest results, newest first, for the admin page (the database only lets an admin read everyone's). */
export async function fetchAiSaveResults(limit = 1000): Promise<AiSaveResult[]> {
  const { data, error } = await supabase.from('ai_save_results').select('*').order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return (data ?? []) as AiSaveResult[];
}

/** How one result counts: the person's own thumb, else (an estimate) whether AI Save got it right without help. */
export type Verdict = 'right' | 'wrong' | 'helped' | 'unknown';

export function verdictOf(row: Pick<AiSaveResult, 'rating' | 'outcome' | 'edited' | 'used_none_of_these' | 'used_pasted_caption'>): Verdict {
  if (row.rating === 'like') return 'right';
  if (row.rating === 'dislike') return 'wrong';
  if (row.outcome === 'not_saved' || row.outcome === 'multiple') return 'unknown';
  if ((row.outcome === 'confirmed' || row.outcome === 'chosen') && !row.edited && !row.used_none_of_these && !row.used_pasted_caption) return 'right';
  return 'helped';
}

export type Tally = { total: number; likes: number; dislikes: number; right: number; helped: number; wrong: number; unknown: number };

const emptyTally = (): Tally => ({ total: 0, likes: 0, dislikes: 0, right: 0, helped: 0, wrong: 0, unknown: 0 });

/** `likes` and `dislikes` count venues; the verdict counts the attempt. */
function add(tally: Tally, row: AiSaveResult) {
  tally.total++;
  for (const { rating } of row.venue_ratings?.length ? row.venue_ratings : row.rating ? [{ rating: row.rating }] : []) {
    if (rating === 'like') tally.likes++; else tally.dislikes++;
  }
  tally[verdictOf(row)]++;
}

/** The share of `part` in `whole`, as a whole percent, or null when there is nothing to divide by. */
export const percent = (part: number, whole: number): number | null => (whole > 0 ? Math.round((part / whole) * 100) : null);

/** An estimate over all results: right without help, out of those that are not unknown. Includes the thumbs. */
export const rightFirstTimeRate = (tally: Tally) => percent(tally.right, tally.right + tally.helped + tally.wrong);

export type Summary = { all: Tally; byGroup: Record<string, Tally>; byFoundBy: Record<string, Tally> };

export function summarize(rows: AiSaveResult[]): Summary {
  const summary: Summary = { all: emptyTally(), byGroup: {}, byFoundBy: {} };
  for (const row of rows) {
    add(summary.all, row);
    const group = row.post_kind === 'unknown' ? row.platform : `${row.platform} ${row.post_kind}`;
    add(summary.byGroup[group] ??= emptyTally(), row);
    add(summary.byFoundBy[row.found_by] ??= emptyTally(), row);
  }
  return summary;
}

const csvCell = (value: string) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

/** Each venue marked 👎 (older rows hold one 👎 for the whole attempt). */
export function dislikedVenues(rows: AiSaveResult[]) {
  return rows.flatMap(row => {
    if (row.venue_ratings?.length) {
      return row.venue_ratings.filter(item => item.rating === 'dislike')
        .map((item, index) => ({ row, key: `${row.user_id}:${row.attempt_id}:${index}`, name: item.name, reason: item.reason, note: item.note }));
    }
    return row.rating === 'dislike'
      ? [{ row, key: `${row.user_id}:${row.attempt_id}`, name: row.venue_name ?? undefined, reason: row.reason ?? undefined, note: row.note ?? undefined }] : [];
  });
}

/**
 * The 👎 venues as rows for docs/save-venues-test-set.csv (id,link,platform,case_type,expected_venues,
 * expected_location_from_founder,category,seen_on_staging,notes), so a failure becomes a test case. The expected venue
 * is left for the founder to fill in.
 */
export function testSetRows(rows: AiSaveResult[], firstId = 1): string[] {
  return dislikedVenues(rows).filter(({ row }) => row.link).map(({ row, name, reason, note }, index) => [
    String(firstId + index), row.link ?? '', row.platform, reason ?? 'disliked', '', '', '',
    `${row.created_at.slice(0, 10)} marked wrong: ${name ?? 'nothing'} (${row.outcome}, ${row.found_by})`,
    note ?? '',
  ].map(csvCell).join(','));
}
