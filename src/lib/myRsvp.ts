/** The answer this phone gave to an event, so the event page can show it and change it (founder, 7 Dec). */
export type MyRsvp = { id: string; key: string | null; name: string; status: 'in' | 'declined' };

const storageKey = (planId: string) => `unsaved:my-rsvp:${planId}`;

export function readMyRsvp(planId: string): MyRsvp | null {
  try {
    const v = JSON.parse(localStorage.getItem(storageKey(planId)) ?? 'null');
    return v && typeof v.id === 'string' && typeof v.name === 'string' && (v.status === 'in' || v.status === 'declined') ? v : null;
  } catch { return null; }
}

export function saveMyRsvp(planId: string, value: MyRsvp): void {
  try { localStorage.setItem(storageKey(planId), JSON.stringify(value)); } catch { /* optional */ }
}

export function newGuestKey(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
