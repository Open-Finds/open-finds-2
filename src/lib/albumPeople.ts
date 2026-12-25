import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchAlbumPeople, fetchPostComments, tagPhotoMate } from './supabase';
import { readCached, writeCached } from './cache';

type Tags = Record<string, string[]>;
/** Who is on each photo of an album, as it was last time until it is read; null when that isn't known. A tag shows at once and is saved behind the scenes. */
export function useAlbumPeople(postId: string) {
  const key = `album-people:${postId}`;
  const [tags, setTags] = useState<Tags | null>(() => readCached<Tags>(key) ?? null), [error, setError] = useState('');
  /** Changes on their way: until they are in, what is on screen is newer than what is read. */
  const queue = useRef<Promise<unknown>>(Promise.resolve()), waiting = useRef(0), live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const reload = useCallback(async () => {
    const now = Object.fromEntries((await fetchAlbumPeople(postId)).map((p) => [p.photo_id, p.people]));
    if (!live.current || waiting.current) return;
    writeCached(key, now); setTags(now);
  }, [postId, key]);
  useEffect(() => { void reload().catch(() => {}); }, [reload]);
  const show = (photo: string, person: string, on: boolean) => setTags((now) => ({ ...now, [photo]: [...(now?.[photo] ?? []).filter((id) => id !== person), ...(on ? [person] : [])] }));
  const tag = (photo: string, person: string, on: boolean) => {
    setError(''); show(photo, person, on); waiting.current++;
    queue.current = queue.current.then(async () => {
      try { await tagPhotoMate(photo, person, on); }
      catch { if (live.current) { show(photo, person, !on); setError('That tag could not be saved. Check your connection and try again.'); } }
      if (!--waiting.current) await reload().catch(() => {});
    });
  };
  return { tags, tag, reload, error, clearError: () => setError('') };
}

export type Words = { by: string; text: string };
/** The last two things said on one photo, or without one on the whole album. `newest` shows until they load. */
export function useLastWords(postId: string, photoId: string | null, count: number, newest: Words | null): Words[] {
  const [read, setRead] = useState<{ of: string; words: Words[] } | null>(null), of = `${photoId}:${count}`;
  useEffect(() => {
    if (!count || (count === 1 && photoId)) return;
    let live = true;
    fetchPostComments(postId, photoId ?? undefined).then((all) => { if (live) setRead({ of, words: all.slice(-2).map((c) => ({ by: c.is_own ? 'You' : c.display_name, text: c.body })) }); }, () => {});
    return () => { live = false; };
  }, [postId, photoId, count, of]);
  return read?.of === of && read.words.length ? read.words : newest ? [newest] : [];
}
