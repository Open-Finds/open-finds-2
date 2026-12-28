/** The small parts of the AI code that the whole app needs, so the rest of it downloads only when AI is used. */

/** An error whose message is written for the person using the app. */
export class UserFacingError extends Error {}

export type AIPurpose = 'extract' | 'discover';

/** Asks before a credit is spent, once today's free uses are gone. Set by CreditPrompt. */
export const creditPrompt: { ask: ((purpose: AIPurpose) => Promise<boolean>) | null } = { ask: null };
export function setCreditPrompt(ask: typeof creditPrompt.ask) { creditPrompt.ask = ask; }
