import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { ArrowLeft, ArrowRight, Compass, Store } from 'lucide-react';
import { renewPhoto } from '../lib/apiKeys';
import type { SavedVenue } from '../lib/supabase';
import { cn } from '../lib/utils';
import { Cover, PhotoTile } from './HomeTiles';

/** How far a finger goes before letting go counts, and how far the photo can go. */
const FAR = 52, MOST = 92;

/**
 * Home's The Unsaved tile: swipe right to discover more, left to see the venue (founder, 27 Dec 2026: two buttons took too much of it).
 * What is behind the photo says what a swipe will do. The photo shows both by itself, once on every visit to Home and every refresh, also for
 * somebody who has swiped it before (founder, 29 Dec 2026). Never only a swipe: a tap opens the venue, and "Discover" can be tapped too.
 */
export function UnsavedTile({ venue, own, line, still, play = 0, onNoPhoto, onVenue, onDiscover }: { venue: SavedVenue; /** One of their own saves. */ own?: boolean; line: string; /** Its photo is gone and there is no new one. */ onNoPhoto?: () => void; /** While Home is being edited. */ still?: boolean; /** Rises when Home is refreshed: it shows how once more. */ play?: number; onVenue: () => void; onDiscover: () => void }) {
  const box = useRef<HTMLDivElement>(null), front = useRef<HTMLDivElement>(null), from = useRef<{ x: number; y: number } | null>(null), dragged = useRef(false), hint = useRef<Animation | null>(null), touched = useRef(false);
  /** Never past the middle, or the two sides would cover each other. */
  const most = () => Math.min(MOST, (box.current?.clientWidth || MOST * 2) / 2);
  const [x, setX] = useState(0), [held, setHeld] = useState(false);

  /** A new photo, for when the kept one no longer loads. */
  const [again, setAgain] = useState<{ id: string; url: string } | null>(null), now = useRef(venue.id); now.current = venue.id;
  const renewedUrl = again?.id === venue.id ? again.url : null;
  const broken = () => {
    if (renewedUrl) { onNoPhoto?.(); return; }
    void renewPhoto(venue.id, !!own).then((photo) => {
      if (now.current !== venue.id) return;
      if (photo) setAgain({ id: venue.id, url: photo.url }); else onNoPhoto?.();
    });
  };

  useEffect(() => {
    const el = front.current;
    touched.current = false;
    if (still || !box.current || !el?.animate || typeof IntersectionObserver === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let timer = 0;
    const watch = new IntersectionObserver(([seen]) => {
      window.clearTimeout(timer);
      if (!seen.isIntersecting) return;
      timer = window.setTimeout(() => {
        watch.disconnect();
        // They are already swiping it.
        if (touched.current) return;
        const at = (px: number, offset: number) => ({ transform: `translateX(${px}px)`, offset });
        hint.current = el.animate([at(0, 0), at(most(), 0.14), at(most(), 0.4), at(0, 0.52), at(-most(), 0.66), at(-most(), 0.9), at(0, 1)], { duration: 3600, easing: 'ease-in-out' });
      }, 1200);
    }, { threshold: 0.8 });
    watch.observe(box.current);
    return () => { window.clearTimeout(timer); watch.disconnect(); hint.current?.cancel(); };
  }, [still, play]);

  const down = (e: PointerEvent) => { dragged.current = false; from.current = still || e.button ? null : { x: e.clientX, y: e.clientY }; };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!from.current) return;
    const right = e.clientX - from.current.x;
    if (!dragged.current) {
      if (Math.abs(right) < 10 || Math.abs(right) < Math.abs(e.clientY - from.current.y)) return;
      dragged.current = touched.current = true; hint.current?.cancel(); setHeld(true);
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    setX(Math.max(-most(), Math.min(most(), right)));
  };
  const end = (e: PointerEvent, stopped = false) => {
    const was = from.current;
    from.current = null; setHeld(false); setX(0);
    if (!was || !dragged.current || stopped) return;
    const right = e.clientX - was.x;
    if (Math.abs(right) < FAR) return;
    if (right > 0) onDiscover(); else onVenue();
  };
  const behind = 'absolute inset-y-0 grid w-1/2 max-w-[92px] content-center justify-items-center gap-1.5 px-2 text-center text-small font-semibold';
  return <div ref={box} className="relative size-full touch-pan-y select-none overflow-hidden rounded-lg bg-ai-soft" onPointerDown={down} onPointerMove={move} onPointerUp={(e) => end(e)} onPointerCancel={(e) => end(e, true)}
    onDragStart={(e) => e.preventDefault()} onClickCapture={(e) => { if (dragged.current) { dragged.current = false; e.preventDefault(); e.stopPropagation(); } }}>
    <span aria-hidden className={cn(behind, 'left-0 text-ai-soft-foreground')}><Compass size={26} className={cn('transition-transform', x >= FAR && 'scale-125')} />Discover more</span>
    <span aria-hidden className={cn(behind, 'right-0 bg-muted text-foreground')}><Store size={26} className={cn('transition-transform', x <= -FAR && 'scale-125')} />See venue</span>
    <div ref={front} className={cn('relative size-full', !held && 'transition-transform duration-200 ease-out motion-reduce:transition-none')} style={{ transform: x ? `translateX(${x}px)` : undefined }}>
      <PhotoTile className="size-full" title="The Unsaved" name={venue.name} label={`The Unsaved. Open ${venue.name}`} lines={[line]} lifted icon={<Compass size={44} strokeWidth={1.5} />} onClick={onVenue}
        action={<><span aria-hidden className="album-line pointer-events-none absolute bottom-1.5 left-2.5 flex items-center gap-1 text-small font-semibold"><ArrowLeft size={15} />Venue</span>
          <button type="button" aria-label="Discover more" onClick={onDiscover} className="album-line absolute bottom-0 right-0 flex h-11 items-end gap-1 rounded-lg pb-1.5 pl-4 pr-2.5 text-small font-semibold"><span>Discover</span><ArrowRight size={15} className="mb-0.5" aria-hidden /></button></>}><Cover url={renewedUrl ?? venue.photo_url} onBroken={broken} /></PhotoTile>
    </div>
  </div>;
}
