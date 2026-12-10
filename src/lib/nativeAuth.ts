import { createClient } from '@supabase/supabase-js';
import { nativeShare } from './nativeShare';
import { stagingSupabase } from './publicRecommendation.js';
import { safeStorage, supabase, type OAuthProvider } from './supabase';

/**
 * Google/Facebook sign-in inside the Android app.
 *
 * Google refuses to sign people in inside an app's own web view, so the phone's
 * browser does it and then reopens the app on <scheme>://auth?code=… (listed in
 * Supabase's Redirect URLs; the scheme is in AndroidManifest.xml). Another app
 * could claim the same scheme, so this uses PKCE: the code is worthless without
 * the verifier kept in this app. Only this client uses PKCE; the main one stays
 * on the implicit flow so password-reset emails open on any device.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string;
// michael-apk sets its own (VITE_AUTH_SCHEME), so signing in there never reopens The Unsaved instead.
export const AUTH_RETURN = (import.meta.env.VITE_AUTH_SCHEME || (url === stagingSupabase ? 'theunsaved-staging' : 'theunsaved')) + '://auth';
const STORAGE_KEY = 'unsaved-native-sign-in';

const client = createClient(url, import.meta.env.VITE_SUPABASE_ANON_KEY as string, {
  auth: {
    storage: safeStorage, storageKey: STORAGE_KEY, flowType: 'pkce',
    // Kept on the phone: Android may close the app while the browser is open.
    persistSession: true, autoRefreshToken: false, detectSessionInUrl: false,
  },
});

/** Opens the phone's browser (Capacitor sends any outside address there). */
export async function startNativeSignIn(provider: OAuthProvider, open = (address: string) => window.location.assign(address)) {
  const { data, error } = await client.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: AUTH_RETURN,
      skipBrowserRedirect: true,
      queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined,
    },
  });
  if (error) throw error;
  open(data.url);
}

/** Finishes a sign-in the browser handed back. False when there was none waiting. */
export async function finishNativeSignIn(): Promise<boolean> {
  const { value } = await nativeShare.takeAuth();
  if (!value || !value.startsWith(AUTH_RETURN)) return false;
  const params = new URL(value).searchParams;
  const code = params.get('code');
  if (!code) throw new Error(params.get('error_description') || 'Sign-in was cancelled. Please try again.');
  try {
    const { data, error } = await client.auth.exchangeCodeForSession(code);
    if (error) throw new Error("Sign-in didn't finish. Please try again.");
    const { access_token, refresh_token } = data.session;
    const { error: failed } = await supabase.auth.setSession({ access_token, refresh_token });
    if (failed) throw failed;
    return true;
  } finally {
    // The main client holds the session now; a second copy would go stale.
    safeStorage.removeItem(STORAGE_KEY);
  }
}
