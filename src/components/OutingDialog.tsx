import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { ImagePlus, Loader2, MapPin, Plus, Search, X } from 'lucide-react';
import {
  createOuting, fetchSavedVenues, insertSavedVenue, OUTING_PLACES_MAX, OUTING_TIP_MAX, OUTING_TITLE_MAX, POST_MAX, updateSavedVenue,
  type OutingPlace, type SavedVenue,
} from '../lib/supabase';
import { searchGooglePlaces } from '../lib/apiKeys';
import { outingName, samePlace } from '../lib/friendActivity';
import { typeForCategory, venuesForNames } from '../lib/knownVenues';
import { MAX_POST_PHOTOS, removePostPhotos, smallerPhoto, uploadPostPhotos } from '../lib/postPhotos';
import { suburbOf } from '../lib/venuePage';
import { ConfirmDialog } from './ConfirmDialog';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

const SUGGESTED = 4;
const FOUND = 5;

const fromMine = (v: SavedVenue): OutingPlace => ({
  name: v.name, address: v.address, type: v.type, lat: v.lat, lon: v.lon, tags: v.tags, photo_url: v.photo_url, venue_id: v.venue_id ?? null,
  mine: { id: v.id, visited: v.visited },
});

/** The places of a shared outing become visited ones of mine. True when every one worked. */
async function keepPlaces(places: OutingPlace[]): Promise<boolean> {
  let all = true;
  for (const p of places) {
    try {
      if (!p.mine) await insertSavedVenue({ name: p.name, address: p.address, type: p.type, link: null, lat: p.lat, lon: p.lon, tags: p.tags ?? [], photo_url: p.photo_url ?? null, visited: true });
      else if (!p.mine.visited) await updateSavedVenue(p.mine.id, { visited: true });
    } catch { all = false; }
  }
  return all;
}

/**
 * Share an outing (founder, 17 Dec): photos first, then a name, a few words and where we went. Any place can be
 * tagged, saved or not: mine are searched as I type, then places The Unsaved knows, and Google only when asked.
 */
export function OutingDialog({ userId, onClose, onShared }: {
  userId: string; onClose: () => void;
  /** False: shared, but some places could not be added to my venues. */
  onShared: (placesKept: boolean) => void;
}) {
  const [venues, setVenues] = useState<SavedVenue[]>([]);
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [places, setPlaces] = useState<OutingPlace[]>([]);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<OutingPlace[] | null>(null);
  /** The last answer came from places we know, so Google can still be asked. */
  const [canAskGoogle, setCanAskGoogle] = useState(false);
  const [looking, setLooking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [leaving, setLeaving] = useState(false);

  // Without them, every place can still be looked up.
  useEffect(() => {
    let live = true;
    fetchSavedVenues().then((rows) => { if (live) setVenues(rows); }, () => {});
    return () => { live = false; };
  }, []);

  const words = search.trim().toLowerCase();
  // Places I've been to come first: that is what an outing is about.
  const mine = useMemo(() => venues.filter((v) => !places.some((p) => samePlace(p, v)) && (!words || `${v.name} ${v.address}`.toLowerCase().includes(words)))
    .sort((a, b) => Number(b.visited) - Number(a.visited)).slice(0, words ? FOUND : SUGGESTED), [venues, places, words]);
  const full = places.length >= OUTING_PLACES_MAX;

  // The previews live in memory until the window closes.
  const previews = useRef<string[]>([]);
  useEffect(() => { const urls = previews; return () => urls.current.forEach((url) => URL.revokeObjectURL(url)); }, []);
  const addPhotos = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    // So choosing the same photo again still counts as a change.
    e.target.value = '';
    if (!files.length) return;
    const room = MAX_POST_PHOTOS - photos.length;
    setAdding(true); setError(files.length > room ? `Up to ${MAX_POST_PHOTOS} photos in an outing.` : '');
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

  const addPlace = (place: OutingPlace) => {
    // A place found by searching may already be one of mine.
    const saved = venues.find((v) => samePlace(v, place));
    setPlaces((now) => now.length >= OUTING_PLACES_MAX || now.some((p) => samePlace(p, place)) ? now : [...now, saved ? fromMine(saved) : place]);
    setSearch(''); setFound(null); setError('');
  };
  const look = async (google: boolean) => {
    const query = search.trim();
    if (query.length < 2 || looking) return;
    setLooking(true); setError('');
    try {
      // Free: our own places first. Google is a paid lookup, so only when we have nothing, or the person says it isn't here.
      const known = google ? [] : (await venuesForNames([{ name: query }]).catch(() => [])).flatMap((v): OutingPlace[] => v
        ? [{ name: v.name, address: v.address, type: typeForCategory(v.category), lat: v.lat, lon: v.lon, tags: [], photo_url: null, venue_id: v.id }] : []);
      setCanAskGoogle(known.length > 0);
      setFound(known.length ? known : (await searchGooglePlaces(query, undefined, null, FOUND)).slice(0, FOUND)
        .map((p): OutingPlace => ({ name: p.name, address: p.address, type: p.type ?? 'food', lat: p.lat, lon: p.lon, tags: [], photo_url: null })));
    } catch { setError('Place search is not working right now. Try again soon, or pick one of your saved places.'); }
    setLooking(false);
  };

  const name = outingName(places[0]);
  const ready = places.length > 0 && (photos.length > 0 || !!body.trim());
  const share = async () => {
    if (!ready || adding || busy) return;
    setBusy(true); setError('');
    let sent: string[] = [];
    try {
      sent = await uploadPostPhotos(userId, photos.map((p) => p.blob));
      await createOuting({ title: title.trim() || name, body, photos: sent, places });
    } catch (e) {
      void removePostPhotos(sent);
      const message = (e as { message?: string })?.message ?? '';
      setError(/^(You have posted a lot|The photos could not)/.test(message) ? message : 'Could not share. Check your connection and try again.');
      setBusy(false);
      return;
    }
    onShared(await keepPlaces(places));
  };
  const started = photos.length > 0 || places.length > 0 || !!title.trim() || !!body.trim();

  const option = (place: OutingPlace) => <li key={`${place.name}|${place.address}`}>
    <button type="button" className="flex min-h-12 w-full items-center gap-3 rounded-md px-2 py-1.5 text-left [overflow-wrap:anywhere] hover:bg-muted" disabled={full || busy} onClick={() => addPlace(place)}>
      <Plus size={18} className="shrink-0 text-info" aria-hidden />
      <span className="min-w-0"><span className="block font-semibold">{place.name}</span><span className="block text-small text-muted-foreground">{place.mine ? suburbOf(place.address) : place.address}</span></span>
    </button>
  </li>;

  return <Dialog open onOpenChange={(open) => { if (open || busy) return; if (started) setLeaving(true); else onClose(); }}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle className="pr-8">Share an outing</DialogTitle>
        <DialogDescription>Only people you accepted as friends can see it.</DialogDescription>
      </DialogHeader>

      <div className="grid grid-cols-4 gap-2">
        {photos.map(({ url }, i) => <div key={url} className="relative aspect-square">
          <img src={url} alt={`Your photo ${i + 1}`} className="size-full rounded-md object-cover" />
          <button type="button" className="absolute right-0 top-0 grid size-11 place-items-start justify-items-end p-1" aria-label={`Remove photo ${i + 1}`} disabled={busy} onClick={() => setPhotos((now) => now.filter((p) => p.url !== url))}>
            <span className="grid size-6 place-items-center rounded-full border border-border bg-card text-foreground"><X size={14} aria-hidden /></span>
          </button>
        </div>)}
        {photos.length < MAX_POST_PHOTOS && <label className={`grid min-h-11 cursor-pointer place-content-center justify-items-center gap-1 rounded-md border-2 border-dashed border-input text-info focus-within:ring-2 focus-within:ring-ring ${photos.length ? 'aspect-square' : 'col-span-4 h-32'}`}>
          {adding ? <Loader2 size={24} className="animate-spin" aria-hidden /> : <ImagePlus size={26} aria-hidden />}
          {!photos.length && <span aria-hidden className="font-semibold">Add photos</span>}
          <input type="file" accept="image/*" multiple className="sr-only" aria-label="Add photos" disabled={busy || adding} onChange={(e) => void addPhotos(e)} />
        </label>}
      </div>

      <div>
        <p className="text-label" id="outing-places">Where did you go?</p>
        {places.length > 0 && <ol className="mt-2 grid gap-2" aria-labelledby="outing-places">{places.map((p, i) => <li key={`${p.name}|${p.address}`} className="rounded-lg bg-ai-soft p-3 [overflow-wrap:anywhere]">
          <div className="flex items-center gap-2">
            <MapPin size={17} className="shrink-0 text-ai-soft-foreground" aria-hidden />
            <p className="min-w-0 flex-1"><span className="look-heading block font-semibold text-ai-soft-foreground">{p.name}</span><span className="block text-small text-muted-foreground">{suburbOf(p.address)}</span></p>
            <button type="button" className="-mr-2 grid size-11 shrink-0 place-items-center text-ai-soft-foreground" aria-label={`Remove ${p.name}`} disabled={busy} onClick={() => setPlaces((now) => now.filter((x) => x !== p))}><X size={18} aria-hidden /></button>
          </div>
          <input className="ux-field mt-1 w-full" aria-label={`A tip for ${p.name}`} placeholder="A tip, like what to order (optional)" maxLength={OUTING_TIP_MAX} value={p.note ?? ''} disabled={busy}
            onChange={(e) => { const note = e.target.value; setPlaces((now) => now.map((x, n) => n === i ? { ...x, note } : x)); }} />
        </li>)}</ol>}
        {full ? <p className="mt-2 text-small text-muted-foreground">That's the most an outing can have: {OUTING_PLACES_MAX} places.</p> : <>
          <label className="sr-only" htmlFor="outing-search">Search for a place</label>
          <input id="outing-search" className="ux-field mt-2 w-full" value={search} disabled={busy} placeholder="Search any place, saved or not"
            onChange={(e) => { setSearch(e.target.value); setFound(null); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void look(false); } }} />
          {mine.length > 0 && !found && <ul className="mt-1" aria-label="Your places">{mine.map((v) => option(fromMine(v)))}</ul>}
          {found && found.length > 0 && <ul className="mt-1" aria-label="Places found">{found.map(option)}</ul>}
          {found && !found.length && <p role="status" className="mt-2 text-small text-muted-foreground">Nothing found. Try the name with its suburb.</p>}
          {words.length > 1 && (!found || canAskGoogle) && <button type="button" className="btn-outline btn-sm mt-2 min-h-11 w-full" disabled={looking || busy} onClick={() => void look(!!found)}>
            {looking ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Search size={16} aria-hidden />}{looking ? 'Looking…' : found ? 'Not here? Look further' : 'Not in your venues? Look it up'}
          </button>}
        </>}
      </div>

      <div>
        <label className="text-label" htmlFor="outing-body">What happened? {photos.length > 0 && <span className="text-small font-normal text-muted-foreground">· optional</span>}</label>
        <textarea id="outing-body" className="ux-field mt-2 min-h-24 w-full py-3" maxLength={POST_MAX} value={body} disabled={busy} onChange={(e) => setBody(e.target.value)} placeholder="We only meant to get dinner…" />
      </div>
      <div>
        <label className="text-label" htmlFor="outing-title">Give it a name <span className="text-small font-normal text-muted-foreground">· optional</span></label>
        <input id="outing-title" className="ux-field mt-2 w-full" maxLength={OUTING_TITLE_MAX} value={title} disabled={busy} onChange={(e) => setTitle(e.target.value)} placeholder={name} />
      </div>

      <p className="text-small text-muted-foreground">{ready ? 'These places go in your venues as visited.' : places.length ? 'Add a photo or a few words to share it.' : 'Add a place you went to share it.'}</p>
      {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
      <button type="button" className="btn-primary btn-lg w-full" disabled={busy || adding || !ready} onClick={() => void share()}>{busy && <Loader2 size={18} className="animate-spin" aria-hidden />}{busy ? 'Sharing…' : 'Share with friends'}</button>
      <ConfirmDialog open={leaving} onOpenChange={setLeaving} title="Leave without sharing?" body="Your photos and words won't be kept." confirm="Leave" onConfirm={async () => onClose()} />
    </DialogContent>
  </Dialog>;
}
