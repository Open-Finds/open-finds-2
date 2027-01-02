import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, CalendarDays, Check, ChevronLeft, Compass, Gauge, Images, Bookmark, MinusCircle, Plus, RectangleHorizontal, RectangleVertical, RotateCcw, Square, Ticket, Trophy, Users, X, type LucideIcon } from 'lucide-react';
import { gridStyle, moveTile, ORIGINAL, placeTiles, sameTiles, spotProps, WIDGETS, type Size, type Tile, type WidgetId } from '../lib/homeLayout';
import { useUndoNote } from '../lib/undoNote';
import { HOLD, swallowNextClick } from '../lib/useHold';
import { FullPage } from './FullPage';
import { MoreWindow, type MoreAction } from './MoreMenu';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { SegmentedControl } from './ui/segmented-control';

const ICONS: Record<WidgetId, LucideIcon> = { ranks: Trophy, next: Ticket, places: Bookmark, find: Compass, albums: Images, friends: Users, week: CalendarDays, visited: Gauge };
const SIZES: Record<Size, { name: string; hint: string; icon: LucideIcon }> = {
  small: { name: 'Small', hint: 'Half as wide as the screen', icon: Square },
  tall: { name: 'Tall', hint: 'Half as wide, twice as high', icon: RectangleVertical },
  wide: { name: 'Wide', hint: 'All the way across', icon: RectangleHorizontal },
};
const IDS = Object.keys(WIDGETS) as WidgetId[];
/** This close to the top or bottom, a dragged tile scrolls the page. */
const EDGE = 110;
/** Further than this and it is being dragged; less, and it was only held. */
const STILL = 10;
/** After a change the tiles slide for this many milliseconds. What is under a finger that hasn't gone this far by then slid there: they aren't aiming for it. */
const SETTLE = 150, AIMED = 24;

type Drag = { id: WidgetId; tiles: Tile[] };

/**
 * Edit Home (founder, 26 Dec 2026): hold and drag a tile to move it, tap it for every way to change it, or use its X and its size.
 * Every change is saved at once, with Undo. `render` draws a widget as Home does; here it can only be looked at.
 */
export function HomeEdit({ tiles, loose, rankings = [], render, onChange, onBack, startAdding = false }: {
  /** My albums with a ranking, newest first, for the Rankings widget. */ rankings?: { id: string; title: string }[];
  tiles: Tile[]; loose: WidgetId[]; render: (tile: Tile) => ReactNode; onChange: (tiles: Tile[]) => void; onBack: () => void; startAdding?: boolean;
}) {
  const [adding, setAdding] = useState<'list' | WidgetId | null>(startAdding ? 'list' : null), [size, setSize] = useState<Size>('small');
  const [options, setOptions] = useState<WidgetId | null>(null), [drag, setDrag] = useState<Drag | null>(null), [added, setAdded] = useState<WidgetId | null>(null);
  const [choosing, setChoosing] = useState(false);
  const { node: note, say } = useUndoNote();
  // In state, not a ref: the page over Home is drawn a moment later than this.
  const [el, setEl] = useState<HTMLUListElement | null>(null);
  const change = (text: string, next: Tile[]) => { if (sameTiles(next, tiles)) return; const was = tiles; onChange(next); say(text, () => onChange(was)); };
  const latest = useRef({ tiles, change, setOptions });
  latest.current = { tiles, change, setOptions };
  const shown = drag?.tiles ?? tiles, { placed, rows } = placeTiles(shown, loose);

  // Tiles slide to their new space. Measured against the list, so scrolling doesn't count as moving.
  const spots = useRef(new Map<string, [number, number]>()), order = shown.map((t) => t.id + t.size).join();
  useLayoutEffect(() => {
    const now = new Map<string, [number, number]>(), calm = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    for (const li of (el ? Array.from(el.children) : []) as HTMLElement[]) {
      const id = li.dataset.tile!, was = spots.current.get(id), at: [number, number] = [li.offsetLeft, li.offsetTop];
      now.set(id, at);
      if (was && !calm && (was[0] !== at[0] || was[1] !== at[1])) li.animate?.([{ transform: `translate(${was[0] - at[0]}px, ${was[1] - at[1]}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
    spots.current = now;
  }, [order, el]);
  // A new one goes last, which can be off the screen.
  useEffect(() => { if (added) { el?.querySelector(`[data-tile="${added}"]`)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); setAdded(null); } }, [added, el]);

  useEffect(() => {
    if (!el) return;
    let timer = 0, frame = 0, down: { id: WidgetId; x: number; y: number } | null = null, ghost: HTMLElement | null = null, over: WidgetId | null = null, changed: { x: number; y: number; at: number } | null = null;
    let held: { id: WidgetId; tiles: Tile[]; x: number; y: number; from: { x: number; y: number }; moved: boolean } | null = null;
    const scroller = el.closest<HTMLElement>('.overflow-y-auto');
    const follow = () => {
      if (!held) return;
      const h = held, page = scroller?.getBoundingClientRect(), by = !page || !h.moved ? 0 : h.y < page.top + EDGE ? h.y - page.top - EDGE : h.y > page.bottom - EDGE ? h.y - page.bottom + EDGE : 0;
      if (by) scroller!.scrollTop += Math.max(-12, Math.min(12, by / 5));
      if (ghost) ghost.style.transform = `translate(${h.x - h.from.x}px, ${h.y - h.from.y}px) scale(1.03)`;
      const box = el.getBoundingClientRect(), x = h.x - box.left, y = h.y - box.top;
      const on = (Array.from(el.children) as HTMLElement[]).find((li) => x >= li.offsetLeft && x < li.offsetLeft + li.offsetWidth && y >= li.offsetTop && y < li.offsetTop + li.offsetHeight);
      const id = (on?.dataset.tile ?? null) as WidgetId | null;
      // Once for each tile it comes over. The one that slides under the finger because of that doesn't count until the finger goes to another.
      const settling = !!changed && performance.now() - changed.at < SETTLE;
      if (changed && !settling) { if (Math.hypot(h.x - changed.x, h.y - changed.y) < AIMED) over = id; changed = null; }
      if (h.moved && !settling && id !== over) {
        over = id;
        if (id && id !== h.id) {
          changed = { x: h.x, y: h.y, at: performance.now() };
          h.tiles = moveTile(h.tiles, h.id, h.tiles.findIndex((t) => t.id === id));
          setDrag({ id: h.id, tiles: h.tiles });
        }
      }
      frame = requestAnimationFrame(follow);
    };
    const lift = () => {
      const li = down && el.querySelector<HTMLElement>(`[data-tile="${down.id}"]`);
      if (!down || !li) return;
      navigator.vibrate?.(15);
      const box = li.getBoundingClientRect();
      ghost = li.cloneNode(true) as HTMLElement;
      ghost.setAttribute('aria-hidden', 'true'); ghost.setAttribute('inert', ''); ghost.className = 'home-ghost grid'; delete ghost.dataset.tile;
      Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`, margin: '0' });
      document.body.append(ghost);
      over = down.id;
      held = { id: down.id, tiles: latest.current.tiles, x: down.x, y: down.y, from: { x: down.x, y: down.y }, moved: false };
      setDrag({ id: down.id, tiles: held.tiles });
      frame = requestAnimationFrame(follow);
    };
    const start = (e: PointerEvent) => {
      const at = e.target as Element, id = at.closest<HTMLElement>('[data-tile]')?.dataset.tile as WidgetId | undefined;
      if (e.button || !id || held || at.closest('[data-tool]')) return;
      down = { id, x: e.clientX, y: e.clientY };
      window.clearTimeout(timer); timer = window.setTimeout(lift, HOLD);
    };
    // While dragging, the page underneath stays still. Only a listener that may refuse scrolling can do that.
    const still = (e: TouchEvent) => { if (held) e.preventDefault(); };
    const move = (e: PointerEvent) => {
      if (held) { held.x = e.clientX; held.y = e.clientY; if (Math.hypot(held.x - held.from.x, held.y - held.from.y) > STILL) held.moved = true; return; }
      // One that moves first is scrolling.
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 9) { window.clearTimeout(timer); down = null; }
    };
    const end = (e: Event) => {
      const h = held;
      window.clearTimeout(timer); cancelAnimationFrame(frame); down = null; held = null;
      ghost?.remove(); ghost = null;
      if (!h) return;
      setDrag(null);
      if (e.type !== 'pointerup') return;
      swallowNextClick();
      if (h.moved) latest.current.change(`Moved ${WIDGETS[h.id].title}`, h.tiles); else latest.current.setOptions(h.id);
    };
    const menu = (e: Event) => e.preventDefault();
    el.addEventListener('pointerdown', start); el.addEventListener('touchmove', still, { passive: false }); el.addEventListener('contextmenu', menu);
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    return () => {
      window.clearTimeout(timer); cancelAnimationFrame(frame); ghost?.remove();
      el.removeEventListener('pointerdown', start); el.removeEventListener('touchmove', still); el.removeEventListener('contextmenu', menu);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end);
    };
  }, [el]);

  const remove = (id: WidgetId) => change(`${WIDGETS[id].title} is off Home`, tiles.filter((t) => t.id !== id));
  const resize = (id: WidgetId, to: Size) => change(`${WIDGETS[id].title} is ${SIZES[to].name.toLowerCase()} now`, tiles.map((t) => t.id === id ? { ...t, size: to } : t));
  const actionsFor = (id: WidgetId): MoreAction[] => {
    const at = tiles.findIndex((t) => t.id === id), now = tiles[at]?.size;
    return [
      ...(id === 'ranks' && rankings.length > 1 ? [{ label: 'Choose the ranking', hint: rankings.find((r) => r.id === tiles[at]?.of)?.title ?? 'Always the newest', icon: Trophy, onChoose: () => setChoosing(true) }] : []),
      ...WIDGETS[id].sizes.filter((s) => s !== now).map((s) => ({ label: `Make it ${SIZES[s].name.toLowerCase()}`, hint: SIZES[s].hint, icon: SIZES[s].icon, onChoose: () => resize(id, s) })),
      ...(at > 0 ? [{ label: 'Move up', icon: ArrowUp, onChoose: () => change(`Moved ${WIDGETS[id].title}`, moveTile(tiles, id, at - 1)) }] : []),
      ...(at < tiles.length - 1 ? [{ label: 'Move down', icon: ArrowDown, onChoose: () => change(`Moved ${WIDGETS[id].title}`, moveTile(tiles, id, at + 1)) }] : []),
      { label: 'Take off Home', hint: 'You can add it again', icon: MinusCircle, danger: true, onChoose: () => remove(id) },
    ];
  };
  const isOn = (id: WidgetId) => tiles.some((t) => t.id === id);
  const choose = (id: WidgetId) => { setSize(WIDGETS[id].sizes.includes('wide') ? 'wide' : WIDGETS[id].sizes[0]); setAdding(id); };
  const chosen = adding && adding !== 'list' ? adding : null, preview = chosen && placeTiles([{ id: chosen, size }], loose);

  return <FullPage title="Edit Home" onBack={onBack} action={<button type="button" className="btn-primary" onClick={onBack}>Done</button>} note={note}
    footer={<div className="flex flex-wrap items-center justify-center gap-2"><button type="button" className="btn-ai-soft min-w-0 flex-1 whitespace-nowrap" onClick={() => setAdding('list')}><Plus size={18} aria-hidden />Add a widget</button>
      {!sameTiles(tiles, ORIGINAL) && <button type="button" className="btn-ghost whitespace-nowrap" onClick={() => change('Back to the original', ORIGINAL)}><RotateCcw size={18} aria-hidden />Original</button>}</div>}>
    <p className="mb-4 mt-2 text-small text-muted-foreground">Hold and drag to move. Tap a tile for more ways to change it. Invites always show at the top.</p>
    <ul ref={setEl} aria-label="On your Home" className="home-grid home-editing relative select-none" style={gridStyle(rows)}>{placed.map((t, i) => { const { title, sizes } = WIDGETS[t.id], next = sizes[(sizes.indexOf(t.size) + 1) % sizes.length];
      return <li key={t.id} data-tile={t.id} className="relative grid min-w-0" {...spotProps(t)}>
        <div className={`relative grid min-w-0 rounded-lg ${drag?.id === t.id ? 'opacity-40 ring-4 ring-primary' : drag ? 'photo-wiggle' : ''}`} style={drag ? { animationDelay: `${(i % 5) * -70}ms` } : undefined}>
          <div {...{ inert: '' }} aria-hidden className="pointer-events-none grid min-w-0">{render(t)}</div>
          <button type="button" aria-label={`${title}, ${SIZES[t.size].name.toLowerCase()}. Change it`} aria-haspopup="dialog" className="photo-press absolute inset-0 rounded-lg [-webkit-touch-callout:none]" onClick={() => setOptions(t.id)} />
          <button type="button" data-tool aria-label={`Take ${title} off Home`} className="home-off" onClick={() => remove(t.id)}><span><X size={16} strokeWidth={2.6} aria-hidden /></span></button>
          <button type="button" data-tool aria-label={`${title} is ${SIZES[t.size].name.toLowerCase()}. Make it ${SIZES[next].name.toLowerCase()}`} className="btn-outline btn-sm absolute bottom-2 right-2 shadow-1" onClick={() => resize(t.id, next)}>{SIZES[t.size].name}</button>
        </div></li>; })}</ul>
    {!tiles.length && <p className="rounded-lg border-2 border-dashed border-border p-6 text-center text-body text-muted-foreground">Nothing on your Home yet. Add a widget to start.</p>}

    {options && isOn(options) && <MoreWindow title={WIDGETS[options].title} about={WIDGETS[options].about} actions={actionsFor(options)} onClose={() => setOptions(null)} />}
    {choosing && <MoreWindow title="Which ranking?" about="It shows on your Home." onClose={() => setChoosing(false)} actions={[undefined, ...rankings].map((r): MoreAction => ({ label: r?.title ?? 'Always the newest', icon: tiles.find((t) => t.id === 'ranks')?.of === r?.id ? Check : Trophy,
      onChoose: () => change(r ? `Home shows ${r.title}` : 'Home shows your newest ranking', tiles.map((t) => t.id === 'ranks' ? { id: t.id, size: t.size, ...(r ? { of: r.id } : {}) } : t)) }))} />}
    {adding && <Dialog open onOpenChange={(open) => { if (!open) setAdding(null); }}>
      {chosen && preview ? <DialogContent key="size" className="max-w-sm">
        <DialogHeader><div className="flex items-center gap-3"><button type="button" className="page-round" aria-label="All widgets" onClick={() => setAdding('list')}><ChevronLeft size={24} aria-hidden /></button><DialogTitle>{WIDGETS[chosen].title}</DialogTitle></div>
          <DialogDescription>{WIDGETS[chosen].about}. Which size suits you?</DialogDescription></DialogHeader>
        <SegmentedControl ariaLabel="Size" value={size} onChange={setSize} options={WIDGETS[chosen].sizes.map((s) => ({ value: s, label: SIZES[s].name }))} className="w-full auto-cols-fr" />
        <div className="home-preview"><div {...{ inert: '' }} aria-hidden className="home-grid home-editing pointer-events-none w-full" style={gridStyle(preview.rows)}>
          <div className={`grid min-w-0 ${size === 'wide' ? '' : 'mx-auto w-[calc(50%-4px)]'}`} style={{ gridColumn: '1 / 3', gridRow: `1 / span ${size === 'tall' ? 2 : 1}` }}>{render({ id: chosen, size })}</div></div></div>
        <button type="button" className="btn-primary w-full" onClick={() => { change(`${WIDGETS[chosen].title} is on Home`, [...tiles, { id: chosen, size }]); setAdded(chosen); setAdding(null); }}>Add to Home</button>
      </DialogContent> : <DialogContent key="list" className="max-w-sm" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Add a widget</DialogTitle></DialogHeader>
        <ul className="-mx-2 grid gap-1">{[...IDS.filter((id) => !isOn(id)), ...IDS.filter(isOn)].map((id) => { const Icon = ICONS[id], { title, about } = WIDGETS[id], on = isOn(id);
          const words = <><Icon size={22} className={`shrink-0 ${on ? 'text-muted-foreground' : 'text-ai'}`} aria-hidden /><span className="min-w-0 flex-1"><span className="block text-label">{title}</span><span className="block text-small text-muted-foreground">{about}</span></span></>;
          return <li key={id}>{on ? <div className="flex min-h-[56px] items-center gap-3 px-3 py-2">{words}<span className="flex shrink-0 items-center gap-1 text-small text-muted-foreground"><Check size={16} aria-hidden />On Home</span></div>
            : <button type="button" className="flex min-h-[56px] w-full items-center gap-3 rounded-md bg-ai-soft px-3 py-2 text-left" onClick={() => choose(id)}>{words}<Plus size={20} className="shrink-0 text-ai" aria-hidden /></button>}</li>; })}</ul>
      </DialogContent>}
    </Dialog>}
  </FullPage>;
}
