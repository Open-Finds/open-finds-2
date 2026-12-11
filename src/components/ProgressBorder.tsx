import { useEffect, useRef, useState } from 'react';
import { drawDot, windowRoute } from '../lib/edgeTrail';
import { EdgeCanvas, type Moment } from './EdgeCanvas';
import { RING_START, stepRing, TICK_MS } from '../lib/progressRing';

/**
 * The AI Save loading ring: an orange line fills the card's border while two purple dots, opposite each other, run around it
 * (hidden when the phone asks for reduced motion). How the line moves: see lib/progressRing.
 */
export function ProgressBorder({ value, done = false, onFilled, label = 'AI Save progress' }: {
  /** Real progress, 0 to 1: it only changes the line's speed. */
  value: number;
  /** The result is in: the line finishes the ring. */
  done?: boolean;
  /** Called once the line has gone all the way round. */
  onFilled?: () => void;
  /** What a screen reader calls it. */
  label?: string;
}) {
  const [shown, setShown] = useState(0);
  const latest = useRef({ value, done, onFilled });
  latest.current = { value, done, onFilled };

  useEffect(() => {
    // A timer, not requestAnimationFrame: the share pop-up over another app may never get animation frames,
    // and the line must still move there. The CSS transition below smooths between ticks.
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

  const percent = Math.round(shown * 100);
  return <div className="pointer-events-none absolute inset-0 z-20">
    <svg role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="absolute inset-0 size-full">
      <rect x="2" y="2" width="calc(100% - 4px)" height="calc(100% - 4px)" rx="15" pathLength="100" fill="none"
        className="stroke-primary" strokeWidth={LINE_PX} strokeLinecap="round" strokeDasharray={`${shown * 100} 100`}
        style={{ transition: `stroke-dasharray ${TICK_MS}ms linear` }} />
    </svg>
    {/* Wider than the window, so the dots aren't cut off. */}
    <EdgeCanvas moment={roundTheWindow} className="-left-2 -top-2 h-[calc(100%+1rem)] w-[calc(100%+1rem)] max-w-none" />
  </div>;
}

const LAP_S = 3;
const LINE_PX = 3;

/** The two purple dots and their small trails, round and round on the orange line. */
const roundTheWindow: Moment = (ctx, seconds, width, height, colour) => {
  const inset = 8 + 2;
  const route = windowRoute(inset, inset, width - 2 * inset, height - 2 * inset, 15);
  for (const start of [0, 0.5]) drawDot(ctx, route, (seconds / LAP_S + start) * route.length, colour('--ai'), LINE_PX);
  return true;
};
