import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useTheme } from 'next-themes';
import { Bell, Building2, ChevronRight, HelpCircle, Crown, Eye, FileText, KeyRound, LayoutGrid, Link2, ListChecks, LogOut, MapPin, MessageCircleQuestion, Palette, Share2, Shield, ShieldCheck, UserRound } from 'lucide-react';
import { ActivitySharing } from '../components/ActivitySharing';
import { AppGuide } from '../components/AppGuide';
import { ChecklistSetting } from '../components/ChecklistSetting';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FullPage } from '../components/FullPage';
import { LegalPage } from '../components/LegalPage';
import { LookPicker } from '../components/LookPicker';
import { AdvancedSettings } from '../components/MdSettingsPanel';
import { MdSettingsSearch } from '../components/MdSettingsSearch';
import { NotificationSwitches } from '../components/NotificationSwitches';
import { PageHead } from '../components/PageHead';
import { ProfilePicture } from '../components/ProfileButton';
import { SettingsGroup, SettingsRow } from '../components/SettingsRows';
import { ShareIntoApp } from '../components/ShareIntoApp';
import { ThemeSwitch, useLook } from '../components/ThemeProvider';
import { useAuth } from '../context/AuthContext';
import { checkActivitySharing, useActivitySharing } from '../lib/activitySharing';
import { appVersionLabel } from '../lib/appVersion';
import { useChecklistOn } from '../lib/eventChecklist';
import type { GuidePage } from '../lib/guide';
import { CONTACT_EMAIL } from '../lib/legal';
import { fixedMode } from '../lib/looks';
import { THEMES_ENABLED } from '../lib/features';
import { isOn, useMdSettings } from '../lib/mdSettings';
import { fetchNotificationSettings } from '../lib/notificationSettings';
import { permissionWords, useLocationState, useNotificationState, type PermissionNow } from '../lib/permissionState';
import { stagingSupabase } from '../lib/publicRecommendation.js';
import { navigate } from '../lib/router';
import { fetchMyCredits, isTeam, signOut, subscribeToPush, SUBSCRIPTION_PLANS } from '../lib/supabase';
import { EditProfile } from './settings/EditProfile';
import { LoginSecurity } from './settings/LoginSecurity';

type Page = 'profile' | 'security' | 'appearance' | 'notifications' | 'friends' | 'links' | 'location' | 'guide' | 'share' | 'help' | 'terms' | 'privacy' | 'subscription' | 'checklist';
const p = 'mt-3 text-body text-muted-foreground';

/**
 * Settings (founder, 28 Dec 2026): a short first page, the profile and then small groups. Each row says how it stands now and opens
 * a page of its own with the same name. No fold-outs and no box inside a box.
 */
export function SettingsPage({ onBack, onEditHome, onOpenPage }: { onBack: () => void; onEditHome: () => void; onOpenPage: (page: GuidePage) => void }) {
  const { session, displayName, username, subscriptionTier, premiumUnlocked, profileLoaded, isVenuePartner, role } = useAuth(), userId = session?.user.id;
  const [page, setPage] = useState<Page | null>(null), close = () => setPage(null), native = Capacitor.isNativePlatform();
  const { look } = useLook(), { theme } = useTheme(), { sharing } = useActivitySharing(), checklist = useChecklistOn(), location = useLocationState();
  // MD's Settings, tracker 23.
  const { settings: mdSettings } = useMdSettings(userId), list = useRef<HTMLDivElement>(null);
  const [mdGoTo, setMdGoTo] = useState<string | null>(null), mdWent = useCallback(() => setMdGoTo(null), []);
  const [pushOn, setPushOn] = useState<boolean | null>(null);
  // Null until loaded, or if credits aren't available yet: they stay hidden.
  const [credits, setCredits] = useState<number | null>(null);
  const hideBilling = import.meta.env.VITE_SUPABASE_URL === stagingSupabase && (!profileLoaded || premiumUnlocked);
  useEffect(() => { fetchMyCredits().then(setCredits, () => setCredits(null)); }, []);
  // Read again after its page, where it may have been switched.
  const onNotifications = page === 'notifications';
  useEffect(() => {
    if (!userId || onNotifications) return;
    let live = true;
    void checkActivitySharing(userId);
    fetchNotificationSettings(userId).then((now) => { if (live) setPushOn(now.push_on); }, () => {});
    return () => { live = false; };
  }, [userId, onNotifications]);
  // Signing out asks first: it is easy to hit by mistake at the end of a page.
  const [leaving, setLeaving] = useState(false);
  const plan = premiumUnlocked && subscriptionTier === 'free' ? 'Premium (free while testing)' : SUBSCRIPTION_PLANS[subscriptionTier].label;
  // One look in light and dark, so it has no name to show (founder, 30 Dec 2026).
  const mode = fixedMode(look) ? '' : theme === 'light' ? 'Light' : theme === 'dark' ? 'Dark' : 'Automatic';
  const appearance = THEMES_ENABLED ? [look.name, mode.toLowerCase()].filter(Boolean).join(', ') : mode;

  return <div className="ux-page ux-narrow">
    <PageHead title="Settings" onBack={onBack} />
    <div ref={list}>
      <button type="button" onClick={() => setPage('profile')} aria-label="Edit profile" className="mt-3 flex min-h-20 w-full items-center gap-4 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ProfilePicture className="size-16 text-title" />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]"><span className="look-heading block text-heading">{displayName?.trim() || 'Your profile'}</span>{username && <span className="block text-small text-muted-foreground">@{username}</span>}</span>
        <ChevronRight size={18} className="shrink-0 text-muted-foreground" aria-hidden />
      </button>
      {isOn(mdSettings, 'settingsSearch') && <div className="mt-4"><MdSettingsSearch page={list} onMd={setMdGoTo} /></div>}
      <SettingsGroup title="Account">
        <SettingsRow icon={UserRound} name="Edit profile" onClick={() => setPage('profile')} />
        <SettingsRow icon={KeyRound} name="Login and security" onClick={() => setPage('security')} />
      </SettingsGroup>
      <SettingsGroup title="Your app">
        <SettingsRow icon={Palette} name="Appearance" value={appearance} onClick={() => setPage('appearance')} />
        <SettingsRow icon={LayoutGrid} name="Edit Home" onClick={onEditHome} />
        <SettingsRow icon={Bell} name="Notifications" value={pushOn === null ? '' : pushOn ? 'On' : 'Off'} onClick={() => setPage('notifications')} />
      </SettingsGroup>
      <SettingsGroup title="Privacy">
        <SettingsRow icon={Eye} name="What friends see" value={sharing === undefined ? '' : sharing === false ? 'Posts only' : 'Saves, visits'} onClick={() => setPage('friends')} />
        <SettingsRow icon={Link2} name="Shared links" onClick={() => setPage('links')} />
        <SettingsRow icon={MapPin} name="Location" value={permissionWords(location)} onClick={() => setPage('location')} />
      </SettingsGroup>
      <SettingsGroup title="Help">
        <SettingsRow icon={HelpCircle} name="How the app works" onClick={() => setPage('guide')} />
        <SettingsRow icon={Share2} name="Share posts into the app" onClick={() => setPage('share')} />
        <SettingsRow icon={MessageCircleQuestion} name="Help and feedback" onClick={() => setPage('help')} />
        <SettingsRow icon={FileText} name="Terms of use" onClick={() => setPage('terms')} />
        <SettingsRow icon={Shield} name="Privacy policy" onClick={() => setPage('privacy')} />
      </SettingsGroup>
      <SettingsGroup title="More">
        {!hideBilling && <SettingsRow icon={Crown} name="Subscription and credits" value={plan} onClick={() => setPage('subscription')} />}
        <SettingsRow icon={Building2} name={isVenuePartner ? 'Venue dashboard' : 'Become a venue partner'} onClick={() => navigate('/venue-portal')} />
        <SettingsRow icon={ListChecks} name="Event checklist" value={checklist ? 'On' : 'Off'} onClick={() => setPage('checklist')} />
        {isTeam(role) && <SettingsRow icon={ShieldCheck} name="Admin" onClick={() => navigate('/admin')} />}
      </SettingsGroup>
      <AdvancedSettings goTo={mdGoTo} onWent={mdWent} />
      <button type="button" className="btn-outline mt-8 w-full" onClick={() => setLeaving(true)}><LogOut size={18} aria-hidden />Sign out</button>
      <p className="mt-4 text-center text-small tabular-nums text-muted-foreground">{appVersionLabel()}</p>
    </div>

    <ConfirmDialog open={leaving} onOpenChange={setLeaving} title="Sign out?" body="Only on this device. You need your email and password, or Google, to sign back in." confirm="Sign out" onConfirm={signOut} />
    {page === 'profile' && <EditProfile onBack={close} />}
    {page === 'security' && <LoginSecurity onBack={close} />}
    {page === 'appearance' && <FullPage title="Appearance" onBack={close}><div className="mt-4 space-y-4">{THEMES_ENABLED && <LookPicker />}<ThemeSwitch /></div></FullPage>}
    {page === 'notifications' && userId && <FullPage title="Notifications" onBack={close}><div className="mt-4"><NotificationSwitches userId={userId} />{!native && <BrowserNotifications />}</div></FullPage>}
    {page === 'friends' && userId && <FullPage title="What friends see" onBack={close}><div className="mt-4"><ActivitySharing userId={userId} /></div>
      <h3 className="text-heading">Always</h3><p className={p}>Only friends you accepted can see any of this. They can see albums and posts you share with them, with their photos, likes and comments.</p>
      <h3 className="mt-6 text-heading">Never</h3><p className={p}>Your notes and the links you saved. Discover never says who saved a place.</p></FullPage>}
    {page === 'links' && <FullPage title="Shared links" onBack={close}>
      <h3 className="mt-4 text-heading">Events</h3><p className={p}>Anyone with an event’s link can see its details and who is coming, and can answer. They can’t change the event. Make it private on its own page, and only people you invite, or give the password to, can open it.</p>
      <h3 className="mt-6 text-heading">Places</h3><p className={p}>A link to a place shows its name, address and photo. It never shows your notes or rating.</p>
      <h3 className="mt-6 text-heading">Collections</h3><p className={p}>Everyone in a shared collection can see the places in it and add their own.</p>
      <p className="mt-6 text-small text-muted-foreground">A link keeps working until you delete what it opens.</p></FullPage>}
    {page === 'location' && <FullPage title="Location" onBack={close}><LocationPage now={location} native={native} /></FullPage>}
    {page === 'guide' && <AppGuide onBack={close} onOpenPage={onOpenPage} />}
    {page === 'share' && <FullPage title="Share posts into the app" onBack={close}><div className="mt-4"><ShareIntoApp /></div></FullPage>}
    {page === 'help' && <FullPage title="Help and feedback" onBack={close}>
      <h3 className="mt-4 text-heading">Something doesn’t load</h3><p className={p}>Check your connection, then pull the page down to load it again. What you typed is kept on this phone.</p>
      <h3 className="mt-6 text-heading">AI Save can’t find a place</h3><p className={p}>Some posts don’t name the place, or can’t be opened. Take a screenshot where the name shows and use that, or search for the place by name.</p>
      <h3 className="mt-6 text-heading">A place is wrong</h3><p className={p}>In Discover, tap the three dots on its photo, then Something’s wrong here.</p>
      <h3 className="mt-6 text-heading">Tell us what you think</h3><p className={p}>Write to <mark className="rounded-sm bg-warning-soft px-1 text-foreground">{CONTACT_EMAIL}</mark> and say which version you have: {appVersionLabel()}.</p></FullPage>}
    {(page === 'terms' || page === 'privacy') && <LegalPage id={page} onBack={close} />}
    {page === 'subscription' && <FullPage title="Subscription and credits" onBack={close}>
      <h3 className="mt-4 text-heading">{plan}</h3><p className={p}>Your plan now.</p>
      <button type="button" className="btn-primary mt-4 w-full" onClick={() => navigate('/subscription')}>Manage subscription</button>
      {credits !== null && <><h3 className="mt-8 text-heading">{credits} {credits === 1 ? 'credit' : 'credits'}</h3><p className={p}>Review a sponsored venue to earn 1 credit. When today’s free AI uses are gone, a credit gives you one more. Credits never expire.</p></>}</FullPage>}
    {page === 'checklist' && <FullPage title="Event checklist" onBack={close}><div className="mt-4"><ChecklistSetting /></div></FullPage>}
  </div>;
}

/** The website's own permission, in words, with a way to ask for it. */
function BrowserNotifications() {
  const [now, refresh] = useNotificationState(), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const words: Record<PermissionNow, string> = { on: 'This browser is allowed to show them.', blocked: 'This browser is blocking them. Open its settings for this website and allow notifications.', ask: 'This browser has not been asked yet, so nothing shows here.', unknown: 'This browser can’t show them. On an iPhone, add The Unsaved to your Home Screen first.' };
  const ask = async () => { setBusy(true); setFailed(false); try { await subscribeToPush(); } catch { setFailed(true); } refresh(); setBusy(false); };
  return <section aria-label="In this browser" className="mt-6"><h3 className="text-heading">In this browser</h3><p className="mt-2 text-body text-muted-foreground">{words[now]}</p>
    {now === 'ask' && <button type="button" className="btn-ai-soft mt-3 w-full" disabled={busy} onClick={() => void ask()}>Allow notifications</button>}
    {failed && <p role="alert" className="mt-2 text-small text-destructive-text">That didn’t work. Try again.</p>}</section>;
}

function LocationPage({ now, native }: { now: PermissionNow | null; native: boolean }) {
  const words: Record<PermissionNow, string> = {
    on: 'The Unsaved can see where you are while it is open.', ask: 'You have not been asked yet. The app asks when you tap My location.',
    blocked: native ? 'Your phone is blocking it. Open your phone’s Settings, then Apps, The Unsaved, Permissions, Location, to allow it.' : 'Your browser is blocking it. Open its settings for this website to allow it.',
    unknown: 'Your phone or browser looks after this in its own settings.',
  };
  return <><h3 className="mt-4 text-heading">{permissionWords(now) || 'Location'}</h3><p className={p}>{words[now ?? 'unknown']}</p>
    <h3 className="mt-6 text-heading">What it is for</h3><p className={p}>To show places near you. You can always type a suburb instead. We don’t follow where you go, and nothing is read while the app is closed.</p></>;
}
