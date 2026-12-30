import type { Rsvp } from './supabase';

type Row = Pick<Rsvp, 'auth_uid' | 'is_host' | 'created_at'>;

/** The same signed-in person. Two answers without an account are never taken for one person, even with the same name. */
export const samePerson = (a: Row, b: Row) => a === b || (!!a.auth_uid && a.auth_uid === b.auth_uid);

/**
 * Each signed-in person once, where they first were, with their newest answer. Answering again on another phone used to add them
 * again (founder, 30 Dec 2026). The host's own line always wins.
 */
export function onePerPerson<T extends Row>(rows: T[]): T[] {
  const best = (a: T, b: T) => (a.is_host ? a : b.is_host || b.created_at >= a.created_at ? b : a);
  return rows.reduce<T[]>((list, row) => {
    const at = list.findIndex((r) => samePerson(r, row));
    if (at < 0) return [...list, row];
    list[at] = best(list[at], row);
    return list;
  }, []);
}
