import { describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ signOut: vi.fn<(options?: { scope?: string }) => Promise<{ error: null }>>(async () => ({ error: null })) }));
const removed = vi.hoisted(() => vi.fn());
vi.mock('@supabase/supabase-js', async original => ({
  ...(await original<typeof import('@supabase/supabase-js')>()),
  createClient: () => ({ from: (table: string) => ({ delete: () => ({ eq: async (column: string, value: string) => { removed(table, column, value); return { error: null }; } }) }), auth: { ...auth, onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } }),
}));

describe('signOut', () => {
  it('signs out only this device, so signing out on the computer keeps the phone signed in', async () => {
    const { signOut } = await import('./supabase');
    await signOut();
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('stops this browser getting the account’s notifications, before the sign-in ends (29 Dec)', async () => {
    const unsubscribe = vi.fn(async () => true);
    const registration = { pushManager: { getSubscription: async () => ({ endpoint: 'https://push.example/1', unsubscribe }) } };
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => registration } });
    auth.signOut.mockImplementationOnce(async () => { expect(removed).toHaveBeenCalledWith('push_subscriptions', 'endpoint', 'https://push.example/1'); return { error: null }; });
    const { signOut } = await import('./supabase');
    await signOut();
    expect(unsubscribe).toHaveBeenCalled();
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });
});
