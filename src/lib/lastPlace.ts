import type { AppView } from '../components/MainNavigation';

/**
 * Where the user was in the app, so coming back from another app opens the same tab.
 *
 * Android often clears a backgrounded app from memory (after a trip to Instagram, say), and the app then
 * starts fresh on Home. The tab lives only in memory, so it is kept here as well. It is only used for a short
 * while: someone opening the app the next day starts on Home as usual.
 */
export interface LastPlace {
  view: AppView;
  /** The plan open on the Events tab, if any. */
  dashboardId: string | null;
  /** The unfinished plan open in Create plan, if any (planDrafts.ts). */
  draftId?: string;
}

const KEY = 'unsaved:last-place';
/** Coming back within this long reopens the same tab. */
export const RESTORE_WINDOW_MS = 30 * 60 * 1000;
const VIEWS: readonly AppView[] = ['home', 'events', 'planner', 'venues', 'friends', 'settings', 'discover'];

function store(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

export function rememberPlace(place: LastPlace, now = Date.now()): void {
  try { store()?.setItem(KEY, JSON.stringify({ ...place, at: now })); } catch { /* private mode or full: not needed */ }
}

export function forgetPlace(): void {
  try { store()?.removeItem(KEY); } catch { /* nothing to do */ }
}

/** The place to reopen, or null when there is none, it is too old, or it is Home anyway. */
export function placeToRestore(now = Date.now()): LastPlace | null {
  try {
    const raw = store()?.getItem(KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<LastPlace & { at: number }>;
    if (typeof saved.at !== 'number' || now - saved.at > RESTORE_WINDOW_MS || now < saved.at) return null;
    if (!saved.view || !VIEWS.includes(saved.view) || saved.view === 'home') return null;
    const dashboardId = saved.view === 'events' && typeof saved.dashboardId === 'string' ? saved.dashboardId : null;
    const draftId = saved.view === 'planner' && typeof saved.draftId === 'string' ? saved.draftId : undefined;
    return { view: saved.view, dashboardId, ...(draftId ? { draftId } : {}) };
  } catch {
    return null;
  }
}
