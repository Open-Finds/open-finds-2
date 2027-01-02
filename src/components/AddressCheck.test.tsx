import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { AddressCheck } from './AddressCheck';

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), answer: vi.fn() }));
vi.mock('../lib/supabase', () => ({ fetchAddressCheck: mocks.fetch, answerAddressCheck: mocks.answer }));

const id = '497dfa0b-29bf-446d-a272-f8a9211d53bd';
const status = (confirmed = false, mine: boolean | null = null) => ({ my_answer: mine, confirmed });
const click = (name: string) => act(async () => fireEvent.click(screen.getByRole('button', { name })));
const show = (props: Partial<Parameters<typeof AddressCheck>[0]> = {}) =>
  act(async () => { render(<AddressCheck venueId={id} owned={false} signedIn {...props} />); });

beforeEach(() => { vi.resetAllMocks(); });

it('asks others whether the address is correct, and Yes takes a second tap', async () => {
  mocks.fetch.mockResolvedValue(status());
  mocks.answer.mockResolvedValue(status(false, true));
  await show();
  expect(screen.getByText('Address not checked yet. Confirm it before you go.')).toBeInTheDocument();
  await click('Yes');
  expect(mocks.answer).not.toHaveBeenCalled();
  await click('Yes, it’s correct');
  expect(mocks.answer).toHaveBeenCalledWith(id, true);
  expect(screen.getByRole('status')).toHaveTextContent('Thanks, your answer counts.');
});

it('does not count a Yes that was cancelled', async () => {
  mocks.fetch.mockResolvedValue(status());
  await show();
  await click('Yes');
  await click('Cancel');
  expect(mocks.answer).not.toHaveBeenCalled();
  expect(screen.getByText('Been here? Is this address correct?')).toBeInTheDocument();
});

it('takes a No in one tap', async () => {
  mocks.fetch.mockResolvedValue(status());
  mocks.answer.mockResolvedValue(status(false, false));
  await show();
  await click('No');
  expect(mocks.answer).toHaveBeenCalledWith(id, false);
});

// Founder (2 Dec): checking your own save on Maps is real work, so it counts.
it('lets the person who saved it confirm it too', async () => {
  mocks.fetch.mockResolvedValue(status());
  mocks.answer.mockResolvedValue(status(false, true));
  await show({ owned: true });
  expect(screen.getByText('Verify before you go!')).toBeInTheDocument();
  await click('I’ve checked this address');
  await click('Yes, it’s correct');
  expect(mocks.answer).toHaveBeenCalledWith(id, true);
  expect(screen.getByText('You’ve checked this address.')).toBeInTheDocument();
});

it('shows no count of answers', async () => {
  mocks.fetch.mockResolvedValue(status(false, true));
  await show();
  expect(screen.queryByText(/\d/)).not.toBeInTheDocument();
});

it('drops the warning once confirmed', async () => {
  mocks.fetch.mockResolvedValue(status(true));
  await show();
  expect(screen.getByText('Address confirmed by people who’ve been there.')).toBeInTheDocument();
  expect(screen.queryByText(/not checked/)).not.toBeInTheDocument();
});

it('keeps the warning when the status cannot be read', async () => {
  mocks.fetch.mockRejectedValue(new Error('offline'));
  await show();
  expect(screen.getByText('Address not checked yet. Confirm it before you go.')).toBeInTheDocument();
});

it('asks a signed-out visitor to log in instead of answering', async () => {
  mocks.fetch.mockResolvedValue(status());
  const login = vi.fn();
  await show({ signedIn: false, onLoginRequired: login });
  await click('Yes');
  await click('No');
  expect(login).toHaveBeenCalledTimes(2);
  expect(mocks.answer).not.toHaveBeenCalled();
});

it('says why an answer was refused', async () => {
  mocks.fetch.mockResolvedValue(status());
  mocks.answer.mockRejectedValue(new Error('New accounts can answer after their first day.'));
  await show();
  await click('No');
  expect(screen.getByRole('alert')).toHaveTextContent('New accounts can answer after their first day.');
});
