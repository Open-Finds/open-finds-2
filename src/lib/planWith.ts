/** "Plan something" on a friend's page: that friend is ticked already in "Who's coming?", once the plan is made. For this visit, on this phone. */
const KEY = 'unsaved:plan-with';
const FOR = 6 * 60 * 60 * 1000;
export function planWith(friendId: string): void {
  try { sessionStorage.setItem(KEY, JSON.stringify({ id: friendId, at: Date.now() })); } catch { /* they can still be ticked by hand */ }
}
export function takePlanWith(): string | null {
  try {
    const was = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { id?: string; at?: number } | null;
    sessionStorage.removeItem(KEY);
    return was && typeof was.id === 'string' && Date.now() - (was.at ?? 0) < FOR ? was.id : null;
  } catch { return null; }
}
