import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Heart, Info, MapPin, Pencil, Share2, Trash2, X } from 'lucide-react';
import { clock, seenBy, shortDay, type Shot } from '../lib/albums';
import type { NameShop } from '../lib/nameShops';
import { usePhotoActions, type Note } from '../lib/photoActions';
import { isVideo } from '../lib/postPhotos';
import type { MemoryPlace, MemoryStop } from '../lib/supabase';
import { ConfirmDialog } from './ConfirmDialog';
import { Face } from './Face';
import { Media, VideoPlayer } from './Media';
import { MoreMenu } from './MoreMenu';
import { PostComments } from './PostComments';
import { ShopPicture } from './ShopPicture';
import { WhichShop } from './WhichShop';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';

type Props = {
  /** To swipe through; none for a shop without photos. */
  shots: Shot[]; start: string | null; /** The shop, when it is one shop's. */ shop?: MemoryStop; picture: string | null;
  link: (photo: string) => string | null | undefined; stops: MemoryStop[]; placeOf: (shot: Shot) => string | null;
  /** Every photo is from the album's one place. */
  only: boolean;
  /** More than one person adds to it, so it says who added this. */
  group: boolean;
  /** Where everyone has this shop, and my own spot to change. */
  rank?: (stop: MemoryStop) => ReactNode; onTakeOff?: (stop: MemoryStop) => (() => void) | undefined;
  onPlace: (stop: MemoryStop) => void; onWrong: (stop: MemoryStop) => void;
  onPatch: (id: string, next: Partial<Shot>) => void; onName: NameShop; notice: Note | null; onRemove: (id: string) => Promise<void>;
  /** The small picture it grows out of. */
  grewFrom: DOMRect | null; onClose: () => void;
};

/** One photo of an album in a window: large, with its shop, the ranking and what mates say (founder, 25 Dec 2026). */
export function PhotoWindow(props: Props) {
  return <Dialog open onOpenChange={(o) => { if (!o) props.onClose(); }}><DialogContent className="overflow-x-clip"><Inside {...props} /></DialogContent></Dialog>;
}

function Inside({ shots, start, shop, picture, link, stops, placeOf, only, group, rank, onTakeOff, onPlace, onWrong, onPatch, onName, notice, onRemove, grewFrom, onClose }: Props) {
  const strip = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null);
  const [id, setId] = useState(start), [ask, setAsk] = useState<'place' | 'remove' | null>(null);
  const { like, share, sharing, note, setNote } = usePhotoActions(onPatch);
  /** Where it was in the row, for when it is removed. */
  const last = useRef(0), found = shots.findIndex((s) => s.id === id), at = found >= 0 ? found : Math.max(0, Math.min(last.current, shots.length - 1)), shot = shots[at] as Shot | undefined;
  last.current = at;
  const go = (to: number, smooth = true) => {
    const el = strip.current;
    if (!el || !shots[to]) return;
    const left = to * el.clientWidth;
    if (typeof el.scrollTo === 'function') el.scrollTo({ left, behavior: smooth && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'smooth' : 'auto' }); else el.scrollLeft = left;
    setId(shots[to].id); setNote(null);
  };
  useLayoutEffect(() => { go(at, false); }, [shots.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // Its last photo was removed.
  const gone = !shot && !!start;
  useEffect(() => { if (gone) onClose(); }, [gone]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const box = stage.current?.closest<HTMLElement>('[role="dialog"]'), big = stage.current;
    if (!box?.animate || !big || !grewFrom?.width || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
    const now = box.getBoundingClientRect(), scale = grewFrom.width / box.offsetWidth;
    // The photo's middle starts on the middle of the small picture.
    const x = grewFrom.left + grewFrom.width / 2 - (now.left + now.width / 2), y = grewFrom.top + grewFrom.height / 2 - (now.top + big.offsetHeight / 2);
    const origin = `50% ${big.offsetHeight / 2}px`;
    box.animate([{ transformOrigin: origin, transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: .6 }, { transformOrigin: origin, transform: 'none', opacity: 1 }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const settle = useRef<number>();
  useEffect(() => () => window.clearTimeout(settle.current), []);
  // Once it stops moving: on the way to a photo far along, the ones it passes are not looked at.
  const onScroll = () => {
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => { const el = strip.current, near = el?.clientWidth ? shots[Math.round(el.scrollLeft / el.clientWidth)] : undefined; if (near) setId((was) => { if (was !== near.id) setNote(null); return near.id; }); }, 90);
  };
  const keys = (e: KeyboardEvent) => { const to = e.key === 'ArrowRight' ? at + 1 : e.key === 'ArrowLeft' ? at - 1 : -1; if (shots[to]) { e.preventDefault(); go(to); } };
  // Kept the same for each photo: a new one each time would load the comments again and again.
  const [counters] = useState(() => new Map<string, (n: number) => void>()), patch = useRef(onPatch);
  patch.current = onPatch;
  if (shot && !counters.has(shot.id)) { const mine = shot.id; counters.set(mine, (comments) => patch.current(mine, { comments })); }

  const place = shot ? stops.find((s) => s.id === placeOf(shot)) : shop, name = place?.name ?? shot?.place_name ?? null;
  const many = shots.length > 1, what = shot && isVideo(shot.photo) ? 'video' : 'photo', url = shot && link(shot.photo);
  const canName = !!shot && shot.can_remove && shot.likes !== null;
  /** The others from the same shop. */
  const same = place ? shots.filter((s) => placeOf(s) === place.id) : [];
  const off = place && onTakeOff?.(place), choose = (to: MemoryStop | MemoryPlace | null) => { setAsk(null); setNote(null); void onName(shot!, to); };
  const row = 'flex min-h-12 w-full items-center gap-2.5 rounded-md bg-info-soft px-3.5 text-left font-semibold', words = <><MapPin size={18} className="shrink-0 text-info" aria-hidden /><span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{name ?? 'Which shop is this?'}</span></>;
  return <>
    <div ref={stage} className="relative -mx-5 -mt-5 h-[40dvh] overflow-hidden rounded-t-lg bg-muted sm:-mx-6 sm:-mt-6">
      {!shot ? <ShopPicture url={picture} className="size-full rounded-none" />
        : <div ref={strip} tabIndex={0} role="region" aria-roledescription="carousel" aria-label={many ? 'Photos and videos. Swipe or use the arrow keys for more.' : `Photo of ${shot.title}`} onScroll={onScroll} onKeyDown={keys}
          className="flex size-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-scrollbar]:hidden">
          {shots.map((s, i) => { const src = link(s.photo), alt = `${isVideo(s.photo) ? 'Video' : 'Photo'} ${many ? `${i + 1} of ${shots.length} ` : ''}of ${s.title}`;
            return <div key={s.id} className="relative grid h-full w-full shrink-0 snap-center snap-always place-items-center overflow-hidden" aria-hidden={i !== at || undefined}>
              {/* Only the ones close by: an album can hold fifty. */}
              {Math.abs(i - at) > 2 ? null : !src ? <p className="p-6 text-center text-muted-foreground">This {isVideo(s.photo) ? 'video' : 'photo'} didn't load.</p>
                : isVideo(s.photo) ? (i === at ? <VideoPlayer name={s.photo} url={src} label={alt} className="size-full object-contain" /> : <Media name={s.photo} url={src} className="size-full object-contain" />)
                : <img src={src} alt={alt} className="size-full object-contain" />}</div>; })}</div>}
      {many && <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-card px-2.5 py-1 text-xs font-bold tabular-nums shadow-1" aria-live="polite">{at + 1} of {shots.length}</span>}
    </div>
    <DialogTitle className="sr-only">{name ?? `A ${what} of ${shot?.title ?? 'this album'}`}</DialogTitle>
    {shot && <div className="-mt-1 flex items-center gap-2">
      {group && <Face name={shot.is_own ? 'You' : shot.by_name} className="size-9" />}
      <DialogDescription className="min-w-0 flex-1 leading-tight">{group && <span className="block font-semibold text-foreground">Added by {shot.is_own ? 'you' : shot.by_name}</span>}{shot.taken_at ? `${shortDay(shot.taken_at)}, ${clock(shot.taken_at)}` : shot.added_at ? `Added ${shortDay(shot.added_at)}` : ''}</DialogDescription>
      {shot.likes !== null && <button type="button" aria-pressed={shot.liked} aria-label={`Love this ${what}, ${shot.likes}`} onClick={() => void like(shot)}
        className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full px-3 font-bold tabular-nums ${shot.liked ? 'bg-destructive-soft text-destructive-text' : 'bg-muted'}`}><Heart size={19} fill={shot.liked ? 'currentColor' : 'none'} aria-hidden />{shot.likes > 0 && shot.likes}</button>}
      <MoreMenu className="bg-muted" label={`More for this ${what}`} title={name ?? shot.title} about={group ? `Added by ${shot.is_own ? 'you' : shot.by_name}.` : `In ${shot.title}.`} actions={[
        ...(place ? [{ label: 'About this shop', icon: Info, onChoose: () => { onClose(); onPlace(place); } }] : []),
        ...(what === 'photo' && url && !sharing ? [{ label: 'Share this photo', icon: Share2, onChoose: () => void share(shot, url) }] : []),
        ...(off ? [{ label: 'Take off my ranking', icon: X, onChoose: off }] : []),
        ...(place?.can_remove ? [{ label: 'Wrong shop on all its photos', icon: Pencil, onChoose: () => { onClose(); onWrong(place); } }] : []),
        ...(shot.can_remove ? [{ label: `Remove this ${what}`, icon: Trash2, danger: true, onChoose: () => setAsk('remove') }] : [])]} /></div>}
    {same.length > 1 && <div role="group" aria-label={`More from ${name}`} className="-mx-5 flex gap-2 overflow-x-auto px-5 py-1 [scrollbar-width:none] sm:-mx-6 sm:px-6">{same.map((s, i) => { const src = link(s.photo);
      return <button key={s.id} type="button" aria-label={`${isVideo(s.photo) ? 'Video' : 'Photo'} ${i + 1} from ${name}`} aria-current={s.id === shot?.id || undefined} onClick={() => { const to = shots.indexOf(s); go(to, Math.abs(to - at) < 3); }}
        className={`size-14 shrink-0 overflow-hidden rounded-sm border-2 bg-muted ${s.id === shot?.id ? 'border-primary' : 'border-transparent opacity-70'}`}>{src && <Media name={s.photo} url={src} className="size-full object-cover" />}</button>; })}</div>}
    {canName ? <button type="button" className={row} aria-label={name ? `${name}. Change the shop` : 'Add the shop'} onClick={() => setAsk('place')}>{words}<span className="shrink-0 text-small text-info">{name ? 'Change' : 'Add'}</span></button>
      : name && (place ? <button type="button" className={row} aria-label={`About ${name}`} onClick={() => { onClose(); onPlace(place); }}>{words}</button> : <p className={row}>{words}</p>)}
    {[notice, note].map((n, i) => n && <p key={i} role={n.bad ? 'alert' : 'status'} className={`text-small ${n.bad ? 'text-destructive-text' : 'text-muted-foreground'}`}>{n.text}</p>)}
    {place && rank?.(place)}
    {shot ? <PostComments key={shot.id} bubbles postId={shot.post_id} photoId={shot.id} label={`Comments on this ${what}`} onCount={counters.get(shot.id)!} seenBy={seenBy(shot)} />
      : <p className="text-small text-muted-foreground">No photo in this album is from here yet. Tag one to comment on it.</p>}
    <WhichShop open={ask === 'place'} stops={stops} chosen={place?.id ?? null} none={only ? undefined : 'No shop'} onChoose={choose} onClose={() => setAsk(null)} />
    <ConfirmDialog open={ask === 'remove'} onOpenChange={(o) => { if (!o) setAsk(null); }} title={`Remove this ${what}?`} body="It disappears from this album for everyone." confirm={`Remove ${what}`} onConfirm={() => onRemove(shot!.id)} />
  </>;
}
