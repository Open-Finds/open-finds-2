import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import { cn } from '../lib/utils';

/** How wide the Remove button is when the row has slid over. */
const WIDE = 96;
const SHOWN = 'unsaved:row-swipe-shown';

/**
 * A row that slides left to show Remove, like messages in other apps (founder, 29 Dec 2026). A swipe can't be seen, so it is
 * only ever a shortcut: Remove must also be in what a tap on the row opens. `hint`: slides over a little by itself, once
 * on each phone. `still`: the row is being dragged, so it doesn't slide.
 */
export function SwipeRow({ open, onOpen, onRemove, label, hint, still, className, children }: {
  open: boolean; onOpen: (open: boolean) => void; onRemove: () => void; label: string; hint?: boolean; still?: boolean; className?: string; children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null), from = useRef<{ x: number; y: number; start: number } | null>(null), swiped = useRef(false);
  const [by, setBy] = useState<number | null>(null);
  const [peek, setPeek] = useState(false);
  const latest = useRef(onOpen); latest.current = onOpen;

  useEffect(() => {
    if (!hint || !box.current?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    try { if (localStorage.getItem(SHOWN)) return; } catch { return; }
    let back = 0;
    const go = window.setTimeout(() => {
      try { localStorage.setItem(SHOWN, '1'); } catch { /* It only shows again. */ }
      setPeek(true); back = window.setTimeout(() => setPeek(false), 1100);
    }, 700);
    return () => { window.clearTimeout(go); window.clearTimeout(back); setPeek(false); };
  }, [hint]);

  // A touch anywhere else closes it.
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) latest.current(false); };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [open]);

  const left = still ? 0 : by ?? (open || peek ? -WIDE : 0);
  const slide = by === null ? 'transition-[transform,width] duration-200 ease-out motion-reduce:transition-none' : '';
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const f = from.current;
    if (!f || still) return;
    const x = e.clientX - f.x, y = e.clientY - f.y;
    if (!swiped.current) {
      if (Math.hypot(x, y) < 10) return;
      // Up or down is scrolling, or dragging.
      if (Math.abs(x) <= Math.abs(y)) { from.current = null; return; }
      swiped.current = true; e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    setBy(Math.max(-WIDE, Math.min(0, f.start + x)));
  };
  const end = (e: PointerEvent<HTMLDivElement>) => {
    const f = from.current;
    from.current = null; setBy(null);
    if (f && swiped.current && e.type === 'pointerup') onOpen(f.start + e.clientX - f.x < -WIDE / 2);
  };
  return <div ref={box} className="relative overflow-hidden">
    <div className={cn('touch-pan-y', slide, className)} style={left ? { transform: `translateX(${left}px)` } : undefined}
      onPointerDown={(e) => { swiped.current = false; setPeek(false); from.current = e.button || (e.target as Element).closest('[data-grip]') ? null : { x: e.clientX, y: e.clientY, start: open ? -WIDE : 0 }; }}
      onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      // The end of a swipe is not a tap, and a tap on a row that is open only closes it.
      onClickCapture={(e) => { if (!swiped.current && !open) return; if (!swiped.current) onOpen(false); swiped.current = false; e.preventDefault(); e.stopPropagation(); }}>{children}</div>
    <button type="button" data-still aria-label={label} aria-hidden={!open || undefined} tabIndex={open ? 0 : -1} onClick={onRemove}
      className={cn('absolute inset-y-0 right-0 overflow-hidden rounded-md bg-destructive text-small font-semibold text-destructive-foreground', slide)} style={{ width: -left, visibility: left || by !== null ? 'visible' : undefined }}>
      <span className="absolute inset-y-0 right-0 flex w-24 flex-col items-center justify-center gap-1"><Trash2 size={20} aria-hidden />Remove</span></button>
  </div>;
}
