/**
 * Swiping right from the left edge does what the Back arrow on screen does (founder, 26 Dec 2026), so it asks before losing
 * anything and goes one step, not one page. Where there is no arrow, such as on the menu's own pages, it does nothing.
 * Only from the edge: further in, a swipe belongs to photos, plans and Quick Find. Phones that go back with a swipe of
 * their own take the touch first (touchcancel), so it never goes back twice.
 */
const EDGE = 40, FAR = 60, QUICK = 700;

/** The arrow of the page on top: the ones under a window are hidden from screen readers. */
const arrow = () => [...document.querySelectorAll<HTMLButtonElement>('button[aria-label="Back"]')].filter((b) => !b.disabled && !b.closest('[aria-hidden="true"],[inert]')).pop();

/** Something under the finger that moves sideways itself. */
function ownsSwipe(from: Element | null): boolean {
  for (let el = from; el && el !== document.body; el = el.parentElement) {
    if (el.matches('input, textarea, select, [contenteditable="true"], .touch-none')) return true;
    if (el.scrollLeft > 0) return true;
  }
  return false;
}

export function listenForSwipeBack(root: Document = document): () => void {
  let from: { x: number; y: number; at: number } | null = null;
  const start = (e: TouchEvent) => {
    const t = e.touches[0];
    from = e.touches.length === 1 && t.clientX <= EDGE && !ownsSwipe(e.target as Element) ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
  };
  const end = (e: TouchEvent) => {
    const was = from, t = e.changedTouches[0];
    from = null;
    if (!was || !t || Date.now() - was.at > QUICK) return;
    const right = t.clientX - was.x, down = Math.abs(t.clientY - was.y);
    if (right >= FAR && right > down * 2) arrow()?.click();
  };
  const stop = () => { from = null; };
  root.addEventListener('touchstart', start, { passive: true }); root.addEventListener('touchend', end, { passive: true }); root.addEventListener('touchcancel', stop, { passive: true });
  return () => { root.removeEventListener('touchstart', start); root.removeEventListener('touchend', end); root.removeEventListener('touchcancel', stop); };
}
