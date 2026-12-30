import { useCallback, useEffect, useState } from 'react';
import { fetchFriends, type FriendWithProfile } from './supabase';
import { hasCached, useCachedState, useSignInBack } from './cache';

/** My friends and friend requests. Remembered between visits; the fresh list loads behind it. */
export function useFriends() {
  const [friends, setFriends] = useCachedState<FriendWithProfile[]>('friends', []);
  const [loading, setLoading] = useState(() => !hasCached('friends'));
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    if (!hasCached('friends')) setLoading(true);
    setFailed(false);
    try { setFriends(await fetchFriends()); } catch { setFailed(true); } finally { setLoading(false); }
  }, [setFriends]);
  useEffect(() => { void reload(); }, [reload]);
  useSignInBack(() => { void reload(); });
  return { friends, loading, failed, reload };
}
