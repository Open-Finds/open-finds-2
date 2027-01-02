import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/**
 * Pages and windows that download when they are first needed.
 *
 * After a new version of the website goes out, a tab still open on the old one asks for files that are gone. The page
 * then reloads once, by itself, which brings the new version. If that doesn't help (or there is no signal), it says so
 * and offers to try again, instead of breaking the app.
 */
const RELOADED = 'unsaved:reloaded-for-new-version';
/** A second failure within this time is not a new release: reloading again would go round in circles. */
const ONCE_MS = 60_000;

function reloadOnce(): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED) ?? 0) < ONCE_MS) return false;
    sessionStorage.setItem(RELOADED, String(Date.now()));
  } catch { return false; }
  window.location.reload();
  return true;
}

function CouldNotOpen() {
  return <main role="alert" className="ux-page grid justify-items-center gap-4 pt-24 text-center">
    <p className="text-heading text-foreground">This page couldn’t open</p>
    <p className="text-body text-muted-foreground">Check your connection, then try again.</p>
    <button type="button" className="btn-primary" onClick={() => window.location.reload()}>Try again</button>
  </main>;
}

const waiting: (() => Promise<unknown>)[] = [];

// Any props: each page keeps its own types through the inferred T.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<T>, { quietly = true } = {}): LazyExoticComponent<T> {
  if (quietly) waiting.push(load);
  return lazy(() => load().then((page) => ({ default: page }), async () => {
    // Stays as it is until the reload happens.
    if (reloadOnce()) return new Promise<never>(() => {});
    return { default: CouldNotOpen as unknown as T };
  }));
}

/** Fetches the rest while nothing else is happening, one after the other, so the first tap on a page is as quick as ever. */
export function fetchPagesQuietly(): () => void {
  const connection = (navigator as { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData) return () => {};
  let stopped = false, stop = () => {};
  const next = () => {
    if (stopped) return;
    const go = () => { const load = waiting.shift(); if (load && !stopped) void load().catch(() => {}).then(next); };
    if ('requestIdleCallback' in window) { const id = requestIdleCallback(go, { timeout: 3000 }); stop = () => cancelIdleCallback(id); }
    else { const id = setTimeout(go, 200); stop = () => clearTimeout(id); }
  };
  next();
  return () => { stopped = true; stop(); };
}
