import { useImperativeHandle, useRef, useState, forwardRef, type ReactNode, type PointerEvent } from 'react';
import { Bookmark, X } from 'lucide-react';

/** How far a card must be dragged to count, in px. Less springs back. */
export const SWIPE_DISTANCE = 80;
const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export type SwipeCardHandle = { /** Sends a picture of the card off to one side, before the next one takes its place. */ flyOut: (to: 'left' | 'right') => void };

/**
 * A card that can be dragged left (skip) or right (save). Up and down still scroll the page, and a drag never counts as
 * a tap on the card. Give it a new `key` for each place. The Save and Skip buttons do the same without dragging.
 */
export const SwipeCard = forwardRef<SwipeCardHandle, {
  label: string; onSwipe: (to: 'left' | 'right') => void; onTap: () => void; className?: string; children: ReactNode;
}>(function SwipeCard({ label, onSwipe, onTap, className = '', children }, ref) {
  const card = useRef<HTMLElement>(null);
  const from = useRef<{ id: number; x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const [dx, setDx] = useState(0);
  const [holding, setHolding] = useState(false);

  const flyOut = (to: 'left' | 'right') => {
    const el = card.current, box = el?.parentElement;
    if (!el || !box || typeof el.animate !== 'function' || calm()) return;
    const ghost = el.cloneNode(true) as HTMLElement;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    Object.assign(ghost.style, { position: 'absolute', inset: '0 0 auto', zIndex: '1', pointerEvents: 'none', transition: 'none' });
    box.appendChild(ghost);
    const out = (to === 'right' ? 1 : -1) * (box.clientWidth + 80);
    const run = ghost.animate([{ transform: el.style.transform || 'none', opacity: 1 }, { transform: `translateX(${out}px) rotate(${to === 'right' ? 12 : -12}deg)`, opacity: 0 }],
      { duration: 260, easing: 'ease-in' });
    run.onfinish = run.oncancel = () => ghost.remove();
  };
  useImperativeHandle(ref, () => ({ flyOut }));

  const start = (e: PointerEvent) => {
    dragged.current = false;
    if (e.button !== 0 || !e.isPrimary) return;
    from.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const move = (e: PointerEvent) => {
    const at = from.current;
    if (!at || at.id !== e.pointerId) return;
    const x = e.clientX - at.x;
    if (!dragged.current) {
      if (Math.abs(x) < 10 || Math.abs(x) <= Math.abs(e.clientY - at.y)) return;
      dragged.current = true;
      setHolding(true);
      card.current?.setPointerCapture?.(e.pointerId);
    }
    setDx(x);
  };
  const end = (e: PointerEvent, cancelled = false) => {
    const at = from.current;
    if (!at || at.id !== e.pointerId) return;
    from.current = null;
    setHolding(false);
    const x = e.clientX - at.x;
    if (!cancelled && dragged.current && Math.abs(x) >= SWIPE_DISTANCE) onSwipe(x > 0 ? 'right' : 'left');
    else setDx(0);
  };

  const strength = Math.min(1, Math.abs(dx) / SWIPE_DISTANCE);
  const stamp = 'absolute top-4 z-10 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-label shadow-2';
  return (
    <article ref={card} aria-label={label} className={`relative cursor-pointer touch-pan-y select-none ${holding ? '' : 'transition-transform duration-200 motion-reduce:transition-none'} ${className}`}
      style={dx ? { transform: `translateX(${dx}px) rotate(${dx / 28}deg)` } : undefined}
      onPointerDown={start} onPointerMove={move} onPointerUp={(e) => end(e)} onPointerCancel={(e) => end(e, true)}
      onDragStart={(e) => e.preventDefault()}
      onClickCapture={(e) => { if (dragged.current) { dragged.current = false; e.preventDefault(); e.stopPropagation(); } }}
      onClick={onTap}>
      {dx > 20 && <span aria-hidden style={{ opacity: strength }} className={`${stamp} left-4 bg-primary text-primary-foreground`}><Bookmark size={18} />Save</span>}
      {dx < -20 && <span aria-hidden style={{ opacity: strength }} className={`${stamp} right-4 bg-ai-soft text-ai-soft-foreground`}><X size={18} />Skip</span>}
      {children}
    </article>
  );
});
