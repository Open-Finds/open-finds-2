import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

const signOut = vi.hoisted(() => vi.fn());
vi.mock('../lib/supabase', () => ({ supabase: { auth: { signOut } }, stopBrowserPush: async () => {} }));
vi.mock('../lib/edgeAuth', () => ({ edgeAuthHeaders: async () => ({ Authorization: 'Bearer me' }) }));
import { DeleteAccountPage } from './DeleteAccountPage';

const send = vi.fn();
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
beforeEach(() => {
  send.mockReset(); signOut.mockReset().mockResolvedValue({ error: null }); vi.stubGlobal('fetch', send); localStorage.clear();
  send.mockResolvedValueOnce(answer({ blocked: null, plans: 2, albums_passed_on: 1 }));
});
const asked = () => send.mock.calls.map(([, init]) => JSON.parse(init.body).action);

it('says what will happen, and does nothing until the word is typed', async () => {
  render(<DeleteAccountPage userId="user-1" onBack={vi.fn()} />);
  expect(await screen.findByText(/2 plans you host that are still to come will be called off/)).toBeInTheDocument();
  expect(screen.getByText(/An album friends added to will go to one of them/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Delete my account' })).toBeDisabled();
  await userEvent.type(screen.getByLabelText('Type DELETE to confirm'), 'delet');
  expect(screen.getByRole('button', { name: 'Delete my account' })).toBeDisabled();
  expect(asked()).toEqual(['check']);
});

it('deletes, forgets everything this phone kept for them, and signs out', async () => {
  localStorage.setItem('unsaved:planner:user-1', 'draft'); localStorage.setItem('the-unsaved-theme', 'dark');
  send.mockResolvedValueOnce(answer({ deleted: true }));
  render(<DeleteAccountPage userId="user-1" onBack={vi.fn()} />);
  await userEvent.type(await screen.findByLabelText('Type DELETE to confirm'), 'delete');
  await userEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
  await waitFor(() => expect(signOut).toHaveBeenCalledWith({ scope: 'local' }));
  expect(localStorage.getItem('unsaved:planner:user-1')).toBeNull();
  expect(localStorage.getItem('the-unsaved-theme')).toBe('dark');
});

it('when it fails it says so, and they stay signed in', async () => {
  send.mockResolvedValueOnce(answer({ error: 'Your account could not be deleted. Nothing was changed. Please try again.' }, 500));
  render(<DeleteAccountPage userId="user-1" onBack={vi.fn()} />);
  await userEvent.type(await screen.findByLabelText('Type DELETE to confirm'), 'DELETE');
  await userEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Nothing was changed');
  expect(signOut).not.toHaveBeenCalled();
});

it('a subscription that renews has to be cancelled first', async () => {
  send.mockReset().mockResolvedValueOnce(answer({ blocked: 'subscription', plans: 0, albums_passed_on: 0 }));
  render(<DeleteAccountPage userId="user-1" onBack={vi.fn()} />);
  expect(await screen.findByText('Cancel your subscription first')).toBeInTheDocument();
  expect(screen.queryByLabelText('Type DELETE to confirm')).toBeNull();
});
