import { useCallback, useEffect, useMemo, useState } from 'react';
import { allAlbums } from './allAlbums';
import { hasCached, useCachedState, useRefreshOnReturn } from './cache';
import { memoryPlacePhoto } from './friendActivity';
import { localDate } from './planner';
import { isVideo } from './postPhotos';
import { fetchAlbumFacts, type AlbumFact, type FriendActivity } from './supabase';

/** An album as a day out: the day it is from, and the plan it was made from. */
export type Outing = { id: string; title: string; day: string; /** Its last day, when it was several. */ dayEnd?: string | null; planId: string | null; /** Its pictures, not videos: private, so each needs a link. */ photos: string[]; /** Without photos: a picture of one of its places. */ placePhoto: string | null; item: FriendActivity };

/** The albums I am in, for the calendar and the page of a plan that is over. Kept on the phone; the pages work without them. */
export function useAlbumRecord(signedIn: boolean): { outings: Outing[]; /** False until they were read once. */ known: boolean; reload: () => void } {
  const [albums, setAlbums] = useCachedState<FriendActivity[]>('albums:record', []), [facts, setFacts] = useCachedState<AlbumFact[]>('albums:facts', []);
  const [known, setKnown] = useState(() => hasCached('albums:record') && hasCached('albums:facts'));
  const reload = useCallback(() => {
    if (!signedIn) return;
    Promise.all([allAlbums(), fetchAlbumFacts()]).then(([all, about]) => { setAlbums(all); setFacts(about); setKnown(true); }, () => {});
  }, [signedIn, setAlbums, setFacts]);
  useEffect(reload, [reload]);
  useRefreshOnReturn(reload);
  const outings = useMemo(() => albums.filter((a) => a.title).map((item): Outing => {
    const fact = facts.find((f) => f.post_id === item.item_id);
    return { id: item.item_id, title: item.title!, day: fact?.day_set ?? localDate(new Date(fact?.day ?? item.happened_at)), dayEnd: fact?.day_end, planId: fact?.plan_id ?? null,
      photos: (item.album ?? []).map((p) => p.photo).filter((p) => !isVideo(p)), placePhoto: memoryPlacePhoto(item), item };
  }), [albums, facts]);
  return { outings, known, reload };
}
