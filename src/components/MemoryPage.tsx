import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { ArrowLeftRight, CalendarDays, CheckCircle2, Crown, Loader2, LayoutGrid, MapPin, Plus, RotateCw, Share2, Tag, UserPlus } from 'lucide-react';
import {
  addMemoryPhotos, addMemoryPlace, changeMemoryPlace, deleteFriendPost, describeAlbumPhotos, fetchAlbumPhotos, leaveMemory, MEMORY_PHOTOS_MAX, ALBUM_PLACES_MAX, removeMemoryItem, setAlbumOrder, setMemoryPeople,
  type AlbumFact, type AlbumPhoto, type FriendActivity, type FriendWithProfile, type MemoryPlace, type MemoryStop,
} from '../lib/supabase';
import { memoryPlacePhoto, nameList } from '../lib/friendActivity';
import { daySpan, facesOf, shotsOf, type Shot } from '../lib/albums';
import { useAlbumPeople, useLastWords } from '../lib/albumPeople';
import { useAlbumRanks } from '../lib/albumRanks';
import { keepPlaces, memoryProblem } from '../lib/memoryPlaces';
import { readCached, writeCached } from '../lib/cache';
import { sizeShown, sizesAsShown, usePhotoSizes, type PhotoSize } from '../lib/photoSizes';
import { navigate } from '../lib/router';
import { useVideosAhead, useVideoStills } from '../lib/videoStill';
import { useNameShops } from '../lib/nameShops';
import type { Picked } from '../lib/pickedPhotos';
import { ALBUM_VIDEOS_MAX } from '../lib/video';
import { dropAt, takeOut as unrank, TIER_LOOK, type Ranked, type Who } from '../lib/ranking';
import { drawRanking } from '../lib/rankingPicture';
import { sharePicture } from '../lib/sharePicture';
import { usePhotoActions } from '../lib/photoActions';
import { isVideo, removePostPhotos, uploadPostPhotos } from '../lib/postPhotos';
import { usePostPhotos } from '../lib/usePostPhotos';
import { useUndoNote } from '../lib/undoNote';
import { photosFor, photosTaken } from '../lib/waitingPhotos';
import { AddPhotosPage } from './AddPhotosPage';
import { AlbumComments } from './AlbumComments';
import { AlbumHome } from './AlbumHome';
import { AlbumOptions } from './AlbumOptions';
import { AlbumPlaces, ToName } from './AlbumPlaces';
import { AlbumTagPage } from './AlbumTagPage';
import { AlbumWho } from './AlbumWho';
import { ChangeShop } from './ChangeShop';
import { ConfirmDialog } from './ConfirmDialog';
import { Face } from './Face';
import { FullPage } from './FullPage';
import { Media } from './Media';
import { MemoryActions } from './Memory';
import { MoreMenu, MoreWindow, type MoreAction } from './MoreMenu';
import { jobActions, PhotoBar, usePhotoJobs } from './PhotoJobs';
import { PhotoMosaic } from './PhotoMosaic';
import { PhotoSizePicker } from './PhotoSizePicker';
import { PhotoWindow } from './PhotoWindow';
import { PlaceSearch } from './PlaceSearch';
import { QuickRank } from './QuickRank';
import { RankBoard, type RankView } from './RankBoard';
import { ShopRank } from './ShopRank';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/**
 * One album on one screen, like a phone's home screen (founder, 26 Dec 2026; AlbumHome). The ranking, places, comments,
 * options and a photo each open in a window; All photos is a page. Everyone in it adds photos and places and has a ranking
 * of their own; whoever made it changes the rest.
 */
export function MemoryPage({ item, opens = null, userId, friends, onBack, onPlace, onSave, onChanged, onGone, onAddFriends, talk, onSaveAll, onPlan }: {
  item: FriendActivity; /** The window over it that is open from the start. */ opens?: 'ranking' | 'comments' | null; userId: string; friends: FriendWithProfile[]; onBack: () => void;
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
  /** The plan it was made from: I was on it too. */
  const fact = canAdd ? readCached<AlbumFact[]>('albums:facts')?.find((f) => f.post_id === item.item_id) : undefined, planId = canAdd ? fact?.plan_id : null;
  /** The window over the album. */
  const [open, setOpen] = useState<'options' | 'comments' | 'ranking' | 'places' | 'about' | 'who' | null>(opens);
  /** All photos, a page of its own; and looking for a place to add, in the window with the places. */
  const [allPhotos, setAllPhotos] = useState(false), [adding, setAdding] = useState(false);
  /** In All photos: only the ones this person is on. */
  const [onlyWith, setOnlyWith] = useState<string | null>(null);
  /** Hearts, places and comments: as they were last time until they load. */
  const seenKey = `album-photos:${item.item_id}`;
  const [known, setKnown] = useState<AlbumPhoto[] | null>(() => readCached<AlbumPhoto[]>(seenKey) ?? null), [isRead, setIsRead] = useState(false);
  /** Chosen, being looked over before they go in. */
  const [waiting, setWaiting] = useState<File[] | null>(() => photosFor(item.item_id));
  useEffect(photosTaken, []);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  /** The open photo or shop, the photos to swipe through, and the small picture it grows out of. */
  const [viewing, setViewing] = useState<{ id: string | null; among: string[]; shop?: string; from: DOMRect | null; opens?: 'talk' | 'tag' | 'place' } | null>(null);
  /** The photos without a shop, in the order they are gone through: it stays as they get one. */
  const [naming, setNaming] = useState<string[] | null>(null);
  const [ask, setAsk] = useState<'delete' | 'leave' | null>(null);
  const { lists, rankers, mine, rank, reload, error: rankError } = useAlbumRanks(item, userId, stops);
  const tagging = useAlbumPeople(item.item_id), on = (p: Shot) => tagging.tags?.[p.id] ?? [];
  const viewKey = `album-view:${item.item_id}`, [viewWas, setViewWas] = useState<RankView>(() => readCached<RankView>(viewKey) ?? 'tiers');
  const view: RankView = lists?.tiers && lists.numbers ? viewWas : lists?.numbers ? 'numbers' : 'tiers';
  const [whoWas, setWho] = useState<Who>('all'), who = rankers.some((r) => r.id === whoWas) ? whoWas : 'all';
  /** Shops being ranked one at a time. */
  const [quick, setQuick] = useState<string[] | null>(null);
  /** The photos in their new order, until the album knows it. */
  const [order, setOrder] = useState<string[] | null>(null);
  /** In All photos: the ones chosen, or the first of two to swap; and the photo whose options are open. */
  const [picked, setPicked] = useState<string[] | null>(null), [swapping, setSwapping] = useState<{ first: string | null } | null>(null), [held, setHeld] = useState<string | null>(null);
  /** In All photos: choosing sizes, and the photo it is about. */
  const [sizing, setSizing] = useState<{ id: string | null } | null>(null), photoSizes = usePhotoSizes(item.item_id);
  const inside = photos.join();
  const read = useCallback(async () => { try { const now = await fetchAlbumPhotos(item.item_id); setKnown(now); setIsRead(true); writeCached(seenKey, now); } catch { /* the photos still show */ } }, [item.item_id, seenKey]);
  useEffect(() => { void read(); }, [read, inside]);
  const patch = (id: string, next: Partial<Shot>) => setKnown((now) => now && now.map((p) => p.id === id ? { ...p, ...next } as AlbumPhoto : p));
  const shots = shotsOf(item, known);
  const link = (name: string) => links?.[photos.indexOf(name)];
  // A place on the album says nothing about its photos: each one only has the place someone gave it (founder, 26 Dec 2026:
  // adding a rave put it on every photo). One chosen a moment ago counts already, though the album doesn't know it yet.
  const placeOf = (p: Shot) => p.place_id;
  const nameless = known ? shots.filter((p) => p.can_remove && !p.place_id) : [];
  const { name: nameShop, notice, fresh, settled } = useNameShops({ onPatch: patch, onNewShop: onChanged });
  const note = useUndoNote(), { say } = note;
  const taken = shots.flatMap((p) => p.taken_at ?? []), dates = daySpan(fact?.day_set ? [fact.day_set, fact.day_end ?? fact.day_set].map((d) => `${d}T12:00:00`) : taken.length ? taken : [item.happened_at]);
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
  /** Two photos change places at once, and it is saved behind the scenes, one after the other. */
  const orderNow = useRef<string[]>([]), orders = useRef<Promise<unknown>>(Promise.resolve()), lastOrder = useRef(0);
  const swap = (a: string, b: string) => arrangeAs(orderNow.current.map((id) => id === a ? b : id === b ? a : id));
  const arrangeAs = (next: string[], undone = false) => {
    const before = orderNow.current, run = ++lastOrder.current;
    orderNow.current = next; setOrder(next); setError(''); setStatus('');
    if (undone) note.clear(); else say('Photo moved', () => arrangeAs(before, true));
    orders.current = orders.current.then(async () => {
      // A newer one says it all.
      if (run !== lastOrder.current) return;
      try { await setAlbumOrder(item.item_id, next); }
      catch (e) { if (run === lastOrder.current) { note.clear(); setError(memoryProblem(e, 'The photo could not be moved. Check your connection and try again.')); setOrder(null); } return; }
      await onChanged().catch(() => {});
      if (run === lastOrder.current) setOrder(null);
    });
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
  const openShop = (id: string, grewFrom: DOMRect | null = null) => setViewing({ id: shopShot(id)?.id ?? null, among: from(id).map((p) => p.id), shop: id, from: grewFrom });
  const openPhoto = (id: string, grewFrom: DOMRect | null = null, opens?: 'talk' | 'tag' | 'place', among = shots.map((p) => p.id)) => { tagging.clearError(); setViewing({ id, among, from: grewFrom, opens }); };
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
  /** An empty space in All photos was tapped: what is chosen next goes in before this photo (null: at the end). */
  const spaceInput = useRef<HTMLInputElement>(null), tapped = useRef<string | null>(null), into = useRef<{ before: string | null } | null>(null);
  const choosePhotos = (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = Array.from(e.target.files ?? []), space = e.target === spaceInput.current;
    e.target.value = '';
    if (!chosen.length) return;
    into.current = space ? { before: tapped.current } : null;
    setError(''); setStatus(''); setWaiting(chosen);
  };
  /** New photos join at the end: these go where the empty space was. */
  const putInSpace = async (names: string[], before: string | null) => {
    await orders.current;
    const now = await fetchAlbumPhotos(item.item_id), fresh = names.flatMap((name) => now.find((p) => p.photo === name)?.id ?? []);
    const rest = orderNow.current.filter((id) => !fresh.includes(id)), at = before ? rest.indexOf(before) : -1;
    // At the end already, or the photo after it is gone.
    if (at >= 0) await setAlbumOrder(item.item_id, [...rest.slice(0, at), ...fresh, ...rest.slice(at)]);
  };
  const addPhotos = async (chosen: Picked[], place: MemoryStop | null, onSent: (sent: number, all: number) => void) => {
    let why: string | null = null, missed = false;
    const done = await change('photos', async () => {
      try {
        const names = await uploadPostPhotos(userId, chosen.map((p) => p.blob), undefined, onSent);
        try { await addMemoryPhotos(item.item_id, names); } catch (problem) { void removePostPhotos(names); throw problem; }
        // They are in, even when this last part fails: then they show without a time and place.
        await describeAlbumPhotos(names, chosen.map((p) => p.taken), place?.id ?? null).catch(() => {});
        if (into.current) await putInSpace(names, into.current.before).catch(() => { missed = true; });
      } catch (problem) { why = memoryProblem(problem, 'They could not be added. Check your connection and try again.'); throw problem; }
    });
    if (done) { setWaiting(null); into.current = null; setAllPhotos(true); say(missed ? 'Added at the end. Hold and drag to move it.' : chosen.length === 1 ? 'Photo added' : `${chosen.length} photos added`, undefined, true); } else setError('');
    return done ? null : why ?? 'Something else is still being saved. Try again in a moment.';
  };
  const addPlace = async (place: MemoryPlace) => {
    if (!await change('places', () => addMemoryPlace(item.item_id, place))) return;
    setAdding(false);
    if (!await keepPlaces([place])) setStatus('Added here, but it could not be put in your venues.');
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
  const addPhotosButton = (className = '') => canAdd && photos.length < MEMORY_PHOTOS_MAX && <label className={`circle-look ${photos.length ? '' : 'circle-words'} ${className} ${busy ? 'pointer-events-none opacity-60' : ''}`}>
    {busy === 'photos' ? <Loader2 size={22} className="animate-spin" aria-hidden /> : <Plus size={28} aria-hidden />}{!photos.length && (busy === 'photos' ? 'Adding…' : 'Add photos')}
    <input type="file" accept="image/*,video/mp4,video/quicktime,video/webm" multiple className="sr-only" aria-label="Add photos and videos to this album" disabled={!!busy} onChange={choosePhotos} /></label>;
  const message = <>{error && <p role="alert" className="text-small text-destructive-text">{error}</p>}{status && <p role="status" className="text-small text-muted-foreground">{status}</p>}</>;
  // My order, or that of whoever is on show; the rest after it.
  const listed = who === 'all' ? mine : rankers.find((r) => r.id === who)!.list, spotOf = (id: string) => { const at = listed.findIndex((r) => r.id === id); return at < 0 ? listed.length : at; };
  const badge = (id: string) => { const at = spotOf(id), r = listed[at];
    return !lists ? undefined : r ? <span className={`look-heading grid size-9 shrink-0 place-items-center rounded-sm tabular-nums ${view === 'tiers' ? TIER_LOOK[r.tier] : 'bg-muted'}`}>{view === 'tiers' ? r.tier : at ? at + 1 : <Crown size={20} strokeWidth={2.5} className="text-info" role="img" aria-label="1" />}</span>
      : from(id).length > 0 && <span className="shrink-0 text-xs text-muted-foreground">Not ranked</span>; };
  // One added a moment ago isn't in the new order yet.
  const inOrder = order ? [...order.flatMap((id) => shots.find((p) => p.id === id) ?? []), ...shots.filter((p) => !order.includes(p.id))] : shots;
  orderNow.current = inOrder.map((p) => p.id);
  const viewed = viewing?.shop ? stops.find((s) => s.id === viewing.shop) : undefined;
  const switchTo = (v: RankView) => { setViewWas(v); writeCached(viewKey, v); };
  const hasRanks = rankers.some((r) => r.list.length), canRank = hasRanks || waitingShops.length > 0;
  /** At the bottom of a window: what went wrong, what was saved, and Undo. */
  const news = <>{message}{note.node && <div className="sticky bottom-0 z-10">{note.node}</div>}</>;
  const show = (what: typeof open) => { setError(''); setStatus(''); note.clear(); setAdding(false); setOpen(what); };
  // The newest thing a mate said, or else what I did.
  const talked = shots.filter((p) => p.said).sort((a, b) => Number(a.said_by === 'You') - Number(b.said_by === 'You'))[0];
  const people = facesOf(item, userId), shopOf = (p: Shot) => stops.find((s) => s.id === placeOf(p))?.name;
  // What was said last is about one photo: the first one with comments, and not the cover again unless it has to be.
  const talkShot = shots.slice(1).find((p) => p.comments > 0) ?? (shots[0]?.comments ? shots[0] : null);
  const words = useLastWords(item.item_id, talkShot?.id ?? null, lists ? 0 : talkShot ? talkShot.comments : item.comment_count ?? 0, talkShot?.said ? { by: talkShot.said_by ?? '', text: talkShot.said } : null);
  const withTags = people.filter((p) => shots.some((s) => on(s).includes(p.id))), chosen = withTags.some((p) => p.id === onlyWith) ? onlyWith : null;
  const listedShots = chosen ? inOrder.filter((s) => on(s).includes(chosen)) : inOrder;
  // Moving one is for whoever made the album, with everyone's photos on show.
  const canMove = item.is_own && shots.length > 1 && !chosen, canPick = (p: Shot) => p.is_own || p.can_remove;
  const picks = listedShots.filter((p) => picked?.includes(p.id)), pickable = listedShots.filter(canPick), allPicked = picks.length === pickable.length;
  const { share, note: shared } = usePhotoActions(patch);
  useEffect(() => { if (shared) say(shared.text); }, [shared, say]);
  const jobs = usePhotoJobs({ userId, onDone: (words) => { setPicked(null); say(words); void read(); void onChanged().catch(() => setError('Saved, but the page could not refresh. Go back and open it again.')); },
    onGone: (ids) => { setPicked((now) => now && now.filter((id) => !ids.includes(id))); void onChanged().catch(() => {}); } });
  const startPicking = (ids: string[]) => { note.clear(); setError(''); setStatus(''); setSizing(null); setSwapping(null); setPicked(ids); }, startSwapping = () => { note.clear(); setError(''); setStatus(''); setPicked(null); setSizing(null); setOnlyWith(null); setSwapping({ first: null }); };
  const stopMode = () => { setPicked(null); setSwapping(null); setSizing(null); };
  // Everyone sees the sizes; whoever made the album chooses them, like the order.
  const canSize = item.is_own && shots.length > 0 && photoSizes.ready;
  const startSizing = (id: string | null) => { stopMode(); note.clear(); setError(''); setStatus(''); setOnlyWith(null); setSizing({ id }); };
  const resize = async (wanted: Record<string, PhotoSize | null>) => {
    setError('');
    if (!await photoSizes.change(wanted)) { note.clear(); setError('The size could not be saved. Check your connection and try again.'); }
  };
  const sized = Object.keys(photoSizes.sizes ?? {}).length > 0;
  const allAutomatic = () => { const before = { ...photoSizes.sizes }; void resize(Object.fromEntries(Object.keys(before).map((id) => [id, null]))); say('Sizes are automatic again', () => { note.clear(); void resize(before); }); };
  // A photo that changes size can end up somewhere else: follow it.
  const sizingId = sizing?.id, sizingAs = sizingId && photoSizes.sizes?.[sizingId];
  useEffect(() => { if (sizingId) document.querySelector(`[data-photo="${sizingId}"]`)?.scrollIntoView?.({ block: 'nearest' }); }, [sizingId, sizingAs]);
  const it = shots.find((p) => p.id === held), itsLink = it && link(it.photo);
  const move: MoreAction[] = canMove ? [{ label: 'Rearrange photos', icon: ArrowLeftRight, onChoose: startSwapping }] : [];
  const sizeIt = (id: string | null): MoreAction[] => canSize ? [{ label: id ? 'Change the size' : 'Photo sizes', icon: LayoutGrid, onChoose: () => startSizing(id) }] : [];
  const actions = (p: Shot): MoreAction[] => [
    ...(canPick(p) ? [{ label: 'Select', icon: CheckCircle2, onChoose: () => startPicking([p.id]) }] : []), ...sizeIt(p.id), ...move,
    ...(tagging.tags && people.length > 1 && canAdd ? [{ label: 'Tag friends', icon: UserPlus, onChoose: () => openPhoto(p.id, null, 'tag', listedShots.map((s) => s.id)) }] : []),
    ...(p.can_remove && p.likes !== null ? [{ label: p.place_name ? 'Change the shop' : 'Add the shop', icon: Tag, onChoose: () => openPhoto(p.id, null, 'place', listedShots.map((s) => s.id)) }] : []),
    ...(!isVideo(p.photo) && itsLink ? [{ label: 'Share', icon: Share2, onChoose: () => void share(p, itsLink) }] : []),
    ...jobActions(p, jobs.start)];
  const searching = canAdd && stops.length < ALBUM_PLACES_MAX && (adding || !stops.length);

  return <FullPage title={item.title!} onBack={onBack} note={!open && !allPhotos && note.node} fit={(back, title) => <AlbumHome back={back} title={title} shots={shots} link={link} cover={cover} shared={canAdd ? !!item.shared : undefined} dates={dates} people={people}
      ranking={lists && (hasRanks || canAdd) ? { rankers, view, onView: lists.tiers && lists.numbers ? switchTo : undefined, photoOf: shopPhoto, nameOf: (id) => stops.find((s) => s.id === id)?.name ?? '', start: waitingShops.length ? 'Rank your shops' : 'Nothing ranked yet' } : null}
      places={stops.length || canAdd ? [...stops].sort((a, b) => spotOf(a.id) - spotOf(b.id)).map((s) => s.name) : null} comments={comments} talk={{ shot: talkShot ?? shots[1] ?? null, words }} shopOf={shopOf} on={tagging.tags && on} onWho={() => show('who')} said={talked ? { by: talked.said_by ?? '', text: talked.said! } : null}
      bars={<>{linksFailed && <button type="button" className="btn-outline btn-sm w-full shrink-0" onClick={retry}>Photos didn't load. Try again</button>}{!open && !allPhotos && message}{toName}</>}
      add={addPhotosButton()} onAbout={() => show('about')} onOptions={canAdd && !busy ? () => show('options') : undefined} onOpen={openPhoto}
      onRanking={() => show('ranking')} onPlaces={() => show('places')} onPhotos={() => { show(null); setAllPhotos(true); }} onComments={() => show('comments')} />}>

    <Dialog open={open === 'ranking'} onOpenChange={(o) => { if (!o) show(null); }}><DialogContent className="max-w-md gap-3" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>Ranking</DialogTitle></DialogHeader>
      {lists && canRank ? <RankBoard inWindow {...lists} view={view} onView={switchTo} rankers={rankers} who={who} onWho={setWho} stops={stops} waiting={waitingShops} photoOf={shopPhoto}
          onChange={canAdd ? (list) => void rank(list) : undefined} onOpen={openShop} onQuick={startQuick} note={note} onShare={shareRanking} error={rankError} />
        : <><p className="text-muted-foreground">{!photos.length ? 'Add some photos first. Then you can rank the shops they are from.' : nameless.length ? 'Say which shop your photos are from, then rank them.' : 'Open a photo and add its shop to start ranking.'}</p>
          {nameless.length > 0 && <button type="button" className="btn-primary w-full" onClick={startNaming}><MapPin size={18} aria-hidden />Add the shops</button>}</>}
      {news}</DialogContent></Dialog>

    <Dialog open={open === 'places'} onOpenChange={(o) => { if (!o) show(null); }}><DialogContent className="max-w-md gap-3" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>{searching ? 'Add a place' : 'Places'}</DialogTitle></DialogHeader>
      {searching ? <><PlaceSearch chosen={stops} disabled={!!busy} onAdd={(place) => void addPlace(place)} />{stops.length > 0 && <button type="button" className="btn-ghost w-full" onClick={() => setAdding(false)}>Back to the places</button>}</> : <>
        {toName}
        <div className="max-h-[46dvh] overflow-y-auto overscroll-contain"><AlbumPlaces stops={[...stops].sort((a, b) => spotOf(a.id) - spotOf(b.id))} disabled={!!busy} idle={idle} onOpen={(s) => openShop(s.id)} onPlace={onPlace} onSave={onSave} onWrong={setWrong} onRemove={removeShop}
          facts={(id) => ({ photos: from(id).length, picture: shopPhoto(id), badge: badge(id) })} /></div>
        {!canAdd ? <MemoryActions item={item} onSaveAll={onSaveAll} onPlan={onPlan} /> : <>
          {stops.some((s) => !s.is_mine) && <MemoryActions item={item} onSaveAll={onSaveAll} />}
          <div className="flex gap-2">{stops.length < ALBUM_PLACES_MAX && <button type="button" className="btn-outline flex-1 text-info" disabled={!!busy} onClick={() => setAdding(true)}><Plus size={18} aria-hidden />Add a place</button>}
            <button type="button" className="btn-outline flex-1" aria-label={`Go again: plan ${item.title}`} onClick={onPlan}><RotateCw size={18} aria-hidden />Go again</button></div></>}</>}
      {news}</DialogContent></Dialog>

    <Dialog open={open === 'about'} onOpenChange={(o) => { if (!o) show(null); }}><DialogContent className="max-w-sm">
      <DialogHeader><DialogTitle className="[overflow-wrap:anywhere]">{item.title}</DialogTitle><DialogDescription>{canAdd && `${item.shared ? 'Shared with friends' : 'Private'} · `}{dates}</DialogDescription></DialogHeader>
      <p>Made by <strong>{item.is_own ? 'you' : item.display_name}</strong>{withWhom && <> with {withWhom}</>}</p>
      {planId && <button type="button" className="btn-ai-soft w-full" onClick={() => navigate(`/plan/${planId}`)}><CalendarDays size={18} aria-hidden />See the plan</button>}
      {item.body && <p className="max-h-[40dvh] overflow-y-auto whitespace-pre-line [overflow-wrap:anywhere]">{item.body}</p>}</DialogContent></Dialog>

    {allPhotos && <FullPage title="All photos" onBack={() => { if (picked || swapping || sizing) stopMode(); else setAllPhotos(false); }} note={!viewing && note.node}
      action={<div className="flex items-center">{pickable.length > 0 && <button type="button" className="min-h-11 px-2 font-semibold text-info" onClick={() => startPicking([])}>Select</button>}
        <MoreMenu label="More for all photos" title="All photos" actions={[...sizeIt(null), ...move]} className="-mr-3" /></div>}
      mode={picked ? { words: picks.length ? `${picks.length} chosen` : 'Tap photos', stop: 'Stop choosing', action: <button type="button" className="btn-outline btn-sm" onClick={() => setPicked(allPicked ? [] : pickable.map((p) => p.id))}>{allPicked ? 'Clear' : 'Select all'}</button> }
        : sizing ? { words: 'Photo sizes', stop: 'Stop changing sizes', action: sized && <button type="button" className="btn-outline btn-sm" onClick={allAutomatic}>Automatic</button> }
        : swapping && { words: 'Rearrange', stop: 'Stop rearranging', action: <button type="button" className="btn-outline btn-sm" onClick={stopMode}>Done</button> }}
      circle={!picked && !swapping && !sizing && addPhotosButton('circle-button')}
      footer={sizing && <PhotoSizePicker disabled={!sizingId} now={sizingId ? sizeShown(listedShots.map((p) => p.id), photoSizes.sizes, sizingId) : null} onPick={(size) => { note.clear(); void resize({ ...(sized ? {} : sizesAsShown(listedShots.map((p) => p.id))), [sizingId!]: size }); }} onDone={stopMode} />}
      bar={picked && <PhotoBar shots={picks} onJob={(job) => jobs.start(job, picks)} />}>
      {canSize && <input ref={spaceInput} type="file" accept="image/*,video/mp4,video/quicktime,video/webm" multiple className="hidden" aria-label="Photos for the empty space" onChange={choosePhotos} />}
      <div className="mt-3 grid gap-2">{message}{!picked && !swapping && !sizing && toName}
        {withTags.length > 0 && !swapping && !sizing && <div role="group" aria-label="Who is on it" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]">{[null, ...withTags].map((p) => { const is = chosen === (p?.id ?? null);
          return <button key={p?.id ?? 'all'} type="button" aria-pressed={is} onClick={() => { setOnlyWith(p?.id ?? null); setPicked((now) => now && []); }} className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full border text-small font-semibold ${p ? 'pl-1.5 pr-4' : 'px-4'} ${is ? 'border-ai bg-ai-soft text-ai-soft-foreground' : 'border-border bg-card'}`}>
            {p && <Face name={p.me ? 'You' : p.name} className="size-8 text-small" />}{!p ? 'Everyone' : p.me ? 'You' : p.name.trim().split(/\s+/)[0]}</button>; })}</div>}
        {listedShots.length > 0 && !picked && <p className="text-center text-small text-muted-foreground">{sizing ? sizingId ? 'Pick a size below, or tap another photo.' : 'Tap a photo, then pick its size.' : swapping ? swapping.first ? 'Now tap the photo to swap it with.' : 'Tap two photos to swap them, or hold and drag one.' : canMove ? 'Hold for options, or hold and drag to move.' : 'Hold a photo for options.'}</p>}
        <PhotoMosaic shots={listedShots} shopOf={shopOf} link={link} label="Photos" adders={rankers.length > 1 || (item.people?.length ?? 0) > 0} onOpen={(id) => openPhoto(id, null, undefined, listedShots.map((p) => p.id))} onHold={swapping || sizing ? undefined : setHeld} onSwap={canMove ? swap : undefined}
          filling={canSize && !picked && !chosen ? { onMove: (next) => { if (swapping) setSwapping({ first: null }); if (next.join() !== orderNow.current.join()) arrangeAs(next); },
            onAdd: !busy && photos.length < MEMORY_PHOTOS_MAX ? (before) => { tapped.current = before; spaceInput.current?.click(); } : undefined } : undefined}
          sizes={photoSizes.sizes} sizing={sizing ? { id: sizing.id, onTap: (id) => setSizing({ id }) } : undefined}
          picking={picked ? { has: (id) => picked.includes(id), can: (id) => pickable.some((p) => p.id === id), onPick: (id) => setPicked((now) => now && (now.includes(id) ? now.filter((x) => x !== id) : [...now, id])) } : undefined}
          swapping={swapping ? { first: swapping.first, onTap: (id) => { if (swapping.first && swapping.first !== id) swap(swapping.first, id); setSwapping({ first: swapping.first ? null : id }); } } : undefined} noShop={picked || swapping || sizing || !stops.length ? undefined : (p) => p.can_remove && !placeOf(p)} /></div>
      {it && <MoreWindow title={it.place_name ?? 'This photo'} about={it.is_own ? undefined : `Added by ${it.by_name}`} picture={itsLink && <Media name={it.photo} url={itsLink} className="size-full object-cover" />} actions={actions(it)} onClose={() => setHeld(null)} />}
    </FullPage>}

    {quick && lists && <QuickRank letters={lists.tiers} ids={quick} stops={stops} list={mine} photoOf={shopPhoto} onChange={(list) => void rank(list)} onDone={() => setQuick(null)} onBack={() => setQuick(null)} />}
    {naming && <AlbumTagPage ids={naming} shots={shots} stops={stops} fresh={fresh} link={link} notice={notice} onName={nameShop} onBack={() => setNaming(null)}
      onRank={canAdd && lists ? () => { setNaming(null); show('ranking'); } : undefined} />}
    {waiting && <AddPhotosPage files={waiting} stops={stops} room={MEMORY_PHOTOS_MAX - photos.length} videos={ALBUM_VIDEOS_MAX - album.filter((p) => p.photo.startsWith(`${userId}/`) && isVideo(p.photo)).length} onAdd={addPhotos} onBack={() => setWaiting(null)} />}
    {open === 'comments' && <AlbumComments shots={shots} link={link} talk={talk} onOpen={(id) => openPhoto(id, null, 'talk')} onClose={() => setOpen(null)} />}
    {open === 'who' && <AlbumWho people={people} shots={shots} on={on} link={link} canTag={canAdd} friends={friends} host={item.is_own ? null : item.display_name} onAddFriends={onAddFriends}
      onAdd={item.is_own ? async (ids) => { await setMemoryPeople(item.item_id, [...(item.people ?? []).map((p) => p.id), ...ids]); await Promise.all([onChanged(), tagging.reload()]).catch(() => setError('Saved, but the page could not refresh. Go back and open it again.')); } : undefined}
      onOpen={(id, among) => openPhoto(id, null, undefined, among)} onAll={(person) => { show(null); setOnlyWith(person); setAllPhotos(true); }} onClose={() => show(null)} />}
    {open === 'options' && <AlbumOptions item={item} lists={lists ?? { tiers: false, numbers: false }} friends={friends} onAddFriends={onAddFriends} onClose={() => setOpen(null)}
      onSaved={async () => { await Promise.all([onChanged(), reload(), read(), tagging.reload()]); }} onDelete={() => setAsk('delete')} onLeave={() => setAsk('leave')} />}
    {viewing && (viewing.id || viewed) && <PhotoWindow shots={shots.filter((s) => viewing.among.includes(s.id))} start={viewing.id} shop={viewed} picture={viewed ? shopPhoto(viewed.id) : null} grewFrom={viewing.from}
      link={link} stops={stops} placeOf={placeOf} group={(item.people?.length ?? 0) > 0} onPlace={onPlace} onWrong={setWrong} onPatch={patch} onName={nameShop} notice={notice} onRemove={removePhoto}
      mates={tagging.tags && people.length > 1 ? { people, on, onTag: canAdd ? (shot, person, is) => tagging.tag(shot.id, person, is) : undefined, error: tagging.error } : undefined}
      opens={viewing.opens} onJob={(job, shot) => { setViewing(null); jobs.start(job, [shot]); }} onSave={onSave} rankError={rankError} rank={lists ? (stop) => <ShopRank id={stop.id} view={view} rankers={rankers} /> : undefined}
      onTakeOff={(stop) => canAdd && mine.some((r) => r.id === stop.id) ? () => void rank(unrank(mine, stop.id)) : undefined}
      onClose={() => { setViewing(null); void settled().then(() => { void read(); void onChanged().catch(() => {}); }); }} />}
    {jobs.windows}
    <ChangeShop stop={wrong} onChange={changeShop} onClose={() => setWrong(null)} />
    <ConfirmDialog open={!!removing} onOpenChange={(o) => { if (!o) setRemoving(null); }} title={`Remove ${removing?.name}?`} body="It leaves this album and everyone's ranking. Its photos stay, without a shop." confirm="Remove shop"
      onConfirm={async () => { if (removing) await takeOut(removing); }} />
    <ConfirmDialog open={ask === 'delete'} onOpenChange={(o) => { if (!o) setAsk(null); }} title="Delete this album for everyone?" body={`It goes for everyone in it, photos included. This can't be undone.`} confirm="Delete album"
      onConfirm={async () => { await deleteFriendPost(item.item_id); void removePostPhotos(photos.filter((p) => p.startsWith(`${userId}/`))); onGone(); }} />
    <ConfirmDialog open={ask === 'leave'} onOpenChange={(o) => { if (!o) setAsk(null); }} title="Leave this album?" body="The photos and videos you added go with you, and so does your ranking. The places stay." confirm="Leave"
      onConfirm={async () => { void removePostPhotos(await leaveMemory(item.item_id)); onGone(); }} />
  </FullPage>;
}
