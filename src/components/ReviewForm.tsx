import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ImagePlus, Loader2, MapPin, Star, X } from 'lucide-react';
import { createReview, POST_MAX, REVIEW_PHOTOS_MAX, type MemoryPlace } from '../lib/supabase';
import { keepPlaces, memoryProblem } from '../lib/memoryPlaces';
import { removePostPhotos, smallerPhoto, uploadPostPhotos } from '../lib/postPhotos';
import { suburbOf } from '../lib/venuePage';
import { ConfirmDialog } from './ConfirmDialog';
import { FullPage } from './FullPage';
import { PlaceSearch } from './PlaceSearch';

const WORDS = ['', 'Skip it', 'Not great', 'Good', 'Really good', 'Must go'];

/** One place I went to, stars, and photos and a few words if I like (founder, 25 and 26 Dec 2026), for all my friends. */
export function ReviewForm({ title = 'Photo review', userId, onBack, onShared }: { title?: string; userId: string; onBack: () => void; /** placeKept false: shared, but it could not be added to my venues. */ onShared: (placeKept: boolean) => void }) {
  const [place, setPlace] = useState<MemoryPlace | null>(null);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [leaving, setLeaving] = useState(false);
  // The previews live in memory until the page closes.
  const previews = useRef<string[]>([]);
  useEffect(() => { const urls = previews; return () => urls.current.forEach((url) => URL.revokeObjectURL(url)); }, []);

  const addPhotos = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    const room = REVIEW_PHOTOS_MAX - photos.length;
    setAdding(true); setError(files.length > room ? `A review holds up to ${REVIEW_PHOTOS_MAX} photos.` : '');
    for (const file of files.slice(0, room)) {
      try {
        const blob = await smallerPhoto(file), url = URL.createObjectURL(blob);
        previews.current.push(url);
        setPhotos((now) => [...now, { blob, url }]);
      } catch (problem) { setError((problem as Error).message); }
    }
    setAdding(false);
  };
  const share = async () => {
    if (busy || adding) return;
    if (!place) { setError('Pick the place first.'); return; }
    if (!rating) { setError('Tap the stars to rate it.'); return; }
    setBusy(true); setError('');
    let sent: string[] = [];
    try {
      sent = await uploadPostPhotos(userId, photos.map((p) => p.blob));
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
      <div className="mt-1 flex flex-wrap items-center gap-x-3"><div role="radiogroup" aria-label="Rating" className="-ml-2 flex">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} out of 5`} disabled={busy} onClick={() => { setRating(n); setError(''); }}
        className={`grid size-12 place-items-center rounded-full ${n <= rating ? 'text-primary' : 'text-muted-foreground'}`}><Star size={30} fill={n <= rating ? 'currentColor' : 'none'} aria-hidden /></button>)}</div>
        <span className="text-small font-semibold text-primary-text">{WORDS[rating]}</span></div>
    </section>
    <div className="mt-5 grid grid-cols-4 gap-2">
      {photos.map(({ url }, i) => <div key={url} className="relative aspect-square"><img src={url} alt={`Your photo ${i + 1}`} className="size-full rounded-md object-cover" />
        <button type="button" className="absolute right-0 top-0 grid size-11 place-items-start justify-items-end p-1" aria-label={`Remove photo ${i + 1}`} disabled={busy} onClick={() => setPhotos((now) => now.filter((p) => p.url !== url))}>
          <span className="grid size-6 place-items-center rounded-full border border-border bg-card text-foreground"><X size={14} aria-hidden /></span></button></div>)}
      {photos.length < REVIEW_PHOTOS_MAX && <label className={`grid min-h-11 cursor-pointer place-content-center justify-items-center gap-1 rounded-md border-2 border-dashed border-input text-info focus-within:ring-2 focus-within:ring-ring ${photos.length ? 'aspect-square' : 'col-span-4 py-5'}`}>
        {adding ? <Loader2 size={24} className="animate-spin" aria-hidden /> : <ImagePlus size={26} aria-hidden />}
        {!photos.length && <span aria-hidden className="font-semibold">Add photos</span>}
        <input type="file" accept="image/*" multiple className="sr-only" aria-label="Add photos" disabled={busy || adding} onChange={(e) => void addPhotos(e)} /></label>}
    </div>
    <label className="mt-5 block text-label" htmlFor="review-body">What should friends know? <span className="text-small font-normal text-muted-foreground">· optional</span></label>
    <textarea id="review-body" className="ux-field mt-2 min-h-24 w-full py-3" maxLength={POST_MAX} value={body} disabled={busy} onChange={(e) => setBody(e.target.value)} placeholder="Order the noodles, skip the dessert…" />
    <p className="mt-3 text-small text-muted-foreground">All your friends see it in Discover. The place goes in your places as visited.</p>
    <ConfirmDialog open={leaving} onOpenChange={setLeaving} title="Leave without sharing?" body="Your photos and words won't be kept." confirm="Leave" onConfirm={async () => onBack()} />
  </FullPage>;
}
