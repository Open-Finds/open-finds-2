import { SIGN_IN_BACK } from './signInWait';
import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';

/**
 * Screen data kept between visits, so opening a tab shows what it had
 * straight away while the fresh copy loads, instead of "Loading…" every time.
 *
 * It is kept on the phone (founder, 8 Dec), so it survives closing the app
 * and shows something with no signal. It belongs to one account: signing out,
 * or in as someone else, empties it, so a shared phone never shows the last
 * person's plans.
 */
const PREFIX = 'unsaved-cache:v1:';
/** Whole videos, too big for the rest: see videoStore. */
export const VIDEO_CACHE = 'unsaved-videos';
const OWNER_KEY = `${PREFIX}owner`;
/** Bigger copies are kept in memory only, so they cannot fill the phone's storage. */
const MAX_CHARS = 1_500_000;

const store = new Map<string, unknown>();
let owner: string | null = null;
let loaded = false;

function storage(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

/** Reads the copy kept on the phone, once. */
function load() {
  if (loaded) return;
  loaded = true;
  const ls = storage();
  if (!ls) return;
  try {
    owner = ls.getItem(OWNER_KEY) || null;
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (!k || !k.startsWith(PREFIX) || k === OWNER_KEY) continue;
      try { store.set(k.slice(PREFIX.length), JSON.parse(ls.getItem(k) ?? 'null')); } catch { /* a broken copy is skipped */ }
    }
  } catch { /* storage unavailable: memory only */ }
}

function removeStored() {
  const ls = storage();
  if (!ls) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k?.startsWith(PREFIX)) keys.push(k); }
    keys.forEach((k) => ls.removeItem(k));
  } catch { /* ignore */ }
}

/** Empties the cache, on the phone too. */
export function clearCache() {
  load();
  store.clear();
  pending.clear();
  removeStored();
  try { if (typeof caches !== 'undefined') void caches.delete(VIDEO_CACHE).catch(() => {}); } catch { /* not allowed here */ }
  owner = null;
}

/**
 * Called when a signed-in account is known. A different account than the
 * cache belongs to empties it. `null` (no session found) is ignored: with no
 * signal an expired sign-in can read as "nobody", and that must not wipe the
 * copy we want to show offline. Signing out calls clearCache().
 */
export function setCacheOwner(userId: string | null) {
  load();
  if (!userId || userId === owner) return;
  if (owner !== null || store.size) clearCache();
  owner = userId;
  try { storage()?.setItem(OWNER_KEY, userId); } catch { /* ignore */ }
}

/** Whether this screen has been loaded before, i.e. can skip "Loading…". */
export function hasCached(key: string): boolean {
  load();
  return store.has(key);
}

/** One kept value, outside a screen. Undefined when there is none. */
export function readCached<T>(key: string): T | undefined {
  load();
  return store.get(key) as T | undefined;
}
export function writeCached(key: string, value: unknown) {
  load();
  store.set(key, value);
  persist(key);
}
/** Whose copy this is. */
export function cacheOwner(): string | null {
  load();
  return owner;
}

/** Writes are batched off the tap, so saving the copy never makes the screen stutter. */
const pending = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
function flush() {
  flushTimer = null;
  const ls = storage();
  if (!ls) { pending.clear(); return; }
  for (const key of pending) {
    try {
      const text = JSON.stringify(store.get(key));
      if (text === undefined || text.length > MAX_CHARS) ls.removeItem(PREFIX + key);
      else ls.setItem(PREFIX + key, text);
    } catch { try { ls.removeItem(PREFIX + key); } catch { /* storage full or unavailable */ } }
  }
  pending.clear();
}
function persist(key: string) {
  pending.add(key);
  if (!flushTimer) flushTimer = setTimeout(flush, 300);
}

/** Saves any waiting copy now (tests, and when the app goes to the background). */
export function flushCache() {
  if (flushTimer) clearTimeout(flushTimer);
  flush();
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushCache(); });
}

/**
 * useState that remembers its value for next time. Every update (a fresh
 * load, or an edit the screen makes itself) is kept, so the copy shown on
 * the next visit is never older than what the user last saw.
 */
export function useCachedState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => (hasCached(key) ? (store.get(key) as T) : initial));
  const set = useCallback((next: SetStateAction<T>) => {
    setValue((prev) => {
      const v = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
      store.set(key, v);
      persist(key);
      return v;
    });
  }, [key]);
  return [value, set] as const;
}

/** Whether the phone has a connection right now. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

/**
 * Loads again, quietly, when the connection or the sign-in comes back or the
 * app is opened again, at most once every 30 seconds.
 */
export function useRefreshOnReturn(refresh: () => void, minGapMs = 30_000) {
  const last = useRef(Date.now());
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    const go = (force: boolean) => {
      if (!force && Date.now() - last.current < minGapMs) return;
      last.current = Date.now();
      latest.current();
    };
    const onOnline = () => go(true);
    const onVisible = () => { if (document.visibilityState === 'visible') go(false); };
    window.addEventListener('online', onOnline);
    window.addEventListener(SIGN_IN_BACK, onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener(SIGN_IN_BACK, onOnline); document.removeEventListener('visibilitychange', onVisible); };
  }, [minGapMs]);
}

/** Loads again when a sign-in that could not be renewed is back (see signInWait), for a screen that does not refresh on every return. */
export function useSignInBack(refresh: () => void) {
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    const go = () => latest.current();
    window.addEventListener(SIGN_IN_BACK, go);
    return () => window.removeEventListener(SIGN_IN_BACK, go);
  }, []);
}

/** For tests: forget everything, including what was read from the phone. */
export function resetCacheForTests() {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = null;
  store.clear();
  pending.clear();
  owner = null;
  loaded = false;
}
