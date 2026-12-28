import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ friends: vi.fn(), already: vi.fn(), invite: vi.fn() }));
vi.mock('../lib/supabase', () => ({ fetchFriends: api.friends, fetchInvitedUserIdsForPlan: api.already, inviteUserToPlan: api.invite }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'me' } } }) }));
import { InviteFriendsModal } from './InviteFriendsModal';

const friend = (id: string, name: string) => ({ user_id: id, display_name: name, username: id, status: 'accepted' });
beforeEach(() => { api.friends.mockReset().mockResolvedValue([friend('mia', 'Mia'), friend('rory', 'Rory'), friend('jo', 'Jo')]); api.already.mockReset().mockResolvedValue(new Set(['jo'])); api.invite.mockReset().mockResolvedValue(undefined); });
const open = (props = {}) => render(<InviteFriendsModal open onClose={vi.fn()} planId="p1" {...props} />);

it('invites everyone chosen at once, and says so only when it worked', async () => {
  open();
  expect(await screen.findByRole('checkbox', { name: /Jo/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Send invitations' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: 'Select all' }));
  await userEvent.click(screen.getByRole('button', { name: 'Send invitations (2)' }));
  await waitFor(() => expect(api.invite.mock.calls).toEqual([['p1', 'mia'], ['p1', 'rory']]));
  expect(await screen.findByRole('button', { name: 'Invitations sent' })).toBeInTheDocument();
  expect(screen.getAllByText('Invited')).toHaveLength(3);
});

it('keeps whoever could not be invited ticked, and never says sent', async () => {
  api.invite.mockImplementation(async (_plan: string, id: string) => { if (id === 'rory') throw new Error('offline'); });
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'Select all' }));
  await userEvent.click(screen.getByRole('button', { name: 'Send invitations (2)' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('1 could not be invited');
  expect(screen.getByRole('checkbox', { name: /Rory/ })).toBeChecked();
  expect(screen.queryByRole('button', { name: 'Invitations sent' })).toBeNull();
});

it('closes with the X like every other window', async () => {
  const onClose = vi.fn(); open({ onClose });
  await userEvent.click(await screen.findByRole('button', { name: 'Close' }));
  expect(onClose).toHaveBeenCalled();
});
