import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Images, Loader2, MapPin, Share2, Tag, UserPlus, X } from 'lucide-react';
import { ALBUM_PHOTOS_PAGE, fetchAlbumPhotos, fetchPhotosOfMe, removeMemoryItem, tagPhotoMate, type AlbumPhoto } from '../lib/supabase';
import { monthOf, type Shot } from '../lib/albums';
import { hasCached, useCachedState, useRefreshOnReturn } from '../lib/cache';
import { localDate } from '../lib/planner';
import { useNameShops } from '../lib/nameShops';
import { usePhotoActions } from '../lib/photoActions';
import { isVideo, removePostPhotos } from '../lib/postPhotos';
import { useUndoNote } from '../lib/undoNote';
import { usePostPhotos } from '../lib/usePostPhotos';
import { suburbOf } from '../lib/venuePage';
import { FullPage } from './FullPage';
import { LoadError } from './LoadError';
import { Media } from './Media';
import { MoreWindow, type MoreAction } from './MoreMenu';
import { FeedSkeleton } from './PageSkeleton';
import { jobActions, PhotoBar, usePhotoJobs } from './PhotoJobs';
import { PhotoMosaic } from './PhotoMosaic';
import { PhotoWindow } from './PhotoWindow';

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
function PhotoPage({ title, list, none, mine, onAlbum, onUntag, onBack }: { title: string; list: List; none?: string; /** All of them are mine: filters, and choosing several to move, add to another album or delete. */ mine?: { userId: string; onChanged: () => void }; onAlbum: (id: string) => void; onUntag?: (id: string) => Promise<void>; onBack: () => void }) {
  const { photos, setPhotos, loading, failed, more, load, patch } = list;
  const [busy, setBusy] = useState(false), [days, setDays] = useState(DAYS), [show, setShow] = useState<Show>('all'), [viewing, setViewing] = useState<{ id: string; opens?: 'place' } | null>(null), [error, setError] = useState('');
  const { name, notice, settled } = useNameShops({ onPatch: patch });

  /** Choosing several (founder, 26 Dec 2026): null while not. And the photo whose options are open. */
  const [picked, setPicked] = useState<string[] | null>(null), [held, setHeld] = useState<string | null>(null);
  const { node: note, say, clear } = useUndoNote(), { share, note: shared } = usePhotoActions(patch);
  useEffect(() => { if (shared) say(shared.text); }, [shared, say]);
  const start = (ids: string[]) => { clear(); setPicked(ids); };
  const pick = (id: string) => setPicked((now) => now && (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  const jobs = usePhotoJobs({ userId: mine?.userId ?? '', onDone: (words) => { setPicked(null); say(words); void load(); mine?.onChanged(); },
    onGone: (ids) => { setPhotos((now) => now.filter((p) => !ids.includes(p.id))); setPicked((now) => now && now.filter((id) => !ids.includes(id))); mine?.onChanged(); } });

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
  const untag = (p: Shot) => { setError(''); setPhotos((now) => now.filter((x) => x.id !== p.id)); onUntag!(p.id).catch(() => { setError('Your tag could not be taken off. Check your connection and try again.'); void load(); }); };
  // Only the ones on show: what can't be seen can't be deleted by mistake.
  const chosen = shots.filter((p) => picked?.includes(p.id)), all = chosen.length === shots.length;
  const it = shots.find((p) => p.id === held), itsLink = it && link(it.photo);
  const actions = (p: AlbumPhoto): MoreAction[] => [
    ...(mine ? [{ label: 'Select', icon: CheckCircle2, onChoose: () => start([p.id]) }] : []),
    { label: 'Open its album', hint: p.title, icon: Images, onChoose: () => onAlbum(p.post_id) },
    ...(mine ? [{ label: p.place_name ? 'Change the shop' : 'Add the shop', icon: Tag, onChoose: () => setViewing({ id: p.id, opens: 'place' }) }] : []),
    ...(onUntag ? [{ label: 'Take my tag off', icon: X, onChoose: () => untag(p) }] : []),
    ...(!isVideo(p.photo) && itsLink ? [{ label: 'Share', icon: Share2, onChoose: () => void share(p, itsLink) }] : []),
    ...(mine ? jobActions(p, jobs.start) : [])];
  return <FullPage title={title} onBack={() => { if (picked) setPicked(null); else onBack(); }} note={note}
    action={mine && shots.length > 0 && <button type="button" className="min-h-11 px-2 font-semibold text-info" onClick={() => start([])}>Select</button>}
    mode={picked && { words: chosen.length ? `${chosen.length} chosen` : 'Tap photos', stop: 'Stop choosing', action: shots.length > 0 && <button type="button" className="btn-outline btn-sm" onClick={() => setPicked(all ? [] : shots.map((p) => p.id))}>{all ? 'Clear' : 'Select all'}</button> }}
    bar={picked && <PhotoBar shots={chosen} onJob={(job) => jobs.start(job, chosen)} />}>
    {loading && !photos.length ? <FeedSkeleton /> : failed && !photos.length ? <LoadError className="mt-6" onRetry={list.retry} /> : <>
    {mine && <div role="group" aria-label="Which photos" className="mt-3 flex gap-2">{SHOW.map(({ value, label }) => <button key={value} type="button" aria-pressed={show === value} onClick={() => { setShow(value); setDays(DAYS); setPicked((now) => now && []); }}
      className={`min-h-11 rounded-full border px-5 text-small font-semibold ${show === value ? 'border-primary bg-card ring-2 ring-inset ring-primary' : 'border-border bg-card'}`}>{label}</button>)}</div>}
    {linksFailed && <button type="button" className="btn-outline btn-sm mt-3 w-full" onClick={retry}>Photos didn't load. Try again</button>}
    {error && <p role="alert" className="mt-3 text-small text-destructive-text">{error}</p>}
    {!shown.length && <p className="mt-8 text-center text-small text-muted-foreground">{none ?? SHOW.find((s) => s.value === show)!.none}</p>}
    {shown.map(({ day, shots: these }, i) => {
      const at = `${day}T12:00`, month = monthOf(at), suburbs = [...new Set(these.map((p) => suburbOf(p.place_address ?? '').split(',')[0]).filter(Boolean))];
      return <section key={day} aria-label={new Date(at).toLocaleDateString('en-AU', { day: 'numeric', month: 'long' })}>
        {(i === 0 || monthOf(`${shown[i - 1].day}T12:00`) !== month) && <h2 className="look-heading mt-6 text-title">{month}</h2>}
        <div className="mb-2 mt-3 flex items-center justify-between gap-3"><h3 className="shrink-0 font-semibold">{new Date(at).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric' }).replace(',', '')}</h3>
          {suburbs.length > 0 && <p className="flex min-w-0 items-center gap-1 text-small font-semibold text-info"><MapPin size={15} className="shrink-0" aria-hidden /><span className="truncate">{suburbs.slice(0, 2).join(', ')}</span></p>}</div>
        <PhotoMosaic even shots={these} link={link} label="Your photos" shopOf={(p) => p.place_name} onOpen={(id) => setViewing({ id })} onHold={setHeld} picking={picked ? { has: (id) => picked.includes(id), onPick: pick } : undefined} />
      </section>;
    })}
    {(byDay.length > days || more) && <button type="button" className="btn-outline mt-5 w-full" disabled={busy} onClick={() => void showMore()}>{busy && <Loader2 size={16} className="animate-spin" aria-hidden />}Show more</button>}</>}
    {viewing && <PhotoWindow shots={shots} start={viewing.id} opens={viewing.opens} onJob={mine && ((job, p) => { setViewing(null); jobs.start(job, [p]); })} picture={null} grewFrom={null} link={link} stops={[]} placeOf={() => null} group={!!onUntag} rankError="" onPlace={nothing} onSave={nothing} onWrong={nothing}
      onPatch={patch} onName={name} notice={notice} onRemove={remove} onAlbum={(p) => onAlbum(p.post_id)}
      onUntag={onUntag && untag}
      onClose={() => { setViewing(null); void settled().then(load); }} />}
    {it && <MoreWindow title={it.place_name ?? it.title} picture={itsLink && <Media name={it.photo} url={itsLink} className="size-full object-cover" />} actions={actions(it)} onClose={() => setHeld(null)} />}
    {jobs.windows}
  </FullPage>;
}

/** On You: every photo I added, and the ones mates tagged me in. Their places are on You already, under Places (founder, 26 Dec 2026). */
export function MyPhotos({ userId, refresh, onChanged, onAlbum }: { userId: string; refresh: number; /** Photos went to another album, or away. */ onChanged: () => void; onAlbum: (id: string) => void }) {
  const again = `${userId}:${refresh}`, mine = usePhotos('albums:mine', mineFrom, again), me = usePhotos('albums:of-me', ofMe, again);
  const [open, setOpen] = useState<'me' | 'mine' | null>(null), go = (id: string) => { setOpen(null); onAlbum(id); };
  if (!mine.photos.length && !me.photos.length && !open) return null;
  return <>
    <div className="mt-3 grid auto-cols-fr grid-flow-col gap-2">
      <button type="button" className="btn-ai-soft w-full px-3" onClick={() => setOpen('mine')}><Images size={18} aria-hidden />See all my photos</button>
      {me.photos.length > 0 && <button type="button" className="btn-ai-soft w-full px-3" onClick={() => setOpen('me')}><UserPlus size={18} aria-hidden />Photos of you</button>}
    </div>
    {open === 'mine' && <PhotoPage title="All my photos" mine={{ userId, onChanged }} list={mine} onAlbum={go} onBack={() => setOpen(null)} />}
    {open === 'me' && <PhotoPage title="Photos of you" none="When you are tagged in a photo, it shows here." list={me} onUntag={async (id) => { await tagPhotoMate(id, userId, false); }} onAlbum={go} onBack={() => setOpen(null)} />}
  </>;
}
