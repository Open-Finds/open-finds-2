import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { ImagePlus, Loader2, Star, X } from 'lucide-react';
import { createFriendPost, fetchSavedVenues, POST_MAX, type SavedVenue } from '../lib/supabase';
import { MAX_POST_PHOTOS, removePostPhotos, smallerPhoto, uploadPostPhotos } from '../lib/postPhotos';
import { suburbOf } from '../lib/venuePage';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { LoadError } from './LoadError';
import { QuokkaLoading } from './Quokka';

const SHOWN = 8;

/** A few words for friends about one of my saved places, with photos and a rating if I like (founder, 17 Dec). */
export function PostDialog({ userId, onClose, onPosted }: { userId: string; onClose: () => void; onPosted: () => void }) {
  const [venues, setVenues] = useState<SavedVenue[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState('');
  const [venue, setVenue] = useState<SavedVenue | null>(null);
  const [body, setBody] = useState('');
  const [rating, setRating] = useState<number | null>(null);
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    setFailed(false);
    fetchSavedVenues().then((rows) => { if (live) setVenues(rows); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [attempt]);

  // Places I've been to come first: that is what a post is for.
  const listed = useMemo(() => {
    const words = search.trim().toLowerCase();
    return (venues ?? []).filter((v) => !words || `${v.name} ${v.address}`.toLowerCase().includes(words))
      .sort((a, b) => Number(b.visited) - Number(a.visited));
  }, [venues, search]);

  // The previews live in memory until the window closes.
  const previews = useRef<string[]>([]);
  useEffect(() => { const urls = previews; return () => urls.current.forEach((url) => URL.revokeObjectURL(url)); }, []);
  const addPhotos = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    // So choosing the same photo again still counts as a change.
    e.target.value = '';
    if (!files.length) return;
    const room = MAX_POST_PHOTOS - photos.length;
    setAdding(true); setError(files.length > room ? `Up to ${MAX_POST_PHOTOS} photos in a post.` : '');
    // One at a time: several big photos at once can be too much for a phone.
    for (const file of files.slice(0, room)) {
      try {
        const blob = await smallerPhoto(file);
        const url = URL.createObjectURL(blob);
        previews.current.push(url);
        setPhotos((now) => [...now, { blob, url }]);
      } catch (problem) { setError((problem as Error).message); }
    }
    setAdding(false);
  };

  const post = async () => {
    if (!venue || !body.trim() || adding) return;
    setBusy(true); setError('');
    let sent: string[] = [];
    try {
      sent = await uploadPostPhotos(userId, photos.map((p) => p.blob));
      await createFriendPost(venue, body, rating, sent);
      onPosted();
    } catch (e) {
      void removePostPhotos(sent);
      const message = (e as { message?: string })?.message ?? '';
      setError(/^(You have posted a lot|The photos could not)/.test(message) ? message : 'Could not post. Check your connection and try again.');
      setBusy(false);
    }
  };

  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle className="pr-8">Post to friends</DialogTitle>
        <DialogDescription>{venue ? 'Only people you accepted as friends can see it.' : 'Which place is it about?'}</DialogDescription>
      </DialogHeader>
      {!venue ? (failed ? <LoadError onRetry={() => setAttempt((n) => n + 1)} /> : !venues ? <QuokkaLoading label="Loading your places…" /> : !venues.length
        ? <p className="text-small text-muted-foreground">Save a place first, then you can post about it.</p> : <>
          <label className="sr-only" htmlFor="post-search">Search your saved venues</label>
          <input id="post-search" className="ux-field w-full" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search your saved venues" />
          <ul className="divide-y divide-border">{listed.slice(0, SHOWN).map((v) => <li key={v.id}>
            <button type="button" className="min-h-11 w-full py-2.5 text-left [overflow-wrap:anywhere]" onClick={() => { setVenue(v); setRating(v.rating ?? null); }}>
              <span className="look-heading block font-semibold">{v.name}</span>
              <span className="block text-small text-muted-foreground">{v.visited ? 'Visited · ' : ''}{suburbOf(v.address)}</span>
            </button>
          </li>)}</ul>
          {!listed.length && <p className="text-small text-muted-foreground">No saved venues match “{search.trim()}”.</p>}
          {listed.length > SHOWN && <p className="text-small text-muted-foreground">Search to see more.</p>}
        </>) : <>
        <div className="flex items-center gap-3 rounded-lg border border-border bg-muted p-3">
          <p className="min-w-0 flex-1 [overflow-wrap:anywhere]"><span className="look-heading block font-semibold">{venue.name}</span><span className="block text-small text-muted-foreground">{suburbOf(venue.address)}</span></p>
          <button type="button" className="btn-ghost btn-sm shrink-0" disabled={busy} onClick={() => setVenue(null)}>Change</button>
        </div>
        <div>
          <label className="text-label" htmlFor="post-body">What did you think?</label>
          <textarea id="post-body" className="ux-field mt-2 min-h-28 w-full py-3" maxLength={POST_MAX} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Best thing to order, who to bring…" />
          <p className="mt-1 text-right text-small tabular-nums text-muted-foreground">{body.length}/{POST_MAX}</p>
        </div>
        <div>
          <p className="text-label">Photos <span className="text-small font-normal text-muted-foreground">· optional, up to {MAX_POST_PHOTOS}</span></p>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {photos.map(({ url }, i) => <div key={url} className="relative aspect-square">
              <img src={url} alt={`Your photo ${i + 1}`} className="size-full rounded-md object-cover" />
              <button type="button" className="absolute right-0 top-0 grid size-11 place-items-start justify-items-end p-1" aria-label={`Remove photo ${i + 1}`} disabled={busy} onClick={() => setPhotos((now) => now.filter((p) => p.url !== url))}>
                <span className="grid size-6 place-items-center rounded-full border border-border bg-card text-foreground"><X size={14} aria-hidden /></span>
              </button>
            </div>)}
            {photos.length < MAX_POST_PHOTOS && <label className="grid aspect-square min-h-11 cursor-pointer place-items-center rounded-md border border-dashed border-input text-info focus-within:ring-2 focus-within:ring-ring">
              {adding ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <ImagePlus size={22} aria-hidden />}
              <input type="file" accept="image/*" multiple className="sr-only" aria-label="Add photos" disabled={busy || adding} onChange={(e) => void addPhotos(e)} />
            </label>}
          </div>
        </div>
        <div>
          <p className="text-label" id="post-rating">Rating <span className="text-small font-normal text-muted-foreground">· optional</span></p>
          <div role="group" aria-labelledby="post-rating" className="mt-1 flex items-center">
            {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-pressed={rating === n} aria-label={`${n} out of 5`} onClick={() => setRating(rating === n ? null : n)}
              className="grid size-11 place-items-center text-primary-text"><Star size={24} fill={rating && n <= rating ? 'currentColor' : 'none'} aria-hidden /></button>)}
            {rating && <button type="button" className="grid size-11 place-items-center text-muted-foreground" aria-label="Clear rating" onClick={() => setRating(null)}><X size={18} aria-hidden /></button>}
          </div>
        </div>
        {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
        <button type="button" className="btn-primary w-full" disabled={busy || adding || !body.trim()} onClick={() => void post()}>{busy && <Loader2 size={16} className="animate-spin" aria-hidden />}{busy ? 'Posting…' : 'Post'}</button>
      </>}
    </DialogContent>
  </Dialog>;
}
