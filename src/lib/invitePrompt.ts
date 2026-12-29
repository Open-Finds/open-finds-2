/** Set when a plan has just been made, so its page asks once who is coming (founder, 30 Dec 2026). */
const KEY = 'unsaved:ask-who';
export function requestInvitePrompt(planId: string): void {
  try { sessionStorage.setItem(KEY, planId); } catch { /* Invite on the plan's page still works */ }
}
export function takeInvitePrompt(planId: string): boolean {
  try {
    if (sessionStorage.getItem(KEY) !== planId) return false;
    sessionStorage.removeItem(KEY);
    return true;
  } catch { return false; }
}
