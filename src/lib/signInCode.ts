/**
 * The sign-in code that is on its way, kept on this phone: people leave for their email app to read it, and Android
 * often closes ours meanwhile. Coming back opens on the code again, not on an empty email box. Only the address and
 * when it was sent, never the code, and only for as long as a code works.
 */
const KEY = 'unsaved:sign-in-code';
const WORKS_FOR_MS = 60 * 60_000;
/** The server sends one code a minute to the same address. */
export const RESEND_AFTER_MS = 60_000;

export type WaitingCode = { email: string; sentAt: number };

export function waitingCode(now = Date.now()): WaitingCode | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as WaitingCode | null;
    if (!kept || typeof kept.email !== 'string' || typeof kept.sentAt !== 'number') return null;
    return now - kept.sentAt < WORKS_FOR_MS ? kept : null;
  } catch { return null; }
}

export function keepWaitingCode(waiting: WaitingCode | null): void {
  try {
    if (waiting) localStorage.setItem(KEY, JSON.stringify(waiting));
    else localStorage.removeItem(KEY);
  } catch { /* private mode: it only has to be typed again */ }
}

/** What went wrong, in words that say what to do next. */
export function signInProblem(err: unknown): string {
  const { message = '', code = '' } = (err ?? {}) as { message?: string; code?: string };
  if (code === 'otp_expired' || /token has expired|invalid.*(otp|token)/i.test(message)) return "That code isn't right, or it has run out. Check it, or send a new one.";
  if (/for security purposes/i.test(message)) return 'We sent you a code a moment ago. Wait a minute before asking for another.';
  if (code === 'over_email_send_rate_limit' || /email rate limit/i.test(message)) return "We can't send more emails right now. Try again in a while, or sign in another way.";
  if (/rate limit|too many/i.test(message)) return 'Too many tries. Wait a few minutes and try again.';
  if (code === 'email_address_invalid' || /validate email|email address .*invalid/i.test(message)) return 'That email address does not look right. Check it and try again.';
  if (/error sending|not authorized/i.test(message)) return "We couldn't send the email. Try again, or sign in another way.";
  if (/invalid login credentials/i.test(message)) return 'Incorrect email or password.';
  if (/email not confirmed/i.test(message)) return "This email isn't confirmed yet. Use a code instead: it confirms it too.";
  if (/abort|took too long|failed to fetch|network/i.test(message)) return 'No answer from the server. Check your connection and try again.';
  return message || 'Something went wrong. Try again.';
}
