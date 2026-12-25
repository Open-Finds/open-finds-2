import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ImagePlus, Loader2, MapPin, Plus, UserPlus, X } from 'lucide-react';
import { createMemory, describeAlbumPhotos, fetchMyMemories, MEMORY_PLACES_MAX, MEMORY_TITLE_MAX, POST_MAX, type FriendActivity, type FriendWithProfile, type MemoryPlace } from '../lib/supabase';
import { isMemory, memoryName, samePlace } from '../lib/friendActivity';
import { keepPlaces, memoryProblem } from '../lib/memoryPlaces';
import { takenAt } from '../lib/photoTime';
import { PHOTOS_AT_ONCE, readyMedia, removePostPhotos, uploadPostPhotos } from '../lib/postPhotos';
import { ConfirmDialog } from './ConfirmDialog';
import { FriendPicker } from './FriendPicker';
import { FullPage } from './FullPage';
import { PlaceSearch } from './PlaceSearch';
import { ShowToFriends } from './ShowToFriends';

const chip = 'inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full bg-ai-soft pl-3 pr-1 text-small font-semibold text-ai-soft-foreground';
const opener = 'inline-flex min-h-11 items-center gap-1.5 rounded-full bg-info-soft px-4 text-small font-semibold text-info';

/** Save a memory (founder, 17 Dec): photos, a name, a caption, who was there and where. One page, no windows. */
export function MemoryForm({ userId, friends, showFriends = false, start, onBack, onAddFriends, onOpen, onMade }: {
  userId: string; friends: FriendWithProfile[]; onBack: () => void; onAddFriends: () => void;
  /** Started from the feed: showing it to friends is already on. */
  showFriends?: boolean;
  /** From a plan that has just ended: its name, places and people are in already. */
  start?: { title: string; places: MemoryPlace[]; people: string[] };
  /** Go and add to one I already have. */
  onOpen: (id: string) => void;
  /** placesKept false: made, but some places could not be added to my venues. */
  onMade: (id: string, placesKept: boolean, shared: boolean) => void;
}) {
  const [photos, setPhotos] = useState<{ blob: Blob; url: string; taken: string | null }[]>([]);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState(() => (start?.title ?? '').slice(0, MEMORY_TITLE_MAX));
  const [body, setBody] = useState('');
  const [people, setPeople] = useState<string[]>(() => start?.people ?? []);
  const [places, setPlaces] = useState<MemoryPlace[]>(() => start?.places.slice(0, MEMORY_PLACES_MAX) ?? []);
  const [shared, setShared] = useState(showFriends);
  const [open, setOpen] = useState<'people' | 'places' | null>(null);
  const [mine, setMine] = useState<FriendActivity[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    let live = true;
    fetchMyMemories().then((rows) => { if (live) setMine(rows.filter(isMemory).slice(0, 8)); }, () => {});
    return () => { live = false; };
  }, []);

  // The previews live in memory until the page closes.
  const previews = useRef<string[]>([]);
  useEffect(() => { const urls = previews; return () => urls.current.forEach((url) => URL.revokeObjectURL(url)); }, []);
  const addPhotos = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    // So choosing the same photo again still counts as a change.
    e.target.value = '';
    if (!files.length) return;
    const room = PHOTOS_AT_ONCE - photos.length;
    setAdding(true); setError(files.length > room ? `Start with up to ${PHOTOS_AT_ONCE}. You can add more afterwards.` : '');
    // One at a time: several big photos at once can be too much for a phone.
    for (const file of files.slice(0, room)) {
      try {
        const blob = await readyMedia(file), taken = await takenAt(file);
        const url = URL.createObjectURL(blob);
        previews.current.push(url);
        setPhotos((now) => [...now, { blob, url, taken }]);
      } catch (problem) { setError((problem as Error).message); }
    }
    setAdding(false);
  };

  const name = memoryName(places[0]);
  const started = photos.length > 0 || places.length > 0 || people.length > 0 || !!title.trim() || !!body.trim();
  /** Something of their own that leaving would lose. */
  const touched = start ? photos.length > 0 || !!body.trim() || title !== start.title.slice(0, MEMORY_TITLE_MAX) : started;
  const save = async () => {
    if (!started || adding || busy) return;
    setBusy(true); setError('');
    let sent: string[] = [];
    let id: string;
    try {
      sent = await uploadPostPhotos(userId, photos.map((p) => p.blob));
      id = await createMemory({ title: title.trim() || name, body, shared, photos: sent, places, people });
    } catch (e) {
      void removePostPhotos(sent);
      setError(memoryProblem(e, 'Could not save. Check your connection and try again.'));
      setBusy(false);
      return;
    }
    // It is made, even when this fails: its photos then show without their times.
    if (sent.length) await describeAlbumPhotos(sent, photos.map((p) => p.taken)).catch(() => {});
    onMade(id, await keepPlaces(places), shared);
  };

  return <FullPage title="New album" onBack={() => { if (busy) return; if (touched) setLeaving(true); else onBack(); }}
    footer={<>
      {error && <p role="alert" className="mb-2 text-small text-destructive-text">{error}</p>}
      <button type="button" className="btn-primary btn-lg w-full" disabled={busy || adding || !started} onClick={() => void save()}>{busy && <Loader2 size={18} className="animate-spin" aria-hidden />}{busy ? 'Saving…' : 'Save album'}</button>
    </>}>
    {mine.length > 0 && !started && <section className="mt-5" aria-label="Add to one you have">
      <p className="text-label">Add to one you have</p>
      <ul className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1">{mine.map((m) => <li key={m.item_id} className="shrink-0">
        <button type="button" className={`${opener} max-w-56`} onClick={() => onOpen(m.item_id)}><Plus size={16} className="shrink-0" aria-hidden /><span className="truncate">{m.title}</span></button></li>)}</ul>
      <p className="mt-5 text-label">Or start a new one</p>
    </section>}
    <div className="mt-4 grid grid-cols-4 gap-2">
      {photos.map(({ url, blob }, i) => <div key={url} className="relative aspect-square">
        {blob.type.startsWith('video/') ? <video src={`${url}#t=0.1`} muted playsInline preload="metadata" aria-label={`Your video ${i + 1}`} className="size-full rounded-md object-cover" />
          : <img src={url} alt={`Your photo ${i + 1}`} className="size-full rounded-md object-cover" />}
        <button type="button" className="absolute right-0 top-0 grid size-11 place-items-start justify-items-end p-1" aria-label={`Remove ${blob.type.startsWith('video/') ? 'video' : 'photo'} ${i + 1}`} disabled={busy} onClick={() => setPhotos((now) => now.filter((p) => p.url !== url))}>
          <span className="grid size-6 place-items-center rounded-full border border-border bg-card text-foreground"><X size={14} aria-hidden /></span>
        </button>
      </div>)}
      {photos.length < PHOTOS_AT_ONCE && <label className={`grid min-h-11 cursor-pointer place-content-center justify-items-center gap-1 rounded-md border-2 border-dashed border-input text-info focus-within:ring-2 focus-within:ring-ring ${photos.length ? 'aspect-square' : 'col-span-4 h-32'}`}>
        {adding ? <Loader2 size={24} className="animate-spin" aria-hidden /> : <ImagePlus size={26} aria-hidden />}
        {!photos.length && <><span aria-hidden className="font-semibold">Add photos and videos</span><span aria-hidden className="text-small text-muted-foreground">Videos up to 30 seconds</span></>}
        <input type="file" accept="image/*,video/mp4,video/quicktime,video/webm" multiple className="sr-only" aria-label="Add photos and videos" disabled={busy || adding} onChange={(e) => void addPhotos(e)} />
      </label>}
    </div>
    <label className="mt-5 block text-label" htmlFor="memory-title">Name of the album</label>
    <input id="memory-title" className="ux-field mt-2 w-full" maxLength={MEMORY_TITLE_MAX} value={title} disabled={busy} onChange={(e) => setTitle(e.target.value)} placeholder={name} />
    <label className="mt-5 block text-label" htmlFor="memory-body">Caption <span className="text-small font-normal text-muted-foreground">· optional</span></label>
    <textarea id="memory-body" className="ux-field mt-2 min-h-24 w-full py-3" maxLength={POST_MAX} value={body} disabled={busy} onChange={(e) => setBody(e.target.value)} placeholder="We only meant to get dinner…" />

    <section className="mt-5" aria-labelledby="memory-people">
      <h2 id="memory-people" className="text-label">Who was there?</h2>
      <p className="text-small text-muted-foreground">They can add their own photos and places.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {friends.filter((f) => people.includes(f.user_id)).map((f) => <span key={f.user_id} className={chip}><span className="truncate">{f.display_name}</span>
          <button type="button" className="grid size-10 shrink-0 place-items-center" aria-label={`Take out ${f.display_name}`} disabled={busy} onClick={() => setPeople((now) => now.filter((x) => x !== f.user_id))}><X size={16} aria-hidden /></button></span>)}
        <button type="button" className={opener} aria-expanded={open === 'people'} disabled={busy} onClick={() => setOpen(open === 'people' ? null : 'people')}>{open === 'people' ? 'Done' : <><UserPlus size={17} aria-hidden />Add friends</>}</button>
      </div>
      {open === 'people' && <div className="mt-2 rounded-lg border border-border bg-card px-4 py-2"><FriendPicker friends={friends} chosen={people} disabled={busy} onChange={setPeople} onAddFriends={onAddFriends} /></div>}
    </section>

    <section className="mt-5" aria-labelledby="memory-places">
      <h2 id="memory-places" className="text-label">Where did you go?</h2>
      <div className="mt-2 flex flex-wrap gap-2">
        {places.map((p) => <span key={`${p.name}|${p.address}`} className={chip}><MapPin size={15} className="shrink-0" aria-hidden /><span className="truncate">{p.name}</span>
          <button type="button" className="grid size-10 shrink-0 place-items-center" aria-label={`Remove ${p.name}`} disabled={busy} onClick={() => setPlaces((now) => now.filter((x) => x !== p))}><X size={16} aria-hidden /></button></span>)}
        {places.length < MEMORY_PLACES_MAX && <button type="button" className={opener} aria-expanded={open === 'places'} disabled={busy} onClick={() => setOpen(open === 'places' ? null : 'places')}>{open === 'places' ? 'Done' : <><Plus size={17} aria-hidden />Add a place</>}</button>}
      </div>
      {open === 'places' && places.length < MEMORY_PLACES_MAX && <div className="mt-2 rounded-lg border border-border bg-card p-3"><PlaceSearch chosen={places} disabled={busy} onAdd={(place) => setPlaces((now) => now.some((p) => samePlace(p, place)) ? now : [...now, place])} /></div>}
      {places.length > 0 && <p className="mt-2 text-small text-muted-foreground">These places go in your venues as visited.</p>}
    </section>

    <ShowToFriends shared={shared} disabled={busy} onChange={setShared} />
    <ConfirmDialog open={leaving} onOpenChange={setLeaving} title="Leave without saving?" body="Your photos and words won't be kept." confirm="Leave" onConfirm={async () => onBack()} />
  </FullPage>;
}
