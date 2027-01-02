/** The answer this phone gave to an event, so the event page can show it and change it (founder, 7 Dec). */
export type MyRsvp = { id: string; key: string | null; name: string; status: 'in' | 'maybe' | 'declined' };

const storageKey = (planId: string) => `unsaved:my-rsvp:${planId}`;
const passKey = (planId: string) => `unsaved:plan-key:${planId}`;

export function readMyRsvp(planId: string): MyRsvp | null {
  try {
    const v = JSON.parse(localStorage.getItem(storageKey(planId)) ?? 'null');
    return v && typeof v.id === 'string' && typeof v.name === 'string' && ['in', 'maybe', 'declined'].includes(v.status) ? v : null;
  } catch { return null; }
}

export function saveMyRsvp(planId: string, value: MyRsvp): void {
  try { localStorage.setItem(storageKey(planId), JSON.stringify(value)); } catch { /* optional */ }
}

/** Forget this phone's answer (the host removed them). */
export function forgetMyRsvp(planId: string): void {
  try { localStorage.removeItem(storageKey(planId)); } catch { /* optional */ }
}

export function newGuestKey(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * This phone's secret for one event (founder, 8 Dec). Entering a private
 * event's password unlocks it for this key, and the RSVP uses the same key, so
 * when the host removes the guest the phone loses access too.
 */
export function existingPlanKey(planId: string): string | null {
  try { return localStorage.getItem(passKey(planId)) ?? readMyRsvp(planId)?.key ?? null; } catch { return null; }
}

export function planKey(planId: string): string {
  const found = existingPlanKey(planId);
  if (found) return found;
  const key = newGuestKey();
  try { localStorage.setItem(passKey(planId), key); } catch { /* optional */ }
  return key;
}
