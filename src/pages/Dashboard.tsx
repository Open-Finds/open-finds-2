import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { parseLocalDate } from '../lib/time';
import {
  fetchPlan,
  fetchStops,
  fetchRsvps,
  fetchSponsoredVenues,
  sortStopsForNight,
  deleteStop,
  reorderStops,
  fetchPlanCohosts,
  updatePlan,
  PrivateEventError,
  removePlanGuest,
  type PlanCohost,
  type Plan,
  type Stop,
  type Rsvp,
  type SponsoredVenue,
} from '../lib/supabase';
import type { CalendarFormat, DistanceUnit, MdSettings } from '../lib/mdSettings';
import { saveStopEnds, type StopEnd, type StopEnds } from '../lib/mdPlanExtras';
import { useStopDistances } from '../lib/mdStopDistances';
import { StopDistance, StopDistanceButton } from '../components/MdStopDistances';
import { stopDateOf } from '../lib/mdStopDate';
import { mapsDirectionsUrl, mapsPlace } from '../lib/maps';
import { dayHeading, planDays } from '../lib/planDays';
import { useCountdown } from '../lib/countdown';
import { localDate } from '../lib/planner';
import { PlanAlbum } from '../components/PlanAlbum';
import { Face } from '../components/Face';
import type { PlanVenues } from '../components/PlanVenuesDialog';
import { CalendarDays, ChevronLeft, Check, X, Clock3, Navigation, Share2, Star, Pencil, Plus, Trash2, UserPlus, Users } from 'lucide-react';
import { StopCard } from '../components/StopCard';
import { DayPager } from '../components/TripDays';
import { EventDetailsEditor } from '../components/EventDetailsEditor';
import { Cohosts } from '../components/Cohosts';
import { EventCover } from '../components/EventCover';
import { RsvpForm } from '../components/RsvpForm';
import { PlanReminders } from '../components/PlanReminders';
import { readMyRsvp } from '../lib/myRsvp';
import { PrivacySwitch } from '../components/PrivacySwitch';
import { ShowInDiscover } from '../components/ShowInDiscover';
import { PrivateEvent } from '../components/PrivateEvent';
import { SavePlanButton } from '../components/SavePlanButton';
import { takeInvitePrompt } from '../lib/invitePrompt';
import { takePasswordPrompt } from '../lib/passwordPrompt';
import { startAfterStops } from '../lib/eventEdit';
import { EventPasswordDialog } from '../components/EventPassword';
import { JoinRequests } from '../components/JoinRequests';
import { RemovedGuests } from '../components/RemovedGuests';
import { buildInviteMessage, buildResendMessage, getShareUrl } from '../lib/invite';
import { ResendLinkDialog } from '../components/ResendLink';
import { resendFor, withoutApp, type Resend } from '../lib/resend';
import { useTwoStepShare } from '../lib/twoStepShare';
import { ShareLinkStep } from '../components/ShareLinkStep';
import { formatTime } from '../lib/time';
import { ALL_DAY_END, eventStart, isAllDay, isUntimed } from '../lib/allDay';
import { endDayNote } from '../lib/eventTiming';
import { NO_DATE_LABEL, isUndecided } from '../lib/noDate';
import { AddToCalendar } from '../components/AddToCalendar';
import { HostBadge } from '../components/Shared';
import { InviteFriendsModal } from '../components/InviteFriendsModal';
import { EventShareSheet } from '../components/EventShareSheet';
import { useAuth } from '../context/AuthContext';
import { planToCalendarEvent } from '../lib/calendar';
import { MdChecklist } from '../components/MdChecklist';
import { fetchPlanExtras, fetchSharedExtras, markChecklistItem, saveChecklist, type ChecklistItem, type ChecklistMark, type SharedChecklistItem } from '../lib/mdPlanExtras';
import { dropPage, keepPage, readPage } from '../lib/keptPages';
import { SharedChecklist } from '../components/SharedChecklist';
import { QuokkaLoading } from '../components/Quokka';
import { MdShowPassword } from '../components/MdShowPassword';
import { keepCached, peekCached } from '../lib/cache';
import { passwordIdeas } from '../lib/mdPassword';
import { useChecklistOn } from '../lib/eventChecklist';

const VenueReviewsDialog = lazy(() => import('../components/SponsoredVenues').then((m) => ({ default: m.VenueReviewsDialog })));

const ANSWERS_EVERY_MS = 15_000;

/** What is kept of an event, to show it straight away next time. */
type KeptEvent = { plan: Plan; stops: Stop[]; rsvps: Rsvp[]; cohosts: PlanCohost[] };

/**
 * The one event page (founder, 7 Dec): the host and co-hosts edit it in place,
 * and invited guests see the same page and RSVP on it. Someone opening an
 * invite link without the app gets it on its own, without Back.
 */
export function DashboardPage({
  id,
  problem = '', onBack, onEditPlan, onAlbum, onAgain, checklistView: mdChecklistView, offlineCopy = false, passwordHelp = false, noInviteMessage = false, shareLayouts, calendarItems = false, keepStopTimes = false, stopDate = false,
  stopEnds: wantsEnds = false, distanceUnits, calendarFormat, savedMessages = false,
}: {
  /** Something about who sees this plan that went wrong as it was made. */
  problem?: string;
  /** MD's Settings, tracker 29: open from this phone's copy when there's no internet. */
  offlineCopy?: boolean;
  /** MD's Settings, tracker 33: share the link without the invite message. */
  noInviteMessage?: boolean;
  /** MD's Settings, tracker 34: Quick Share with these layouts. */
  shareLayouts?: MdSettings;
  /** MD's Settings, tracker 35: the plan and each stop as calendar items. */
  calendarItems?: boolean;
  /** MD's Settings, tracker 36: changing the plan's times leaves the stop times alone. */
  keepStopTimes?: boolean;
  /** MD's Settings, tracker 37: a date for each stop. */
  stopDate?: boolean;
  /** MD's Settings, tracker 36: when you leave each stop. */
  stopEnds?: boolean;
  /** MD's Settings, tracker 36: Show distances, in these units; left out, there isn't one. */
  distanceUnits?: DistanceUnit;
  /** MD's Settings, tracker 35: what the calendar items say. */
  calendarFormat?: CalendarFormat;
  /** MD's Settings, tracker 34: sharing shows the link, a message box and your saved messages. */
  savedMessages?: boolean;
  /** MD's Settings, tracker 26: Show password, and password ideas. */
  passwordHelp?: boolean;
  /** MD's Settings, tracker 21: where the checklist shows; left out, there isn't one. */
  checklistView?: 'popup' | 'page';
  /** Opens this plan's album. */
  onAlbum?: (id: string) => void;
  /** A new plan with the same places. */
  onAgain?: PlanVenues;
  id: string;
  onBack?: () => void;
  onEditPlan?: (planId: string) => void;
}) {
  const { session, displayName } = useAuth();
  const userId = session?.user.id;
  const [kept] = useState(() => readPage<KeptEvent>('event', id, userId));
  // The last copy can be read but not changed: nobody should save over something newer they haven't seen.
  const [settled, setSettled] = useState(false);
  const [notUpdated, setNotUpdated] = useState(false);
  const [privacyError, setPrivacyError] = useState(problem);
  const [loadError, setLoadError] = useState(false);
  // Tracker 29: showing the phone's copy because the fresh one couldn't load.
  const [offline, setOffline] = useState(false);
  // Locked private event: null, or whether a password would open it.
  const [privateEvent, setPrivateEvent] = useState<{ hasPassword: boolean } | null>(null);
  const [reload, setReload] = useState(0);
  const [removing, setRemoving] = useState<string | null>(null);
  const [guestError, setGuestError] = useState('');
  const [removedCount, setRemovedCount] = useState(0);
  const [plan, setPlan] = useState<Plan | null>(kept?.plan ?? null);
  const [stops, setStops] = useState<Stop[]>(kept?.stops ?? []);
  const [rsvps, setRsvps] = useState<Rsvp[]>(kept?.rsvps ?? []);
  const [loading, setLoading] = useState(!kept);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  // Live sponsored venues: after the event, their stops can be reviewed for a credit.
  const [sponsored, setSponsored] = useState<SponsoredVenue[]>([]);
  const [reviewing, setReviewing] = useState<SponsoredVenue | null>(null);
  const [editingDetails, setEditingDetails] = useState(false);
  /** The date was picked or changed a moment ago: people without the app need the link again. */
  const [resend, setResend] = useState<Resend | null>(null);
  const [cohosts, setCohosts] = useState<PlanCohost[]>(kept?.cohosts ?? []);
  const [askPassword, setAskPassword] = useState(false);
  /** The plan was made a moment ago: its first question is who is coming. After the password, for a private one. */
  const [justMade, setJustMade] = useState(false), askWho = useRef(false);
  /** Decided once, so the page doesn't jump when they answer. */
  const answersFirst = useRef<boolean | null>(null);
  const linkShare = useTwoStepShare({ together: true });
  // MD's Settings, tracker 21. Not shown until read, so one that couldn't be read is never overwritten.
  const [checklist, setChecklist] = useState<ChecklistItem[] | null>(null);
  const [checklistState, setChecklistState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const checklistSaves = useRef(Promise.resolve());
  // Shown at once and saved one after another, so quick taps never undo each other. A failure shows what is really saved.
  const changeChecklist = (next: ChecklistItem[] | null): Promise<void> => {
    setChecklist(next);
    const saving = checklistSaves.current.then(() => saveChecklist(id, next));
    checklistSaves.current = saving.catch(() => undefined);
    return saving.catch(async (cause) => { await fetchPlanExtras(id).then((extras) => setChecklist(extras.checklist), () => {}); throw cause; });
  };
  // Tracker 36: when you leave each stop, from the same row as the checklist.
  const [ends, setEnds] = useState<StopEnds | null>(null);
  // The main app's Settings > Advanced settings > Event checklist (founder, 20 Dec) shows the same checklist, on the page,
  // when MD's own checklist switch is off. Either way it shows once.
  const checklistSetting = useChecklistOn();
  const checklistView = mdChecklistView ?? (checklistSetting ? 'page' : undefined);
  // Tracker 41: the host and co-hosts read the whole list; everyone else gets the shared items (and the stops' finish
  // times) from md_guest_checklist, signed in or not.
  const editsChecklist = !!session && !!plan && (plan.owner_id === session.user.id || cohosts.some((c) => c.user_id === session.user.id));
  const ready = !loading && !!plan;
  const wantsExtras = ready && editsChecklist && (!!checklistView || wantsEnds);
  const wantsShared = ready && (!editsChecklist || !!checklistView);
  const [sharedItems, setSharedItems] = useState<SharedChecklistItem[] | null>(null);
  const loadShared = useCallback(() => fetchSharedExtras(id).then((extras) => {
    setSharedItems(extras?.items ?? null);
    return extras;
  }), [id]);
  const markItem = async (itemId: string, mark: ChecklistMark) => {
    setSharedItems((items) => items?.map((item) => item.id !== itemId ? item : { ...item, mine: mark, done: item.contribute ? item.done || mark.done : mark.done }) ?? items);
    try { await markChecklistItem(id, itemId, mark); } finally { await loadShared().catch(() => undefined); }
  };
  const distances = useStopDistances(stops);
  const saveEnd = async (stopId: string, end: StopEnd) => {
    const next = { ...(ends ?? {}), [stopId]: end };
    setEnds(await saveStopEnds(id, next, stops.map((s) => s.id)));
  };
  useEffect(() => {
    setChecklist(null); setChecklistState('loading');
    if (!wantsExtras) return;
    let active = true;
    fetchPlanExtras(id).then((extras) => { if (active) { setChecklist(extras.checklist); setEnds(extras.stopEnds); setChecklistState('ready'); } }, () => { if (active) setChecklistState('failed'); });
    return () => { active = false; };
  }, [id, wantsExtras, reload]);
  useEffect(() => {
    setSharedItems(null);
    if (!wantsShared) return;
    let active = true;
    fetchSharedExtras(id).then((extras) => {
      if (!active || !extras) return;
      setSharedItems(extras.items);
      if (!editsChecklist) setEnds(extras.stopEnds);
    }, () => {});
    return () => { active = false; };
  }, [id, wantsShared, editsChecklist, reload]);


  // Counts down to the first stop (or 7pm when there are no times), the same
  // start the calendar export uses.
  const event = plan ? planToCalendarEvent(plan, stops) : null;
  const countdown = useCountdown(event ? event.start.toISOString() : '2099-01-01');
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const isOver = !!event && Date.now() >= event.end.getTime();
  const sponsoredFor = (stop: Stop) =>
    sponsored.find((v) => v.id === stop.venue_partner_id)
    ?? (stop.venue_partner_id ? undefined : sponsored.find((v) => v.business_name.trim().toLowerCase() === stop.name.trim().toLowerCase()));

  useEffect(() => {
    let active = true;
    // Tracker 29: the copy from last time, at once. Only for someone signed in: the copy belongs to their account.
    const copyKey = `md-plan:${id}`;
    const copy = offlineCopy && session ? peekCached<{ plan: Plan; stops: Stop[]; rsvps: Rsvp[] }>(copyKey) : undefined;
    if (copy?.plan) { setPlan(copy.plan); setStops(copy.stops); setRsvps(copy.rsvps); setLoading(false); }
    answersFirst.current = null;
    (async () => {
      setPrivateEvent(null); setLoadError(false); setNotUpdated(false);
      try {
        const [p, s, r] = await Promise.all([
          fetchPlan(id),
          fetchStops(id),
          fetchRsvps(id),
        ]);
        if (!active) return;
        setPlan(p); setSettled(true);
        if (!p) dropPage('event', id);
        // A plan just created as private asks its host for a password (founder, 10 Dec).
        // Then, and straight away for any other, who is coming (founder, 30 Dec 2026): a plan is made to be shared.
        const who = !!p && takeInvitePrompt(p.id);
        if (p && takePasswordPrompt(p.id)) { setAskPassword(true); askWho.current = who; } else if (who) setJustMade(true);
        setStops(sortStopsForNight(s));
        setRsvps(r);
        setOffline(false); setLoadError(false);
        if (offlineCopy && session && p) keepCached(copyKey, { plan: p, stops: sortStopsForNight(s), rsvps: r });
        fetchPlanCohosts(id).then((c) => { if (active) setCohosts(c); }, () => {});
        fetchSponsoredVenues().then((v) => { if (active) setSponsored(v); }, () => {});
      } catch (e) { if (active) { if (e instanceof PrivateEventError) { dropPage('event', id); setPlan(null); setPrivateEvent({ hasPassword: e.hasPassword }); } else if (kept) setNotUpdated(true); else if (copy?.plan) setOffline(true); else setLoadError(true); } } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the copy is read once per load; signing in or out reloads the page.
  }, [id, reload, kept]);
  // Every change made here is kept too, so the next visit never shows something older than what was last seen.
  useEffect(() => { if (settled && plan) keepPage<KeptEvent>('event', id, userId, { plan, stops, rsvps, cohosts }); }, [settled, id, userId, plan, stops, rsvps, cohosts]);

  // Answers come in while the page is open: the guest list is read again every so often, and when they come back to it.
  const watching = settled && !!userId && !!plan && !plan.canceled && !isOver;
  useEffect(() => {
    if (!watching) return;
    const read = () => { if (document.visibilityState === 'visible') fetchRsvps(id).then(setRsvps, () => {}); };
    const timer = window.setInterval(read, ANSWERS_EVERY_MS);
    document.addEventListener('visibilitychange', read);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', read); };
  }, [watching, id]);

  if (loading) {
    return <QuokkaLoading page />;
  }
  if (privateEvent) return <PrivateEvent planId={id} hasPassword={privateEvent.hasPassword} signedIn={!!session} onBack={onBack}
    onUnlocked={() => { setLoading(true); setReload((n) => n + 1); }} />;
  if (loadError) return <div className="ux-page"><p role="alert">Could not load this event.</p><button className="btn-outline mt-4" onClick={onBack}>Back to events</button></div>;
  if (!plan) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6 text-center">
        <p className="text-destructive-text">Plan not found.</p>
        <button onClick={onBack} className="mt-4 text-primary-text underline">
          Go back
        </button>
      </div>
    );
  }

  const confirmedCount = rsvps.filter((r) => r.status === 'in').length;

  const isHost = !!session && plan.owner_id === session.user.id;
  // Co-hosts (founder, 7 Dec) get the same edit controls; only the host manages co-hosts.
  const runsIt = isHost || (!!session && cohosts.some((c) => c.user_id === session.user.id));
  const canEdit = settled && runsIt, hostNow = settled && isHost;
  // Public (the default): guests can share the link and invite in-app friends. Private: only the host and co-hosts.
  const isPublic = plan.guests_can_invite !== false;
  const canShare = runsIt || isPublic;
  const canInviteInApp = runsIt || (!!session && isPublic);
  const reloadRsvps = () => { void fetchRsvps(id).then(setRsvps, () => {}); };
  // Private events: the host or a co-host can remove a guest, which also takes away their access (founder, 8 Dec).
  const canRemoveGuests = canEdit && !isPublic;
  const removeGuest = async (r: Rsvp) => {
    if (removing !== r.id) { setRemoving(r.id); setGuestError(''); return; }
    try { await removePlanGuest(r.id); setRsvps((list) => list.filter((x) => x.id !== r.id)); setRemoving(null); setRemovedCount((n) => n + 1); }
    catch (e) { setGuestError(e instanceof Error ? e.message : 'Could not remove this guest.'); }
  };
  const setPublic = async (value: boolean) => {
    setPrivacyError('');
    const before = plan;
    setPlan({ ...plan, guests_can_invite: value });
    try {
      setPlan(await updatePlan(plan.id, { guests_can_invite: value }));
      // Going private asks for a password in a pop-up (founder, 8 Dec).
      if (!value && isHost) setAskPassword(true);
    }
    catch { setPlan(before); setPrivacyError('Could not change who can invite. Please try again.'); }
  };
  const setShown = async (value: boolean) => {
    setPrivacyError('');
    const before = plan;
    const shown = { show_to_friends: value, ...(plan.open_to_friends !== undefined ? { open_to_friends: value } : {}) };
    setPlan({ ...plan, ...shown });
    try { setPlan(await updatePlan(plan.id, shown)); }
    catch { setPlan(before); setPrivacyError('Could not change what friends see. Please try again.'); }
  };
  // The invite pop-up's orange "Share link": the warm message, then the link (two steps, one tap).
  const shareLink = () => {
    setInviteOpen(false); setJustMade(false);
    void linkShare.start({ title: plan.title, text: noInviteMessage ? '' : buildInviteMessage(plan, { time: isAllDay(plan, stops) ? null : eventStart(plan, stops) }), url: getShareUrl(plan.id) });
  };
  const sendAgain = () => {
    if (!resend) return;
    setResend(null);
    void linkShare.start({ title: plan.title, text: buildResendMessage(plan, resend, isAllDay(plan, stops) ? null : eventStart(plan, stops)), url: getShareUrl(plan.id) });
  };
  const allDay = isAllDay(plan, stops);
  // No date yet: no countdown, nothing to put in a calendar.
  const undecided = isUndecided(plan), waiting = rsvps.filter((r) => r.status === 'in' && !r.is_host).length;
  const mine = rsvps.find((r) => !!session && r.auth_uid === session.user.id), cameAlong = mine?.status === 'in', saidYes = readMyRsvp(plan.id)?.status === 'in';
  const after = isOver && !undecided && !plan.canceled;
  answersFirst.current ??= !runsIt && !plan.canceled && (!mine || mine.status === 'pending' || !!mine.confirm_needed);
  // How long to go, in the days people count: tomorrow is tomorrow, not "in 1 day".
  const daysToGo = Math.round((parseLocalDate(plan.date).getTime() - parseLocalDate(localDate()).getTime()) / 86_400_000);
  const toGo = undecided || plan.canceled || isOver ? null : countdown.isPast ? "It's on now!" : daysToGo > 1 ? `In ${plural(daysToGo, 'day')}` : daysToGo === 1 ? 'Tomorrow'
    : countdown.hours ? `Today, in ${plural(countdown.hours, 'hour')}` : `Today, in ${plural(countdown.minutes, 'minute')}`;
  const goAgain = () => { const [one, ...others] = stops.map((s) => ({ name: s.name, address: s.address, type: 'activity' as const, link: s.vibe_link })); onAgain?.(one, others); };
  const dayStops = new Map<number, Stop[]>();
  for (const s of stops) dayStops.set(s.day ?? 1, [...(dayStops.get(s.day ?? 1) ?? []), s]);
  const trip = planDays(plan, stops) > 1 && stops.some((s) => (s.day ?? 1) > 1);
  // A trip's stops don't fit on one route: each day has its own link.
  const navUrl = trip ? null : mapsDirectionsUrl(stops.map(mapsPlace), plan.location);

  // After a time change the itinerary goes back into time order, and that order is
  // stored so Edit plan, sharing and Maps agree (founder, 7 Dec). Late-night stops stay last.
  const saveOrder = async (next: Stop[]) => {
    const ordered = sortStopsForNight(next).map((s, i) => ({ ...s, sort_order: i }));
    setStops(ordered);
    if (canEdit && next.some((s, i) => s.id !== ordered[i]?.id)) await reorderStops(plan.id, ordered.map((s) => s.id)).catch(() => {});
  };
  /** The plan starts when its first place does, until the host chooses another start. */
  const followStart = async (next: Stop[]) => {
    const change = startAfterStops(plan, stops, next);
    if (change) await updatePlan(plan.id, change).then((now) => { setPlan(now); setResend(resendFor(plan, now, rsvps)); }, () => {});
  };
  const handleStopSaved = (updated: Stop) => {
    const next = stops.map((s) => (s.id === updated.id ? updated : s));
    void saveOrder(next); void followStart(next);
  };
  // A quick way to drop a stop without opening Edit plan; a plan keeps at least one stop.
  const removeStop = async (stop: Stop) => {
    await deleteStop(stop.id);
    const next = stops.filter((s) => s.id !== stop.id);
    await saveOrder(next); await followStart(next);
  };
  const stopRow = (stop: Stop, i: number) => {
    const venue = isOver ? sponsoredFor(stop) : undefined;
    return (
      <div key={stop.id}>
        <StopCard stop={stop} index={i} onSaved={handleStopSaved} canEdit={canEdit} untimed={isUntimed(plan, stop)}
          end={wantsEnds && ends ? { value: ends[stop.id] ?? {}, date: undecided ? '' : stopDateOf(plan, stop), onSave: (end: StopEnd) => saveEnd(stop.id, end) } : undefined}
          dateEdit={stopDate && canEdit ? { plan, stops, onChanged: (r) => { setPlan(r.plan); void saveOrder(r.stops); } } : undefined} onRemove={canEdit && stops.length > 1 ? () => removeStop(stop) : undefined}>
          {distanceUnits && <StopDistance stops={stops} index={stops.indexOf(stop)} state={distances.state} units={distanceUnits} onToggle={() => void distances.toggle()} />}
        </StopCard>
        {venue?.can_review && (
          <button onClick={() => setReviewing(venue)} className={`${venue.reviewed_by_me ? 'btn-outline' : 'btn-secondary'} mt-2 w-full`}>
            <Star size={18} /> {venue.reviewed_by_me ? 'See your review' : 'Leave a review · earn 1 credit'}
          </button>
        )}
      </div>
    );
  };

  const rsvpList = (
        <div className="mt-6">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-heading text-foreground">{after ? 'Who went' : 'RSVP'}</h2>
            {!after && <div className="flex shrink-0 items-center gap-1">
              <span className="text-label text-foreground tabular-nums">{confirmedCount}/{rsvps.length} confirmed</span>
              {canInviteInApp && <button type="button" className="btn-ai-soft btn-sm ml-2" onClick={() => setInviteOpen(true)} aria-label="Invite friends"><UserPlus size={16} aria-hidden />Invite</button>}
            </div>}
          </div>
          {after && !canRemoveGuests ? confirmedCount === 0 ? <p className="text-small text-muted-foreground">Nobody said yes in the app.</p>
            : <ul className="flex flex-wrap gap-2">{rsvps.filter((r) => r.status === 'in').map((r) => <li key={r.id} className="flex min-h-11 max-w-full items-center gap-2 rounded-full border border-border bg-card py-1 pl-1.5 pr-4 text-small font-semibold">
              <Face name={r.name} className="size-8 shrink-0 text-small" /><span className="min-w-0 truncate">{r.name}</span></li>)}</ul>
          : rsvps.length === 0 ? (
            <p className="text-sm text-muted-foreground">No RSVPs yet.</p>
          ) : (
            <ul className="space-y-2">
              {rsvps.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center justify-between rounded-xl border border-border bg-background px-4 py-3"
                >
                  <div>
                    <span className="font-medium text-foreground">{r.name}</span>
                    {r.is_host && <HostBadge />}
                    {r.status === 'declined' && r.decline_reason && (
                      <p className="text-xs text-muted-foreground">"{r.decline_reason}"</p>
                    )}
                  </div>
                  {r.status === 'in' && (
                    <span className="inline-flex items-center gap-1 text-sm font-medium text-success">
                      <Check size={16} /> In
                    </span>
                  )}
                  {r.status === 'declined' && (
                    <span className="inline-flex items-center gap-1 text-sm font-medium text-destructive-text">
                      <X size={16} /> Can't make it
                    </span>
                  )}
                  {r.status === 'maybe' && <span className="text-sm font-medium text-muted-foreground">Maybe</span>}
                  {r.status === 'pending' && (
                    <span className="inline-flex items-center gap-1 text-sm font-medium text-warning">
                      <Clock3 size={16} /> Pending
                    </span>
                  )}
                  {canRemoveGuests && !r.is_host && (removing === r.id
                    ? <span className="ml-2 flex shrink-0 gap-1">
                      <button className="btn-destructive btn-sm" onClick={() => void removeGuest(r)}>Remove</button>
                      <button className="btn-ghost btn-sm" onClick={() => setRemoving(null)}>Keep</button>
                    </span>
                    : <button className="btn-ghost ml-1 size-11 shrink-0 p-0 text-destructive-text" aria-label={`Remove ${r.name} from this event`} onClick={() => void removeGuest(r)}><Trash2 size={16} /></button>)}
                </li>
              ))}
            </ul>
          )}
          {canEdit && !after && <JoinRequests planId={plan.id} />}
          {canRemoveGuests && <RemovedGuests planId={plan.id} refreshKey={removedCount} />}
          <ShareLinkStep share={linkShare} className="mt-3" />
          {guestError && <p role="alert" className="mt-2 text-small text-destructive-text">{guestError}</p>}
          {/* Guests answer right here; the list above updates for everyone. */}
          {!isHost && !after && <RsvpForm plan={plan} stops={stops} signedInName={session ? displayName || undefined : undefined} onAnswered={reloadRsvps} confirmIds={rsvps.filter((r) => r.confirm_needed).map((r) => r.id)} />}
          {session && !after && !plan.canceled && !undecided && (runsIt || cameAlong || readMyRsvp(plan.id)?.status === 'in') && <PlanReminders planId={plan.id} timed={!allDay} />}
          {!runsIt && !plan.canceled && !after && <SavePlanButton planId={plan.id} signedIn={!!session} />}
        </div>
  );
  /** The plan starts there, at its own start: said once more only when that is not simply the first place's time. */
  const meetTime = plan.location && !allDay && eventStart(plan, stops) !== (stops[0] && !isUntimed(plan, stops[0]) ? stops[0].time.slice(0, 5) : undefined) ? eventStart(plan, stops) : undefined;
  const itinerary = (
        <div className="mt-6">
          <h2 className="mb-3 text-heading text-foreground">{after ? 'Where you went' : 'The plan'}</h2>
          {plan.location && <div className="mb-3 flex items-center gap-3 rounded-lg border border-border bg-card p-2">
            <span className="grid size-16 shrink-0 place-items-center rounded-md bg-ai-soft text-ai" aria-hidden><Users size={24} /></span>
            <div className="min-w-0 flex-1">{meetTime && <p className="text-small font-semibold text-primary-text tabular-nums">{formatTime(meetTime)}</p>}
              <p className="text-small text-muted-foreground">Meet first</p><p className="line-clamp-2 text-label [overflow-wrap:anywhere]">{plan.location}</p></div>
            <a className="grid size-11 shrink-0 place-items-center rounded-full text-info" href={mapsDirectionsUrl([plan.location]) ?? undefined} target="_blank" rel="noreferrer" aria-label="Directions to where you meet"><Navigation size={20} aria-hidden /></a>
          </div>}
          {distanceUnits && stops.length > 0 && <StopDistanceButton state={distances.state} onShow={() => void distances.show()} onHide={distances.hide} />}
          {/* Several days sit side by side, each with its own numbers and directions. */}
          {trip ? <DayPager days={Array.from({ length: planDays(plan, stops) }, (_, i) => ({ stops: dayStops.get(i + 1) ?? [] }))} date={undecided ? null : plan.date} render={(day) => {
            const own = dayStops.get(day) ?? [];
            const dayUrl = mapsDirectionsUrl(own.map(mapsPlace), null);
            return <>
              <div className="mb-2 flex min-h-11 items-center justify-between gap-3">
                <h3 className="text-subheading text-foreground">{dayHeading(undecided ? null : plan.date, day)}</h3>
                {dayUrl && <a className="btn-ghost btn-sm shrink-0 text-info" href={dayUrl} target="_blank" rel="noreferrer" aria-label={`Directions for day ${day}`}><Navigation size={16} aria-hidden />Directions</a>}
              </div>
              {own.length ? <div className="space-y-3">{own.map(stopRow)}</div>
                : <p className="rounded-lg border border-dashed border-border p-4 text-small text-muted-foreground">A free day to explore.</p>}
            </>;
          }} /> : <div className="space-y-3">{stops.map(stopRow)}</div>}
          {canEdit && !after && onEditPlan && <button className="btn-outline mt-3 w-full" onClick={() => onEditPlan(plan.id)}><Plus size={18} /> Add or change stops</button>}
        </div>
  );

  return (
    <div className="ux-page ux-narrow event-summary-page relative">
      {onBack && <button
        onClick={onBack}
        aria-label="Back"
        className="fixed left-4 top-[calc(env(safe-area-inset-top,0px)+1rem)] z-30 page-round shadow-1 lg:left-[calc(16rem+1rem)]"
      >
        <ChevronLeft size={24} aria-hidden />
      </button>}

      <div className="mx-auto w-full">
        {notUpdated && <div role="status" className="mb-4 flex items-center justify-between gap-3 rounded-md bg-muted px-4 py-2 text-small text-foreground">
          <span className="min-w-0">This is your last copy. The event couldn’t be updated.</span>
          <button type="button" className="btn-ghost btn-sm shrink-0" onClick={() => setReload((n) => n + 1)}>Try again</button>
        </div>}
        {/* Header. Everything below is edited in place by the host (founder, 7 Dec): no separate edit page. */}
        <EventCover plan={plan} stops={stops} canEdit={canEdit} onChange={setPlan} />
        {offline && <div role="status" className="mb-4 flex items-center justify-between gap-3 rounded-md bg-warning-soft px-4 py-3 text-small text-foreground">
          <span className="min-w-0">Couldn't refresh. This is the copy saved on your phone. Check your internet.</span>
          <button type="button" className="btn-outline btn-sm shrink-0" onClick={() => setReload((n) => n + 1)}>Retry</button>
        </div>}
        {plan.canceled && <p role="status" className="mb-4 rounded-md bg-destructive-soft px-4 py-3 text-center font-semibold text-destructive-text">This event has been canceled by the host.</p>}
        {editingDetails ? <EventDetailsEditor keepStopTimes={keepStopTimes} plan={plan} stops={stops} onCancel={() => setEditingDetails(false)} passwordPlanId={isHost && !isPublic ? plan.id : undefined}
          onSaved={(r) => { setResend(resendFor(plan, r.plan, rsvps)); setPlan(r.plan); setEditingDetails(false); void saveOrder(r.stops); }} /> :
        <div className="relative rounded-lg border border-border bg-card p-5">
          {canEdit && <button className="ux-icon absolute right-3 top-3 text-primary-text" onClick={() => setEditingDetails(true)} aria-label="Edit date and time"><Pencil size={16} /></button>}
          {/* Date on top, a little bigger than the time (founder, 8 Dec); the name is on the cover. */}
          <p className={`text-heading text-foreground ${canEdit ? 'pr-12' : ''}`}>{undecided ? NO_DATE_LABEL : parseLocalDate(plan.date).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
          {undecided && canEdit && waiting > 0 && <p className="mt-1 text-small text-muted-foreground">{waiting === 1 ? '1 person is in and waiting for a date.' : `${waiting} people are in and waiting for a date.`}</p>}
          {undecided && canEdit && <button type="button" className={`${waiting ? 'btn-ai-soft' : 'btn-outline'} btn-sm mt-3`} onClick={() => setEditingDetails(true)}><CalendarDays size={16} aria-hidden />Pick a date</button>}
          {!(undecided && allDay) && <p className="mt-1 text-body text-primary-text tabular-nums">{allDay ? `All day${endDayNote(plan.date, plan.end_date).replace(/^ \((.*)\)$/, ' to $1').replace('next day', 'the next day')}` : <>{eventStart(plan, stops) ? formatTime(eventStart(plan, stops)!) : 'Time to be agreed'}{plan.end_time && (plan.end_time.startsWith(ALL_DAY_END) ? endDayNote(plan.date, plan.end_date).replace(/^ \((.*)\)$/, ' to $1').replace('next day', 'the next day') : ` – ${formatTime(plan.end_time)}${endDayNote(plan.date, plan.end_date)}`)}</>}</p>}
          {toGo && <p className="mt-1 text-label">{toGo}</p>}
          {plan.host_name && <p className="mt-1 text-small text-muted-foreground">Hosted by <span className="font-semibold text-foreground">{plan.host_name}</span></p>}
        </div>}

        {/* Before the day: what is happening, then who is coming. Someone who still has to answer does that first. Afterwards the
            album leads, then who went (founder, 26 Dec 2026). */}
        {after && session && (runsIt || cameAlong) && onAlbum && <PlanAlbum key={plan.id} plan={plan} stops={stops} rsvps={rsvps} userId={session.user.id} onAlbum={onAlbum} onAgain={onAgain && stops.length > 0 ? goAgain : undefined} />}
        {(after || answersFirst.current) && rsvpList}
        {itinerary}
        {!after && !answersFirst.current && rsvpList}

        {/* Co-hosts sit right under the event's details (founder, 7 Dec). */}
        <Cohosts planId={plan.id} cohosts={cohosts} isHost={hostNow} myId={session?.user.id} onChange={setCohosts}
          trailing={hostNow ? <PrivacySwitch isPublic={isPublic} onChange={(v) => void setPublic(v)} /> : undefined} />
        {hostNow && isPublic && !after && !plan.canceled && plan.show_to_friends !== undefined && <div className="mt-3"><ShowInDiscover checked={plan.show_to_friends} nameOnly={!plan.open_to_friends} onChange={(v) => void setShown(v)} /></div>}
        {passwordHelp && hostNow && !isPublic && !plan.canceled && <MdShowPassword planId={plan.id} onSetOne={() => setAskPassword(true)} />}
        {privacyError && <p role="alert" className="mt-2 text-small text-destructive-text">{privacyError}</p>}

        {plan.event_info && <section className="mt-4 rounded-lg border border-border bg-card p-5">
          <h2 className="text-subheading text-foreground">Event info</h2>
          <p className="mt-2 whitespace-pre-line break-words text-body text-foreground">{plan.event_info}</p>
        </section>}

        {checklistView && editsChecklist && checklistState === 'ready' && <MdChecklist items={checklist} view={checklistView} canEdit={canEdit}
          onSave={changeChecklist} shared={sharedItems} onMark={markItem} title={plan.title} link={getShareUrl(plan.id)} owner={session?.user.id} />}
        {checklistView && !editsChecklist && !!session && <MdChecklist items={null} view={checklistView} canEdit={false} onSave={changeChecklist}
          shared={sharedItems} onMark={markItem} title={plan.title} link={getShareUrl(plan.id)} owner={session.user.id} />}
        {(!checklistView || !session) && !editsChecklist && sharedItems && <SharedChecklist items={sharedItems} />}
        {editsChecklist && !!checklistView && checklistState === 'failed' && <p role="status" className="mt-4 text-small text-muted-foreground">The checklist couldn't load. Close this event and open it again.</p>}

        {reviewing && (
          <Suspense fallback={null}>
            <VenueReviewsDialog
              venue={reviewing}
              onClose={() => setReviewing(null)}
              onChanged={() => fetchSponsoredVenues().then(setSponsored, () => {})}
            />
          </Suspense>
        )}

        {/* Action buttons */}
        <div className="mt-8 space-y-3">
          {/* No address yet, nothing to open (founder, 10 Dec). */}
          {navUrl && <a
            href={navUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-outline w-full"
          >
            <Navigation size={18} /> Open in Maps
          </a>}
          {/* A guest who said yes has it on their answer. */}
          {!undecided && !after && (isHost || !saidYes) && <AddToCalendar plan={plan} stops={stops} tone="purple" items={calendarItems} format={calendarFormat} ends={ends ?? undefined} />}
          {canShare && !plan.canceled && <button
            onClick={() => setShareOpen(true)}
            className="btn-primary w-full"
          >
            <Share2 size={18} /> {runsIt ? 'Share your plan' : 'Share this plan'}
          </button>}
        </div>
      </div>

      {canInviteInApp && <InviteFriendsModal open={inviteOpen || justMade} justMade={justMade} onClose={() => { setInviteOpen(false); setJustMade(false); }} planId={id}
        onShareLink={canShare && !plan.canceled ? shareLink : undefined} />}
      {canEdit && <ResendLinkDialog why={resend} names={withoutApp(rsvps)} onSend={sendAgain} onClose={() => setResend(null)} />}
      {isHost && <EventPasswordDialog planId={plan.id} open={askPassword} onClose={() => { setAskPassword(false); if (askWho.current) { askWho.current = false; setJustMade(true); } }} ideas={passwordHelp ? passwordIdeas(plan) : undefined} />}
      {canShare && <EventShareSheet open={shareOpen} onClose={() => setShareOpen(false)} plan={plan} stops={stops} allowInvite={canInviteInApp}
        noMessage={noInviteMessage} layouts={shareLayouts} savedMessages={savedMessages} passwordPlanId={isHost && !isPublic ? plan.id : undefined} />}
    </div>
  );
}
