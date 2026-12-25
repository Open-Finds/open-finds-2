import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, MessageCircle } from 'lucide-react';
import { mosaic, type Shot, type Span } from '../lib/albums';
import { isVideo } from '../lib/postPhotos';
import { useHold } from '../lib/useHold';
import { wiggleWithSpeed } from '../lib/wiggle';
import { Bubble } from './Bubble';
import { Face } from './Face';
import { Media } from './Media';
import { VenueLabel } from './VenuePhotoCard';

const WIDE = { 1: '', 2: 'col-span-2', 3: 'col-span-3' }, HIGH = { 1: '', 2: 'row-span-2' };
/** How long to hold before a photo comes loose: longer the first time, so scrolling never starts it by accident. */
const HOLD = 400, HOLD_AGAIN = 130;
/** This close to the top or bottom, a dragged photo scrolls the page. */
const EDGE = 90;
/** The photos' own spaces: `lead` has one too. */
const spacesOf = (list: Element) => (Array.from(list.children) as HTMLElement[]).filter((li) => li.dataset.photo);
const swapped = (ids: string[], a: number, b: number) => ids.map((id, i) => i === a ? ids[b] : i === b ? ids[a] : id);
const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

/** A photo changing shape: its own width and height, so the picture is cropped and never squashed. */
const reshape = (tile: Element | null | undefined, [x, y, w, h]: number[], [toW, toH]: number[], over = false) => {
  if (!(tile as HTMLElement | null)?.animate || !toW || !toH || calm()) return;
  const layer = over ? { zIndex: 10 } : {};
  tile!.animate([{ transform: `translate(${x}px, ${y}px)`, width: `${w}px`, height: `${h}px`, ...layer }, { transform: 'none', width: `${toW}px`, height: `${toH}px`, ...layer }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
};

/** `away`: it has been over another space, so from then on it takes the shape of the one it is over. */
type Drag = { id: string; x: number; y: number; to: number; away: boolean; shape: string };
/** For whoever made the album: hold a photo and the others wiggle until it is let go; it takes the shape of the space it is dragged over (founder, 25 Dec 2026). */
/** Choosing several: a hold starts it with that photo, and from then on a tap adds or takes one out. */
export type Picking = { on: boolean; has: (id: string) => boolean; onPick: (id: string) => void };
export type Moving = { on: boolean; onStart: () => void; onSwap: (a: string, b: string) => void };

/** Photos in different sizes, three across, with where they are from and what mates said on them. `even`: two across, all the same height. */
export function PhotoMosaic({ shots, link, label, onOpen, moving, picking, noShop, lead, adders, even, shopOf }: { even?: boolean; /** Where it is from, on the purple label. */ shopOf?: (shot: Shot) => string | null | undefined; /** In the first small space, such as the button for more. */ lead?: ReactNode; /** Everyone's photos together: a small face on each says whose it is. */ adders?: boolean; shots: Shot[]; /** Photos still waiting for their shop say so. */ noShop?: (shot: Shot) => boolean; link: (photo: string) => string | null | undefined; label: string; onOpen: (id: string) => void; moving?: Moving; /** Not together with `moving`. */ picking?: Picking }) {
  const total = shots.length + (lead ? 1 : 0), every = even ? Array.from({ length: total }, (_, i): Span => ({ w: !i && total % 2 ? 2 : 1, h: 1 })) : mosaic(total), leadAt = lead ? Math.min(1, shots.length) : -1, sizes = every.filter((_, i) => i !== leadAt), ids = shots.map((s) => s.id);
  const [drag, setDrag] = useState<{ id: string; w: number; h: number; fx: number; fy: number; to: number } | null>(null);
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
    for (const li of list.current ? spacesOf(list.current) : []) {
      const id = li.dataset.photo!, to = [li.offsetLeft, li.offsetTop, li.offsetWidth, li.offsetHeight], was = before.get(id);
      now.set(id, to);
      if (moving?.on && was && was.some((n, i) => n !== to[i])) reshape(li.firstElementChild, [was[0] - to[0], was[1] - to[1], was[2], was[3]], [to[2], to[3]]);
    }
    spots.current = now;
  }, [order, moving?.on]);

  const movable = !!moving;
  useEffect(() => {
    const el = list.current;
    if (!el || !movable) return;
    let frame = 0, wiggle = wiggleWithSpeed();
    const scroller = el.closest<HTMLElement>('.overflow-y-auto');
    const place = () => {
      const h = held.current!;
      const box = el.getBoundingClientRect(), x = h.x - box.left, y = h.y - box.top, spaces = spacesOf(el);
      const to = spaces.findIndex((li) => x >= li.offsetLeft && x < li.offsetLeft + li.offsetWidth && y >= li.offsetTop && y < li.offsetTop + li.offsetHeight);
      if (to >= 0 && to !== h.to) { h.to = to; h.away = true; setDrag((now) => now && { ...now, to }); }
      const hand = ghost.current, shape = hand?.firstElementChild as HTMLElement | null | undefined;
      if (!hand || !shape) return;
      hand.style.transform = `translate(${h.x}px, ${h.y}px)`;
      // A small rounded square in the hand; over a space, the shape it would have there. Between two spaces it keeps the last one.
      const inside = x >= 0 && y >= 0 && x < el.offsetWidth && y < el.offsetHeight, space = h.away && inside ? spaces[h.to] : null;
      const side = (el.offsetWidth - 8) / 3 * .9, want = space ? `${space.offsetWidth}/${space.offsetHeight}` : 'square';
      if (want === h.shape) return;
      // Read first, so the change is seen moving from the shape it had.
      void shape.offsetWidth;
      h.shape = want;
      shape.style.width = `${space ? space.offsetWidth : side}px`; shape.style.height = `${space ? space.offsetHeight : side}px`;
      shape.style.transform = 'translate(-50%, -50%)'; shape.classList.toggle('photo-in-hand', !space);
    };
    const follow = () => {
      const h = held.current;
      if (!h) return;
      const box = scroller?.getBoundingClientRect();
      const by = !box ? 0 : h.y < box.top + EDGE ? h.y - box.top - EDGE : h.y > box.bottom - EDGE ? h.y - box.bottom + EDGE : 0;
      if (by) scroller!.scrollTop += Math.max(-12, Math.min(12, by / 5));
      place(); wiggle(h.x, h.y);
      frame = requestAnimationFrame(follow);
    };
    const lift = () => {
      const d = down.current, m = latest.current.moving, to = d ? latest.current.ids.indexOf(d.id) : -1, li = spacesOf(el)[to] as HTMLElement | undefined;
      if (!d || !m || !li) return;
      const box = el.getBoundingClientRect(), w = li.offsetWidth, h = li.offsetHeight;
      wasHeld.current = true; wiggle = wiggleWithSpeed(); navigator.vibrate?.(15);
      if (!m.on) m.onStart();
      held.current = { id: d.id, x: d.x, y: d.y, to, away: false, shape: '' };
      setDrag({ id: d.id, w, h, fx: (d.x - box.left - li.offsetLeft) / (w || 1), fy: (d.y - box.top - li.offsetTop) / (h || 1), to });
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
      // Let go: it settles from the hand into its space.
      const from = ghost.current?.firstElementChild?.getBoundingClientRect(), li = spacesOf(el).find((x) => x.dataset.photo === h.id);
      if (e.type === 'pointerup' && from && li) { const at = li.getBoundingClientRect(); reshape(li.firstElementChild, [from.left - at.left, from.top - at.top, from.width, from.height], [li.offsetWidth, li.offsetHeight], true); }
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

  // One hold for the whole list: only one finger counts.
  const aim = useRef(''), aimAt = (id: string) => () => { aim.current = id; };
  const pick = useHold(() => { if (picking?.on) picking.onPick(aim.current); else onOpen(aim.current); }, picking && !picking.on ? () => picking.onPick(aim.current) : undefined);
  const click = (id: string) => { if (wasHeld.current) { wasHeld.current = false; return; } if (!moving?.on) onOpen(id); };
  // Without a finger or mouse: the menu key starts it, the arrow keys move the photo.
  const keys = (e: KeyboardEvent, i: number) => {
    if (!moving) return;
    if (!moving.on && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) { e.preventDefault(); moving.onStart(); }
    const to = !moving.on ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? i - 1 : -1;
    if (ids[to]) { e.preventDefault(); moving.onSwap(ids[i], ids[to]); }
  };
  const lifted = drag && shots.find((s) => s.id === drag.id), liftedUrl = lifted && link(lifted.photo);
  return <><ul ref={list} aria-label={label} className={`relative grid grid-flow-dense ${even ? 'auto-rows-[9.5rem] grid-cols-2 gap-1.5' : 'auto-rows-[calc((min(100vw,42rem)-2.5rem)/3)] grid-cols-3 gap-1'} ${moving ? 'select-none' : ''}`}>{[...shown.slice(0, leadAt < 0 ? undefined : leadAt), ...(lead ? [null] : []), ...(leadAt < 0 ? [] : shown.slice(leadAt))].map((p) => {
    if (!p) return <li key="lead" className={`min-w-0 ${WIDE[every[leadAt].w]} ${HIGH[every[leadAt].h]}`}>{lead}</li>;
    const i = shown.indexOf(p), { w, h } = sizes[i], url = link(p.photo), video = isVideo(p.photo), what = video ? 'video' : 'photo';
    // Room for the words only on a wide one.
    const quote = !adders && w > 1 && p.said, shop = shopOf?.(p);
    return <li key={p.id} data-photo={p.id} className={`min-w-0 ${WIDE[w]} ${HIGH[h]}`}>
      <button type="button" className={`relative block size-full overflow-hidden rounded-sm bg-muted text-left ${moving || picking ? 'select-none [-webkit-touch-callout:none]' : ''} ${drag?.id === p.id ? 'opacity-40 ring-4 ring-primary' : drag ? 'photo-wiggle' : ''}`}
        style={drag ? { animationDelay: `${(i % 5) * -70}ms` } : undefined}
        {...(picking ? { ...pick, onPointerDownCapture: aimAt(p.id), onClickCapture: aimAt(p.id), onKeyDownCapture: aimAt(p.id), onContextMenuCapture: aimAt(p.id), 'aria-pressed': picking.on ? picking.has(p.id) : undefined }
          : { onClick: () => click(p.id), onKeyDown: (e: KeyboardEvent) => keys(e, i), onContextMenu: moving ? (e: MouseEvent) => e.preventDefault() : undefined, 'aria-keyshortcuts': moving && !moving.on ? 'Shift+F10' : undefined })}
        aria-label={picking?.on ? `Choose ${what} ${i + 1} of ${shots.length}` : moving?.on ? `Move ${what} ${i + 1} of ${shots.length} with the arrow keys` : `Open ${what} ${i + 1} of ${shots.length}, added by ${p.is_own ? 'you' : p.by_name}${p.comments ? `, ${p.comments} ${p.comments === 1 ? 'comment' : 'comments'}` : ''}${noShop?.(p) ? ', no shop' : ''}`}>
        {url && <Media name={p.photo} url={url} className="pointer-events-none size-full object-cover" />}
        {picking?.on && <><span aria-hidden className={`absolute inset-0 rounded-sm ${picking.has(p.id) ? 'ring-4 ring-inset ring-primary' : ''}`} /><span aria-hidden className={`absolute left-2 top-2 grid size-7 place-items-center rounded-full border-2 ${picking.has(p.id) ? 'border-primary bg-primary text-primary-foreground' : 'border-card bg-background/60'}`}>{picking.has(p.id) && <Check size={16} strokeWidth={3.2} />}</span></>}
        {noShop?.(p) && <span aria-hidden className="absolute left-1.5 top-1.5 rounded-full bg-info-soft px-2 py-0.5 text-xs font-bold text-info">No shop</span>}
        {!quote && p.comments > 0 && <span aria-hidden className="absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-card px-2 py-0.5 text-xs font-bold text-foreground"><MessageCircle size={12} />{p.comments}</span>}
        <span aria-hidden className="absolute inset-x-1.5 bottom-1.5 flex flex-col items-start gap-1.5">{quote && <Bubble by={p.said_by!} text={p.said!} lines={2} />}
          <span className="flex w-full items-end justify-between gap-1">{shop ? <VenueLabel name={shop} className="venue-label-small min-w-0" /> : <span />}
            {adders && <Face name={p.is_own ? 'You' : p.by_name} className="size-6 border-2 border-card text-xs" />}</span></span>
      </button></li>;
  })}</ul>
    {drag && lifted && createPortal(<div ref={ghost} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[70]" style={held.current ? { transform: `translate(${held.current.x}px, ${held.current.y}px)` } : undefined}>
      <div className="photo-shape absolute left-0 top-0" style={{ width: drag.w, height: drag.h, transform: `translate(${-drag.fx * 100}%, ${-drag.fy * 100}%)` }}>
        <div className="photo-lifted relative size-full overflow-hidden bg-muted shadow-3">{liftedUrl && <Media name={lifted.photo} url={liftedUrl} className="size-full object-cover" />}</div></div></div>, document.body)}</>;
}
