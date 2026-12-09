import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const mocks = vi.hoisted(() => ({ add: vi.fn(), remove: vi.fn(), list: vi.fn(), friends: vi.fn() }));
vi.mock('../lib/supabase', () => ({ addPlanCohost: mocks.add, removePlanCohost: mocks.remove, fetchPlanCohosts: mocks.list, fetchFriends: mocks.friends }));
import { Cohosts } from './Cohosts';

const friend = (user_id: string, display_name: string, status = 'accepted') => ({ friendship_id: user_id, user_id, display_name, username: null, status, direction: 'outgoing', created_at: '' });
beforeEach(() => {
  mocks.add.mockReset().mockResolvedValue(undefined);
  mocks.remove.mockReset().mockResolvedValue(undefined);
  mocks.list.mockReset().mockResolvedValue([{ user_id: 'sam', display_name: 'Sam' }]);
  mocks.friends.mockReset().mockResolvedValue([friend('sam', 'Sam'), friend('kim', 'Kim'), friend('lee', 'Lee', 'pending')]);
});

it('the host picks an accepted friend to co-host', async () => {
  const change = vi.fn(); const user = userEvent.setup();
  render(<Cohosts planId="p1" cohosts={[]} isHost myId="host" onChange={change} />);
  await user.click(screen.getByRole('button', { name: /Add co-host/ }));
  expect(await screen.findByText('Sam')).toBeInTheDocument();
  expect(screen.queryByText('Lee')).not.toBeInTheDocument();
  await user.click(screen.getByText('Sam'));
  await waitFor(() => expect(mocks.add).toHaveBeenCalledWith('p1', 'sam'));
  expect(change).toHaveBeenCalledWith([{ user_id: 'sam', display_name: 'Sam' }]);
});

it('hides friends who already co-host, and shows why adding failed', async () => {
  mocks.add.mockRejectedValue(new Error('An event can have up to 5 co-hosts.'));
  const user = userEvent.setup();
  render(<Cohosts planId="p1" cohosts={[{ user_id: 'sam', display_name: 'Sam' }]} isHost myId="host" onChange={vi.fn()} />);
  await user.click(screen.getByRole('button', { name: /Add co-host/ }));
  await user.click(await screen.findByText('Kim'));
  expect(await screen.findByRole('alert')).toHaveTextContent('up to 5 co-hosts');
  expect(screen.getAllByText('Sam')).toHaveLength(1);
});

it('the host removes a co-host; a co-host can step down', async () => {
  const user = userEvent.setup();
  const { unmount } = render(<Cohosts planId="p1" cohosts={[{ user_id: 'sam', display_name: 'Sam' }]} isHost myId="host" onChange={vi.fn()} />);
  await user.click(screen.getByRole('button', { name: 'Remove Sam as co-host' }));
  await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith('p1', 'sam'));
  unmount();
  render(<Cohosts planId="p1" cohosts={[{ user_id: 'sam', display_name: 'Sam' }]} isHost={false} myId="sam" onChange={vi.fn()} />);
  await user.click(screen.getByRole('button', { name: 'Stop co-hosting this event' }));
  expect(mocks.remove).toHaveBeenCalledTimes(2);
});

it('guests see nothing when there are no co-hosts', () => {
  const { container } = render(<Cohosts planId="p1" cohosts={[]} isHost={false} myId="g" onChange={vi.fn()} />);
  expect(container).toBeEmptyDOMElement();
});

it('the Co-host button is purple (founder, 8 Dec)', () => {
  render(<Cohosts planId="p1" cohosts={[]} isHost myId="host" onChange={vi.fn()} />);
  expect(screen.getByRole('button', { name: /Add co-host/ }).className).toContain('btn-ai-soft');
});
