import { describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ signOut: vi.fn<(options?: { scope?: string }) => Promise<{ error: null }>>(async () => ({ error: null })) }));
vi.mock('@supabase/supabase-js', async original => ({
  ...(await original<typeof import('@supabase/supabase-js')>()),
  createClient: () => ({ auth: { ...auth, onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } }),
}));

describe('signOut', () => {
  it('signs out only this device, so signing out on the computer keeps the phone signed in', async () => {
    const { signOut } = await import('./supabase');
    await signOut();
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});
