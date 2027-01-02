import { ProviderUnavailableError } from './providerErrors';
import { attemptIdFor, forgetAttempt } from './attemptId';

const SPENT = new Set(['attempt_expired', 'attempt_request_limit']);

/**
 * Staging only lets Google searches through as part of a counted test "attempt" (the AI Save allowance).
 * One visit (`key`) is one attempt, reused for its searches; a spent or expired one is replaced once.
 */
export async function inAttempt<T>(key: string, ask: (attempt: string) => Promise<T>): Promise<T> {
  try {
    return await ask(await attemptIdFor(key));
  } catch (e) {
    if (!(e instanceof ProviderUnavailableError) || !SPENT.has(e.code ?? '')) throw e;
    await forgetAttempt(key);
    return ask(await attemptIdFor(key));
  }
}
