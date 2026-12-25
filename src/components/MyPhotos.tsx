import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, MapPin } from 'lucide-react';
import { ALBUM_PHOTOS_PAGE, fetchAlbumPhotos, removeMemoryItem, type AlbumPhoto } from '../lib/supabase';
import { monthOf } from '../lib/albums';
import { hasCached, useCachedState, useRefreshOnReturn } from '../lib/cache';
import { localDate } from '../lib/planner';
import { useNameShops } from '../lib/nameShops';
import { removePostPhotos } from '../lib/postPhotos';
import { usePostPhotos } from '../lib/usePostPhotos';
import { suburbOf } from '../lib/venuePage';
import { AlbumPhotoPage } from './AlbumPhotoPage';
import { LoadError } from './LoadError';
import { FeedSkeleton } from './PageSkeleton';
import { PhotoMosaic } from './PhotoMosaic';

type Show = 'all' | 'loved' | 'comments';
const SHOW: { value: Show; label: string; none: string }[] = [
  { value: 'all', label: 'All', none: 'No photos yet. The ones you add to an album show here.' },
  { value: 'loved', label: 'Loved', none: 'Nobody has loved one yet.' },
  { value: 'comments', label: 'Comments', none: 'No comments on your photos yet.' },
];
const when = (p: AlbumPhoto) => p.taken_at ?? p.added_at;
/** Days drawn at first, and more each time: every photo needs its own link. */
const DAYS = 12;

/** Every photo I added to any album, by month and day, like the phone's own gallery (founder, 25 Dec 2026). */
export function MyPhotos({ userId, refresh, onAlbum }: { userId: string; refresh: number; onAlbum: (id: string) => void }) {
  const [photos, setPhotos] = useCachedState<AlbumPhoto[]>('albums:mine', []);
  const [loading, setLoading] = useState(() => !hasCached('albums:mine'));
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [days, setDays] = useState(DAYS);
  const [show, setShow] = useState<Show>('all');
  const [viewing, setViewing] = useState<string | null>(null);
  // Only the newest answer counts, so an older "Show more" never adds to a fresh list.
  const run = useRef(0);
  const load = useCallback(async () => {
    const mine = ++run.current;
    try { const rows = await fetchAlbumPhotos(null); if (mine !== run.current) return; setPhotos(rows); setMore(rows.length === ALBUM_PHOTOS_PAGE); setFailed(false); }
    catch { if (mine === run.current) setFailed(true); }
    if (mine === run.current) setLoading(false);
  }, [setPhotos]);
  useEffect(() => { const latest = run; void load(); return () => { latest.current++; }; }, [load, userId, refresh]);
  useRefreshOnReturn(() => void load());

  const patch = (id: string, next: object) => setPhotos((now) => now.map((p) => p.id === id ? { ...p, ...next } : p));
  const { name, notice, settled } = useNameShops({ onPatch: patch });

  const wanted = photos.filter((p) => show === 'all' || (show === 'loved' ? p.likes > 0 : p.comments > 0));
  const byDay: { day: string; shots: AlbumPhoto[] }[] = [];
  for (const p of wanted) {
    const day = localDate(new Date(when(p))), last = byDay[byDay.length - 1];
    if (last?.day === day) last.shots.push(p); else byDay.push({ day, shots: [p] });
  }
  const shown = byDay.slice(0, days), shots = shown.flatMap((d) => d.shots), names = shots.map((p) => p.photo);
  const { links, failed: linksFailed, retry } = usePostPhotos(names);
  const link = (name: string) => links?.[names.indexOf(name)];
  const showMore = async () => {
    if (byDay.length > days || !more) { setDays(days + DAYS); return; }
    const mine = run.current;
    setBusy(true);
    try {
      const rows = await fetchAlbumPhotos(null, photos.length);
      if (mine === run.current) { setPhotos((now) => [...now, ...rows.filter((r) => !now.some((n) => n.id === r.id))]); setMore(rows.length === ALBUM_PHOTOS_PAGE); setDays(days + DAYS); }
    } catch { if (mine === run.current) setFailed(true); }
    setBusy(false);
  };
  const remove = async (id: string) => {
    const gone = photos.find((p) => p.id === id);
    await removeMemoryItem(id);
    if (gone) void removePostPhotos([gone.photo]);
    setPhotos((now) => now.filter((p) => p.id !== id));
  };

  if (loading && !photos.length) return <FeedSkeleton />;
  if (failed && !photos.length) return <LoadError className="mt-6" onRetry={() => { setLoading(true); void load(); }} />;
  return <>
    <div role="group" aria-label="Which photos" className="mt-4 flex gap-2">{SHOW.map(({ value, label }) => <button key={value} type="button" aria-pressed={show === value} onClick={() => { setShow(value); setDays(DAYS); }}
      className={`min-h-11 rounded-full border px-5 text-small font-semibold ${show === value ? 'border-primary bg-primary-soft text-primary-text' : 'border-border bg-card'}`}>{label}</button>)}</div>
    {linksFailed && <button type="button" className="btn-outline btn-sm mt-3 min-h-11 w-full" onClick={retry}>Photos didn't load. Try again</button>}
    {!shown.length && <p className="mt-8 text-center text-small text-muted-foreground">{SHOW.find((s) => s.value === show)!.none}</p>}
    {shown.map(({ day, shots: these }, i) => {
      const at = `${day}T12:00`, month = monthOf(at), suburbs = [...new Set(these.map((p) => suburbOf(p.place_address ?? '').split(',')[0]).filter(Boolean))];
      return <section key={day} aria-label={new Date(at).toLocaleDateString('en-AU', { day: 'numeric', month: 'long' })}>
        {(i === 0 || monthOf(`${shown[i - 1].day}T12:00`) !== month) && <h2 className="look-heading mt-6 text-title">{month}</h2>}
        <div className="mb-2 mt-3 flex items-center justify-between gap-3"><h3 className="shrink-0 font-semibold">{new Date(at).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric' }).replace(',', '')}</h3>
          {suburbs.length > 0 && <p className="flex min-w-0 items-center gap-1 text-small font-semibold text-info"><MapPin size={15} className="shrink-0" aria-hidden /><span className="truncate">{suburbs.slice(0, 2).join(', ')}</span></p>}</div>
        <PhotoMosaic shots={these} link={link} label="Your photos" onOpen={setViewing} />
      </section>;
    })}
    {(byDay.length > days || more) && <button type="button" className="btn-outline mt-5 w-full" disabled={busy} onClick={() => void showMore()}>{busy && <Loader2 size={16} className="animate-spin" aria-hidden />}Show more</button>}
    {viewing && <AlbumPhotoPage shots={shots} link={link} start={viewing} onRemove={remove} onName={name} notice={notice} onClose={() => { setViewing(null); void settled().then(load); }} onAlbum={(p) => { setViewing(null); onAlbum(p.post_id); }}
      onPatch={patch} />}
  </>;
}
