/**
 * Someone is signed in on this phone, but renewing the sign-in has not worked yet (a lost connection). The database client would then ask as
 * nobody, and the database answers "none" rather than an error, so the app looked as if everything was gone (30 Dec 2026). Those requests are
 * stopped instead: a screen keeps its last copy, as with no signal, and loads again once the sign-in is back.
 */
export const SIGN_IN_BACK = 'unsaved:sign-in-back';
let waited = false;

/** An AbortError, so the database client does not try the same thing three more times. */
export function signInNotReady(): DOMException {
  waited = true;
  return new DOMException('Your sign-in is still being checked. Try again in a moment.', 'AbortError');
}

/** Call when the sign-in is confirmed: screens that had to wait load again. After the client is done with its own work, never during it. */
export function signInBack() {
  if (!waited) return;
  waited = false;
  setTimeout(() => window.dispatchEvent(new Event(SIGN_IN_BACK)), 0);
}
