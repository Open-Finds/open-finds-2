import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { ImagePlus, Loader2, Lock, MapPin, MessageCircle, MoreHorizontal, RotateCw, Users } from 'lucide-react';
import {
  addMemoryPhotos, addMemoryPlace, changeMemoryPlace, deleteFriendPost, describeAlbumPhotos, fetchAlbumPhotos, leaveMemory, MEMORY_PHOTOS_MAX, ALBUM_PLACES_MAX, removeMemoryItem, setAlbumOrder,
  type AlbumPhoto, type FriendActivity, type FriendWithProfile, type MemoryPlace, type MemoryStop,
} from '../lib/supabase';
import { memoryPlacePhoto, nameList } from '../lib/friendActivity';
import { shortDay, shotsOf, type Shot } from '../lib/albums';
import { useAlbumRanks } from '../lib/albumRanks';
import { keepPlaces, memoryProblem } from '../lib/memoryPlaces';
import { readCached, writeCached } from '../lib/cache';
import { useVideosAhead, useVideoStills } from '../lib/videoStill';
import { useNameShops } from '../lib/nameShops';
import type { Picked } from '../lib/pickedPhotos';
import { coverShops, dropAt, takeOut as unrank, TIER_LOOK, type Ranked, type Who } from '../lib/ranking';
import { drawRanking } from '../lib/rankingPicture';
import { sharePicture } from '../lib/sharePicture';
import { isVideo, removePostPhotos, uploadPostPhotos } from '../lib/postPhotos';
import { usePostPhotos } from '../lib/usePostPhotos';
import { useUndoNote } from '../lib/undoNote';
import { AddPhotosPage } from './AddPhotosPage';
import { AlbumCollage } from './AlbumCollage';
import { AlbumComments } from './AlbumComments';
import { AlbumCover } from './AlbumCover';
import { AlbumOptions } from './AlbumOptions';
import { AlbumPlaces, ToName } from './AlbumPlaces';
import { AlbumTagPage } from './AlbumTagPage';
import { ChangeShop } from './ChangeShop';
import { ConfirmDialog } from './ConfirmDialog';
import { FullPage } from './FullPage';
import { MemoryActions } from './Memory';
import { PhotoMosaic } from './PhotoMosaic';
import { PhotoWindow } from './PhotoWindow';
import { PlaceSearch } from './PlaceSearch';
import { QuickRank } from './QuickRank';
import { RankBoard, type RankView } from './RankBoard';
import { ShopRank } from './ShopRank';
import { SegmentedControl } from './ui/segmented-control';

/**
 * One album on one page (founder, 25 Dec 2026): the best three on top, its name, the ranking, then Places and All photos.
 * Photos, comments and options open in a window. Everyone in it adds photos and places and has a ranking of their own;
 * whoever made it changes the rest.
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
  /** The window over the album. */
  const [open, setOpen] = useState<'options' | 'comments' | null>(null);
  const [tab, setTab] = useState<'places' | 'photos'>(() => item.stops?.length || !photos.length ? 'places' : 'photos');
  /** Hearts, places and comments: as they were last time until they load. */
  const seenKey = `album-photos:${item.item_id}`;
  const [known, setKnown] = useState<AlbumPhoto[] | null>(() => readCached<AlbumPhoto[]>(seenKey) ?? null), [isRead, setIsRead] = useState(false);
  /** Chosen, being looked over before they go in. */
  const [waiting, setWaiting] = useState<File[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  /** The open photo or shop, the photos to swipe through, and the small picture it grows out of. */
  const [viewing, setViewing] = useState<{ id: string | null; among: string[]; shop?: string; from: DOMRect | null } | null>(null);
  /** The photos without a shop, in the order they are gone through: it stays as they get one. */
  const [naming, setNaming] = useState<string[] | null>(null);
  const [ask, setAsk] = useState<'delete' | 'leave' | null>(null);
  const { lists, rankers, mine, rank, reload, error: rankError } = useAlbumRanks(item, userId, stops);
  const viewKey = `album-view:${item.item_id}`, [viewWas, setViewWas] = useState<RankView>(() => readCached<RankView>(viewKey) ?? 'tiers');
  const view: RankView = lists?.tiers && lists.numbers ? viewWas : lists?.numbers ? 'numbers' : 'tiers';
  const [whoWas, setWho] = useState<Who>('all'), who = rankers.some((r) => r.id === whoWas) ? whoWas : 'all';
  /** Shops being ranked one at a time. */
  const [quick, setQuick] = useState<string[] | null>(null);
  /** The photos in their new order, while they are being moved. */
  const [order, setOrder] = useState<string[] | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const inside = photos.join();
  const read = useCallback(async () => { try { const now = await fetchAlbumPhotos(item.item_id); setKnown(now); setIsRead(true); writeCached(seenKey, now); } catch { /* the photos still show */ } }, [item.item_id, seenKey]);
  useEffect(() => { void read(); }, [read, inside]);
  const patch = (id: string, next: Partial<Shot>) => setKnown((now) => now && now.map((p) => p.id === id ? { ...p, ...next } as AlbumPhoto : p));
  const shots = shotsOf(item, known);
  const link = (name: string) => links?.[photos.indexOf(name)];
  // With one place every photo is from there, until someone gives a photo its own.
  // Not in a ranking: there it would put one shop's name on photos of all the others (founder, 25 Dec 2026).
  const only = !lists && stops.length === 1 && !shots.some((p) => p.place_id) ? stops[0] : undefined;
  // A shop chosen a moment ago counts already, though the album doesn't know it yet.
  const placeOf = (p: Shot) => only ? only.id : p.place_id;
  const nameless = known && !only ? shots.filter((p) => p.can_remove && !p.place_id) : [];
  const { name: nameShop, notice, fresh, settled } = useNameShops({ onPatch: patch, onNewShop: onChanged });
  const note = useUndoNote(), { say } = note;
  const day = shots.map((p) => p.taken_at).filter(Boolean).sort()[0] ?? item.happened_at;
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
  const saveOrder = async () => {
    if (order!.join() === shots.map((p) => p.id).join() || await change('order', () => setAlbumOrder(item.item_id, order!))) { setOrder(null); setStatus('Saved.'); }
  };
  /** The wrong shop: another one takes its photos and its rank. */
  const [wrong, setWrong] = useState<MemoryStop | null>(null);
  const changeShop = async (stop: MemoryStop, to: MemoryPlace) => {
    await changeMemoryPlace(stop.id, to);
    // It is saved, whatever happens to reading it again.
    await Promise.all([onChanged(), read(), reload()]).catch(() => {});
    void keepPlaces([to]);
  };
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
  // A shop with only a video wears a still of it (founder, 25 Dec 2026).
  const videos = shots.filter((p) => isVideo(p.photo)).map((p) => ({ name: p.photo, url: link(p.photo) })), stillOf = useVideoStills(videos);
  useVideosAhead(videos);
  const pictureOf = (p: Shot) => isVideo(p.photo) ? stillOf(p.photo) : link(p.photo);
  const from = (id: string) => shots.filter((p) => placeOf(p) === id);
  const shopShot = (id: string) => { const here = from(id); return here.find((p) => !isVideo(p.photo)) ?? here[0]; };
  const shopPhoto = (id: string) => { const shot = shopShot(id); return (shot && pictureOf(shot)) ?? stops.find((s) => s.id === id)?.photo_url ?? null; };
  const ranked = (id: string) => rankers.some((r) => r.list.some((x) => x.id === id));
  // Not known until the photos are.
  const idle = (id: string) => isRead && !from(id).length && !ranked(id);
  const waitingShops = known && lists && canAdd ? stops.filter((s) => !mine.some((r) => r.id === s.id) && from(s.id).length > 0) : [];
  const best = lists ? coverShops(rankers, who).map((c) => ({ ...c, name: stops.find((s) => s.id === c.id)!.name, picture: shopPhoto(c.id) })) : [];
  const openShop = (id: string, grewFrom: DOMRect | null = null) => setViewing({ id: shopShot(id)?.id ?? null, among: from(id).map((p) => p.id), shop: id, from: grewFrom });
  const openPhoto = (id: string) => setViewing({ id, among: shots.map((p) => p.id), from: null });
  const startQuick = (ids: string[]) => {
    note.clear();
    // Without letters the first one has nothing to be better than.
    const first = !lists!.tiers && !mine.length;
    if (first) void rank(dropAt([], ids[0], null));
    if (ids.length > Number(first)) setQuick(ids.slice(Number(first)));
  };
  const shareRanking = async (list: Ranked[]) => {
    note.clear();
    try { if (await sharePicture(await drawRanking(item.title!, list, (id) => ({ name: stops.find((s) => s.id === id)!.name, url: shopPhoto(id) })), item.title!) === 'saved') say('Saved to your downloads.'); }
    catch { say('That could not be shared. Try again.'); }
  };
  const comments = shots.reduce((n, p) => n + p.comments, 0) + (item.comment_count ?? 0);
  const startNaming = () => { setError(''); setStatus(''); setNaming(nameless.map((p) => p.id)); };
  const toName = nameless.length > 0 && <ToName count={nameless.length} picture={nameless.map(pictureOf).find(Boolean) ?? null} onClick={startNaming} />;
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
    if (done) { setWaiting(null); setTab('photos'); setStatus('Added.'); } else setError('');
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
  const addPhotosButton = (className: string) => canAdd && photos.length < MEMORY_PHOTOS_MAX && <label className={`${className} cursor-pointer focus-within:ring-2 focus-within:ring-ring ${busy || order ? 'pointer-events-none opacity-60' : ''}`}>
    {busy === 'photos' ? <Loader2 size={22} className="animate-spin" aria-hidden /> : <ImagePlus size={22} aria-hidden />}{busy === 'photos' ? 'Adding…' : 'Add photos'}
    <input type="file" accept="image/*,video/mp4,video/quicktime,video/webm" multiple className="sr-only" aria-label="Add photos and videos to this memory" disabled={!!busy || !!order} onChange={choosePhotos} /></label>;
  const message = <>{error && <p role="alert" className="mt-3 text-small text-destructive-text">{error}</p>}{status && <p role="status" className="mt-3 text-small text-muted-foreground">{status}</p>}</>;
  // My order, or that of whoever is on show; the rest after it.
  const listed = who === 'all' ? mine : rankers.find((r) => r.id === who)!.list, spotOf = (id: string) => { const at = listed.findIndex((r) => r.id === id); return at < 0 ? listed.length : at; };
  const badge = (id: string) => { const at = spotOf(id), r = listed[at];
    return !lists ? undefined : r ? <span className={`look-heading grid size-9 shrink-0 place-items-center rounded-sm tabular-nums ${view === 'tiers' ? TIER_LOOK[r.tier] : 'bg-muted'}`}>{view === 'tiers' ? r.tier : at + 1}</span>
      : from(id).length > 0 && <span className="shrink-0 text-xs text-muted-foreground">Not ranked</span>; };
  const inOrder = order ? order.flatMap((id) => shots.find((p) => p.id === id) ?? []) : shots;
  const moving = item.is_own && shots.length > 1 && busy !== 'order' ? { on: !!order, onStart: () => { setError(''); setStatus(''); setOrder(shots.map((p) => p.id)); }, onSwap: (a: string, b: string) => setOrder((now) => now && now.map((id) => id === a ? b : id === b ? a : id)) } : undefined;
  const viewed = viewing?.shop ? stops.find((s) => s.id === viewing.shop) : undefined;

  return <FullPage title={item.title!} onBack={() => { if (!order) onBack(); else if (!busy) setOrder(null); }} note={note.node}
    footer={order && <><p className="mb-2 text-center text-small">Hold and drag any photo, then tap Done.</p>
      <div className="flex gap-2"><button type="button" className="btn-outline min-h-12 flex-1" disabled={!!busy} onClick={() => { setOrder(null); setError(''); }}>Cancel</button>
        <button type="button" className="btn-primary min-h-12 flex-[1.4]" disabled={!!busy} onClick={() => void saveOrder()}>{busy === 'order' && <Loader2 size={18} className="animate-spin" aria-hidden />}{busy === 'order' ? 'Saving…' : 'Done'}</button></div>
      {error && <p role="alert" className="mt-2 text-center text-small text-destructive-text">{error}</p>}</>}
    cover={(title) => <>
      {best.length ? <AlbumCover shops={best} view={view} onOpen={openShop} />
        : photos.length ? <AlbumCollage shots={shots} link={link} onOpen={openPhoto} />
        : cover ? <div className="aspect-[13/10] max-h-[40dvh] w-full overflow-hidden bg-muted"><img src={cover} alt="" referrerPolicy="no-referrer" className="size-full object-cover" /></div>
        : <div className="h-[calc(env(safe-area-inset-top,0px)+72px)]" />}
      <div className="flex items-start gap-3 px-4 pt-4 sm:px-6"><div className="min-w-0 flex-1">{title}
        <p className="mt-1 text-small text-muted-foreground">{canAdd && <>{item.shared ? <Users size={14} className="mr-1 inline align-[-2px]" aria-hidden /> : <Lock size={14} className="mr-1 inline align-[-2px]" aria-hidden />}{item.shared ? 'Shared with friends' : 'Private'} · </>}{shortDay(day)} · Made by <strong className="text-foreground">{item.is_own ? 'you' : item.display_name}</strong>{withWhom && <> with {withWhom}</>}</p></div>
        <button type="button" className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-info-soft px-3 font-bold tabular-nums text-info" aria-label={`Comments, ${comments}`} onClick={() => setOpen('comments')}><MessageCircle size={19} aria-hidden />{comments > 0 && comments}</button></div>
      {canAdd && <button type="button" className="absolute right-4 top-[calc(env(safe-area-inset-top,0px)+1rem)] grid size-12 place-items-center rounded-full border border-border bg-card text-foreground" aria-label="Album options" disabled={!!busy} onClick={() => setOpen('options')}><MoreHorizontal size={22} aria-hidden /></button>}</>}>
    {item.body && <p className="mt-2 whitespace-pre-line">{item.body}</p>}
    {!photos.length && addPhotosButton('btn-primary mt-4 min-h-12 w-full')}
    {linksFailed && <button type="button" className="btn-outline btn-sm mt-3 min-h-11 w-full" onClick={retry}>Photos didn't load. Try again</button>}

    <div ref={board}>{lists && (rankers.some((r) => r.list.length) || waitingShops.length > 0
      ? <RankBoard {...lists} view={view} onView={(v) => { setViewWas(v); writeCached(viewKey, v); }} rankers={rankers} who={who} onWho={setWho} stops={stops} waiting={waitingShops} photoOf={shopPhoto}
          onChange={canAdd ? (list) => void rank(list) : undefined} onOpen={openShop} onQuick={startQuick} note={note} onShare={shareRanking} error={rankError} />
      : canAdd && photos.length > 0 && isRead && <section aria-label="The ranking" className="mt-5 rounded-lg border-2 border-dashed border-border p-4 text-center"><h2 className="look-heading text-heading">The ranking</h2>
        <p className="mt-1 text-small text-muted-foreground">{nameless.length ? 'Say which shop your photos are from, then rank them.' : 'Open a photo and add its place to start ranking.'}</p>
        {nameless.length > 0 && <button type="button" className="btn-primary mt-3 min-h-11 w-full" onClick={startNaming}><MapPin size={18} aria-hidden />Add the shops</button>}</section>)}</div>

    <div className="sticky top-0 z-10 -mx-4 mt-3 bg-background px-4 pb-2 pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] sm:-mx-6 sm:px-6">
      <SegmentedControl className="w-full auto-cols-fr" ariaLabel="What to show" value={tab} onChange={(next) => { if (busy === 'order') return; setTab(next); setOrder(null); setError(''); setStatus(''); }}
        options={[{ value: 'places', label: stops.length ? `Places ${stops.length}` : 'Places' }, { value: 'photos', label: photos.length ? `All photos ${photos.length}` : 'All photos' }]} /></div>
    <div className="min-h-[60dvh]">{!order && message}
      {tab === 'photos' ? <>
        {!order && toName}
        {moving && !order && <p className="mt-1 text-center text-small text-muted-foreground">Hold a photo to move it.</p>}
        {photos.length ? <div className="mt-2"><PhotoMosaic shots={inOrder} link={link} label="Photos" adders={rankers.length > 1 || (item.people?.length ?? 0) > 0} onOpen={openPhoto} moving={moving} noShop={order || !stops.length ? undefined : (p) => p.can_remove && !placeOf(p)}
          lead={addPhotosButton('grid size-full place-content-center justify-items-center gap-1 rounded-sm border-2 border-dashed border-input text-center text-small font-semibold text-info')} /></div>
          : <p className="mt-6 text-center text-small text-muted-foreground">No photos yet.</p>}
      </> : <>
        {toName}
        <AlbumPlaces stops={[...stops].sort((a, b) => spotOf(a.id) - spotOf(b.id))} disabled={!!busy} idle={idle} onOpen={(s) => openShop(s.id)} onPlace={onPlace} onSave={onSave} onWrong={setWrong} onRemove={removeShop}
          facts={(id) => ({ photos: from(id).length, comments: from(id).reduce((n, p) => n + p.comments, 0), picture: shopPhoto(id), badge: badge(id) })} />
        {!stops.length && !canAdd && <p className="mt-6 text-center text-small text-muted-foreground">No places yet.</p>}
        {canAdd && stops.length < ALBUM_PLACES_MAX && <section aria-label="Add a place" className="mt-6"><h2 className="look-heading mb-2 text-heading">Add a place</h2><PlaceSearch chosen={stops} disabled={!!busy} onAdd={(place) => void addPlace(place)} /></section>}
        {!canAdd ? <MemoryActions item={item} onSaveAll={onSaveAll} onPlan={onPlan} /> : <>
          {stops.some((s) => !s.is_mine) && <MemoryActions item={item} onSaveAll={onSaveAll} />}
          {stops.length > 0 && <button type="button" className="btn-outline mt-3 min-h-12 w-full" aria-label={`Go again: plan ${item.title}`} onClick={onPlan}><RotateCw size={18} aria-hidden />Go again</button>}</>}
      </>}</div>

    {quick && lists && <QuickRank letters={lists.tiers} ids={quick} stops={stops} list={mine} photoOf={shopPhoto} onChange={(list) => void rank(list)} onDone={() => setQuick(null)} onBack={() => setQuick(null)} />}
    {naming && <AlbumTagPage ids={naming} shots={shots} stops={stops} fresh={fresh} link={link} notice={notice} onName={nameShop} onBack={() => setNaming(null)}
      onRank={canAdd && lists ? () => { setNaming(null); board.current?.scrollIntoView?.({ block: 'center' }); } : undefined} />}
    {waiting && <AddPhotosPage files={waiting} stops={stops} onAdd={addPhotos} onBack={() => setWaiting(null)} />}
    {open === 'comments' && <AlbumComments shots={shots} link={link} talk={talk} onOpen={openPhoto} onClose={() => setOpen(null)} />}
    {open === 'options' && <AlbumOptions item={item} lists={lists ?? { tiers: false, numbers: false }} friends={friends} onAddFriends={onAddFriends} onClose={() => setOpen(null)}
      onSaved={async () => { await Promise.all([onChanged(), reload(), read()]); }} onDelete={() => setAsk('delete')} onLeave={() => setAsk('leave')} />}
    {viewing && (viewing.id || viewed) && <PhotoWindow shots={shots.filter((s) => viewing.among.includes(s.id))} start={viewing.id} shop={viewed} picture={viewed ? shopPhoto(viewed.id) : null} grewFrom={viewing.from}
      link={link} stops={stops} placeOf={placeOf} only={!!only} group={(item.people?.length ?? 0) > 0} onPlace={onPlace} onWrong={setWrong} onPatch={patch} onName={nameShop} notice={notice} onRemove={removePhoto}
      rank={lists ? (stop) => <ShopRank stop={stop} view={view} rankers={rankers} error={rankError} onChange={canAdd ? (list) => void rank(list) : undefined} /> : undefined}
      onTakeOff={(stop) => canAdd && mine.some((r) => r.id === stop.id) ? () => void rank(unrank(mine, stop.id)) : undefined}
      onClose={() => { setViewing(null); void settled().then(() => { void read(); void onChanged().catch(() => {}); }); }} />}
    <ChangeShop stop={wrong} onChange={changeShop} onClose={() => setWrong(null)} />
    <ConfirmDialog open={!!removing} onOpenChange={(o) => { if (!o) setRemoving(null); }} title={`Remove ${removing?.name}?`} body="It leaves this album and everyone's ranking. Its photos stay, without a shop." confirm="Remove shop"
      onConfirm={async () => { if (removing) await takeOut(removing); }} />
    <ConfirmDialog open={ask === 'delete'} onOpenChange={(o) => { if (!o) setAsk(null); }} title="Delete this album for everyone?" body={`It goes for everyone in it, photos included. This can't be undone.`} confirm="Delete album"
      onConfirm={async () => { await deleteFriendPost(item.item_id); void removePostPhotos(photos.filter((p) => p.startsWith(`${userId}/`))); onGone(); }} />
    <ConfirmDialog open={ask === 'leave'} onOpenChange={(o) => { if (!o) setAsk(null); }} title="Leave this album?" body="The photos and videos you added go with you, and so does your ranking. The places stay." confirm="Leave"
      onConfirm={async () => { void removePostPhotos(await leaveMemory(item.item_id)); onGone(); }} />
  </FullPage>;
}
