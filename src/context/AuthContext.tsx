import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { supabase, fetchProfile, fetchPremiumUnlocked, claimDeviceRows, arrivedFromPasswordReset, keptSession, type AppRole, type SubscriptionTier } from '../lib/supabase';
import { setMonitoringUser } from '../lib/monitoring';
import { signInBack } from '../lib/signInWait';
import { cacheOwner, clearCache, readCached, setCacheOwner, writeCached } from '../lib/cache';

type AuthContextType = {
  session: Session | null;
  loading: boolean;
  profileLoaded: boolean;
  displayName: string | null;
  username: string | null;
  dietaryPreferences: string[];
  subscriptionTier: SubscriptionTier;
  /** Stripe's view: active, trialing, past_due, or canceling (ends at renewsAt). */
  subscriptionStatus: string;
  subscriptionRenewsAt: string | null;
  /** Open testing: everyone has Premium limits, whatever their tier. */
  premiumUnlocked: boolean;
  isVenuePartner: boolean;
  /** user, staff (venue partners) or admin (also the team). */
  role: AppRole;
  /** Signed in from a password-reset email: ask for a new password first. */
  passwordRecovery: boolean;
  endPasswordRecovery: () => void;
  refreshProfile: () => Promise<void>;
};

type Profile = NonNullable<Awaited<ReturnType<typeof fetchProfile>>>;
/** The profile as it last was, kept on the phone with the rest of this account's copy. */
const PROFILE = 'auth:profile';
type KeptProfile = { profile: Profile; premium: boolean };

/**
 * Who was here last time, so the app opens on its last copy at once instead of a loading screen (founder, 25 Dec 2026).
 * Null for a first sign-in, a different account, or someone still without a username.
 */
function lastTime(): { session: Session; kept: KeptProfile } | null {
  if (arrivedFromPasswordReset) return null;
  const session = keptSession();
  if (!session || cacheOwner() !== session.user.id) return null;
  const kept = readCached<KeptProfile>(PROFILE);
  return kept?.profile?.username ? { session, kept } : null;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  loading: true,
  profileLoaded: false,
  displayName: null,
  username: null,
  dietaryPreferences: [],
  subscriptionTier: 'free',
  subscriptionStatus: 'active',
  subscriptionRenewsAt: null,
  premiumUnlocked: false,
  isVenuePartner: false,
  role: 'user',
  passwordRecovery: false,
  endPasswordRecovery: () => {},
  refreshProfile: async () => {},
});

export function AuthProvider({ children, compact = false }: { children: ReactNode; compact?: boolean }) {
  const [start] = useState(() => (compact ? null : lastTime()));
  const was = start?.kept.profile;
  const [session, setSession] = useState<Session | null>(start?.session ?? null);
  const [loading, setLoading] = useState(!start);
  const [profileLoaded, setProfileLoaded] = useState(!!start);
  const [displayName, setDisplayName] = useState<string | null>(was?.display_name || null);
  const [username, setUsername] = useState<string | null>(was?.username || null);
  const [dietaryPreferences, setDietaryPreferences] = useState<string[]>(was?.dietary_preferences ?? []);
  const [subscriptionTier, setSubscriptionTier] = useState<SubscriptionTier>(was?.subscription_tier ?? 'free');
  const [subscriptionStatus, setSubscriptionStatus] = useState(was?.subscription_status ?? 'active');
  const [subscriptionRenewsAt, setSubscriptionRenewsAt] = useState<string | null>(was?.subscription_renews_at ?? null);
  const [premiumUnlocked, setPremiumUnlocked] = useState(start?.kept.premium ?? false);
  // Only decides what is drawn: the server checks the role itself.
  const [role, setRole] = useState<AppRole>(was?.role ?? 'user');
  const [isVenuePartner, setIsVenuePartner] = useState(was?.is_venue_partner ?? false);
  const [passwordRecovery, setPasswordRecovery] = useState(arrivedFromPasswordReset);

  /** Whose profile is on screen. A failed reload for the same person keeps it instead of starting them over. */
  const profileUser = useRef<string | null>(start?.session.user.id ?? null);

  /** Whose profile is wanted now: an answer that comes back for someone who has left is dropped. */
  const wanted = useRef<string | null>(null);
  /** Whose profile has really been loaded since the app opened, not only shown from the kept copy. */
  const opened = useRef<string | null>(null);

  const loadProfile = async (userId: string) => {
    wanted.current = userId;
    try {
      // Together, not one after the other.
      const [profile, premium] = await Promise.all([fetchProfile(userId), fetchPremiumUnlocked().catch(() => false)]);
      if (wanted.current !== userId) return;
      setDisplayName(profile?.display_name || null);
      setUsername(profile?.username || null);
      setDietaryPreferences(profile?.dietary_preferences ?? []);
      setSubscriptionTier(profile?.subscription_tier ?? 'free');
      setSubscriptionStatus(profile?.subscription_status ?? 'active');
      setSubscriptionRenewsAt(profile?.subscription_renews_at ?? null);
      setPremiumUnlocked(premium);
      setIsVenuePartner(profile?.is_venue_partner ?? false);
      setRole(profile?.role ?? 'user');
      profileUser.current = userId;
      opened.current = userId;
      if (profile && cacheOwner() === userId) writeCached(PROFILE, { profile, premium } satisfies KeptProfile);
    } catch {
      if (wanted.current !== userId) return;
      // Coming back to the app, the network is often not ready yet. Treating that as a new account
      // once sent the user back to Home and cleared their plan draft.
      if (profileUser.current === userId) return;
      setDietaryPreferences([]);
      setSubscriptionTier('free');
      setIsVenuePartner(false);
      setRole('user');
    } finally {
      if (wanted.current === userId) setProfileLoaded(true);
    }
  };

  const refreshProfile = async () => {
    const { data: { session: s } } = await supabase.auth.getSession();
    if (s?.user.id) await loadProfile(s.user.id);
  };

  /**
   * Adopt this device's plans and trips into the account.
   *
   * Runs once each time the app opens rather than only on sign-in, so a user who
   * installed the app anonymously, created plans, and later signed in on the
   * same browser keeps that work. The RPC only touches rows with no owner and
   * is idempotent. One that did not work is tried again at the next sign-in event.
   */
  const claimed = useRef<string | null>(null);
  const claimForSession = async (userId: string) => {
    if (claimed.current === userId) return;
    try {
      if (await claimDeviceRows()) claimed.current = userId;
    } catch { /* non-fatal — device-scoped access still works */ }
  };

  /**
   * Opening the app reports the same sign-in twice (getSession, and the INITIAL_SESSION event): each person is loaded
   * once. A first load that failed is tried again, and signing out starts over.
   */
  const opening = useRef<string | null>(null);
  const openFor = (userId: string, again: boolean) => {
    if (opening.current === userId || (!again && opened.current === userId)) return;
    opening.current = userId;
    void Promise.all([loadProfile(userId), claimForSession(userId)]).then(() => { if (opening.current === userId) opening.current = null; });
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => {
      // No signal to check the sign-in with: keep showing the last copy. It is checked again when there is one.
      if (!data.session && start && isAuthRetryableFetchError(error)) return;
      // A reset link that didn't sign anyone in (expired, used) asks nothing.
      if (!data.session) setPasswordRecovery(false);
      setSession(data.session);
      setMonitoringUser(data.session?.user.id ?? null);
      setCacheOwner(data.session?.user.id ?? null);
      if (data.session?.user.id && !compact) {
        openFor(data.session.user.id, false);
      } else {
        setProfileLoaded(true);
      }
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      // The client could not confirm the kept sign-in yet; getSession above decides whether that was only the signal.
      if (event === 'INITIAL_SESSION' && !s && start) return;
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
      if (event === 'SIGNED_OUT') setPasswordRecovery(false);
      setSession(s);
      setMonitoringUser(s?.user.id ?? null);
      if (s) signInBack();
      if (!s?.user.id) { wanted.current = null; opening.current = null; opened.current = null; claimed.current = null; }
      // Signing out empties the copy kept on the phone; a new account replaces it.
      if (event === 'SIGNED_OUT') clearCache(); else setCacheOwner(s?.user.id ?? null);
      // The same person again (a refreshed sign-in when coming back to the app) keeps the screen as it is.
      const samePerson = !!s?.user.id && s.user.id === profileUser.current;
      // Unless only the kept copy has been shown so far: then this is the first time they can really be loaded.
      if (samePerson && event === 'TOKEN_REFRESHED' && opened.current === s?.user.id) return;
      if (!samePerson) setProfileLoaded(false);
      if (!s?.user.id) profileUser.current = null;
      if (s?.user.id && !compact) {
        openFor(s.user.id, event !== 'INITIAL_SESSION');
      } else {
        setDisplayName(null);
        setUsername(null);
        setDietaryPreferences([]);
        setSubscriptionTier('free');
        setIsVenuePartner(false);
        setRole('user');
        setProfileLoaded(true);
      }
    });

    return () => subscription.unsubscribe();
  }, [compact, start]);

  // A role given while the app is open (someone just made a worker) shows up
  // as soon as they come back to the app, with no need to sign in again.
  // Only the role: a failed check changes nothing.
  useEffect(() => {
    if (compact) return;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      const { data: { session: s } } = await supabase.auth.getSession();
      if (!s?.user.id) return;
      try {
        const p = await fetchProfile(s.user.id);
        if (p) setRole(p.role ?? 'user');
      } catch { /* keep what we have */ }
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [compact]);

  return (
    <AuthContext.Provider value={{ session, loading, profileLoaded, displayName, username, dietaryPreferences, subscriptionTier, subscriptionStatus, subscriptionRenewsAt, premiumUnlocked, isVenuePartner, role, passwordRecovery, endPasswordRecovery: () => setPasswordRecovery(false), refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
