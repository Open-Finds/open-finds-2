import { useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';

/** Tap to open; press and hold (or right-click, or the menu key) for `onHold`. Spread onto a button. */
export function useHold(onOpen: () => void, onHold?: () => void) {
  const timer = useRef<number>();
  const from = useRef<{ x: number; y: number } | null>(null);
  /** The hold opened the menu, so the tap that ends it must not open the album too. */
  const held = useRef(false);
  const stop = () => { window.clearTimeout(timer.current); from.current = null; };
  // A phone's long press can bring both the timer and a context menu: opening the same menu twice is harmless.
  const hold = () => { if (!onHold) return; if (!held.current) navigator.vibrate?.(15); held.current = true; stop(); onHold(); };
  return {
    'aria-keyshortcuts': onHold ? 'Shift+F10' : undefined,
    onPointerDown: (e: PointerEvent) => { if (!onHold) return; held.current = false; from.current = { x: e.clientX, y: e.clientY }; window.clearTimeout(timer.current); timer.current = window.setTimeout(hold, 500); },
    // Scrolling the list is not holding.
    onPointerMove: (e: PointerEvent) => { if (from.current && Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 10) stop(); },
    onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
    onContextMenu: (e: MouseEvent) => { if (!onHold) return; e.preventDefault(); if (!from.current) held.current = false; hold(); },
    onKeyDown: (e: KeyboardEvent) => { if (onHold && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) { e.preventDefault(); held.current = false; hold(); } },
    onClick: () => { if (held.current) { held.current = false; return; } onOpen(); },
  };
}
