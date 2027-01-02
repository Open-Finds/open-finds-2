import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), save: vi.fn(), start: vi.fn(), native: { value: true } }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => mocks.native.value } }));
vi.mock('../lib/phonePush', () => ({ startPhonePush: mocks.start }));
vi.mock('../lib/notificationSettings', async (orig) => ({
  ...(await orig<typeof import('../lib/notificationSettings')>()),
  fetchNotificationSettings: mocks.fetch, saveNotificationSettings: mocks.save,
}));
import { NotificationSwitches } from './NotificationSwitches';
import { NOTIFICATION_DEFAULTS } from '../lib/notificationSettings';

beforeEach(() => {
  mocks.native.value = true;
  mocks.fetch.mockReset().mockResolvedValue(NOTIFICATION_DEFAULTS);
  mocks.save.mockReset().mockResolvedValue(undefined);
  mocks.start.mockReset().mockResolvedValue('on');
});

it('phone notifications can be switched off, and back on (founder, 22 Dec: "I can\'t turn it on or off")', async () => {
  const user = userEvent.setup();
  render(<NotificationSwitches userId="u1" />);
  const main = await screen.findByRole('switch', { name: 'Phone notifications' });
  await waitFor(() => expect(main).toBeEnabled());
  expect(main).toBeChecked();
  await user.click(main);
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith('u1', { ...NOTIFICATION_DEFAULTS, push_on: false }));
  expect(screen.getByText('Off. Everything still shows in the bell.')).toBeInTheDocument();
  expect(screen.queryByRole('switch', { name: 'Plans' })).not.toBeInTheDocument();
});

it('each group has its own switch; Suggestions starts off', async () => {
  const user = userEvent.setup();
  render(<NotificationSwitches userId="u1" />);
  const friends = await screen.findByRole('switch', { name: 'Friends' });
  await waitFor(() => expect(friends).toBeEnabled());
  expect(screen.getByRole('switch', { name: 'Suggestions' })).not.toBeChecked();
  await user.click(friends);
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith('u1', { ...NOTIFICATION_DEFAULTS, friends: false }));
});

it('says where to turn them on when the phone blocks them', async () => {
  mocks.start.mockResolvedValue('denied');
  render(<NotificationSwitches userId="u1" />);
  expect(await screen.findByText(/Your phone is blocking notifications/)).toBeInTheDocument();
});

it('puts the switch back when saving fails', async () => {
  mocks.save.mockRejectedValue(new Error('offline'));
  const user = userEvent.setup();
  render(<NotificationSwitches userId="u1" />);
  const plans = await screen.findByRole('switch', { name: 'Plans' });
  await waitFor(() => expect(plans).toBeEnabled());
  await user.click(plans);
  expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved');
  expect(plans).toBeChecked();
});

it('the website has no AI Save switch', async () => {
  mocks.native.value = false;
  render(<NotificationSwitches userId="u1" />);
  await screen.findByRole('switch', { name: 'Notifications' });
  expect(screen.queryByRole('switch', { name: 'AI Save' })).not.toBeInTheDocument();
});
