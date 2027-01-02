import { useRef, useState, type ChangeEvent } from 'react';
import { Crop, ImagePlus, Loader2, MapPin, X } from 'lucide-react';
import { ALBUM_PLACES_MAX, createMemory, describeAlbumPhotos, fetchMyMemories, MEMORY_TITLE_MAX, saveAlbumRanks, setAlbumLists, type FriendWithProfile, type MemoryPlace, type MemoryStop } from '../lib/supabase';
import { memoryName, samePlace } from '../lib/friendActivity';
import { keepPlaces, memoryProblem } from '../lib/memoryPlaces';
import { usePickedPhotos, type Picked } from '../lib/pickedPhotos';
import { PHOTOS_AT_ONCE, removePostPhotos, uploadPostPhotos } from '../lib/postPhotos';
import { dropAt, putIn, type Ranked } from '../lib/ranking';
import { splitForAlbum } from '../lib/albumRoom';
import { ALBUM_VIDEOS_MAX } from '../lib/video';
import { AlbumPrivacy, KindCard, MateFaces } from './AlbumChoices';
import { LeaveDialog } from './LeaveDialog';
import { CropPage } from './CropPage';
import { FullPage } from './FullPage';
import { PickedPhotos } from './PickedPhotos';
import { PlaceSearch } from './PlaceSearch';
import { RankBoard } from './RankBoard';
import { TierButtons } from './TierButtons';
import { UploadBar } from './UploadBar';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';

type Kind = 'photos' | 'tiers' | 'numbers';
/** A shop before the album exists, with an id of its own until then. */
type Shop = MemoryPlace & { id: string };
const without = (of: Record<number, string>, key: number) => Object.fromEntries(Object.entries(of).filter(([k]) => +k !== key)) as Record<number, string>;
const asStop = (s: Shop): MemoryStop => ({ id: s.id, can_remove: true, place_id: null, name: s.name, address: s.address, type: s.type, lat: s.lat, lon: s.lon, tags: s.tags ?? [], photo_url: s.photo_url ?? null, note: null, is_mine: false });

/**
 * A new album (founder, 25 Dec 2026: "easy and unmessy"): one small window, then the phone's photos, then one question per
 * photo. Nothing is sent until the last one is answered.
 */
export function NewAlbum({ userId, friends, start, onBack, onAddFriends, onMade }: {
  userId: string; friends: FriendWithProfile[]; onBack: () => void; onAddFriends: () => void;
  /** From a plan that has just ended: its name, places and people are in already. */
  start?: { title: string; places: MemoryPlace[]; people: string[] };
  /** placesKept false: made, but some places could not be added to my venues. */
  onMade: (id: string, placesKept: boolean, /** Mates are in it. */ mates: boolean) => void;
}) {
  const { picked, adding, error: photoError, setError: setPhotoError, add, crop, remove } = usePickedPhotos(PHOTOS_AT_ONCE);
  const [title, setTitle] = useState(() => (start?.title ?? '').slice(0, MEMORY_TITLE_MAX)), [kind, setKind] = useState<Kind>('tiers'), [people, setPeople] = useState<string[]>(() => start?.people ?? []), [shared, setShared] = useState(false);
  const [step, setStep] = useState<'ask' | 'look' | 'shop' | 'order' | 'send'>('ask');
  const [shops, setShops] = useState<Shop[]>(() => (start?.places ?? []).map((p, i) => ({ ...p, id: `plan:${i}` })));
  /** The shop of each photo, and my ranking of them. */
  const [shopOf, setShopOf] = useState<Record<number, string>>({}), [list, setList] = useState<Ranked[]>([]);
  const [at, setAt] = useState(0), [asked, setAsked] = useState(0);
  const [cropping, setCropping] = useState<Picked | null>(null), [leaving, setLeaving] = useState(false), [error, setError] = useState(''), [sent, setSent] = useState(0);
  /** Once the album itself is made, trying again only does the rest. */
  const made = useRef<{ id: string; files: string[] } | null>(null);

  const total = Math.max(picked.length, adding ? asked : 0), photo = picked[at] as Picked | undefined, mine = photo && shops.find((s) => s.id === shopOf[photo.key]);
  const choose = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    // So choosing the same photo again still counts as a change.
    e.target.value = '';
    if (!files.length) return;
    const { fits, problem: leftOut } = splitForAlbum(files, PHOTOS_AT_ONCE - picked.length, ALBUM_VIDEOS_MAX - picked.filter((p) => p.blob.type.startsWith('video/')).length);
    if (!fits.length) { setPhotoError(leftOut); return; }
    setAsked(picked.length + fits.length);
    void add(fits, PHOTOS_AT_ONCE - picked.length, '');
    if (leftOut) setPhotoError(leftOut);
    if (step === 'ask') carryOn();
  };
  const carryOn = () => { if (kind === 'photos') setStep('look'); else { setAt(0); setStep('shop'); } };

  /** Everything at the end: photos, album, which shop each is from, then the ranking. */
  const send = async (ranks: Ranked[], of: Record<number, string>, every = shops) => {
    setStep('send'); setError(''); setSent(0);
    const ranking = kind !== 'photos', there = every.filter((s) => s.id.startsWith('plan:') || (ranking && picked.some((p) => of[p.key] === s.id)));
    if (!made.current) {
      let files: string[] = [];
      try {
        files = await uploadPostPhotos(userId, picked.map((p) => p.blob), undefined, setSent);
        made.current = { id: await createMemory({ title: title.trim() || memoryName(there[0]), body: '', shared, photos: files, places: there, people }), files };
      } catch (e) { void removePostPhotos(files); setError(memoryProblem(e, 'Your album could not be made. Check your connection and try again.')); return; }
    }
    const { id, files } = made.current;
    try {
      const stops = ranking && there.length ? (await fetchMyMemories()).find((m) => m.item_id === id)?.stops ?? [] : [], idOf = (shop?: string) => { const s = there.find((x) => x.id === shop); return (s && stops.find((x) => samePlace(x, s))?.id) ?? null; };
      if (ranking) await setAlbumLists(id, kind === 'tiers', kind === 'numbers');
      for (const place of new Set(picked.map((p) => ranking ? idOf(of[p.key]) : null))) {
        const these = picked.flatMap((p, i) => (ranking ? idOf(of[p.key]) : null) === place ? [i] : []);
        await describeAlbumPhotos(these.map((i) => files[i]), these.map((i) => picked[i].taken), place);
      }
      const kept = ranks.flatMap((r) => { const stop = idOf(r.id); return stop ? [{ id: stop, tier: r.tier }] : []; });
      if (kept.length) await saveAlbumRanks(id, kept);
    } catch { setError(ranking ? 'Your album is made, but its shops and ranking could not all be saved.' : 'Your album is made, but the times of its photos could not be saved.'); return; }
    onMade(id, await keepPlaces(there), people.length > 0);
  };

  /** After the last photo. `every`: a shop chosen just now is in it already. */
  const finish = (ranks: Ranked[], of: Record<number, string>, every = shops) => {
    const shown = every.filter((s) => picked.some((p) => of[p.key] === s.id)), kept = ranks.filter((r) => shown.some((s) => s.id === r.id));
    if (kind === 'tiers') { void send(kept, of, every); return; }
    const all = shown.reduce((now, s) => now.some((r) => r.id === s.id) ? now : dropAt(now, s.id, null), kept);
    setList(all);
    if (all.length > 1) setStep('order'); else void send(all, of, every);
  };
  const next = (ranks = list, of = shopOf, every = shops) => { if (at + 1 < total) setAt(at + 1); else finish(ranks, of, every); };
  const pick = (to: Shop | MemoryPlace) => {
    const known = 'id' in to ? to : shops.find((s) => samePlace(s, to)), shop: Shop = known ?? { ...to, id: `new:${shops.length}:${to.name}` };
    const every = known ? shops : [...shops, shop];
    setShops(every);
    const of = { ...shopOf, [photo!.key]: shop.id };
    setShopOf(of);
    // S to D asks for a letter, once for each shop.
    if (kind === 'tiers' && !list.some((r) => r.id === shop.id)) return;
    next(list, of, every);
  };
  const leaveOut = () => { const last = at + 1 >= total; remove(photo!.key); if (total === 1) setStep('ask'); else if (last) setAt(at - 1); };
  const touched = picked.length > 0 || (!!title.trim() && title !== start?.title) || (!start && people.length > 0);
  const leave = () => { if (touched) setLeaving(true); else onBack(); };

  const input = (label: string) => <input type="file" accept="image/*,video/mp4,video/quicktime,video/webm" multiple className="sr-only" aria-label={label} disabled={adding} onChange={choose} />;
  const problem = (error || photoError) && <p role="alert" className="mt-3 text-small text-destructive-text">{error || photoError}</p>;
  const before = at ? shops.find((s) => s.id === shopOf[picked[at - 1]?.key]) : undefined, offered = before ? [before, ...shops.filter((s) => s !== before)] : shops;
  const letter = kind === 'tiers' && mine && !list.some((r) => r.id === mine.id);

  return <>
    {step === 'ask' && <Dialog open onOpenChange={(o) => { if (!o) leave(); }}><DialogContent className="max-w-md" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>New album</DialogTitle></DialogHeader>
      <div><label className="text-label" htmlFor="new-album-name">Name <span className="font-normal text-muted-foreground">(optional)</span></label>
        <input id="new-album-name" className="ux-field mt-1.5 w-full" maxLength={MEMORY_TITLE_MAX} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Name it, or leave it to us" /></div>
      <section aria-labelledby="new-album-kind"><h3 id="new-album-kind" className="mb-1.5 text-label">What kind?</h3>
        <div className="grid grid-cols-3 gap-2">{([['photos', 'Photos'], ['tiers', 'S A B C D'], ['numbers', '1 2 3 list']] as const).map(([k, name]) => <KindCard key={k} kind={k} on={kind === k} onClick={() => setKind(k)}>{name}</KindCard>)}</div></section>
      <section aria-labelledby="new-album-mates"><h3 id="new-album-mates" className="mb-1.5 text-label">Adding photos with you</h3><MateFaces friends={friends} chosen={people} onChange={setPeople} onAddFriends={onAddFriends} /></section>
      <AlbumPrivacy shared={shared} people={people.flatMap((id) => friends.find((f) => f.user_id === id)?.display_name ?? [])} onChange={setShared} />
      {problem}
      {picked.length > 0 ? <button type="button" className="btn-primary btn-lg w-full" onClick={carryOn}>Carry on with {picked.length} {picked.length === 1 ? 'photo' : 'photos'}</button>
        : <><label className="btn-primary btn-lg w-full cursor-pointer focus-within:ring-2 focus-within:ring-ring"><ImagePlus size={20} aria-hidden />Choose photos{input('Choose photos and videos')}</label>
          <button type="button" className="btn-ghost -mt-2 w-full" onClick={() => void send([], {})}>Add photos later</button></>}
    </DialogContent></Dialog>}

    {step === 'look' && <FullPage title="Your photos" onBack={() => setStep('ask')} footer={<button type="button" className="btn-primary btn-lg w-full" disabled={adding || !picked.length} onClick={() => void send([], {})}>{adding && <Loader2 size={18} className="animate-spin" aria-hidden />}{adding ? 'Getting them ready…' : 'Make the album'}</button>}>
      <p className="mt-2 text-small text-muted-foreground">Tap a photo to crop it.</p>{problem}
      <PickedPhotos picked={picked} onCrop={crop} onRemove={remove}>{total < PHOTOS_AT_ONCE && <label className="grid aspect-square min-h-11 cursor-pointer place-content-center rounded-md border-2 border-dashed border-input text-info focus-within:ring-2 focus-within:ring-ring">
        {adding ? <Loader2 size={24} className="animate-spin" aria-hidden /> : <ImagePlus size={26} aria-hidden />}{input('Add more photos and videos')}</label>}</PickedPhotos>
    </FullPage>}

    {step === 'shop' && <FullPage title="Which shop?" onBack={() => { setPhotoError(''); if (at) setAt(at - 1); else setStep('ask'); }} action={<span className="text-small text-muted-foreground" aria-live="polite">{Math.min(at + 1, total)} of {total}</span>}>
      <div aria-hidden className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width] motion-reduce:transition-none" style={{ width: `${100 * at / Math.max(1, total)}%` }} /></div>
      {problem}
      {!photo ? <div className="mt-3 grid h-[36dvh] place-items-center rounded-lg bg-muted">{adding ? <Loader2 size={28} className="animate-spin text-muted-foreground" aria-label="Getting it ready" /> : <button type="button" className="btn-primary" onClick={() => { if (picked.length) finish(list, shopOf); else setStep('ask'); }}>Carry on</button>}</div> : <>
        <div className="relative mt-3 h-[36dvh] overflow-hidden rounded-lg bg-muted">
          {photo.blob.type.startsWith('video/') ? <video key={photo.key} src={`${photo.url}#t=0.1`} muted playsInline preload="metadata" aria-label={`Your video ${at + 1}`} className="size-full object-cover" /> : <>
            <img key={photo.key} src={photo.url} alt={`Yours, ${at + 1} of ${total}`} className="size-full object-cover" />
            <button type="button" className="absolute bottom-2 left-2 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-bold text-info shadow-1" onClick={() => setCropping(photo)}><Crop size={16} aria-hidden />{photo.crop ? 'Cropped' : 'Crop'}</button></>}
          <button type="button" className="absolute right-2 top-2 grid size-11 place-items-center rounded-full bg-card text-foreground shadow-1" aria-label="Leave this one out" disabled={adding} onClick={leaveOut}><X size={19} aria-hidden /></button></div>
        {letter ? <section aria-label="How good was it?" className="mt-4"><h2 className="look-heading text-heading">{mine.name}</h2><p className="mb-3 text-small text-muted-foreground">How good was it? S is the best, D is never again.</p>
          <TierButtons value={null} name={mine.name} onChoose={(tier) => { const ranks = putIn(list, mine.id, tier); setList(ranks); next(ranks); }} />
          <div className="mt-3 grid grid-cols-2 gap-2"><button type="button" className="btn-ghost" onClick={() => setShopOf(without(shopOf, photo.key))}>Another shop</button><button type="button" className="btn-ghost" onClick={() => next()}>Not sure yet</button></div></section> : <>
          {offered.length > 0 && <div role="group" aria-label="Shops so far" className="mt-4 flex flex-wrap gap-2">{offered.map((s) => <button key={s.id} type="button" aria-pressed={s === mine} onClick={() => pick(s)}
            className={`inline-flex min-h-12 max-w-full items-center gap-2 rounded-md border px-4 py-1 text-left font-semibold ${s === mine ? 'border-primary bg-card ring-2 ring-inset ring-primary text-primary-text' : 'border-border bg-card'}`}><MapPin size={16} className="shrink-0 text-primary-text" aria-hidden /><span className="min-w-0">{s === before && <span className="block text-xs font-normal text-muted-foreground">Same as last</span>}{s.name}</span></button>)}</div>}
          {shops.length < ALBUM_PLACES_MAX && <div className="mt-4"><PlaceSearch key={photo.key} chosen={shops} onAdd={pick} /></div>}
          <button type="button" className="btn-ghost mt-3 w-full" onClick={() => { const of = without(shopOf, photo.key); setShopOf(of); next(list, of); }}>Skip this photo</button></>}</>}
    </FullPage>}

    {step === 'order' && <FullPage title="Best first" onBack={() => { setAt(total - 1); setStep('shop'); }} footer={<button type="button" className="btn-primary btn-lg w-full" onClick={() => void send(list, shopOf)}>Make the album</button>}>
      <RankBoard tiers={false} numbers view="numbers" onView={() => {}} rankers={[{ id: userId, name: 'You', me: true, host: true, list }]} who="all" onWho={() => {}} stops={shops.map(asStop)} photoOf={(id) => picked.find((p) => shopOf[p.key] === id && !p.blob.type.startsWith('video/'))?.url ?? null} onChange={setList} />
    </FullPage>}

    {step === 'send' && <FullPage title={error ? 'Not finished' : 'Making your album'} onBack={() => { if (!error) return; if (made.current) onMade(made.current.id, true, people.length > 0); else setStep(!picked.length ? 'ask' : kind === 'photos' ? 'look' : list.length > 1 && kind === 'numbers' ? 'order' : 'shop'); }}>
      <div className="grid justify-items-center gap-4 py-16 text-center">{error ? <><p role="alert" className="text-destructive-text">{error}</p><button type="button" className="btn-primary w-full" onClick={() => void send(list, shopOf)}>Try again</button>
        {made.current && <button type="button" className="btn-ghost w-full" onClick={() => onMade(made.current!.id, true, people.length > 0)}>Open the album</button>}</>
        : <><Loader2 size={34} className="animate-spin text-primary-text" aria-hidden /><p role="status" className="text-muted-foreground">{picked.length && sent < picked.length ? picked.length > 1 ? `${sent} of ${picked.length} photos are in. Keep the app open.` : 'Sending your photo. Keep the app open.' : 'Nearly there.'}</p>
          {picked.length > 1 && <UploadBar done={sent} all={picked.length} />}</>}</div>
    </FullPage>}

    {cropping && <CropPage photo={cropping} onCrop={(part) => crop(cropping, part)} onBack={() => setCropping(null)} />}
    <LeaveDialog open={leaving} text="Your photos and choices won't be kept." onStay={() => setLeaving(false)} onLeave={onBack} />
  </>;
}
