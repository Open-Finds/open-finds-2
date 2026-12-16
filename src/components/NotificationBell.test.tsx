import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { NotificationBell } from './NotificationBell';
import { ProfileButton } from './ProfileButton';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ displayName: 'QA', username: 'qa', session: { user: { id: 'qa', user_metadata: {} } } }) }));
vi.mock('../lib/supabase', () => ({ supabase: {} }));

it('keeps the bell fixed in the corner, whatever the page, with its unread count (founder, 16 Dec)', async () => {
  const open = vi.fn();
  const { rerender } = render(<NotificationBell unreadCount={12} onClick={open} />);
  const bell = screen.getByRole('button', { name: 'Notifications, 12 unread' });
  expect(bell).toHaveClass('fixed', 'right-4');
  expect(bell).toHaveTextContent('9+');
  await userEvent.click(bell);
  expect(open).toHaveBeenCalledOnce();
  rerender(<NotificationBell onClick={open} />);
  expect(screen.getByRole('button', { name: 'Notifications' })).toHaveTextContent('');
});

it('opens Settings from the profile picture', async () => {
  const settings = vi.fn();
  render(<ProfileButton onSettings={settings} />);
  await userEvent.click(screen.getByRole('button', { name: 'Your profile' }));
  await userEvent.click(screen.getByRole('button', { name: 'Edit name and details' }));
  expect(settings).toHaveBeenCalledOnce();
});
