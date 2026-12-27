import { useState } from 'react';
import { Loader2, MapPin, X } from 'lucide-react';
import { createReview, POST_MAX, REVIEW_PHOTOS_MAX, type MemoryPlace } from '../lib/supabase';
import { keepPlaces, memoryProblem } from '../lib/memoryPlaces';
import { removePostPhotos, uploadPostPhotos } from '../lib/postPhotos';
import { suburbOf } from '../lib/venuePage';
import { ConfirmDialog } from './ConfirmDialog';
import { FullPage } from './FullPage';
import { PlaceSearch } from './PlaceSearch';
import { PhotoFields, StarPicker, type FormPhoto } from './ReviewFields';

/** One place I went to, stars, and photos and a few words if I like (founder, 25 and 26 Dec 2026), for all my friends. */
export function ReviewForm({ title = 'Photo review', userId, onBack, onShared }: { title?: string; userId: string; onBack: () => void; /** placeKept false: shared, but it could not be added to my venues. */ onShared: (placeKept: boolean) => void }) {
  const [place, setPlace] = useState<MemoryPlace | null>(null);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<FormPhoto[]>([]);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [leaving, setLeaving] = useState(false);
  const share = async () => {
    if (busy || adding) return;
    if (!place) { setError('Pick the place first.'); return; }
    if (!rating) { setError('Tap the stars to rate it.'); return; }
    setBusy(true); setError('');
    let sent: string[] = [];
    try {
      sent = await uploadPostPhotos(userId, photos.map((p) => p.blob!));
      await createReview({ place, rating, body, photos: sent });
    } catch (e) {
      void removePostPhotos(sent);
      setError(memoryProblem(e, 'Could not share. Check your connection and try again.'));
      setBusy(false);
      return;
    }
    onShared(await keepPlaces([place]));
  };
  const started = !!place || !!rating || !!body.trim() || photos.length > 0;

  return <FullPage title={title} onBack={() => { if (busy) return; if (started) setLeaving(true); else onBack(); }}
    footer={<>
      {error && <p role="alert" className="mb-2 text-small text-destructive-text">{error}</p>}
      <button type="button" className="btn-primary btn-lg w-full" disabled={busy || adding} onClick={() => void share()}>{busy && <Loader2 size={18} className="animate-spin" aria-hidden />}{busy ? 'Sharing…' : 'Share with friends'}</button>
    </>}>
    <section className="mt-5" aria-labelledby="review-place">
      <h2 id="review-place" className="text-label">Where was it?</h2>
      {place ? <p className="mt-2 flex items-center gap-2 rounded-lg bg-ai-soft py-1 pl-3 pr-1 text-ai-soft-foreground"><MapPin size={17} className="shrink-0" aria-hidden /><span className="min-w-0 flex-1"><span className="block font-semibold">{place.name}</span><span className="block text-small">{suburbOf(place.address)}</span></span>
          <button type="button" className="grid size-11 shrink-0 place-items-center" aria-label={`Change ${place.name}`} disabled={busy} onClick={() => setPlace(null)}><X size={18} aria-hidden /></button></p>
        : <div className="mt-2 rounded-lg border border-border bg-card p-3"><PlaceSearch chosen={[]} disabled={busy} onAdd={(p) => { setPlace(p); setError(''); }} /></div>}
    </section>
    <section className="mt-5">
      <h2 className="text-label">How was it?</h2>
      <div className="mt-1"><StarPicker value={rating} disabled={busy} onPick={(n) => { setRating(n); setError(''); }} /></div>
    </section>
    <div className="mt-5"><PhotoFields photos={photos} max={REVIEW_PHOTOS_MAX} disabled={busy} onChange={setPhotos} onBusy={setAdding} onProblem={setError} /></div>
    <label className="mt-5 block text-label" htmlFor="review-body">What should friends know? <span className="text-small font-normal text-muted-foreground">· optional</span></label>
    <textarea id="review-body" className="ux-field mt-2 min-h-24 w-full py-3" maxLength={POST_MAX} value={body} disabled={busy} onChange={(e) => setBody(e.target.value)} placeholder="Order the noodles, skip the dessert…" />
    <p className="mt-3 text-small text-muted-foreground">All your friends see it in Discover. The place goes in your places as visited.</p>
    <ConfirmDialog open={leaving} onOpenChange={setLeaving} title="Leave without sharing?" body="Your photos and words won't be kept." confirm="Leave" onConfirm={async () => onBack()} />
  </FullPage>;
}
