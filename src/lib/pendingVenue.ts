/**
 * What a signed-out visitor was doing on a venue page when they were asked to
 * log in, so it carries on afterwards. Kept in localStorage because Google
 * and Facebook sign-in leave the app and come back to "/".
 */
export type VenueAction = 'save' | 'plan';
const KEY = 'unsaved:pending-venue';
const MAX_AGE = 60 * 60 * 1000;

/** `path` is only needed for an address other than plain /place/<id> (a Quick Share link, one that carries its post, or a friend's link, /u/<username>). */
export function rememberVenueAction(id: string, action: VenueAction | null, path?: string) {
  try { localStorage.setItem(KEY, JSON.stringify({ id, action, path, at: Date.now() })); } catch { /* private mode */ }
}

/** The waiting venue and action, if fresh. Leaves it in place. */
export function pendingVenueAction(): { id: string; action: VenueAction | null; path?: string } | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!raw || typeof raw.id !== 'string' || Date.now() - raw.at > MAX_AGE) return null;
    const action = raw.action === 'save' || raw.action === 'plan' ? raw.action : null;
    const path = typeof raw.path === 'string' && /^\/(venue|place|u)\//.test(raw.path) ? raw.path : undefined;
    return { id: raw.id, action, ...(path ? { path } : {}) };
  } catch { return null; }
}

export function clearVenueAction() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
