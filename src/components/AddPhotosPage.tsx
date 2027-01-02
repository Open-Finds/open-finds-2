import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { MemoryStop } from '../lib/supabase';
import { usePickedPhotos, type Picked } from '../lib/pickedPhotos';
import { PHOTOS_AT_ONCE } from '../lib/postPhotos';
import { splitForAlbum } from '../lib/albumRoom';
import { PlaceChoice } from './PlaceChoice';
import { FullPage } from './FullPage';
import { PickedPhotos } from './PickedPhotos';
import { UploadBar } from './UploadBar';

/** Photos chosen for an album, to look over before they go in: crop them, leave one out, say where they are from. */
export function AddPhotosPage({ files, stops, room, videos, onAdd, onBack }: { files: File[]; stops: MemoryStop[]; /** How many more the album holds, and how many more of my videos: said before anything is sent. */ room: number; videos: number;
  /** Says why when they could not be added. */ onAdd: (photos: Picked[], place: MemoryStop | null, onSent: (sent: number, all: number) => void) => Promise<string | null>; onBack: () => void }) {
  const { picked, adding, error, setError, add, crop, remove } = usePickedPhotos(PHOTOS_AT_ONCE);
  const [place, setPlace] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [sent, setSent] = useState(0);
  const [{ fits, problem: leftOut }] = useState(() => splitForAlbum(files, Math.min(PHOTOS_AT_ONCE, room), videos));
  const begun = useRef(false);
  useEffect(() => { if (begun.current) return; begun.current = true; void add(fits, PHOTOS_AT_ONCE, ''); if (leftOut) setError(leftOut); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async () => {
    setBusy(true); setSent(0); setError('');
    const problem = await onAdd(picked, stops.find((s) => s.id === place) ?? null, setSent);
    if (problem) { setError(problem); setBusy(false); }
  };
  return <FullPage title="Add photos" onBack={() => { if (!busy) onBack(); }} footer={<>
    {error && <p role="alert" className="mb-2 text-center text-small text-destructive-text">{error}</p>}
    {(busy || adding) && <UploadBar done={busy ? sent : picked.length} all={busy ? picked.length : fits.length} words={busy ? 'Keep the app open until they are in.' : undefined} />}
    <button type="button" className="btn-primary btn-lg w-full" disabled={busy || adding || !picked.length} onClick={() => void send()}>{(busy || adding) && <Loader2 size={18} className="animate-spin" aria-hidden />}{busy ? picked.length > 1 ? sent < picked.length ? `Adding, ${sent} of ${picked.length} in` : 'Nearly there…' : 'Adding…' : adding ? fits.length > 1 ? `Getting ready, ${picked.length} of ${fits.length}` : 'Getting it ready…' : `Add ${picked.length === 1 ? 'it' : picked.length} to the album`}</button></>}>
    <p className="mt-2 text-small text-muted-foreground">Tap a photo to crop it.</p>
    <PickedPhotos picked={picked} disabled={busy} onCrop={crop} onRemove={remove}>{adding && <div className="grid aspect-square place-items-center rounded-md bg-muted"><Loader2 size={24} className="animate-spin text-muted-foreground" aria-hidden /></div>}</PickedPhotos>
    {stops.length > 0 && <section aria-label="Where were they taken?" className="mt-6"><h2 className="look-heading text-heading">Where were they taken?</h2><p className="mb-2 text-small text-muted-foreground">You can change it for each photo later.</p>
      <PlaceChoice stops={stops} chosen={place} disabled={busy} label="Where were they taken?" none={stops.length > 1 ? 'Different shops, or not sure' : 'Somewhere else, or not sure'} onChoose={(s) => setPlace(s?.id ?? null)} /></section>}
  </FullPage>;
}
