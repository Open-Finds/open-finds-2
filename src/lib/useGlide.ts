import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * Cards glide from where they were to where they are now (founder, 23 Dec: a chosen day's events move to the top and push
 * the rest down). Call the returned function just before the change; cards are matched by `data-glide`, and new ones fade in.
 * Nothing moves when the phone asks for less motion.
 */
export function useGlide(box: RefObject<HTMLElement>): () => void {
  const before = useRef<Map<string, number> | null>(null);
  const cards = () => [...(box.current?.querySelectorAll<HTMLElement>('[data-glide]') ?? [])];
  useLayoutEffect(() => {
    const from = before.current;
    before.current = null;
    if (!from || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    for (const card of cards()) {
      if (!card.animate) return;
      const was = from.get(card.dataset.glide!);
      const move = was === undefined ? 12 : was - card.getBoundingClientRect().top;
      if (move) card.animate([{ transform: `translateY(${move}px)`, opacity: was === undefined ? 0 : 1 }, { transform: 'none', opacity: 1 }],
        { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  });
  return () => { before.current = new Map(cards().map((card) => [card.dataset.glide!, card.getBoundingClientRect().top])); };
}
