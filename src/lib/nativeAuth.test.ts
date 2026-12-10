import { beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ oauth: vi.fn(), exchange: vi.fn(), setSession: vi.fn(), takeAuth: vi.fn(), remove: vi.fn(), options: {} as Record<string, unknown> }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: (_url: string, _key: string, options: { auth: Record<string, unknown> }) => {
    m.options = options.auth;
    return { auth: { signInWithOAuth: m.oauth, exchangeCodeForSession: m.exchange } };
  },
}));
vi.mock('./supabase', () => ({ supabase: { auth: { setSession: m.setSession } }, safeStorage: { removeItem: m.remove } }));
vi.mock('./nativeShare', () => ({ nativeShare: { takeAuth: m.takeAuth } }));
import { finishNativeSignIn, startNativeSignIn } from './nativeAuth';

beforeEach(() => { [m.oauth, m.exchange, m.setSession, m.takeAuth, m.remove].forEach((f) => f.mockReset()); });

it('opens Google in the browser and asks to come back to the app', async () => {
  m.oauth.mockResolvedValue({ data: { url: 'https://example.test/google' }, error: null });
  const open = vi.fn();
  await startNativeSignIn('google', open);
  expect(m.options).toMatchObject({ flowType: 'pkce', persistSession: true });
  expect(m.oauth.mock.calls[0][0].options).toMatchObject({ redirectTo: 'theunsaved://auth', skipBrowserRedirect: true });
  expect(open).toHaveBeenCalledWith('https://example.test/google');
});

it('signs the app in with the code the browser brought back', async () => {
  m.takeAuth.mockResolvedValue({ value: 'theunsaved://auth?code=abc' });
  m.exchange.mockResolvedValue({ data: { session: { access_token: 'a', refresh_token: 'r' } }, error: null });
  m.setSession.mockResolvedValue({ error: null });
  await expect(finishNativeSignIn()).resolves.toBe(true);
  expect(m.exchange).toHaveBeenCalledWith('abc');
  expect(m.setSession).toHaveBeenCalledWith({ access_token: 'a', refresh_token: 'r' });
  expect(m.remove).toHaveBeenCalled();
});

it('ignores a return address that is not ours, and reports a cancelled sign-in', async () => {
  m.takeAuth.mockResolvedValue({ value: 'other://auth?code=abc' });
  await expect(finishNativeSignIn()).resolves.toBe(false);
  m.takeAuth.mockResolvedValue({ value: 'theunsaved://auth?error=access_denied&error_description=Cancelled' });
  await expect(finishNativeSignIn()).rejects.toThrow('Cancelled');
  expect(m.exchange).not.toHaveBeenCalled();
  expect(m.setSession).not.toHaveBeenCalled();
});

it('does not sign in when the code is refused', async () => {
  m.takeAuth.mockResolvedValue({ value: 'theunsaved://auth?code=stolen' });
  m.exchange.mockResolvedValue({ data: { session: null }, error: new Error('bad verifier') });
  await expect(finishNativeSignIn()).rejects.toThrow("didn't finish");
  expect(m.setSession).not.toHaveBeenCalled();
});
