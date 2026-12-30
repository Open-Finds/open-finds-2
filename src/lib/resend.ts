import { isUndecided } from './noDate';
import type { Plan, Rsvp } from './supabase';

/** Why the link goes out again: the plan has its date at last, or something about it changed. */
export type Resend = 'date' | 'change';

/** Who said yes or maybe through the link, without an account: a notification can't reach them. */
export const withoutApp = (rsvps: Rsvp[]) => rsvps.filter((r) => r.auth_uid === null && !r.is_host && (r.status === 'in' || r.status === 'maybe')).map((r) => r.name);

/** Whether the link has to go out again after a change. A first date always: nobody can see who has the link and has not answered. */
export function resendFor(before: Plan, after: Plan, rsvps: Rsvp[]): Resend | null {
  if (after.canceled || isUndecided(after)) return null;
  if (isUndecided(before)) return 'date';
  const same = (key: 'date' | 'start_time' | 'location') => (before[key] ?? '').slice(0, key === 'start_time' ? 5 : undefined) === (after[key] ?? '').slice(0, key === 'start_time' ? 5 : undefined);
  return (same('date') && same('start_time') && same('location')) || !withoutApp(rsvps).length ? null : 'change';
}
