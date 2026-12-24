import { useImperativeHandle, useRef, forwardRef, type ReactNode, type PointerEvent } from 'react';
import { BookOpen, Bookmark, X } from 'lucide-react';

/** How far a card must be dragged to count, in px, when it is let go gently. Less springs back. */
export const SWIPE_DISTANCE = 80;
/** A quick flick counts from this far, at this speed (px per ms). */
export const FLICK_DISTANCE = 24;
export const FLICK_SPEED = 0.4;
/** Speed is measured over the last moments of the drag, not its slow start. */
const RECENT_MS = 100;
const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export type SwipeCardHandle = { /** Sends a picture of the card off to one side, before the next one takes its place. */ flyOut: (to: 'left' | 'right') => void };

/**
 * A card that can be dragged or flicked left (skip) or right (save, or open). Up and down still scroll the page, and a
 * drag never counts as a tap on the card. Give it a new `key` for each place. The buttons do the same without dragging.
 * `behind`: the next card, waiting under this one; it can't be touched or read out until it comes forward.
 */
export const SwipeCard = forwardRef<SwipeCardHandle, {
  label: string; rightLabel?: 'Save' | 'Open'; behind?: boolean; onSwipe: (to: 'left' | 'right') => void; onTap: () => void; className?: string; children: ReactNode;
}>(function SwipeCard({ label, rightLabel = 'Save', behind = false, onSwipe, onTap, className = '', children }, ref) {
  const card = useRef<HTMLElement>(null);
  const right = useRef<HTMLSpanElement>(null);
  const left = useRef<HTMLSpanElement>(null);
  const from = useRef<{ id: number; x: number; y: number } | null>(null);
  const trail = useRef<{ x: number; t: number }[]>([]);
  const dragged = useRef(false);

  // The card is moved directly, not by redrawing the page for every movement of the finger.
  const place = (dx: number, holding: boolean) => {
    const el = card.current;
    if (!el) return;
    el.style.transition = holding ? 'none' : '';
    el.style.transform = dx ? `translate3d(${dx}px,0,0) rotate(${dx / 28}deg)` : '';
    const strength = (n: number) => String(Math.min(1, Math.max(0, n - 20) / (SWIPE_DISTANCE - 20)));
    if (right.current) right.current.style.opacity = strength(dx);
    if (left.current) left.current.style.opacity = strength(-dx);
  };

  const flyOut = (to: 'left' | 'right') => {
    const el = card.current, box = el?.parentElement;
    if (!el || !box || typeof el.animate !== 'function' || calm()) return;
    const ghost = el.cloneNode(true) as HTMLElement;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    Object.assign(ghost.style, { position: 'absolute', inset: '0', zIndex: '2', pointerEvents: 'none', transition: 'none' });
    box.appendChild(ghost);
    const out = (to === 'right' ? 1 : -1) * (box.clientWidth + 80);
    // Fast at once, so the card leaves with the finger instead of hesitating.
    const run = ghost.animate([{ transform: el.style.transform || 'none' }, { transform: `translate3d(${out}px,0,0) rotate(${to === 'right' ? 12 : -12}deg)` }],
      { duration: 220, easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)', fill: 'forwards' });
    run.onfinish = run.oncancel = () => ghost.remove();
  };
  useImperativeHandle(ref, () => ({ flyOut }));

  const start = (e: PointerEvent) => {
    dragged.current = false;
    if (behind || e.button !== 0 || !e.isPrimary) return;
    from.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    trail.current = [{ x: 0, t: e.timeStamp }];
  };
  const move = (e: PointerEvent) => {
    const at = from.current;
    if (!at || at.id !== e.pointerId) return;
    const x = e.clientX - at.x;
    if (!dragged.current) {
      if (Math.abs(x) < 8 || Math.abs(x) <= Math.abs(e.clientY - at.y)) return;
      dragged.current = true;
      card.current?.setPointerCapture?.(e.pointerId);
    }
    trail.current = [...trail.current.filter((p) => e.timeStamp - p.t <= RECENT_MS), { x, t: e.timeStamp }];
    place(x, true);
  };
  const end = (e: PointerEvent, cancelled = false) => {
    const at = from.current;
    if (!at || at.id !== e.pointerId) return;
    from.current = null;
    if (!dragged.current) return;
    const x = e.clientX - at.x;
    const first = trail.current.find((p) => e.timeStamp - p.t <= RECENT_MS);
    const speed = first ? (x - first.x) / Math.max(1, e.timeStamp - first.t) : 0;
    const flick = Math.abs(speed) >= FLICK_SPEED;
    // A flick back towards the middle is a change of mind, however far the card had gone.
    const counts = flick ? Math.sign(speed) === Math.sign(x) && Math.abs(x) >= FLICK_DISTANCE : Math.abs(x) >= SWIPE_DISTANCE;
    if (cancelled || !counts) { place(0, false); return; }
    navigator.vibrate?.(10);
    onSwipe(x > 0 ? 'right' : 'left');
  };

  const stamp = 'pointer-events-none absolute top-4 z-10 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-label opacity-0 shadow-2';
  const RightIcon = rightLabel === 'Open' ? BookOpen : Bookmark;
  return (
    <article ref={card} aria-label={label} aria-hidden={behind || undefined} {...(behind ? { inert: '' } : {})}
      className={`flex cursor-pointer touch-pan-y select-none flex-col transition-transform duration-200 ease-out motion-reduce:transition-none ${behind ? 'z-0 scale-95' : 'relative z-[1]'} ${className}`}
      // Set here, not by class: .flow-box makes every card position: relative.
      style={behind ? { position: 'absolute', inset: 0 } : undefined}
      onPointerDown={start} onPointerMove={move} onPointerUp={(e) => end(e)} onPointerCancel={(e) => end(e, true)}
      onDragStart={(e) => e.preventDefault()}
      onClickCapture={(e) => { if (dragged.current) { dragged.current = false; e.preventDefault(); e.stopPropagation(); } }}
      onClick={onTap}>
      <span ref={right} aria-hidden className={`${stamp} left-4 bg-primary text-primary-foreground`}><RightIcon size={18} />{rightLabel}</span>
      <span ref={left} aria-hidden className={`${stamp} right-4 bg-ai-soft text-ai-soft-foreground`}><X size={18} />Skip</span>
      {children}
    </article>
  );
});
