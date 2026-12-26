import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchAlbumRankings, saveAlbumRanks, type AlbumRankings, type FriendActivity, type MemoryStop } from './supabase';
import { facesOf } from './albums';
import { readCached, writeCached } from './cache';
import type { Ranked, Ranker } from './ranking';

const withList = (all: AlbumRankings, id: string, list: Ranked[]): AlbumRankings => ({ ...all, lists: [...all.lists.filter((l) => l.id !== id), { id, list }] });
/** Everyone's own ranking of an album, as it was last time until it is read. Mine shows at once and is saved behind the scenes. */
export function useAlbumRanks(item: FriendActivity, me: string, stops: MemoryStop[]) {
  const post = item.item_id, key = `album-ranks:${post}`;
  const [all, setAll] = useState<AlbumRankings | null>(() => readCached<AlbumRankings>(key) ?? null), [error, setError] = useState('');
  const saved = useRef<Ranked[]>([]), next = useRef<Ranked[] | null>(null), saving = useRef(false), live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const reload = useCallback(async () => {
    const now = await fetchAlbumRankings(post);
    if (!live.current) return;
    writeCached(key, now);
    // Mine is newer here while it is on its way.
    if (!saving.current) { saved.current = now?.lists.find((l) => l.id === me)?.list ?? []; setAll(now); }
    else setAll((was) => now && withList(now, me, was?.lists.find((l) => l.id === me)?.list ?? []));
  }, [post, key, me]);
  useEffect(() => { void reload().catch(() => {}); }, [reload]);
  /** Quick changes are saved one after the other, and only the newest matters. */
  const rank = async (list: Ranked[]) => {
    const show = (mine: Ranked[]) => setAll((now) => now && withList(now, me, mine));
    show(list); setError(''); next.current = list;
    if (saving.current) return;
    saving.current = true;
    try { while (next.current) { const now: Ranked[] = next.current; next.current = null; await saveAlbumRanks(post, now); saved.current = now; } }
    catch { next.current = null; show(saved.current); setError('That could not be saved. Check your connection and try again.'); }
    saving.current = false;
  };
  const inside = item.is_own || !!item.is_member, faces = facesOf(item, me);
  // Me first, then whoever made it. Shops can leave the album after they were ranked.
  const rankers: Ranker[] = !all ? [] : [...faces.filter((f) => f.me), ...faces.filter((f) => !f.me)]
    .map((f) => ({ ...f, host: f.id === item.user_id, list: (all.lists.find((l) => l.id === f.id)?.list ?? []).filter((r) => stops.some((s) => s.id === r.id)) }))
    .filter((r) => inside || r.list.length > 0);
  return { lists: all && { tiers: all.tiers, numbers: all.numbers }, rankers, mine: rankers.find((r) => r.me)?.list ?? [], rank, reload, error };
}
