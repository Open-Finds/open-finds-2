import { useCallback, useRef, useState } from 'react';
import { moveAlbumPhoto, tagAlbumPhoto, type MemoryPlace, type MemoryStop } from './supabase';
import { samePlace } from './friendActivity';
import { keepPlaces, memoryProblem } from './memoryPlaces';
import type { Shot } from './albums';

type Shop = Pick<Shot, 'place_id' | 'place_name' | 'place_address'>;
/** A shop just chosen, before the album has given it an id. */
const NEW = 'new:';

/**
 * Which shop each photo is from. It shows at once and is saved behind the scenes, one after the other, so the next photo
 * never waits (founder, 25 Dec 2026: tagging was laggy). One that can't be saved goes back to what it was, and says so.
 */
export function useNameShops({ onPatch, onNewShop }: { onPatch: (id: string, next: Partial<Shot>) => void; /** The album has new shops: read it again. */ onNewShop?: () => Promise<void> }) {
  const [notice, setNotice] = useState<{ bad: boolean; text: string } | null>(null);
  /** Shops chosen just now, that the album may not know yet. */
  const [fresh, setFresh] = useState<MemoryPlace[]>([]);
  const queue = useRef<Promise<unknown>>(Promise.resolve()), waiting = useRef(0), isNew = useRef(false);
  /** What is saved for a photo that has a change on its way, and its newest change. */
  const saved = useRef(new Map<string, Shop>()), newest = useRef(new Map<string, number>()), count = useRef(0), kept = useRef(new Set<string>());
  const use = useRef({ onPatch, onNewShop });
  use.current = { onPatch, onNewShop };

  const name = useCallback((shot: Shot, to: MemoryStop | MemoryPlace | null) => {
    const place = to && !('id' in to) ? to : null, key = place && `${place.name}|${place.address}`.toLowerCase(), turn = ++count.current;
    if (!saved.current.has(shot.id)) saved.current.set(shot.id, { place_id: shot.place_id, place_name: shot.place_name, place_address: shot.place_address });
    newest.current.set(shot.id, turn); waiting.current++;
    setNotice(null);
    if (place) setFresh((now) => now.some((p) => samePlace(p, place)) ? now : [...now, place]);
    const shown = { place_name: to?.name ?? null, place_address: to?.address ?? null };
    use.current.onPatch(shot.id, { ...shown, place_id: !to ? null : 'id' in to ? to.id : NEW + key });
    const job = queue.current.then(async () => {
      let ok = true;
      try {
        let id: string | null = to && 'id' in to ? to.id : null;
        if (place) id = await tagAlbumPhoto(shot.id, place); else await moveAlbumPhoto(shot.id, id);
        saved.current.set(shot.id, { ...shown, place_id: id });
        if (newest.current.get(shot.id) === turn) use.current.onPatch(shot.id, { place_id: id });
        if (place) {
          isNew.current = true;
          if (!kept.current.has(key!)) { kept.current.add(key!); void keepPlaces([place]).then((all) => { if (!all) setNotice({ bad: false, text: 'Added here, but it could not be put in your venues.' }); }); }
        }
      } catch (e) {
        ok = false;
        if (newest.current.get(shot.id) === turn) use.current.onPatch(shot.id, saved.current.get(shot.id)!);
        setNotice({ bad: true, text: memoryProblem(e, `${to ? `${to.name} could not be saved on a photo.` : 'That could not be saved.'} Check your connection and try again.`) });
      }
      if (newest.current.get(shot.id) === turn) { newest.current.delete(shot.id); saved.current.delete(shot.id); }
      if (--waiting.current === 0 && isNew.current) { isNew.current = false; await use.current.onNewShop?.().catch(() => {}); }
      return ok;
    });
    queue.current = job;
    return job;
  }, []);
  /** Once everything so far is saved, or has failed. */
  const settled = useCallback(async () => { let last; do { last = queue.current; await last; } while (last !== queue.current); }, []);
  return { name, notice, fresh, settled };
}
export type NameShop = ReturnType<typeof useNameShops>['name'];
