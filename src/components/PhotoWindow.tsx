import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Bookmark, Check, Heart, Info, MapPin, MessageCircle, MoreHorizontal, Pencil, Share2, Trash2, X } from 'lucide-react';
import { clock, seenBy, shortDay, type Shot } from '../lib/albums';
import type { NameShop } from '../lib/nameShops';
import { usePhotoActions, type Note } from '../lib/photoActions';
import { isVideo } from '../lib/postPhotos';
import type { MemoryPlace, MemoryStop } from '../lib/supabase';
import { suburbOf } from '../lib/venuePage';
import { ConfirmDialog } from './ConfirmDialog';
import { Media, VideoPlayer } from './Media';
import { PostComments } from './PostComments';
import { ShopPicture } from './ShopPicture';
import { SlideAction, SlideUp } from './SlideUp';
import { VenueLabel } from './VenuePhotoCard';
import { WhichShop } from './WhichShop';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';

/** What came up from the bottom: the comments, everything to do with it, or its shop. */
type Panel = 'talk' | 'more' | 'shop' | null;
type Props = {
  /** To swipe through; none for a shop without photos. */
  shots: Shot[]; start: string | null; /** The shop, when it is one shop's. */ shop?: MemoryStop; picture: string | null;
  link: (photo: string) => string | null | undefined; stops: MemoryStop[]; placeOf: (shot: Shot) => string | null;
  /** Every photo is from the album's one place. */
  only: boolean;
  /** More than one person adds to it, so it says who added this. */
  group: boolean;
  /** It was opened to answer a comment. */
  talk?: boolean;
  /** Where everyone has this shop. */
  rank?: (stop: MemoryStop) => ReactNode; rankError: string; onTakeOff?: (stop: MemoryStop) => (() => void) | undefined;
  onPlace: (stop: MemoryStop) => void; onSave: (stop: MemoryStop) => void; onWrong: (stop: MemoryStop) => void;
  onPatch: (id: string, next: Partial<Shot>) => void; onName: NameShop; notice: Note | null; onRemove: (id: string) => Promise<void>;
  /** The small picture it grows out of. */
  grewFrom: DOMRect | null; onClose: () => void;
};

/**
 * One photo of an album in a square window, with everything about it on the photo (founder, 26 Dec 2026). A tap clears the
 * photo and shows all of it; comments unfold under it and the rest slides up over it, so the window never scrolls.
 */
export function PhotoWindow(props: Props) {
  const [panel, setPanel] = useState<Panel>(props.talk ? 'talk' : null);
  return <Dialog open onOpenChange={(o) => { if (!o) props.onClose(); }}>
    <DialogContent className="photo-window max-w-[min(28rem,calc(100dvh-9rem))] overflow-clip border-0 p-0 sm:p-0" closeClassName="photo-chip mr-2.5 mt-2.5 hover:text-inherit"
      // Back closes what slid up first, then the window.
      onEscapeKeyDown={(e) => { if (panel) { e.preventDefault(); setPanel(null); } }}><Inside {...props} panel={panel} onPanel={setPanel} /></DialogContent></Dialog>;
}

const chip = 'photo-chip pointer-events-auto inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 font-bold tabular-nums';
function Inside({ shots, start, shop, picture, link, stops, placeOf, only, group, rank, rankError, onTakeOff, onPlace, onSave, onWrong, onPatch, onName, notice, onRemove, grewFrom, onClose, panel, onPanel }: Props & { panel: Panel; onPanel: (panel: Panel) => void }) {
  const strip = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null);
  const [id, setId] = useState(start), [ask, setAsk] = useState<'place' | 'remove' | null>(null);
  /** Nothing on the photo, and all of it on show. */
  const [clear, setClear] = useState(false);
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
  const tap = () => { if (panel) onPanel(null); else setClear((was) => !was); };
  const keys = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(); return; }
    const to = e.key === 'ArrowRight' ? at + 1 : e.key === 'ArrowLeft' ? at - 1 : -1; if (shots[to]) { e.preventDefault(); go(to); }
  };
  // Kept the same for each photo: a new one each time would load the comments again and again.
  const [counters] = useState(() => new Map<string, (n: number) => void>()), patch = useRef(onPatch);
  patch.current = onPatch;
  if (shot && !counters.has(shot.id)) { const mine = shot.id; counters.set(mine, (comments) => patch.current(mine, { comments })); }

  const place = shot ? stops.find((s) => s.id === placeOf(shot)) : shop, name = place?.name ?? shot?.place_name ?? null;
  const many = shots.length > 1, film = !!shot && isVideo(shot.photo), what = film ? 'video' : 'photo', url = shot && link(shot.photo);
  const canName = !!shot && shot.can_remove && shot.likes !== null, playing = film && clear;
  const off = place && onTakeOff?.(place), choose = (to: MemoryStop | MemoryPlace | null) => { setAsk(null); setNote(null); void onName(shot!, to); };
  const from = (act: () => void) => () => { onPanel(null); act(); }, about = (stop: MemoryStop) => from(() => { onClose(); onPlace(stop); });
  const change = canName ? from(() => setAsk('place')) : undefined;
  const hasMore = !!shot || !!place, bare = clear || panel === 'more' || panel === 'shop', hidden = `transition-opacity duration-200 motion-reduce:transition-none ${bare ? 'invisible opacity-0' : ''}`;
  const when = shot?.taken_at ? `${shortDay(shot.taken_at)}, ${clock(shot.taken_at)}` : shot?.added_at ? `Added ${shortDay(shot.added_at)}` : '', by = group && shot ? shot.is_own ? 'You' : shot.by_name : '';
  const words = [notice, note, rankError ? { bad: true, text: rankError } : null];
  return <div>
    <div ref={stage} className="photo-stage relative aspect-square overflow-hidden bg-muted text-foreground">
      {!shot ? <ShopPicture url={picture} className="size-full rounded-none" />
        : <div ref={strip} tabIndex={0} role="region" aria-roledescription="carousel" aria-label={many ? 'Photos and videos. Swipe or use the arrow keys for more.' : `Photo of ${shot.title}`} onScroll={onScroll} onKeyDown={keys}
          className="flex size-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-scrollbar]:hidden">
          {shots.map((s, i) => { const src = link(s.photo), moving = isVideo(s.photo), alt = `${moving ? 'Video' : 'Photo'} ${many ? `${i + 1} of ${shots.length} ` : ''}of ${s.title}`, fit = clear ? 'size-full object-contain' : 'size-full object-cover', plays = moving && clear && i === at;
            return <div key={s.id} className="relative grid h-full w-full shrink-0 snap-center snap-always place-items-center overflow-hidden" aria-hidden={i !== at || undefined} onClick={plays ? undefined : tap}>
              {/* Only the ones close by: an album can hold fifty. */}
              {Math.abs(i - at) > 2 ? null : !src ? <p className="p-6 text-center text-muted-foreground">This {moving ? 'video' : 'photo'} didn't load.</p>
                : plays ? <VideoPlayer autoPlay name={s.photo} url={src} label={alt} className={fit} /> : moving ? <><span className="sr-only">{alt}. Tap to play.</span><Media name={s.photo} url={src} className={fit} /></>
                : <img src={src} alt={alt} draggable={false} className={fit} />}</div>; })}</div>}
      <span aria-hidden className={`photo-fades pointer-events-none absolute inset-0 ${hidden}`} />
      {many && <span className={`photo-chip pointer-events-none absolute left-3 top-3 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${hidden}`} aria-live="polite">{at + 1} of {shots.length}</span>}
      {playing && !panel && <button type="button" className={`${chip} absolute left-2.5 top-2.5 z-10`} onClick={() => setClear(false)}><Info size={18} aria-hidden />Details</button>}
      <div className={`photo-info pointer-events-none absolute inset-x-3.5 bottom-3.5 ${hidden}`}>
        {place && rank?.(place)}
        {name ? <button type="button" aria-label={place ? `${name}, about this shop` : name} disabled={!place} className="pointer-events-auto mt-2.5 block min-h-11 max-w-full text-left" onClick={() => onPanel('shop')}><VenueLabel name={name} lines={2} className="venue-label-large" /></button>
          : canName && <button type="button" className={chip} onClick={change}><MapPin size={17} aria-hidden />Add the shop</button>}
        {shot ? <DialogDescription className="mt-1 text-small text-inherit">{[by, when].filter(Boolean).join(' · ')}</DialogDescription>
          : <DialogDescription className="mt-1 text-small text-inherit">No photo in this album is from here yet. Tag one to comment on it.</DialogDescription>}
        {words.map((n, i) => n && <p key={i} role={n.bad ? 'alert' : 'status'} className="photo-chip mt-1.5 w-fit rounded-md px-3 py-1.5 text-small font-semibold">{n.text}</p>)}
        <div className="mt-2.5 flex items-center gap-2">
          {shot && shot.likes !== null && <button type="button" aria-pressed={shot.liked} aria-label={`Love this ${what}, ${shot.likes}`} onClick={() => void like(shot)}
            className={shot.liked ? chip.replace('photo-chip', 'bg-destructive-soft text-destructive-text') : chip}><Heart size={20} fill={shot.liked ? 'currentColor' : 'none'} aria-hidden />{shot.likes > 0 && shot.likes}</button>}
          {shot && <button type="button" className={chip} aria-expanded={panel === 'talk'} aria-label={`Comments, ${shot.comments}`} onClick={() => onPanel(panel === 'talk' ? null : 'talk')}><MessageCircle size={20} aria-hidden />{shot.comments > 0 ? shot.comments : 'Comment'}</button>}
          {hasMore && <button type="button" className={`${chip} ml-auto`} aria-label={`More for this ${shot ? what : 'shop'}`} onClick={() => onPanel('more')}><MoreHorizontal size={21} aria-hidden /></button>}
        </div>
      </div>
      {panel === 'more' && <SlideUp label={shot ? `More for this ${what}` : 'More for this shop'} onClose={() => onPanel(null)}>
        {change && <SlideAction icon={MapPin} onClick={change}>{name ? 'Change the shop' : 'Add the shop'}</SlideAction>}
        {place && <SlideAction icon={Info} onClick={about(place)}>About this shop</SlideAction>}
        {shot && !film && url && !sharing && <SlideAction icon={Share2} onClick={from(() => void share(shot, url))}>Share this photo</SlideAction>}
        {off && <SlideAction icon={X} onClick={from(off)}>Take off my ranking</SlideAction>}
        {place?.can_remove && <SlideAction icon={Pencil} onClick={from(() => { onClose(); onWrong(place); })}>Wrong shop on all its photos</SlideAction>}
        {shot?.can_remove && <SlideAction danger icon={Trash2} onClick={from(() => setAsk('remove'))}>{`Remove this ${what}`}</SlideAction>}
      </SlideUp>}
      {panel === 'shop' && place && <SlideUp label={place.name} onClose={() => onPanel(null)}>
        <div className="mb-2"><VenueLabel name={place.name} lines={2} className="venue-label-large" /><p className="mt-1.5 text-small text-muted-foreground">{suburbOf(place.address) || place.address}</p></div>
        <SlideAction icon={Info} onClick={about(place)}>Open its page</SlideAction>
        {place.is_mine ? <p className="flex min-h-12 items-center gap-3 border-t border-border font-semibold text-success"><Check size={19} aria-hidden />In your venues</p> : <SlideAction icon={Bookmark} onClick={from(() => onSave(place))}>Save to my venues</SlideAction>}
        {change && <SlideAction icon={Pencil} onClick={change}>Wrong shop? Change it</SlideAction>}
      </SlideUp>}
    </div>
    <DialogTitle className="sr-only">{name ?? `A ${what} of ${shot?.title ?? 'this album'}`}</DialogTitle>
    {panel === 'talk' && shot && <SlideUp unfolds label="Comments" onClose={() => onPanel(null)}>
      <PostComments key={shot.id} bubbles postId={shot.post_id} photoId={shot.id} label={`Comments on this ${what}`} onCount={counters.get(shot.id)!} seenBy={seenBy(shot)} /></SlideUp>}
    <WhichShop open={ask === 'place'} stops={stops} chosen={place?.id ?? null} none={only ? undefined : 'No shop'} onChoose={choose} onClose={() => setAsk(null)} />
    <ConfirmDialog open={ask === 'remove'} onOpenChange={(o) => { if (!o) setAsk(null); }} title={`Remove this ${what}?`} body="It disappears from this album for everyone." confirm={`Remove ${what}`} onConfirm={() => onRemove(shot!.id)} />
  </div>;
}
