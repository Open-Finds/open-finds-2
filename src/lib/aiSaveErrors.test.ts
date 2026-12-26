import { describe, expect, it } from 'vitest';
import { codeForMessage, PROVIDER_CODES, withCode } from './aiSaveErrors';

const NO_CAPTION = "We couldn't read this post's caption.";

describe('AI Save error codes', () => {
  it('adds the code to the message once, even for a stored message that already has it', () => {
    expect(withCode('Could not save this venue. Try again.', 'SAVE-FAILED')).toBe('Could not save this venue. Try again. (Code: SAVE-FAILED)');
    expect(withCode('Could not save. (Code: SAVE-FAILED)', 'NOT-IDENTIFIED')).toBe('Could not save. (Code: SAVE-FAILED)');
  });

  it('gives a signed-out session its own code', () => {
    expect(PROVIDER_CODES.auth).toBe('SIGNED-OUT');
    expect(PROVIDER_CODES.unreachable).toBe('NO-CONNECTION');
  });

  it('reads the code from what a message says', () => {
    expect(codeForMessage(NO_CAPTION, NO_CAPTION)).toBe('POST-UNREADABLE');
    expect(codeForMessage("That's a link to a Google review, not a place.", NO_CAPTION)).toBe('REVIEW-LINK');
    expect(codeForMessage('Free includes 3 of these a day. It resets tomorrow.', NO_CAPTION)).toBe('DAILY-LIMIT');
    expect(codeForMessage('Something else. (Code: LIMIT)', NO_CAPTION)).toBe('LIMIT');
    expect(codeForMessage('Something else.', NO_CAPTION)).toBe('NOT-IDENTIFIED');
  });

  it('only uses codes the database accepts', () => {
    for (const code of Object.values(PROVIDER_CODES)) expect(code).toMatch(/^[A-Z][A-Z0-9-]{1,31}$/);
  });
});
