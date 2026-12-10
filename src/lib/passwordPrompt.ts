/** Set when a plan is created private, so its event page asks for a password once. */
const KEY = 'unsaved:ask-password';
export function requestPasswordPrompt(planId: string): void {
  try { sessionStorage.setItem(KEY, planId); } catch { /* the switch on the event page still works */ }
}
export function takePasswordPrompt(planId: string): boolean {
  try {
    if (sessionStorage.getItem(KEY) !== planId) return false;
    sessionStorage.removeItem(KEY);
    return true;
  } catch { return false; }
}
