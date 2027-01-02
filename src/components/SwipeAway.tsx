import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { cn } from '../lib/utils';

const FAR = 48;

/** A short message that a swipe left, right or down puts away (founder, 26 Dec 2026: it covered what was under it). `of`: the message, so the next one shows again. */
export function SwipeAway({ of, className, children }: { of: unknown; className?: string; children: ReactNode }) {
  const [gone, setGone] = useState<unknown>(null), from = useRef<{ x: number; y: number } | null>(null), moved = useRef(false);
  if (gone === of) return null;
  const by = (e: PointerEvent) => ({ x: e.clientX - from.current!.x, y: Math.max(0, e.clientY - from.current!.y) });
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!from.current) return;
    const { x, y } = by(e);
    if (!moved.current) {
      if (Math.hypot(x, y) < 8) return;
      moved.current = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    const side = Math.abs(x) >= y;
    e.currentTarget.style.transform = side ? `translateX(${x}px)` : `translateY(${y}px)`;
    e.currentTarget.style.opacity = String(Math.max(0.2, 1 - Math.max(Math.abs(x), y) / 200));
  };
  const end = (e: PointerEvent<HTMLDivElement>, cancelled = false) => {
    if (!from.current) return;
    const { x, y } = by(e);
    from.current = null;
    if (!cancelled && Math.max(Math.abs(x), y) >= FAR) { setGone(of); return; }
    e.currentTarget.style.transform = ''; e.currentTarget.style.opacity = '';
  };
  return <div className={cn('touch-none select-none', className)} onPointerDown={(e) => { from.current = { x: e.clientX, y: e.clientY }; moved.current = false; }}
    onPointerMove={move} onPointerUp={(e) => end(e)} onPointerCancel={(e) => end(e, true)}
    onClickCapture={(e) => { if (moved.current) { moved.current = false; e.preventDefault(); e.stopPropagation(); } }}>{children}</div>;
}
