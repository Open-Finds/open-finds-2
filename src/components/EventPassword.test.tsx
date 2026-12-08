import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const mocks = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), copy: vi.fn() }));
vi.mock('../lib/supabase', () => ({ getPlanPassword: mocks.get, setPlanPassword: mocks.set }));
vi.mock('../lib/invite', () => ({ copyToClipboard: mocks.copy }));
import { EventPassword } from './EventPassword';

beforeEach(() => {
  mocks.get.mockReset().mockResolvedValue(null);
  mocks.set.mockReset().mockResolvedValue(undefined);
  mocks.copy.mockReset().mockResolvedValue(true);
});

it('the host adds a password for a private event (founder, 8 Dec)', async () => {
  const user = userEvent.setup();
  render(<EventPassword planId="p1" />);
  await user.click(await screen.findByRole('button', { name: 'Add password' }));
  await user.type(screen.getByRole('textbox', { name: 'Event password' }), 'abc');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(screen.getByRole('alert')).toHaveTextContent('4 to 64');
  await user.type(screen.getByRole('textbox', { name: 'Event password' }), 'd');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(mocks.set).toHaveBeenCalledWith('p1', 'abcd'));
  expect(screen.getByText('abcd')).toBeInTheDocument();
});

it('shows, copies, changes and removes the password', async () => {
  mocks.get.mockResolvedValue('tacos');
  const user = userEvent.setup();
  render(<EventPassword planId="p1" />);
  expect(await screen.findByText('tacos')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Copy password' }));
  expect(mocks.copy).toHaveBeenCalledWith('tacos');
  await user.click(screen.getByRole('button', { name: 'Change' }));
  await user.click(screen.getByRole('button', { name: 'Remove password' }));
  await waitFor(() => expect(mocks.set).toHaveBeenCalledWith('p1', ''));
  expect(await screen.findByRole('button', { name: 'Add password' })).toBeInTheDocument();
});
