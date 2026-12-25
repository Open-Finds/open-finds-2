import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { ChevronRight, ImagePlus, ListOrdered, Loader2, Lock, LogOut, MapPin, MessageCircle, Pencil, RotateCw, Trash2, Trophy, Users } from 'lucide-react';
import {
  addMemoryPhotos, addMemoryPlace, changeMemoryPlace, deleteFriendPost, describeAlbumPhotos, fetchAlbumPhotos, fetchAlbumRanking, leaveMemory, MEMORY_PHOTOS_MAX, ALBUM_PLACES_MAX, MEMORY_TITLE_MAX, POST_MAX, removeMemoryItem, setAlbumOrder, setAlbumRanking, setMemoryPeople, updateMemory,
  type AlbumPhoto, type FriendActivity, type FriendWithProfile, type MemoryPlace, type MemoryStop,
} from '../lib/supabase';
import { everyoneIn, memoryPlacePhoto, nameList } from '../lib/friendActivity';
import { facesOf, shortDay, shotsOf, type Shot } from '../lib/albums';
import { keepPlaces, memoryProblem } from '../lib/memoryPlaces';
import { readCached, writeCached } from '../lib/cache';
import { useVideosAhead, useVideoStills } from '../lib/videoStill';
import { useNameShops } from '../lib/nameShops';
import type { Picked } from '../lib/pickedPhotos';
import { TIER_LOOK, type Ranked } from '../lib/ranking';
import { isVideo, removePostPhotos, uploadPostPhotos } from '../lib/postPhotos';
import { usePostPhotos } from '../lib/usePostPhotos';
import { useUndoNote } from '../lib/undoNote';
import { AlbumCollage } from './AlbumCollage';
import { AlbumCommentsPage } from './AlbumCommentsPage';
import { AlbumPodium } from './AlbumPodium';
import { AlbumPhotosPage } from './AlbumPhotosPage';
import { AlbumPlaces, ToName } from './AlbumPlaces';
import { AlbumTagPage } from './AlbumTagPage';
import { ConfirmDialog } from './ConfirmDialog';
import { FriendPicker } from './FriendPicker';
import { ChangeShop } from './ChangeShop';
import { FullPage } from './FullPage';
import { MoreMenu } from './MoreMenu';
import { MemoryActions } from './Memory';
import { AddPhotosPage } from './AddPhotosPage';
import { AlbumPhotoPage } from './AlbumPhotoPage';
import { RankPage } from './RankPage';
import { PlaceSearch } from './PlaceSearch';
import { ShopPicture } from './ShopPicture';
import { ShowToFriends } from './ShowToFriends';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';

/**
 * One album, like a phone's home screen (founder, 25 Dec 2026): its photos first, then a tile each for the ranking, the
 * places and the comments. Each opens on its own page. Everyone in it adds photos and places; whoever made it changes the rest.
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
  /** Shops taken out just now: gone at once, saved behind the scenes. */
  const [gone, setGone] = useState<string[]>([]);
  const album = item.album ?? [], stops = (item.stops ?? []).filter((s) => !gone.includes(s.id)), photos = album.map((p) => p.photo);
  const { links, failed: linksFailed, retry } = usePostPhotos(photos);
  const cover = photos.length ? null : memoryPlacePhoto(item);
  const canAdd = item.is_own || !!item.is_member;
  /** The page over the album. */
  const [open, setOpen] = useState<'photos' | 'places' | 'comments' | 'ranking' | null>(null);
  const [editing, setEditing] = useState(false);
  /** Hearts, places and comments: the photos show without them until they load. */
  const [known, setKnown] = useState<AlbumPhoto[] | null>(null);
  /** Chosen, being looked over before they go in. */
  const [waiting, setWaiting] = useState<File[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  /** The open photo, and the ones to swipe through. */
  const [viewing, setViewing] = useState<{ id: string; among: string[] } | null>(null);
  /** The photos without a shop, in the order they are gone through: it stays as they get one. */
  const [naming, setNaming] = useState<string[] | null>(null);
  /** Best shop first; null when this album isn't ranked. */
  const [ranking, setRanking] = useState<Ranked[] | null>(null);
  const [rankRead, setRankRead] = useState(false);
  const [rankError, setRankError] = useState('');
  const [ask, setAsk] = useState<'delete' | 'leave' | null>(null);
  const [draft, setDraft] = useState({ title: '', body: '', shared: false, people: [] as string[] });
  const people = everyoneIn(item, userId), faces = facesOf(item, userId);
  const inside = photos.join();
  const read = useCallback(async () => { try { setKnown(await fetchAlbumPhotos(item.item_id)); } catch { /* the photos still show */ } }, [item.item_id]);
  useEffect(() => { void read(); }, [read, inside]);
  const patch = (id: string, next: Partial<Shot>) => setKnown((now) => now && now.map((p) => p.id === id ? { ...p, ...next } as AlbumPhoto : p));
  const shots = shotsOf(item, known);
  const link = (name: string) => links?.[photos.indexOf(name)];
  // With one place every photo is from there, until someone gives a photo its own.
  // Not in a ranking: there it would put one shop's name on photos of all the others (founder, 25 Dec 2026).
  const only = !ranking && stops.length === 1 && !shots.some((p) => p.place_id) ? stops[0] : undefined;
  // A shop chosen a moment ago counts already, though the album doesn't know it yet.
  const placeOf = (p: Shot) => only ? only.id : p.place_id;
  const nameless = known && !only ? shots.filter((p) => p.can_remove && !p.place_id) : [];
  const { name: nameShop, notice, fresh, settled } = useNameShops({ onPatch: patch, onNewShop: onChanged });
  const { node: undoNote, say } = useUndoNote();
  const day = shots.map((p) => p.taken_at).filter(Boolean).sort()[0] ?? item.happened_at;
  const show = (what: typeof open) => { setError(''); setStatus(''); setRankError(''); setOpen(what); };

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
  const saveOrder = async (ids: string[]) => { const ok = await change('order', () => setAlbumOrder(item.item_id, ids)); if (ok) setStatus('Saved.'); else setError(''); return ok; };

  useEffect(() => { let live = true; fetchAlbumRanking(item.item_id).then((list) => { if (live) { setRanking(list); savedRank.current = list; setRankRead(true); } }, () => {}); return () => { live = false; }; }, [item.item_id]);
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
  const startRanking = () => void change('rank', async () => { await setAlbumRanking(item.item_id, true); const list = await fetchAlbumRanking(item.item_id) ?? []; savedRank.current = list; setRanking(list); setRankError(''); setOpen('ranking'); });
  const stopRanking = async () => { try { await setAlbumRanking(item.item_id, false); setOpen(null); setRanking(null); } catch { setRankError('That could not be saved. Check your connection and try again.'); } };
  /** Takes a shop out. Its photos stay, without a shop. */
  const takeOut = async (stop: MemoryStop) => {
    await removeMemoryItem(stop.id);
    setGone((now) => [...now, stop.id]);
    setKnown((now) => now && now.map((p) => p.place_id === stop.id ? { ...p, place_id: null, place_name: null, place_address: null } : p));
    await onChanged().catch(() => {});
  };
  const [removing, setRemoving] = useState<MemoryStop | null>(null);
  const removals = useRef<Promise<unknown>>(Promise.resolve());
  /** One nobody took a photo at goes at once, with Undo. Anything that would lose something asks first. */
  const removeShop = (stop: MemoryStop) => {
    if (!idle(stop.id) || stop.note) { setRemoving(stop); return; }
    setError(''); setStatus(''); setGone((now) => [...now, stop.id]);
    const job = removals.current.then(async () => {
      try { await removeMemoryItem(stop.id); } catch { setGone((now) => now.filter((id) => id !== stop.id)); setError(`${stop.name} could not be removed. Check your connection and try again.`); return false; }
      await onChanged().catch(() => {});
      return true;
    });
    removals.current = job;
    say(`${stop.name} is removed`, () => { removals.current = job.then(async (done) => {
      if (!done) return;
      try { await addMemoryPlace(item.item_id, { name: stop.name, address: stop.address, type: stop.type, lat: stop.lat, lon: stop.lon, tags: stop.tags, photo_url: stop.photo_url }); await onChanged(); }
      catch { setError(`${stop.name} could not be put back. Add it again below.`); }
    }); });
  };
  // Places can leave the album after they were ranked.
  const rankList = ranking?.filter((r) => stops.some((s) => s.id === r.id)) ?? null;
  // A shop with only a video wears a still of it (founder, 25 Dec 2026).
  const videos = shots.filter((p) => isVideo(p.photo)).map((p) => ({ name: p.photo, url: link(p.photo) })), stillOf = useVideoStills(videos);
  useVideosAhead(videos);
  const pictureOf = (p: Shot) => isVideo(p.photo) ? stillOf(p.photo) : link(p.photo);
  const from = (id: string) => shots.filter((p) => placeOf(p) === id);
  const shopShot = (id: string) => { const here = from(id); return here.find((p) => !isVideo(p.photo)) ?? here[0]; };
  const shopPhoto = (id: string) => { const shot = shopShot(id); return (shot && pictureOf(shot)) ?? stops.find((s) => s.id === id)?.photo_url ?? null; };
  const ranked = (id: string) => !!rankList?.some((r) => r.id === id);
  // Not known until the photos are.
  const idle = (id: string) => !!known && !from(id).length && !ranked(id);
  const waitingShops = known && rankList ? stops.filter((s) => !ranked(s.id) && from(s.id).length > 0) : [];
  // The three best, for the top of the page. As they were last time until they are read, so it doesn't change under the eye.
  const topKey = `album-top:${item.item_id}`, [topWas] = useState(() => readCached<{ id: string; photo: string | null }[]>(topKey) ?? []);
  const topNow = known && rankRead ? JSON.stringify((rankList ?? []).slice(0, 3).map((r) => ({ id: r.id, photo: shopShot(r.id)?.photo ?? null }))) : null;
  useEffect(() => { if (topNow) writeCached(topKey, JSON.parse(topNow)); }, [topKey, topNow]);
  const best = (topNow ? JSON.parse(topNow) as typeof topWas : topWas).flatMap(({ id, photo }) => {
    const stop = stops.find((s) => s.id === id), shot = shots.find((p) => p.photo === photo);
    return stop ? [{ id, name: stop.name, shot, picture: (shot && pictureOf(shot)) ?? stop.photo_url }] : [];
  });
  const openBest = (id: string) => { const shot = best.find((b) => b.id === id)?.shot, here = from(id).map((p) => p.id); if (shot) setViewing({ id: shot.id, among: here.length ? here : [shot.id] }); else show('ranking'); };
  const said = [...shots].reverse().find((p) => p.said), comments = shots.reduce((n, p) => n + p.comments, 0) + (item.comment_count ?? 0);
  const startNaming = () => { setError(''); setStatus(''); setNaming(nameless.map((p) => p.id)); };
  const toName = { count: nameless.length, picture: nameless.map(pictureOf).find(Boolean) ?? null };
  const choosePhotos = (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!chosen.length) return;
    setError(''); setStatus(''); setWaiting(chosen);
  };
  const addPhotos = async (chosen: Picked[], place: MemoryStop | null) => {
    let why: string | null = null;
    const done = await change('photos', async () => {
      try {
        const names = await uploadPostPhotos(userId, chosen.map((p) => p.blob));
        try { await addMemoryPhotos(item.item_id, names); } catch (problem) { void removePostPhotos(names); throw problem; }
        // They are in, even when this last part fails: then they show without a time and place.
        await describeAlbumPhotos(names, chosen.map((p) => p.taken), place?.id ?? null).catch(() => {});
      } catch (problem) { why = memoryProblem(problem, 'They could not be added. Check your connection and try again.'); throw problem; }
    });
    if (done) { setWaiting(null); setStatus('Added.'); } else setError('');
    return done ? null : why ?? 'Something else is still being saved. Try again in a moment.';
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

  const addPhotosButton = (className: string) => canAdd && photos.length < MEMORY_PHOTOS_MAX && <label className={`${className} min-h-12 cursor-pointer px-3 focus-within:ring-2 focus-within:ring-ring ${busy ? 'pointer-events-none opacity-60' : ''}`}>
    {busy === 'photos' ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <ImagePlus size={20} aria-hidden />}{busy === 'photos' ? 'Adding…' : 'Add photos'}
    <input type="file" accept="image/*,video/mp4,video/quicktime,video/webm" multiple className="sr-only" aria-label="Add photos and videos to this memory" disabled={!!busy} onChange={choosePhotos} /></label>;
  const message = <>{error && <p role="alert" className="mt-3 text-small text-destructive-text">{error}</p>}{status && <p role="status" className="mt-3 text-small text-muted-foreground">{status}</p>}</>;
  const tile = 'flex min-w-0 flex-col items-start gap-1 rounded-lg border border-border bg-card p-4 text-left';
  const pill = 'rounded-full bg-info-soft px-3 py-1 text-small font-semibold text-info';
  const more = [...(item.is_own ? [{ label: 'Edit album', icon: Pencil, onChoose: startEdit }, { label: 'Delete album', icon: Trash2, danger: true, onChoose: () => setAsk('delete') }] : []),
    ...(item.is_member ? [{ label: 'Leave album', icon: LogOut, danger: true, onChoose: () => setAsk('leave') }] : [])];

  return <FullPage title={item.title!} onBack={onBack}
    cover={(title) => <>
      {best.length ? <AlbumPodium shops={best} onOpen={openBest} />
        : photos.length ? <AlbumCollage shots={shots} link={link} onOpen={(id) => setViewing({ id, among: shots.map((p) => p.id) })} onAll={() => show('photos')} />
        : cover ? <div className="aspect-[13/10] max-h-[40dvh] w-full overflow-hidden bg-muted"><img src={cover} alt="" referrerPolicy="no-referrer" className="size-full object-cover" /></div>
        : <div className="h-[calc(env(safe-area-inset-top,0px)+72px)]" />}
      <div className="px-4 pt-4 sm:px-6"><div className="flex items-start gap-3"><div className="min-w-0 flex-1">{title}</div>
        {photos.length > 0 && <button type="button" className="inline-flex min-h-11 shrink-0 items-center gap-0.5 text-small font-semibold text-info" aria-label={`See all photos, ${photos.length}`} onClick={() => show('photos')}>{photos.length} {photos.length === 1 ? 'photo' : 'photos'}<ChevronRight size={17} aria-hidden /></button>}</div><p className="text-small text-muted-foreground">{shortDay(day)} · Made by <strong className="text-foreground">{item.is_own ? 'you' : item.display_name}</strong>{withWhom && <> with {withWhom}</>}</p></div>
      {more.length > 0 && <div className="absolute right-4 top-[calc(env(safe-area-inset-top,0px)+1rem)]"><MoreMenu className="size-12 border border-border bg-card text-foreground" label="More for this album" title={item.title!} about={item.is_own ? 'You made this album.' : `${item.display_name} made this album.`} disabled={!!busy} actions={more} /></div>}</>}>
    {item.body && <p className="mt-2 whitespace-pre-line">{item.body}</p>}
    {canAdd && <p className="mt-1 flex items-center gap-1.5 text-small text-muted-foreground">{item.shared ? <Users size={15} className="shrink-0" aria-hidden /> : <Lock size={15} className="shrink-0" aria-hidden />}{item.shared ? `All of ${item.is_own ? 'your' : `${item.display_name}'s`} friends can see this.` : 'Only the people in it can see this.'}</p>}
    {canAdd && <div className="mt-3 flex gap-2">{addPhotosButton('btn-primary flex-[1.4]')}
      {stops.length > 0 && <button type="button" className="btn-outline min-h-12 flex-1 px-3" aria-label={`Go again: plan ${item.title}`} onClick={onPlan}><RotateCw size={18} aria-hidden />Go again</button>}</div>}
    {message}
    {linksFailed && <button type="button" className="btn-outline btn-sm mt-3 min-h-11 w-full" onClick={retry}>Photos didn't load. Try again</button>}
    {!canAdd && <MemoryActions item={item} onSaveAll={onSaveAll} onPlan={onPlan} />}

    <div className="mt-4 grid grid-cols-2 gap-3">
      {rankList && (item.is_own || rankList.length > 0) ? <button type="button" className={`${tile} col-span-2`} onClick={() => show('ranking')}>
          <span className="flex w-full items-center gap-2"><Trophy size={20} className="shrink-0 text-primary-text" aria-hidden /><span className="look-heading flex-1 text-heading">The ranking</span>{item.is_own && waitingShops.length > 0 && <span className={pill}>{waitingShops.length} to rank</span>}</span>
          {rankList.length ? <span className="mt-2 grid w-full grid-cols-3 gap-2">{rankList.slice(0, 3).map((r) => <span key={r.id} className="min-w-0"><span className="relative block"><ShopPicture url={shopPhoto(r.id)} className="aspect-square w-full" /><span className={`look-heading absolute left-1.5 top-1.5 grid size-7 place-items-center rounded-sm ${TIER_LOOK[r.tier]}`}>{r.tier}</span></span>
            <span className="mt-1 line-clamp-2 text-small font-semibold leading-tight">{stops.find((s) => s.id === r.id)!.name}</span></span>)}</span>
            : <span className="text-small text-muted-foreground">Nothing ranked yet. Tap to start.</span>}</button>
        : item.is_own && !ranking && shots.length > 0 && <button type="button" className={`${tile} col-span-2`} disabled={!!busy} aria-label="Rank the shops" onClick={startRanking}>
          <span className="flex items-center gap-2">{busy === 'rank' ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <ListOrdered size={20} className="text-primary-text" aria-hidden />}<span className="look-heading text-heading">Rank the shops</span></span>
          <span className="text-small text-muted-foreground">Best to worst, as S A B C D or 1 2 3.</span></button>}
      {(canAdd || stops.length > 0) && <button type="button" className={tile} onClick={() => show('places')}>
        <MapPin size={20} className="text-primary-text" aria-hidden /><span className="look-heading text-heading">Places</span>
        <span className="text-small text-muted-foreground">{stops.length ? `${stops.length} ${stops.length === 1 ? 'shop' : 'shops'}` : 'None yet'}</span>
        {nameless.length > 0 && <span className={`${pill} mt-1`}>{nameless.length} {nameless.length === 1 ? 'photo' : 'photos'} to tag</span>}</button>}
      <button type="button" className={`${tile} ${canAdd || stops.length ? '' : 'col-span-2'}`} onClick={() => show('comments')}>
        <MessageCircle size={20} className="text-primary-text" aria-hidden /><span className="look-heading text-heading">Comments</span>
        {said ? <span className="line-clamp-3 text-small text-muted-foreground [overflow-wrap:anywhere]"><strong className="text-foreground">{said.said_by}:</strong> {said.said}</span> : <span className="text-small text-muted-foreground">{comments ? `${comments} so far` : 'Say something nice'}</span>}</button>
    </div>

    {open === 'photos' && <AlbumPhotosPage shots={shots} stops={stops} placeOf={placeOf} faces={faces} link={link} failed={linksFailed} onRetry={retry} toName={nameless.length} onName={startNaming}
      add={addPhotosButton('btn-outline btn-sm')} message={message} onOrder={item.is_own ? saveOrder : undefined} onOpen={(id, among) => setViewing({ id, among })} onBack={() => show(null)} />}
    {open === 'places' && <FullPage title="Places" onBack={() => show(null)} note={undoNote}>
      {nameless.length > 0 && <ToName {...toName} onClick={startNaming} />}
      {message}
      <AlbumPlaces stops={stops} disabled={!!busy} idle={idle} onPlace={onPlace} onSave={onSave} onWrong={setWrong} onRemove={removeShop}
        facts={(id) => ({ photos: from(id).length, time: from(id).map((p) => p.taken_at).filter((t): t is string => !!t).sort()[0], picture: shopPhoto(id) })} />
      {canAdd && stops.length < ALBUM_PLACES_MAX && <section aria-label="Add a place" className="mt-6"><h2 className="look-heading mb-2 text-heading">Add a place</h2><PlaceSearch chosen={stops} disabled={!!busy} onAdd={(place) => void addPlace(place)} /></section>}
      {canAdd && stops.some((s) => !s.is_mine) && <MemoryActions item={item} onSaveAll={onSaveAll} />}
    </FullPage>}
    {open === 'comments' && <AlbumCommentsPage shots={shots} link={link} talk={talk} onOpen={(id) => setViewing({ id, among: shots.filter((p) => p.comments > 0).map((p) => p.id) })} onBack={() => show(null)} />}
    {open === 'ranking' && rankList && <RankPage title={item.title!} stops={stops} list={rankList} waiting={waitingShops} photoOf={shopPhoto} shotsOf={(id) => known && from(id)} link={link} onComments={(id, comments) => patch(id, { comments })} host={item.is_own ? null : item.display_name} error={rankError} onBack={() => show(null)}
      onChange={item.is_own ? (list) => void rank(list) : undefined} toName={toName} onName={startNaming} onWrong={setWrong} onRemove={removeShop} onOff={item.is_own ? stopRanking : undefined} />}
    {naming && <AlbumTagPage ids={naming} shots={shots} stops={stops} fresh={fresh} link={link} notice={notice} onName={nameShop} onBack={() => setNaming(null)}
      onRank={item.is_own && ranking && open !== 'ranking' ? () => { setNaming(null); show('ranking'); } : undefined} />}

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
        </form>
      </DialogContent>
    </Dialog>
    {waiting && <AddPhotosPage files={waiting} stops={stops} onAdd={addPhotos} onBack={() => setWaiting(null)} />}
    <ChangeShop stop={wrong} onChange={changeShop} onClose={() => setWrong(null)} />
    {viewing !== null && <AlbumPhotoPage rank={rankList ? { list: rankList, error: rankError, onChange: item.is_own ? (list) => void rank(list) : undefined } : undefined} only={only} shots={shots.filter((s) => viewing.among.includes(s.id))} link={link} start={viewing.id} stops={stops}
      notice={notice} onName={nameShop} onPatch={patch} onRemove={removePhoto} onClose={() => { setViewing(null); void settled().then(() => { void read(); void onChanged().catch(() => {}); }); }} />}
    <ConfirmDialog open={!!removing} onOpenChange={(o) => { if (!o) setRemoving(null); }} title={`Remove ${removing?.name}?`} body="It leaves this album and its ranking. Its photos stay, without a shop." confirm="Remove shop"
      onConfirm={async () => { if (removing) await takeOut(removing); }} />
    <ConfirmDialog open={ask === 'delete'} onOpenChange={(o) => { if (!o) setAsk(null); }} title="Delete this album?" body={`It goes for everyone in it, photos included. This can't be undone.`} confirm="Delete album"
      onConfirm={async () => { await deleteFriendPost(item.item_id); void removePostPhotos(photos.filter((p) => p.startsWith(`${userId}/`))); onGone(); }} />
    <ConfirmDialog open={ask === 'leave'} onOpenChange={(o) => { if (!o) setAsk(null); }} title="Leave this album?" body="The photos and videos you added go with you. The places stay." confirm="Leave"
      onConfirm={async () => { void removePostPhotos(await leaveMemory(item.item_id)); onGone(); }} />
  </FullPage>;
}
