import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { seenBy, type Shot } from '../lib/albums';
import { isVideo } from '../lib/postPhotos';
import type { MemoryStop } from '../lib/supabase';
import { Media, VideoPlayer } from './Media';
import { PostComments } from './PostComments';
import { ShopPicture } from './ShopPicture';
import { DialogDescription, DialogTitle } from './ui/dialog';

/**
 * A shop on the ranking, inside a window: its photos, large, and what mates say about the one on show (founder, 25 Dec 2026).
 * It grows out of the small picture that was tapped.
 */
export function ShopWindow({ stop, shots, link, picture, place, grewFrom, menu, children, onComments }: {
  stop: MemoryStop; /** Its photos; null until they are known. */ shots: Shot[] | null;
  link: (photo: string) => string | null | undefined; /** What it wears in the list. */ picture: string | null;
  /** "Number 2 of 4". */ place: string; grewFrom: DOMRect | null;
  menu?: ReactNode; /** Its letter, for whoever ranks. */ children?: ReactNode;
  onComments: (id: string, count: number) => void;
}) {
  const strip = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null);
  const all = shots ?? [];
  // The one that was tapped: a photo is shown in the list before a video.
  const [id, setId] = useState<string | null>(null);
  const found = all.findIndex((s) => s.id === id), at = found >= 0 ? found : Math.max(0, all.findIndex((s) => !isVideo(s.photo))), shot = all[at];
  const go = (to: number, smooth = true) => {
    const el = strip.current;
    if (!el || !all[to]) return;
    const left = to * el.clientWidth;
    if (typeof el.scrollTo === 'function') el.scrollTo({ left, behavior: smooth && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'smooth' : 'auto' }); else el.scrollLeft = left;
    setId(all[to].id);
  };
  useLayoutEffect(() => { go(at, false); }, [all.length]); // eslint-disable-line react-hooks/exhaustive-deps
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
  useLayoutEffect(() => () => window.clearTimeout(settle.current), []);
  const onScroll = () => {
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => { const el = strip.current, near = el?.clientWidth ? all[Math.round(el.scrollLeft / el.clientWidth)] : undefined; if (near) setId(near.id); }, 90);
  };
  const keys = (e: KeyboardEvent) => { const to = e.key === 'ArrowRight' ? at + 1 : e.key === 'ArrowLeft' ? at - 1 : -1; if (all[to]) { e.preventDefault(); go(to); } };
  // Kept the same for each photo: a new one each time would load the comments again and again.
  const [counters] = useState(() => new Map<string, (n: number) => void>()), tell = useRef(onComments);
  tell.current = onComments;
  if (shot && !counters.has(shot.id)) { const mine = shot.id; counters.set(mine, (n) => tell.current(mine, n)); }

  const many = all.length > 1, what = shot && isVideo(shot.photo) ? 'video' : 'photo';
  return <>
    <div ref={stage} className="relative -mx-5 -mt-5 h-[37dvh] overflow-hidden rounded-t-lg bg-muted sm:-mx-6 sm:-mt-6">
      {!shot ? <ShopPicture url={picture} className="size-full rounded-none" />
        : <div ref={strip} tabIndex={0} role="region" aria-roledescription="carousel" aria-label={many ? `Photos and videos from ${stop.name}. Swipe or use the arrow keys for more.` : `Photo from ${stop.name}`} onScroll={onScroll} onKeyDown={keys}
          className="flex size-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-scrollbar]:hidden">
          {all.map((s, i) => { const src = link(s.photo), alt = `${isVideo(s.photo) ? 'Video' : 'Photo'} ${many ? `${i + 1} of ${all.length} ` : ''}from ${stop.name}`;
            return <div key={s.id} className="relative grid h-full w-full shrink-0 snap-center snap-always place-items-center overflow-hidden" aria-hidden={i !== at || undefined}>
              {Math.abs(i - at) > 2 ? null : !src ? <p className="p-6 text-center text-muted-foreground">This {isVideo(s.photo) ? 'video' : 'photo'} didn't load.</p>
                : isVideo(s.photo) ? (i === at ? <VideoPlayer name={s.photo} url={src} label={alt} className="size-full object-contain" /> : <Media name={s.photo} url={src} className="size-full object-contain" />)
                : <img src={src} alt={alt} className="size-full object-contain" />}</div>; })}</div>}
      {many && <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-card px-2.5 py-1 text-xs font-bold tabular-nums shadow-1" aria-live="polite">{at + 1} of {all.length}</span>}
    </div>
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1"><DialogTitle className="[overflow-wrap:anywhere]">{stop.name}</DialogTitle>
        <DialogDescription aria-live="polite">{[place, shot && `${what} by ${shot.is_own ? 'you' : shot.by_name}`].filter(Boolean).join(' · ')}</DialogDescription></div>{menu}</div>
    {children}
    {shot ? <PostComments key={shot.id} bubbles postId={shot.post_id} photoId={shot.id} label={`Comments on this ${what}`} onCount={counters.get(shot.id)!} seenBy={seenBy(shot)} />
      : shots && <p className="text-small text-muted-foreground">No photo in this album is from here yet. Tag one to comment on it.</p>}
  </>;
}
