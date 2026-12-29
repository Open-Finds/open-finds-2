import { edgeAuthHeaders } from './edgeAuth';
import { clearCache } from './cache';
import { stopBrowserPush, supabase } from './supabase';

/** What has to be settled first: a subscription that renews, a venue they manage, or a place on our team. */
export type DeletionBlock = 'subscription' | 'venue' | 'team';
export type DeletionCheck = { blocked: DeletionBlock | null; plans: number; albums_passed_on: number };
/** What has to be typed, exactly. */
export const CONFIRM_WORD = 'DELETE';

async function call(body: Record<string, unknown>): Promise<Response> {
  return fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/delete-account`, { method: 'POST', headers: await edgeAuthHeaders(), body: JSON.stringify(body) });
}

export async function checkAccountDeletion(): Promise<DeletionCheck> {
  const res = await call({ action: 'check' });
  if (!res.ok) throw new Error('Could not check your account. Check your connection and try again.');
  return await res.json() as DeletionCheck;
}

/** Everything this phone kept for that person: drafts, waiting AI Save results, the last copy of each screen. */
function forgetOnThisPhone(userId: string) {
  clearCache();
  for (const store of [localStorage, sessionStorage]) {
    try {
      const keys = Array.from({ length: store.length }, (_, i) => store.key(i)).filter((key): key is string => !!key && key.includes(userId));
      keys.forEach((key) => store.removeItem(key));
    } catch { /* storage closed: nothing was kept */ }
  }
}

/** Throws with words for the person when it did not happen. */
export async function deleteMyAccount(userId: string): Promise<void> {
  const res = await call({ action: 'delete', confirm: CONFIRM_WORD });
  if (!res.ok) {
    const problem = await res.json().catch(() => null) as { error?: string } | null;
    throw new Error(problem?.error ?? 'Your account could not be deleted. Please try again.');
  }
  forgetOnThisPhone(userId);
  await stopBrowserPush();
  // The account no longer exists, so only this phone's sign-in is left to remove.
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
}
