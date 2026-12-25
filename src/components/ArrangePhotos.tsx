import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { mosaic, type Shot } from '../lib/albums';
import { Media } from './Media';

const WIDE = { 1: '', 2: 'col-span-2', 3: 'col-span-3' }, HIGH = { 1: '', 2: 'row-span-2' };
const HOLD = 220;

/**
 * The album's own layout, with photos that swap places (founder, 25 Dec 2026: "add the better photo in the bigger space").
 * Tap one, then the space it should have; or hold it and drag it there.
 */
export function ArrangePhotos({ shots, link, label, onSwap }: { shots: Shot[]; link: (photo: string) => string | null | undefined; label: string; onSwap: (a: string, b: string) => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; over: string | null } | null>(null);
  const list = useRef<HTMLUListElement>(null), timer = useRef<number>();
  /** Where the finger went down, and whether it is dragging: read by listeners that outlive a render. */
  const from = useRef<{ id: string; x: number; y: number; dragging: boolean; over: string | null } | null>(null);
  /** The tap that ends a drag is not a tap. */
  const dragged = useRef(false);
  const swap = useRef(onSwap);
  swap.current = onSwap;
  useEffect(() => {
    const el = list.current!;
    // While dragging, the page underneath stays still. Only a listener that may refuse scrolling can do that.
    const still = (e: TouchEvent) => { if (from.current?.dragging) e.preventDefault(); };
    const move = (e: globalThis.PointerEvent) => {
      const f = from.current;
      if (!f) return;
      if (!f.dragging) {
        if (Math.hypot(e.clientX - f.x, e.clientY - f.y) < 8) return;
        // A finger that moves before the hold is scrolling; a mouse is dragging at once.
        if (e.pointerType !== 'mouse') { window.clearTimeout(timer.current); from.current = null; return; }
        window.clearTimeout(timer.current); f.dragging = true; setPicked(null);
      }
      const under = document.elementFromPoint?.(e.clientX, e.clientY)?.closest<HTMLElement>('[data-photo]');
      f.over = under && el.contains(under) && under.dataset.photo !== f.id ? under.dataset.photo! : null;
      setDrag({ id: f.id, x: e.clientX - f.x, y: e.clientY - f.y, over: f.over });
    };
    const end = (e: Event) => {
      const f = from.current;
      window.clearTimeout(timer.current); from.current = null; setDrag(null);
      if (!f?.dragging) return;
      dragged.current = true; window.setTimeout(() => { dragged.current = false; }, 50);
      if (e.type === 'pointerup' && f.over) swap.current(f.id, f.over);
    };
    el.addEventListener('touchmove', still, { passive: false });
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    return () => { window.clearTimeout(timer.current); el.removeEventListener('touchmove', still); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); };
  }, []);
  const down = (e: PointerEvent, id: string) => {
    if (e.button) return;
    from.current = { id, x: e.clientX, y: e.clientY, dragging: false, over: null };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { if (!from.current) return; from.current.dragging = true; navigator.vibrate?.(15); setPicked(null); setDrag({ id, x: 0, y: 0, over: null }); }, HOLD);
  };
  const tap = (id: string) => {
    if (dragged.current) return;
    if (picked && picked !== id) onSwap(picked, id);
    setPicked(picked ? null : id);
  };
  const sizes = mosaic(shots.length), number = (id: string | null) => shots.findIndex((s) => s.id === id) + 1;
  return <ul ref={list} aria-label={label} className="grid select-none auto-rows-[calc((min(100vw,42rem)-2.5rem)/3)] grid-flow-dense grid-cols-3 gap-1">{shots.map((p, i) => {
    const { w, h } = sizes[i], url = link(p.photo), moving = drag?.id === p.id, big = w > 1 || h > 1;
    const target = drag ? drag.over === p.id : !!picked && picked !== p.id;
    return <li key={p.id} className={`min-w-0 ${WIDE[w]} ${HIGH[h]} ${moving ? 'relative z-10' : ''}`}>
      <button type="button" data-photo={p.id} aria-pressed={picked === p.id} onPointerDown={(e) => down(e, p.id)} onContextMenu={(e) => e.preventDefault()} onClick={() => tap(p.id)}
        aria-label={picked && picked !== p.id ? `Swap photo ${number(picked)} with photo ${i + 1}` : `Move photo ${i + 1} of ${shots.length}${big ? ', a big space' : ''}`}
        style={moving ? { transform: `translate(${drag!.x}px, ${drag!.y}px) scale(.9)`, pointerEvents: 'none' } : undefined}
        className={`relative block size-full overflow-hidden rounded-sm bg-muted [-webkit-touch-callout:none] ${moving ? 'opacity-90 shadow-3' : ''} ${picked === p.id ? 'ring-4 ring-primary' : target ? 'ring-2 ring-info' : ''}`}>
        {url && <Media name={p.photo} url={url} className="pointer-events-none size-full object-cover" />}
        <span aria-hidden className="absolute left-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-card text-small font-bold tabular-nums text-foreground shadow-1">{i + 1}</span>
      </button></li>;
  })}</ul>;
}
