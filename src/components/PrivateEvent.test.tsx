import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
vi.mock('../pages/Login', () => ({ LoginPage: () => <p>Login screen</p> }));
import { PrivateEvent } from './PrivateEvent';

it('signed out: says only that the event is private, and offers sign-in (founder, 7 Dec)', async () => {
  const user = userEvent.setup();
  render(<PrivateEvent signedIn={false} />);
  expect(screen.getByRole('heading', { name: 'This event is private' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(screen.getByText('Login screen')).toBeInTheDocument();
});

it('signed in without an invite: ask the host', () => {
  render(<PrivateEvent signedIn onBack={vi.fn()} />);
  expect(screen.getByText(/Ask the host to invite you/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument();
});
