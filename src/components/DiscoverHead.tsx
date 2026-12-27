import { useCallback, useEffect, useLayoutEffect, type ReactNode } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCachedState, useRefreshOnReturn } from '../lib/cache';
import { friendsSeen, newestFromFriends } from '../lib/friendsNew';
import { fetchAlbumNews, fetchDiscoverFeed, type AlbumNews, type FriendActivity } from '../lib/supabase';
import { useFriends } from '../lib/useFriends';
import { PageTabs } from './ui/page-tabs';

export type DiscoverSide = 'find' | 'friends';

/**
 * The top of Discover, the same on both sides (founder, 27 Dec 2026). Our picks has no side of its own: a venue that pays
 * is one of the places in For you, and says so.
 */
export function DiscoverHead({ side, onSide, fresh, children }: { side: DiscoverSide; onSide: (side: DiscoverSide) => void; fresh?: boolean; /** Beside the bell. */ children?: ReactNode }) {
  return <header className="page-head page-head-bell"><h1 className="sr-only">Discover</h1>
    <div className="mr-auto min-w-0"><PageTabs label="Discover" value={side} onChange={onSide} options={[{ value: 'find', label: 'For you' }, { value: 'friends', label: 'Friends', fresh }]} /></div>{children}</header>;
}

/** The same over For you, where it also looks for anything new from friends. What it finds is ready when they go there. */
export function FindHead({ onSide }: { onSide: (side: DiscoverSide) => void }) {
  const { session } = useAuth(), userId = session?.user.id, { friends } = useFriends();
  const some = friends.some((f) => f.status === 'accepted');
  const [items, setItems] = useCachedState<FriendActivity[]>('discover:feed', []), [news, setNews] = useCachedState<AlbumNews[]>('discover:news', []);
  const look = useCallback(() => {
    if (!some || !userId) return;
    // Only a dot: with no signal there is none.
    fetchDiscoverFeed().then(setItems, () => {}); fetchAlbumNews().then(setNews, () => {});
  }, [some, userId, setItems, setNews]);
  useEffect(look, [look]);
  useRefreshOnReturn(look);
  return <DiscoverHead side="find" onSide={onSide} fresh={newestFromFriends(items, news, friends) > friendsSeen()} />;
}

/** Quick Find opens over For you and is drawn by the app itself, so its cards are kept (each set is a paid search). This says when it is on screen. */
export function FindShown({ onShown }: { onShown: (shown: boolean) => void }) {
  useLayoutEffect(() => { onShown(true); return () => onShown(false); }, [onShown]);
  return null;
}
