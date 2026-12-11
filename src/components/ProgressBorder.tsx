import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { RING_START, stepRing, TICK_MS } from '../lib/progressRing';

/**
 * The AI Save loading ring: an orange line fills the card's border while the menu's painted arrow runs around it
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
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number] | null>(null);
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(([entry]) => setSize([entry.contentRect.width, entry.contentRect.height]));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  return <div ref={box} className="pointer-events-none absolute inset-0 z-20">
    <svg role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="absolute inset-0 size-full">
      <rect x="2" y="2" width="calc(100% - 4px)" height="calc(100% - 4px)" rx="15" pathLength="100" fill="none"
        className="stroke-primary" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${shown * 100} 100`}
        style={{ transition: `stroke-dasharray ${TICK_MS}ms linear` }} />
    </svg>
    {size && <RunningArrow width={size[0]} height={size[1]} />}
  </div>;
}

const LAP_S = 3;
const GAP_PX = 10;
/** Pieces of paint, tail last. Two are the arrowhead. */
const PIECES = 11;

/** The menu's painted arrow, in small torn pieces so it can bend round the window's corners. */
function RunningArrow({ width, height }: { width: number; height: number }) {
  const r = 14;
  const [right, bottom] = [width - 2, height - 2];
  const path = `M${2 + r} 2 H${right - r} A${r} ${r} 0 0 1 ${right} ${2 + r} V${bottom - r} A${r} ${r} 0 0 1 ${right - r} ${bottom} H${2 + r} A${r} ${r} 0 0 1 2 ${bottom - r} V${2 + r} A${r} ${r} 0 0 1 ${2 + r} 2 Z`;
  const around = 2 * (width + height - 8) - (8 - 2 * Math.PI) * r;
  return <div aria-hidden="true" className="running-arrow">
    {Array.from({ length: PIECES }, (_, i) => <span key={i} data-head={i < 2 || undefined} style={{
      offsetPath: `path("${path}")`,
      // Started earlier = further along: the head leads and each piece follows 10px behind.
      animationDelay: `${-LAP_S * (1 - (i * GAP_PX) / around)}s`,
      animationDuration: `${LAP_S}s`,
      backgroundColor: `color-mix(in srgb, hsl(var(--ai)) ${Math.round(100 * (1 - i / (PIECES - 1)))}%, hsl(var(--primary)))`,
    } as CSSProperties} />)}
  </div>;
}
