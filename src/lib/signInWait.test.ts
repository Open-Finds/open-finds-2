import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/**
 * 30 Dec 2026: the founder opened the app and every place was gone. Renewing the sign-in had failed on the way, so the client asked as
 * nobody, the database answered "none" (200, not an error), and the empty lists replaced the copy on the phone.
 */
const url = 'https://signin-wait.supabase.co', key = 'sb-signin-wait-auth-token';
const me = '11111111-1111-4111-8111-111111111111';
const fakeJwt = (n: number) => [{ alg: 'HS256', typ: 'JWT' }, { sub: me, exp: 9999999999, n }].map((p) => btoa(JSON.stringify(p)).replace(/=+$/, '')).join('.') + '.sig';
const kept = (secondsLeft: number) => ({ access_token: fakeJwt(1), refresh_token: 'old', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + secondsLeft, user: { id: me, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' } });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const asked: string[] = [];
let renew: () => Promise<Response>;
beforeEach(() => {
  vi.resetModules(); vi.stubEnv('VITE_SUPABASE_URL', url); vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon'); localStorage.clear(); asked.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const at = String(input);
    if (at.includes('/auth/v1/token')) { asked.push('renew'); return renew(); }
    const who = new Headers(init?.headers).get('Authorization') === 'Bearer anon' ? 'nobody' : 'me';
    asked.push(`${who} ${/rest\/v1\/(\w+)/.exec(at)?.[1]}`);
    // What the database really does: nobody has no places, and that is not an error.
    return json(who === 'me' && at.includes('saved_venues') ? [{ id: 'v1', name: 'Ho Liao' }] : []);
  }));
});
afterEach(async () => { vi.restoreAllMocks(); vi.useRealTimers(); await (await import('./supabase')).supabase.auth.stopAutoRefresh(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it('never takes "nobody has any" for an answer while the sign-in could not be renewed', async () => {
  localStorage.setItem(key, JSON.stringify(kept(-60)));
  // The renewal is refused for now, as when the connection drops in the middle.
  renew = async () => json({}, 503);
  const { fetchSavedVenues, fetchAllPlans, fetchFriends, fetchInvitedPlanIds } = await import('./supabase');
  // Its own retries last half a minute: end them at once.
  const start = Date.now(); let n = 0; vi.spyOn(Date, 'now').mockImplementation(() => start + n++ * 5000);
  await expect(fetchSavedVenues()).rejects.toMatchObject({ message: expect.stringContaining('sign-in') });
  vi.spyOn(Date, 'now').mockReturnValue(start + n * 5000);
  await expect(fetchAllPlans()).rejects.toBeTruthy();
  await expect(fetchFriends()).rejects.toBeTruthy();
  await expect(fetchInvitedPlanIds()).rejects.toBeTruthy();
  expect(asked.filter((a) => a.startsWith('nobody'))).toEqual([]);
  expect(localStorage.getItem(key)).toContain('old');
}, 20_000);

it('asks as nobody when nobody is signed in: shared links keep working', async () => {
  const { fetchSavedVenues, fetchFriends } = await import('./supabase');
  await expect(fetchSavedVenues()).resolves.toEqual([]);
  await expect(fetchFriends()).resolves.toEqual([]);
  expect(asked).toEqual(['nobody saved_venues']);
});

it('tries a renewal that got lost again after 6 seconds, not 20', async () => {
  localStorage.setItem(key, JSON.stringify(kept(-60)));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  let tries = 0;
  const real = globalThis.fetch;
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => String(input).includes('/auth/v1/token') && tries++ === 0
    ? new Promise((_, no) => init?.signal?.addEventListener('abort', () => no(init.signal?.reason)))
    : real(input, init)));
  renew = async () => json({ ...kept(3600), access_token: fakeJwt(2), refresh_token: 'new' });
  const { fetchSavedVenues } = await import('./supabase');
  const places = fetchSavedVenues();
  await vi.advanceTimersByTimeAsync(6500);
  vi.useRealTimers();
  await expect(places).resolves.toHaveLength(1);
  expect(asked).toEqual(['renew', 'me saved_venues']);
});

it('tells the screens once when the sign-in is back, and only after something had to wait', async () => {
  const { signInBack, signInNotReady, SIGN_IN_BACK } = await import('./signInWait');
  const told = vi.fn(); window.addEventListener(SIGN_IN_BACK, told);
  signInBack(); await new Promise((r) => setTimeout(r, 5));
  expect(told).not.toHaveBeenCalled();
  expect(signInNotReady().name).toBe('AbortError'); signInBack(); signInBack();
  await vi.waitFor(() => expect(told).toHaveBeenCalledTimes(1));
  window.removeEventListener(SIGN_IN_BACK, told);
});
