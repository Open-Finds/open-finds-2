/**
 * One quokka at a time (founder, 16 Dec 2026): when the loading screen gives way to Home, its quokka hops up the cards
 * to its place by the greeting, instead of vanishing while another appears.
 * Points are where its feet are: the middle of its width, and the ground, in page pixels.
 */
export type Feet = { x: number; y: number };
export type Standing = Feet & { height: number; lean: number };

let left: (Standing & { at: number }) | null = null;

/** The loading screen's quokka is going: remember where it stood, if it had faded in. */
export function quokkaLeaves(img: HTMLElement | null) {
  left = null;
  if (!img) return;
  const fading = img.closest('.quokka-late');
  if (fading && Number(getComputedStyle(fading).opacity) < 0.5) return;
  const box = img.getBoundingClientRect();
  if (!box.height) return;
  const { transform } = getComputedStyle(img);
  const [a, b] = transform.startsWith('matrix(') ? transform.slice(7).split(',').map(Number) : [1, 0];
  left = { x: box.left + box.width / 2 + scrollX, y: box.bottom + scrollY, height: img.offsetHeight, lean: Math.atan2(b, a) * 180 / Math.PI, at: performance.now() };
}

/** Where it stood, only for the page that takes over straight away. */
export function quokkaArrives(): Standing | null {
  const from = left;
  left = null;
  return from && performance.now() - from.at < 150 ? from : null;
}

/** An element's place on the page, ignoring the slide the page arrives with. */
export function restingBox(el: HTMLElement) {
  let x = 0, y = 0;
  for (let at: HTMLElement | null = el; at; at = at.offsetParent as HTMLElement | null) { x += at.offsetLeft; y += at.offsetTop; }
  return { x, y, width: el.offsetWidth, height: el.offsetHeight };
}

/** Where its feet land: on the card edges between here and there, at most three hops, none of them tiny. */
export function landings(from: Feet, to: Feet, edges: number[]): Feet[] {
  const up = from.y > to.y;
  const steps: number[] = [];
  for (const y of [...new Set(edges)].sort((p, q) => up ? q - p : p - q)) {
    const last = steps.length ? steps[steps.length - 1] : from.y;
    if (Math.abs(last - y) >= 45 && Math.abs(y - to.y) >= 45 && (up ? y < last && y > to.y : y > last && y < to.y)) steps.push(y);
  }
  // No cards to climb (nothing loaded yet): one stop half way.
  const stops = steps.length ? steps.slice(-2) : Math.abs(from.y - to.y) > 120 ? [(from.y + to.y) / 2] : [];
  return [...stops, to.y].map((y, i, all) => ({ x: from.x + (to.x - from.x) * (i + 1) / all.length, y }));
}

export const HOP_MS = 340;
const SAMPLES = 10;

/** The hops as animation frames, for a quokka resting at `to` at its final size, scaled about its feet. */
export function climbFrames(from: Standing, stops: Feet[], height: number): Keyframe[] {
  const to = stops[stops.length - 1];
  const size = from.height / height;
  const frames: Keyframe[] = [];
  const add = (p: Feet, done: number, lean: number, squash = 0) => {
    const s = size + (1 - size) * done;
    frames.push({ offset: Math.min(1, done), transform:
      `translate(${(p.x - to.x).toFixed(1)}px, ${(p.y - to.y).toFixed(1)}px) rotate(${lean.toFixed(1)}deg) scale(${(s * (1 + squash)).toFixed(3)}, ${(s * (1 - squash)).toFixed(3)})` });
  };
  add(from, 0, from.lean);
  stops.forEach((stop, hop) => {
    const start: Feet = hop ? stops[hop - 1] : from;
    const way = Math.sign(stop.x - start.x);
    for (let i = 1; i <= SAMPLES; i++) {
      const t = i / SAMPLES;
      // It crouches and pushes off, rises over the edge, then settles on it.
      const air = Math.max(0, (t - 0.16) / 0.84);
      const arc = 4 * air * (1 - air) * (26 + Math.abs(stop.y - start.y) * 0.16);
      const squash = t <= 0.16 ? 0.1 : i === SAMPLES ? 0.08 : -0.05 * Math.sin(Math.PI * air);
      add({ x: start.x + (stop.x - start.x) * air, y: start.y + (stop.y - start.y) * (1 - (1 - air) ** 1.6) - arc },
        (hop + t) / stops.length, way * 9 * Math.sin(Math.PI * air), hop === stops.length - 1 && i === SAMPLES ? 0 : squash);
    }
  });
  return frames;
}
