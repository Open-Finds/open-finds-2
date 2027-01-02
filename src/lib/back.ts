import { useEffect, useRef } from 'react';

/**
 * The phone's Back button (MainActivity calls window.unsavedBack). In order:
 * 1. an open pop-up, sheet, menu or venue page closes, as if Escape were pressed (Radix closes only the top one);
 * 2. a screen that isn't a page of its own (Notifications, editing a plan, an open collection) closes;
 * 3. the last page comes back (the Android side, when this answers false);
 * 4. with no page to go back to, the app goes Home, and only from Home does Back leave the app.
 * Without this, Back skipped 1, 2 and 4, so it often left the app (founder phone test, 11 Dec 2026).
 */
type Handler = { current: () => void };
const screens: Handler[] = [];
const fallbacks: Handler[] = [];

const OPEN = ['dialog', 'alertdialog', 'menu', 'listbox']
  // A venue's own page is a dialog too, but a real page: Back goes to the page before it.
  .map((role) => `[role="${role}"][data-state="open"]:not([data-back="page"])`).join(',');

const press = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

/**
 * Closes everything open over the page, a venue page included, top first. For Quick Find, which opens over the page: a
 * window left open would sit on top of it (founder phone test, 24 Dec 2026). One that won't close is left after a few tries.
 */
export async function closeWindows(): Promise<void> {
  for (let tries = 0; tries < 10; tries++) {
    // First a moment for any that are closing by themselves (AI Save, which keeps searching).
    await new Promise((done) => { setTimeout(done, 0); });
    if (!document.querySelector(`${OPEN},[data-back="page"][data-state="open"]`)) return;
    press();
  }
}

/** True: dealt with. False: the Android side goes back a page, or leaves the app. */
export function handleBack(canGoBack: boolean): boolean {
  if (document.querySelector(OPEN)) {
    press();
    return true;
  }
  const handler: Handler | undefined = screens[screens.length - 1] ?? (canGoBack ? undefined : fallbacks[fallbacks.length - 1]);
  handler?.current();
  return !!handler;
}

function useHandler(list: Handler[], active: boolean, onBack: () => void) {
  const handler = useRef(onBack);
  handler.current = onBack;
  useEffect(() => {
    if (!active) return;
    list.push(handler);
    return () => { list.splice(list.indexOf(handler), 1); };
  }, [list, active]);
}

/** While `active`, Back calls `onBack` instead of leaving the page. */
export const useBackHandler = (active: boolean, onBack: () => void) => useHandler(screens, active, onBack);
/** While `active`, Back calls `onBack` when there is no page left to go back to. */
export const useLastBack = (active: boolean, onBack: () => void) => useHandler(fallbacks, active, onBack);

if (typeof window !== 'undefined') (window as Window & { unsavedBack?: typeof handleBack }).unsavedBack = handleBack;
