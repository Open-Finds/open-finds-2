import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowRight, Heart, Loader2, MapPin, Share2, Trash2 } from 'lucide-react';
import { moveAlbumPhoto, setPhotoLiked, type MemoryStop } from '../lib/supabase';
import { clock, shortDay, type Shot } from '../lib/albums';
import { isVideo } from '../lib/postPhotos';
import { sharePhoto } from '../lib/sharePicture';
import { ConfirmDialog } from './ConfirmDialog';
import { Face } from './Face';
import { FullPage } from './FullPage';
import { Media } from './Media';
import { PostComments } from './PostComments';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/** One album photo, large and on dark: where, who and when, hearts, and what mates said (founder, 25 Dec 2026). Swipe for the next. */
export function AlbumPhotoPage({ shots, link, start, stops = [], onPatch, onRemove, onPlace, onAlbum, onClose }: {
  shots: Shot[]; link: (photo: string) => string | null | undefined; start: string;
  /** The album's places, to say or change where a photo is from. */
  stops?: MemoryStop[];
  /** Something about one photo changed. */
  onPatch: (id: string, next: Partial<Shot>) => void;
  onRemove: (id: string) => Promise<void>;
  onPlace?: (stop: MemoryStop) => void;
  /** To the album it is in, from My photos. */
  onAlbum?: (shot: Shot) => void;
  onClose: () => void;
}) {
  const strip = useRef<HTMLDivElement | null>(null), thumbs = useRef<HTMLDivElement>(null);
  const [id, setId] = useState(start);
  const [ask, setAsk] = useState<'remove' | 'place' | null>(null);
  const [busy, setBusy] = useState<'share' | 'place' | null>(null);
  const [liking, setLiking] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  /** Where it was in the list, for when it is removed. */
  const last = useRef(0);
  const found = shots.findIndex((s) => s.id === id);
  const at = found >= 0 ? found : Math.min(last.current, shots.length - 1);
  last.current = at;
  const shot = shots[at];

  const go = (to: number, smooth = true) => {
    const el = strip.current;
    if (!el || !shots[to]) return;
    const left = to * el.clientWidth;
    if (typeof el.scrollTo === 'function') el.scrollTo({ left, behavior: smooth && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'smooth' : 'auto' }); else el.scrollLeft = left;
    // Far away it would slide past every photo between: show where it is going at once.
    setId(shots[to].id); setNote(null);
  };
  // Opens on the photo that was tapped. When the row itself appears: the page draws it a moment after this component,
  // and can't move it until the next frame.
  const [attach] = useState(() => (el: HTMLDivElement | null) => { strip.current = el; if (el) { go(at, false); requestAnimationFrame(() => go(at, false)); } });
  useEffect(() => { go(at, false); }, [shots.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const row = thumbs.current, thumb = row?.children[at] as HTMLElement | undefined;
    if (row && thumb && typeof row.scrollTo === 'function') row.scrollTo({ left: thumb.offsetLeft - (row.clientWidth - thumb.clientWidth) / 2 });
  }, [at]);
  const empty = !shot;
  useEffect(() => { if (empty) onClose(); }, [empty]); // eslint-disable-line react-hooks/exhaustive-deps
  const settle = useRef<number>();
  useEffect(() => () => window.clearTimeout(settle.current), []);
  // Once it stops moving: on the way to a photo far along, the ones it passes are not looked at.
  const onScroll = () => {
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      const el = strip.current, near = el?.clientWidth ? shots[Math.round(el.scrollLeft / el.clientWidth)] : undefined;
      if (near) setId((now) => { if (now !== near.id) setNote(null); return near.id; });
    }, 90);
  };
  const keys = (e: KeyboardEvent) => {
    const to = e.key === 'ArrowRight' ? at + 1 : e.key === 'ArrowLeft' ? at - 1 : -1;
    if (shots[to]) { e.preventDefault(); go(to); }
  };
  const [counter] = useState(() => new Map<string, (n: number) => void>());
  if (!shot) return null;

  const video = isVideo(shot.photo), what = video ? 'video' : 'photo', url = link(shot.photo);
  const place = stops.find((s) => s.id === shot.place_id) ?? (stops.length === 1 ? stops[0] : undefined), placeName = place?.name ?? shot.place_name;
  // Kept the same for each photo: a new one each time would load the comments again and again.
  if (!counter.has(shot.id)) counter.set(shot.id, (n) => onPatch(shot.id, { comments: n }));
  const canMove = shot.can_remove && stops.length > 1;
  const like = async () => {
    if (liking || shot.likes === null) return;
    const before = { liked: shot.liked, likes: shot.likes }, next = !shot.liked;
    setLiking(true); setNote(null);
    // The heart changes at once, and back again if it couldn't be saved.
    onPatch(shot.id, { liked: next, likes: Math.max(0, before.likes + (next ? 1 : -1)) });
    try { await setPhotoLiked(shot.id, next); } catch { onPatch(shot.id, before); setNote({ bad: true, text: 'That could not be saved. Try again.' }); }
    setLiking(false);
  };
  const share = async () => {
    setBusy('share'); setNote(null);
    try { if (await sharePhoto(url!, shot.title) === 'saved') setNote({ bad: false, text: 'Saved to your downloads.' }); }
    catch { setNote({ bad: true, text: 'That photo could not be shared. Check your connection and try again.' }); }
    setBusy(null);
  };
  const move = async (to: MemoryStop | null) => {
    setBusy('place'); setNote(null);
    try { await moveAlbumPhoto(shot.id, to?.id ?? null); onPatch(shot.id, { place_id: to?.id ?? null, place_name: to?.name ?? null, place_address: to?.address ?? null }); }
    catch { setNote({ bad: true, text: 'That could not be saved. Check your connection and try again.' }); }
    setBusy(null); setAsk(null);
  };
  const many = shots.length > 1, day = shot.taken_at ? `${shortDay(shot.taken_at)}, ${clock(shot.taken_at)}` : shot.added_at ? `Added ${shortDay(shot.added_at)}` : '';
  const pill = <><MapPin size={16} className="shrink-0" aria-hidden /><span className="truncate">{placeName ?? 'Where was this?'}</span></>;
  const pillClass = 'absolute bottom-3 left-4 inline-flex min-h-11 max-w-[calc(100%-2rem)] items-center gap-1.5 rounded-lg bg-card px-3.5 text-small font-semibold text-card-foreground shadow-2';

  return <FullPage title={shot.title} onBack={onClose} className="dark" cover={(title) => <>
      <div className="sr-only">{title}</div>
      <div className="relative">
        <div ref={attach} tabIndex={0} role="region" aria-roledescription="carousel" aria-label={many ? `Photos and videos of ${shot.title}. Swipe or use the arrow keys for more.` : `Photo of ${shot.title}`}
          onScroll={onScroll} onKeyDown={keys} className="flex h-[56dvh] snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-b-lg bg-muted outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-scrollbar]:hidden">
          {shots.map((s, i) => {
            const src = link(s.photo), alt = `${isVideo(s.photo) ? 'Video' : 'Photo'} ${many ? `${i + 1} of ${shots.length} ` : ''}of ${s.title}`;
            return <div key={s.id} className="grid h-full w-full shrink-0 snap-center snap-always place-items-center overflow-hidden" aria-hidden={i !== at || undefined}>
              {/* Only the ones close by: an album can hold fifty. */}
              {Math.abs(i - at) > 2 ? null : !src ? <p className="p-6 text-center text-muted-foreground">This {isVideo(s.photo) ? 'video' : 'photo'} didn't load.</p>
                : isVideo(s.photo) ? <video src={i === at ? src : `${src}#t=0.1`} controls={i === at} muted={i !== at} playsInline preload="metadata" tabIndex={i === at ? 0 : -1} aria-label={alt} className="size-full object-contain" />
                : <img src={src} alt={alt} className="size-full object-contain" />}
            </div>;
          })}
        </div>
        {canMove ? <button type="button" className={pillClass} aria-label={placeName ? `${placeName}. Change where this was` : 'Say where this was'} onClick={() => setAsk('place')}>{pill}</button>
          : place && onPlace ? <button type="button" className={pillClass} onClick={() => onPlace(place)}>{pill}</button>
          : placeName && <span className={pillClass}>{pill}</span>}
      </div>
      {!video && url && <button type="button" className="reference-bell absolute right-4 top-[calc(env(safe-area-inset-top,0px)+1rem)] rounded-full border border-border bg-card text-foreground" style={{ position: 'absolute' }} aria-label="Share this photo" disabled={busy === 'share'} onClick={() => void share()}>
        {busy === 'share' ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <Share2 size={20} aria-hidden />}</button>}
    </>}>
    {many && <div ref={thumbs} role="group" aria-label="All photos" className="relative -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6">{shots.map((s, i) => {
      const src = link(s.photo);
      return <button key={s.id} type="button" aria-label={`Go to ${i + 1} of ${shots.length}`} aria-current={i === at || undefined} onClick={() => go(i, Math.abs(i - at) < 3)}
        className={`relative h-14 w-16 shrink-0 overflow-hidden rounded-sm border-2 bg-muted ${i === at ? 'border-primary' : 'border-transparent opacity-70'}`}>{src && <Media name={s.photo} url={src} className="size-full object-cover" />}</button>;
    })}</div>}
    <div className="mt-3 flex min-h-12 items-center gap-3">
      <Face name={shot.is_own ? 'You' : shot.by_name} className="size-10" />
      <div className="min-w-0 flex-1"><p className="font-semibold">{shot.is_own ? 'You' : shot.by_name}</p>
        <p className="text-small text-muted-foreground" aria-live="polite">{day}{many && <span className="sr-only">{day && '. '}{at + 1} of {shots.length}</span>}</p></div>
      {shot.can_remove && <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground" aria-label={`Remove this ${what}`} onClick={() => setAsk('remove')}><Trash2 size={19} aria-hidden /></button>}
      {shot.likes !== null && <button type="button" aria-pressed={shot.liked} aria-label={`Love this ${what}, ${shot.likes}`} onClick={() => void like()}
        className={`inline-flex min-h-11 min-w-14 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 font-bold tabular-nums ${shot.liked ? 'bg-destructive-soft text-destructive-text' : 'bg-muted'}`}><Heart size={20} fill={shot.liked ? 'currentColor' : 'none'} aria-hidden />{shot.likes > 0 && shot.likes}</button>}
    </div>
    {note && <p role={note.bad ? 'alert' : 'status'} className={`mt-2 text-small ${note.bad ? 'text-destructive-text' : 'text-muted-foreground'}`}>{note.text}</p>}
    {onAlbum && <button type="button" className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-left text-small font-semibold text-info" onClick={() => onAlbum(shot)}>Open {shot.title}<ArrowRight size={16} className="shrink-0" aria-hidden /></button>}
    <div className="mt-2"><PostComments key={shot.id} bubbles postId={shot.post_id} photoId={shot.id} label={`Comments on this ${what}`} onCount={counter.get(shot.id)!}
      seenBy={shot.shared ? `${shot.maker === 'You' || (shot.is_own && shot.maker === shot.by_name) ? 'Your' : `${shot.maker}'s`} friends can see comments.` : 'Only the people in this album see comments.'} /></div>

    <Dialog open={ask === 'place'} onOpenChange={(o) => { if (!o && !busy) setAsk(null); }}>
      <DialogContent className="max-w-sm"><DialogHeader><DialogTitle>Where was this?</DialogTitle><DialogDescription>Choose a place from the album.</DialogDescription></DialogHeader>
        <PlaceChoice stops={stops} chosen={shot.place_id} disabled={!!busy} none="Somewhere else" onChoose={(to) => void move(to)} /></DialogContent>
    </Dialog>
    <ConfirmDialog open={ask === 'remove'} onOpenChange={(o) => { if (!o) setAsk(null); }} title={`Remove this ${what}?`} body="It disappears from this album for everyone." confirm={`Remove ${what}`} onConfirm={() => onRemove(shot.id)} />
  </FullPage>;
}

/** The album's places as buttons, and one for none of them. */
export function PlaceChoice({ stops, chosen, disabled, none, onChoose }: { stops: MemoryStop[]; chosen?: string | null; disabled?: boolean; none: string; onChoose: (stop: MemoryStop | null) => void }) {
  return <div className="grid gap-2">{[...stops, null].map((stop) => <button key={stop?.id ?? 'none'} type="button" disabled={disabled} aria-pressed={chosen === undefined ? undefined : chosen === (stop?.id ?? null)} onClick={() => onChoose(stop)}
    className={`flex min-h-12 items-center gap-2 rounded-md border px-4 py-2 text-left font-semibold [overflow-wrap:anywhere] ${chosen !== undefined && chosen === (stop?.id ?? null) ? 'border-primary bg-primary-soft text-primary-text' : 'border-border bg-card'}`}>
    {stop && <MapPin size={17} className="shrink-0 text-primary-text" aria-hidden />}{stop?.name ?? none}</button>)}</div>;
}
