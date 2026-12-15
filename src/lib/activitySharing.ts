import { useSyncExternalStore } from 'react';
import { fetchActivitySharing, fetchFriends, saveActivitySharing } from './supabase';

/**
 * Whether my friends see my saves and visits (founder, 15 Dec: on by default, with a switch).
 * `null` means I haven't been told yet: until then the database shows friends nothing, so old
 * saves never appear before their owner had the chance to keep them private.
 */
type State = { owner: string | null; sharing: boolean | null | undefined; ask: boolean };
let state: State = { owner: null, sharing: undefined, ask: false };
const listeners = new Set<() => void>();
const update = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach((tell) => tell()); };
const subscribe = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };

export const useActivitySharing = () => useSyncExternalStore(subscribe, () => state);

/** Reads my choice. Someone who has a friend and hasn't been told yet is asked (ActivityNotice). */
export async function checkActivitySharing(userId: string): Promise<void> {
  if (state.owner !== userId) update({ owner: userId, sharing: undefined, ask: false });
  if (typeof state.sharing === 'boolean') return;
  try {
    const sharing = await fetchActivitySharing();
    // They may have signed out, or used the switch, while this loaded.
    if (state.owner !== userId || typeof state.sharing === 'boolean') return;
    update({ sharing });
    if (sharing !== null) return;
    const friends = await fetchFriends();
    if (state.owner === userId && state.sharing === null && friends.some((f) => f.status === 'accepted')) update({ ask: true });
  } catch { /* no signal: asked next time */ }
}

/** Throws when it could not be saved; the switch then still shows what the database has. */
export async function setActivitySharing(userId: string, sharing: boolean): Promise<void> {
  await saveActivitySharing(userId, sharing);
  if (state.owner === userId || state.owner === null) update({ owner: userId, sharing, ask: false });
}

export const postponeActivityNotice = () => update({ ask: false });

/** For tests. */
export const resetActivitySharing = () => update({ owner: null, sharing: undefined, ask: false });
