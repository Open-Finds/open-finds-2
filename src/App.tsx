import { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { fetchPagesQuietly, lazyPage } from './lib/lazyPage';
import { useRouter, navigate } from './lib/router';
import { useBackHandler, useLastBack } from './lib/back';
import { listenForSwipeBack } from './lib/swipeBack';
import { AuthProvider, useAuth } from './context/AuthContext';
import { HomeDashboard } from './pages/HomeDashboard';
import { putInInbox, useAiSaveInbox, type AiSaveItem } from './lib/aiSaveInbox';
import { FRIENDS_FEED } from './lib/features';
import { FindShown, type DiscoverSide } from './components/DiscoverHead';
import type { SharedVenue } from './lib/aiSave';
import { YouHead, type YouSide } from './components/YouHead';
import { ActivityNotice } from './components/ActivityNotice';
import { MainNavigation, type AppView } from './components/MainNavigation';
import { PageHead } from './components/PageHead';
import type { QuickView } from './lib/quickFind';
import { sendPhotosTo } from './lib/waitingPhotos';
import { LeaveDialog } from './components/LeaveDialog';
import { SHARE_RECEIVED, takeSharedLink } from './lib/shareTarget';
import { nativeShare, type AndroidShare } from './lib/nativeShare';
import type { PlanVenues } from './components/PlanVenuesDialog';
import { MdUpdateGuide } from './components/MdUpdates';
import { unseenUpdates, type MdUpdate } from './lib/mdUpdates';
import { MdNewSettings } from './components/MdNewSettings';
import { isOn, menuPages, quickActions, takePendingShares, useMdSettings } from './lib/mdSettings';
import { MdAskCollection } from './components/MdAskCollection';
import { MdSideMenu } from './components/MdSideMenu';
import { MdQuickActions } from './components/MdQuickActions';
import { quickButtonFace } from './lib/quickButton';
import { pageFromAppLink } from './lib/openInApp';
import { Capacitor } from '@capacitor/core';
import { startPhonePush } from './lib/phonePush';
import { fetchNotificationSettings } from './lib/notificationSettings';
import { placePath, stagingSupabase } from './lib/publicRecommendation.js';
import { categoryOf, savedCandidate, venueKey, type PlannerMode, type PlannerVenue } from './lib/planner';
import { CreditPrompt } from './components/CreditPrompt';
import { fetchUnreadNotificationCount, subscribeToPush, isSigningUp, type ReadyPlan } from './lib/supabase';
import { NotificationBell } from './components/NotificationBell';
import { pendingVenueAction } from './lib/pendingVenue';
import { eventDay } from './components/EventCard';
import { NO_DATE } from './lib/noDate';
import { useUndoNote } from './lib/undoNote';
import { placeToRestore, rememberPlace } from './lib/lastPlace';
import { PageSkeleton } from './components/PageSkeleton';

/*
  Only Home and the menu come with the app itself, so it opens sooner. These are fetched quietly once Home is up, the
  likeliest first, or at once when someone gets there before that.
*/
const SimplePlanner = lazyPage(() => import('./pages/SimplePlanner').then((m) => m.SimplePlanner));
const EventsPage = lazyPage(() => import('./pages/Events').then((m) => m.EventsPage));
const ForYouPage = lazyPage(() => import('./pages/ForYou').then((m) => m.ForYouPage));
const AlbumsPage = lazyPage(() => import('./pages/Albums').then((m) => m.AlbumsPage));
const DashboardPage = lazyPage(() => import('./pages/Dashboard').then((m) => m.DashboardPage));
const VenuesPage = lazyPage(() => import('./pages/Venues').then((m) => m.VenuesPage));
const DiscoverPage = lazyPage(() => import('./pages/Discover').then((m) => m.DiscoverPage));
const AddWindow = lazyPage(() => import('./components/AddWindow').then((m) => m.AddWindow));
const AiSaveDialog = lazyPage(() => import('./components/AiSaveDialog').then((m) => m.AiSaveDialog));
const QuickFind = lazyPage(() => import('./components/QuickFind').then((m) => m.QuickFind));
const SettingsPage = lazyPage(() => import('./pages/Settings').then((m) => m.SettingsPage));
const NotificationsPage = lazyPage(() => import('./pages/Notifications').then((m) => m.NotificationsPage));
const VenuePage = lazyPage(() => import('./pages/VenuePage').then((m) => m.VenuePage));
/** Rarely opened, or the way in: only when needed. */
const rarely = { quietly: false };
const LegalPage = lazyPage(() => import('./components/LegalPage').then((m) => m.LegalPage), rarely);
const LoginPage = lazyPage(() => import('./pages/Login').then((m) => m.LoginPage), rarely);
const FriendsPage = lazyPage(() => import('./pages/Friends').then((m) => m.FriendsPage), rarely);
const AndroidShareSheet = lazyPage(() => import('./components/AndroidShareSheet').then((m) => m.AndroidShareSheet), rarely);
const PendingAndroidSharePlan = lazyPage(() => import('./components/AndroidShareSheet').then((m) => m.PendingAndroidSharePlan), rarely);
const GuestEventBar = lazyPage(() => import('./components/EventLinkExtras').then((m) => m.GuestEventBar), rarely);
const OpenInAppPrompt = lazyPage(() => import('./components/EventLinkExtras').then((m) => m.OpenInAppPrompt), rarely);
const PendingVenuePlan = lazyPage(() => import('./pages/PublicVenue').then((m) => m.PendingVenuePlan), rarely);
const ResetPasswordPage = lazyPage(() => import('./pages/ResetPassword').then((m) => m.ResetPasswordPage), rarely);
const ChooseUsernamePage = lazyPage(() => import('./pages/ChooseUsername').then((m) => m.ChooseUsernamePage), rarely);
const SharePage = lazyPage(() => import('./pages/PlanView').then((m) => m.SharePage), rarely);
const TripSetupPage = lazyPage(() => import('./pages/TripSetup').then((m) => m.TripSetupPage), rarely);
const TripOverviewPage = lazyPage(() => import('./pages/TripOverview').then((m) => m.TripOverviewPage), rarely);
const TripRsvpPage = lazyPage(() => import('./pages/TripRsvp').then((m) => m.TripRsvpPage), rarely);
const TripDayPage = lazyPage(() => import('./pages/TripDay').then((m) => m.TripDayPage), rarely);
const VenuePortalPage = lazyPage(() => import('./pages/VenuePortal').then((m) => m.VenuePortalPage), rarely);
const AdminPage = lazyPage(() => import('./pages/Admin').then((m) => m.AdminPage), rarely);
const SubscriptionPage = lazyPage(() => import('./pages/Subscription').then((m) => m.SubscriptionPage), rarely);

type View = AppView;

/**
 * Authenticated chrome. The content column clears the mobile tab bar via
 * padding-bottom and the desktop sidebar via padding-left (see .app-main),
 * so pages themselves stay layout-agnostic.
 */
function Shell({
  children,
  view,
  onMenu,
  unreadCount,
  onOpenNotifications,
  isEditingItinerary = false,
  guard,
  isHome = false,
  onAdd,
  addOpen,
  addFace,
}: {
  children: React.ReactNode;
  view: View;
  onMenu: (v: View) => void;
  unreadCount: number;
  onOpenNotifications: () => void;
  isEditingItinerary?: boolean;
  guard?: React.ReactNode;
  isHome?: boolean;
  onAdd: () => void;
  addOpen: boolean;
  /** MD's Settings, tracker 8: the plus's own label and icon when Michael chose what it opens. */
  addFace?: React.ComponentProps<typeof MainNavigation>['addFace'];
}) {
  return (
    <>
      {/* With the floating bell and menu, pages start below them (founder, 7 Dec). */}
      <div className="app-main" data-floating-actions={!isEditingItinerary && !isHome}>
        <div className="app-canvas"><Suspense fallback={<PageSkeleton />}>{children}</Suspense></div>
      </div>

      {/* Keeps scrolled content from showing behind the phone's clock and battery. */}
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[39] h-[env(safe-area-inset-top,0px)] bg-background" />
      {/* Hidden while editing an itinerary: leaving would drop unsaved edits. */}
      {!isEditingItinerary && <NotificationBell unreadCount={unreadCount} onClick={onOpenNotifications} />}
      <MainNavigation view={view} onChange={onMenu} onAdd={onAdd} addOpen={addOpen} addFace={addFace} />
      {/* A window of its own: while one downloads, the page under it stays. */}
      <Suspense fallback={null}>{guard}</Suspense>
    </>
  );
}

function AppInner() {
  const { route } = useRouter();
  const { session, loading: authLoading } = useAuth(), me = session?.user.id;
  /** The venue page the website was opened on, if any: that visitor is offered the app. */
  const [landedOn] = useState(() => (route.name === 'venue-page' ? route.id : null));
  // Back from another app after Android cleared this one from memory: reopen the tab the user was on,
  // unless the app was opened on a link to somewhere in particular.
  const [restored] = useState(() => (route.name === 'home' ? placeToRestore() : null));
  const firstRoute = useRef(restored ? route : null);
  const [view, setView] = useState<View>(restored?.view ?? 'home');
  const [dashboardId, setDashboardId] = useState<string | null>(restored?.dashboardId ?? null);
  /** MD's Settings, tracker 32: the page (and how far down it) a plan was opened from. */
  const backTo = useRef<{ view: View; scroll: number } | null>(null);
  const [editPlanId, setEditPlanId] = useState<string | null>(null);
  /** The page a plan was opened from. */
  const planFrom = useRef<View>('home');
  const [slideDir, setSlideDir] = useState<'left' | 'right'>('right');
  const [showNotifications, setShowNotifications] = useState(false);
  const [homeResetKey, setHomeResetKey] = useState(0);
  /** The memory a notification was about, until they go somewhere else. */
  const [openMemory, setOpenMemory] = useState<string | null>(null);
  /** Home opens on Edit Home, from Settings. */
  const [editHome, setEditHome] = useState(false);
  /** The plan an album was opened from: Back returns to it. */
  const [albumPlan, setAlbumPlan] = useState<string | null>(null);
  /** A friend request was tapped: Discover opens on the list of friends. */
  const [openPeople, setOpenPeople] = useState(false);
  const [plannerMode, setPlannerMode] = useState<PlannerMode | undefined>();
  // The calendar day a plan was started from.
  const [plannerDate, setPlannerDate] = useState<string | undefined>();
  const [plannerSeed, setPlannerSeed] = useState<PlannerVenue[]>([]);
  const [plannerCollection, setPlannerCollection] = useState('');
  /** The unfinished plan open in Create plan. It opens again after notifications, or once Android has cleared the app from memory. */
  const [plannerDraft, setPlannerDraft] = useState<string | undefined>(() => placeToRestore()?.draftId);
  /** The page Create plan was opened from: Back returns to it. */
  const [plannerBack, setPlannerBack] = useState<View>('home');
  /** That plan as the phone has it, to say so once they leave it. */
  const kept = useRef<{ id: string; date: string } | null>(null);
  const { floating: keptNote, say: sayKept } = useUndoNote();
  const onKept = useCallback((draft: { id: string; date: string } | null) => { kept.current = draft; setPlannerDraft(draft?.id); }, []);
  const tellKept = useCallback(() => {
    if (kept.current) sayKept(kept.current.date === NO_DATE ? 'Draft kept in Plans' : `Draft kept on ${eventDay(kept.current.date)}`);
    kept.current = null;
  }, [sayKept]);
  const lastView = useRef(view);
  useEffect(() => { if (lastView.current === 'planner' && view !== 'planner') tellKept(); lastView.current = view; }, [view, tellKept]);
  const [pendingView, setPendingView] = useState<View | null>(null);
  const [pendingPlannerVenues, setPendingPlannerVenues] = useState<PlannerVenue[]>();
  const [openSave, setOpenSave] = useState(false);
  /** Quick Find is on screen (FindShown). */
  const [quickFind, setQuickFind] = useState(false);
  // MD's Settings, tracker 8: what the middle button opens.
  const { settings: mdSettings } = useMdSettings(session?.user.id);
  const middle = quickActions(mdSettings);
  const sidePages = menuPages(mdSettings);
  // Trackers 21 and 22.
  const mdEvent = { checklistView: isOn(mdSettings, 'eventChecklist') ? mdSettings.checklistView : undefined,
    offlineCopy: isOn(mdSettings, 'offlinePlans'), passwordHelp: isOn(mdSettings, 'planPrivacy'),
    noInviteMessage: isOn(mdSettings, 'noInviteMessage'), shareLayouts: isOn(mdSettings, 'planLayouts') ? mdSettings : undefined,
    calendarItems: isOn(mdSettings, 'calendarItems') || isOn(mdSettings, 'calendarFormat'), keepStopTimes: isOn(mdSettings, 'keepStopTimes'), stopDate: isOn(mdSettings, 'stopDate'),
    stopEnds: isOn(mdSettings, 'stopEnds'), distanceUnits: isOn(mdSettings, 'stopDistances') ? mdSettings.units : undefined,
    calendarFormat: isOn(mdSettings, 'calendarFormat') ? mdSettings.calendar : undefined, savedMessages: isOn(mdSettings, 'savedMessages') };
  const mdPlanner = { distances: isOn(mdSettings, 'placeDistances'), ownStopTime: isOn(mdSettings, 'ownStopTime'),
    startPrivacy: isOn(mdSettings, 'planPrivacy') ? mdSettings.planPrivacy : undefined };
  // Tracker 18: the update being tested.
  const [testing, setTesting] = useState<MdUpdate | null>(null);
  const [quickRequest, setQuickRequest] = useState(0);
  /** Quick Find is open over For you, looking for `start` if that was asked for. */
  const [cards, setCards] = useState<{ start?: QuickView } | null>(null);
  const foundOnce = useRef(false);
  /** Came from a shared venue's page to plan it (PendingVenuePlan). */
  const [venueWaiting] = useState(() => { try { return window.location.search.includes('planVenue=') || !!sessionStorage.getItem('unsaved:pending-venue-plan'); } catch { return false; } });
  /** The side of Discover. It opens on For you, places to scroll through (founder, 27 Dec 2026). */
  const [discoverSide, setDiscoverSide] = useState<DiscoverSide>('find');
  /** The side of You on screen. It opens on Albums (founder, 27 Dec 2026), unless something asks for the other. */
  const [side, setSide] = useState<YouSide>('albums');
  /** The menu's plus: what are we adding? */
  const [adding, setAdding] = useState(false);
  /** Albums opens on a new album: an empty one, or one of a plan that has just ended. */
  const [newAlbum, setNewAlbum] = useState<ReadyPlan | 'new' | null>(null);
  /** The album opens on its ranking. */
  const [openRanking, setOpenRanking] = useState(false);
  /** A plan started from Discover, that mates can ask to join; and one that could not be shown to them. */
  const [forMates, setForMates] = useState(false), [notShown, setNotShown] = useState<string | null>(null);
  /** What to do on the page they are going to, kept while an unsaved plan asks first. */
  const afterLeaving = useRef<(() => void) | undefined>();
  /** Rises when the menu is tapped for the page they're already on: that page goes back to its first screen. */
  const [startOver, setStartOver] = useState(0);
  /** Rises each time the menu leaves an AI Save window: it closes itself (a search carries on). */
  const [leaveAiSave, setLeaveAiSave] = useState(0);
  // Quick Find's See more: Saved opens with this search filled in, once.
  const [savedSearch, setSavedSearch] = useState<string | null>(null);
  useEffect(() => { if (view !== 'friends') setSavedSearch(null); }, [view]);
  const [venueSaveVersion, setVenueSaveVersion] = useState(0);
  const [incomingShare, setIncomingShare] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  /** An AI Save result opened from Notifications. */
  const [openAiSave, setOpenAiSave] = useState<AiSaveItem | null>(null);
  const aiSaveWaiting = useAiSaveInbox(session?.user.id).filter(item => (item.finished && !item.doneAt) || item.pending).length;
  // MD's Settings, tracker 2: posts shared while signed out wait under Notifications once you sign in.
  useEffect(() => {
    if (!session) return;
    void (async () => {
      for (const share of takePendingShares()) await putInInbox({ link: share.link, sharedText: share.sharedText, at: share.at, finished: false, pending: true });
    })().catch(() => undefined);
  }, [session]);
  const bellCount = unreadCount + aiSaveWaiting + (session ? unseenUpdates(mdSettings).length : 0);
  // Once Home is up and has asked for what it shows.
  useEffect(() => {
    if (!me) return;
    let stop = () => {};
    const timer = setTimeout(() => { stop = fetchPagesQuietly(); }, 1500);
    return () => { clearTimeout(timer); stop(); };
  }, [me]);
  const { profileLoaded, passwordRecovery, username, premiumUnlocked, role } = useAuth();
  useEffect(() => {
    if (!session || incomingShare) return;
    const consume = () => {
      const shared = takeSharedLink();
      if (shared) setIncomingShare(shared);
    };
    consume();
    window.addEventListener(SHARE_RECEIVED, consume);
    return () => window.removeEventListener(SHARE_RECEIVED, consume);
  }, [session, incomingShare]);
  useEffect(() => { if (view !== 'friends') setOpenSave(false); }, [view]);


  // Fetch unread notification count
  /** How far down the page under Notifications was: Back returns to it. */
  const underNotifications = useRef(0);
  const openNotifications = () => { underNotifications.current = window.scrollY; setShowNotifications(true); };
  const refreshUnread = useCallback(async () => {
    if (!me) return;
    try {
      setUnreadCount(await fetchUnreadNotificationCount());
    } catch { /* ignore */ }
  }, [me]);

  // The phone's Back button, where there's no page to go back to (see lib/back).
  const closeNotifications = () => {
    setShowNotifications(false); void refreshUnread();
    requestAnimationFrame(() => window.scrollTo?.({ top: underNotifications.current, behavior: 'instant' }));
  };
  useBackHandler(showNotifications && !editPlanId, closeNotifications);
  useLastBack(!!session && !showNotifications && (view !== 'home' || !!dashboardId || route.name !== 'home'), () => {
    setEditPlanId(null);
    setDashboardId(null);
    setView('home');
    // Replaced, not added: a later Back from Home leaves the app instead of coming back here.
    window.location.replace('#/');
  });

  // Keep the current tab, and refresh the time as the user leaves, so coming back soon reopens it.
  useEffect(() => {
    const keep = () => rememberPlace({ view, dashboardId, ...(view === 'planner' && plannerDraft ? { draftId: plannerDraft } : {}) });
    keep();
    const onHide = () => { if (document.visibilityState === 'hidden') keep(); };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [view, dashboardId, plannerDraft]);

  useEffect(() => {
    // Any navigation (including a notification tap) leaves the notifications list.
    setShowNotifications(false);
    if (route.name === 'dashboard' && route.id) {
      setDashboardId(route.id);
      if (!backTo.current) setView('events');
      return;
    }
    // MD's Settings, tracker 32: back from a plan to the page and spot it was opened from.
    const back = backTo.current;
    backTo.current = null;
    if (back && route.name === 'home') {
      setDashboardId(null);
      setView(back.view);
      requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, back.scroll)));
      return;
    }
    if (route.name === 'home') {
      // The first run would undo the tab just reopened from memory.
      if (route === firstRoute.current) return;
      setDashboardId(null);
      setView('home');
    } else if (route.name === 'events' || route.name === 'friends' || route.name === 'settings' || route.name === 'planner') {
      setDashboardId(null); setView(route.name);
    } else if (route.name === 'create' || route.name === 'build') {
      setDashboardId(null); setView('planner');
    } else if (route.name === 'venues') {
      // Deep link (e.g. from a shared-collection notification). The Venues
      // page reads any ?collection= param itself.
      setDashboardId(null);
      setEditPlanId(null);
      if (/[?&]collection=/.test(window.location.hash)) { setSide('places'); setView('friends'); }
      else setView('venues');
    } else if (route.name === 'discover') {
      // Notifications about what mates did.
      setDashboardId(null); setEditPlanId(null); setDiscoverSide('friends'); setView('venues');
    } else if (route.name === 'saved') {
      setDashboardId(null); setEditPlanId(null); setSide('places'); setView('friends');
    } else if (route.name === 'my-venues') {
      // Old links: sponsored venues are in Admin now.
      navigate('/admin');
    }
  }, [route]);

  // The app opened from a link's "Open in app" (theunsaved://e/<id>, place/<id>): show that event or venue.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const open = () => nativeShare.takeLink()
      .then(({ value }) => { const page = pageFromAppLink(value); if (page) navigate(page); })
      // Apps built before this can't take links.
      .catch(() => {});
    void open();
    const listener = nativeShare.addListener('link', () => { void open(); });
    return () => { void listener.then((l) => l.remove()).catch(() => {}); };
  }, []);

  // Back from Google or Facebook sign-in (which returns to "/"), carry on
  // with the venue page they were on when asked to log in.
  useEffect(() => {
    if (!session || !profileLoaded || !username || route.name === 'venue-page') return;
    const pending = pendingVenueAction();
    if (pending) navigate(pending.path ?? `/place/${pending.id}`);
  }, [session, profileLoaded, username, route.name]);

  useEffect(() => {
    refreshUnread();
    const interval = setInterval(refreshUnread, 30000);
    return () => clearInterval(interval);
  }, [refreshUnread]);

  // Register service worker and subscribe to push on login. The Android app
  // uses Firebase instead: browser push does not work inside it.
  // Once for each person, not each time their sign-in is renewed.
  useEffect(() => {
    if (!me) return;
    (async () => {
      if (Capacitor.isNativePlatform()) {
        try { await startPhonePush(); } catch { /* the bell still works */ }
        // Keeps this phone's copy of the switches fresh for the AI Save screen.
        void fetchNotificationSettings(me).catch(() => {});
        return;
      }
      if ('serviceWorker' in navigator) {
        try {
          await navigator.serviceWorker.register('/sw.js');
          await subscribeToPush();
        } catch { /* ignore */ }
      }
    })();
  }, [me]);

  // The privacy policy, terms and how to delete an account: open to everyone.
  if (route.name === 'legal') return <LegalPage id={route.id} onBack={() => navigate('/')} />;

  // An event's invitation and RSVP pages. Someone without the app gets them on
  // their own; someone signed in (opening an invite from Events or a
  // notification) gets them inside the app, with the menu, further down.
  // One event page for everyone (founder, 7 Dec): an invite link opens the same
  // Event summary the host sees, and guests RSVP on it. Old "confirmed" and
  // "declined" links land there too.
  const isEventLink = route.name === 'rsvp' || route.name === 'confirmed' || route.name === 'declined';
  const planPage =
    isEventLink ? <DashboardPage {...mdEvent} key={route.id} id={route.id} />
    : route.name === 'share' ? <SharePage id={route.id} />
    : null;
  // Signed out (e.g. Messenger's own browser): a bar to sign in or go home, and on Android an offer to open the app.
  if (planPage && !authLoading && !session) return isEventLink
    ? <GuestEventBar>{planPage}<OpenInAppPrompt planId={route.id} /></GuestEventBar>
    : planPage;
  if (route.name === 'trip-rsvp') return <TripRsvpPage tripId={route.id} />;

  // Trip routes — accessible without auth (share links)
  if (route.name === 'trip') return <TripOverviewPage tripId={route.id} />;
  if (route.name === 'trip-day') return <TripDayPage tripId={route.tripId} dayId={route.dayId} />;
  if (route.name === 'trip-setup') return <TripSetupPage />;

  // Venue partner portal + subscription — require auth
  if (route.name === 'venue-portal') {
    if (!session) return <LoginPage />;
    return <VenuePortalPage onBack={() => navigate('/')} />;
  }
  if (route.name === 'subscription') {
    if (!session) return <LoginPage />;
    if (import.meta.env.VITE_SUPABASE_URL === stagingSupabase && (!profileLoaded || premiumUnlocked)) {
      return <main className="p-6"><p>Subscriptions are paused during testing.</p><button className="btn-outline mt-4" onClick={() => navigate('/')}>Go home</button></main>;
    }
    return <SubscriptionPage onBack={() => navigate('/')} />;
  }
  // While the session loads — avoids flash of login page for returning users
  if (authLoading) {
    return <PageSkeleton />;
  }

  // Only the venue a link opened the website on, never one found by browsing.
  const offerVenue = route.name === 'venue-page' && landedOn === route.id
    ? <OpenInAppPrompt place={route.quickShare ? `/venue/${route.id}${route.unverified ? '?u=1' : ''}` : placePath(route.id, route.post)} /> : null;

  // A venue's page from a shared link: open to everyone.
  if (route.name === 'venue-page' && !session) {
    return <><VenuePage key={route.id} id={route.id} quickShare={route.quickShare} unverified={route.unverified} post={route.post} signedIn={false} onClose={() => navigate('/')} />{offerVenue}</>;
  }

  // Not authenticated — show landing / login screen
  if (!session) {
    return <LoginPage />;
  }

  // Opened from a password-reset email: the new password comes first.
  if (passwordRecovery) {
    return <ResetPasswordPage />;
  }

  // Wait for the profile, so nobody who has a username is asked to pick one.
  if (!profileLoaded) {
    return <PageSkeleton />;
  }

  // Anyone without a username (a first Google sign-in, or an older email
  // account) picks one, unless an email sign-up is saving it right now.
  if (!username && !isSigningUp()) {
    return <ChooseUsernamePage />;
  }

  const applyView = (v: View) => {
    backTo.current = null;
    setEditHome(false);
    setOpenMemory(null);
    setAlbumPlan(null);
    setOpenPeople(false);
    setNewAlbum(null);
    setOpenRanking(false);
    setForMates(false);
    setNotShown(null);
    setEditPlanId(null);
    setDashboardId(null);
    setShowNotifications(false);
    setSlideDir(v === 'home' ? 'right' : 'left');
    setView(v);
    if (v === 'friends') setSide('albums');
    if (v === 'venues' && view !== 'venues') setDiscoverSide('find');
    setCards(null);
    if (v === view) {
      setStartOver((n) => n + 1);
      setOpenSave(false);
      setSavedSearch(null);
    }
    if (v === 'planner' && view !== 'planner') {
      setPlannerMode(undefined);
      setPlannerDate(undefined);
      setPlannerSeed([]);
      setPlannerCollection('');
      setPlannerDraft(undefined);
      setPlannerBack(view === 'events' ? 'events' : 'home');
    }
    if (v === 'home') {
      // Remount Home to refresh its statistics; planner drafts remain saved.
      setHomeResetKey((k) => k + 1);
      navigate('/');
    } else navigate(`/${v}`);
  };
  /** `then`: what to open there. It waits with the page if changes to a plan have to be left first; a new plan is kept as a draft instead. */
  const switchView = (v: View, then?: () => void) => {
    if (editPlanId) { afterLeaving.current = then; setPendingView(v); return; }
    applyView(v);
    then?.();
  };
  /** A new plan, or with `draft` one to carry on with. */
  const startPlanner = (mode?: PlannerMode, seed?: PlannerVenue | PlannerVenue[], collection = '', date?: string, draft?: string) => {
    if (view === 'planner') tellKept();
    applyView('planner');
    setPlannerDraft(draft);
    setPlannerDate(date);
    setPlannerMode(mode); setPlannerSeed(Array.isArray(seed) ? seed : seed ? [seed] : []); setPlannerCollection(collection);
    setHomeResetKey((k) => k + 1);
  };
  const asStop = (v: SharedVenue): PlannerVenue => ({
    id: `shared:${venueKey(v)}`,
    name: v.name, address: v.address, link: v.link, category: categoryOf(v),
    lat: v.lat ?? null, lon: v.lon ?? null, tags: v.tags ?? [],
    source: 'external', entityKind: 'venue',
  });
  const planFromShare: PlanVenues = (venue, more = []) => {
    const stops = [venue, ...more].map(asStop);
    setIncomingShare(null);
    if (editPlanId) {
      setPendingPlannerVenues(stops);
      setPendingView('planner');
      return;
    }
    startPlanner('saved', stops);
  };
  const closePlannerGuard = () => { afterLeaving.current = undefined; setPendingView(null); setPendingPlannerVenues(undefined); };

  const openDashboard = (planId: string) => {
    // MD's Settings, tracker 32: remember the page and spot it was opened from, and keep that page underneath.
    if (isOn(mdSettings, 'backWhereIWas') && !backTo.current && !showNotifications && !albumPlan) {
      backTo.current = { view, scroll: window.scrollY };
      requestAnimationFrame(() => window.scrollTo(0, 0));
    }
    // Back from its album is still the same visit.
    if (!albumPlan) planFrom.current = view;
    setDashboardId(planId);
    if (!backTo.current) setView('events');
    navigate(`/plan/${planId}/dashboard`);
  };
  /** Back to Plans when it was opened there, else Home. */
  const closeDashboard = () => {
    setDashboardId(null);
    navigate(planFrom.current === 'events' && !backTo.current ? '/events' : '/');
  };
  const openAlbum = (id: string, plan?: string) => switchView('friends', () => { setSide('albums'); setOpenMemory(id); setAlbumPlan(plan ?? null); });

  const handleEditPlan = (planId: string) => {
    setDashboardId(null);
    setView('planner');
    setSlideDir('right');
    setEditPlanId(planId);
  };

  const finishEditing = (planId: string) => {
    setEditPlanId(null);
    // Tracker 32: the page the plan was first opened from goes back underneath it.
    if (backTo.current) setView(backTo.current.view);
    openDashboard(planId);
  };

  // The menu works over pop-ups, so changing page with it closes the ones that aren't part of a page.
  const go = (v: View, then?: () => void) => { setAdding(false); setLeaveAiSave(count => count + 1); switchView(v, then); };
  const savePlace = () => go('friends', () => { setSide('places'); setOpenSave(true); });
  const showSaved = () => go('friends', () => setSide('places'));
  const showAlbums = () => go('friends', () => setSide('albums'));
  const startAlbum = (plan?: ReadyPlan) => go('friends', () => { setSide('albums'); setNewAlbum(plan ?? 'new'); });
  const addPhotos = (album: string, files: File[]) => go('friends', () => { sendPhotosTo(album, files); setSide('albums'); setOpenMemory(album); });
  const openFind = () => go('venues', () => { setDiscoverSide('find'); setCards({}); });
  const openForYou = () => go('venues', () => { setDiscoverSide('find'); setCards(null); });

  // Kept once it has been opened, with the cards it had.
  if (quickFind || cards) foundOnce.current = true;
  const you = { side, onSide: (next: YouSide) => { setSide(next); setOpenMemory(null); setOpenPeople(false); setNewAlbum(null); setOpenSave(false); }, onSettings: () => switchView('settings') };

  const shellProps = {
    view,
    onMenu: (v: View) => go(v),
    unreadCount: bellCount,
    onOpenNotifications: openNotifications,
    onAdd: () => middle.length ? setQuickRequest((count) => count + 1) : setAdding((open) => !open),
    addOpen: adding,
    addFace: middle.length ? quickButtonFace(middle) : undefined,
    guard: <>
      {keptNote()}
      {testing && <MdUpdateGuide key={testing.id} update={testing} onClose={() => setTesting(null)} />}
      {!incomingShare && !openAiSave && <MdNewSettings owner={session.user.id} />}
      <MdAskCollection enabled={isOn(mdSettings, 'collectionEverywhere')} plan={isOn(mdSettings, 'planAfterSave')} onPlan={venue => { setCards(null); planFromShare(venue); }} />
      <MdQuickActions request={quickRequest} onQuickFind={() => openFind()}
        onSaveLink={savePlace} onCreatePlan={() => startPlanner()} onPlan={planFromShare}
        onOpenPlan={openDashboard} onSaved={() => setVenueSaveVersion(version => version + 1)} />
      {(quickFind || cards || foundOnce.current) && <QuickFind open={quickFind} start={cards?.start} startOver={startOver} head={<PageHead title="Quick Find" onBack={() => setCards(null)} />} onBack={() => setCards(null)} userId={session?.user.id} unlimited={role === 'admin'}
        onPlan={venue => startPlanner('saved', venue)}
        unreadCount={bellCount} onNotifications={openNotifications} />}
      <LeaveDialog open={pendingView !== null} onStay={closePlannerGuard} onLeave={() => {
        const then = afterLeaving.current;
        closePlannerGuard();
        if (pendingPlannerVenues) startPlanner('saved', pendingPlannerVenues);
        else if (pendingView) { applyView(pendingView); then?.(); }
      }} />
      {adding && <AddWindow onClose={() => setAdding(false)} onSave={savePlace} onPlan={() => go('planner', () => startPlanner())}
        onNewAlbum={() => startAlbum()} onPhotos={addPhotos} />}
      {incomingShare && <AiSaveDialog key={incomingShare} link={incomingShare}
        closeRequest={leaveAiSave} onClose={() => setIncomingShare(null)} onPlan={planFromShare}
        onOpenPlan={id => { setIncomingShare(null); openDashboard(id); }}
        onSaved={() => setVenueSaveVersion(version => version + 1)} />}
      {openAiSave && <AiSaveDialog key={openAiSave.link} link={openAiSave.link} sharedText={openAiSave.sharedText} stored={openAiSave}
        closeRequest={leaveAiSave} onClose={() => setOpenAiSave(null)}
        onOpenPlan={id => { setOpenAiSave(null); setShowNotifications(false); openDashboard(id); }}
        onPlan={(venue, more) => { setOpenAiSave(null); setShowNotifications(false); planFromShare(venue, more); }}
        onSaved={() => setVenueSaveVersion(version => version + 1)} />}
    </>,
  };

  if (editPlanId) {
    return (
      <Shell {...shellProps} isEditingItinerary>
        {/* Founder (7 Dec): the pencil on a plan opens the new Create plan with its stops in. */}
        <SimplePlanner {...mdPlanner} key={editPlanId}
          editPlanId={editPlanId}
          onDone={finishEditing}
          onCancel={() => {
            setEditPlanId(null);
            setDashboardId(editPlanId);
          }}
        />
      </Shell>
    );
  }

  // Above the dashboard so the bell works there too; Back returns to it.
  if (showNotifications) {
    return (
      <Shell {...shellProps}>
        <NotificationsPage
          onBack={closeNotifications} onLeave={() => { setShowNotifications(false); void refreshUnread(); }} onRead={() => void refreshUnread()}
          // Someone said yes: what they are up to is on Discover.
          onOpenFriends={(memory, people) => { if (memory || people) switchView('friends', () => { setSide('albums'); setOpenMemory(memory ?? null); setOpenPeople(!!people); }); else switchView('venues', () => setDiscoverSide('friends')); refreshUnread(); }}
          onOpenAiSave={setOpenAiSave}
          onTryUpdate={update => { setTesting(update); if (update.page === 'venues') showSaved(); else switchView(update.page); refreshUnread(); }}
        />
      </Shell>
    );
  }

  if (route.name === 'venue-page') {
    return (
      <Shell {...shellProps}>
        <VenuePage key={route.id} id={route.id} quickShare={route.quickShare} unverified={route.unverified} post={route.post} signedIn onClose={() => navigate('/')}
          // A Quick Share venue isn't a saved one, so it joins the planner as a shared venue.
          onPlan={(v) => route.quickShare ? planFromShare({ name: v.name, address: v.address, type: v.type, link: v.link ?? null }) : startPlanner('saved', savedCandidate(v))}
          unreadCount={bellCount} onNotifications={shellProps.onOpenNotifications} />
        {offerVenue}
      </Shell>
    );
  }

  // Signed in: an invitation or RSVP page, inside the app with the menu.
  if (planPage) {
    return <Shell {...shellProps}>{isEventLink
      ? <><DashboardPage {...mdEvent} key={route.id} id={route.id} problem={notShown === route.id ? 'Your plan is made, but your friends could not be shown it. Turn it on below.' : undefined} onBack={() => navigate('/')} onEditPlan={handleEditPlan} onAlbum={(album) => openAlbum(album, route.id)} onAgain={planFromShare} /><OpenInAppPrompt planId={route.id} /></>
      : planPage}</Shell>;
  }

  // The admin dashboard (managers and the super admin; the page and the
  // server both check the role), inside the app with the menu.
  if (route.name === 'admin') {
    return (
      <Shell {...shellProps}>
        <AdminPage tab={route.tab} onBack={() => navigate('/')} />
      </Shell>
    );
  }

  // Tracker 32: the plan shows over the page it was opened from, which stays as it was underneath.
  const layered = !!dashboardId && !!backTo.current;
  if (dashboardId && !layered) {
    return (
      <Shell {...shellProps}>
        <DashboardPage key={dashboardId} {...mdEvent} id={dashboardId} problem={notShown === dashboardId ? 'Your plan is made, but your friends could not be shown it. Turn it on below.' : undefined} onBack={closeDashboard} onEditPlan={handleEditPlan} onAlbum={(album) => openAlbum(album, dashboardId)} onAgain={planFromShare} />
      </Shell>
    );
  }

  return (
    <Shell {...shellProps} isHome={view === 'home' && !layered}>
      {layered && dashboardId && <DashboardPage key={dashboardId} {...mdEvent} id={dashboardId} onBack={closeDashboard} onEditPlan={handleEditPlan} onAlbum={(album) => openAlbum(album, dashboardId)} onAgain={planFromShare} />}
      {sidePages && !layered && <MdSideMenu pages={sidePages} current={view === 'discover' ? 'planner' : view}
        onChoose={(id) => id === 'quickfind' ? openFind() : id === 'venues' ? showSaved() : go(id)} />}
      {!layered && !incomingShare && !openAiSave && (view === 'home' || view === 'friends' || view === 'venues') && <ActivityNotice userId={session.user.id} />}
      <Suspense fallback={null}>{venueWaiting && <PendingVenuePlan onPlan={planFromShare} />}
      {Capacitor.getPlatform() === 'android' && <PendingAndroidSharePlan owner={session.user.id} onPlan={planFromShare} onOpenPlan={openDashboard} />}</Suspense>
      {/* The planner starts over by itself, to keep what's been typed; Settings has one screen under its pages. */}
      <div hidden={layered} key={view === 'home' ? `home-${homeResetKey}` : view === 'events' || view === 'friends' || view === 'venues' ? `${view}-${startOver}` : view} className={`animate-slide-${slideDir}`}>
        {view === 'home' ? (
          <HomeDashboard onPlan={(mode, seed) => startPlanner(mode, seed ? savedCandidate(seed) : undefined)} onFind={openFind} onDiscover={openForYou} onEvent={openDashboard}
            onEvents={() => switchView('events')} onAlbums={showAlbums}
            unreadCount={bellCount} onNotifications={shellProps.onOpenNotifications} onSave={savePlace}
            onAlbum={(id) => openAlbum(id)} editing={editHome} onEdited={() => setEditHome(false)} />
        ) : view === 'planner' || view === 'discover' ? (
          // Founder (6 Dec): the simplified Create plan (Random night or From your saves); editing a plan uses it too.
          <SimplePlanner {...mdPlanner} key={`${view}-${homeResetKey}`} mode={view === 'discover' ? undefined : plannerMode} seed={view === 'discover' ? undefined : plannerSeed} collectionId={view === 'discover' ? undefined : plannerCollection}
            date={view === 'discover' ? undefined : plannerDate} draftId={plannerDraft} onKept={onKept} forMates={forMates} onDone={(id, hidden) => { setNotShown(hidden ? id : null); openDashboard(id); }} onCancel={() => applyView(plannerBack)} />
        ) : view === 'events' ? (
          <EventsPage owner={session.user.id} onDraft={(id) => startPlanner(undefined, undefined, '', undefined, id)} onOpenPlan={openDashboard} onAlbum={(id) => openAlbum(id)} onPlan={(date) => startPlanner(undefined, undefined, '', date)} currentFirst={isOn(mdSettings, 'currentEvents')} />
        ) : view === 'friends' && side === 'places' ? (
          <VenuesPage key={savedSearch ?? ''} head={<YouHead {...you} />} initialSearch={savedSearch ?? undefined} saveVersion={venueSaveVersion} pickCollections={isOn(mdSettings, 'collectionEverywhere')} multiFilter={isOn(mdSettings, 'multiFilter')} multiActions={isOn(mdSettings, 'multiActions')} initialAdd={openSave} onSaveLink={setIncomingShare} onFind={() => openFind()} onPlan={(v) => startPlanner('saved', savedCandidate(v))}
            onPlanSaved={planFromShare}
            onPlanMany={(venues) => startPlanner('saved', venues.map(savedCandidate))}
            onPlanCollection={(id) => startPlanner('saved', undefined, id)}
            unreadCount={bellCount} onNotifications={shellProps.onOpenNotifications} />
        ) : view === 'friends' && !FRIENDS_FEED ? (
          <AlbumsPage key={`${openMemory ?? ''}${openPeople}${newAlbum === 'new' ? 'new' : newAlbum?.plan_id ?? ''}`} you={you} memory={openMemory} opens={openRanking ? 'ranking' : undefined} onLeft={albumPlan ? () => openDashboard(albumPlan) : undefined} startNew={newAlbum} friendsFirst={openPeople} onPlan={planFromShare} unreadCount={bellCount} onNotifications={shellProps.onOpenNotifications} />
        ) : view === 'friends' ? (
          <FriendsPage key={`${openMemory ?? ''}${openPeople}`} memory={openMemory} friendsFirst={openPeople} onPlan={planFromShare} onPlanDay={(date) => startPlanner(undefined, undefined, '', date)} onNewPlan={() => startPlanner()} unreadCount={bellCount} onNotifications={shellProps.onOpenNotifications} />
        ) : view === 'settings' ? (
          <SettingsPage onBack={() => switchView('friends', () => setSide(side))} onEditHome={() => { applyView('home'); setEditHome(true); }}
            onOpenPage={(page) => { if (page === 'quickfind') openFind(); else if (page === 'saved') showSaved(); else if (page === 'friends') showAlbums(); else switchView(page === 'discover' ? 'venues' : page); }} />
        ) : discoverSide === 'find' ? <>{cards && <FindShown onShown={setQuickFind} />}
          <ForYouPage visit={startOver} onSide={setDiscoverSide} onPlan={(venue) => startPlanner('saved', venue)} onQuickFind={(start) => { setCards({ start }); }} /></> : (
          <DiscoverPage onSide={setDiscoverSide} onPlan={planFromShare} onNewAlbum={startAlbum} onPhotos={addPhotos}
            onRank={(album) => switchView('friends', () => { setSide('albums'); setOpenMemory(album); setOpenRanking(true); })} onEvent={() => switchView('planner', () => setForMates(true))} unreadCount={bellCount} onNotifications={shellProps.onOpenNotifications} />
        )}
      </div>
    </Shell>
  );
}

function App() {
  const android = Capacitor.getPlatform() === 'android';
  const [share, setShare] = useState<AndroidShare | null | undefined>(android ? undefined : null);
  useEffect(() => {
    if (!android) return;
    document.documentElement.classList.add('android-share-window');
    let active = true;
    const show = (value: Partial<AndroidShare>) => {
      if (!active) return;
      if (value.id) setShare({ ...value, id: value.id });
      else {
        document.documentElement.classList.remove('android-share-window');
        setShare(null);
      }
    };
    void nativeShare.getShare().then(show).catch(() => show({}));
    return () => {
      active = false;
      document.documentElement.classList.remove('android-share-window');
    };
  }, [android]);
  // In the Android app: a browser has a swipe of its own.
  useEffect(() => android ? listenForSwipeBack() : undefined, [android]);
  if (share === undefined) return null;
  if (share) return <AuthProvider compact><Suspense fallback={null}><AndroidShareSheet initialShare={share} /></Suspense><CreditPrompt /></AuthProvider>;

  return (
    <div className="app-shell">
      <AuthProvider>
        {/* Shown for the moment a page that loads on demand is downloading. */}
        <Suspense fallback={<PageSkeleton />}>
          <AppInner />
        </Suspense>
        {/* Offers a credit for one more AI use once today's free ones are gone. */}
        <CreditPrompt />
      </AuthProvider>
    </div>
  );
}

export default App;
