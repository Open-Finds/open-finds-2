import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../lib/utils';

/**
 * A few cards in one tile, swiped one at a time (founder, 26 Dec 2026). People often miss the dots, so there is an arrow too;
 * on the last card it goes back to the first. Nothing moves by itself. One card is just the card.
 */
export function SwipeTile({ label, next, className, children }: {
  /** What a screen reader calls the row. */ label: string; /** The arrow: "Next plan". */ next: string; className?: string;
  /** `at`: the card on show. */ children: ((at: number) => ReactNode)[];
}) {
  const strip = useRef<HTMLDivElement>(null), settle = useRef<number>(), [chosen, setChosen] = useState(0);
  const count = children.length, at = Math.min(chosen, count - 1), last = at === count - 1;
  useEffect(() => () => window.clearTimeout(settle.current), []);
  const go = (to: number) => {
    const el = strip.current, left = to * (el?.clientWidth ?? 0);
    if (typeof el?.scrollTo === 'function') el.scrollTo({ left, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'auto' : 'smooth' });
    setChosen(to);
  };
  // Once it stops moving, so the dots do not flicker past the cards in between.
  const onScroll = () => {
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => { const el = strip.current; if (el?.clientWidth) setChosen(Math.round(el.scrollLeft / el.clientWidth)); }, 90);
  };
  const keys = (e: KeyboardEvent) => {
    const to = e.key === 'ArrowRight' ? at + 1 : e.key === 'ArrowLeft' ? at - 1 : -1;
    if (to >= 0 && to < count) { e.preventDefault(); go(to); }
  };
  if (count < 2) return <div className={cn('grid min-w-0', className)}>{children[0]?.(0)}</div>;
  const Arrow = last ? ChevronLeft : ChevronRight;
  return <div role="group" aria-roledescription="carousel" aria-label={label} onKeyDown={keys} className={cn('relative min-w-0', className)}>
    <div ref={strip} onScroll={onScroll} className="flex size-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-lg [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {children.map((card, i) => <div key={i} className="grid h-full w-full shrink-0 snap-center snap-always" {...(i === at ? {} : { inert: '', 'aria-hidden': true })}>{card(at)}</div>)}
    </div>
    <button type="button" aria-label={last ? 'Back to the first' : next} onClick={() => go(last ? 0 : at + 1)} className="photo-round photo-chip absolute right-2 top-1/2 -mt-6"><Arrow size={20} strokeWidth={2.4} aria-hidden /></button>
    <span className="sr-only" aria-live="polite">{at + 1} of {count}</span>
    <span aria-hidden className="swipe-dots">{children.map((_, i) => <i key={i} data-on={i === at || undefined} />)}</span>
  </div>;
}
