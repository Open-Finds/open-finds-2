import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Bookmark, Check, Heart, Info, MapPin, MessageCircle, Images, MoreHorizontal, Pencil, Share2, Trash2, UserPlus, X } from 'lucide-react';
import { clock, seenBy, shortDay, type Shot } from '../lib/albums';
import type { NameShop } from '../lib/nameShops';
import { usePhotoActions, type Note } from '../lib/photoActions';
import { isVideo } from '../lib/postPhotos';
import type { MemoryPlace, MemoryStop } from '../lib/supabase';
import { suburbOf } from '../lib/venuePage';
import { ConfirmDialog } from './ConfirmDialog';
import { Face } from './Face';
import { Media, VideoPlayer } from './Media';
import { jobActions, type PhotoJob } from './PhotoJobs';
import { PostComments } from './PostComments';
import { ShopPicture } from './ShopPicture';
import { SlideAction, SlideUp } from './SlideUp';
import { VenueLabel } from './VenuePhotoCard';
import { WhichShop } from './WhichShop';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';

/** What came up from the bottom: the comments, everything to do with it, its shop, or who is in it. */
type Panel = 'talk' | 'more' | 'shop' | 'tag' | null;
const TAGS = 3;
type Props = {
  /** To swipe through; none for a shop without photos. */
  shots: Shot[]; start: string | null; /** The shop, when it is one shop's. */ shop?: MemoryStop; picture: string | null;
  link: (photo: string) => string | null | undefined; stops: MemoryStop[]; placeOf: (shot: Shot) => string | null;
  /** More than one person adds to it, so it says who added this. */
  group: boolean;
  /** Opened on its comments, on who is in it, or on which shop it is from. */
  opens?: 'talk' | 'tag' | 'place';
  /** Moving it to another album, or adding it to one as well. */
  onJob?: (job: PhotoJob, shot: Shot) => void;
  /** Where everyone has this shop. */
  rank?: (stop: MemoryStop) => ReactNode; rankError: string; onTakeOff?: (stop: MemoryStop) => (() => void) | undefined;
  onPlace: (stop: MemoryStop) => void; onSave: (stop: MemoryStop) => void; onWrong: (stop: MemoryStop) => void;
  onPatch: (id: string, next: Partial<Shot>) => void; onName: NameShop; notice: Note | null; onRemove: (id: string) => Promise<void>;
  /** Who is in the album, and which of them are on a photo; `onTag` only for someone in it, with mates to tag. */
  mates?: { people: { id: string; name: string; me: boolean }[]; on: (shot: Shot) => string[]; onTag?: (shot: Shot, person: string, on: boolean) => void; error: string };
  /** From the page with all my photos: to the album this one is in, and my own tag off it. */
  onAlbum?: (shot: Shot) => void; onUntag?: (shot: Shot) => void;
  /** The small picture it grows out of. */
  grewFrom: DOMRect | null; onClose: () => void;
};

/**
 * One photo of an album in a square window, with everything about it on the photo (founder, 26 Dec 2026). A tap clears the
 * photo and shows all of it; comments unfold under it and the rest slides up over it, so the window never scrolls.
 */
export function PhotoWindow(props: Props) {
  const [panel, setPanel] = useState<Panel>(props.opens === 'place' ? null : props.opens ?? null);
  return <Dialog open onOpenChange={(o) => { if (!o) props.onClose(); }}>
    <DialogContent className="photo-window max-w-[min(28rem,calc(100dvh-9rem))] overflow-clip border-0 p-0 sm:p-0" closeClassName="photo-chip size-10 mr-2.5 mt-2.5 hover:text-inherit"
      // Back closes what slid up first, then the window.
      onEscapeKeyDown={(e) => { if (panel) { e.preventDefault(); setPanel(null); } }}><Inside {...props} panel={panel} onPanel={setPanel} /></DialogContent></Dialog>;
}

const chip = 'photo-chip pointer-events-auto relative inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-full px-2.5 font-bold tabular-nums after:absolute after:-inset-0.5';
function Inside({ shots, start, shop, picture, link, stops, placeOf, group, rank, rankError, onTakeOff, onPlace, onSave, onWrong, onPatch, onName, notice, onRemove, mates, onAlbum, onUntag, onJob, opens, grewFrom, onClose, panel, onPanel }: Props & { panel: Panel; onPanel: (panel: Panel) => void }) {
  const strip = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null);
  const [id, setId] = useState(start), [ask, setAsk] = useState<'place' | 'remove' | null>(opens === 'place' ? 'place' : null);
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
  const hasMore = !!shot || !!place, bare = clear || panel === 'more' || panel === 'shop' || panel === 'tag', hidden = `transition-opacity duration-200 motion-reduce:transition-none ${bare ? 'invisible opacity-0' : ''}`;
  const when = shot?.taken_at ? `${shortDay(shot.taken_at)}, ${clock(shot.taken_at)}` : shot?.added_at ? `Added ${shortDay(shot.added_at)}` : '', by = group && shot ? shot.is_own ? 'You' : shot.by_name : '';
  const words = [notice, note, rankError ? { bad: true, text: rankError } : null, mates?.error ? { bad: true, text: mates.error } : null];
  const tagged = shot && mates ? mates.people.filter((p) => mates.on(shot).includes(p.id)) : [], canTag = !!shot && !!mates?.onTag;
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
      {playing && !panel && <button type="button" className={`${chip.replace('relative ', '')} absolute left-2.5 top-2.5 z-10`} onClick={() => setClear(false)}><Info size={18} aria-hidden />Details</button>}
      <div className={`photo-info pointer-events-none absolute inset-x-3.5 bottom-3.5 ${hidden}`}>
        {place && rank?.(place)}
        {(tagged.length > 0 || canTag) && <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {tagged.length > 0 && <ul aria-label="In this photo" className="contents">{tagged.slice(0, tagged.length > TAGS ? TAGS - 1 : TAGS).map((p) => <li key={p.id} className="photo-chip inline-flex h-9 items-center gap-1.5 rounded-full pl-1.5 pr-3 text-small font-semibold"><Face name={p.me ? 'You' : p.name} className="size-6 text-xs" /><span className="max-w-24 truncate">{p.me ? 'You' : p.name.trim().split(/\s+/)[0]}</span></li>)}
            {tagged.length > TAGS && <li className="photo-chip inline-flex h-9 items-center rounded-full px-3 text-small font-semibold">+{tagged.length - TAGS + 1}</li>}</ul>}
          {canTag && <button type="button" aria-label="Tag mates" className="photo-chip pointer-events-auto relative inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-small font-semibold before:absolute before:-inset-1" onClick={() => onPanel('tag')}><UserPlus size={16} aria-hidden />{tagged.length ? 'Tag' : 'Tag mates'}</button>}
        </div>}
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
        {shot && onAlbum && <SlideAction icon={Images} onClick={from(() => { onClose(); onAlbum(shot); })}>{`Open ${shot.title}`}</SlideAction>}
        {canTag && <SlideAction icon={UserPlus} onClick={() => onPanel('tag')}>Tag mates</SlideAction>}
        {shot && onUntag && <SlideAction icon={X} onClick={from(() => onUntag(shot))}>Take my tag off</SlideAction>}
        {change && <SlideAction icon={MapPin} onClick={change}>{name ? 'Change the shop' : 'Add the shop'}</SlideAction>}
        {place && <SlideAction icon={Info} onClick={about(place)}>About this shop</SlideAction>}
        {shot && !film && url && !sharing && <SlideAction icon={Share2} onClick={from(() => void share(shot, url))}>Share this photo</SlideAction>}
        {shot && onJob && jobActions(shot, (job) => onJob(job, shot)).filter((a) => !a.danger).map((a) => <SlideAction key={a.label} icon={a.icon} onClick={from(a.onChoose)}>{a.label}</SlideAction>)}
        {off && <SlideAction icon={X} onClick={from(off)}>Take off my ranking</SlideAction>}
        {place?.can_remove && <SlideAction icon={Pencil} onClick={from(() => { onClose(); onWrong(place); })}>Wrong shop on all its photos</SlideAction>}
        {shot?.can_remove && <SlideAction danger icon={Trash2} onClick={from(() => setAsk('remove'))}>{`Delete this ${what}`}</SlideAction>}
      </SlideUp>}
      {panel === 'tag' && canTag && <SlideUp label="Who is in this photo?" onClose={() => onPanel(null)}>
        <h3 className="look-heading text-subheading">Who is in this photo?</h3>
        <div role="group" aria-label="People in this album" className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-1 pt-3 [scrollbar-width:none]">{mates!.people.map((p) => { const is = tagged.includes(p);
          return <button key={p.id} type="button" aria-pressed={is} onClick={() => mates!.onTag!(shot!, p.id, !is)} className="grid w-16 shrink-0 justify-items-center gap-1.5 text-small font-semibold">
            <span className={`relative rounded-full ${is ? 'ring-[3px] ring-primary ring-offset-2 ring-offset-popover' : ''}`}><Face name={p.me ? 'You' : p.name} className="size-12 text-subheading" />{is && <span className="absolute -bottom-1 -right-1 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground"><Check size={13} strokeWidth={3} aria-hidden /></span>}</span>
            <span className="max-w-full truncate">{p.me ? 'You' : p.name.trim().split(/\s+/)[0]}</span></button>; })}</div>
        {mates!.error && <p role="alert" className="mt-2 text-small text-destructive-text">{mates!.error}</p>}
        <p className="mt-2 text-small text-muted-foreground">Only people in this album. Anyone can take their own tag off.</p></SlideUp>}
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
    <WhichShop open={ask === 'place'} stops={stops} chosen={place?.id ?? null} none="No shop" onChoose={choose} onClose={() => setAsk(null)} />
    <ConfirmDialog open={ask === 'remove'} onOpenChange={(o) => { if (!o) setAsk(null); }} title={`Delete this ${what}?`} body="It disappears from this album for everyone." confirm={`Delete ${what}`} onConfirm={() => onRemove(shot!.id)} />
  </div>;
}
