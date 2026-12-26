import { useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type KeyboardEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { RING_START, stepRing, TICK_MS } from '../lib/progressRing';
import { quokkaArt } from '../lib/looks';
import { climbFrames, HOP_MS, landings, quokkaArrives, quokkaLeaves, restingBox } from '../lib/quokkaClimb';
import { shuffledTips, TAP_ME } from '../lib/tips';
import { cn } from '../lib/utils';
import { useLook } from './ThemeProvider';

/** Mixed tips, one after another, in a new order each time. */
function useNextTip() {
  const left = useRef<string[]>([]);
  const last = useRef<string>();
  return () => {
    if (!left.current.length) left.current = shuffledTips(last.current);
    return last.current = left.current.shift()!;
  };
}

/** What the quokka says: a speech bubble whose tail points at it. */
function SpeechBubble({ tail, className, ...props }: { tail: 'down' | 'right' } & HTMLAttributes<HTMLParagraphElement>) {
  return <p {...props} className={cn('relative rounded-lg border border-input bg-popover px-3 py-2 text-small text-popover-foreground',
    'after:absolute after:size-3 after:rotate-45 after:border-input after:bg-popover',
    tail === 'down' ? 'after:-bottom-[7px] after:left-1/2 after:-ml-1.5 after:border-b after:border-r' : 'after:-right-[7px] after:top-1/2 after:-mt-1.5 after:border-r after:border-t', className)} />;
}

/** The quokka looking through a magnifying glass, swaying as it searches (still when the phone asks for less motion). */
function Searching({ flip, small, picture }: { flip?: boolean; small?: boolean; picture?: RefObject<HTMLImageElement> }) {
  const { look } = useLook();
  return <span aria-hidden className={cn('block', flip && '-scale-x-100')}>
    <img ref={picture} src={quokkaArt(look.id, 'search')} alt="" width="262" height="360" className={cn('quokka-search w-auto', small ? 'h-20' : 'h-28')} />
  </span>;
}

/** A page or a list is loading (founder, 16 Dec: the quokka searches). Small spinners stay inside buttons. */
export function QuokkaLoading({ label = 'Loading…', page = false, leaves = page, className }: {
  label?: string;
  /** Fills the screen. */
  page?: boolean;
  /** Home comes next: its quokka carries on from where this one stood. */
  leaves?: boolean;
  className?: string;
}) {
  const picture = useRef<HTMLImageElement>(null);
  // The app's loading screen: Home's quokka carries on from where this one stood.
  useLayoutEffect(() => {
    const img = picture.current;
    return () => { if (leaves) quokkaLeaves(img); };
  }, [leaves]);
  // It fades in a moment late, so a quick load doesn't flash it.
  return <div role="status" className={cn('quokka-late flex flex-col items-center justify-center gap-3 text-center', page ? 'min-h-screen bg-background' : 'py-8', className)}>
    <Searching small={!page} picture={picture} />
    <p className="text-small text-muted-foreground">{label}</p>
  </div>;
}

/**
 * Home's quokka, standing on the first card (founder, 16 Dec: only one at a time). While Home loads it searches there;
 * coming from the app's loading screen it hops up the cards to get there, and otherwise it pops up from behind the card.
 *
 * Tapping it shows a tip in a speech bubble, which fades by itself (founder, 22 Dec 2026). `intro`: it asks to be tapped
 * first, once each time the app opens. `onTapped` is told, so it can stop asking.
 */
const BUBBLE_MS = 6000;
let introduced = false;
export function PerchedQuokka({ searching, intro = false, onTapped }: { searching: boolean; intro?: boolean; onTapped?: () => void }) {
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

  const [bubble, setBubble] = useState<string>();
  const nextTip = useNextTip();
  const settled = !searching && arrival !== 'climbing';
  useEffect(() => {
    if (!intro || !settled || introduced) return;
    const timer = setTimeout(() => { introduced = true; setBubble(TAP_ME); }, 900);
    return () => clearTimeout(timer);
  }, [intro, settled]);
  useEffect(() => {
    if (!bubble) return;
    const timer = setTimeout(() => setBubble(undefined), BUBBLE_MS);
    return () => clearTimeout(timer);
  }, [bubble]);
  const tap = () => { introduced = true; setBubble(nextTip()); onTapped?.(); };
  const button = settled ? {
    role: 'button', tabIndex: 0, alt: 'Show a tip', onClick: tap,
    onKeyDown: (event: KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); tap(); } },
  } : { alt: '' };
  return <>
    <span role="status" className="contents">
      {bubble && settled && <SpeechBubble key={bubble} tail="right" className="quokka-bubble">{bubble}</SpeechBubble>}
    </span>
    <img ref={perch} src={quokkaArt(look.id, searching ? 'search' : 'wave')} width="262" height="360" {...button}
    className={cn('reference-quokka', settled && 'cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', searching ? 'quokka-search' : arrival === 'pop' && 'quokka-pop', arrival === 'climbing' && 'invisible')} />
  </>;
}

/** The searching quokka with its tips in a speech bubble: they change by themselves, and a tap shows the next one. */
function TalkingQuokka() {
  const nextTip = useNextTip();
  const [said, setSaid] = useState({ text: TAP_ME, tapped: false });
  // Each tip gets its full time, tapped or not.
  useEffect(() => {
    const timer = setTimeout(() => setSaid({ text: nextTip(), tapped: false }), said.text === TAP_ME ? 3000 : 5000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [said]);
  return <>
    {/* A screen reader hears the tips it asked for, not every one that passes. */}
    <SpeechBubble tail="down" aria-live={said.tapped ? 'polite' : 'off'} className="flex min-h-[3.75rem] w-full max-w-xs items-center justify-center text-center">{said.text}</SpeechBubble>
    <button type="button" aria-label="Show another tip" onClick={() => setSaid({ text: nextTip(), tapped: true })}
      className="rounded-md px-3 pt-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Searching small /></button>
  </>;
}

/** AI Save and Quick Find at work: the quokka searches above a bar that fills. How the bar moves: see lib/progressRing. */
export function QuokkaProgress({ value, done = false, onFilled, label = 'AI Save progress', flip, tips = false, className }: {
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
  /** It says tips while people wait (AI Save). */
  tips?: boolean;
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
    {tips ? <TalkingQuokka /> : <Searching small flip={flip} />}
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(shown * 100)}
      className="h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-muted">
      <div className="size-full origin-left rounded-full bg-primary" style={{ transform: `scaleX(${shown})`, transition: `transform ${TICK_MS}ms linear` }} />
    </div>
  </div>;
}
