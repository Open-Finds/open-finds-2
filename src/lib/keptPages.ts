import { cacheOwner, readCached, writeCached } from './cache';

/**
 * The last copy of single pages (an event, a venue), so opening one again shows it straight away while the fresh copy
 * loads. Kept with the rest of the phone's copy: signing out empties it, and nothing is kept for someone signed out.
 */
type Kind = 'event' | 'venue';
type Entry<T> = { id: string; value: T };
/** The most recently opened of each kind; older ones make room. */
const KEEP = 20;
const keyOf = (kind: Kind) => `pages:${kind}`;
const entries = <T,>(kind: Kind) => readCached<Entry<T>[]>(keyOf(kind)) ?? [];

/** Whether the phone's copy belongs to this person. */
export const isMyCopy = (userId: string | null | undefined): userId is string => !!userId && cacheOwner() === userId;

export function readPage<T>(kind: Kind, id: string, userId: string | null | undefined): T | undefined {
  return isMyCopy(userId) ? entries<T>(kind).find((e) => e.id === id)?.value : undefined;
}

export function keepPage<T>(kind: Kind, id: string, userId: string | null | undefined, value: T) {
  if (isMyCopy(userId)) writeCached(keyOf(kind), [{ id, value }, ...entries<T>(kind).filter((e) => e.id !== id)].slice(0, KEEP));
}

/** It is gone, or no longer theirs to see. */
export function dropPage(kind: Kind, id: string) {
  const all = entries(kind), left = all.filter((e) => e.id !== id);
  if (left.length !== all.length) writeCached(keyOf(kind), left);
}
