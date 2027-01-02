import { isMemory, withoutRepeats } from './friendActivity';
import { localDate } from './planner';
import type { AlbumNews, FriendActivity } from './supabase';

const DAY = 86_400_000;
/** One card in "Your friends". */
export type News = { id: string; at: string } & (
  | { kind: 'album'; item: FriendActivity }
  /** Somewhere they went, with or without a review: everything one person did within a week. */
  | { kind: 'visits'; items: FriendActivity[]; /** They never said when. */ undated?: boolean }
  | { kind: 'event'; item: FriendActivity }
  | { kind: 'ranking' | 'comment'; news: AlbumNews });

/** A plan whose day has gone is old news. One with no day yet stays. */
export const stillOn = (item: FriendActivity) => item.kind !== 'event' || !item.event_date || item.event_date >= localDate();
/** Stars for one place, or a post from before albums. An album of several places is an album, whatever was rated in it. */
export const isReview = (item: FriendActivity) => item.kind === 'post' && (!isMemory(item) || (!!item.rating && (item.stops?.length ?? 0) < 2));

/**
 * What a mate did (founder, 26 Dec 2026): albums, visits and open events. Never what they saved, and not my own albums, which
 * are on You. My own open event stays: that is how it looks to them. There is no time limit (founder, 28 Dec 2026).
 */
export const isNews = (item: FriendActivity) => item.kind === 'event' ? !!item.can_open && stillOn(item)
  : !item.is_own && (item.kind === 'post' || item.kind === 'visited');

/**
 * The feed, newest first. One card for everything someone visited within a week, so nobody floods it; one for each person's
 * latest ranking of an album, and one for the latest comment on it. `more`: older pages are still to come, so a ranking or
 * comment from before the last one loaded waits for them.
 */
export function matesNews(all: FriendActivity[], albums: AlbumNews[], more: boolean): News[] {
  const out: News[] = [], last = all[all.length - 1]?.happened_at;
  for (const item of withoutRepeats(all).filter(isNews)) {
    if (item.kind === 'event') { out.push({ kind: 'event', id: item.item_id, at: item.happened_at, item }); continue; }
    if (item.kind === 'post' && !isReview(item)) { out.push({ kind: 'album', id: item.item_id, at: item.happened_at, item }); continue; }
    // Visits with no day of their own are one card for each person, saying "a while ago".
    const undated = item.kind === 'visited' && !item.dated;
    const card = out.find((n): n is Extract<News, { kind: 'visits' }> => n.kind === 'visits' && !!n.undated === undated && n.items[0].user_id === item.user_id && (undated || Date.parse(n.at) - Date.parse(item.happened_at) < 7 * DAY));
    if (card) card.items.push(item); else out.push({ kind: 'visits', id: item.item_id, at: item.happened_at, items: [item], ...(undated ? { undated } : {}) });
  }
  for (const news of albums) if (!more || !last || Date.parse(news.at) >= Date.parse(last)) out.push({ kind: news.kind, id: `${news.kind}:${news.post_id}:${news.user_id}`, at: news.at, news });
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
