import { useRef, useState, type PointerEvent } from 'react';

/** How far (px) a drag must go, or how fast (px/ms), before letting go closes the sheet. */
export const CLOSE_DISTANCE = 100;
const CLOSE_SPEED = 0.6;

/**
 * Slide a bottom sheet down to close it. Spread `handlers` on the part people grab (handle and title),
 * and `style` on the sheet. It follows the finger down only (never up), springs back on a short drag.
 */
export function useSwipeDown(onClose: () => void) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ y: number; at: number; id: number } | null>(null);

  const end = (e: PointerEvent<HTMLElement>) => {
    const from = start.current;
    start.current = null;
    setDragging(false);
    if (!from) return;
    const distance = Math.max(0, e.clientY - from.y);
    const speed = distance / Math.max(1, e.timeStamp - from.at);
    setOffset(0);
    if (distance >= CLOSE_DISTANCE || (distance > 30 && speed > CLOSE_SPEED)) onClose();
  };

  return {
    style: offset ? { transform: `translateY(${offset}px)`, transition: dragging ? 'none' : undefined } : undefined,
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.button !== 0) return;
        // Not when grabbing a button or link: those keep their tap.
        if ((e.target as HTMLElement).closest('button, a, input')) return;
        start.current = { y: e.clientY, at: e.timeStamp, id: e.pointerId };
        setDragging(true);
        e.currentTarget.setPointerCapture?.(e.pointerId);
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        if (start.current?.id === e.pointerId) setOffset(Math.max(0, e.clientY - start.current.y));
      },
      onPointerUp: end,
      onPointerCancel: end,
      style: { touchAction: 'none' as const },
    },
  };
}
