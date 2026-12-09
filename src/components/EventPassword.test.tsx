import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const mocks = vi.hoisted(() => ({ set: vi.fn() }));
vi.mock('../lib/supabase', () => ({ setPlanPassword: mocks.set }));
import { EventPasswordDialog } from './EventPassword';

beforeEach(() => { mocks.set.mockReset().mockResolvedValue(undefined); });

it('the pop-up saves a 6 to 64 character password (founder, 9 Dec)', async () => {
  const onClose = vi.fn();
  const user = userEvent.setup();
  render(<EventPasswordDialog planId="p1" open onClose={onClose} />);
  await user.type(screen.getByRole('textbox', { name: 'Event password' }), 'abcde');
  await user.click(screen.getByRole('button', { name: 'Save password' }));
  expect(screen.getByRole('alert')).toHaveTextContent('6 to 64');
  await user.type(screen.getByRole('textbox', { name: 'Event password' }), 'f');
  await user.click(screen.getByRole('button', { name: 'Save password' }));
  await waitFor(() => expect(mocks.set).toHaveBeenCalledWith('p1', 'abcdef'));
  expect(onClose).toHaveBeenCalled();
});

it('Not now closes without a password', async () => {
  const onClose = vi.fn();
  render(<EventPasswordDialog planId="p1" open onClose={onClose} />);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Not now' }));
  expect(onClose).toHaveBeenCalled();
  expect(mocks.set).not.toHaveBeenCalled();
});
