import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';

/** How far (px) the finger must pull past the top before letting go reloads. */
export const PULL_TRIGGER = 80;

/** True when the touch started inside something that scrolls on its own and isn't at its top (a list in a dialog). */
function insideScrolledBox(el: EventTarget | null): boolean {
  let node = el instanceof Element ? el : null;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight && node.scrollTop > 0) return true;
    node = node.parentElement;
  }
  return false;
}

/** A dialog, sheet or menu is open (they lock the page), so the page shouldn't reload under it. */
function dialogOpen(): boolean {
  return !!document.querySelector('[role="dialog"], [role="alertdialog"]') || document.body.style.overflow === 'hidden';
}

/**
 * Pull down from the very top of any page to reload it (founder, 9 Dec). A
 * spinning arrow follows the finger and spins while the page reloads.
 */
export function PullToRefresh({ onRefresh = () => window.location.reload() }: { onRefresh?: () => void }) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const start = useRef<number | null>(null);
  const pullRef = useRef(0);

  useEffect(() => {
    const onStart = (e: TouchEvent) => {
      if (refreshing || e.touches.length !== 1 || window.scrollY > 0 || dialogOpen() || insideScrolledBox(e.target)) { start.current = null; return; }
      start.current = e.touches[0].clientY;
    };
    const onMove = (e: TouchEvent) => {
      if (start.current === null) return;
      const dy = e.touches[0].clientY - start.current;
      if (dy <= 0 || window.scrollY > 0) { pullRef.current = 0; setPull(0); return; }
      // Resistance, so the arrow moves slower than the finger.
      pullRef.current = Math.min(dy * 0.5, PULL_TRIGGER * 1.5);
      setPull(pullRef.current);
    };
    const onEnd = () => {
      if (start.current === null) return;
      start.current = null;
      if (pullRef.current >= PULL_TRIGGER) {
        setRefreshing(true);
        setPull(PULL_TRIGGER);
        // A moment of spinning, so it's clear the page is reloading.
        window.setTimeout(onRefresh, 350);
      } else setPull(0);
      pullRef.current = 0;
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, [refreshing, onRefresh]);

  if (!pull && !refreshing) return null;
  const ready = pull >= PULL_TRIGGER;
  return <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center"
    style={{ transform: `translateY(calc(env(safe-area-inset-top, 0px) + ${pull - 40}px))`, transition: start.current === null ? 'transform 200ms ease-out' : 'none' }}>
    <div role="status" aria-label={refreshing ? 'Reloading' : ready ? 'Let go to reload' : 'Pull to reload'}
      className="flex size-10 items-center justify-center rounded-full border border-border bg-card text-primary-text shadow-2">
      <RefreshCw size={20} aria-hidden className={refreshing ? 'animate-spin motion-reduce:animate-none' : ''}
        style={refreshing ? undefined : { transform: `rotate(${Math.round((pull / PULL_TRIGGER) * 270)}deg)`, opacity: Math.min(1, pull / PULL_TRIGGER + 0.3) }} />
    </div>
  </div>;
}
