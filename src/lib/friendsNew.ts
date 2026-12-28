import { readCached, writeCached } from './cache';
import { matesNews } from './matesNews';
import type { AlbumNews, FriendActivity, FriendWithProfile } from './supabase';

/** The newest thing on Friends that was already looked at, on this phone. */
const SEEN = 'friends:seen';

/** When the newest thing a friend did happened: what the feed shows, or someone asking to be friends. Nothing of my own. */
export function newestFromFriends(items: FriendActivity[], albums: AlbumNews[], friends: Pick<FriendWithProfile, 'status' | 'direction' | 'created_at'>[] = []): number {
  // A visit with no day of its own is old: it is on the page, but it is not new.
  const news = matesNews(items.filter((i) => !i.is_own && (i.kind !== 'visited' || i.dated)), albums, false).map((n) => n.at);
  const asked = friends.filter((f) => f.status === 'pending' && f.direction === 'incoming').map((f) => f.created_at);
  return Math.max(0, ...[...news, ...asked].map((at) => Date.parse(at) || 0));
}
export const friendsSeen = () => readCached<number>(SEEN) ?? 0;
export function markFriendsSeen(at: number) { if (at > friendsSeen()) writeCached(SEEN, at); }
