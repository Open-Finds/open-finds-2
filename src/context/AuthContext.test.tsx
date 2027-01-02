import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { AuthRetryableFetchError, type Session } from '@supabase/supabase-js';

const api = vi.hoisted(() => ({
  fetchProfile: vi.fn(), fetchPremiumUnlocked: vi.fn(), claimDeviceRows: vi.fn(), keptSession: vi.fn(),
  getSession: vi.fn(), signOut: vi.fn(), change: { current: (() => {}) as (event: string, session: unknown) => void },
}));
vi.mock('../lib/supabase', () => ({
  ...api, arrivedFromPasswordReset: false,
  supabase: { auth: { getSession: api.getSession, signOut: api.signOut, onAuthStateChange: (f: typeof api.change.current) => { api.change.current = f; return { data: { subscription: { unsubscribe: () => {} } } }; } } },
}));
vi.mock('../lib/monitoring', () => ({ setMonitoringUser: vi.fn() }));
import { AuthProvider, useAuth } from './AuthContext';
import { flushCache, resetCacheForTests, setCacheOwner, writeCached } from '../lib/cache';
import { SIGN_IN_BACK, signInNotReady } from '../lib/signInWait';

const session = { access_token: 'a', refresh_token: 'r', user: { id: 'me' } } as Session;
const profile = { display_name: 'Robin', username: 'robin', dietary_preferences: [], role: 'user' };
function Screen() {
  const { loading, session: s, profileLoaded, displayName } = useAuth();
  return <p>{loading ? 'loading' : !s ? 'signed out' : !profileLoaded ? 'no profile' : displayName}</p>;
}
const open = () => render(<AuthProvider><Screen /></AuthProvider>);
/** The app was used before on this phone, by this person. */
const usedBefore = (owner = 'me') => { setCacheOwner(owner); writeCached('auth:profile', { profile, premium: false }); flushCache(); resetCacheForTests(); };
const never = () => new Promise(() => {});

beforeEach(() => {
  [api.fetchProfile, api.fetchPremiumUnlocked, api.claimDeviceRows, api.keptSession, api.getSession].forEach((f) => f.mockReset());
  localStorage.clear(); resetCacheForTests();
  api.keptSession.mockReturnValue(session); api.fetchPremiumUnlocked.mockResolvedValue(false); api.claimDeviceRows.mockResolvedValue(undefined);
  api.fetchProfile.mockResolvedValue(profile); api.getSession.mockResolvedValue({ data: { session }, error: null });
});

it('opens on the last copy at once, before the network has answered (founder, 25 Dec)', () => {
  usedBefore();
  api.getSession.mockReturnValue(never());
  open();
  expect(screen.getByText('Robin')).toBeInTheDocument();
});

it('waits the first time, then keeps the profile for the next opening', async () => {
  const first = open();
  expect(screen.getByText('loading')).toBeInTheDocument();
  expect(await screen.findByText('Robin')).toBeInTheDocument();
  await waitFor(() => { flushCache(); expect(localStorage.getItem('unsaved-cache:v1:auth:profile')).toContain('robin'); });
  first.unmount(); resetCacheForTests();
  api.getSession.mockReturnValue(never());
  open();
  expect(screen.getByText('Robin')).toBeInTheDocument();
});

it('never shows one person the copy of another', () => {
  usedBefore('someone-else');
  api.getSession.mockReturnValue(never());
  open();
  expect(screen.getByText('loading')).toBeInTheDocument();
});

it('with no signal it stays on the last copy; when the sign-in really ended it signs out', async () => {
  usedBefore();
  api.getSession.mockResolvedValue({ data: { session: null }, error: new AuthRetryableFetchError('offline', 0) });
  const offline = open();
  await act(async () => { api.change.current('INITIAL_SESSION', null); });
  expect(screen.getByText('Robin')).toBeInTheDocument();
  offline.unmount();
  api.getSession.mockResolvedValue({ data: { session: null }, error: null });
  open();
  expect(await screen.findByText('signed out')).toBeInTheDocument();
});

it('signing out while it was still checking signs out', async () => {
  usedBefore();
  api.getSession.mockReturnValue(never());
  open();
  await act(async () => { api.change.current('SIGNED_OUT', null); });
  expect(screen.getByText('signed out')).toBeInTheDocument();
});

it('loads each person once when the app opens, though the sign-in is reported twice (29 Dec)', async () => {
  api.claimDeviceRows.mockResolvedValue({ plans: 0, trips: 0 });
  open();
  await act(async () => { api.change.current('INITIAL_SESSION', session); });
  expect(await screen.findByText('Robin')).toBeInTheDocument();
  await act(async () => { api.change.current('INITIAL_SESSION', session); });
  expect(api.fetchProfile).toHaveBeenCalledTimes(1);
  expect(api.fetchPremiumUnlocked).toHaveBeenCalledTimes(1);
  expect(api.claimDeviceRows).toHaveBeenCalledTimes(1);
});

it('tries again when the first load failed, so nobody is left waiting', async () => {
  api.fetchProfile.mockRejectedValueOnce(new Error('offline'));
  open();
  await waitFor(() => expect(api.fetchProfile).toHaveBeenCalledTimes(1));
  await act(async () => { api.change.current('INITIAL_SESSION', session); });
  expect(await screen.findByText('Robin')).toBeInTheDocument();
});

it('an answer that arrives after someone else signed in is dropped', async () => {
  let late: (p: unknown) => void = () => {};
  api.fetchProfile.mockReturnValueOnce(new Promise((done) => { late = done; }));
  open();
  await waitFor(() => expect(api.fetchProfile).toHaveBeenCalledTimes(1));
  api.fetchProfile.mockResolvedValue({ ...profile, display_name: 'Someone Else' });
  await act(async () => { api.change.current('SIGNED_IN', { ...session, user: { id: 'other' } }); });
  expect(await screen.findByText('Someone Else')).toBeInTheDocument();
  await act(async () => { late(profile); });
  expect(screen.getByText('Someone Else')).toBeInTheDocument();
});

it('a sign-in renewed late loads the person and tells the screens that had to wait (30 Dec)', async () => {
  usedBefore();
  api.getSession.mockResolvedValue({ data: { session: null }, error: new AuthRetryableFetchError('offline', 0) });
  open();
  await act(async () => { api.change.current('INITIAL_SESSION', null); });
  expect(api.fetchProfile).not.toHaveBeenCalled();
  const told = vi.fn(); window.addEventListener(SIGN_IN_BACK, told); signInNotReady();
  await act(async () => { api.change.current('TOKEN_REFRESHED', session); });
  await waitFor(() => expect(told).toHaveBeenCalledTimes(1));
  expect(api.fetchProfile).toHaveBeenCalledTimes(1);
  // An ordinary renewal later on changes nothing.
  await act(async () => { api.change.current('TOKEN_REFRESHED', session); });
  expect(api.fetchProfile).toHaveBeenCalledTimes(1);
  window.removeEventListener(SIGN_IN_BACK, told);
});
