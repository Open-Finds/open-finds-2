import { useEffect, useRef, useState } from 'react';
import { fetchPlaceReviews } from '../lib/placeSocial';
import { WriteReview } from './PlaceReviews';
import { StarPicker } from './ReviewFields';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/**
 * They have just been somewhere (founder, 30 Dec 2026): the moment they know most about it, so it asks for stars, a few words and photos.
 * Nothing has to be filled in. A place that is not shared with others yet has only my own stars. Somebody who reviewed it before is not asked.
 */
export function VisitedWindow({ name, placeId, stars, onStars, onReviewed, onClose }: {
  name: string; /** The shared place, for a review with photos. */ placeId: string | null; /** My own stars so far. */ stars: number | null;
  /** My own stars, where there is no review to write. */ onStars: (stars: number) => Promise<void>; onReviewed: () => void; onClose: () => void;
}) {
  const [ready, setReady] = useState(!placeId), [picked, setPicked] = useState(stars ?? 0), close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!placeId) return;
    let live = true;
    fetchPlaceReviews(placeId).then((rows) => { if (!live) return; if (rows.some((r) => r.is_own)) close.current(); else setReady(true); }, () => { if (live) close.current(); });
    return () => { live = false; };
  }, [placeId]);
  if (!ready) return null;
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className="max-w-sm">
    <DialogHeader><DialogTitle className="pr-8 [overflow-wrap:anywhere]">How was {name}?</DialogTitle>
      <DialogDescription>{placeId ? 'Marked as visited. Tell others how it was, or add your photos.' : 'Marked as visited. Your friends can see your stars.'}</DialogDescription></DialogHeader>
    {placeId ? <WriteReview bare placeId={placeId} name={name} startStars={stars ?? 0} links={{}} cancel="Not now" onCancel={onClose} onDone={onReviewed} />
      : <><StarPicker value={picked} onPick={(n) => { setPicked(n); void onStars(n).then(onClose); }} />
        <button type="button" className="btn-ghost w-full" onClick={onClose}>Not now</button></>}
  </DialogContent></Dialog>;
}
