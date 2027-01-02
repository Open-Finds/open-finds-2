import { useEffect } from 'react';

/** Taller than any browser bar that comes and goes, shorter than any phone keyboard. */
const KEYBOARD_PX = 150;
const typing = () => !!document.activeElement?.matches('input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=file]),textarea,[contenteditable="true"]');

/**
 * Marks the page with `data-keyboard` while the phone's keyboard is up, so the menu can get out of its way
 * (founder, 17 Dec; see .arc-nav). There is no keyboard event: the space left gets much shorter while a box is being
 * typed in, and tall again when the keyboard goes, even if the box is still chosen (Android's Back button).
 */
export function useKeyboardOpen() {
  useEffect(() => {
    const root = document.documentElement;
    const view = window.visualViewport;
    let width = window.innerWidth;
    let tallest = 0;
    let open = false;
    const check = () => {
      // Turned on its side, or a resized window: measure again from here.
      if (window.innerWidth !== width) { width = window.innerWidth; tallest = 0; }
      // Zooming in also makes the visible part shorter; the scale undoes that.
      const height = Math.min(window.innerHeight, view ? view.height * view.scale : Infinity);
      tallest = Math.max(tallest, window.innerHeight, height);
      open = tallest - height > KEYBOARD_PX && (open || typing());
      root.toggleAttribute('data-keyboard', open);
    };
    check();
    window.addEventListener('resize', check);
    view?.addEventListener('resize', check);
    document.addEventListener('focusin', check);
    return () => {
      window.removeEventListener('resize', check);
      view?.removeEventListener('resize', check);
      document.removeEventListener('focusin', check);
      root.removeAttribute('data-keyboard');
    };
  }, []);
}
