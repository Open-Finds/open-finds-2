/**
 * Swiping right does what the Back arrow on screen does (founder, 26 Dec 2026), so it asks before losing
 * anything and goes one step, not one page. Where there is no arrow, such as on the menu's own pages, it does nothing.
 * It can start anywhere, like an iPhone since iOS 26: the very edge was hard to reach (founder, 26 Dec 2026). Photos, plans,
 * Quick Find cards and anything else that moves sideways or is dragged keep their own swipes. Phones that go back with a
 * swipe of their own take the touch first (touchcancel), so it never goes back twice.
 */
const EDGE = 40, FAR = 80, QUICK = 500;

/** The arrow of the page on top: the ones under a window are hidden from screen readers. */
export const backArrow = () => [...document.querySelectorAll<HTMLButtonElement>('button[aria-label="Back"]')].filter((b) => !b.disabled && !b.closest('[aria-hidden="true"],[inert]')).pop();

/** Something under the finger that moves sideways itself. */
export function ownsSwipe(from: Element | null, edge: boolean): boolean {
  for (let el = from; el && el !== document.body; el = el.parentElement) {
    if (el.matches('input, textarea, select, [contenteditable="true"], .touch-none, .touch-pan-y')) return true;
    if (el.scrollLeft > 0) return true;
    // On its first card a photo row can't go further right, so there the edge still goes back; from the middle it stays put.
    if (!edge && el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
}

/** Which way a finger went, when it was quick, far enough and more sideways than up or down. */
export function sideways(from: { x: number; y: number; at: number }, to?: { clientX: number; clientY: number }): 'left' | 'right' | null {
  if (!to || Date.now() - from.at > QUICK) return null;
  const right = to.clientX - from.x, far = Math.abs(right);
  return far >= FAR && far > Math.abs(to.clientY - from.y) * 2 ? right > 0 ? 'right' : 'left' : null;
}

export function listenForSwipeBack(root: Document = document): () => void {
  let from: { x: number; y: number; at: number } | null = null;
  const start = (e: TouchEvent) => {
    const t = e.touches[0];
    from = e.touches.length === 1 && !ownsSwipe(e.target as Element, t.clientX <= EDGE) ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
  };
  const end = (e: TouchEvent) => {
    const was = from;
    from = null;
    if (was && sideways(was, e.changedTouches[0]) === 'right') backArrow()?.click();
  };
  const stop = () => { from = null; };
  root.addEventListener('touchstart', start, { passive: true }); root.addEventListener('touchend', end, { passive: true }); root.addEventListener('touchcancel', stop, { passive: true });
  return () => { root.removeEventListener('touchstart', start); root.removeEventListener('touchend', end); root.removeEventListener('touchcancel', stop); };
}
