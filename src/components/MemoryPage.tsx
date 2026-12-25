import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { Bookmark, Check, ChevronRight, ImagePlus, Loader2, Lock, LogOut, MapPin, Move, Pencil, Plus, RotateCw, Trash2, Trophy, Users, X } from 'lucide-react';
import {
  addMemoryPhotos, addMemoryPlace, changeMemoryPlace, deleteFriendPost, describeAlbumPhotos, fetchAlbumPhotos, fetchAlbumRanking, leaveMemory, moveAlbumPhoto, tagAlbumPhoto, MEMORY_PHOTOS_MAX, ALBUM_PLACES_MAX, MEMORY_TITLE_MAX, POST_MAX, removeMemoryItem, setAlbumOrder, setAlbumRanking, setMemoryPeople, updateMemory,
  type AlbumPhoto, type FriendActivity, type FriendWithProfile, type MemoryPlace, type MemoryStop,
} from '../lib/supabase';
import { everyoneIn, memoryContents, memoryCover, memoryPlacePhoto, nameList } from '../lib/friendActivity';
import { clock, facesOf, shortDay, shotsOf, type Shot } from '../lib/albums';
import { keepPlaces, memoryProblem } from '../lib/memoryPlaces';
import { takenAt } from '../lib/photoTime';
import { TIER_LOOK, type Ranked } from '../lib/ranking';
import { isVideo, PHOTOS_AT_ONCE, readyMedia, removePostPhotos, uploadPostPhotos } from '../lib/postPhotos';
import { usePostPhotos } from '../lib/usePostPhotos';
import { suburbOf } from '../lib/venuePage';
import { ConfirmDialog } from './ConfirmDialog';
import { FriendPicker } from './FriendPicker';
import { ChangeShop } from './ChangeShop';
import { FullPage } from './FullPage';
import { Face } from './Face';
import { Media } from './Media';
import { MemoryActions } from './Memory';
import { AlbumPhotoPage, PlaceChoice } from './AlbumPhotoPage';
import { PhotoMosaic } from './PhotoMosaic';
import { RankPage } from './RankPage';
import { PlaceSearch } from './PlaceSearch';
import { ShowToFriends } from './ShowToFriends';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/**
 * One album (founder, 25 Dec 2026): its cover, everyone in it, and the photos in different sizes under the place each is
 * from. Tap a face for one person's photos. Everyone in it adds photos and places; whoever made it changes the rest.
 */
export function MemoryPage({ item, userId, friends, onBack, onPlace, onSave, onChanged, onGone, onAddFriends, talk, onSaveAll, onPlan }: {
  item: FriendActivity; userId: string; friends: FriendWithProfile[]; onBack: () => void;
  onPlace: (stop: MemoryStop) => void; onSave: (stop: MemoryStop) => void;
  /** Something in it changed: read it again. */
  onChanged: () => Promise<void>;
  /** Deleted, or I left it. */
  onGone: () => void;
  onAddFriends: () => void;
  /** Like and comment on the whole album: the same ones as on the card. */
  talk: ReactNode;
  /** Every place I don't have yet, and a new plan with the same places. */
  onSaveAll: () => Promise<void>; onPlan: () => void;
}) {
  const album = item.album ?? [], stops = item.stops ?? [], photos = album.map((p) => p.photo);
  const own = memoryCover(item);
  const { links, failed: linksFailed, retry } = usePostPhotos(photos);
  const cover = links?.[photos.indexOf(own[0])] ?? (photos.length ? null : memoryPlacePhoto(item));
  const canAdd = item.is_own || !!item.is_member;
  const [open, setOpen] = useState<'places' | null>(null);
  const [editing, setEditing] = useState(false);
  /** Hearts, places and comments: the photos show without them until they load. */
  const [known, setKnown] = useState<AlbumPhoto[] | null>(null);
  const [who, setWho] = useState<string | null>(null);
  /** Chosen, waiting for where they were taken. */
  const [waiting, setWaiting] = useState<File[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [viewing, setViewing] = useState<string | null>(null);
  /** The photos without a shop, in the order they are gone through: it stays as they get one. */
  const [naming, setNaming] = useState<string[] | null>(null);
  /** The photos' new order, while whoever made the album moves them. */
  const [order, setOrder] = useState<string[] | null>(null);
  /** Best shop first; null when this album isn't ranked. */
  const [ranking, setRanking] = useState<Ranked[] | null>(null);
  const [rankOpen, setRankOpen] = useState(false);
  const [rankError, setRankError] = useState('');
  const [ask, setAsk] = useState<'delete' | 'leave' | null>(null);
  const [draft, setDraft] = useState({ title: '', body: '', shared: false, people: [] as string[] });
  const people = everyoneIn(item, userId), faces = facesOf(item, userId);
  const inside = photos.join();
  const read = useCallback(async () => { try { setKnown(await fetchAlbumPhotos(item.item_id)); } catch { /* the photos still show */ } }, [item.item_id]);
  useEffect(() => { void read(); }, [read, inside]);
  const patch = (id: string, next: Partial<Shot>) => setKnown((now) => now && now.map((p) => p.id === id ? { ...p, ...next } as AlbumPhoto : p));
  const spot = (p: Shot) => { const at = order?.indexOf(p.id) ?? -1; return at < 0 ? Infinity : at; };
  const everyShot = order ? shotsOf(item, known).sort((a, b) => spot(a) < spot(b) ? -1 : spot(a) > spot(b) ? 1 : 0) : shotsOf(item, known);
  const by = who && faces.find((f) => f.id === who);
  const shots = by ? everyShot.filter((p) => p.user_id ? p.user_id === by.id : by.me ? p.is_own : p.by_name === by.name) : everyShot;
  const link = (name: string) => links?.[photos.indexOf(name)];
  // With one place every photo is from there, until someone gives a photo its own.
  // Not in a ranking: there it would put one shop's name on photos of all the others (founder, 25 Dec 2026).
  const only = !ranking && stops.length === 1 && !everyShot.some((p) => p.place_id) ? stops[0] : undefined;
  const placeOf = (p: Shot) => only ? only.id : stops.some((s) => s.id === p.place_id) ? p.place_id : null;
  const loose = shots.filter((p) => !placeOf(p));
  const nameless = known && !only ? loose.filter((p) => p.can_remove) : [];
  const day = everyShot.map((p) => p.taken_at).filter(Boolean).sort()[0] ?? item.happened_at;
  const toggle = (what: NonNullable<typeof open>) => { setError(''); setStatus(''); setOpen(open === what ? null : what); };

  /** One change at a time, then the memory as it is now. */
  const change = async (what: string, work: () => Promise<unknown>, otherwise = 'That could not be saved. Check your connection and try again.') => {
    if (busy) return false;
    setBusy(what); setError(''); setStatus('');
    try { await work(); } catch (e) { setError(memoryProblem(e, otherwise)); setBusy(null); return false; }
    // It is saved, whatever happens to reading it again.
    await onChanged().catch(() => setError('Saved, but the page could not refresh. Go back and open it again.'));
    setBusy(null);
    return true;
  };
  const swapPhotos = (a: string, b: string) => setOrder((now) => now && now.map((id) => id === a ? b : id === b ? a : id));
  // Not while one person's photos show: their order is the whole album's.
  const moving = item.is_own && !by && !busy ? { on: !!order, onStart: () => { setOpen(null); setOrder(everyShot.map((p) => p.id)); }, onSwap: swapPhotos } : undefined;
  const saveOrder = async () => { if (order!.join() === album.map((p) => p.id).join()) { setOrder(null); return; } if (await change('order', () => setAlbumOrder(item.item_id, order!))) { setOrder(null); setStatus('Saved.'); } };

  useEffect(() => { let live = true; fetchAlbumRanking(item.item_id).then((list) => { if (live) { setRanking(list); savedRank.current = list; } }, () => {}); return () => { live = false; }; }, [item.item_id]);
  const savedRank = useRef<Ranked[] | null>(null), nextRank = useRef<Ranked[] | null>(null), saving = useRef(false);
  /** Shown at once. Quick taps are saved one after the other, and only the newest matters. */
  const rank = async (list: Ranked[]) => {
    setRanking(list); setRankError(''); nextRank.current = list;
    if (saving.current) return;
    saving.current = true;
    try { while (nextRank.current) { const now: Ranked[] = nextRank.current; nextRank.current = null; await setAlbumRanking(item.item_id, true, now); savedRank.current = now; } }
    catch { nextRank.current = null; setRanking(savedRank.current); setRankError('That could not be saved. Check your connection and try again.'); }
    saving.current = false;
  };
  /** The wrong shop: another one takes its photos and its rank. */
  const [wrong, setWrong] = useState<MemoryStop | null>(null);
  const changeShop = async (stop: MemoryStop, to: MemoryPlace) => {
    await changeMemoryPlace(stop.id, to);
    // It is saved, whatever happens to reading it again.
    await Promise.all([onChanged(), read(), ranking && fetchAlbumRanking(item.item_id).then((list) => { savedRank.current = list; setRanking(list); })]).catch(() => {});
    void keepPlaces([to]);
  };
  const startRanking = () => void change('rank', async () => { await setAlbumRanking(item.item_id, true); const list = await fetchAlbumRanking(item.item_id) ?? []; savedRank.current = list; setRanking(list); setRankError(''); setRankOpen(true); });
  const stopRanking = async () => { try { await setAlbumRanking(item.item_id, false); setRankOpen(false); setRanking(null); } catch { setRankError('That could not be saved. Check your connection and try again.'); } };
  /** A photo's shop, from the ranking: one of the album's, or any other. Returns its id in the album. */
  const nameShop = async (photo: string, to: MemoryStop | MemoryPlace | null) => {
    if (!to) { await moveAlbumPhoto(photo, null); patch(photo, { place_id: null, place_name: null, place_address: null }); return null; }
    const inside = 'id' in to ? to.id : null;
    if (inside) await moveAlbumPhoto(photo, inside);
    const id = inside ?? await tagAlbumPhoto(photo, to as MemoryPlace);
    patch(photo, { place_id: id, place_name: to.name, place_address: to.address });
    if (!inside) { await onChanged().catch(() => {}); void keepPlaces([to as MemoryPlace]); }
    return id;
  };
  // Places can leave the album after they were ranked.
  const rankList = ranking?.filter((r) => stops.some((s) => s.id === r.id)) ?? null;
  const shopPhoto = (id: string) => { const shot = everyShot.find((p) => placeOf(p) === id && !isVideo(p.photo)); return (shot && link(shot.photo)) ?? stops.find((s) => s.id === id)?.photo_url ?? null; };
  const choosePhotos = (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!chosen.length) return;
    if (stops.length > 1) setWaiting(chosen); else void addPhotos(chosen, null);
  };
  const addPhotos = async (chosen: File[], place: MemoryStop | null) => {
    const files = chosen.slice(0, PHOTOS_AT_ONCE);
    setWaiting(null);
    let bad = 0, why = '';
    const done = await change('photos', async () => {
      const ready: { blob: Blob; taken: string | null }[] = [];
      // One at a time: several big photos at once can be too much for a phone.
      for (const file of files) { try { ready.push({ blob: await readyMedia(file), taken: await takenAt(file) }); } catch (problem) { bad++; why = (problem as Error).message; } }
      if (!ready.length) throw new Error(why);
      const names = await uploadPostPhotos(userId, ready.map((r) => r.blob));
      try { await addMemoryPhotos(item.item_id, names); } catch (problem) { void removePostPhotos(names); throw problem; }
      // They are in, even when this last part fails: then they show without a time and place.
      await describeAlbumPhotos(names, ready.map((r) => r.taken), place?.id ?? null).catch(() => {});
    }, 'They could not be added. Check your connection and try again.');
    if (done) { setWho(null); setStatus(bad ? `${bad} could not be added: ${why} The rest are in.` : chosen.length > files.length ? `The first ${files.length} are in. You can add more.` : 'Added.'); }
  };
  const addPlace = async (place: MemoryPlace) => {
    if (await change('places', () => addMemoryPlace(item.item_id, place)) && !await keepPlaces([place])) setStatus('Added here, but it could not be put in your venues.');
  };
  const removePhoto = async (id: string) => {
    const photo = album.find((p) => p.id === id);
    await removeMemoryItem(id);
    // Only my own files can be deleted; anyone else's can no longer be seen.
    if (photo?.photo.startsWith(`${userId}/`)) void removePostPhotos([photo.photo]);
    await onChanged().catch(() => setViewing(null));
  };
  const picture = photos.length > 0 || !!cover;
  // "with Mia and you": me last, in small letters even when alone.
  const withWhom = nameList((item.people ?? []).map((p) => ({ name: p.id === userId ? 'you' : p.name })).sort((x, y) => Number(x.name === 'you') - Number(y.name === 'you')));
  const startEdit = () => { setError(''); setStatus(''); setDraft({ title: item.title!, body: item.body ?? '', shared: !!item.shared, people: (item.people ?? []).map((p) => p.id) }); setEditing(true); };
  const saveEdit = async () => {
    const before = (item.people ?? []).map((p) => p.id).sort().join(), after = [...draft.people].sort().join();
    const ok = await change('edit', async () => {
      await updateMemory(item.item_id, { title: draft.title, body: draft.body, shared: draft.shared });
      if (before !== after) await setMemoryPeople(item.item_id, draft.people);
    });
    if (ok) { setEditing(false); setStatus('Saved.'); }
  };

  /** A place's name, when they were there, and its bookmark. */
  const heading = (stop: MemoryStop, time: string | undefined) => <div className="flex items-center gap-2">
    <button type="button" className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 text-left" onClick={() => onPlace(stop)}>
      <MapPin size={21} className="shrink-0 text-primary-text" aria-hidden />
      <span className="min-w-0"><span className="look-heading block text-heading leading-tight">{stop.name}</span>
        <span className="block text-small text-muted-foreground">{[time && clock(time), suburbOf(stop.address)].filter(Boolean).join(' · ')}</span>
        {stop.note && <span className="block text-small">{stop.note}</span>}</span>
    </button>
    {open === 'places' && stop.can_remove && <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full text-info" aria-label={`Change ${stop.name}`} disabled={!!busy} onClick={() => setWrong(stop)}><Pencil size={18} aria-hidden /></button>}
    {open === 'places' && stop.can_remove ? <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full text-destructive-text" aria-label={`Remove ${stop.name}`} disabled={!!busy} onClick={() => void change('places', () => removeMemoryItem(stop.id))}><X size={19} aria-hidden /></button>
      : stop.is_mine ? <span className="inline-flex min-h-11 shrink-0 items-center gap-1.5 px-2 text-small font-semibold text-success" role="img" aria-label={`${stop.name} is in your venues`}><Check size={18} aria-hidden />Saved</span>
      : <button type="button" className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md bg-info-soft px-4 text-small font-semibold text-info" aria-label={`Save ${stop.name}`} onClick={() => onSave(stop)}><Bookmark size={17} aria-hidden />Save</button>}
  </div>;

  return <FullPage title={item.title!} onBack={() => { if (order) setOrder(null); else onBack(); }}
    cover={(title) => <><div className={picture ? 'aspect-[13/10] max-h-[50dvh] w-full overflow-hidden bg-muted' : 'bg-primary-soft pt-[calc(env(safe-area-inset-top,0px)+72px)] text-primary-soft-foreground'}>
      {cover && <Media name={own[0] ?? ''} url={cover} className="size-full object-cover" />}
      <div className={picture ? 'photo-words absolute inset-x-0 bottom-0 px-4 pb-9 pt-20 sm:px-6' : 'px-4 pb-9 sm:px-6'}>{title}<p className="text-small font-semibold">{shortDay(day)} · {memoryContents(item)}</p></div>
    </div>
    {item.is_own && !order && <button type="button" className="reference-bell rounded-full border border-border bg-card text-foreground" style={{ position: 'absolute', right: '1rem', top: 'calc(env(safe-area-inset-top, 0px) + 1rem)' }} aria-label="Edit album" onClick={startEdit}><Pencil size={19} aria-hidden /></button>}
    <span aria-hidden className="absolute inset-x-0 -bottom-px block h-5 rounded-t-lg bg-background" /></>}
    footer={order ? <><p className="mb-2 text-center text-small">Hold and drag any photo, then tap Done.</p>
      <div className="flex gap-2"><button type="button" className="btn-outline min-h-12 flex-1" disabled={!!busy} onClick={() => setOrder(null)}>Cancel</button>
        <button type="button" className="btn-primary min-h-12 flex-[1.4]" disabled={!!busy} onClick={() => void saveOrder()}>{busy === 'order' && <Loader2 size={18} className="animate-spin" aria-hidden />}{busy === 'order' ? 'Saving…' : 'Done'}</button></div>
      {error && <p role="alert" className="mt-2 text-center text-small text-destructive-text">{error}</p>}</>
      : canAdd && <div className="flex gap-2">
      {stops.length > 0 && <button type="button" className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-md border-2 border-accent-highlight bg-card px-3 font-bold text-accent-highlight" aria-label={`Go again: plan ${item.title}`} onClick={onPlan}><RotateCw size={18} aria-hidden />Go again</button>}
      {photos.length < MEMORY_PHOTOS_MAX && <label className={`btn-primary min-h-12 flex-[1.4] cursor-pointer px-3 focus-within:ring-2 focus-within:ring-ring ${busy ? 'pointer-events-none opacity-60' : ''}`}>
      {busy === 'photos' ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <ImagePlus size={20} aria-hidden />}{busy === 'photos' ? 'Adding…' : 'Add photos'}
      <input type="file" accept="image/*,video/mp4,video/quicktime,video/webm" multiple className="sr-only" aria-label="Add photos and videos to this memory" disabled={!!busy} onChange={choosePhotos} /></label>}
    </div>}>
    {people.length > 1 && <div role="group" aria-label="Whose photos" className="-mx-4 flex gap-1 overflow-x-auto px-3 pt-1 [scrollbar-width:none] sm:-mx-6 sm:px-5">
      {[null, ...faces].map((f) => { const on = who === (f?.id ?? null), label = !f ? 'All' : f.me ? 'You' : f.name.trim().split(/\s+/)[0];
        return <button key={f?.id ?? 'all'} type="button" aria-pressed={on} aria-label={f ? `Photos by ${f.me ? 'you' : f.name}` : 'All photos'} className="grid w-[4.5rem] shrink-0 justify-items-center gap-1 py-1" onClick={() => setWho(f?.id ?? null)}>
          <span className={`rounded-full border-[3px] p-0.5 ${on ? 'border-primary' : 'border-transparent'}`}>{f ? <Face name={f.me ? 'You' : f.name} className="size-10" /> : <span aria-hidden className="grid size-10 place-items-center rounded-full bg-foreground text-small font-bold text-background">{everyShot.length}</span>}</span>
          <span className={`w-full truncate text-center text-small ${on ? 'font-bold' : 'text-muted-foreground'}`}>{label}</span></button>; })}
    </div>}
    {item.body && <p className="mt-3 whitespace-pre-line text-[1.125rem] leading-7">{item.body}</p>}
    <p className="mt-3 text-small text-muted-foreground">Made by <strong className="text-foreground">{item.is_own ? 'you' : item.display_name}</strong>{withWhom && <> with {withWhom}</>}</p>
    {canAdd && <p className="mt-1 flex items-center gap-1.5 text-small text-muted-foreground">{item.shared ? <Users size={15} className="shrink-0" aria-hidden /> : <Lock size={15} className="shrink-0" aria-hidden />}{item.shared ? `All of ${item.is_own ? 'your' : `${item.display_name}'s`} friends can see this.` : 'Only the people in it can see this.'}</p>}
    {error && !order && <p role="alert" className="mt-3 text-small text-destructive-text">{error}</p>}
    {status && <p role="status" className="mt-3 text-small text-muted-foreground">{status}</p>}

    {linksFailed && <button type="button" className="btn-outline btn-sm mt-3 min-h-11 w-full" onClick={retry}>Photos didn't load. Try again</button>}
    {item.is_own && !ranking && everyShot.length > 0 && <div className="mt-3"><button type="button" className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-info-soft px-4 text-small font-semibold text-info" disabled={!!busy} onClick={startRanking}>{busy === 'rank' ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Trophy size={16} aria-hidden />}Rank the shops</button></div>}
    {item.is_own && !by && everyShot.length > 1 && <p className="mt-2 flex items-center gap-1.5 text-small text-muted-foreground"><Move size={15} className="shrink-0" aria-hidden />Hold a photo to move it.</p>}
    {rankList && !by && (item.is_own || rankList.length > 0) && <button type="button" className="mt-4 flex w-full items-center gap-3 rounded-lg border border-border bg-card p-3 text-left" onClick={() => setRankOpen(true)}>
      <Trophy size={22} className="shrink-0 text-primary-text" aria-hidden />
      <span className="min-w-0 flex-1"><span className="look-heading block text-heading">The ranking</span>
        {rankList.length ? <span className="mt-1.5 grid gap-1.5">{rankList.slice(0, 3).map((r, i) => <span key={r.id} className="flex min-w-0 items-center gap-2 text-small"><span className="w-4 shrink-0 font-bold tabular-nums">{i + 1}</span><span className={`look-heading grid size-6 shrink-0 place-items-center rounded-sm ${TIER_LOOK[r.tier]}`}>{r.tier}</span><span className="truncate font-semibold">{stops.find((s) => s.id === r.id)!.name}</span></span>)}</span>
          : <span className="block text-small text-muted-foreground">Nothing ranked yet. Tap to start.</span>}</span>
      <ChevronRight size={20} className="shrink-0 text-muted-foreground" aria-hidden /></button>}
    {by && !shots.length && <p className="mt-6 text-center text-small text-muted-foreground">No photos from {by.me ? 'you' : by.name} yet.</p>}
    {stops.map((stop) => {
      const here = shots.filter((p) => placeOf(p) === stop.id);
      if (by && !here.length) return null;
      return <section key={stop.id} aria-label={stop.name} className="mt-5">{heading(stop, here.map((p) => p.taken_at).filter((t): t is string => !!t).sort()[0])}
        {here.length > 0 && <div className="mt-1.5"><PhotoMosaic shots={here} link={link} label={`Photos of ${stop.name}`} onOpen={setViewing} moving={moving} /></div>}</section>;
    })}
    {loose.length > 0 && <section aria-label={stops.length ? 'More photos' : 'Photos'} className="mt-5">
      {stops.length > 0 && <h2 className="look-heading mb-1.5 text-heading">{loose.length === shots.length ? 'Photos' : 'More photos'}</h2>}
      {nameless.length > 0 && <button type="button" className="mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-info-soft px-4 text-small font-semibold text-info" onClick={() => { setNaming(nameless.map((p) => p.id)); setViewing(nameless[0].id); }}><MapPin size={16} aria-hidden />{nameless.length === 1 ? 'Add its shop' : `Add shops to ${nameless.length} photos`}</button>}
      <PhotoMosaic shots={loose} link={link} label="Photos" onOpen={setViewing} moving={moving} /></section>}
    {canAdd && !order && <div className="mt-4">
      <button type="button" className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-info-soft px-4 text-small font-semibold text-info" aria-expanded={open === 'places'} onClick={() => toggle('places')}>{open === 'places' ? 'Done' : <><Plus size={17} aria-hidden />{stops.length ? 'Add or change a place' : 'Add a place'}</>}</button>
      {open === 'places' && stops.length < ALBUM_PLACES_MAX && <div className="mt-2 rounded-lg border border-border bg-card p-3"><PlaceSearch chosen={stops} disabled={!!busy} onAdd={(place) => void addPlace(place)} /></div>}
    </div>}
    {(!canAdd || stops.some((s) => !s.is_mine)) && <MemoryActions item={item} onSaveAll={onSaveAll} onPlan={canAdd ? undefined : onPlan} />}
    {talk}

    <Dialog open={editing} onOpenChange={(o) => { if (!busy) setEditing(o); }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Edit album</DialogTitle></DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); void saveEdit(); }}>
          <label className="text-label" htmlFor="edit-title">Name</label>
          <input id="edit-title" className="ux-field mt-2 w-full" maxLength={MEMORY_TITLE_MAX} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          <label className="mt-4 block text-label" htmlFor="edit-body">Caption</label>
          <textarea id="edit-body" className="ux-field mt-2 min-h-24 w-full py-3" maxLength={POST_MAX} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
          <h3 className="mt-4 text-label">Who's in it</h3><p className="text-small text-muted-foreground">They can add their own photos and places.</p>
          <FriendPicker friends={friends} chosen={draft.people} disabled={!!busy} onAddFriends={onAddFriends} onChange={(people) => setDraft({ ...draft, people })} />
          <ShowToFriends shared={draft.shared} onChange={(shared) => setDraft({ ...draft, shared })} />
          {draft.shared && !item.shared && (people.length > 1 || draft.people.length > 0) && <p className="mt-2 text-small text-muted-foreground">That includes what other people added. Check with them first.</p>}
          {error && <p role="alert" className="mt-3 text-small text-destructive-text">{error}</p>}
          <button type="submit" className="btn-primary mt-4 w-full" disabled={!!busy || !draft.title.trim()}>{busy === 'edit' && <Loader2 size={16} className="animate-spin" aria-hidden />}{busy === 'edit' ? 'Saving…' : 'Save changes'}</button>
          <button type="button" className="btn-ghost mt-2 w-full text-destructive-text" disabled={!!busy} onClick={() => { setEditing(false); setAsk('delete'); }}><Trash2 size={17} aria-hidden />Delete album</button>
        </form>
      </DialogContent>
    </Dialog>
    {item.is_member && <button type="button" className="btn-ghost mt-6 w-full text-muted-foreground" onClick={() => setAsk('leave')}><LogOut size={17} aria-hidden />Leave album</button>}

    <Dialog open={!!waiting} onOpenChange={(o) => { if (!o) setWaiting(null); }}>
      <DialogContent className="max-w-sm"><DialogHeader><DialogTitle>{waiting?.length === 1 ? 'Where was this?' : 'Where were these?'}</DialogTitle><DialogDescription>You can change it for each photo later.</DialogDescription></DialogHeader>
        <PlaceChoice stops={stops} none="Different shops, or not sure" onChoose={(stop) => { if (waiting) void addPhotos(waiting, stop); }} /></DialogContent>
    </Dialog>
    <ChangeShop stop={wrong} onChange={changeShop} onClose={() => setWrong(null)} />
    {rankOpen && rankList && <RankPage title={item.title!} stops={stops} list={rankList} photoOf={shopPhoto} host={item.is_own ? null : item.display_name} error={rankError} onBack={() => { setRankOpen(false); setRankError(''); }}
      onChange={item.is_own ? (list) => void rank(list) : undefined} photos={item.is_own && known ? everyShot.filter((p) => p.can_remove).map((p) => ({ id: p.id, photo: p.photo, url: link(p.photo) ?? null, place: placeOf(p) })) : []} onName={nameShop} onShop={changeShop} onOff={item.is_own ? stopRanking : undefined} />}
    {viewing !== null && <AlbumPhotoPage rank={rankList ? { list: rankList, error: rankError, onChange: item.is_own ? (list) => void rank(list) : undefined } : undefined} only={only} naming={naming?.length} shots={naming ? shots.filter((s) => naming.includes(s.id)) : shots} link={link} start={viewing} stops={stops} onPatch={patch} onRemove={removePhoto} onPlaces={onChanged}
      onClose={() => { setViewing(null); setNaming(null); void read(); void onChanged().catch(() => {}); }} />}
    <ConfirmDialog open={ask === 'delete'} onOpenChange={(o) => { if (!o) setAsk(null); }} title="Delete this album?" body={`It goes for everyone in it, photos included. This can't be undone.`} confirm="Delete album"
      onConfirm={async () => { await deleteFriendPost(item.item_id); void removePostPhotos(photos.filter((p) => p.startsWith(`${userId}/`))); onGone(); }} />
    <ConfirmDialog open={ask === 'leave'} onOpenChange={(o) => { if (!o) setAsk(null); }} title="Leave this album?" body="The photos and videos you added go with you. The places stay." confirm="Leave"
      onConfirm={async () => { void removePostPhotos(await leaveMemory(item.item_id)); onGone(); }} />
  </FullPage>;
}
