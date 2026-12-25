import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { MessageCircle } from 'lucide-react';
import { mosaic, type Shot } from '../lib/albums';
import { isVideo } from '../lib/postPhotos';
import { Face } from './Face';
import { Media } from './Media';

const WIDE = { 1: '', 2: 'col-span-2', 3: 'col-span-3' }, HIGH = { 1: '', 2: 'row-span-2' };
/** How long to hold before a photo comes loose: longer the first time, so scrolling never starts it by accident. */
const HOLD = 400, HOLD_AGAIN = 130;
/** This close to the top or bottom, a dragged photo scrolls the page. */
const EDGE = 90;
const swapped = (ids: string[], a: number, b: number) => ids.map((id, i) => i === a ? ids[b] : i === b ? ids[a] : id);
const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

type Drag = { id: string; x: number; y: number; dx: number; dy: number; w: number; h: number; to: number };
/** For whoever made the album: hold a photo and every photo wiggles, then drag it to the space it should have (founder, 25 Dec 2026). */
export type Moving = { on: boolean; onStart: () => void; onSwap: (a: string, b: string) => void };

/** Photos in different sizes, three across, with what mates said on them. */
export function PhotoMosaic({ shots, link, label, onOpen, moving }: { shots: Shot[]; link: (photo: string) => string | null | undefined; label: string; onOpen: (id: string) => void; moving?: Moving }) {
  const sizes = mosaic(shots.length), ids = shots.map((s) => s.id);
  const [drag, setDrag] = useState<{ id: string; w: number; h: number; to: number } | null>(null);
  const list = useRef<HTMLUListElement>(null), ghost = useRef<HTMLDivElement>(null), timer = useRef<number>();
  const down = useRef<{ id: string; x: number; y: number; type: string } | null>(null), held = useRef<Drag | null>(null);
  /** The tap that ends a hold must not open the photo. */
  const wasHeld = useRef(false);
  const latest = useRef({ ids, moving });
  latest.current = { ids, moving };

  // What is on screen: the photo being dragged has changed places with the one whose space it is over.
  const at = drag ? ids.indexOf(drag.id) : -1;
  const shown = drag && at >= 0 && drag.to !== at ? swapped(ids, at, drag.to).map((id) => shots[ids.indexOf(id)]) : shots;

  // Photos slide to their new space. Measured against the list, so scrolling doesn't count as moving.
  const spots = useRef(new Map<string, number[]>()), order = shown.map((s) => s.id).join();
  useLayoutEffect(() => {
    const before = spots.current, now = new Map<string, number[]>();
    for (const li of Array.from(list.current?.children ?? []) as HTMLElement[]) {
      const id = li.dataset.photo!, to = [li.offsetLeft, li.offsetTop, li.offsetWidth, li.offsetHeight], was = before.get(id);
      now.set(id, to);
      const tile = li.firstElementChild as HTMLElement | null;
      if (moving?.on && was && was.some((n, i) => n !== to[i]) && to[2] && to[3] && tile?.animate && !calm())
        tile.animate([{ transformOrigin: '0 0', transform: `translate(${was[0] - to[0]}px, ${was[1] - to[1]}px) scale(${was[2] / to[2]}, ${was[3] / to[3]})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: 230, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
    spots.current = now;
  }, [order, moving?.on]);

  const movable = !!moving;
  useEffect(() => {
    const el = list.current;
    if (!el || !movable) return;
    let frame = 0;
    const scroller = el.closest<HTMLElement>('.overflow-y-auto');
    const place = () => {
      const h = held.current!;
      if (ghost.current) ghost.current.style.transform = `translate(${h.x - h.dx}px, ${h.y - h.dy}px)`;
      const box = el.getBoundingClientRect(), x = h.x - box.left, y = h.y - box.top;
      const to = (Array.from(el.children) as HTMLElement[]).findIndex((li) => x >= li.offsetLeft && x < li.offsetLeft + li.offsetWidth && y >= li.offsetTop && y < li.offsetTop + li.offsetHeight);
      if (to >= 0 && to !== h.to) { h.to = to; setDrag((now) => now && { ...now, to }); }
    };
    const follow = () => {
      const h = held.current;
      if (!h) return;
      const box = scroller?.getBoundingClientRect();
      const by = !box ? 0 : h.y < box.top + EDGE ? h.y - box.top - EDGE : h.y > box.bottom - EDGE ? h.y - box.bottom + EDGE : 0;
      if (by) scroller!.scrollTop += Math.max(-12, Math.min(12, by / 5));
      place();
      frame = requestAnimationFrame(follow);
    };
    const lift = () => {
      const d = down.current, m = latest.current.moving, to = d ? latest.current.ids.indexOf(d.id) : -1, li = el.children[to] as HTMLElement | undefined;
      if (!d || !m || !li) return;
      const box = el.getBoundingClientRect(), w = li.offsetWidth, h = li.offsetHeight;
      wasHeld.current = true; navigator.vibrate?.(15);
      if (!m.on) m.onStart();
      held.current = { id: d.id, x: d.x, y: d.y, dx: d.x - box.left - li.offsetLeft, dy: d.y - box.top - li.offsetTop, w, h, to };
      setDrag({ id: d.id, w, h, to });
      frame = requestAnimationFrame(follow);
    };
    const start = (e: globalThis.PointerEvent) => {
      const id = (e.target as Element).closest<HTMLElement>('[data-photo]')?.dataset.photo;
      wasHeld.current = false;
      if (e.button || !id || held.current) return;
      down.current = { id, x: e.clientX, y: e.clientY, type: e.pointerType };
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(lift, latest.current.moving?.on ? HOLD_AGAIN : HOLD);
    };
    // While dragging, the page underneath stays still. Only a listener that may refuse scrolling can do that.
    const still = (e: TouchEvent) => { if (held.current) e.preventDefault(); };
    const move = (e: globalThis.PointerEvent) => {
      if (held.current) { held.current.x = e.clientX; held.current.y = e.clientY; return; }
      const d = down.current;
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) < 9) return;
      window.clearTimeout(timer.current);
      // A finger that moves first is scrolling. A mouse is dragging, once they wiggle.
      if (d.type === 'mouse' && latest.current.moving?.on) { lift(); return; }
      down.current = null;
    };
    const end = (e: Event) => {
      const h = held.current;
      window.clearTimeout(timer.current); cancelAnimationFrame(frame); down.current = null; held.current = null;
      if (!h) return;
      const other = latest.current.ids[h.to];
      if (e.type === 'pointerup' && other && other !== h.id) latest.current.moving?.onSwap(h.id, other);
      setDrag(null);
    };
    el.addEventListener('pointerdown', start); el.addEventListener('touchmove', still, { passive: false });
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    return () => {
      window.clearTimeout(timer.current); cancelAnimationFrame(frame); held.current = null;
      el.removeEventListener('pointerdown', start); el.removeEventListener('touchmove', still);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end);
    };
  }, [movable]);

  const click = (id: string) => { if (wasHeld.current) { wasHeld.current = false; return; } if (!moving?.on) onOpen(id); };
  // Without a finger or mouse: the menu key starts it, the arrow keys move the photo.
  const keys = (e: KeyboardEvent, i: number) => {
    if (!moving) return;
    if (!moving.on && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) { e.preventDefault(); moving.onStart(); }
    const to = !moving.on ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? i - 1 : -1;
    if (ids[to]) { e.preventDefault(); moving.onSwap(ids[i], ids[to]); }
  };
  const lifted = drag && shots.find((s) => s.id === drag.id), liftedUrl = lifted && link(lifted.photo);
  return <><ul ref={list} aria-label={label} className={`relative grid auto-rows-[calc((min(100vw,42rem)-2.5rem)/3)] grid-flow-dense grid-cols-3 gap-1 ${moving ? 'select-none' : ''}`}>{shown.map((p, i) => {
    const { w, h } = sizes[i], url = link(p.photo), video = isVideo(p.photo), what = video ? 'video' : 'photo';
    // Room for the words only on a wide one.
    const quote = w > 1 && p.said;
    return <li key={p.id} data-photo={p.id} className={`min-w-0 ${WIDE[w]} ${HIGH[h]}`}>
      <button type="button" className={`relative block size-full overflow-hidden rounded-sm bg-muted text-left ${moving ? '[-webkit-touch-callout:none]' : ''} ${moving?.on && !drag ? 'photo-wiggle' : ''} ${drag?.id === p.id ? 'opacity-40 ring-4 ring-primary' : drag ? 'photo-wiggle' : ''}`}
        style={moving?.on ? { animationDelay: `${(i % 5) * -70}ms` } : undefined}
        onClick={() => click(p.id)} onKeyDown={(e) => keys(e, i)} onContextMenu={moving ? (e) => e.preventDefault() : undefined} aria-keyshortcuts={moving && !moving.on ? 'Shift+F10' : undefined}
        aria-label={moving?.on ? `Move ${what} ${i + 1} of ${shots.length} with the arrow keys` : `Open ${what} ${i + 1} of ${shots.length}, added by ${p.is_own ? 'you' : p.by_name}${p.comments ? `, ${p.comments} ${p.comments === 1 ? 'comment' : 'comments'}` : ''}`}>
        {url && <Media name={p.photo} url={url} className="pointer-events-none size-full object-cover" />}
        {quote ? <span aria-hidden className="absolute inset-x-2 bottom-2 flex items-end gap-1.5"><Face name={p.said_by!} className="size-7 border border-card text-xs" />
            <span className="line-clamp-2 min-w-0 rounded-lg rounded-bl-sm bg-card px-2.5 py-1.5 text-small leading-tight text-foreground shadow-1">{p.said}</span></span>
          : p.comments > 0 && <span aria-hidden className="absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-card px-2 py-0.5 text-xs font-bold text-foreground"><MessageCircle size={12} />{p.comments}</span>}
      </button></li>;
  })}</ul>
    {drag && lifted && createPortal(<div ref={ghost} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[70]" style={{ width: drag.w, height: drag.h, transform: held.current ? `translate(${held.current.x - held.current.dx}px, ${held.current.y - held.current.dy}px)` : undefined }}>
      <div className="photo-lifted relative size-full overflow-hidden rounded-sm bg-muted shadow-3">{liftedUrl && <Media name={lifted.photo} url={liftedUrl} className="size-full object-cover" />}</div></div>, document.body)}</>;
}
