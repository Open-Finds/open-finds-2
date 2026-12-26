import { useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';

/** How long a hold takes, everywhere. */
export const HOLD = 400;

/**
 * A hold opens a window right under the finger. The tap that ends the hold must not press what has just appeared there:
 * on the mock-up it pressed Delete (26 Dec 2026). Call this as the finger lifts.
 */
export function swallowNextClick() {
  const stop = (e: Event) => { e.preventDefault(); e.stopPropagation(); done(); };
  const done = () => { window.clearTimeout(timer); window.removeEventListener('click', stop, true); window.removeEventListener('pointerdown', done, true); };
  const timer = window.setTimeout(done, 400);
  window.addEventListener('click', stop, true);
  // A new touch is a tap of its own.
  window.addEventListener('pointerdown', done, true);
}

/** Tap to open; press and hold (or right-click, or the menu key) for `onHold`: the same options as its "…". Spread onto a button. */
export function useHold(onOpen: () => void, onHold?: () => void) {
  const timer = useRef<number>();
  const from = useRef<{ x: number; y: number } | null>(null);
  /** The options are open, and the finger is still down. */
  const held = useRef(false);
  const stop = () => { window.clearTimeout(timer.current); from.current = null; };
  const hold = () => {
    stop(); held.current = true; navigator.vibrate?.(15);
    // The finger may lift anywhere: a window is over the button by now.
    const lift = (e: Event) => {
      window.removeEventListener('pointerup', lift, true); window.removeEventListener('pointercancel', lift, true);
      held.current = false;
      if (e.type === 'pointerup') swallowNextClick();
    };
    window.addEventListener('pointerup', lift, true); window.addEventListener('pointercancel', lift, true);
    onHold!();
  };
  return {
    'aria-keyshortcuts': onHold ? 'Shift+F10' : undefined,
    onPointerDown: (e: PointerEvent) => { if (!onHold || e.button) return; held.current = false; from.current = { x: e.clientX, y: e.clientY }; window.clearTimeout(timer.current); timer.current = window.setTimeout(hold, HOLD); },
    // Scrolling the list is not holding.
    onPointerMove: (e: PointerEvent) => { if (from.current && Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 10) stop(); },
    onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
    // A phone sends one in the middle of a hold too.
    onContextMenu: (e: MouseEvent) => { if (!onHold) return; e.preventDefault(); if (held.current) return; if (from.current) hold(); else onHold(); },
    onKeyDown: (e: KeyboardEvent) => { if (onHold && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) { e.preventDefault(); onHold(); } },
    onClick: () => { if (!held.current) onOpen(); },
  };
}
