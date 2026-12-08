import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const mocks = vi.hoisted(() => ({ unlock: vi.fn() }));
vi.mock('../pages/Login', () => ({ LoginPage: () => <p>Login screen</p> }));
vi.mock('../lib/supabase', () => ({ unlockPrivatePlan: mocks.unlock }));
import { PrivateEvent } from './PrivateEvent';

beforeEach(() => { mocks.unlock.mockReset(); });

it('signed out, no password: says only that the event is private, and offers sign-in (founder, 7 Dec)', async () => {
  const user = userEvent.setup();
  render(<PrivateEvent planId="p1" hasPassword={false} signedIn={false} onUnlocked={vi.fn()} />);
  expect(screen.getByText('This event is private')).toBeInTheDocument();
  expect(screen.queryByLabelText('Event password')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(screen.getByText('Login screen')).toBeInTheDocument();
});

it('signed in without an invite or password: ask the host', () => {
  render(<PrivateEvent planId="p1" hasPassword={false} signedIn onBack={vi.fn()} onUnlocked={vi.fn()} />);
  expect(screen.getByText(/Ask the host to invite you/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Sign in/ })).not.toBeInTheDocument();
});

it('the right password opens the event without an account (founder, 8 Dec)', async () => {
  mocks.unlock.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const unlocked = vi.fn(); const user = userEvent.setup();
  render(<PrivateEvent planId="p1" hasPassword signedIn={false} onUnlocked={unlocked} />);
  await user.type(screen.getByLabelText('Event password'), 'nachos');
  await user.click(screen.getByRole('button', { name: 'Open event' }));
  expect(await screen.findByRole('alert')).toHaveTextContent("isn't right");
  expect(unlocked).not.toHaveBeenCalled();
  await user.clear(screen.getByLabelText('Event password'));
  await user.type(screen.getByLabelText('Event password'), 'tacos');
  await user.click(screen.getByRole('button', { name: 'Open event' }));
  await waitFor(() => expect(unlocked).toHaveBeenCalled());
  expect(mocks.unlock).toHaveBeenLastCalledWith('p1', 'tacos');
  // In-app invitees can still sign in instead.
  expect(screen.getByRole('button', { name: 'Invited in the app? Sign in' })).toBeInTheDocument();
});

it('shows when the host removed this phone', async () => {
  mocks.unlock.mockRejectedValue(new Error('The host removed you from this event.'));
  const user = userEvent.setup();
  render(<PrivateEvent planId="p1" hasPassword signedIn={false} onUnlocked={vi.fn()} />);
  await user.type(screen.getByLabelText('Event password'), 'tacos');
  await user.click(screen.getByRole('button', { name: 'Open event' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('removed you');
});

it('looks like Home: the logo, "Someone saved you a spot", and nothing about the event (founder, 9 Dec)', () => {
  render(<PrivateEvent planId="p1" hasPassword signedIn={false} onUnlocked={vi.fn()} />);
  expect(screen.getAllByRole('img', { name: 'The Unsaved' }).length).toBeGreaterThan(0);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Someone saved you a spot');
  expect(screen.getByText('This event is private')).toBeInTheDocument();
  expect(screen.getByLabelText('Event password')).toBeInTheDocument();
});
