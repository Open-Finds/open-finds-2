import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, MessageCircle, Plus } from 'lucide-react';
import { mosaic, type Shot, type Span } from '../lib/albums';
import { arrange, gapsIn, movedInto, type Gap, type Sizes } from '../lib/photoSizes';
import { isVideo } from '../lib/postPhotos';
import { HOLD, swallowNextClick } from '../lib/useHold';
import { wiggleWithSpeed } from '../lib/wiggle';
import { Bubble } from './Bubble';
import { Face } from './Face';
import { Media } from './Media';
import { VenueLabel } from './VenuePhotoCard';

const WIDE = { 1: '', 2: 'col-span-2', 3: 'col-span-3' }, HIGH = { 1: '', 2: 'row-span-2' };
/** Further than this and it is being dragged; less, and it was only held. */
const STILL = 10;
/** This close to the top or bottom, a dragged photo scrolls the page. */
const EDGE = 90;
/** With sizes of their own, photos move away from under the finger when they change places. It has to go this far before the next change, or two would keep swapping. */
const ONWARD = 28;
/** The photos' own spaces: */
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
type Drag = { id: string; x: number; y: number; from: { x: number; y: number }; moved: boolean; to: number; swapped?: { x: number; y: number }; away: boolean; shape: string; /** The empty space it is over, when it fits there. */ gap: number | null };
/** While choosing several: a tap adds one or takes it out. `can` leaves out the ones nothing can be done with. */
export type Picking = { has: (id: string) => boolean; can?: (id: string) => boolean; onPick: (id: string) => void };
/** Rearranging without dragging: a tap on one photo, then on another, swaps them. */
export type Swapping = { first: string | null; onTap: (id: string) => void };
/** Choosing sizes: a tap says which photo it is about. */
export type Sizing = { id: string | null; onTap: (id: string) => void };
/** The empty spaces chosen sizes leave, for whoever made the album: add photos before that one (null: at the end), or move one in. */
export type Filling = { onAdd?: (before: string | null) => void; onMove: (order: string[]) => void };
const fits = (photo: { w: number; h: number } | undefined, gap: Gap | undefined) => !!photo && !!gap && photo.w <= gap.w && photo.h <= gap.h;

/**
 * Photos in different sizes, three across, with where they are from and what mates said on them. `even`: two across, all the same height.
 * One rule for holding (founder, 26 Dec 2026): hold and let go for the photo's options (`onHold`), or keep holding and drag to move it
 * (`onSwap`, for whoever made the album). The others wiggle until it is let go, and it takes the shape of the space it is over (25 Dec).
 */
export function PhotoMosaic({ shots, link, label, onOpen, onHold, onSwap, picking, swapping, sizing, filling, sizes: own, noShop, adders, even, shopOf }: { even?: boolean; /** Where it is from, on the purple label. */ shopOf?: (shot: Shot) => string | null | undefined; /** Everyone's photos together: a small face on each says whose it is. */ adders?: boolean; shots: Shot[]; /** Photos still waiting for their shop say so. */ noShop?: (shot: Shot) => boolean; link: (photo: string) => string | null | undefined; label: string; onOpen: (id: string) => void; onHold?: (id: string) => void; onSwap?: (a: string, b: string) => void; picking?: Picking; swapping?: Swapping; sizing?: Sizing; filling?: Filling; /** The sizes that were chosen: a photo keeps its own wherever it goes. */ sizes?: Sizes | null }) {
  const total = shots.length, sizes = even ? Array.from({ length: total }, (_, i): Span => ({ w: !i && total % 2 ? 2 : 1, h: 1 })) : mosaic(total), ids = shots.map((s) => s.id);
  const [drag, setDrag] = useState<{ id: string; w: number; h: number; fx: number; fy: number; to: number; gap: number | null } | null>(null);
  const list = useRef<HTMLUListElement>(null), ghost = useRef<HTMLDivElement>(null), timer = useRef<number>();
  const down = useRef<{ id: string; x: number; y: number } | null>(null), held = useRef<Drag | null>(null);
  /** The options of the photo under the finger are open already. */
  const wasHeld = useRef(false);

  // What is on screen: the photo being dragged has changed places with the one whose space it is over.
  const at = drag ? ids.indexOf(drag.id) : -1;
  const shown = drag && at >= 0 && drag.to !== at ? swapped(ids, at, drag.to).map((id) => shots[ids.indexOf(id)]) : shots;
  const order = shown.map((s) => s.id), spotted = even ? null : arrange(order, own), gaps = spotted ? gapsIn(spotted) : [];
  const state = { ids, order, spotted, gaps, onHold, onSwap, own, filling }, latest = useRef(state);
  latest.current = state;

  // Photos slide to their new space. Measured against the list, so scrolling doesn't count as moving.
  const spots = useRef(new Map<string, number[]>()), layout = shown.map((s) => `${s.id}${own?.[s.id] ?? ''}`).join();
  useLayoutEffect(() => {
    const before = spots.current, now = new Map<string, number[]>();
    // Only when they change places: not when one is added, or others are shown.
    const same = before.size === shown.length && shown.every((s) => before.has(s.id));
    for (const li of list.current ? spacesOf(list.current) : []) {
      const id = li.dataset.photo!, to = [li.offsetLeft, li.offsetTop, li.offsetWidth, li.offsetHeight], was = before.get(id);
      now.set(id, to);
      if (same && was && was.some((n, i) => n !== to[i])) reshape(li.firstElementChild, [was[0] - to[0], was[1] - to[1], was[2], was[3]], [to[2], to[3]]);
    }
    spots.current = now;
  }, [layout]); // eslint-disable-line react-hooks/exhaustive-deps

  const holds = !!(onHold || onSwap) && !picking;
  useEffect(() => {
    const el = list.current;
    if (!el || !holds) return;
    let frame = 0, wiggle = wiggleWithSpeed();
    const scroller = el.closest<HTMLElement>('.overflow-y-auto');
    const place = () => {
      const h = held.current!;
      const box = el.getBoundingClientRect(), x = h.x - box.left, y = h.y - box.top, spaces = spacesOf(el);
      const over = (li: HTMLElement) => x >= li.offsetLeft && x < li.offsetLeft + li.offsetWidth && y >= li.offsetTop && y < li.offsetTop + li.offsetHeight, to = spaces.findIndex(over);
      const { filling: fill, gaps: open, spotted: laid, order: now } = latest.current;
      const empty = to < 0 && fill ? (Array.from(el.children) as HTMLElement[]).find((li) => li.dataset.gap && over(li)) : undefined, at = empty ? Number(empty.dataset.gap) : -1;
      const gap = at >= 0 && fits(laid?.[now.indexOf(h.id)], open[at]) ? at : null;
      if (gap !== h.gap) { h.gap = gap; setDrag((d) => d && { ...d, gap }); }
      const last = latest.current.own && Object.keys(latest.current.own).length ? h.swapped : undefined, near = !!last && Math.hypot(h.x - last.x, h.y - last.y) < ONWARD;
      if (to >= 0 && to !== h.to && !near) { h.to = to; h.away = true; h.swapped = { x: h.x, y: h.y }; setDrag((now) => now && { ...now, to }); }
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
      const d = down.current, to = d ? latest.current.ids.indexOf(d.id) : -1, li = spacesOf(el)[to] as HTMLElement | undefined;
      if (!d || !li) return;
      const box = el.getBoundingClientRect(), w = li.offsetWidth, h = li.offsetHeight;
      wasHeld.current = true; wiggle = wiggleWithSpeed(); navigator.vibrate?.(15);
      held.current = { id: d.id, x: d.x, y: d.y, from: { x: d.x, y: d.y }, moved: false, to, away: false, shape: '', gap: null };
      // It can't be moved: its options open at once.
      if (!latest.current.onSwap) { latest.current.onHold?.(d.id); return; }
      setDrag({ id: d.id, w, h, fx: (d.x - box.left - li.offsetLeft) / (w || 1), fy: (d.y - box.top - li.offsetTop) / (h || 1), to, gap: null });
      frame = requestAnimationFrame(follow);
    };
    const start = (e: globalThis.PointerEvent) => {
      const id = (e.target as Element).closest<HTMLElement>('[data-photo]')?.dataset.photo;
      wasHeld.current = false;
      if (e.button || !id || held.current) return;
      down.current = { id, x: e.clientX, y: e.clientY };
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(lift, HOLD);
    };
    // While dragging, the page underneath stays still. Only a listener that may refuse scrolling can do that.
    const still = (e: TouchEvent) => { if (held.current) e.preventDefault(); };
    const move = (e: globalThis.PointerEvent) => {
      const h = held.current;
      if (h) { h.x = e.clientX; h.y = e.clientY; if (Math.hypot(h.x - h.from.x, h.y - h.from.y) > STILL) h.moved = true; return; }
      const d = down.current;
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) < 9) return;
      window.clearTimeout(timer.current);
      // One that moves first is scrolling.
      down.current = null;
    };
    const end = (e: Event) => {
      const h = held.current;
      window.clearTimeout(timer.current); cancelAnimationFrame(frame); down.current = null; held.current = null;
      if (!h) return;
      const other = latest.current.ids[h.to], up = e.type === 'pointerup';
      if (up) swallowNextClick();
      // Let go: it settles from the hand into its space.
      const from = ghost.current?.firstElementChild?.getBoundingClientRect(), li = spacesOf(el).find((x) => x.dataset.photo === h.id);
      if (up && from && li) { const at = li.getBoundingClientRect(); reshape(li.firstElementChild, [from.left - at.left, from.top - at.top, from.width, from.height], [li.offsetWidth, li.offsetHeight], true); }
      setDrag(null);
      if (!up || !latest.current.onSwap) return;
      const gap = h.gap === null ? undefined : latest.current.gaps[h.gap];
      if (!h.moved) latest.current.onHold?.(h.id);
      else if (gap) latest.current.filling?.onMove(movedInto(latest.current.order, h.id, gap));
      else if (other && other !== h.id) latest.current.onSwap?.(h.id, other);
    };
    el.addEventListener('pointerdown', start); el.addEventListener('touchmove', still, { passive: false });
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    return () => {
      window.clearTimeout(timer.current); cancelAnimationFrame(frame); held.current = null;
      el.removeEventListener('pointerdown', start); el.removeEventListener('touchmove', still);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end);
    };
  }, [holds]);

  const click = (id: string) => { if (picking) { if (picking.can?.(id) !== false) picking.onPick(id); } else if (swapping) swapping.onTap(id); else if (sizing) sizing.onTap(id); else onOpen(id); };
  // A right click, or the menu key. A phone sends one too, in the middle of a hold.
  const menu = (e: MouseEvent, id: string) => { if (!holds) return; e.preventDefault(); if (!held.current && !wasHeld.current) onHold?.(id); };
  const keys = (e: KeyboardEvent, id: string) => { if (holds && onHold && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) { e.preventDefault(); onHold(id); } };
  const lifted = drag && shots.find((s) => s.id === drag.id), liftedUrl = lifted && link(lifted.photo);
  return <><ul ref={list} aria-label={label} className={`relative grid grid-flow-dense ${even ? 'auto-rows-[9.5rem] grid-cols-2 gap-1.5' : 'auto-rows-[calc((min(100vw,42rem)-2.5rem)/3)] grid-cols-3 gap-1'} ${holds ? 'select-none' : ''}`}>{shown.map((p, i) => {
    const spot = spotted?.[i], { w } = spot ?? sizes[i], url = link(p.photo), video = isVideo(p.photo), what = video ? 'video' : 'photo';
    // Room for the words only on a wide one.
    const quote = !adders && w > 1 && p.said, shop = shopOf?.(p), can = picking?.can?.(p.id) !== false, on = picking ? picking.has(p.id) : (sizing ? sizing.id : swapping?.first) === p.id;
    return <li key={p.id} data-photo={p.id} className={`min-w-0 scroll-mt-20 ${spot ? '' : `${WIDE[sizes[i].w]} ${HIGH[sizes[i].h]}`}`} style={spot && { gridColumn: `${spot.x + 1} / span ${spot.w}`, gridRow: `${spot.y + 1} / span ${spot.h}` }}>
      <button type="button" className={`relative block size-full overflow-hidden rounded-sm bg-muted text-left ${holds ? 'photo-press select-none [-webkit-touch-callout:none]' : ''} ${drag?.id === p.id ? 'opacity-40 ring-4 ring-primary' : drag ? 'photo-wiggle' : ''} ${picking && !can ? 'opacity-50' : ''}`}
        style={drag ? { animationDelay: `${(i % 5) * -70}ms` } : undefined}
        onClick={() => click(p.id)} onContextMenu={(e) => menu(e, p.id)} onKeyDown={(e) => keys(e, p.id)} aria-keyshortcuts={holds && onHold ? 'Shift+F10' : undefined} aria-pressed={picking || swapping || sizing ? on : undefined} aria-disabled={picking && !can ? true : undefined}
        aria-label={picking ? `Choose ${what} ${i + 1} of ${shots.length}${can ? '' : `, added by ${p.by_name}`}` : sizing ? `${on ? 'Chosen' : 'Choose'} ${what} ${i + 1} of ${shots.length}` : swapping ? `${on ? 'Chosen' : swapping.first ? 'Swap with' : 'Move'} ${what} ${i + 1} of ${shots.length}` : `Open ${what} ${i + 1} of ${shots.length}, added by ${p.is_own ? 'you' : p.by_name}${p.comments ? `, ${p.comments} ${p.comments === 1 ? 'comment' : 'comments'}` : ''}${noShop?.(p) ? ', no shop' : ''}`}>
        {url && <Media name={p.photo} url={url} className="pointer-events-none size-full object-cover" />}
        {on && <span aria-hidden className="absolute inset-0 z-[1] rounded-sm ring-[3px] ring-inset ring-primary" />}
        {((picking && can) || ((swapping || sizing) && on)) && <span aria-hidden className={`absolute left-2 top-2 z-[2] grid size-7 place-items-center rounded-full border-2 ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-card bg-background/40'}`}>{on && <Check size={16} strokeWidth={3.2} />}</span>}
        {noShop?.(p) && <span aria-hidden className="absolute left-1.5 top-1.5 rounded-full bg-info-soft px-2 py-0.5 text-xs font-bold text-info">No shop</span>}
        {!quote && p.comments > 0 && <span aria-hidden className="absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-card px-2 py-0.5 text-xs font-bold text-foreground"><MessageCircle size={12} />{p.comments}</span>}
        <span aria-hidden className="absolute inset-x-1.5 bottom-1.5 flex flex-col items-start gap-1.5">{quote && <Bubble by={p.said_by!} text={p.said!} lines={2} />}
          <span className="flex w-full items-end justify-between gap-1">{shop ? <VenueLabel name={shop} className="venue-label-small min-w-0" /> : <span />}
            {adders && <Face name={p.is_own ? 'You' : p.by_name} className="size-6 border-2 border-card text-xs" />}</span></span>
      </button></li>;
  })}{filling && gaps.map((gap, i) => {
    // Rearranging: the chosen photo goes in, when it fits. Otherwise new ones do.
    const moving = swapping?.first, can = swapping ? !!moving && fits(spotted![order.indexOf(moving)], gap) : !!filling.onAdd, ready = drag?.gap === i || (!!swapping && can);
    return <li key={`gap ${gap.x} ${gap.y}`} data-gap={i} className="min-w-0" style={{ gridColumn: `${gap.x + 1} / span ${gap.w}`, gridRow: `${gap.y + 1} / span ${gap.h}` }}>
      <button type="button" disabled={!can} onClick={() => { if (moving) filling.onMove(movedInto(order, moving, gap)); else filling.onAdd?.(order[gap.before] ?? null); }} aria-label={swapping ? 'Move it to this empty space' : 'Add photos in this empty space'}
        className={`grid size-full place-items-center rounded-sm border-2 border-dashed ${ready ? 'border-primary bg-primary-soft text-primary-text' : 'border-border text-muted-foreground'}`}>{(can || ready) && <Plus size={24} aria-hidden />}</button></li>;
  })}</ul>
    {drag && lifted && createPortal(<div ref={ghost} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[70]" style={held.current ? { transform: `translate(${held.current.x}px, ${held.current.y}px)` } : undefined}>
      <div className="photo-shape absolute left-0 top-0" style={{ width: drag.w, height: drag.h, transform: `translate(${-drag.fx * 100}%, ${-drag.fy * 100}%)` }}>
        <div className="photo-lifted relative size-full overflow-hidden bg-muted shadow-3">{liftedUrl && <Media name={lifted.photo} url={liftedUrl} className="size-full object-cover" />}</div></div></div>, document.body)}</>;
}
