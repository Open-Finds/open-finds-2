import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ auth: { current: {} as Record<string, unknown> }, available: vi.fn(), upsert: vi.fn(), refresh: vi.fn(), signOut: vi.fn(), email: vi.fn(), password: vi.fn(), credits: vi.fn(), navigate: vi.fn(), staging: { on: false } }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => api.auth.current }));
vi.mock('../lib/supabase', () => ({
  checkUsernameAvailable: api.available, upsertProfile: api.upsert, signOut: api.signOut, updateUserEmail: api.email, updateUserPassword: api.password, fetchMyCredits: api.credits, subscribeToPush: vi.fn(), stopBrowserPush: vi.fn(),
  isTeam: (role: string) => role !== 'user', fetchSavedVenues: async () => [], fetchActivitySharing: async () => true, saveActivitySharing: vi.fn(), fetchFriends: async () => [], supabase: { auth: {} },
  SUBSCRIPTION_PLANS: { free: { label: 'Free' }, premium_monthly: { label: 'Premium' } },
}));
vi.mock('../lib/notificationSettings', async (load) => ({ ...await load<typeof import('../lib/notificationSettings')>(), fetchNotificationSettings: async () => ({ push_on: false }) }));
vi.mock('../lib/router', () => ({ navigate: api.navigate }));
import { SettingsPage } from './Settings';
import { ThemeProvider } from '../components/ThemeProvider';

const person = (more: object = {}, user: object = {}) => ({ session: { user: { id: 'user-1', email: 'sam@example.com', app_metadata: { providers: ['email'] }, user_metadata: {}, ...user } }, displayName: 'Sam Lee', username: 'sam', refreshProfile: api.refresh,
  subscriptionTier: 'free', premiumUnlocked: false, profileLoaded: true, isVenuePartner: false, role: 'user', ...more });
const open = () => render(<ThemeProvider><SettingsPage onBack={vi.fn()} onEditHome={vi.fn()} onOpenPage={vi.fn()} /></ThemeProvider>);
const row = (name: RegExp) => screen.findByRole('button', { name });
const page = (name: string) => within(screen.getByRole('dialog', { name }));
beforeEach(() => {
  localStorage.clear(); Object.values(api).forEach((f) => { if (typeof f === 'function') f.mockReset(); });
  api.auth.current = person(); api.available.mockResolvedValue(true); api.upsert.mockResolvedValue(undefined); api.refresh.mockResolvedValue(undefined); api.credits.mockResolvedValue(3); api.signOut.mockResolvedValue(undefined);
});

it('shows every setting in short groups, each with how it stands, and nothing folded away', async () => {
  const { container } = open();
  expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(['Account', 'Your app', 'Privacy', 'Help', 'More', 'Developer options']);
  expect(await row(/^Notifications.*Off$/)).toBeInTheDocument();
  expect(await row(/^Appearance.*Simple, automatic$/)).toBeInTheDocument();
  expect(await row(/^What friends see.*Saves, visits$/)).toBeInTheDocument();
  expect(await row(/^Subscription and credits.*Free$/)).toBeInTheDocument();
  expect(container.querySelector('details')).toBeNull();
  expect(screen.getByText(/^Version /)).toBeInTheDocument();
});

it.each(['Edit profile', 'Login and security', 'Appearance', 'Notifications', 'What friends see', 'Shared links', 'Location', 'How the app works', 'Share posts into the app', 'Help and feedback', 'Terms of use', 'Privacy policy', 'Subscription and credits', 'Event checklist'])('%s opens a page with the same name', async (name) => {
  open();
  await act(async () => (await screen.findAllByRole('button', { name: new RegExp(`^${name}`) }))[0].click());
  expect(screen.getByRole('dialog', { name })).toBeInTheDocument();
  expect(page(name).getByRole('button', { name: 'Back' })).toBeInTheDocument();
});

it('Admin is only for the team, as before', async () => {
  const { unmount } = open();
  expect(screen.queryByRole('button', { name: 'Admin' })).toBeNull();
  unmount(); api.auth.current = person({ role: 'staff' }); open();
  await userEvent.click(await row(/^Admin$/));
  expect(api.navigate).toHaveBeenCalledWith('/admin');
});

it('Edit profile: one Save for the name and username, checked as it is typed', async () => {
  open(); await userEvent.click((await screen.findAllByRole('button', { name: 'Edit profile' }))[0]);
  const on = page('Edit profile'), save = on.getByRole('button', { name: 'Save' });
  expect(save).toBeDisabled();
  const username = on.getByLabelText('Username');
  api.available.mockResolvedValue(false);
  await userEvent.clear(username); await userEvent.type(username, 'Mia Lee!');
  expect(username).toHaveValue('mialee');
  expect(await on.findByText('That username is already taken.')).toBeInTheDocument();
  await userEvent.click(save);
  expect(api.upsert).not.toHaveBeenCalled();
  api.available.mockResolvedValue(true);
  await userEvent.type(username, '2');
  expect(await on.findByText('That one is free.')).toBeInTheDocument();
  await userEvent.clear(on.getByLabelText('Name')); await userEvent.type(on.getByLabelText('Name'), 'Sam');
  await userEvent.click(on.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(api.upsert).toHaveBeenCalledWith('Sam', 'mialee2'));
  // The tick comes only once it has really worked, and is said once.
  expect(await on.findByRole('button', { name: 'Saved' })).toBeInTheDocument();
});

it('Back with something not saved asks first', async () => {
  open(); await userEvent.click((await screen.findAllByRole('button', { name: 'Edit profile' }))[0]);
  await userEvent.type(screen.getByLabelText('Name'), 'x');
  await userEvent.click(page('Edit profile').getByRole('button', { name: 'Back' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Keep editing' }));
  expect(screen.getByLabelText('Name')).toHaveValue('Sam Leex');
});

it('someone who signs in with Google is not offered a password that cannot work', async () => {
  api.auth.current = person({}, { app_metadata: { providers: ['google'] } });
  open(); await userEvent.click(await row(/^Login and security/));
  expect(screen.getByText('You sign in with Google')).toBeInTheDocument();
  expect(screen.queryByLabelText('New password')).toBeNull();
  expect(screen.getByRole('button', { name: 'Delete my account' })).toBeInTheDocument();
});

it('changes the email and password, with plain words when one is not right', async () => {
  api.email.mockResolvedValue(undefined); api.password.mockResolvedValue(undefined);
  open(); await userEvent.click(await row(/^Login and security/));
  await userEvent.type(screen.getByLabelText('New password'), 'short');
  await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Use at least 8 characters.');
  await userEvent.type(screen.getByLabelText('New password'), 'er-now');
  await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
  expect(api.password).toHaveBeenCalledWith('shorter-now');
  expect(await screen.findByRole('button', { name: 'Password changed' })).toBeInTheDocument();
  await userEvent.clear(screen.getByLabelText('Email')); await userEvent.type(screen.getByLabelText('Email'), 'new@example.com');
  await userEvent.click(screen.getByRole('button', { name: 'Change email' }));
  expect(await screen.findByText(/Open the link we sent to new@example.com/)).toBeInTheDocument();
});

it('says in words how location stands, and signing out asks first', async () => {
  Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async () => ({ state: 'denied' }) } });
  open();
  await userEvent.click(await row(/^Location.*Blocked$/));
  expect(screen.getByText(/Your browser is blocking it/)).toBeInTheDocument();
  await userEvent.click(page('Location').getByRole('button', { name: 'Back' }));
  await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(api.signOut).not.toHaveBeenCalled();
  await userEvent.click(within(screen.getByRole('dialog', { name: 'Sign out?' })).getByRole('button', { name: 'Sign out' }));
  await waitFor(() => expect(api.signOut).toHaveBeenCalledTimes(1));
  Reflect.deleteProperty(navigator, 'permissions');
});
