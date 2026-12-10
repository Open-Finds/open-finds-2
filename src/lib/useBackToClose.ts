import { useEffect, useRef } from 'react';

type OverlayState = { overlayDepth?: number } | null;
const depthOf = (state: unknown) => ((state as OverlayState)?.overlayDepth ?? 0);

/**
 * The phone's Back closes this overlay instead of leaving the screen (or the app). While `open`, it adds one
 * history entry (same address, so the router doesn't move); Back removes it and calls `onClose`. Overlays
 * stack: Back closes only the top one. Closed another way (slide down, a button), the entry is taken back off,
 * unless something has navigated on since (then it is left alone, so that navigation isn't undone).
 */
export function useBackToClose(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const depth = depthOf(window.history.state) + 1;
    window.history.pushState({ ...(window.history.state ?? {}), overlayDepth: depth }, '');
    let popped = false;
    const onPop = (event: PopStateEvent) => {
      if (depthOf(event.state) < depth) { popped = true; close.current(); }
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (!popped && depthOf(window.history.state) === depth) window.history.back();
    };
  }, [open]);
}
