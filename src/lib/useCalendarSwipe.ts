import { useEffect, useRef, type RefObject } from 'react';

/** How far a finger goes before it means something, and how far before it does it. */
const START = 10, ACROSS = 48, UP_DOWN = 32;

/**
 * Swipes on Plans' calendar (founder, 30 Dec 2026): sideways for the month or week beside it, up to fold it to one week, down to
 * open it again. Up and down belong to the page once it has been scrolled, so a finger on the calendar never gets stuck there;
 * on the handle (`data-fold`) they always fold. Only a shortcut: the arrows, the month's name and the handle do the same with a tap.
 * The box needs `touch-pan-y`, which keeps the phone's own sideways moves and the swipe to go back off it.
 */
export function useCalendarSwipe(box: RefObject<HTMLElement>, sheet: RefObject<HTMLElement>, now: { open: boolean; go: (step: 1 | -1) => void; fold: () => void }) {
  const latest = useRef(now);
  latest.current = now;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let from: { x: number; y: number; handle: boolean } | null = null, way: 'side' | 'fold' | null = null;
    const slide = (x: number | null) => { if (sheet.current) sheet.current.style.transform = x === null ? '' : `translateX(${x}px)`; };
    const stop = () => { from = null; way = null; slide(null); };
    const start = (e: TouchEvent) => {
      stop();
      const t = e.touches[0];
      if (e.touches.length === 1) from = { x: t.clientX, y: t.clientY, handle: !!(e.target as Element).closest('[data-fold]') };
    };
    const move = (e: TouchEvent) => {
      if (!from) return;
      if (e.touches.length > 1) { stop(); return; }
      const x = e.touches[0].clientX - from.x, y = e.touches[0].clientY - from.y, { open } = latest.current;
      if (!way) {
        if (Math.hypot(x, y) < START) return;
        const folds = (open ? y < 0 : y > 0) && (from.handle || window.scrollY <= (open ? START : 0));
        way = Math.abs(x) > Math.abs(y) ? 'side' : folds ? 'fold' : null;
        // The page is already moving, or should.
        if (!way || !e.cancelable) { stop(); return; }
      }
      // Neither the page nor pulling down to reload moves with it.
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      if (way === 'side') slide(x * 0.6);
    };
    const end = (e: TouchEvent) => {
      const was = from, which = way, t = e.changedTouches[0];
      stop();
      if (!was || !which || !t) return;
      const x = t.clientX - was.x, y = t.clientY - was.y;
      if (which === 'side' && Math.abs(x) >= ACROSS) latest.current.go(x < 0 ? 1 : -1);
      if (which === 'fold' && (latest.current.open ? -y : y) >= UP_DOWN) latest.current.fold();
    };
    el.addEventListener('touchstart', start, { passive: true }); el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end, { passive: true }); el.addEventListener('touchcancel', stop, { passive: true });
    return () => { el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', stop); };
  }, [box, sheet]);
}
