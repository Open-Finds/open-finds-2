import { onePerPerson } from './guestList';
import { createClient, type Session } from '@supabase/supabase-js';
import { Capacitor } from '@capacitor/core';
import { shareRequests } from './sharedRequests';
import { signInNotReady } from './signInWait';
import { isPlacePhoto } from './placePhoto';
import { normalizeTags } from './taxonomy';
import { NO_DATE } from './noDate';
import { existingPlanKey, planKey } from './myRsvp';
import { addLocalSavedPlan, readLocalSavedPlans, removeLocalSavedPlan } from './savedPlans';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
const stagingEmailRedirect = supabaseUrl === 'https://crpkzysdtnoomzimibhe.supabase.co'
  ? 'https://theunsaved-git-feature-ai-save-quick-share-date-planner.vercel.app/'
  : undefined;

// Catches Safari private-mode SecurityError so the app never crashes on startup,
// while still persisting sessions normally in regular browsers.
export const safeStorage = {
  getItem: (key: string): string | null => {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  setItem: (key: string, value: string): void => {
    try { localStorage.setItem(key, value); } catch { /* private mode — nothing to persist to */ }
  },
  removeItem: (key: string): void => {
    try { localStorage.removeItem(key); } catch { /* private mode — nothing to remove */ }
  },
};

/**
 * How this page was opened from an auth email or sign-in redirect, read
 * before the client takes the session out of the URL (it then clears the
 * #access_token=… part). Hash routes (#/plan/…) carry no such parameters.
 */
const authRedirect = (() => {
  try {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    return { type: params.get('type'), error: params.get('error_description') };
  } catch {
    return { type: null, error: null };
  }
})();

/** Opened from a password-reset email: the app asks for a new password. */
export const arrivedFromPasswordReset = authRedirect.type === 'recovery';

/** Why an email link didn't work (e.g. it expired), for the sign-in screen. */
export const authLinkError: string | null = authRedirect.error;

/**
 * Every database and auth request, with a time limit.
 *
 * fetch() waits forever by default, so one request lost on a weak mobile
 * connection left a screen on "Loading…" for good, and a stuck token refresh
 * held up every request behind it. Reads get a second, longer try, since
 * that's safe and usually works; writes get one longer try, so nothing is
 * ever done twice. Edge functions (AI, maps, Stripe) don't come through here
 * and keep their own, much longer, waits.
 *
 * Renewing the sign-in also gets the read limits: the same renewal may be sent twice (the server answers with the sign-in it
 * already made), and one lost answer used to hold everything up for 20 seconds and then fail for a minute (30 Dec 2026).
 *
 * A time-out is raised as an AbortError on purpose: the database client
 * retries other failures three more times with backoff, which stacked on
 * these limits kept a dead request going for over a minute. It never
 * retries an abort, so this function's one retry is the only one.
 */
const READ_TIMEOUTS_MS = [6000, 9000];
const WRITE_TIMEOUT_MS = 20000;
/** A photo or a video on its way up. A phone's connection can need minutes for a video, and stopping it at 20 seconds only meant starting over (30 Dec 2026). */
const UPLOAD_TIMEOUT_MS = 240_000;
const isUpload = (url: string, method: string) => method === 'POST' && /\/storage\/v1\/object\/(?!(?:sign|list|copy|move|info|public|authenticated)\b)/.test(url);

async function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers ?? {});
  try {
    headers.set('x-user-id', getUserId());
  } catch { /* getUserId may not have an ID yet — safe to skip */ }

  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  // Asked as nobody while somebody is signed in here: "none" would be taken for the truth. See signInWait.
  if (/\/(?:rest|storage)\/v1\//.test(url) && headers.get('Authorization') === `Bearer ${supabaseAnonKey}` && keptSession()) throw signInNotReady();

  const method = (init?.method ?? 'GET').toUpperCase();
  const again = method === 'GET' || method === 'HEAD' || url.includes('/auth/v1/token?grant_type=refresh_token');
  const limits = again ? READ_TIMEOUTS_MS : [isUpload(url, method) ? UPLOAD_TIMEOUT_MS : WRITE_TIMEOUT_MS];
  const outer = init?.signal;

  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController();
    const stop = () => controller.abort(outer?.reason);
    if (outer?.aborted) stop();
    outer?.addEventListener('abort', stop);
    const timer = setTimeout(
      () => controller.abort(new DOMException('The request took too long', 'AbortError')),
      limits[attempt],
    );
    try {
      return await fetch(input, { ...init, headers, signal: controller.signal });
    } catch (err) {
      // The caller cancelled, or that was the last try: give up.
      if (outer?.aborted || attempt + 1 >= limits.length) throw err;
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener('abort', stop);
    }
  }
}

/**
 * The sign-in kept on this device, read straight away: the app can draw its last copy before the client has checked it
 * over the network (founder, 25 Dec 2026: no loading screen on opening). Only for what is on screen: every request
 * still waits for the client's own, checked sign-in. Null when the page was opened from a sign-in or password link.
 */
export function keptSession(): Session | null {
  if (authRedirect.type || authRedirect.error || /access_token=/.test(window.location.hash)) return null;
  try {
    const kept = JSON.parse(safeStorage.getItem(`sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`) ?? 'null') as Session | null;
    return kept?.access_token && kept.refresh_token && kept.user?.id ? kept : null;
  } catch { return null; }
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: safeStorage,
    persistSession: true,
    autoRefreshToken: true,
    // Password-reset emails and Google/Facebook sign-in come back with the
    // session in the URL. The implicit flow puts it in the hash, so the link
    // works on whichever device or browser opens the email.
    detectSessionInUrl: true,
    flowType: 'implicit',
  },
  // The same thing asked for twice at the same moment is one request.
  global: { fetch: shareRequests(fetchWithTimeout) },
});


/* ── Auth ── */

/**
 * True from the start of an email sign-up until its name and username are
 * saved, so the app doesn't ask for a username it's about to get.
 */
let signingUp = false;
export const isSigningUp = () => signingUp;
export const setSigningUp = (on: boolean) => { signingUp = on; };

export async function signUp(email: string, password: string, displayName: string, username: string) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: stagingEmailRedirect,
      data: { signup_display_name: displayName, signup_username: username },
    },
  });
  if (error) throw error;
  return data;
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

/** Emails a link that signs the user in and asks for a new password. */
export async function sendPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    // No hash route here: the reset link appends its own #access_token=….
    // The Android app's own address (https://localhost) can't be opened from an email.
    redirectTo: stagingEmailRedirect ?? (Capacitor.getPlatform() === 'android' ? 'https://theunsaved.app/' : `${window.location.origin}/`),
  });
  if (error) throw error;
}

export type OAuthProvider = 'google' | 'facebook';

/**
 * Which social sign-ins are switched on in Supabase right now. Asked rather
 * than assumed, so a button only shows once its provider is really set up
 * (otherwise Supabase answers "provider is not enabled"). Nothing on failure.
 */
export async function fetchEnabledSignInProviders(): Promise<Set<OAuthProvider>> {
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: supabaseAnonKey },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return new Set();
    const external = ((await res.json())?.external ?? {}) as Record<string, boolean>;
    return new Set((['google', 'facebook'] as const).filter((p) => external[p] === true));
  } catch {
    return new Set();
  }
}

/** Leaves for Google/Facebook; the session is picked up from the URL on return. */
export async function signInWithProvider(provider: OAuthProvider) {
  if (Capacitor.getPlatform() === 'android') {
    const { startNativeSignIn } = await import('./nativeAuth');
    return startNativeSignIn(provider);
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: `${window.location.origin}/`,
      // Always show Google's account picker. Without it Google silently
      // reuses the account already signed in on the phone, so "creating a
      // second account" just opened the first one again.
      queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined,
    },
  });
  if (error) throw error;
}

export async function signOut() {
  // This phone stops getting the account's notifications before the session ends.
  try { await (await import('./phonePush')).stopPhonePush(); } catch { /* signing out matters more */ }
  await stopBrowserPush();
  // Only this device: signing out on the computer must not sign the phone out too (20 Dec 2026).
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw error;
}

export async function updateUserEmail(email: string) {
  const { error } = await supabase.auth.updateUser({ email });
  if (error) throw error;
}

export async function updateUserPassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}

/* ── Anonymous user ID (used for plans / stops / rsvps — no login required) ── */

const USER_ID_KEY = 'onlyfinds_user_id';
const GUEST_KEY = 'onlyfinds_guest_key';

/**
 * Identifies this browser when RSVPing as a guest.
 *
 * Kept separate from the device ownership id: that one is transitional and will
 * be retired once every plan has an owner, whereas guest identity is permanent.
 * Per-stop RSVPs used to be keyed on the typed name, so two guests called "Sam"
 * overwrote each other's answer.
 */
export function getGuestKey(): string {
  let key = safeStorage.getItem(GUEST_KEY);
  if (!key) {
    key = crypto.randomUUID();
    safeStorage.setItem(GUEST_KEY, key);
  }
  return key;
}

export function getUserId(): string {
  let id = safeStorage.getItem(USER_ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    safeStorage.setItem(USER_ID_KEY, id);
  }
  return id;
}

/**
 * The confirmed sign-in, or null when nobody is signed in. Somebody is, but it could not be renewed yet: that is an error, never
 * "nobody", or their friends, plans and places would come back as none. See signInWait.
 */
async function mySession(): Promise<Session | null> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session && keptSession()) throw signInNotReady();
  return session;
}

/**
 * The signed-in user's id, or null when browsing anonymously.
 *
 * Plans and trips are moving from the device id to this. New rows written by a
 * signed-in user are stamped with it immediately; older rows are adopted by
 * claimDeviceRows() below.
 */
async function getAuthUserId(): Promise<string | null> {
  try {
    return (await mySession())?.user.id ?? null;
  } catch (e) {
    if (keptSession()) throw e;
    return null;
  }
}

/**
 * Filter for the caller's own plans and trips: everything on their account,
 * plus rows this browser made before signing in that aren't claimed yet.
 *
 * These queries used to match this browser's device id alone, so a plan made
 * on a phone never showed on the same account's computer.
 */
async function mineFilter(): Promise<string> {
  const device = `and(owner_id.is.null,user_id.eq.${getUserId()})`;
  const uid = await getAuthUserId();
  return uid ? `owner_id.eq.${uid},${device}` : device;
}

/* ── Co-hosts (founder, 7 Dec) ──
 * A host can let in-app friends edit an event. The database decides who may
 * edit (plan_cohosts and the plans policies); these filters only keep the app's
 * own queries in step with it. */

/** Ids of the plans the signed-in user co-hosts. */
export async function fetchCohostedPlanIds(): Promise<string[]> {
  const uid = await getAuthUserId();
  if (!uid) return [];
  const { data, error } = await supabase.from('plan_cohosts').select('plan_id').eq('user_id', uid);
  if (error) return []; // Older backends have no co-hosts table: treat as none.
  return (data ?? []).map((r: { plan_id: string }) => r.plan_id);
}

/** The host or a co-host may edit a plan. */
export async function canEditPlan(plan: Pick<Plan, 'id' | 'owner_id'> | null, userId: string): Promise<boolean> {
  if (!plan) return false;
  return plan.owner_id === userId || (await fetchCohostedPlanIds()).includes(plan.id);
}

/** The caller's own plans, plus the ones they co-host. */
async function editableFilter(): Promise<string> {
  const ids = await fetchCohostedPlanIds();
  return ids.length ? `${await mineFilter()},id.in.(${ids.join(',')})` : mineFilter();
}

export type PlanCohost = { user_id: string; display_name: string };

export async function fetchPlanCohosts(planId: string): Promise<PlanCohost[]> {
  const { data, error } = await supabase.from('plan_cohosts').select('user_id, created_at').eq('plan_id', planId).order('created_at');
  if (error) return [];
  const ids = (data ?? []).map((r: { user_id: string }) => r.user_id);
  const profiles = await fetchPublicProfiles(ids).catch(() => new Map<string, PublicProfile>());
  return ids.map((id) => ({ user_id: id, display_name: (profiles.get(id) as { display_name?: string } | undefined)?.display_name || 'A co-host' }));
}

/** Host only, friends only, up to five: the database enforces all three. */
export async function addPlanCohost(planId: string, userId: string): Promise<void> {
  const { error } = await supabase.from('plan_cohosts').insert({ plan_id: planId, user_id: userId });
  if (error) throw new Error(error.message.includes('5 co-hosts') ? 'An event can have up to 5 co-hosts.' : 'Could not add this co-host. Only the host can add friends as co-hosts.');
}

/** The host removes a co-host, or a co-host steps down. */
export async function removePlanCohost(planId: string, userId: string): Promise<void> {
  const { error } = await supabase.from('plan_cohosts').delete().eq('plan_id', planId).eq('user_id', userId);
  if (error) throw error;
}

/** Throws unless the stop is on one of the caller's own (or co-hosted) plans. */
async function assertOwnStop(id: string): Promise<void> {
  const { data, error } = await supabase
    .from('stops')
    .select('id, plans!inner(id)')
    .eq('id', id)
    .or(await editableFilter(), { referencedTable: 'plans' })
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('That stop is not on one of your plans.');
}

/**
 * Adopts this device's plans and trips into the signed-in account.
 *
 * Nothing in the database links a localStorage device id to an account — the
 * browser is the only place that association exists — so this runs client-side
 * on sign-in. It only ever touches rows that have no owner yet, and once a row
 * is claimed the device id stops granting access to it.
 *
 * Returns how many rows were adopted, or null if the call could not be made.
 */
export async function claimDeviceRows(): Promise<{ plans: number; trips: number } | null> {
  try {
    const { data, error } = await supabase.rpc('claim_device_rows', {
      p_device_id: getUserId(),
    });
    if (error) throw error;
    return data as { plans: number; trips: number };
  } catch {
    // Non-fatal: the user keeps device-scoped access and the next sign-in retries.
    return null;
  }
}

/* ── Types ── */

export type SubscriptionTier = 'free' | 'premium_monthly' | 'premium_yearly' | 'lifetime';

export type Profile = {
  id: string;
  display_name: string;
  username: string | null;
  onboarding_completed: boolean;
  dietary_preferences: string[] | null;
  subscription_tier: SubscriptionTier;
  stripe_customer_id: string | null;
  subscription_status: string;
  subscription_renews_at: string | null;
  is_venue_partner: boolean;
  /** Access level: everyone is a user; workers (staff) submit venue partners; managers run them; super admins also run the team. */
  role: AppRole;
  created_at: string;
};

/** 'staff' is shown as Worker and 'admin' as Super admin. */
export type AppRole = 'user' | 'staff' | 'manager' | 'admin';

export const ROLE_LABELS: Record<AppRole, string> = {
  user: 'User',
  staff: 'Worker',
  manager: 'Manager',
  admin: 'Super admin',
};

/** On the team: workers, managers and super admins. */
export const isTeam = (role: AppRole) => role !== 'user';
/** Managers and super admins: the admin dashboard. */
export const isManagerRole = (role: AppRole) => role === 'manager' || role === 'admin';

export type Plan = {
  /** When the event starts (founder, 17 Dec). Null on older events: read it with eventStart() in allDay.ts. */
  start_time?: string | null;
  end_time?: string | null;
  /** What guests should know (founder, 10 Dec). Undefined on a database without it yet. */
  event_info?: string | null;
  /** The event's photo, from the event-photos bucket (founder, 7 Dec). */
  cover_url?: string | null;
  /** Public (true): guests may share and invite too. Private: only the host and co-hosts. */
  guests_can_invite?: boolean;
  /** Friends see in Discover that this was made: its name and day only. Undefined on a database without it yet. */
  show_to_friends?: boolean;
  /** Friends can open it from Discover and ask to join. Missing before the database has it. */
  open_to_friends?: boolean;
  end_date?: string | null;
  id: string;
  /** auth.users id once the plan has been claimed; null for device-only rows. */
  owner_id?: string | null;
  title: string;
  date: string;
  host_name: string;
  location: string | null;
  type: string;
  status: string;
  share_link: string | null;
  canceled: boolean;
  user_id: string;
  trip_id: string | null;
  day_number: number | null;
  accommodation_name: string | null;
  accommodation_address: string | null;
  created_at: string;
};

export type Trip = {
  id: string;
  /** auth.users id once the trip has been claimed; null for device-only rows. */
  owner_id?: string | null;
  name: string;
  destination: string;
  start_date: string;
  num_days: number;
  host_name: string;
  status: string;
  user_id: string;
  share_link: string | null;
  is_paid: boolean;
  created_at: string;
};

export type StopRsvp = {
  id: string;
  /** Per-browser guest identity; null for signed-in users, who key on auth_uid. */
  guest_key?: string | null;
  stop_id: string;
  plan_id: string;
  trip_id: string | null;
  name: string;
  status: 'in' | 'out';
  auth_uid: string | null;
  user_id: string | null;
  created_at: string;
};

export type Stop = {
  id: string;
  plan_id: string;
  name: string;
  address: string;
  /** With `time_set` false nobody chose a time: this holds the event's start, for older apps, and isn't shown. */
  time: string;
  time_set?: boolean;
  /** Which day of the plan it's on, 1 to 28. Left out on older rows: day 1. */
  day?: number;
  vibe_link: string | null;
  sort_order: number;
  user_id: string;
  /** The sponsored venue this stop is, when it was picked from Sponsored Venues. */
  venue_partner_id?: string | null;
  /** The venue's photo, copied from the saved venue by the database (never sent by the app). */
  photo_url?: string | null;
};

export type RsvpStatus = 'pending' | 'in' | 'maybe' | 'declined';

export type Rsvp = {
  id: string;
  plan_id: string;
  name: string;
  status: RsvpStatus;
  decline_reason: string | null;
  user_id: string;
  auth_uid: string | null;
  created_at: string;
  /** The host's own RSVP, added automatically when the plan is created. */
  is_host?: boolean;
  /** The date, time or place changed after this guest said yes: ask "Still in?" (20261230120000). */
  confirm_needed?: boolean;
};

export type VenueType = 'food' | 'activity' | 'dessert' | 'bar';

export type SavedVenue = {
  /** The shared venue this is a copy of, when there is one. */
  venue_id?: string | null;
  id: string;
  name: string;
  address: string;
  type: VenueType;
  link: string | null;
  user_id: string;
  created_at: string;
  lat: number | null;
  lon: number | null;
  tags: string[] | null;
  collection: string | null;
  visited: boolean;
  personal_note: string | null;
  rating: number | null;
  /** Friends can see the rating. False for ratings given before 15 Dec 2026, when they were private. */
  rating_shared?: boolean;
  /** "Hide" in Settings: friends never see this one. */
  activity_hidden?: boolean;
  /** When Mark visited was pressed, set by the database. Empty for visits before 16 Dec 2026. */
  visited_at?: string | null;
  /** From Google Places, looked up once (venue-photo). */
  photo_url?: string | null;
  photo_checked_at?: string | null;
};

export type Collection = {
  id: string;
  name: string;
  user_id: string;
  created_at: string;
};

/* ── Helpers ── */

/**
 * Orders stops for display.
 *
 * `sort_order` is the source of truth. It used to sort by `time` instead, which
 * meant fetchStops' ORDER BY sort_order was discarded on every render and
 * drag-to-reorder silently did nothing. `time` is only a tiebreaker now, for
 * rows that share an index.
 *
 * Where a chronological list is wanted after someone edits a time, call
 * resequenceStopsByTime() — that persists the new sequence rather than
 * re-deriving a different order on each render.
 */
export function sortStops(stops: Stop[]): Stop[] {
  return [...stops].sort(
    (a, b) => (a.day ?? 1) - (b.day ?? 1) || a.sort_order - b.sort_order || a.time.localeCompare(b.time)
  );
}

/** Sorts times so that ones before 5 am count as after midnight. */
export const nightKey = (time: string) => (time < '05:00' ? '1' : '0') + time;

/**
 * Day by day. A day where every stop has a time is in time order (founder,
 * 7 Dec), with a 12:30 am stop after an 11 pm one. With a blank time among
 * them, the day stays in the order its host chose (founder, 17 Dec).
 */
export function sortStopsForNight(stops: Stop[]): Stop[] {
  const blank = new Set(stops.filter((s) => s.time_set === false).map((s) => s.day ?? 1));
  return [...stops].sort((a, b) => (a.day ?? 1) - (b.day ?? 1)
    || (blank.has(a.day ?? 1) ? 0 : nightKey(a.time).localeCompare(nightKey(b.time))) || a.sort_order - b.sort_order);
}

/** Chronological order, without touching what is stored. */
export function sortStopsByTime(stops: Stop[]): Stop[] {
  return [...stops].sort((a, b) => a.time.localeCompare(b.time) || a.sort_order - b.sort_order);
}

/* ── Public queries (share link — no user_id filter) ── */

/*
 * Share-link reads.
 *
 * Direct table access is owner-scoped now, so a guest holding a share link
 * gets nothing back from a plain select. These helpers try the owner path
 * first and fall back to the get_shared_plan RPC, which requires the caller
 * to present the exact plan id. Guest pages therefore need no changes, and
 * the host continues to read their own rows through normal RLS.
 */
type SharedPlanPayload = { plan: Plan; stops: Stop[]; rsvps: Rsvp[] } | null;

/** A private event, opened by someone without an invite or the password (founder, 7-8 Dec). */
export class PrivateEventError extends Error {
  constructor(public hasPassword = false) { super('This is a private event.'); this.name = 'PrivateEventError'; }
}

async function fetchSharedPlanPayload(planId: string): Promise<SharedPlanPayload> {
  // This phone's pass, if it entered a private event's password.
  const key = existingPlanKey(planId);
  const { data, error } = await supabase.rpc('get_shared_plan', { p_plan_id: planId, ...(key ? { p_guest_key: key } : {}) });
  if (error) throw error;
  // The database says only that the event is private (and whether a password opens it), nothing else.
  const locked = data as { private?: boolean; has_password?: boolean } | null;
  if (locked?.private) throw new PrivateEventError(!!locked.has_password);
  return (data ?? null) as SharedPlanPayload;
}

/** Someone with the link types a private event's password. True when it opens. */
export async function unlockPrivatePlan(planId: string, password: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('unlock_private_plan', { p_plan: planId, p_password: password, p_guest_key: planKey(planId) });
  if (error) throw new Error(error.message || 'Could not check the password.');
  return data === true;
}

/** Host only: the private event's password, or null when there is none. */
export async function getPlanPassword(planId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('get_plan_password', { p_plan: planId });
  if (error) throw error;
  return (data as string | null) ?? null;
}

/** Host only: set, change or (with '') remove the password. */
export async function setPlanPassword(planId: string, password: string): Promise<void> {
  const { error } = await supabase.rpc('set_plan_password', { p_plan: planId, p_password: password });
  if (error) throw new Error(error.message || 'Could not save the password.');
}

/** Host or co-host: remove a guest and their access. */
export async function removePlanGuest(rsvpId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_plan_guest', { p_rsvp_id: rsvpId });
  if (error) throw new Error(error.message || 'Could not remove this guest.');
}

/** Someone the host or a co-host removed from a private event. */
export type RemovedGuest = { id: string; name: string; removed_at: string };

/** Host or co-host: who was removed from this event (founder, 9 Dec). */
export async function fetchRemovedGuests(planId: string): Promise<RemovedGuest[]> {
  const { data, error } = await supabase.rpc('list_removed_guests', { p_plan: planId });
  if (error) throw new Error(error.message || 'Could not load removed guests.');
  return (data ?? []) as RemovedGuest[];
}

/**
 * Host or co-host: let one removed person back in. 'password' means they can
 * open the event again with the current password; 'account' means they are
 * invited again in the app.
 */
export async function letGuestBackIn(id: string): Promise<'password' | 'account'> {
  const { data, error } = await supabase.rpc('let_guest_back_in', { p_id: id });
  if (error) throw new Error(error.message || 'Could not let this guest back in.');
  return data === 'account' ? 'account' : 'password';
}

export async function fetchPlan(id: string) {
  const { data, error } = await supabase
    .from('plans')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (data) return data as Plan;

  const shared = await fetchSharedPlanPayload(id);
  return shared?.plan ?? null;
}

export async function fetchStops(planId: string) {
  const { data, error } = await supabase
    .from('stops')
    .select('*')
    .eq('plan_id', planId)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  if (data && data.length > 0) return data as Stop[];

  // Empty can mean "no stops" or "RLS hid the rows". If we can see the plan
  // directly, empty is real — do not call the share RPC (that hung Events load).
  const { data: plan } = await supabase
    .from('plans')
    .select('id')
    .eq('id', planId)
    .maybeSingle();
  if (plan) return [];

  const shared = await fetchSharedPlanPayload(planId);
  return (shared?.stops ?? []) as Stop[];
}

export async function fetchRsvps(planId: string) {
  const { data, error } = await supabase
    .from('rsvps')
    .select('*')
    .eq('plan_id', planId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  if (data && data.length > 0) return data as Rsvp[];

  const { data: plan } = await supabase
    .from('plans')
    .select('id')
    .eq('id', planId)
    .maybeSingle();
  if (plan) return [];

  const shared = await fetchSharedPlanPayload(planId);
  return (shared?.rsvps ?? []) as Rsvp[];
}

/** Splits a long id list so each request stays short (and under the 1000-row page). */
function chunks<T>(items: T[], size = 40): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * How many stops each plan has, in one request per 40 plans instead of one
 * per plan (the Calendar was slow with many events, founder 8 Dec). Plans
 * with no rows readable here are left out: the caller decides whether that
 * means none, or a shared plan to read another way.
 */
export async function fetchStopCounts(planIds: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const ids = [...new Set(planIds)];
  await Promise.all(chunks(ids).map(async (part) => {
    const { data, error } = await supabase.from('stops').select('plan_id').in('plan_id', part);
    if (error) throw error;
    for (const row of (data ?? []) as { plan_id: string }[]) counts.set(row.plan_id, (counts.get(row.plan_id) ?? 0) + 1);
  }));
  return counts;
}

/** When each of many plans starts: its first stop's time, in one request per 40 plans. Same rule as fetchStopCounts. */
export async function fetchFirstStopTimes(planIds: string[]): Promise<Map<string, string>> {
  const first = new Map<string, Stop>();
  const ids = [...new Set(planIds)];
  await Promise.all(chunks(ids).map(async (part) => {
    const { data, error } = await supabase.from('stops').select('*').in('plan_id', part);
    if (error) throw error;
    for (const row of (data ?? []) as Stop[]) {
      const have = first.get(row.plan_id);
      first.set(row.plan_id, have ? sortStops([have, row])[0] : row);
    }
  }));
  return new Map([...first].map(([id, stop]) => [id, stop.time]));
}

/** Every RSVP for many plans, grouped by plan, in one request per 40 plans. Same rule as fetchStopCounts. */
export async function fetchRsvpsForPlans(planIds: string[]): Promise<Map<string, Rsvp[]>> {
  const byPlan = new Map<string, Rsvp[]>();
  const ids = [...new Set(planIds)];
  await Promise.all(chunks(ids).map(async (part) => {
    const { data, error } = await supabase.from('rsvps').select('*').in('plan_id', part).order('created_at', { ascending: true });
    if (error) throw error;
    for (const row of (data ?? []) as Rsvp[]) byPlan.set(row.plan_id, onePerPerson([...(byPlan.get(row.plan_id) ?? []), row]));
  }));
  return byPlan;
}

export async function insertRsvp(
  rsvp: Omit<Rsvp, 'id' | 'created_at' | 'decline_reason' | 'user_id' | 'auth_uid'> & {
    decline_reason?: string | null;
    auth_uid?: string | null;
    /** A secret this device keeps so it can change its answer later. */
    guest_key?: string | null;
  }
) {
  // Guests no longer INSERT directly. The RPC validates the plan exists and is
  // not canceled, bounds the name, and constrains status server-side.
  const { data, error } = await supabase.rpc('submit_plan_rsvp', {
    p_plan_id: rsvp.plan_id,
    p_name: rsvp.name,
    p_status: rsvp.status,
    p_decline_reason: rsvp.decline_reason ?? null,
    ...(rsvp.guest_key ? { p_guest_key: rsvp.guest_key } : {}),
  });
  if (error) throw error;
  return data as Rsvp;
}

/** Changes an answer this device (or this account) gave earlier, instead of adding a second one. */
/** The host removed this guest, so their answer is gone (founder phone test, 8 Dec). */
export class GuestRemovedError extends Error {
  constructor() { super('The host removed you from this event.'); this.name = 'GuestRemovedError'; }
}

export async function changeRsvp(rsvpId: string, guestKey: string | null, status: 'in' | 'maybe' | 'declined', declineReason?: string): Promise<Rsvp> {
  const { data, error } = await supabase.rpc('change_plan_rsvp', {
    p_rsvp_id: rsvpId, p_guest_key: guestKey, p_status: status, p_decline_reason: declineReason ?? null,
  });
  if (error) {
    if (error.hint === 'removed') throw new GuestRemovedError();
    throw new Error(error.message || 'Your answer could not be saved. Please try again.');
  }
  return data as Rsvp;
}

/* ── Creator queries (plans — filtered by anonymous user_id) ── */

export async function createPlan(
  plan: Omit<Plan, 'id' | 'created_at' | 'share_link' | 'canceled' | 'user_id' | 'trip_id' | 'day_number' | 'accommodation_name' | 'accommodation_address'> & {
    accommodation_name?: string | null;
    accommodation_address?: string | null;
    trip_id?: string | null;
    day_number?: number | null;
  }
) {
  const userId = getUserId();
  const ownerId = await getAuthUserId();
  if (ownerId && await remainingActivePlanSlots() < 1) {
    throw new Error('Free includes 1 active plan. Cancel it, or upgrade, before starting another.');
  }
  const { data, error } = await supabase
    .from('plans')
    // user_id is still written so an anonymous session keeps working; owner_id
    // is what actually carries ownership once the user has an account.
    .insert({ ...plan, user_id: userId, owner_id: ownerId })
    .select()
    .single();
  if (error) throw error;
  return data as Plan;
}

export async function createStops(
  planId: string,
  stops: Omit<Stop, 'id' | 'plan_id' | 'user_id'>[]
) {
  const userId = getUserId();
  const ownerId = await getAuthUserId();
  if (ownerId) {
    const max = getPlanLimits(await limitsTier(ownerId)).maxStopsPerPlan;
    const { data: there, error: countError } = await supabase.from('stops').select('*').eq('plan_id', planId);
    if (countError) throw countError;
    const perDay = new Map<number, number>();
    for (const s of [...(there ?? []) as Stop[], ...stops]) perDay.set(s.day ?? 1, (perDay.get(s.day ?? 1) ?? 0) + 1);
    if ([...perDay.values()].some((n) => n > max)) throw new Error(`A plan can have up to ${max} stops a day.`);
  }
  const rows = stops.map((s, i) => ({
    ...s,
    plan_id: planId,
    user_id: userId,
    sort_order: i,
  }));
  let { data, error } = await supabase.from('stops').insert(rows).select();
  // Before the review-reminders migration there's no venue_partner_id column.
  if (error && (error.code === 'PGRST204' || error.code === '42703') && /venue_partner_id/.test(error.message)) {
    ({ data, error } = await supabase.from('stops').insert(rows.map(({ venue_partner_id: _v, ...r }) => (void _v, r))).select());
  }
  if (error) throw error;
  return (data ?? []) as Stop[];
}

export async function fetchAllPlans() {
  const { data, error } = await supabase
    .from('plans')
    .select('*')
    .or(await editableFilter())
    .eq('canceled', false)
    .order('date', { ascending: true });
  if (error) throw error;
  return (data ?? []) as Plan[];
}

/** One past outing, condensed for the discovery prompt. */
export type PlanHistoryEntry = {
  title: string;
  date: string;
  location: string | null;
  stops: { name: string; address: string; type: string }[];
};

/**
 * The user's recent plans with their stops — what they actually went out and
 * did, as opposed to what they saved. Feeds the "learns over time" behaviour
 * in discovery: suburbs they return to, how far they travel, which vibes they
 * favour. Read through RLS, so it is the caller's own plans on either key.
 */
export async function fetchRecentPlanHistory(limit = 12): Promise<PlanHistoryEntry[]> {
  const { data: plans, error } = await supabase
    .from('plans')
    .select('id, title, date, location, type')
    .eq('canceled', false)
    .is('trip_id', null)
    .neq('date', NO_DATE)
    .order('date', { ascending: false })
    .limit(limit);
  if (error) throw error;
  const rows = (plans ?? []) as { id: string; title: string; date: string; location: string | null; type: string | null }[];
  if (rows.length === 0) return [];

  // stops has no type column. A curated plan records its vibes in plans.type
  // ("food,bar,dessert") in stop order, so the nth stop takes the nth vibe.
  const { data: stops, error: stopsError } = await supabase
    .from('stops')
    .select('plan_id, name, address')
    .in('plan_id', rows.map((p) => p.id))
    .order('sort_order', { ascending: true });
  if (stopsError) throw stopsError;

  const vibesByPlan = new Map(rows.map((p) => [p.id, (p.type ?? '').split(',').map((t) => t.trim()).filter(Boolean)]));
  const byPlan = new Map<string, PlanHistoryEntry['stops']>();
  for (const st of (stops ?? []) as { plan_id: string; name: string; address: string }[]) {
    const list = byPlan.get(st.plan_id) ?? [];
    const vibes = vibesByPlan.get(st.plan_id) ?? [];
    list.push({ name: st.name, address: st.address, type: vibes[list.length] ?? vibes[vibes.length - 1] ?? 'food' });
    byPlan.set(st.plan_id, list);
  }
  return rows.map((p) => ({
    title: p.title,
    date: p.date,
    location: p.location,
    stops: byPlan.get(p.id) ?? [],
  }));
}

export async function fetchCanceledPlans(): Promise<Plan[]> {
  const { data, error } = await supabase
    .from('plans')
    .select('*')
    .or(await mineFilter())
    .eq('canceled', true)
    .order('date', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Plan[];
}

export async function markPlanCanceled(id: string) {
  const { error } = await supabase
    .from('plans')
    .update({ canceled: true })
    .eq('id', id)
    .or(await mineFilter());
  if (error) throw error;
}

export async function deletePlan(id: string) {
  const { error } = await supabase
    .from('plans')
    .delete()
    .eq('id', id)
    .or(await mineFilter());
  if (error) throw error;
}

export async function updatePlan(
  id: string,
  updates: Partial<Pick<Plan, 'title' | 'date' | 'location' | 'type' | 'accommodation_name' | 'accommodation_address' | 'start_time' | 'end_time' | 'end_date' | 'cover_url' | 'guests_can_invite' | 'show_to_friends' | 'open_to_friends' | 'event_info'>>
) {
  const { data, error } = await supabase
    .from('plans')
    .update(updates)
    .eq('id', id)
    .or(await editableFilter())
    .select()
    .single();
  if (error) throw error;
  return data as Plan;
}

export async function replaceStops(
  planId: string,
  stops: Omit<Stop, 'id' | 'plan_id' | 'user_id'>[]
) {
  const { data: plan, error: planErr } = await supabase
    .from('plans')
    .select('id')
    .eq('id', planId)
    .or(await mineFilter())
    .maybeSingle();
  if (planErr) throw planErr;
  if (!plan) throw new Error('That plan is not one of yours.');
  const { error: delErr } = await supabase
    .from('stops')
    .delete()
    .eq('plan_id', planId);
  if (delErr) throw delErr;
  return createStops(planId, stops);
}

/**
 * Saves a plan's whole itinerary at once, in this order: all of it or none of
 * it. Stops with an id are kept (guests' answers hang off them), ones without
 * are added, and ones left out are removed.
 */
export async function savePlanStops(planId: string, stops: (Pick<Stop, 'name' | 'address' | 'time' | 'vibe_link'> & Partial<Pick<Stop, 'id' | 'time_set' | 'day' | 'venue_partner_id'>>)[]): Promise<Stop[]> {
  const { data, error } = await supabase.rpc('save_plan_stops', { p_plan_id: planId, p_stops: stops });
  if (error) throw new Error(error.message || 'Could not save these stops.');
  return (data ?? []) as Stop[];
}

export async function updateStop(
  id: string,
  updates: Partial<Pick<Stop, 'name' | 'address' | 'time' | 'time_set' | 'day' | 'sort_order' | 'vibe_link' | 'venue_partner_id'>>
) {
  await assertOwnStop(id);
  const { data, error } = await supabase
    .from('stops')
    .update(updates)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data as Stop;
}

/** Adds stops to a plan in one request: all of them go in, or none. */
export async function addPlanStops(planId: string, stops: (Pick<Stop, 'name' | 'address' | 'time' | 'vibe_link' | 'sort_order'> & Partial<Pick<Stop, 'time_set' | 'day'>>)[]): Promise<void> {
  const userId = getUserId();
  const { error } = await supabase.from('stops').insert(stops.map((s) => ({ ...s, plan_id: planId, user_id: userId })));
  if (error) throw error;
}

/** Every stop of many of the person's own plans, by plan. */
export async function fetchStopsForPlans(planIds: string[]): Promise<Map<string, Stop[]>> {
  const byPlan = new Map<string, Stop[]>();
  // Fewer plans at a time than the others: a long trip has up to 168 stops, and a page holds 1000 rows.
  await Promise.all(chunks([...new Set(planIds)], 5).map(async (part) => {
    const { data, error } = await supabase.from('stops').select('*').in('plan_id', part);
    if (error) throw error;
    for (const row of (data ?? []) as Stop[]) byPlan.set(row.plan_id, [...(byPlan.get(row.plan_id) ?? []), row]);
  }));
  return byPlan;
}

export async function insertStop(
  planId: string,
  stop: Omit<Stop, 'id' | 'plan_id' | 'user_id'>
): Promise<Stop> {
  const userId = getUserId();
  const { data, error } = await supabase
    .from('stops')
    .insert({ ...stop, plan_id: planId, user_id: userId })
    .select()
    .single();
  if (error) throw error;
  return data as Stop;
}

export async function deleteStop(id: string): Promise<void> {
  await assertOwnStop(id);
  const { error } = await supabase
    .from('stops')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

/**
 * Persists a new stop order in a single statement.
 *
 * This was a client-side loop issuing one awaited UPDATE per stop: N round
 * trips, and a failure partway left the order half-written with no rollback.
 * The RPC validates that every id belongs to the plan and applies the whole
 * ordering atomically.
 */
export async function reorderStops(
  planId: string,
  orderedStopIds: string[]
): Promise<void> {
  if (orderedStopIds.length === 0) return;
  const { error } = await supabase.rpc('reorder_plan_stops', {
    p_plan_id: planId,
    p_stop_ids: orderedStopIds,
  });
  if (error) throw error;
}

/**
 * Renumbers a plan's stops into chronological order and saves it.
 *
 * Called after a time edit so that what the user sees and what is stored agree
 * — previously the list re-sorted by time on screen while sort_order kept
 * whatever it had, and the two drifted apart permanently.
 */
export async function resequenceStopsByTime(planId: string, stops: Stop[]): Promise<Stop[]> {
  const ordered = sortStopsByTime(stops);
  const alreadyInOrder = ordered.every((s, i) => s.sort_order === i);
  if (!alreadyInOrder) {
    await reorderStops(planId, ordered.map((s) => s.id));
  }
  return ordered.map((s, i) => ({ ...s, sort_order: i }));
}

/* ── Trips (Travel Mode — multi-day itineraries) ── */

export async function createTrip(
  trip: Omit<Trip, 'id' | 'created_at' | 'share_link' | 'is_paid' | 'user_id' | 'status'> & {
    status?: string;
    is_paid?: boolean;
  }
) {
  const userId = getUserId();
  const ownerId = await getAuthUserId();
  const { data, error } = await supabase
    .from('trips')
    .insert({
      ...trip,
      user_id: userId,
      owner_id: ownerId,
      status: trip.status ?? 'active',
      is_paid: trip.is_paid ?? false,
    })
    .select()
    .single();
  if (error) throw error;
  return data as Trip;
}

type SharedTripPayload =
  { trip: Trip; days: Plan[]; stops: Stop[]; stop_rsvps: StopRsvp[] } | null;

async function fetchSharedTripPayload(tripId: string): Promise<SharedTripPayload> {
  const { data, error } = await supabase.rpc('get_shared_trip', { p_trip_id: tripId });
  if (error) throw error;
  return (data ?? null) as SharedTripPayload;
}

export async function fetchTrip(id: string): Promise<Trip | null> {
  const { data, error } = await supabase
    .from('trips')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (data) return data as Trip;

  const shared = await fetchSharedTripPayload(id);
  return shared?.trip ?? null;
}

export async function fetchAllTrips(): Promise<Trip[]> {
  const { data, error } = await supabase
    .from('trips')
    .select('*')
    .or(await mineFilter())
    .eq('status', 'active')
    .order('start_date', { ascending: true });
  if (error) throw error;
  return (data ?? []) as Trip[];
}

export async function fetchTripDays(tripId: string): Promise<Plan[]> {
  const { data, error } = await supabase
    .from('plans')
    .select('*')
    .eq('trip_id', tripId)
    .order('day_number', { ascending: true });
  if (error) throw error;
  if (data && data.length > 0) return data as Plan[];

  // Visible trip with no day rows yet — empty is real.
  const { data: trip } = await supabase
    .from('trips')
    .select('id')
    .eq('id', tripId)
    .maybeSingle();
  if (trip) return [];

  const shared = await fetchSharedTripPayload(tripId);
  return (shared?.days ?? []) as Plan[];
}

export async function updateTrip(
  id: string,
  updates: Partial<Pick<Trip, 'name' | 'destination' | 'start_date' | 'num_days' | 'status'>>
) {
  const { data, error } = await supabase
    .from('trips')
    .update(updates)
    .eq('id', id)
    .or(await mineFilter())
    .select()
    .single();
  if (error) throw error;
  return data as Trip;
}

export async function deleteTrip(id: string): Promise<void> {
  const { error } = await supabase
    .from('trips')
    .delete()
    .eq('id', id)
    .or(await mineFilter());
  if (error) throw error;
}

export async function cancelTrip(id: string): Promise<void> {
  const { error } = await supabase
    .from('trips')
    .update({ status: 'canceled' })
    .eq('id', id)
    .or(await mineFilter());
  if (error) throw error;
}

/* ── Per-stop RSVPs (Travel Mode) ── */

export async function fetchStopRsvps(tripId: string): Promise<StopRsvp[]> {
  const { data, error } = await supabase
    .from('stop_rsvps')
    .select('*')
    .eq('trip_id', tripId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  if (data && data.length > 0) return data as StopRsvp[];

  const shared = await fetchSharedTripPayload(tripId);
  return (shared?.stop_rsvps ?? []) as StopRsvp[];
}

export async function fetchStopRsvpsByPlan(planId: string): Promise<StopRsvp[]> {
  const { data, error } = await supabase
    .from('stop_rsvps')
    .select('*')
    .eq('plan_id', planId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as StopRsvp[];
}

export async function insertStopRsvp(
  rsvp: Omit<StopRsvp, 'id' | 'created_at' | 'user_id' | 'auth_uid'> & {
    auth_uid?: string | null;
  }
) {
  // Direct INSERT is closed; the RPC resolves plan_id/trip_id from the stop
  // itself rather than trusting whatever the caller supplied.
  const { data, error } = await supabase.rpc('submit_stop_rsvp', {
    p_stop_id: rsvp.stop_id,
    p_name: rsvp.name,
    p_status: rsvp.status,
    p_guest_key: getGuestKey(),
  });
  if (error) throw error;
  return data as StopRsvp;
}

export async function upsertStopRsvp(
  stopId: string,
  planId: string,
  tripId: string | null,
  name: string,
  status: 'in' | 'out'
): Promise<StopRsvp> {
  // submit_stop_rsvp performs the update-or-insert in one server-side call.
  // The previous read-then-write could not work for guests once stop_rsvps
  // reads became owner-scoped, and was racy besides.
  void planId;
  void tripId;
  const { data, error } = await supabase.rpc('submit_stop_rsvp', {
    p_stop_id: stopId,
    p_name: name,
    p_status: status,
    p_guest_key: getGuestKey(),
  });
  if (error) throw error;
  return data as StopRsvp;
}

/* ── Saved venues (auth-scoped — RLS filters by auth.uid()) ── */

export async function fetchSavedVenues(limit?: number) {
  let query = supabase
    .from('saved_venues')
    .select('*')
    .order('created_at', { ascending: false });
  if (limit) query = query.limit(limit);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as SavedVenue[];
}

export async function insertSavedVenue(
  venue: Omit<SavedVenue, 'id' | 'created_at' | 'user_id' | 'collection' | 'visited' | 'personal_note' | 'rating'> & { collection?: string | null; visited?: boolean; personal_note?: string | null; rating?: number | null }
) {
  const { data, error } = await supabase
    .from('saved_venues')
    .insert({ ...venue, tags: normalizeTags(venue.tags ?? []) })
    .select()
    .single();
  if (error?.code === DUPLICATE_VENUE_CODE) {
    // The database allows one saved venue per person per name and address
    // (migration 20261118130000). Saving it again is not an error: return the one they have.
    const existing = await findSavedVenueByNameAndAddress(venue.name, venue.address);
    if (existing) return existing;
    throw new Error(DUPLICATE_VENUE_MESSAGE);
  }
  if (error) throw error;
  return data as SavedVenue;
}

const DUPLICATE_VENUE_CODE = '23505';
export const DUPLICATE_VENUE_MESSAGE = 'You already have a venue with that name and address.';

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The caller's saved venue with this name and address, ignoring capitals and edge spaces. */
async function findSavedVenueByNameAndAddress(name: string, address: string): Promise<SavedVenue | null> {
  const exact = (text: string) => text.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data, error } = await supabase
    .from('saved_venues')
    .select('*')
    .ilike('name', exact(name))
    .ilike('address', exact(address))
    .order('created_at', { ascending: true });
  if (error) throw error;
  const rows = (data ?? []) as SavedVenue[];
  return rows.find((row) => sameText(row.name, name) && sameText(row.address, address)) ?? null;
}

/** One of my own saved venues, or null (deleted, or not mine). */
export async function fetchSavedVenue(id: string): Promise<SavedVenue | null> {
  const { data, error } = await supabase.from('saved_venues').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return (data ?? null) as SavedVenue | null;
}

/** A venue's public page: the place, without anything personal to whoever saved it. */
export type PublicVenue = Pick<SavedVenue, 'id' | 'name' | 'address' | 'type' | 'link' | 'lat' | 'lon' | 'tags' | 'photo_url'> & { is_mine: boolean };

/** Works signed in or out (get_public_venue). Null when there's no such venue. */
export async function fetchPublicVenue(id: string): Promise<PublicVenue | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await supabase.rpc('get_public_venue', { p_id: id });
  if (error) throw error;
  return ((data as PublicVenue[] | null)?.[0]) ?? null;
}

/**
 * The public page of a shared venue, only when it can really be opened: Google-confirmed, and not a bare street address
 * (get_public_venue refuses those). Null for anything else, or if the check fails, so callers share the way they did before.
 */
export async function openSharedVenue(sharedVenueId: string | null | undefined): Promise<PublicVenue | null> {
  return sharedVenueId ? fetchPublicVenue(sharedVenueId).catch(() => null) : null;
}

/** My own save of a shared venue, or null. */
export async function fetchMySaveOf(sharedVenueId: string): Promise<SavedVenue | null> {
  const session = await mySession();
  if (!session) return null;
  const { data, error } = await supabase.from('saved_venues').select('*')
    .eq('user_id', session.user.id).eq('venue_id', sharedVenueId).limit(1);
  if (error) throw error;
  return ((data ?? [])[0] ?? null) as SavedVenue | null;
}

/**
 * Other branches of a venue's business that people have saved (venue_branches), for "Switch branch". `words` are the
 * business's name words (brandTokens). Works signed in or out; the caller still checks each is the same chain.
 */
export async function fetchVenueBranches(id: string, words: string[]): Promise<PublicVenue[]> {
  if (!/^[0-9a-f-]{36}$/i.test(id) || !words.length) return [];
  const { data, error } = await supabase.rpc('venue_branches', { p_id: id, p_words: words.slice(0, 4) });
  if (error) throw error;
  return (data ?? []) as PublicVenue[];
}

/** Similar venues nearby that people have saved (suggested_venues). Works signed in or out. */
export async function fetchSuggestedVenues(near: { lat: number; lon: number }, category: string): Promise<PublicVenue[]> {
  const { data, error } = await supabase.rpc('suggested_venues', { p_lat: near.lat, p_lon: near.lon, p_category: category });
  if (error) throw error;
  return (data ?? []) as PublicVenue[];
}

/** A place in Discover's For you (for_you_places). Nobody is named: who saved it is only ever a number, and only from three people up. */
export type ForYouPlace = {
  /** Its shared venue. */ place_id: string; name: string; address: string; type: VenueType; category: string; lat: number; lon: number; tags: string[]; photo_url: string | null;
  /** Dietary needs someone marked it with (DIETARY_OPTIONS). */ diets: string[]; /** 0: fewer than three. */ savers: number; likes: number; liked: boolean; reviews: number; stars: number | null;
  /** The tag of theirs it was chosen for, such as cuisine:japanese. */ because: string | null;
  /** I have it too. */ is_mine: boolean; /** Of the whole answer, not only this page. */ total: number;
  /** It was in `seen`. */ seen?: boolean; /** Who took Google's photo: Google asks for it wherever the photo is. */ photo_by?: string | null; photo_by_link?: string | null;
  /** Its photo was looked for already, found or not. */ photo_checked?: boolean;
};
export const PLACES_PAGE = 20;
export type ForYouAsk = { categories: string[]; tags: string[] | null; words: string | null; diets: string[]; km: number | null; mine: boolean; /** Already on screen. */ shown: string[]; /** Looked at on other days, longest ago first: these come last. */ seen?: string[] };
/** Places near a point, the ones they are most likely to want first, a page at a time. Free: nothing is asked of Google. */
export async function fetchForYou(near: { lat: number; lon: number }, ask: ForYouAsk, limit = PLACES_PAGE): Promise<ForYouPlace[]> {
  const { data, error } = await supabase.rpc('for_you_places', {
    p_lat: near.lat, p_lon: near.lon, p_categories: ask.categories.length ? ask.categories : null, p_tags: ask.tags, p_words: ask.words,
    p_diets: ask.diets.length ? ask.diets : null, p_mine: ask.mine, p_km: ask.km, p_shown: ask.shown.length ? ask.shown : null, p_limit: limit, ...(ask.seen?.length ? { p_seen: ask.seen } : {}),
  });
  if (error) throw error;
  return (data ?? []) as ForYouPlace[];
}
/** How many there are, for the filter's button. */
export const countForYou = async (near: { lat: number; lon: number }, ask: ForYouAsk) => (await fetchForYou(near, ask, 1))[0]?.total ?? 0;

/**
 * Saves someone else's venue into my library (and a collection, if one is
 * picked). When I already have it (same name and address), that one is used,
 * so saving twice never makes a duplicate. A shared venue (`venue_id`) is saved linked to it, with no AI or Google call.
 */
export async function copyVenueToLibrary(
  venue: Pick<SavedVenue, 'name' | 'address' | 'type' | 'link' | 'lat' | 'lon' | 'tags' | 'photo_url' | 'venue_id'>,
  collectionId: string | null,
): Promise<{ venue: SavedVenue; existed: boolean }> {
  const key = (v: { name: string; address: string }) => `${v.name.trim().toLowerCase()}|${v.address.trim().toLowerCase()}`;
  const rows = await fetchSavedVenues();
  const mine = (venue.venue_id ? rows.find((v) => v.venue_id === venue.venue_id) : undefined) ?? rows.find((v) => key(v) === key(venue));
  const linked = venue.venue_id && !mine?.venue_id ? await saveLinked(venue.venue_id, venue, !mine) : null;
  const saved = linked ?? mine ?? await insertSavedVenue({
    name: venue.name, address: venue.address, type: venue.type, link: venue.link,
    lat: venue.lat, lon: venue.lon, tags: venue.tags ?? [], photo_url: venue.photo_url ?? null,
    ...(venue.photo_url ? { photo_checked_at: new Date().toISOString() } : {}),
  });
  if (collectionId) await addVenueToCollection(collectionId, saved.id);
  return { venue: saved, existed: !!mine };
}

/**
 * My save of a shared venue, linked to it (save_known_venue: only a Google-confirmed one, with its details from the server).
 * `isNew` also copies the tags and photo shown, so the photo isn't looked up again. Null when it can't be linked: the
 * caller then saves it unlinked, as before, so a venue is never lost.
 */
async function saveLinked(sharedVenueId: string, venue: Pick<SavedVenue, 'type' | 'link' | 'tags' | 'photo_url'>, isNew: boolean): Promise<SavedVenue | null> {
  const { data, error } = await supabase.rpc('save_known_venue', { p_venue: sharedVenueId, p_link: venue.link, p_type: venue.type });
  if (error || !data) return null;
  const saved = data as SavedVenue;
  const extra = {
    ...(venue.tags?.length ? { tags: normalizeTags(venue.tags) } : {}),
    ...(venue.photo_url ? { photo_url: venue.photo_url, photo_checked_at: new Date().toISOString() } : {}),
  };
  if (!isNew || !Object.keys(extra).length) return saved;
  const { data: updated } = await supabase.from('saved_venues').update(extra).eq('id', saved.id).select().maybeSingle();
  return (updated ?? saved) as SavedVenue;
}

export async function deleteSavedVenue(id: string) {
  const { error } = await supabase
    .from('saved_venues')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function updateSavedVenue(
  id: string,
  updates: Partial<Pick<SavedVenue, 'name' | 'address' | 'type' | 'tags' | 'collection' | 'visited' | 'personal_note' | 'rating' | 'rating_shared' | 'activity_hidden' | 'lat' | 'lon'>>
) {
  const { data, error } = await supabase
    .from('saved_venues')
    .update({ ...updates, ...(updates.tags ? { tags: normalizeTags(updates.tags) } : {}) })
    .eq('id', id)
    .select()
    .single();
  if (error?.code === DUPLICATE_VENUE_CODE) throw new Error(DUPLICATE_VENUE_MESSAGE);
  if (error) throw error;
  return data as SavedVenue;
}

export type FriendRating = { user_id: string; display_name: string; rating: number };

/** My accepted friends' ratings for this place. Takes a saved venue's id or a shared venue's. */
export async function fetchFriendsRatings(venueId: string): Promise<FriendRating[]> {
  // Quick Find results carry a made-up id until they are saved.
  if (!/^[0-9a-f-]{36}$/i.test(venueId)) return [];
  const { data, error } = await supabase.rpc('friends_ratings', { p_id: venueId });
  if (error) throw error;
  return (data ?? []) as FriendRating[];
}

/** A friend's save or visit. `item_id` is only a key for the list: it does not open the friend's venue. */
export type FriendActivity = {
  /** A post's own id, or a one-way key for the rest. */
  item_id: string; user_id: string; display_name: string;
  kind: 'saved' | 'visited' | 'post' | 'event';
  happened_at: string;
  /** False for a visit from before visit dates were kept: happened_at is then when it was saved. */
  dated: boolean;
  /** The shared venue, when there is one. */
  place_id: string | null;
  /** The place, or the event's name. */
  name: string; address: string; type: VenueType; lat: number | null; lon: number | null;
  tags: string[]; photo_url: string | null; rating: number | null;
  /** I already have this place. */
  is_mine: boolean;
  /** What a post says. */
  body: string | null;
  /** An event's day. */
  event_date: string | null;
  /** My own post. */
  is_own: boolean;
  /** Posts only. Missing in a copy kept on the phone from before 17 Dec. */
  photos?: string[]; like_count?: number; liked?: boolean; comment_count?: number;
  /** A memory's name and places, in order. No title: a post about one place, from before memories. */
  title?: string | null; stops?: MemoryStop[];
  /** All the maker's friends can see it, not only the people in it. */
  shared?: boolean;
  /** An event I can open. */
  can_open?: boolean;
  /** I was added to it. */
  is_member?: boolean;
  /** Who is in it, besides whoever made it. */
  people?: { id: string; name: string }[];
  /** Its photos with who added each, in the same order as `photos`. */
  album?: { id: string; photo: string; by: string; can_remove: boolean; comments?: number }[];
};
export type MemoryStop = {
  id: string; can_remove: boolean;
  place_id: string | null; name: string; address: string; type: VenueType; lat: number | null; lon: number | null;
  tags: string[]; photo_url: string | null;
  /** A tip, from outings shared with build 39. */
  note: string | null;
  is_mine: boolean;
};
export const ACTIVITY_PAGE = 30;

/** Discover: my friends' posts, saves, visits and new events, and my own posts, newest first; the page after `after`. */
export async function fetchDiscoverFeed(after?: FriendActivity): Promise<FriendActivity[]> {
  const { data, error } = await supabase.rpc('discover_feed', {
    p_before: after?.happened_at ?? null, p_before_item: after?.item_id ?? null, p_limit: ACTIVITY_PAGE,
  });
  if (error) throw error;
  return (data ?? []) as FriendActivity[];
}

/** A mate's latest ranking of an album I can open, or the latest thing one of them said on it (20270113120000). */
export type AlbumNews = {
  post_id: string; kind: 'ranking' | 'comment'; at: string; user_id: string; display_name: string;
  title: string; maker_id: string; maker: string; /** When the album was made: finds it in the feed. */ made_at: string; is_member: boolean;
  said: string | null; photo: string | null; photo_url: string | null; places: number; tiers: boolean; best: AlbumHighlight['best'];
};
export const fetchAlbumNews = async () => (await memoryCall('mates_album_news', {}) ?? []) as AlbumNews[];
/** One post from the feed, however far back it is. */
export async function fetchFeedItem(id: string, madeAt: string): Promise<FriendActivity> {
  const { data, error } = await supabase.rpc('discover_feed', { p_before: madeAt, p_before_item: LAST_ID, p_limit: 3 });
  if (error) throw error;
  const found = ((data ?? []) as FriendActivity[]).find((item) => item.item_id === id);
  if (!found) throw new Error('That album is no longer there');
  return found;
}

/** What a friend sees of a public event before they are let in. plan_id: already in, so the whole page opens. */
export type FriendEvent = Pick<Plan, 'title' | 'date' | 'host_name'> & Partial<Pick<Plan, 'end_date' | 'start_time' | 'end_time'>> & {
  stops: { name: string; address: string; time: string | null; day: number }[]; going: number; asked: boolean; plan_id: string | null;
};
/** Null when it is no longer open. */
export async function fetchFriendEvent(itemId: string): Promise<FriendEvent | null> {
  const { data, error } = await supabase.rpc('friend_event', { p_item: itemId });
  if (error) throw error;
  return data as FriendEvent | null;
}
/** A picture for each open event, by Discover entry. Friends get its first place's photo: the event's own address holds its id. */
export async function fetchFriendEventPhotos(itemIds: string[]): Promise<Record<string, string>> {
  const { data, error } = await supabase.rpc('friend_event_photos', { p_items: itemIds });
  if (error) throw error;
  return Object.fromEntries(((data ?? []) as { item_id: string; photo_url: string }[]).map((r) => [r.item_id, r.photo_url]));
}
export async function askToJoin(itemId: string): Promise<void> {
  const { error } = await supabase.rpc('ask_to_join', { p_item: itemId });
  if (error) throw error;
}
export type JoinRequest = { user_id: string; name: string; created_at: string };
export async function fetchJoinRequests(planId: string): Promise<JoinRequest[]> {
  const { data, error } = await supabase.rpc('join_requests', { p_plan: planId });
  if (error) throw error;
  return (data ?? []) as JoinRequest[];
}
export async function answerJoinRequest(planId: string, userId: string, yes: boolean): Promise<void> {
  const { error } = await supabase.rpc('answer_join_request', { p_plan: planId, p_user: userId, p_yes: yes });
  if (error) throw error;
}

/** Everything I made or am in, newest first, as whole albums. */
export async function fetchMyMemories(after?: FriendActivity): Promise<FriendActivity[]> {
  const { data, error } = await supabase.rpc('my_memories', {
    p_before: after?.happened_at ?? null, p_before_item: after?.item_id ?? null, p_limit: ACTIVITY_PAGE,
  });
  if (error) throw error;
  return (data ?? []) as FriendActivity[];
}

const LAST_ID = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
/** One I am in, as it is now. */
export async function fetchMemory({ item_id, happened_at }: FriendActivity): Promise<FriendActivity> {
  const { data, error } = await supabase.rpc('my_memories', { p_before: happened_at, p_before_item: LAST_ID, p_limit: 3 });
  if (error) throw error;
  const found = ((data ?? []) as FriendActivity[]).find((m) => m.item_id === item_id);
  if (!found) throw new Error('That album is no longer there');
  return found;
}

export const POST_MAX = 1000;
export const MEMORY_TITLE_MAX = 80;
export const MEMORY_PHOTOS_MAX = 50;
export const MEMORY_PLACES_MAX = 12;
/** A place being added to a memory: one of mine (visited is then known), or one I haven't saved. */
export type MemoryPlace = Pick<SavedVenue, 'name' | 'address' | 'type' | 'lat' | 'lon' | 'tags' | 'photo_url'> & {
  /** The shared venue, when there is one. */
  venue_id?: string | null;
  /** My own saved venue. */
  mine?: { id: string; visited: boolean };
};
/** The place is copied into the memory, so it stays the same if the saved venue changes. Nothing private goes with it. */
const placeCopy = (p: MemoryPlace) => ({
  venue_id: p.venue_id ?? null, name: p.name.trim().slice(0, 200), address: p.address.trim().slice(0, 500), type: p.type, lat: p.lat ?? null, lon: p.lon ?? null,
  tags: (p.tags ?? []).filter((tag) => /^(category|cuisine|specialty|attribute):[a-z_]+$/.test(tag)).slice(0, 60),
  photo_url: isPlacePhoto(p.photo_url) ? p.photo_url : null,
});
const memoryCall = async (name: string, args: Record<string, unknown>) => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as unknown;
};
/** Returns its id. `people`: friends who can add to it. `shared`: all my friends see it, not only the people in it. */
export async function createMemory({ title, body, shared, photos, places, people }: { title: string; body: string; shared: boolean; photos: string[]; places: MemoryPlace[]; people: string[] }): Promise<string> {
  return await memoryCall('create_memory', { p_title: title, p_body: body, p_shared: shared, p_photos: photos, p_places: places.map(placeCopy), p_people: people }) as string;
}
export const REVIEW_PHOTOS_MAX = 8;
/** A photo review: one place with stars. Every friend sees it, and it is an album of mine like any other post. */
export async function createReview({ place, rating, body, photos }: { place: MemoryPlace; rating: number; body: string; photos: string[] }): Promise<void> {
  const stop = placeCopy(place);
  const { error } = await supabase.from('friend_posts').insert({ ...stop, title: stop.name.slice(0, 80), stops: [stop], rating, body: body.trim(), photos, needs_sharing: false });
  if (error) throw error;
}

/* ── "I'm free this day" (20270102120000) ── */

export const FREE_NOTE_MAX = 100;
export type FreePart = 'any' | 'morning' | 'afternoon' | 'evening';
export type FreeDay = {
  id: string; user_id: string; display_name: string;
  /** YYYY-MM-DD */
  day: string; part: FreePart; note: string; created_at: string;
  is_own: boolean;
  /** I said I'm keen. */
  is_keen: boolean;
  keen_count: number;
  /** Who is keen: only on my own days. */
  keen: { id: string; name: string }[];
};
/** Mine and my friends', soonest first. */
export async function fetchFreeDays(): Promise<FreeDay[]> {
  const { data, error } = await supabase.rpc('friends_free');
  if (error) throw error;
  return (data ?? []) as FreeDay[];
}
/** Adds a day, or changes the one I have. */
export const saveFreeDay = (day: string, part: FreePart, note: string) => memoryCall('save_free_day', { p_day: day, p_part: part, p_note: note });
export const removeFreeDay = (id: string) => memoryCall('remove_free_day', { p_id: id });
export const setFreeDayKeen = (id: string, keen: boolean) => memoryCall('set_free_day_keen', { p_id: id, p_keen: keen });

export const addMemoryPhotos = (id: string, photos: string[]) => memoryCall('add_memory_photos', { p_post_id: id, p_photos: photos });
export const addMemoryPlace = (id: string, place: MemoryPlace) => memoryCall('add_memory_place', { p_post_id: id, p_place: placeCopy(place) });
/** A photo or a place: mine, or any in a memory I made. */
export const removeMemoryItem = (itemId: string) => memoryCall('remove_memory_item', { p_item_id: itemId });
export const setMemoryPeople = (id: string, people: string[]) => memoryCall('set_memory_people', { p_post_id: id, p_people: people });
export const updateMemory = (id: string, { title, body, shared }: { title: string; body: string; shared: boolean }) => memoryCall('update_memory', { p_post_id: id, p_title: title, p_body: body, p_shared: shared });
/** Takes my photos out with me, and returns their files. */
export const leaveMemory = async (id: string) => (await memoryCall('leave_memory', { p_post_id: id }) ?? []) as string[];

/* ── The shared albums page (20270103120000) ── */

/** One photo or video of an album, with everything said and loved about it. */
export type AlbumPhoto = {
  id: string; post_id: string; title: string; photo: string; user_id: string; by_name: string; is_own: boolean;
  /** When it was taken: null when nothing says. */
  taken_at: string | null;
  added_at: string;
  place_id: string | null; place_name: string | null; place_address: string | null;
  likes: number; liked: boolean; comments: number;
  /** The newest comment, and whose it is ("You" for mine). */
  said_by: string | null; said: string | null;
  can_remove: boolean;
  /** Every friend of whoever made the album (`maker`) can see it. */
  shared: boolean; maker: string;
};
export const ALBUM_PHOTOS_PAGE = 200;
/** As many as photos; a new album starts with up to MEMORY_PLACES_MAX. */
export const ALBUM_PLACES_MAX = 50;
/** One album's photos in order; without an album, the ones I added to any, newest first. */
export const fetchAlbumPhotos = async (postId: string | null, skip = 0) =>
  (await memoryCall('album_photos', { p_post_id: postId, p_skip: skip, p_limit: ALBUM_PHOTOS_PAGE }) ?? []) as AlbumPhoto[];
/** The day each of my albums is from, by its photos, and the plan it was made from. */
export type AlbumFact = { post_id: string; day: string; plan_id: string | null; /** Its last day, and the first, when whoever made it chose them. */ day_end?: string | null; day_set?: string | null; /** Its photos know when they were taken. */ dated?: boolean };
export const fetchAlbumFacts = async () => (await memoryCall('album_facts', {}) ?? []) as AlbumFact[];
/** When, and where, photos I just added were taken. */
export const describeAlbumPhotos = (files: string[], taken: (string | null)[], placeId: string | null = null) =>
  memoryCall('describe_album_photos', { p_files: files, p_taken: taken, p_place_id: placeId });
export const moveAlbumPhoto = (id: string, placeId: string | null) => memoryCall('move_album_photo', { p_photo_id: id, p_place_id: placeId });
/** Any place on one photo; it joins the album when it isn't there yet. Returns its id in the album. */
export const tagAlbumPhoto = async (id: string, place: MemoryPlace) => (await memoryCall('tag_album_photo', { p_photo_id: id, p_place: placeCopy(place) })) as string;
/** The wrong place becomes the right one, keeping its photos and rank. Whoever added it, or whoever made the album. */
export const changeMemoryPlace = async (id: string, place: MemoryPlace) => (await memoryCall('change_memory_place', { p_place_id: id, p_place: placeCopy(place) })) as string;
/** Whoever made the album: these photos, in this order. */
export const setAlbumOrder = (postId: string, photos: string[]) => memoryCall('set_album_order', { p_post_id: postId, p_photos: photos });
/** The photos of an album whose size was chosen (20270127120000); the app arranges the rest. */
export const fetchPhotoSizes = async (postId: string) => (await memoryCall('album_photo_sizes', { p_post_id: postId }) ?? []) as { photo_id: string; size: string }[];
/** Whoever made the album: a size for each of these photos, or null to let the app arrange it. */
export const savePhotoSizes = (postId: string, sizes: Record<string, string | null>) => memoryCall('set_photo_sizes', { p_post_id: postId, p_sizes: sizes });
/** Which lists a ranked album shows, and everyone's own; null when it isn't ranked. */
export type AlbumRankings = { tiers: boolean; numbers: boolean; lists: { id: string; list: { id: string; tier: 'S' | 'A' | 'B' | 'C' | 'D' }[] }[] };
export const fetchAlbumRankings = async (postId: string) => (await memoryCall('album_rankings', { p_post_id: postId }) ?? null) as AlbumRankings | null;
/** Mine only, best first. Anyone in the album. */
export const saveAlbumRanks = (postId: string, list: { id: string; tier: string }[]) => memoryCall('save_album_ranks', { p_post_id: postId, p_list: list });
/** Whoever made the album: S A B C D, 1 2 3, both, or neither. Everyone's list is kept while they are off. */
export const setAlbumLists = (postId: string, tiers: boolean, numbers: boolean) => memoryCall('set_album_lists', { p_post_id: postId, p_tiers: tiers, p_numbers: numbers });
/** Who is tagged on each of an album's photos (20270109120000); photos with nobody on them are left out. */
export const fetchAlbumPeople = async (postId: string) => (await memoryCall('album_people', { p_post_id: postId }) ?? []) as { photo_id: string; people: string[] }[];
/** Anyone in the album, and only people who are in it. */
export const tagPhotoMate = (photoId: string, userId: string, on: boolean) => memoryCall('tag_photo_mate', { p_photo_id: photoId, p_user_id: userId, p_on: on });
/** The photos I am tagged in, newest first. */
export const fetchPhotosOfMe = async () => (await memoryCall('photos_of_me', {}) ?? []) as AlbumPhoto[];
/** For the card of each album I am in: its newest comment ("You" for mine) and up to three best shops, null when it isn't ranked or nobody has yet. */
export type AlbumHighlight = { post_id: string; said_by: string | null; said: string | null; /** Its ranking shows letters. */ tiers: boolean; best: { name: string; tier: 'S' | 'A' | 'B' | 'C' | 'D'; photo: string | null; photo_url: string | null }[] | null };
export const fetchAlbumHighlights = async () => (await memoryCall('album_highlights', {}) ?? []) as AlbumHighlight[];
/** Photos I added go to another album I am in, with their day and place (20270111120000). All of them, or none. */
export const moveAlbumPhotos = (ids: string[], toId: string) => memoryCall('move_album_photos', { p_photos: ids, p_to: toId });
/** The same photos once more in another album: `files` are copies of theirs, in the same order. */
export const copyAlbumPhotos = (ids: string[], files: string[], toId: string) => memoryCall('copy_album_photos', { p_photos: ids, p_files: files, p_to: toId });
export const setPhotoLiked = (id: string, liked: boolean) => memoryCall('set_photo_liked', { p_photo_id: id, p_liked: liked });
export const setAlbumPlan = (postId: string, planId: string) => memoryCall('set_album_plan', { p_post_id: postId, p_plan_id: planId });
/** A plan that ended in the last week and has no album yet: its places, and my friends who came. */
export type ReadyPlan = { plan_id: string; title: string; /** YYYY-MM-DD */ day: string; places: MemoryPlace[]; people: string[] };
export const fetchReadyPlans = async (today: string) => (await memoryCall('plans_without_album', { p_today: today }) ?? []) as ReadyPlan[];

export const BIO_MAX = 160;
/** Kept with the account, like the profile photo. Only I see it for now. */
export async function saveBio(bio: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ data: { bio: bio.trim().slice(0, BIO_MAX) } });
  if (error) throw error;
}

/** Likes or unlikes a friend's post, or my own. */
export async function setPostLiked(postId: string, liked: boolean): Promise<void> {
  // The rules only let me reach my own like.
  const { error } = liked ? await supabase.from('friend_post_likes').insert({ post_id: postId })
    : await supabase.from('friend_post_likes').delete().eq('post_id', postId);
  // Already liked, from another phone.
  if (error && error.code !== '23505') throw error;
}

export const COMMENT_MAX = 300;
export type PostComment = { id: string; user_id: string; display_name: string; body: string; created_at: string; is_own: boolean; can_delete: boolean; edited?: boolean };
/** The whole post's comments, or with `photoId` one photo's (20261226120000). */
export async function fetchPostComments(postId: string, photoId?: string): Promise<PostComment[]> {
  const { data, error } = photoId ? await supabase.rpc('photo_comments', { p_photo_id: photoId }) : await supabase.rpc('post_comments', { p_post_id: postId });
  if (error) throw error;
  return (data ?? []) as PostComment[];
}
export async function addPostComment(postId: string, body: string, photoId?: string): Promise<void> {
  const { error } = await supabase.from('friend_post_comments').insert({ post_id: postId, body: body.trim(), ...(photoId ? { photo_id: photoId } : {}) });
  if (error) throw error;
}
/** Only my own. Others see that it was edited. */
export async function editPostComment(id: string, body: string): Promise<void> {
  const { error } = await supabase.rpc('edit_friend_comment', { p_comment_id: id, p_body: body.trim() });
  if (error) throw error;
}
export async function deletePostComment(id: string): Promise<void> {
  const { error } = await supabase.from('friend_post_comments').delete().eq('id', id);
  if (error) throw error;
}
/** Tells the admin, and hides the comment from me. */
export async function reportPostComment(id: string): Promise<void> {
  const { error } = await supabase.rpc('report_friend_comment', { p_comment_id: id });
  if (error) throw error;
}

export async function deleteFriendPost(id: string): Promise<void> {
  const { error } = await supabase.from('friend_posts').delete().eq('id', id);
  if (error) throw error;
}

/** Tells the admin, and hides the post from me. */
export async function reportFriendPost(id: string): Promise<void> {
  const { error } = await supabase.rpc('report_friend_post', { p_post_id: id });
  if (error) throw error;
}

export type PostReport = { id: string; post_id: string; author_id: string; body: string; name: string; photos: string[]; created_at: string };
/** Admins only (the database enforces it): reports nobody has looked at yet. */
export async function fetchPostReports(): Promise<PostReport[]> {
  const { data, error } = await supabase.from('friend_post_reports').select('id, post_id, author_id, body, name, photos, created_at')
    .is('resolved_at', null).order('created_at').limit(100);
  if (error) throw error;
  return (data ?? []) as PostReport[];
}
export async function resolvePostReport(postId: string, remove: boolean): Promise<void> {
  const { error } = await supabase.rpc('admin_resolve_post_report', { p_post_id: postId, p_remove: remove });
  if (error) throw error;
}

export type CommentReport = { id: string; comment_id: string; body: string; created_at: string };
/** Admins only, like the posts above. */
export async function fetchCommentReports(): Promise<CommentReport[]> {
  const { data, error } = await supabase.from('friend_comment_reports').select('id, comment_id, body, created_at')
    .is('resolved_at', null).order('created_at').limit(100);
  if (error) throw error;
  return (data ?? []) as CommentReport[];
}
export async function resolveCommentReport(commentId: string, remove: boolean): Promise<void> {
  const { error } = await supabase.rpc('admin_resolve_comment_report', { p_comment_id: commentId, p_remove: remove });
  if (error) throw error;
}

/** Whether friends see my saves and visits. Null: I haven't been told about it yet, so they see nothing. */
export async function fetchActivitySharing(): Promise<boolean | null> {
  const { data, error } = await supabase.from('activity_sharing').select('sharing').maybeSingle();
  if (error) throw error;
  return (data as { sharing: boolean } | null)?.sharing ?? null;
}

export async function saveActivitySharing(userId: string, sharing: boolean): Promise<void> {
  const { error } = await supabase.from('activity_sharing')
    .upsert({ user_id: userId, sharing, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) throw error;
}

export async function updateSavedVenueCoords(id: string, lat: number, lon: number): Promise<void> {
  const { error } = await supabase
    .from('saved_venues')
    .update({ lat, lon })
    .eq('id', id);
  if (error) throw error;
}

/* ── Collections (travel-mode trip folders) ── */

export async function fetchCollections(): Promise<Collection[]> {
  const { data, error } = await supabase
    .from('collections')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Collection[];
}

/* ── Shared collections ──
   A collection has one owner (collections.user_id) and any number of members.
   Members can read it and add their own venues; only the owner shares,
   renames, or deletes. Membership is managed by RPCs that check friendship. */

export type CollectionMember = {
  user_id: string;
  display_name: string | null;
  username: string | null;
  added_at: string;
};

/** A venue inside a collection, with who put it there. */
export type CollectionVenue = SavedVenue & {
  added_by: string | null;
  added_at: string;
};

/**
 * Every venue in a collection, including other members' — the one place a
 * member sees rows from someone else's saved_venues. fetchSavedVenues() stays
 * scoped to the caller's own venues.
 */
export async function fetchCollectionVenues(collectionId: string): Promise<CollectionVenue[]> {
  const { data, error } = await supabase.rpc('get_collection_venues', { p_collection_id: collectionId });
  if (error) throw error;
  return (data ?? []) as CollectionVenue[];
}

export async function fetchCollectionMembers(collectionId: string): Promise<CollectionMember[]> {
  const { data, error } = await supabase.rpc('get_collection_members', { p_collection_id: collectionId });
  if (error) throw error;
  return (data ?? []) as CollectionMember[];
}

/** Returns how many were actually added; non-friends are skipped server-side. */
export async function shareCollectionWithFriends(collectionId: string, userIds: string[]): Promise<number> {
  if (userIds.length === 0) return 0;
  const { data, error } = await supabase.rpc('share_collection_with_users', {
    p_collection_id: collectionId,
    p_user_ids: userIds,
  });
  if (error) throw error;
  return (data as number) ?? 0;
}

export async function shareCollectionWithGroup(collectionId: string, groupId: string): Promise<number> {
  const { data, error } = await supabase.rpc('share_collection_with_group', {
    p_collection_id: collectionId,
    p_group_id: groupId,
  });
  if (error) throw error;
  return (data as number) ?? 0;
}

/** Owner removes a member, or a member removes themselves. */
export async function removeCollectionMember(collectionId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_collection_member', {
    p_collection_id: collectionId,
    p_user_id: userId,
  });
  if (error) throw error;
}

export async function createCollection(name: string): Promise<Collection> {
  const { data, error } = await supabase
    .from('collections')
    .insert({ name })
    .select()
    .single();
  if (error) throw error;
  return data as Collection;
}

export async function renameCollection(id: string, name: string): Promise<void> {
  const { error } = await supabase
    .from('collections')
    .update({ name })
    .eq('id', id);
  if (error) throw error;
}

export async function deleteCollection(id: string): Promise<void> {
  const { error } = await supabase
    .from('collections')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function addVenueToCollection(collectionId: string, venueId: string): Promise<void> {
  const { error } = await supabase
    .from('collection_venues')
    .insert({ collection_id: collectionId, venue_id: venueId });
  if (error && error.code !== '23505') throw error;
}

export async function removeVenueFromCollection(collectionId: string, venueId: string): Promise<void> {
  const { error } = await supabase
    .from('collection_venues')
    .delete()
    .eq('collection_id', collectionId)
    .eq('venue_id', venueId);
  if (error) throw error;
}

export async function fetchVenueCollectionIds(venueId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('collection_venues')
    .select('collection_id')
    .eq('venue_id', venueId);
  if (error) throw error;
  return (data ?? []).map((r) => r.collection_id as string);
}

export async function fetchCollectionVenueIds(collectionId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('collection_venues')
    .select('venue_id')
    .eq('collection_id', collectionId);
  if (error) throw error;
  return (data ?? []).map((r) => r.venue_id as string);
}

export async function fetchAllCollectionMemberships(): Promise<Record<string, string[]>> {
  const { data, error } = await supabase
    .from('collection_venues')
    .select('collection_id, venue_id');
  if (error) throw error;
  const map: Record<string, string[]> = {};
  for (const row of data ?? []) {
    const vid = row.venue_id as string;
    if (!map[vid]) map[vid] = [];
    map[vid].push(row.collection_id as string);
  }
  return map;
}

/** When a venue was last added to each collection, for ordering them (founder, 14 Dec: most recently added to first). */
export async function fetchCollectionLastAdded(): Promise<Record<string, string>> {
  const { data, error } = await supabase
    .from('collection_venues')
    .select('collection_id, created_at');
  if (error) throw error;
  const latest: Record<string, string> = {};
  for (const row of data ?? []) {
    const id = row.collection_id as string;
    const at = row.created_at as string;
    if (!latest[id] || at > latest[id]) latest[id] = at;
  }
  return latest;
}

/** The person's own drag-to-reorder order for collections (collection_positions, 14 Dec): id → place, 0 first. */
export async function fetchCollectionPositions(): Promise<Record<string, number>> {
  const { data, error } = await supabase.from('collection_positions').select('collection_id, position');
  if (error) throw error;
  const out: Record<string, number> = {};
  for (const row of data ?? []) out[row.collection_id as string] = row.position as number;
  return out;
}

/** Saves the whole custom order: the first id is place 0. Each row is the signed-in person's own (RLS). */
export async function saveCollectionPositions(ids: string[]): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in required');
  const rows = ids.map((collection_id, position) => ({ user_id: session.user.id, collection_id, position, updated_at: new Date().toISOString() }));
  const { error } = await supabase.from('collection_positions').upsert(rows, { onConflict: 'user_id,collection_id' });
  if (error) throw error;
}

/** PostgREST or Postgres saying this database doesn't have the table yet. */
const tableMissing = (e: { code?: string }) => e.code === 'PGRST205' || e.code === '42P01';

/** The colours the signed-in person gave their events (event_colors, 23 Dec 2026): plan id → colour. null: this database can't keep them yet. */
export async function fetchEventColors(): Promise<Record<string, string> | null> {
  const { data, error } = await supabase.from('event_colors').select('plan_id, color');
  if (error) { if (tableMissing(error)) return null; throw error; }
  return Object.fromEntries((data ?? []).map((row) => [row.plan_id as string, row.color as string]));
}

/** Saves the person's own colour for an event; null goes back to the automatic one. Without the table, the phone's copy is all there is. */
export async function saveEventColor(planId: string, color: string | null): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return;
  const table = supabase.from('event_colors');
  const { error } = color
    ? await table.upsert({ user_id: session.user.id, plan_id: planId, color, updated_at: new Date().toISOString() }, { onConflict: 'user_id,plan_id' })
    : await table.delete().eq('user_id', session.user.id).eq('plan_id', planId);
  if (error && !tableMissing(error)) throw error;
}

/* ── Guest name (for discovering confirmed plans without an account) ── */

const GUEST_NAME_KEY = 'onlyfinds_guest_name';

export function getGuestName(): string {
  return safeStorage.getItem(GUEST_NAME_KEY) ?? '';
}

export function setGuestName(name: string): void {
  safeStorage.setItem(GUEST_NAME_KEY, name);
}

/* ── Plans the current guest has confirmed (via RSVP with status 'in') ── */

export async function fetchConfirmedPlanIds(guestName: string): Promise<string[]> {
  if (!guestName.trim()) return [];
  const { data, error } = await supabase
    .from('rsvps')
    .select('plan_id')
    .eq('name', guestName.trim())
    .eq('status', 'in');
  if (error) throw error;
  return (data ?? []).map((r) => r.plan_id as string);
}

/** The stops and answers that came along with plans shared with me, so they are not asked for again. */
export type SharedDetails = Map<string, { stops: Stop[]; rsvps: Rsvp[] }>;

/** `details` is filled for the plans that had to be read through their link. */
export async function fetchPlansByIds(ids: string[], details?: SharedDetails): Promise<Plan[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase
    .from('plans')
    .select('*')
    .in('id', ids)
    .eq('canceled', false)
    .order('date', { ascending: true });
  if (error) throw error;
  const found = (data ?? []) as Plan[];

  // Plans you were invited to aren't yours, so the table hides them (only
  // owners can read plans). Read those through the share RPC instead: the
  // same view the invite link opens.
  const seen = new Set(found.map((p) => p.id));
  const shared = await Promise.all(
    ids
      .filter((id) => !seen.has(id))
      .map((id) => fetchSharedPlanPayload(id).then((s) => { if (s) details?.set(id, { stops: s.stops ?? [], rsvps: s.rsvps ?? [] }); return s?.plan ?? null; }).catch(() => null))
  );
  const invited = shared.filter((p): p is Plan => p !== null && !p.canceled);
  return [...found, ...invited].sort((a, b) => a.date.localeCompare(b.date));
}

/* ── Profiles ── */

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return data as Profile | null;
}

export async function upsertProfile(displayName: string, username?: string): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');
  const payload: Record<string, string> = { id: session.user.id, display_name: displayName };
  if (username !== undefined) payload.username = username;
  const { error } = await supabase
    .from('profiles')
    .upsert(payload);
  if (error) throw error;
}

/** The quokka tips this person has seen, kept with their sign-in (like the profile photo) so another phone knows too. */
export async function saveSeenTips(tips: string[]): Promise<void> {
  const { error } = await supabase.auth.updateUser({ data: { tips_seen: tips } });
  if (error) throw error;
}

/** How this person arranged Home (lib/homeLayout), kept with their sign-in like the tips. */
export async function saveHomeLayout(layout: { at: number; tiles: string[] | null }): Promise<void> {
  const { error } = await supabase.auth.updateUser({ data: { home_layout: layout } });
  if (error) throw error;
}

export async function checkUsernameAvailable(username: string): Promise<boolean> {
  const { data: { session } } = await supabase.auth.getSession();
  const taken = await searchUserByUsername(username);
  if (!taken) return true;
  return session?.user.id === taken.id;
}

export type PublicProfile = { id: string; display_name: string; username: string | null };

/**
 * profiles is readable only by its owner (it also holds billing and dietary
 * data), so other people are looked up through two functions that return
 * just id, display name and username. See 20260927090000_public_profile_lookup.
 */
export async function searchUserByUsername(query: string): Promise<PublicProfile | null> {
  const clean = query.trim().replace(/^@/, '');
  if (!clean) return null;
  const { data, error } = await supabase.rpc('find_profile_by_username', { p_username: clean });
  if (error) throw error;
  return ((data ?? []) as PublicProfile[])[0] ?? null;
}

/** Up to 10 people whose username or display name contains the text, best match first. */
export async function searchUsers(query: string): Promise<PublicProfile[]> {
  const clean = query.trim().replace(/^@/, '');
  if (!clean) return [];
  const { data, error } = await supabase.rpc('search_profiles', { p_query: clean });
  if (error) throw error;
  return (data ?? []) as PublicProfile[];
}

/** Names for friends, pending requests and group members; others are omitted. */
export async function fetchPublicProfiles(ids: string[]): Promise<Map<string, PublicProfile>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase.rpc('get_public_profiles', { p_ids: [...new Set(ids)] });
  if (error) throw error;
  return new Map(((data ?? []) as PublicProfile[]).map((p) => [p.id, p]));
}

// ── Friends ──

export type Friendship = {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: 'pending' | 'accepted' | 'declined';
  created_at: string;
  updated_at: string;
};

export type FriendWithProfile = {
  friendship_id: string;
  user_id: string;
  display_name: string;
  username: string | null;
  status: 'pending' | 'accepted' | 'declined';
  direction: 'incoming' | 'outgoing';
  created_at: string;
};

export async function sendFriendRequest(targetUserId: string): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');
  const { error } = await supabase
    .from('friendships')
    .insert({ requester_id: session.user.id, addressee_id: targetUserId, status: 'pending' });
  if (error) throw error;


  await sendPushNotification({
    userId: targetUserId,
    title: 'New friend request',
    body: 'Someone wants to be your friend',
    type: 'friend_request',
    data: { from_user_id: session.user.id },
  });
}

export async function acceptFriendRequest(friendshipId: string): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');
  const { data, error } = await supabase
    .from('friendships')
    .update({ status: 'accepted' })
    .eq('id', friendshipId)
    .select('requester_id')
    .single();
  if (error) throw error;

  const requesterId = (data as { requester_id: string }).requester_id;

  await sendPushNotification({
    userId: requesterId,
    title: 'Friend request accepted',
    body: 'You are now friends',
    type: 'friend_accepted',
    data: { from_user_id: session.user.id },
  });
}

export async function declineFriendRequest(friendshipId: string): Promise<void> {
  const { error } = await supabase
    .from('friendships')
    .update({ status: 'declined' })
    .eq('id', friendshipId);
  if (error) throw error;
}

export async function removeFriend(friendshipId: string): Promise<void> {
  const { error } = await supabase
    .from('friendships')
    .delete()
    .eq('id', friendshipId);
  if (error) throw error;
}

export async function fetchFriends(): Promise<FriendWithProfile[]> {
  const session = await mySession();
  if (!session) return [];
  const uid = session.user.id;
  const { data, error } = await supabase
    .from('friendships')
    .select('id, requester_id, addressee_id, status, created_at, updated_at')
    .or(`requester_id.eq.${uid},addressee_id.eq.${uid}`)
    .order('created_at', { ascending: false });
  if (error) throw error;
  if (!data) return [];

  const otherIds = (data as Friendship[]).map((f) =>
    f.requester_id === uid ? f.addressee_id : f.requester_id
  );
  if (otherIds.length === 0) return [];

  const profileMap = await fetchPublicProfiles(otherIds);

  return (data as Friendship[]).map((f) => {
    const otherId = f.requester_id === uid ? f.addressee_id : f.requester_id;
    const profile = profileMap.get(otherId) as { display_name: string; username: string | null } | undefined;
    return {
      friendship_id: f.id,
      user_id: otherId,
      display_name: profile?.display_name ?? 'Unknown',
      username: profile?.username ?? null,
      status: f.status,
      direction: f.requester_id === uid ? 'outgoing' : 'incoming',
      created_at: f.created_at,
    };
  });
}

// ── Friend Groups ──

export type FriendGroup = {
  id: string;
  name: string;
  owner_id: string;
  created_at: string;
};

export type FriendGroupWithMembers = FriendGroup & {
  members: { user_id: string; display_name: string; username: string | null }[];
};

export async function createFriendGroup(name: string): Promise<FriendGroup> {
  const { data, error } = await supabase
    .from('friend_groups')
    .insert({ name })
    .select('id, name, owner_id, created_at')
    .single();
  if (error) throw error;
  return data as FriendGroup;
}

export async function fetchFriendGroups(): Promise<FriendGroupWithMembers[]> {
  const session = await mySession();
  if (!session) return [];
  const uid = session.user.id;
  const { data: memberships, error: membershipError } = await supabase
    .from('friend_group_members')
    .select('group_id')
    .eq('user_id', uid);
  if (membershipError) throw membershipError;
  const memberGroupIds = (memberships ?? []).map((m) => m.group_id as string);
  const { data: ownedGroups, error: ownedError } = await supabase
    .from('friend_groups')
    .select('id, name, owner_id, created_at')
    .eq('owner_id', uid)
    .order('created_at', { ascending: false });
  if (ownedError) throw ownedError;
  const { data: memberGroups, error: memberError } = memberGroupIds.length > 0
    ? await supabase.from('friend_groups').select('id, name, owner_id, created_at').in('id', memberGroupIds)
    : { data: [], error: null };
  if (memberError) throw memberError;
  const groupMap = new Map<string, FriendGroup>();
  for (const group of [...(ownedGroups ?? []), ...(memberGroups ?? [])] as FriendGroup[]) groupMap.set(group.id, group);
  const groups = Array.from(groupMap.values());
  if (groups.length === 0) return [];

  const groupIds = groups.map((g) => g.id);
  const { data: members } = await supabase
    .from('friend_group_members')
    .select('group_id, user_id')
    .in('group_id', groupIds);

  const memberUserIds = [...new Set((members ?? []).map((m) => m.user_id))];
  const profileMap = await fetchPublicProfiles(memberUserIds);
  const membersByGroup = new Map<string, { user_id: string; display_name: string; username: string | null }[]>();
  for (const m of members ?? []) {
    const arr = membersByGroup.get(m.group_id) ?? [];
    const p = profileMap.get(m.user_id) as { display_name: string; username: string | null } | undefined;
    arr.push({ user_id: m.user_id, display_name: p?.display_name ?? 'Unknown', username: p?.username ?? null });
    membersByGroup.set(m.group_id, arr);
  }

  return (groups as FriendGroup[]).map((g) => ({
    ...g,
    members: membersByGroup.get(g.id) ?? [],
  }));
}

export async function addGroupMember(groupId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('friend_group_members')
    .insert({ group_id: groupId, user_id: userId });
  if (error) throw error;
}

export async function removeGroupMember(groupId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('friend_group_members')
    .delete()
    .eq('group_id', groupId)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function deleteFriendGroup(groupId: string): Promise<void> {
  const { error } = await supabase
    .from('friend_groups')
    .delete()
    .eq('id', groupId);
  if (error) throw error;
}

// ── Shared Collections ──
// The former shared_collections / shared_collection_members /
// shared_collection_venues API lived here. Those tables held their own
// copy-pasted venue rows, disconnected from saved_venues, so a "shared
// collection" could never contain anything the user had actually saved. The
// tables remain in the database (nothing is dropped) but the app no longer
// reads or writes them; sharing is now a property of the real collections —
// see fetchCollectionVenues / shareCollectionWithFriends above.

// ── Plan Invites ──

export async function inviteUserToPlan(planId: string, userId: string): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');
  const { error } = await supabase
    .from('plan_invites')
    .insert({ plan_id: planId, invited_user_id: userId, invited_by: session.user.id });
  if (error) throw error;


  await sendPushNotification({
    userId,
    title: 'New event invite',
    body: 'You have been invited to an event',
    type: 'plan_invite',
    data: { plan_id: planId, from_user_id: session.user.id, url: `/#/plan/${planId}` },
  });
}

export async function inviteGroupToPlan(planId: string, groupId: string): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');
  const { error } = await supabase
    .from('plan_invites')
    .insert({ plan_id: planId, group_id: groupId, invited_by: session.user.id });
  if (error) throw error;

  const { data: members } = await supabase
    .from('friend_group_members')
    .select('user_id')
    .eq('group_id', groupId);

  const memberIds = (members ?? []).map((m) => m.user_id);

  if (memberIds.length > 0) {
    await sendPushNotificationToMany({
      userIds: memberIds,
      title: 'New event invite',
      body: 'Your group has been invited to an event',
      type: 'plan_invite',
      data: { plan_id: planId, from_user_id: session.user.id, url: `/#/plan/${planId}` },
    });
  }
}

/** Whether the database can store an event's info yet. */
export async function fetchEventInfoSupport(): Promise<boolean> {
  const { error } = await supabase.from('plans').select('event_info').limit(1);
  return !error;
}

/**
 * Other people's plans this person saved (founder, 10 Dec): on their account,
 * plus any kept on this phone, which move to the account once signed in.
 */
export async function fetchSavedPlanIds(): Promise<string[]> {
  const local = readLocalSavedPlans();
  const uid = await getAuthUserId();
  if (!uid) return local;
  const { data, error } = await supabase.from('plan_saves').select('plan_id').eq('user_id', uid);
  if (error) return local; // No account list on this database yet.
  await Promise.all(local.map(async (id) => {
    const failed = await saveToAccount(uid, id);
    // 23503: the event was deleted.
    if (!failed || failed.code === '23503') removeLocalSavedPlan(id);
  }));
  return [...new Set([...local, ...(data ?? []).map((r: { plan_id: string }) => r.plan_id)])];
}

async function saveToAccount(uid: string, planId: string) {
  const { error } = await supabase.from('plan_saves')
    .upsert({ user_id: uid, plan_id: planId }, { onConflict: 'user_id,plan_id', ignoreDuplicates: true });
  return error;
}

export async function savePlan(planId: string): Promise<void> {
  const uid = await getAuthUserId();
  if (uid && !await saveToAccount(uid, planId)) return;
  addLocalSavedPlan(planId);
}

export async function unsavePlan(planId: string): Promise<void> {
  const uid = await getAuthUserId();
  const wasLocal = readLocalSavedPlans().includes(planId);
  if (uid) {
    const { error } = await supabase.from('plan_saves').delete().eq('user_id', uid).eq('plan_id', planId);
    if (error && !wasLocal) throw error;
  }
  removeLocalSavedPlan(planId);
}

/** Plans in this person's Calendar that aren't theirs: in-app invites. */
export async function fetchInvitedPlanIds(): Promise<string[]> {
  const session = await mySession();
  if (!session) return [];
  const uid = session.user.id;
  // My own invitations don't wait for my groups, and with no group there is nothing more to ask.
  const inGroups = async (): Promise<{ plan_id: string }[]> => {
    const { data: memberships } = await supabase.from('friend_group_members').select('group_id').eq('user_id', uid);
    const groupIds = (memberships ?? []).map((m) => m.group_id as string);
    if (!groupIds.length) return [];
    return ((await supabase.from('plan_invites').select('plan_id, group_id').in('group_id', groupIds)).data ?? []) as { plan_id: string }[];
  };
  const [userInvites, groupInvites] = await Promise.all([
    supabase.from('plan_invites').select('plan_id').eq('invited_user_id', uid),
    inGroups(),
  ]);

  const ids = new Set<string>();
  for (const r of userInvites.data ?? []) ids.add(r.plan_id);
  for (const r of groupInvites) ids.add(r.plan_id);
  return Array.from(ids);
}

export async function fetchInvitedUserIdsForPlan(planId: string): Promise<Set<string>> {
  const session = await mySession();
  if (!session) return new Set();
  const { data, error } = await supabase
    .from('plan_invites')
    .select('invited_user_id, group_id')
    .eq('plan_id', planId);
  if (error) return new Set();

  const ids = new Set<string>();
  for (const row of data ?? []) {
    if (row.invited_user_id) ids.add(row.invited_user_id);
    if (row.group_id) {
      const { data: members } = await supabase
        .from('friend_group_members')
        .select('user_id')
        .eq('group_id', row.group_id);
      for (const m of members ?? []) ids.add(m.user_id);
    }
  }
  return ids;
}

// ── Notifications ──

export type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  data: Record<string, unknown> | null;
  read: boolean;
  created_at: string;
};

export async function fetchNotifications(): Promise<NotificationItem[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data as NotificationItem[]) ?? [];
}

export async function markNotificationRead(id: string): Promise<void> {
  const { error } = await supabase
    .from('notifications')
    .update({ read: true })
    .eq('id', id);
  if (error) throw error;
}

export async function markAllNotificationsRead(): Promise<void> {
  const { error } = await supabase
    .from('notifications')
    .update({ read: true })
    .eq('read', false);
  if (error) throw error;
}

export async function fetchUnreadNotificationCount(): Promise<number> {
  const { count, error } = await supabase
    .from('notifications')
    .select('*', { count: 'exact', head: true })
    .eq('read', false);
  if (error) throw error;
  return count ?? 0;
}

// ── Push Subscriptions ──

export async function savePushSubscription(sub: PushSubscription): Promise<void> {
  const json = sub.toJSON();
  const { error } = await supabase
    .from('push_subscriptions')
    .insert({
      endpoint: json.endpoint,
      p256dh: json.keys?.p256dh ?? '',
      auth_key: json.keys?.auth ?? '',
    });
  if (error) throw error;
}

/**
 * The push key pair's public half (the private half is the VAPID_PRIVATE_KEY
 * function secret). Public by design: every browser that subscribes gets it.
 * Kept here as well as in VITE_VAPID_PUBLIC_KEY because the live build had
 * no such variable, which quietly turned phone notifications off for everyone.
 */
const VAPID_PUBLIC_KEY = 'BNr1kC9VGCM8xBIV2eIUoFY68mQJa7q8BGZOJ6iRO7z_MUglX56jaDMX9daIRrc7_0uRgUUS2qPqedkx3G87enE';

/**
 * On sign-out: this browser stops getting the account's notifications (29 Dec 2026). They used to carry on, so whoever
 * used a shared computer next could read them, and got none of their own. Never holds up signing out for long.
 */
export async function stopBrowserPush(): Promise<void> {
  const stop = async () => {
    const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription();
    if (!sub) return;
    await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    await sub.unsubscribe();
  };
  await Promise.race([stop().catch(() => {}), new Promise((done) => setTimeout(done, 3000))]);
}

export async function subscribeToPush(): Promise<PushSubscription | null> {
  const publicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY || VAPID_PUBLIC_KEY;
  if (!publicKey || !('serviceWorker' in navigator) || !('PushManager' in window)) return null;

  // iOS requires the app to be installed to home screen before push works
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  if (isIOS && !isStandalone) {
    showIOSHomeScreenPrompt();
    return null;
  }

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub) return sub;

  sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToArrayBuffer(publicKey),
  });
  await savePushSubscription(sub);
  return sub;
}

function showIOSHomeScreenPrompt(): void {
  const existing = document.getElementById('ios-a2hs-prompt');
  if (existing) return;

  const banner = document.createElement('div');
  banner.id = 'ios-a2hs-prompt';
  banner.style.cssText = 'position:fixed;bottom:0;left:0;right:0;z-index:9999;padding:16px 20px;background:hsl(var(--card));border-top:1px solid hsl(var(--border));color:hsl(var(--foreground));font-family:inherit;font-size:14px;display:flex;align-items:center;gap:12px;';

  const icon = document.createElement('div');
  icon.style.cssText = 'flex-shrink:0;width:40px;height:40px;border-radius:10px;background:hsl(var(--muted));display:flex;align-items:center;justify-content:center;font-size:22px;';
  icon.textContent = '+';

  const text = document.createElement('div');
  text.style.cssText = 'flex:1;';
  text.innerHTML = '<div style="font-weight:600;margin-bottom:2px;">Add to Home Screen</div><div style="opacity:0.7;font-size:12px;">Tap the Share button, then "Add to Home Screen" to enable lock-screen notifications.</div>';

  const closeBtn = document.createElement('button');
  closeBtn.textContent = '×';
  closeBtn.style.cssText = 'flex-shrink:0;background:none;border:none;color:hsl(var(--foreground));font-size:24px;cursor:pointer;padding:0 4px;line-height:1;';
  closeBtn.onclick = () => banner.remove();

  banner.appendChild(icon);
  banner.appendChild(text);
  banner.appendChild(closeBtn);
  document.body.appendChild(banner);

  setTimeout(() => banner.remove(), 15000);
}

function urlBase64ToArrayBuffer(base64String: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) output[i] = rawData.charCodeAt(i);
  return buffer;
}

// ── Send Push Notification (edge function) ──

/**
 * Writes the in-app notification (server-side, since a user may not insert
 * rows for someone else) and then tries a web push. Callers should not also
 * insert into notifications themselves: RLS refuses it with a 403.
 */
export async function sendPushNotification(params: {
  userId: string;
  title: string;
  body?: string;
  data?: Record<string, unknown>;
  type?: string;
}): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return;
  try {
    const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-push-notification`;
    await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session.access_token}`,
        'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({
        user_id: params.userId,
        title: params.title,
        body: params.body,
        data: params.data,
        type: params.type,
      }),
    });
  } catch {
    // Push is best-effort — don't block the user flow on failures
  }
}

export async function sendPushNotificationToMany(params: {
  userIds: string[];
  title: string;
  body?: string;
  data?: Record<string, unknown>;
  type?: string;
}): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return;
  try {
    const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-push-notification`;
    await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session.access_token}`,
        'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({
        user_ids: params.userIds,
        title: params.title,
        body: params.body,
        data: params.data,
        type: params.type,
      }),
    });
  } catch {
    // Push is best-effort
  }
}

// Guest RSVP push — no auth session, uses plan_id to find host
export async function sendGuestRsvpPushNotification(params: {
  planId: string;
  rsvpName: string;
  rsvpStatus: string;
}): Promise<void> {
  try {
    const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-push-notification`;
    await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY,
        // The gateway's verify_jwt wants a bearer token even for guests. The
        // anon key is a valid JWT; the function's guest branch then verifies
        // the RSVP itself rather than trusting the caller.
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify({
        plan_id: params.planId,
        rsvp_name: params.rsvpName,
        rsvp_status: params.rsvpStatus,
      }),
    });
  } catch {
    // Push is best-effort
  }
}

/* ── Venue Partners (sponsored venue client portal) ── */

export type VenuePartner = {
  id: string;
  /** Null for venues staff added before the business had an account. */
  owner_id: string | null;
  business_name: string;
  address: string;
  type: VenueType;
  instagram_link: string | null;
  website: string | null;
  contact_name: string;
  contact_email: string;
  monthly_budget_cents: number | null;
  visit_rate_cents: number;
  active: boolean;
  approved: boolean;
  stripe_customer_id: string | null;
  lat: number | null;
  lon: number | null;
  created_at: string;
};

/* ── Admin: venue partners and the team (staff and admins only) ──
   The server checks the role on every call; these only shape the data. */

/** A venue partner as the admin page sees it, with its numbers. */
export type AdminPartner = {
  id: string;
  business_name: string;
  address: string;
  type: VenueType;
  contact_name: string;
  contact_email: string;
  contact_phone: string | null;
  instagram_link: string | null;
  website: string | null;
  monthly_budget_cents: number | null;
  visit_rate_cents: number;
  active: boolean;
  approved: boolean;
  /** Why a manager took it down; null unless rejected. */
  rejection_reason: string | null;
  /** The business has its own account and portal. */
  has_account: boolean;
  created_at: string;
  /** The team member who brought this partner in and looks after it. */
  account_manager: string | null;
  account_manager_name: string | null;
  impressions: number;
  saves: number;
  visits: number;
  review_count: number;
  average_rating: number;
  month_visits: number;
  /** Visits this month x rate, never more than the monthly budget. */
  month_billed_cents: number;
  total_billed_cents: number;
};

export type AdminPartnerInput = {
  business_name: string;
  address: string;
  type: VenueType;
  contact_name: string;
  contact_email: string;
  contact_phone?: string | null;
  instagram_link: string | null;
  website: string | null;
  monthly_budget_cents: number | null;
  /** Managers, or the worker who signed the venue up. */
  visit_rate_cents?: number;
  /** Managers only; the server refuses these from workers. */
  approved?: boolean;
  rejection_reason?: string | null;
  account_manager?: string | null;
};

export type PartnerStatus = 'live' | 'pending' | 'rejected' | 'paused';

export function partnerStatus(p: Pick<AdminPartner, 'approved' | 'active' | 'rejection_reason'>): PartnerStatus {
  if (!p.approved) return p.rejection_reason ? 'rejected' : 'pending';
  return p.active ? 'live' : 'paused';
}

/** One team member's venues and commission (the sales team). */
export type SalesSummary = {
  /** Venues submitted (that they manage). */
  clients: number;
  live: number;
  pending: number;
  rejected: number;
  /** Times their venues were shown (appearances). */
  impressions: number;
  visits: number;
  month_billed_cents: number;
  total_billed_cents: number;
  commission_percent: number;
  month_commission_cents: number;
  total_commission_cents: number;
  paid_cents: number;
  unpaid_cents: number;
};

const toSales = (s: Partial<Record<keyof SalesSummary, unknown>> | null | undefined): SalesSummary => {
  const n = (k: keyof SalesSummary) => Number(s?.[k] ?? 0);
  const total = n('total_commission_cents');
  return {
    clients: n('clients'),
    live: n('live'),
    pending: n('pending'),
    rejected: n('rejected'),
    impressions: n('impressions'),
    visits: n('visits'),
    month_billed_cents: n('month_billed_cents'),
    total_billed_cents: n('total_billed_cents'),
    commission_percent: n('commission_percent'),
    month_commission_cents: n('month_commission_cents'),
    total_commission_cents: total,
    paid_cents: n('paid_cents'),
    // Before the workers migration there's no record of payouts: all of it is owed.
    unpaid_cents: s?.unpaid_cents == null ? total : n('unpaid_cents'),
  };
};

/** The signed-in staff member's own clients and commission. */
export async function fetchMySales(): Promise<SalesSummary> {
  const { data, error } = await supabase.rpc('my_sales_summary');
  if (error) throw error;
  return toSales(data as Record<string, unknown>);
}

/** Admins: a team member's commission, as a percentage of what their clients are billed. */
export async function setCommission(userId: string, percent: number): Promise<void> {
  const { error } = await supabase.rpc('admin_set_commission', { p_user: userId, p_percent: percent });
  if (error) throw new Error(error.message);
}

export type TeamMember = {
  id: string;
  display_name: string | null;
  username: string | null;
  email: string;
  role: AppRole;
  sales: SalesSummary;
};

export type AiUsageSummary = {
  totals: { calls: number; tokens: number; cost_usd: number; users: number };
  by_purpose: { purpose: string; model: string; calls: number; tokens: number; cost_usd: number }[];
};

/** Admin only: AI call totals for the last N days (ai_usage). Estimates; check against OpenRouter. */
export async function fetchAiUsageSummary(days = 30): Promise<AiUsageSummary> {
  const { data, error } = await supabase.rpc('admin_ai_usage_summary', { p_days: days });
  if (error) throw error;
  const summary = (data ?? {}) as Partial<AiUsageSummary>;
  return {
    totals: { calls: 0, tokens: 0, cost_usd: 0, users: 0, ...summary.totals },
    by_purpose: summary.by_purpose ?? [],
  };
}

export async function fetchAdminPartners(): Promise<AdminPartner[]> {
  const { data, error } = await supabase.rpc('admin_partner_overview');
  if (error) throw error;
  return ((data ?? []) as AdminPartner[]).map((p) => ({
    ...p,
    contact_phone: p.contact_phone ?? null,
    rejection_reason: p.rejection_reason ?? null,
    impressions: Number(p.impressions),
    saves: Number(p.saves),
    visits: Number(p.visits),
    review_count: Number(p.review_count ?? 0),
    average_rating: Number(p.average_rating ?? 0),
    month_visits: Number(p.month_visits),
    month_billed_cents: Number(p.month_billed_cents),
    total_billed_cents: Number(p.total_billed_cents),
  }));
}

/**
 * Until the sales-team and workers migrations are applied, these columns
 * don't exist; drop them and try again rather than failing the whole save.
 */
const NEW_COLUMNS = ['account_manager', 'contact_phone', 'rejection_reason'] as const;
const missingColumn = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === 'PGRST204' || e.code === '42703') && NEW_COLUMNS.some((c) => (e.message ?? '').includes(c));
const withoutNewColumns = <T extends object>(row: T) =>
  Object.fromEntries(Object.entries(row).filter(([k]) => !(NEW_COLUMNS as readonly string[]).includes(k)));

export async function adminCreatePartner(input: AdminPartnerInput): Promise<void> {
  let { error } = await supabase.from('venue_partners').insert({ ...input, owner_id: null });
  if (missingColumn(error)) {
    ({ error } = await supabase.from('venue_partners').insert({ ...withoutNewColumns(input), owner_id: null }));
  }
  if (error) throw error;
}

export async function adminUpdatePartner(
  id: string,
  updates: Partial<AdminPartnerInput> & { active?: boolean },
): Promise<void> {
  let { error } = await supabase.from('venue_partners').update(updates).eq('id', id);
  if (missingColumn(error)) {
    ({ error } = await supabase.from('venue_partners').update(withoutNewColumns(updates)).eq('id', id));
  }
  if (error) throw error;
}

/** The one rate every venue pays per review / visit, in cents. Only the super admin changes it. */
export async function fetchVisitRate(): Promise<number> {
  const { data, error } = await supabase.from('app_settings').select('value').eq('key', 'visit_rate_cents').maybeSingle();
  if (error) throw error;
  return Number((data as { value?: unknown } | null)?.value ?? 10);
}

/** Super admin: sets the rate for every venue at once. */
export async function setVisitRate(cents: number): Promise<void> {
  const { error } = await supabase.rpc('admin_set_visit_rate', { p_cents: cents });
  if (error) throw new Error(error.message);
}

/* ── Commission paid (super admins record; managers and the person see) ── */

export type Payout = {
  id: string;
  user_id: string;
  amount_cents: number;
  note: string | null;
  paid_at: string;
};

export async function fetchPayouts(): Promise<Payout[]> {
  const { data, error } = await supabase
    .from('commission_payouts')
    .select('id, user_id, amount_cents, note, paid_at')
    .order('paid_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as Payout[]).map((p) => ({ ...p, amount_cents: Number(p.amount_cents) }));
}

export async function recordPayout(userId: string, amountCents: number, note?: string): Promise<void> {
  const { error } = await supabase.rpc('admin_record_payout', { p_user: userId, p_amount_cents: amountCents, p_note: note ?? null });
  if (error) throw new Error(error.message);
}

export async function deletePayout(id: string): Promise<void> {
  const { error } = await supabase.from('commission_payouts').delete().eq('id', id);
  if (error) throw error;
}

export async function adminDeletePartner(id: string): Promise<void> {
  const { error } = await supabase.from('venue_partners').delete().eq('id', id);
  if (error) throw error;
}

export async function fetchTeam(): Promise<TeamMember[]> {
  const { data, error } = await supabase.rpc('admin_team');
  if (error) throw error;
  return ((data ?? []) as (TeamMember & { sales?: Record<string, unknown> })[]).map((m) => ({ ...m, sales: toSales(m.sales) }));
}

/** Gives the account with this email a role; 'user' takes access away. */
/** Gives someone a role by their sign-in email, and tells them about it. */
export async function setTeamRole(email: string, role: AppRole): Promise<void> {
  const { data, error } = await supabase.rpc('admin_set_role', { p_email: email, p_role: role });
  if (error) throw new Error(error.message);
  const userId = (data as { id?: string } | null)?.id;
  if (!userId || role === 'user') return;
  const label = ROLE_LABELS[role];
  await sendPushNotification({
    userId,
    type: 'team_role',
    title: `You're now a ${label.toLowerCase()} on The Unsaved`,
    body: role === 'staff'
      ? 'Open Admin in Settings to submit sponsored venues and track your commission.'
      : 'Open Admin in Settings to manage sponsored venues.',
    data: { url: '/admin', role },
  });
}

export type VenueEventType = 'impression' | 'saved' | 'visited';

export type VenueEvent = {
  id: string;
  venue_id: string;
  event_type: VenueEventType;
  plan_id: string | null;
  user_id: string | null;
  auth_uid: string | null;
  created_at: string;
};

export type VenueMilestone = {
  id: string;
  venue_id: string;
  milestone_type: 'visits' | 'impressions' | 'saves';
  threshold: number;
  reached_at: string;
  notified: boolean;
  created_at: string;
};

export type VenueRatingSummary = {
  venue_id: string;
  rating_count: number;
  average_rating: number;
};

export async function fetchVenuePartner(): Promise<VenuePartner | null> {
  const session = await mySession();
  if (!session) return null;
  const { data, error } = await supabase
    .from('venue_partners')
    .select('*')
    .eq('owner_id', session.user.id)
    .maybeSingle();
  if (error) throw error;
  return data as VenuePartner | null;
}

export async function createVenuePartner(
  partner: Omit<VenuePartner, 'id' | 'owner_id' | 'created_at' | 'approved' | 'active' | 'visit_rate_cents' | 'stripe_customer_id' | 'lat' | 'lon'> & {
    visit_rate_cents?: number;
    lat?: number | null;
    lon?: number | null;
  }
): Promise<VenuePartner> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');
  const { data, error } = await supabase
    .from('venue_partners')
    .insert({
      owner_id: session.user.id,
      business_name: partner.business_name,
      address: partner.address,
      type: partner.type,
      instagram_link: partner.instagram_link ?? null,
      website: partner.website ?? null,
      contact_name: partner.contact_name,
      contact_email: partner.contact_email,
      monthly_budget_cents: partner.monthly_budget_cents ?? null,
      visit_rate_cents: partner.visit_rate_cents ?? 50,
      lat: partner.lat ?? null,
      lon: partner.lon ?? null,
    })
    .select()
    .single();
  if (error) throw error;
  await supabase.from('profiles').update({ is_venue_partner: true }).eq('id', session.user.id);
  return data as VenuePartner;
}

export async function updateVenuePartner(
  id: string,
  updates: Partial<Pick<VenuePartner, 'business_name' | 'address' | 'type' | 'instagram_link' | 'website' | 'contact_name' | 'contact_email' | 'monthly_budget_cents' | 'visit_rate_cents' | 'active' | 'lat' | 'lon'>>
): Promise<VenuePartner> {
  const { data, error } = await supabase
    .from('venue_partners')
    .update(updates)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data as VenuePartner;
}

export async function fetchVenueEvents(venueId: string): Promise<VenueEvent[]> {
  const { data, error } = await supabase
    .from('venue_events')
    .select('*')
    .eq('venue_id', venueId)
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data ?? []) as VenueEvent[];
}

export async function recordVenueEvent(
  venueId: string,
  eventType: VenueEventType,
  planId?: string | null
): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  const { error } = await supabase
    .from('venue_events')
    .insert({
      venue_id: venueId,
      event_type: eventType,
      plan_id: planId ?? null,
      auth_uid: session?.user.id ?? null,
      user_id: session?.user.id ?? null,
    });
  if (error) throw error;
}

export async function fetchVenueMilestones(venueId: string): Promise<VenueMilestone[]> {
  const { data, error } = await supabase
    .from('venue_milestones')
    .select('*')
    .eq('venue_id', venueId)
    .order('threshold', { ascending: true });
  if (error) throw error;
  return (data ?? []) as VenueMilestone[];
}

export type VenueEventStats = {
  impressions: number;
  saves: number;
  visits: number;
  thisMonthVisits: number;
  thisMonthSpendCents: number;
};

export async function fetchVenueEventStats(venueId: string, visitRateCents: number): Promise<VenueEventStats> {
  // Aggregated server-side. The old client-side version summed at most 500
  // fetched rows, so any busy venue under-reported — and spend was computed
  // in the browser from that truncated set.
  void visitRateCents;
  const { data, error } = await supabase.rpc('get_venue_event_stats', { p_venue_id: venueId });
  if (error) throw error;
  const d = (data ?? {}) as Partial<VenueEventStats>;
  return {
    impressions: d.impressions ?? 0,
    saves: d.saves ?? 0,
    visits: d.visits ?? 0,
    thisMonthVisits: d.thisMonthVisits ?? 0,
    thisMonthSpendCents: d.thisMonthSpendCents ?? 0,
  };
}

/* ── Venue Ratings (public community) ── */

export async function fetchVenueRatingSummary(venueId: string): Promise<VenueRatingSummary | null> {
  const { data, error } = await supabase
    .from('venue_rating_summary')
    .select('*')
    .eq('venue_id', venueId)
    .maybeSingle();
  if (error) throw error;
  return data as VenueRatingSummary | null;
}

export async function fetchVenueRatingSummaries(venueIds: string[]): Promise<Record<string, VenueRatingSummary>> {
  if (venueIds.length === 0) return {};
  const { data, error } = await supabase
    .from('venue_rating_summary')
    .select('*')
    .in('venue_id', venueIds);
  if (error) throw error;
  const map: Record<string, VenueRatingSummary> = {};
  for (const row of (data ?? []) as VenueRatingSummary[]) {
    map[row.venue_id] = row;
  }
  return map;
}

export async function fetchUserVenueRating(venueId: string): Promise<number | null> {
  const session = await mySession();
  if (!session) return null;
  const { data, error } = await supabase
    .from('venue_ratings')
    .select('rating')
    .eq('venue_id', venueId)
    .eq('user_id', session.user.id)
    .maybeSingle();
  if (error) throw error;
  return (data as { rating: number } | null)?.rating ?? null;
}

export async function upsertVenueRating(venueId: string, rating: number): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');
  const { error } = await supabase
    .from('venue_ratings')
    .upsert({
      venue_id: venueId,
      user_id: session.user.id,
      rating,
      updated_at: new Date().toISOString(),
    });
  if (error) throw error;
}

/* ── Sponsored venues, their reviews, and credits ── */

/** A live venue partner as everyone sees it: no contact details. */
export type SponsoredVenue = {
  id: string;
  business_name: string;
  address: string;
  type: VenueType;
  instagram_link: string | null;
  website: string | null;
  lat: number | null;
  lon: number | null;
  review_count: number;
  average_rating: number;
  reviewed_by_me: boolean;
  /** False for a venue you own or manage. */
  can_review: boolean;
};

export async function fetchSponsoredVenues(): Promise<SponsoredVenue[]> {
  const { data, error } = await supabase.rpc('sponsored_venues');
  if (error) throw error;
  return ((data ?? []) as SponsoredVenue[]).map((v) => ({
    ...v,
    review_count: Number(v.review_count),
    average_rating: Number(v.average_rating),
  }));
}

/** Views and saves of sponsored venues, for the venue's numbers. Best effort. */
export async function recordSponsoredEvents(venueIds: string[], type: 'impression' | 'saved', planId?: string | null): Promise<void> {
  if (venueIds.length === 0) return;
  try {
    await supabase.rpc('record_venue_events', { p_venue_ids: venueIds, p_type: type, p_plan: planId ?? null });
  } catch { /* the numbers can miss one; the page shouldn't fail */ }
}

export type VenueReview = {
  id: string;
  rating: number;
  body: string;
  created_at: string;
  updated_at: string;
  name: string;
  username: string | null;
  mine: boolean;
};

export async function fetchVenueReviews(venueId: string): Promise<VenueReview[]> {
  const { data, error } = await supabase.rpc('venue_reviews_for', { p_venue_id: venueId });
  if (error) throw error;
  return (data ?? []) as VenueReview[];
}

/** Posts or edits your review of a venue. A first review earns a credit (server side). */
export async function saveVenueReview(venueId: string, rating: number, body: string, existingId?: string): Promise<void> {
  const { error } = existingId
    ? await supabase.from('venue_reviews').update({ rating, body }).eq('id', existingId)
    : await supabase.from('venue_reviews').insert({ venue_id: venueId, rating, body });
  if (error) {
    if (error.code === '23505') throw new Error("You've already reviewed this venue.");
    if (/row-level security/.test(error.message)) throw new Error("You can't review this venue.");
    if (/reviews a day/.test(error.message)) throw new Error(error.message);
    if (/body_check|char_length/.test(error.message)) throw new Error('Write at least 10 characters.');
    throw error;
  }
}

export async function deleteVenueReview(id: string): Promise<void> {
  const { error } = await supabase.from('venue_reviews').delete().eq('id', id);
  if (error) throw error;
}

/** Credits: earned by reviewing sponsored venues, spent on extra AI uses. Never expire. */
export async function fetchMyCredits(): Promise<number> {
  const { data, error } = await supabase.rpc('my_credits');
  if (error) throw error;
  return Number(data ?? 0);
}

/* ── Subscription helpers ── */

export const SUBSCRIPTION_PLANS = {
  free: { label: 'Free', priceCents: 0, maxPlans: 1, maxStopsPerPlan: 6, ads: true },
  premium_monthly: { label: 'Premium', priceCents: 299, maxPlans: Infinity, maxStopsPerPlan: 6, ads: false },
  premium_yearly: { label: 'Premium Yearly', priceCents: 2499, maxPlans: Infinity, maxStopsPerPlan: 6, ads: false },
  lifetime: { label: 'Lifetime', priceCents: 3999, maxPlans: Infinity, maxStopsPerPlan: 6, ads: false },
} as const;

/** Premium features (trips) are open on any paid tier, and to everyone while testing is unlocked. */
export function hasPremium(tier: SubscriptionTier, premiumUnlocked: boolean): boolean {
  return premiumUnlocked || tier !== 'free';
}

export function getPlanLimits(tier: SubscriptionTier) {
  return SUBSCRIPTION_PLANS[tier] ?? SUBSCRIPTION_PLANS.free;
}

/**
 * The app's switches (app_settings), read together in one request instead of one each.
 *
 * What the planner may do rarely changes, so an answer is reused for a few minutes and asked again when the app is
 * reopened. Whether Premium is open to everyone is never answered from a kept copy: `fresh` asks each time, and the
 * database checks it for itself anyway.
 */
const SETTINGS = ['premium_unlocked', 'planner_six_stops', 'planner_days', 'planner_event_timing'] as const;
type SettingKey = typeof SETTINGS[number];
const SETTINGS_KEPT_MS = 5 * 60_000;
let settings: { at: number; on: Set<string> } | null = null;
/** Forgets them: the app was reopened. */
export const forgetSettings = () => { settings = null; };
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') forgetSettings(); });

async function settingOn(key: SettingKey, fresh = false): Promise<boolean> {
  if (!fresh && settings && Date.now() - settings.at < SETTINGS_KEPT_MS) return settings.on.has(key);
  const { data, error } = await supabase.from('app_settings').select('key, value').in('key', [...SETTINGS]);
  if (error || !data?.length) return false;
  const on = new Set((data as { key: string; value: unknown }[]).filter((row) => row.value === true).map((row) => row.key));
  settings = { at: Date.now(), on };
  return on.has(key);
}

/** Read-only capability published by the forward six-stop migration. */
export const fetchPlannerSixStopSupport = () => settingOn('planner_six_stops');
/** Plans over several days (founder, 17 Dec). Off on a database without them yet. */
export const fetchPlannerDaysSupport = () => settingOn('planner_days');
export const fetchPlannerTimingSupport = () => settingOn('planner_event_timing');

/**
 * Open testing: while app_settings.premium_unlocked is on, everyone gets
 * Premium limits without paying. The database enforces the same switch;
 * this only keeps the app's own checks and prompts in step with it.
 */
export const fetchPremiumUnlocked = () => settingOn('premium_unlocked', true);

/** The tier whose limits apply to this account right now. */
async function limitsTier(ownerId: string): Promise<SubscriptionTier> {
  const [unlocked, { data }] = await Promise.all([
    fetchPremiumUnlocked(),
    supabase.from('profiles').select('subscription_tier').eq('id', ownerId).maybeSingle(),
  ]);
  if (unlocked) return 'premium_monthly';
  return (data?.subscription_tier ?? 'free') as SubscriptionTier;
}

/** How many more active (today or later, not canceled) plans this account can start. */
export async function remainingActivePlanSlots(): Promise<number> {
  const ownerId = await getAuthUserId();
  if (!ownerId) return Infinity;
  const max = getPlanLimits(await limitsTier(ownerId)).maxPlans;
  if (!Number.isFinite(max)) return Infinity;
  const today = new Date().toLocaleDateString('en-CA');
  const { count, error } = await supabase
    .from('plans')
    .select('id', { count: 'exact', head: true })
    .eq('owner_id', ownerId)
    .eq('canceled', false)
    .gte('date', today);
  if (error) throw error;
  return Math.max(0, max - (count ?? 0));
}

/**
 * Billing runs through Stripe, rendered inside the app: checkout is Stripe's
 * embedded form, and plan changes go through the stripe-billing function.
 * The tier itself only changes when stripe-webhook hears back from Stripe.
 */
async function callBilling<T>(fn: 'stripe-checkout' | 'stripe-billing', body: unknown): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Please sign in first.');
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${fn}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({})) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Billing is unavailable (${res.status})`);
  return data;
}

/** Client secret for the in-app (custom UI) checkout form. */
export async function startCheckout(tier: Exclude<SubscriptionTier, 'free'>): Promise<string> {
  const { clientSecret } = await callBilling<{ clientSecret: string }>('stripe-checkout', { tier, ui: 'custom' });
  return clientSecret;
}

export type BillingSummary = {
  subscription: {
    tier: SubscriptionTier | null;
    status: string;
    cancelAtPeriodEnd: boolean;
    currentPeriodEnd: string;
    amount: number | null;
    currency: string;
    interval: string | null;
  } | null;
  card: { brand: string; last4: string; expMonth: number; expYear: number } | null;
  invoices: {
    id: string;
    date: string;
    amount: number;
    currency: string;
    status: string | null;
    description: string;
    pdf: string | null;
  }[];
};

export function fetchBilling(): Promise<BillingSummary> {
  return callBilling('stripe-billing', { action: 'summary' });
}

export function setCancelAtPeriodEnd(cancel: boolean): Promise<BillingSummary> {
  return callBilling('stripe-billing', { action: cancel ? 'cancel' : 'resume' });
}

export function switchSubscriptionPlan(tier: 'premium_monthly' | 'premium_yearly'): Promise<BillingSummary> {
  return callBilling('stripe-billing', { action: 'switch', tier });
}

/** Client secret for the in-app card form (a Stripe SetupIntent). */
export async function startCardUpdate(): Promise<string> {
  const { clientSecret } = await callBilling<{ clientSecret: string }>('stripe-billing', { action: 'card-setup' });
  return clientSecret;
}

export function saveCard(setupIntentId: string): Promise<BillingSummary> {
  return callBilling('stripe-billing', { action: 'card-save', setupIntentId });
}

/**
 * "Is this address correct?" for a venue Google has not confirmed: whether it is confirmed (Yes leads No by ten,
 * counted per place in the database) and my own answer. No totals: the page does not show a count.
 */
export type AddressCheck = { my_answer: boolean | null; confirmed: boolean };

/** Works signed in or out (get_address_check). Null when there's no such venue. */
export async function fetchAddressCheck(venueId: string): Promise<AddressCheck | null> {
  if (!/^[0-9a-f-]{36}$/i.test(venueId)) return null;
  const { data, error } = await supabase.rpc('get_address_check', { p_venue: venueId });
  if (error) throw error;
  return ((data as AddressCheck[] | null)?.[0]) ?? null;
}

/** Why an answer was refused, in words the person can read. */
export const ADDRESS_CHECK_REFUSALS: Record<string, string> = {
  account_too_new: 'New accounts can answer after their first day.',
  already_confirmed: 'Google Maps has already confirmed this address.',
  sign_in_required: 'Log in to answer.',
};

/** Signed in only (answer_address_check). Answering again changes the earlier answer. */
export async function answerAddressCheck(venueId: string, correct: boolean): Promise<AddressCheck> {
  const { data, error } = await supabase.rpc('answer_address_check', { p_venue: venueId, p_correct: correct });
  if (error) {
    const refusal = Object.keys(ADDRESS_CHECK_REFUSALS).find((key) => error.message?.includes(key));
    throw new Error(refusal ? ADDRESS_CHECK_REFUSALS[refusal] : 'Could not send your answer. Try again.');
  }
  const row = (data as AddressCheck[] | null)?.[0];
  if (!row) throw new Error('Could not send your answer. Try again.');
  return row;
}
