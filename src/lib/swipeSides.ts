import { useEffect, useRef } from 'react';
import { backArrow, ownsSwipe, sideways } from './swipeBack';

/**
 * A swipe over a page with two sides goes to the one beside it (founder, 27 Dec 2026). A Quick Find card, a photo row, a slider
 * and anything else that moves sideways keeps its own swipe, so on Quick Find only the space around the card changes side.
 * `words`: the page's small words (PageTabs), which do the same with a tap. Not under a window, nor on a page with Back.
 */
export function useSwipeSides(words: { readonly current: HTMLElement | null }, go: (step: 1 | -1) => void) {
  const latest = useRef(go);
  latest.current = go;
  useEffect(() => {
    let from: { x: number; y: number; at: number } | null = null;
    const start = (e: TouchEvent) => {
      const t = e.touches[0], el = words.current;
      from = e.touches.length === 1 && el && !el.closest('[hidden],[aria-hidden="true"],[inert]') && !backArrow() && !ownsSwipe(e.target as Element, false) ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
    };
    const end = (e: TouchEvent) => {
      const was = from, way = was && sideways(was, e.changedTouches[0]);
      from = null;
      if (way) latest.current(way === 'left' ? 1 : -1);
    };
    const stop = () => { from = null; };
    document.addEventListener('touchstart', start, { passive: true }); document.addEventListener('touchend', end, { passive: true }); document.addEventListener('touchcancel', stop, { passive: true });
    return () => { document.removeEventListener('touchstart', start); document.removeEventListener('touchend', end); document.removeEventListener('touchcancel', stop); };
  }, [words]);
}

/** The side that has just come slides in a little, from where it was, under its words. */
export function slideIn(words: HTMLElement | null, from: 1 | -1) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  for (let el = words?.closest('header')?.nextElementSibling; el; el = el.nextElementSibling) {
    // The bell stays where it is.
    if (typeof el.animate !== 'function' || getComputedStyle(el).position === 'fixed') continue;
    el.animate([{ transform: `translateX(${from * 40}px)`, opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' });
  }
}
