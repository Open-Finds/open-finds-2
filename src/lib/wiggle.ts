/** Held still it only just moves; the faster the drag, the faster the wiggle (founder, 25 Dec 2026). 1 is the speed in theme.css. */
const SLOWEST = .4, FASTEST = 2.8, PER_SPEED = 1 / 300;
const NAMES = /^photo-(wiggle|sway)/;
export const wiggleRate = (pixelsPerSecond: number) => Math.min(FASTEST, SLOWEST + pixelsPerSecond * PER_SPEED);

/** Call the result on every frame of a drag, with where the finger is. */
export function wiggleWithSpeed() {
  let last: { x: number; y: number; at: number } | null = null, speed = 0, set = -Infinity;
  return (x: number, y: number, now = performance.now()) => {
    const gone = last ? now - last.at : 0;
    // Evened out over about a sixth of a second, or it would jump about with every small movement.
    if (last && gone > 0) speed += (Math.hypot(x - last.x, y - last.y) / gone * 1000 - speed) * (1 - Math.exp(-gone / 160));
    if (!last || gone > 0) last = { x, y, at: now };
    if (now - set < 80 || typeof document.getAnimations !== 'function') return;
    set = now;
    const rate = wiggleRate(speed);
    // Changing the rate keeps each one where it is in its swing. Every one is looked at: some have only just appeared.
    for (const a of document.getAnimations()) if (NAMES.test((a as CSSAnimation).animationName ?? '') && Math.abs(a.playbackRate - rate) > .04) a.updatePlaybackRate(rate);
  };
}
