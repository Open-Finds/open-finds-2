import { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, FolderInput, Loader2, MapPin, Trash2, UserPlus } from 'lucide-react';
import { ALBUM_PHOTOS_PAGE, copyAlbumPhotos, fetchAlbumPhotos, fetchPhotosOfMe, moveAlbumPhotos, removeMemoryItem, tagPhotoMate, type AlbumPhoto } from '../lib/supabase';
import { monthOf } from '../lib/albums';
import { hasCached, useCachedState, useRefreshOnReturn } from '../lib/cache';
import { localDate } from '../lib/planner';
import { memoryProblem } from '../lib/memoryPlaces';
import { useNameShops } from '../lib/nameShops';
import { copyPostPhotos, isVideo, removePostPhotos } from '../lib/postPhotos';
import { useUndoNote } from '../lib/undoNote';
import { usePostPhotos } from '../lib/usePostPhotos';
import { suburbOf } from '../lib/venuePage';
import { ConfirmDialog } from './ConfirmDialog';
import { FullPage } from './FullPage';
import { LoadError } from './LoadError';
import { Media } from './Media';
import { FeedSkeleton } from './PageSkeleton';
import { PhotoMosaic } from './PhotoMosaic';
import { PhotoWindow } from './PhotoWindow';
import { PickAlbum } from './PickAlbum';
import { VenueLabel } from './VenuePhotoCard';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

type Show = 'all' | 'loved' | 'comments';
const SHOW: { value: Show; label: string; none: string }[] = [
  { value: 'all', label: 'All', none: 'No photos yet. The ones you add to an album show here.' },
  { value: 'loved', label: 'Loved', none: 'Nobody has loved one yet.' },
  { value: 'comments', label: 'Comments', none: 'No comments on your photos yet.' },
];
const when = (p: AlbumPhoto) => p.taken_at ?? p.added_at;
/** Days drawn at first, and more each time: every photo needs its own link. */
const DAYS = 12;
const nothing = () => {};
const placeKey = (p: AlbumPhoto) => `${p.place_name}|${p.place_address}`;

/** A list of photos from all my albums, as it was last time until it is read. */
function usePhotos(key: string, fetchPage: (skip: number) => Promise<AlbumPhoto[]>, again: string) {
  const [photos, setPhotos] = useCachedState<AlbumPhoto[]>(key, []);
  const [loading, setLoading] = useState(() => !hasCached(key)), [failed, setFailed] = useState(false), [more, setMore] = useState(false);
  // Only the newest answer counts, so an older "Show more" never adds to a fresh list.
  const run = useRef(0);
  const load = useCallback(async () => {
    const mine = ++run.current;
    try { const rows = await fetchPage(0); if (mine !== run.current) return; setPhotos(rows); setMore(rows.length === ALBUM_PHOTOS_PAGE); setFailed(false); }
    catch { if (mine === run.current) setFailed(true); }
    if (mine === run.current) setLoading(false);
  }, [setPhotos, fetchPage]);
  useEffect(() => { const latest = run; void load(); return () => { latest.current++; }; }, [load, again]);
  useRefreshOnReturn(() => void load());
  const loadMore = async () => {
    const mine = run.current;
    try { const rows = await fetchPage(photos.length); if (mine === run.current) { setPhotos((now) => [...now, ...rows.filter((r) => !now.some((n) => n.id === r.id))]); setMore(rows.length === ALBUM_PHOTOS_PAGE); } }
    catch { if (mine === run.current) setFailed(true); }
  };
  const patch = (id: string, next: object) => setPhotos((now) => now.map((p) => p.id === id ? { ...p, ...next } : p));
  return { photos, setPhotos, loading, failed, more, load, loadMore, patch, retry: () => { setLoading(true); void load(); } };
}
type List = ReturnType<typeof usePhotos>;
const mineFrom = (skip: number) => fetchAlbumPhotos(null, skip), ofMe = () => fetchPhotosOfMe();

/** Photos from many albums, on a page that scrolls: by month and day, in even rows, like the phone's own gallery (founder, 25 and 26 Dec 2026). */
function PhotoPage({ title, list, none, mine, onAlbum, onUntag, onBack }: { title: string; list: List; none?: string; /** All of them are mine: filters, and choosing several to move, copy or delete. */ mine?: { userId: string; onChanged: () => void }; onAlbum: (id: string) => void; onUntag?: (id: string) => Promise<void>; onBack: () => void }) {
  const { photos, setPhotos, loading, failed, more, load, patch } = list;
  const [busy, setBusy] = useState(false), [days, setDays] = useState(DAYS), [show, setShow] = useState<Show>('all'), [viewing, setViewing] = useState<string | null>(null), [error, setError] = useState('');
  const { name, notice, settled } = useNameShops({ onPatch: patch });

  /** Choosing several (founder, 26 Dec 2026): null while not. */
  const [picked, setPicked] = useState<string[] | null>(null), [doing, setDoing] = useState<'move' | 'copy' | 'delete' | null>(null);
  const { node: note, say } = useUndoNote();
  const chosen = photos.filter((p) => picked?.includes(p.id)), count = (n: number) => `${n} ${n === 1 ? 'photo' : 'photos'}`;
  const pick = (id: string) => setPicked((now) => !now ? [id] : now.includes(id) ? now.filter((x) => x !== id) : [...now, id]);
  const finish = (words: string) => { setPicked(null); setDoing(null); say(words); void load(); mine!.onChanged(); };
  const send = async (to: { item_id: string; title?: string | null }, these: AlbumPhoto[]) => {
    const ids = these.map((p) => p.id), copy = doing === 'copy';
    try {
      if (copy) {
        const files = await copyPostPhotos(mine!.userId, these.map((p) => p.photo));
        try { await copyAlbumPhotos(ids, files, to.item_id); } catch (e) { void removePostPhotos(files); throw e; }
      } else await moveAlbumPhotos(ids, to.item_id);
    } catch (e) { return memoryProblem(e, `They could not be ${copy ? 'copied' : 'moved'}. Check your connection and try again.`); }
    finish(`${count(ids.length)} ${copy ? 'copied' : 'moved'} to ${to.title}.`);
    return null;
  };
  const removeChosen = async () => {
    const n = chosen.length, gone: AlbumPhoto[] = [];
    // A few at a time. One that was gone already is as good as deleted.
    for (let i = 0; i < n; i += 4) await Promise.all(chosen.slice(i, i + 4).map((p) => removeMemoryItem(p.id).then(() => { gone.push(p); }, (e) => { if ((e as { code?: string } | null)?.code === 'P0002') gone.push(p); })));
    if (gone.length) { void removePostPhotos(gone.map((p) => p.photo)); setPhotos((now) => now.filter((p) => !gone.includes(p))); setPicked((now) => now && now.filter((id) => !gone.some((p) => p.id === id))); }
    if (gone.length < n) { if (gone.length) mine!.onChanged(); throw new Error('not all'); }
    finish(`${count(n)} deleted.`);
  };

  const wanted = photos.filter((p) => show === 'all' || (show === 'loved' ? p.likes > 0 : p.comments > 0));
  const byDay: { day: string; shots: AlbumPhoto[] }[] = [];
  for (const p of wanted) {
    const day = localDate(new Date(when(p))), last = byDay[byDay.length - 1];
    if (last?.day === day) last.shots.push(p); else byDay.push({ day, shots: [p] });
  }
  const shown = byDay.slice(0, days), shots = shown.flatMap((d) => d.shots), names = shots.map((p) => p.photo);
  const { links, failed: linksFailed, retry } = usePostPhotos(names);
  const link = (photo: string) => links?.[names.indexOf(photo)];
  const showMore = async () => {
    if (byDay.length <= days && more) { setBusy(true); await list.loadMore(); setBusy(false); }
    setDays(days + DAYS);
  };
  const remove = async (id: string) => {
    const gone = photos.find((p) => p.id === id);
    await removeMemoryItem(id);
    if (gone?.is_own) void removePostPhotos([gone.photo]);
    setPhotos((now) => now.filter((p) => p.id !== id));
  };
  const act = (what: 'move' | 'copy' | 'delete', label: string, Icon: typeof Copy, look: string) => <button type="button" className={`btn-outline min-h-12 px-2 ${look}`} disabled={!chosen.length} onClick={() => setDoing(what)}><Icon size={18} aria-hidden />{label}</button>;
  return <FullPage title={title} onBack={() => { if (picked) setPicked(null); else onBack(); }} note={note}
    action={mine && !picked && photos.length > 0 && <button type="button" className="min-h-11 px-2 font-semibold text-info" onClick={() => setPicked([])}>Select</button>}
    footer={picked && <><div className="mb-1 flex items-center justify-between gap-3"><p className="text-small" aria-live="polite">{chosen.length ? `${count(chosen.length)} chosen` : 'Tap the photos you want.'}</p>
        <button type="button" className="min-h-11 px-2 text-small font-semibold text-info" onClick={() => setPicked(null)}>Cancel</button></div>
      <div className="grid grid-cols-3 gap-2">{act('move', 'Move', FolderInput, 'text-info')}{act('copy', 'Copy', Copy, 'text-info')}{act('delete', 'Delete', Trash2, 'text-destructive-text')}</div></>}>
    {loading && !photos.length ? <FeedSkeleton /> : failed && !photos.length ? <LoadError className="mt-6" onRetry={list.retry} /> : <>
    {mine && <div role="group" aria-label="Which photos" className="mt-3 flex gap-2">{SHOW.map(({ value, label }) => <button key={value} type="button" aria-pressed={show === value} onClick={() => { setShow(value); setDays(DAYS); setPicked((now) => now && []); }}
      className={`min-h-11 rounded-full border px-5 text-small font-semibold ${show === value ? 'border-ai bg-ai-soft text-ai-soft-foreground' : 'border-border bg-card'}`}>{label}</button>)}</div>}
    {linksFailed && <button type="button" className="btn-outline btn-sm mt-3 min-h-11 w-full" onClick={retry}>Photos didn't load. Try again</button>}
    {error && <p role="alert" className="mt-3 text-small text-destructive-text">{error}</p>}
    {!shown.length && <p className="mt-8 text-center text-small text-muted-foreground">{none ?? SHOW.find((s) => s.value === show)!.none}</p>}
    {shown.map(({ day, shots: these }, i) => {
      const at = `${day}T12:00`, month = monthOf(at), suburbs = [...new Set(these.map((p) => suburbOf(p.place_address ?? '').split(',')[0]).filter(Boolean))];
      return <section key={day} aria-label={new Date(at).toLocaleDateString('en-AU', { day: 'numeric', month: 'long' })}>
        {(i === 0 || monthOf(`${shown[i - 1].day}T12:00`) !== month) && <h2 className="look-heading mt-6 text-title">{month}</h2>}
        <div className="mb-2 mt-3 flex items-center justify-between gap-3"><h3 className="shrink-0 font-semibold">{new Date(at).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric' }).replace(',', '')}</h3>
          {suburbs.length > 0 && <p className="flex min-w-0 items-center gap-1 text-small font-semibold text-info"><MapPin size={15} className="shrink-0" aria-hidden /><span className="truncate">{suburbs.slice(0, 2).join(', ')}</span></p>}</div>
        <PhotoMosaic even shots={these} link={link} label="Your photos" shopOf={(p) => p.place_name} onOpen={setViewing} picking={mine && { on: !!picked, has: (id) => !!picked?.includes(id), onPick: pick }} />
      </section>;
    })}
    {(byDay.length > days || more) && <button type="button" className="btn-outline mt-5 w-full" disabled={busy} onClick={() => void showMore()}>{busy && <Loader2 size={16} className="animate-spin" aria-hidden />}Show more</button>}</>}
    {viewing && <PhotoWindow shots={shots} start={viewing} picture={null} grewFrom={null} link={link} stops={[]} placeOf={() => null} group={!!onUntag} rankError="" onPlace={nothing} onSave={nothing} onWrong={nothing}
      onPatch={patch} onName={name} notice={notice} onRemove={remove} onAlbum={(p) => onAlbum(p.post_id)}
      onUntag={onUntag && ((p) => { setError(''); setPhotos((now) => now.filter((x) => x.id !== p.id)); onUntag(p.id).catch(() => { setError('Your tag could not be taken off. Check your connection and try again.'); void load(); }); })}
      onClose={() => { setViewing(null); void settled().then(load); }} />}
    {(doing === 'move' || doing === 'copy') && <PickAlbum photos={chosen} copy={doing === 'copy'} onDone={send} onClose={() => setDoing(null)} />}
    <ConfirmDialog open={doing === 'delete'} onOpenChange={(o) => { if (!o) setDoing(null); }} title={`Delete ${count(chosen.length)}?`} body={`${chosen.length === 1 ? 'It leaves its album' : 'They leave their albums'} for everyone. This can't be undone.`} confirm="Delete" onConfirm={removeChosen} />
  </FullPage>;
}

/** Every place my photos are from, each with one of them, and a tap to see them. */
function MyPlaces({ photos, onAlbum, onClose }: { photos: AlbumPhoto[]; onAlbum: (id: string) => void; onClose: () => void }) {
  const places = [...new Map(photos.filter((p) => p.place_name).map((p) => [placeKey(p), photos.filter((x) => placeKey(x) === placeKey(p))])).values()];
  const covers = places.map((of) => (of.find((p) => !isVideo(p.photo)) ?? of[0]).photo), { links } = usePostPhotos(covers);
  return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}><DialogContent className="max-w-sm">
    <DialogHeader><DialogTitle>My places</DialogTitle><DialogDescription>{places.length ? 'Tap one to open the album it is in.' : 'Add the place to a photo and it shows here.'}</DialogDescription></DialogHeader>
    <ul aria-label="My places" className="max-h-[52dvh] overflow-y-auto overscroll-contain">{places.map((of, i) => <li key={placeKey(of[0])} className="border-t border-border first:border-0"><button type="button" className="flex min-h-16 w-full items-center gap-3 py-2 text-left" onClick={() => { onClose(); onAlbum(of[0].post_id); }}>
      <span className="relative size-12 shrink-0 overflow-hidden rounded-md bg-muted">{links?.[i] && <Media name={covers[i]} url={links[i]!} className="size-full object-cover" />}</span>
      <span className="min-w-0 flex-1"><VenueLabel name={of[0].place_name!} /><span className="mt-1 block truncate text-small text-muted-foreground">{[suburbOf(of[0].place_address ?? ''), `${of.length} ${of.length === 1 ? 'photo' : 'photos'}`].filter(Boolean).join(' · ')}</span></span></button></li>)}</ul>
  </DialogContent></Dialog>;
}

const widget = 'album-hero relative h-24 min-w-0 overflow-hidden rounded-lg text-left';
/** On My albums: the photos mates tagged me in, my places, and every photo I added, as three small widgets (founder, 26 Dec 2026). */
export function MyPhotos({ userId, refresh, onChanged, onAlbum }: { userId: string; refresh: number; /** Photos went to another album, or away. */ onChanged: () => void; onAlbum: (id: string) => void }) {
  const again = `${userId}:${refresh}`, mine = usePhotos('albums:mine', mineFrom, again), me = usePhotos('albums:of-me', ofMe, again);
  const [open, setOpen] = useState<'me' | 'places' | 'mine' | null>(null);
  const face = (list: List) => list.photos.find((p) => !isVideo(p.photo))?.photo ?? list.photos[0]?.photo;
  const covers = [face(me), face(mine)], { links } = usePostPhotos(covers.flatMap((c) => c ?? [])), link = (at: number) => { const c = covers[at]; return c ? links?.[covers.filter(Boolean).indexOf(c)] : null; };
  const places = new Set(mine.photos.filter((p) => p.place_name).map(placeKey)).size;
  const go = (id: string) => { setOpen(null); onAlbum(id); };
  const picture = (at: number) => { const url = link(at); return url && <><Media name={covers[at]!} url={url} className="absolute inset-0 size-full object-cover" /><span aria-hidden className="photo-words absolute inset-0" /></>; };
  const words = (at: number) => `absolute bottom-2.5 left-3 text-small font-bold leading-tight ${covers[at] ? 'album-line' : ''}`;
  return <>
    <div className="mt-3 grid auto-cols-fr grid-flow-col gap-2.5">
      {/* Left out where the app's database can't say yet who is in a photo. */}
      {!(me.failed && !me.photos.length) && <button type="button" className={`${widget} bg-ai-soft`} aria-label={`Photos of you, ${me.photos.length}`} onClick={() => setOpen('me')}>{picture(0) || <UserPlus size={20} className="absolute left-3 top-3 text-ai" aria-hidden />}<span className={words(0)}>Photos<br />of you</span></button>}
      <button type="button" className={`${widget} bg-info-soft`} aria-label={`My places, ${places}`} onClick={() => setOpen('places')}><span className="look-heading absolute left-2.5 top-2 flex items-center gap-1 text-heading tabular-nums"><MapPin size={19} className="text-info" aria-hidden />{places}{mine.more && '+'}</span><span className="absolute bottom-2.5 left-3 text-small font-bold leading-tight">My<br />places</span></button>
      <button type="button" className={`${widget} bg-muted`} aria-label="All my photos" onClick={() => setOpen('mine')}>{picture(1)}<span className={words(1)}>All my<br />photos</span></button>
    </div>
    {open === 'mine' && <PhotoPage title="All my photos" mine={{ userId, onChanged }} list={mine} onAlbum={go} onBack={() => setOpen(null)} />}
    {open === 'me' && <PhotoPage title="Photos of you" none="When you are tagged in a photo, it shows here." list={me} onUntag={async (id) => { await tagPhotoMate(id, userId, false); }} onAlbum={go} onBack={() => setOpen(null)} />}
    {open === 'places' && <MyPlaces photos={mine.photos} onAlbum={go} onClose={() => setOpen(null)} />}
  </>;
}
