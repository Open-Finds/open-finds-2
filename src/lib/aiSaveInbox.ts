import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { UserFacingError } from './aiShared';
import type { SharedVenueProgress, SharedVenueResult } from './aiSave';
import type { VenueRating } from './aiSaveResults';
import type { SavedVenue } from './supabase';

/**
 * AI Save results waiting for the user to confirm, shown under Notifications. Kept on this phone, per account, with no time
 * limit: an entry goes when its venue is saved or the user removes it. A post with several venues stays a day after the
 * last one is saved, so each can still be shared or planned (founder, 23 Dec 2026). The share screen and the app are separate screens of
 * the same app, so they read the same storage. Nothing is saved to My Venues from here without the user's tap. Every storage
 * failure is silent: AI Save still works without the list.
 */
export type AiSaveItem = {
  link: string;
  sharedText?: string;
  /** When the search started. */
  at: number;
  /** False while searching (or when the search was cut off before it finished). */
  finished: boolean;
  result?: SharedVenueResult;
  progress?: SharedVenueProgress;
  /** The wording of a problem the user can read, kept because an error object cannot be stored. */
  message?: string;
  /** A post with several venues: the ones already saved, by their place in `result.rows`. */
  saved?: Record<number, SavedVenue>;
  /** The person's like or dislike on each venue, by its place in the list (0 for a single venue). */
  ratings?: Record<number, VenueRating>;
  /** The AI Save results row these ratings belong to, so reopening a draft updates it instead of adding another. */
  resultId?: string;
  /** MD's Settings (tracker 2): shared while signed out, kept on the phone, added after signing in. */
  pending?: boolean;
  /** When every venue of a list was saved. It leaves DONE_MS later. */
  doneAt?: number;
};

/** How long a list whose venues are all saved stays under Notifications. */
export const DONE_MS = 24 * 60 * 60 * 1000;

/** Android lets a search run in the background for about three minutes; after that an unfinished one has stopped. */
export const SEARCH_LIMIT_MS = 3.5 * 60 * 1000;
const PREFIX = 'unsaved:ai-save-inbox:';
const CHANGED = 'ai-save-inbox';

export function readInbox(owner: string): AiSaveItem[] {
  try {
    const items = JSON.parse(localStorage.getItem(PREFIX + owner) ?? '[]');
    return Array.isArray(items) ? items.filter(item => typeof item?.link === 'string' && typeof item.at === 'number'
      && !(typeof item.doneAt === 'number' && Date.now() - item.doneAt >= DONE_MS)) : [];
  } catch {
    return [];
  }
}

async function change(link: string, next?: AiSaveItem): Promise<void> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    const rest = readInbox(session.user.id).filter(item => item.link !== link);
    localStorage.setItem(PREFIX + session.user.id, JSON.stringify(next ? [next, ...rest] : rest));
    window.dispatchEvent(new Event(CHANGED));
  } catch { /* storage unavailable or full */ }
}

/** Page text is the bulky part and is not needed to show or confirm a result. */
function lighter(progress: SharedVenueProgress): SharedVenueProgress {
  const kept: SharedVenueProgress = { ...progress };
  // An attempt id expires after 30 minutes, and "already saved" is looked up again.
  delete kept.attemptId;
  delete kept.checkedSaved;
  delete kept.finding;
  const metadata = kept.identification?.metadata;
  if (metadata) kept.identification = { ...kept.identification, metadata: { ...metadata, rawText: null, jsonLd: null, oembedHtml: null } };
  return kept;
}

export function putInInbox(item: AiSaveItem): Promise<void> {
  const cause = item.result?.issue?.cause;
  return change(item.link, {
    ...item,
    progress: item.progress && lighter(item.progress),
    result: item.result?.issue ? { ...item.result, issue: { ...item.result.issue, cause: undefined } } : item.result,
    message: cause instanceof UserFacingError ? cause.message : item.message,
  });
}

export const removeFromInbox = (link: string): Promise<void> => change(link);

/** This account's waiting result for a link, if there is one. */
export async function findInInbox(link: string): Promise<AiSaveItem | undefined> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    return session ? readInbox(session.user.id).find(item => item.link === link) : undefined;
  } catch {
    return undefined;
  }
}

/** The user has worked on this list (saved or rated part of it), so sharing the link again opens it as it was. */
export const hasUserWork = (item: AiSaveItem): boolean => item.finished && !!item.result?.rows?.length
  && !!(item.resultId || Object.keys(item.saved ?? {}).length || Object.keys(item.ratings ?? {}).length);

/** The stored result as AI Save first returned it. */
export function storedResult({ result, message }: AiSaveItem): SharedVenueResult | undefined {
  if (!result?.issue || !message) return result;
  return { ...result, issue: { ...result.issue, cause: new UserFacingError(message) } };
}

export function describeItem(item: AiSaveItem, now = Date.now()): { title: string; body: string; ready: boolean } {
  if (!item.finished && item.pending) return { title: 'Shared while signed out', body: 'Tap to find the venue.', ready: true };
  if (!item.finished) {
    return now - item.at < SEARCH_LIMIT_MS
      ? { title: 'AI Save is searching', body: 'The result will appear here.', ready: false }
      : { title: "AI Save didn't finish", body: 'Tap to search again.', ready: true };
  }
  const { venue, rows, choices } = item.result ?? {};
  const done = Object.keys(item.saved ?? {}).length;
  if (rows?.length && item.doneAt) return { title: `${rows.length} venues saved`, body: 'Tap to share or plan them.', ready: true };
  if (rows?.length && done) return { title: `${rows.length - done} of ${rows.length} venues still to save`, body: 'Tap to finish saving them.', ready: true };
  if (venue) return { title: venue.name, body: 'Ready to check and save.', ready: true };
  if (rows?.length) return { title: `${rows.length} venues found`, body: 'Ready to choose and save.', ready: true };
  if (choices?.length) return { title: 'Confirm the venue', body: 'Choose the right place to save.', ready: true };
  // The post names a venue that still needs checking: say so, not "No venue found".
  const named = item.result?.issue?.reason === 'needs_review' ? item.result.candidates?.[0] : undefined;
  if (named) return { title: named.name, body: 'Check the details, then save.', ready: true };
  return { title: 'No venue found', body: 'Tap to search for it yourself.', ready: true };
}

export function useAiSaveInbox(owner: string | undefined): AiSaveItem[] {
  const read = useCallback(() => (owner ? readInbox(owner) : []), [owner]);
  const [items, setItems] = useState(read);
  useEffect(() => {
    const refresh = () => setItems(read());
    refresh();
    // The share screen writes from outside this screen, so also look again on return and every so often.
    window.addEventListener(CHANGED, refresh);
    window.addEventListener('storage', refresh);
    document.addEventListener('visibilitychange', refresh);
    const timer = setInterval(refresh, 15_000);
    return () => {
      window.removeEventListener(CHANGED, refresh);
      window.removeEventListener('storage', refresh);
      document.removeEventListener('visibilitychange', refresh);
      clearInterval(timer);
    };
  }, [read]);
  return items;
}
