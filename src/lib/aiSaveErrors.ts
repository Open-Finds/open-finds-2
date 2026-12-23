import type { ProviderReason } from './providerErrors';

/**
 * The short code AI Save shows with every error ("Code: SIGNED-OUT"), so the person can say which one they saw and we can
 * find the attempt (ai_save_results.error_code). Codes are fixed words, never text from a post. Keep each one meaning one
 * thing: add a new code rather than reusing one for a different problem. The database accepts any upper-case word with
 * hyphens (up to 32 characters), so a new code needs no database change.
 */
export type AiSaveErrorCode =
  | 'SIGNED-OUT' | 'BUSY' | 'ALREADY-CHECKED' | 'LIMIT' | 'TESTING-LIMIT' | 'SERVER-DOWN' | 'NO-CONNECTION'
  | 'ATTEMPT-EXPIRED' | 'TOO-MANY-TRIES' | 'AREA-ONLY' | 'NEEDS-REVIEW' | 'NO-MATCH' | 'LOOKUP-FAILED'
  | 'CHECK-DOWN' | 'NOT-ONE-VENUE' | 'POST-UNREADABLE' | 'REVIEW-LINK' | 'DAILY-LIMIT' | 'NOT-IDENTIFIED'
  | 'SEARCH-NOTHING' | 'SEARCH-DOWN' | 'SAVE-FAILED' | 'PICTURES-FAILED';

/** The code for a service problem (sign-in, limits, outages). */
export const PROVIDER_CODES: Record<ProviderReason, AiSaveErrorCode> = {
  auth: 'SIGNED-OUT',
  busy: 'BUSY',
  duplicate: 'ALREADY-CHECKED',
  limit: 'LIMIT',
  testing_limit: 'TESTING-LIMIT',
  unavailable: 'SERVER-DOWN',
  unreachable: 'NO-CONNECTION',
  attempt_expired: 'ATTEMPT-EXPIRED',
  attempt_limit: 'TOO-MANY-TRIES',
};

const SHOWN_CODE = /\s*\(Code: ([A-Z][A-Z0-9-]{1,31})\)$/;

/** "The message. (Code: X)": what the person sees. A message that already carries a code (a stored result) keeps it. */
export function withCode(message: string, code: AiSaveErrorCode): string {
  return SHOWN_CODE.test(message) ? message : `${message} (Code: ${code})`;
}

/** The code for a message AI Save words itself (a UserFacingError), by what it says. */
export function codeForMessage(message: string, noCaptionMessage: string): AiSaveErrorCode {
  const shown = message.match(SHOWN_CODE)?.[1];
  if (shown) return shown as AiSaveErrorCode;
  if (message === noCaptionMessage) return 'POST-UNREADABLE';
  if (/google review/i.test(message)) return 'REVIEW-LINK';
  if (/a day\. It resets tomorrow/i.test(message)) return 'DAILY-LIMIT';
  return 'NOT-IDENTIFIED';
}
