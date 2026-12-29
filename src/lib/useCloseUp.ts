import { useLayoutEffect, useRef } from 'react';

const TIME_MS = 220;
/** More than this at once is another list (a filter, a search), not something taken out. */
const MOST = 2;

/**
 * A list closes up smoothly when something is taken out of it, and opens again for Undo, instead of jumping. Put the ref on
 * the list. What is left slides to its new place; it can be tapped all the while. Nothing moves with reduced motion.
 */
export function useCloseUp<T extends HTMLElement>() {
  const list = useRef<T>(null), was = useRef<{ list: T; tops: Map<Element, number> } | null>(null);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) { was.current = null; return; }
    const tops = new Map([...el.children].map((item) => [item, (item as HTMLElement).offsetTop - el.offsetTop]));
    const before = was.current?.list === el ? was.current.tops : null;
    was.current = { list: el, tops };
    if (!before || !before.size || before.size === tops.size || Math.abs(before.size - tops.size) > MOST) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
    for (const [item, top] of tops) {
      const from = before.get(item);
      if (from !== undefined && from !== top) item.animate?.([{ transform: `translateY(${from - top}px)` }, { transform: 'none' }], { duration: TIME_MS, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  });
  return list;
}
