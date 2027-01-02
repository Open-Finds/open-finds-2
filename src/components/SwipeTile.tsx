import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '../lib/utils';

/**
 * A few cards in one tile, swiped one at a time (founder, 26 Dec 2026). The dots are the only sign of more, and they move with
 * the finger. The button for the next card shows only for a keyboard or a screen reader. Nothing moves by itself. One card is just the card.
 */
export function SwipeTile({ label, next, className, children }: {
  /** What a screen reader calls the row. */ label: string; /** For a screen reader: "Next plan". */ next: string; className?: string;
  /** `at`: the card on show. */ children: ((at: number) => ReactNode)[];
}) {
  const strip = useRef<HTMLDivElement>(null), dots = useRef<HTMLSpanElement>(null), settle = useRef<number>(), [chosen, setChosen] = useState(0);
  const count = children.length, at = Math.min(chosen, count - 1), last = at === count - 1;
  useEffect(() => () => window.clearTimeout(settle.current), []);
  const go = (to: number) => {
    const el = strip.current, left = to * (el?.clientWidth ?? 0);
    if (typeof el?.scrollTo === 'function') el.scrollTo({ left, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'auto' : 'smooth' });
    setChosen(to);
  };
  /** How much each dot is the orange one, 0 to 1, from where the cards are right now. */
  const paint = () => {
    const el = strip.current, where = el?.clientWidth ? el.scrollLeft / el.clientWidth : at;
    [...dots.current?.children ?? []].forEach((dot, i) => (dot as HTMLElement).style.setProperty('--on', String(Math.max(0, 1 - Math.abs(i - where)))));
  };
  useLayoutEffect(paint);
  // Which card can be tapped changes once it stops moving.
  const onScroll = () => {
    paint();
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => { const el = strip.current; if (el?.clientWidth) setChosen(Math.round(el.scrollLeft / el.clientWidth)); }, 90);
  };
  const keys = (e: KeyboardEvent) => {
    const to = e.key === 'ArrowRight' ? at + 1 : e.key === 'ArrowLeft' ? at - 1 : -1;
    if (to >= 0 && to < count) { e.preventDefault(); go(to); }
  };
  if (count < 2) return <div className={cn('grid min-w-0', className)}>{children[0]?.(0)}</div>;
  return <div role="group" aria-roledescription="carousel" aria-label={label} onKeyDown={keys} className={cn('relative min-w-0', className)}>
    <div ref={strip} onScroll={onScroll} className="flex size-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-lg [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {children.map((card, i) => <div key={i} className="grid h-full w-full shrink-0 snap-center snap-always" {...(i === at ? {} : { inert: '', 'aria-hidden': true })}>{card(at)}</div>)}
    </div>
    <button type="button" onClick={() => go(last ? 0 : at + 1)} className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:right-2 focus-visible:top-2 focus-visible:z-10 focus-visible:rounded-full focus-visible:bg-card focus-visible:px-3 focus-visible:py-2 focus-visible:text-small focus-visible:text-foreground">{last ? 'Back to the first' : next}</button>
    <span className="sr-only" aria-live="polite">{at + 1} of {count}</span>
    <span ref={dots} aria-hidden className="swipe-dots">{children.map((_, i) => <i key={i} />)}</span>
  </div>;
}
