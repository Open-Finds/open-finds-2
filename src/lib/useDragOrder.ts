import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { HOLD, swallowNextClick } from './useHold';

type Hand = { index: number; grip: boolean; x: number; y: number; fromY: number; scroll: number; tops: number[]; heights: number[]; row: HTMLElement; el: Element; mouse: boolean; on: boolean; moved: boolean; timer?: number };
/** Closer than this to the top or the bottom (where the button and the menu are), the page scrolls. */
const TOP = 110, BOTTOM = 230;

/** Where a row lands: past the middle of each row it has gone over. */
export function landing(tops: number[], heights: number[], index: number, by: number): number {
  const top = tops[index] + by, bottom = top + heights[index];
  let to = index;
  for (let i = index + 1; i < tops.length && bottom > tops[i] + heights[i] / 2; i++) to = i;
  for (let i = index - 1; i >= 0 && top < tops[i] + heights[i] / 2; i--) to = i;
  return to;
}

/** One key taken to another place, the rest in the order they were. */
export function moved<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/**
 * A short list put in order by hand: hold a row and drag it, as everywhere in the app. Hold and let go opens its options,
 * the same as its "…". A finger that moves first is scrolling; a mouse can drag straight away. Spread `row(i)` onto each
 * row of the list; a button with `data-still` keeps to itself. The dots (`data-grip`, with `touch-none`) drag straight away,
 * with no hold, and a tap on them is theirs.
 */
export function useDragOrder(onMove: (from: number, to: number) => void, onHold: (index: number) => void) {
  const hand = useRef<Hand | null>(null);
  const [held, setHeld] = useState<{ index: number; to: number; by: number; size: number } | null>(null);
  const latest = useRef({ onMove, onHold }); latest.current = { onMove, onHold };
  // While dragging, the page underneath stays still. Only a listener that may refuse scrolling can do that.
  const [still] = useState(() => (e: Event) => { if (hand.current?.on && e.cancelable) e.preventDefault(); });
  const lift = useRef(() => {});
  useEffect(() => {
    let frame = 0;
    const by = (h: Hand) => {
      const last = h.tops.length - 1, far = h.y - h.fromY + window.scrollY - h.scroll;
      return Math.max(h.tops[0] - h.tops[h.index], Math.min(h.tops[last] + h.heights[last] - h.tops[h.index] - h.heights[h.index], far));
    };
    const show = (h: Hand) => { const far = by(h); setHeld({ index: h.index, to: landing(h.tops, h.heights, h.index, far), by: far, size: h.heights[h.index] }); };
    const follow = () => {
      const h = hand.current;
      if (!h?.on) return;
      const over = h.y < TOP ? h.y - TOP : h.y > window.innerHeight - BOTTOM ? h.y - window.innerHeight + BOTTOM : 0;
      // Only the way the finger is going: picked up near the bottom, a row does not run off by itself.
      if (h.moved && over && Math.sign(over) === Math.sign(h.y - h.fromY)) { window.scrollBy(0, Math.max(-8, Math.min(8, over / 8))); show(h); }
      frame = requestAnimationFrame(follow);
    };
    lift.current = () => { const h = hand.current; if (!h || h.on) return; h.on = true; h.scroll = window.scrollY; navigator.vibrate?.(12); show(h); frame = requestAnimationFrame(follow); };
    const drop = () => {
      const h = hand.current;
      if (!h) return;
      window.clearTimeout(h.timer); cancelAnimationFrame(frame); h.el.removeEventListener('touchmove', still); hand.current = null;
      if (h.on) setHeld(null);
    };
    const move = (e: globalThis.PointerEvent) => {
      const h = hand.current;
      if (!h) return;
      h.y = e.clientY;
      const far = Math.abs(h.y - h.fromY) > (h.grip ? 4 : 9);
      if (h.on) { if (far) h.moved = true; if (h.moved) show(h); return; }
      // Sideways first is a swipe on the row.
      if (!h.grip && Math.abs(e.clientX - h.x) > 9 && Math.abs(e.clientX - h.x) > Math.abs(h.y - h.fromY)) { drop(); return; }
      if (!far) return;
      if (h.mouse || h.grip) { h.moved = true; lift.current(); } else drop();
    };
    const end = (e: Event) => {
      const h = hand.current;
      if (!h) return;
      const far = by(h), to = landing(h.tops, h.heights, h.index, far);
      drop();
      if (!h.on) return;
      if (e.type !== 'pointerup') return;
      swallowNextClick();
      if (!h.moved) { latest.current.onHold(h.index); return; }
      // It slides from the finger into its place.
      const slot = to > h.index ? h.tops[to] + h.heights[to] - h.heights[h.index] : h.tops[to], left = h.tops[h.index] + far - slot;
      if (to !== h.index) latest.current.onMove(h.index, to);
      if (left && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) h.row.animate?.([{ transform: `translateY(${left}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    return () => { drop(); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); };
  }, [still]);

  const shift = (i: number) => {
    if (!held) return 0;
    if (i === held.index) return held.by;
    if (i > held.index && i <= held.to) return -held.size;
    return i < held.index && i >= held.to ? held.size : 0;
  };
  return {
    held: held?.index ?? null,
    row: (index: number) => ({
      style: held ? { transform: `translateY(${shift(index)}px)`, transition: index === held.index ? 'none' : 'transform 160ms ease-out' } as CSSProperties : undefined,
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        const el = e.target as Element, row = e.currentTarget;
        // A second finger changes nothing.
        if (e.button || hand.current || el.closest('[data-still]')) return;
        const rows = [...(row.parentElement?.children ?? [])] as HTMLElement[], mouse = e.pointerType === 'mouse', grip = !!el.closest('[data-grip]');
        el.addEventListener('touchmove', still, { passive: false });
        hand.current = { index, grip, x: e.clientX, y: e.clientY, fromY: e.clientY, scroll: window.scrollY, tops: rows.map((r) => r.offsetTop), heights: rows.map((r) => r.offsetHeight), row, el, mouse, on: false, moved: false, timer: grip ? undefined : window.setTimeout(() => lift.current(), HOLD) };
      },
      // A phone sends one in the middle of a hold too: the hold itself decides then.
      onContextMenu: (e: MouseEvent<HTMLElement>) => { e.preventDefault(); if (!hand.current && !(e.target as Element).closest('[data-grip]')) onHold(index); },
    }),
  };
}
