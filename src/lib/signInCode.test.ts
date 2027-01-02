import { beforeEach, expect, it } from 'vitest';
import { keepWaitingCode, signInProblem, waitingCode } from './signInCode';
import { suggestUsername, usernameFrom } from './suggestUsername';

beforeEach(() => localStorage.clear());

it('remembers a code on its way for an hour, and forgets it when told', () => {
  keepWaitingCode({ email: 'a@example.test', sentAt: 1000 });
  expect(waitingCode(2000)?.email).toBe('a@example.test');
  expect(waitingCode(1000 + 60 * 60_000)).toBeNull();
  keepWaitingCode(null);
  expect(waitingCode(2000)).toBeNull();
  localStorage.setItem('unsaved:sign-in-code', '{broken');
  expect(waitingCode()).toBeNull();
});

it('says what to do next in plain words', () => {
  expect(signInProblem({ message: 'Token has expired or is invalid', code: 'otp_expired' })).toMatch(/send a new one/);
  expect(signInProblem({ message: 'For security purposes, you can only request this after 42 seconds.', code: 'over_email_send_rate_limit' })).toMatch(/Wait a minute/);
  expect(signInProblem({ message: 'email rate limit exceeded', code: 'over_email_send_rate_limit' })).toMatch(/another way/);
  expect(signInProblem(new Error('Invalid login credentials'))).toBe('Incorrect email or password.');
});

it('suggests a free username from the name', async () => {
  expect(usernameFrom('  Zoë O’Brien-Smith ')).toBe('zoe_o_brien_smith');
  expect(usernameFrom('Đặng Văn')).toBe('dang_van');
  expect(usernameFrom('李')).toBe('');
  expect(await suggestUsername('Sam Lee', async () => true)).toBe('sam_lee');
  expect(await suggestUsername('Sam Lee', async (name) => name !== 'sam_lee', () => 0)).toBe('sam_lee10');
  expect(await suggestUsername('Sam Lee', async () => false)).toBe('');
});
