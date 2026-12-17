import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { RING_START, stepRing, TICK_MS } from '../lib/progressRing';
import { quokkaArt } from '../lib/looks';
import { climbFrames, HOP_MS, landings, quokkaArrives, quokkaLeaves, restingBox } from '../lib/quokkaClimb';
import { cn } from '../lib/utils';
import { useLook } from './ThemeProvider';

/** The quokka looking through a magnifying glass, swaying as it searches (still when the phone asks for less motion). */
function Searching({ flip, small, picture }: { flip?: boolean; small?: boolean; picture?: RefObject<HTMLImageElement> }) {
  const { look } = useLook();
  return <span aria-hidden className={cn('block', flip && '-scale-x-100')}>
    <img ref={picture} src={quokkaArt(look.id, 'search')} alt="" width="262" height="360" className={cn('quokka-search w-auto', small ? 'h-20' : 'h-28')} />
  </span>;
}

/** A page or a list is loading (founder, 16 Dec: the quokka searches). Small spinners stay inside buttons. */
export function QuokkaLoading({ label = 'Loading…', page = false, className }: {
  label?: string;
  /** Fills the screen. */
  page?: boolean;
  className?: string;
}) {
  const picture = useRef<HTMLImageElement>(null);
  // The app's loading screen: Home's quokka carries on from where this one stood.
  useLayoutEffect(() => {
    const img = picture.current;
    return () => { if (page) quokkaLeaves(img); };
  }, [page]);
  // It fades in a moment late, so a quick load doesn't flash it.
  return <div role="status" className={cn('quokka-late flex flex-col items-center justify-center gap-3 text-center', page ? 'min-h-screen bg-background' : 'py-8', className)}>
    <Searching small={!page} picture={picture} />
    <p className="text-small text-muted-foreground">{label}</p>
  </div>;
}

/**
 * Home's quokka, standing on the first card (founder, 16 Dec: only one at a time). While Home loads it searches there;
 * coming from the app's loading screen it hops up the cards to get there, and otherwise it pops up from behind the card.
 */
export function PerchedQuokka({ searching }: { searching: boolean }) {
  const { look } = useLook();
  const perch = useRef<HTMLImageElement>(null);
  const [arrival, setArrival] = useState<'climbing' | 'landed' | 'pop'>('pop');
  useLayoutEffect(() => {
    const img = perch.current;
    const from = quokkaArrives();
    if (!img || !from) return;
    setArrival('landed');
    if (!img.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const box = restingBox(img);
    if (!box.height) return;
    const to = { x: box.x + box.width / 2, y: box.y + box.height };
    const edges = [...(img.closest('main')?.querySelectorAll<HTMLElement>('.reference-panel') ?? [])].map(card => restingBox(card).y);
    const stops = landings(from, to, edges);
    // A stand-in on the page itself makes the trip, because the page fades and slides in around it.
    const climber = img.cloneNode() as HTMLImageElement;
    climber.className = 'quokka-climber';
    climber.src = quokkaArt(look.id, 'search');
    Object.assign(climber.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px` });
    document.body.append(climber);
    const trip = climber.animate(climbFrames(from, stops, box.height), { duration: HOP_MS * stops.length, fill: 'both' });
    setArrival('climbing');
    // Shown in its place before the stand-in goes, so there is no blank moment between them.
    trip.onfinish = () => { flushSync(() => setArrival('landed')); climber.remove(); };
    return () => { trip.cancel(); climber.remove(); };
    // Once, as Home appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <img ref={perch} src={quokkaArt(look.id, searching ? 'search' : 'wave')} alt="" width="262" height="360"
    className={cn('reference-quokka', searching ? 'quokka-search' : arrival === 'pop' && 'quokka-pop', arrival === 'climbing' && 'invisible')} />;
}

/** AI Save and Quick Find at work: the quokka searches above a bar that fills. How the bar moves: see lib/progressRing. */
export function QuokkaProgress({ value, done = false, onFilled, label = 'AI Save progress', flip, className }: {
  /** Real progress, 0 to 1: it only changes the bar's speed. */
  value: number;
  /** The result is in: the bar fills the rest of the way. */
  done?: boolean;
  /** Called once the bar is full. */
  onFilled?: () => void;
  /** What a screen reader calls it. */
  label?: string;
  /** Faces the other way. */
  flip?: boolean;
  className?: string;
}) {
  const [shown, setShown] = useState(0);
  const latest = useRef({ value, done, onFilled });
  latest.current = { value, done, onFilled };

  useEffect(() => {
    // A timer, not requestAnimationFrame: the share pop-up over another app may never get animation frames,
    // and the bar must still move there. The CSS transition below smooths between ticks.
    let last = performance.now();
    let state = RING_START;
    const timer = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
      last = now;
      state = stepRing(state, latest.current.value, latest.current.done, dt);
      setShown(state.shown);
      if (state.shown >= 1) {
        clearInterval(timer);
        latest.current.onFilled?.();
      }
    }, TICK_MS);
    return () => clearInterval(timer);
  }, []);

  return <div className={cn('flex flex-col items-center gap-2', className)}>
    <Searching small flip={flip} />
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(shown * 100)}
      className="h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-muted">
      <div className="size-full origin-left rounded-full bg-primary" style={{ transform: `scaleX(${shown})`, transition: `transform ${TICK_MS}ms linear` }} />
    </div>
  </div>;
}
