import { lazy, Suspense, useEffect, useRef, useState } from 'react';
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
import { mapsDirectionsUrl } from '../lib/maps';
import { useCountdown } from '../lib/countdown';
import { CalendarDays, ChevronLeft, Clock, Check, X, Clock3, Navigation, Share2, MailPlus, Star, Pencil, Plus, Trash2 } from 'lucide-react';
import { StopCard } from '../components/StopCard';
import { EventDetailsEditor } from '../components/EventDetailsEditor';
import { Cohosts } from '../components/Cohosts';
import { EventCover } from '../components/EventCover';
import { RsvpForm } from '../components/RsvpForm';
import { PrivacySwitch } from '../components/PrivacySwitch';
import { PrivateEvent } from '../components/PrivateEvent';
import { SavePlanButton } from '../components/SavePlanButton';
import { takePasswordPrompt } from '../lib/passwordPrompt';
import { EventPasswordDialog } from '../components/EventPassword';
import { RemovedGuests } from '../components/RemovedGuests';
import { buildInviteMessage, getShareUrl } from '../lib/invite';
import { useTwoStepShare } from '../lib/twoStepShare';
import { ShareLinkStep } from '../components/ShareLinkStep';
import { formatTime } from '../lib/time';
import { isAllDay, isUntimed } from '../lib/allDay';
import { endDayNote } from '../lib/eventTiming';
import { NO_DATE_LABEL, isUndecided } from '../lib/noDate';
import { AddToCalendar } from '../components/AddToCalendar';
import { HostBadge } from '../components/Shared';
import { InviteFriendsModal } from '../components/InviteFriendsModal';
import { EventShareSheet } from '../components/EventShareSheet';
import { useAuth } from '../context/AuthContext';
import { planToCalendarEvent } from '../lib/calendar';
import { MdChecklist } from '../components/MdChecklist';
import { endFor, fetchPlanExtras, saveChecklist, saveStopDays, shiftDays, shortDay, withDays, type ChecklistItem, type StopDays } from '../lib/mdPlanExtras';
import { QuokkaLoading } from '../components/Quokka';

const VenueReviewsDialog = lazy(() => import('../components/SponsoredVenues').then((m) => ({ default: m.VenueReviewsDialog })));

/**
 * The one event page (founder, 7 Dec): the host and co-hosts edit it in place,
 * and invited guests see the same page and RSVP on it. Someone opening an
 * invite link without the app gets it on its own, without Back.
 */
export function DashboardPage({
  id,
  onBack, onEditPlan, stopDates = false, checklistView,
}: {
  /** MD's Settings, tracker 19: stops have their own days. */
  stopDates?: boolean;
  /** MD's Settings, tracker 21: where the checklist shows; left out, there isn't one. */
  checklistView?: 'popup' | 'page';
  id: string;
  onBack?: () => void;
  onEditPlan?: (planId: string) => void;
}) {
  const { session, displayName } = useAuth();
  const [privacyError, setPrivacyError] = useState('');
  const [loadError, setLoadError] = useState(false);
  // Locked private event: null, or whether a password would open it.
  const [privateEvent, setPrivateEvent] = useState<{ hasPassword: boolean } | null>(null);
  const [reload, setReload] = useState(0);
  const [removing, setRemoving] = useState<string | null>(null);
  const [guestError, setGuestError] = useState('');
  const [removedCount, setRemovedCount] = useState(0);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [stops, setStops] = useState<Stop[]>([]);
  const [rsvps, setRsvps] = useState<Rsvp[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  // Live sponsored venues: after the event, their stops can be reviewed for a credit.
  const [sponsored, setSponsored] = useState<SponsoredVenue[]>([]);
  const [reviewing, setReviewing] = useState<SponsoredVenue | null>(null);
  const [editingDetails, setEditingDetails] = useState(false);
  const [cohosts, setCohosts] = useState<PlanCohost[]>([]);
  const [askPassword, setAskPassword] = useState(false);
  const linkShare = useTwoStepShare({ together: true });
  // MD's Settings, trackers 19 and 21. Null until read, so something that couldn't be read is never overwritten.
  const [days, setDays] = useState<StopDays | null>(null);
  const [checklist, setChecklist] = useState<ChecklistItem[] | null>(null);
  const [extrasFailed, setExtrasFailed] = useState(false);
  const checklistSaves = useRef(Promise.resolve());
  // Shown at once and saved one after another, so quick taps never undo each other. A failure shows what is really saved.
  const changeChecklist = (next: ChecklistItem[] | null): Promise<void> => {
    setChecklist(next);
    const saving = checklistSaves.current.then(() => saveChecklist(id, next));
    checklistSaves.current = saving.catch(() => undefined);
    return saving.catch(async (cause) => { await fetchPlanExtras(id).then((extras) => setChecklist(extras.checklist), () => {}); throw cause; });
  };
  const wantsExtras = !!session && (stopDates || !!checklistView);
  useEffect(() => {
    setDays(null); setChecklist(null); setExtrasFailed(false);
    if (!wantsExtras) return;
    let active = true;
    fetchPlanExtras(id).then((extras) => { if (active) { setDays(extras.days); setChecklist(extras.checklist); } }, () => { if (active) setExtrasFailed(true); });
    return () => { active = false; };
  }, [id, wantsExtras, reload]);


  // Counts down to the first stop (or 7pm when there are no times), the same
  // start the calendar export uses.
  const dated = stopDates ? days : null;
  // What the page shows: with days, in day order and without the times of stops that have none.
  const shown: (Stop & { day?: string; no_time?: boolean })[] = dated && plan ? withDays(stops, dated, plan.date) : stops;
  const event = plan ? planToCalendarEvent(plan, shown) : null;
  const countdown = useCountdown(event ? event.start.toISOString() : '2099-01-01');
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const isOver = !!event && Date.now() >= event.end.getTime();
  const sponsoredFor = (stop: Stop) =>
    sponsored.find((v) => v.id === stop.venue_partner_id)
    ?? (stop.venue_partner_id ? undefined : sponsored.find((v) => v.business_name.trim().toLowerCase() === stop.name.trim().toLowerCase()));
  const reviewable = isOver ? stops.map(sponsoredFor).filter((v): v is SponsoredVenue => !!v && v.can_review) : [];

  useEffect(() => {
    let active = true;
    (async () => {
      setPrivateEvent(null);
      try {
        const [p, s, r] = await Promise.all([
          fetchPlan(id),
          fetchStops(id),
          fetchRsvps(id),
        ]);
        if (!active) return;
        setPlan(p);
        // A plan just created as private asks its host for a password (founder, 10 Dec).
        if (p && takePasswordPrompt(p.id)) setAskPassword(true);
        setStops(sortStopsForNight(s));
        setRsvps(r);
        fetchPlanCohosts(id).then((c) => { if (active) setCohosts(c); }, () => {});
        fetchSponsoredVenues().then((v) => { if (active) setSponsored(v); }, () => {});
      } catch (e) { if (active) { if (e instanceof PrivateEventError) setPrivateEvent({ hasPassword: e.hasPassword }); else setLoadError(true); } } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id, reload]);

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
  const canEdit = isHost || (!!session && cohosts.some((c) => c.user_id === session.user.id));
  // Public (the default): guests can share the link and invite in-app friends. Private: only the host and co-hosts.
  const isPublic = plan.guests_can_invite !== false;
  const canShare = canEdit || isPublic;
  const canInviteInApp = canEdit || (!!session && isPublic);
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
  // The invite pop-up's orange "Share link": the warm message, then the link (two steps, one tap).
  const shareLink = () => {
    setInviteOpen(false);
    void linkShare.start({ title: plan.title, text: buildInviteMessage(plan, { time: isAllDay(plan, shown) || shown[0]?.no_time ? null : shown[0]?.time }), url: getShareUrl(plan.id) });
  };
  const allDay = isAllDay(plan, shown);
  // No date yet: no countdown, nothing to put in a calendar.
  const undecided = isUndecided(plan);
  const severalDays = new Set(shown.map((s) => s.day)).size > 1;
  const navUrl = mapsDirectionsUrl(shown.map((s) => s.address), plan.location);

  // After a time change the itinerary goes back into time order, and that order is
  // stored so Edit plan, sharing and Maps agree (founder, 7 Dec). Late-night stops stay last.
  const saveOrder = async (next: Stop[], nextDays = dated, date = plan.date) => {
    const ordered = (nextDays ? withDays(next, nextDays, date) : sortStopsForNight(next)).map((s, i) => ({ ...s, sort_order: i }));
    setStops(ordered);
    if (canEdit && next.some((s, i) => s.id !== ordered[i]?.id)) await reorderStops(plan.id, ordered.map((s) => s.id)).catch(() => {});
  };
  const keepDays = async (next: StopDays) => {
    try { await saveStopDays(plan.id, next); } catch { throw new Error("Couldn't save the date. Check your internet and try again."); }
    setDays(next);
  };
  const handleStopSaved = async (updated: Stop, when?: { date: string; noTime: boolean }) => {
    const next = stops.map((s) => (s.id === updated.id ? updated : s));
    if (!when || !dated) { void saveOrder(next); return; }
    // On the first day it keeps no date of its own, so it follows the event if that moves.
    const nextDays = { ...dated, [updated.id]: { date: when.date === plan.date ? undefined : when.date, noTime: when.noTime } };
    await keepDays(nextDays);
    const longer = endFor(plan.date, plan.end_date, plan.end_time, [when.date]);
    if (longer) setPlan(await updatePlan(plan.id, longer));
    await saveOrder(next, nextDays);
  };
  // A quick way to drop a stop without opening Edit plan; a plan keeps at least one stop.
  const removeStop = async (stop: Stop) => {
    await deleteStop(stop.id);
    await saveOrder(stops.filter((s) => s.id !== stop.id));
  };

  return (
    <div className="ux-page event-summary-page relative">
      {onBack && <button
        onClick={onBack}
        aria-label="Back"
        className="fixed left-4 top-[calc(env(safe-area-inset-top,0px)+1rem)] z-30 flex size-11 items-center justify-center rounded-full bg-card/90 text-foreground shadow-1 transition-colors hover:bg-muted active:scale-95 lg:left-[calc(16rem+1rem)]"
      >
        <ChevronLeft size={28} strokeWidth={2.5} />
      </button>}

      <div className="mx-auto w-full">
        {/* Header. Everything below is edited in place by the host (founder, 7 Dec): no separate edit page. */}
        <EventCover plan={plan} canEdit={canEdit} onChange={setPlan} />
        {plan.canceled && <p role="status" className="mb-4 rounded-md bg-destructive-soft px-4 py-3 text-center font-semibold text-destructive-text">This event has been canceled by the host.</p>}
        {editingDetails ? <EventDetailsEditor plan={plan} stops={shown} onCancel={() => setEditingDetails(false)} passwordPlanId={isHost && !isPublic ? plan.id : undefined}
          onSaved={(r) => {
            setPlan(r.plan); setEditingDetails(false);
            // Moving the event moves its stops' days with it.
            const moved = dated ? shiftDays(dated, plan.date, r.plan.date) : null;
            if (moved && moved !== dated) void keepDays(moved).catch(() => setGuestError("The event moved, but its stops' dates didn't save. Check them in the itinerary."));
            void saveOrder(r.stops, moved, r.plan.date);
          }} /> :
        <div className="relative rounded-lg border border-border bg-card p-5">
          {canEdit && <button className="ux-icon absolute right-3 top-3 text-primary-text" onClick={() => setEditingDetails(true)} aria-label="Edit date and time"><Pencil size={16} /></button>}
          {/* Date on top, a little bigger than the time (founder, 8 Dec); the name is on the cover. */}
          <p className={`text-heading text-foreground ${canEdit ? 'pr-12' : ''}`}>{undecided ? NO_DATE_LABEL : parseLocalDate(plan.date).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
          {undecided && canEdit && <button type="button" className="btn-outline btn-sm mt-3" onClick={() => setEditingDetails(true)}><CalendarDays size={16} aria-hidden />Pick a date</button>}
          {!(undecided && allDay) && <p className="mt-1 text-body text-primary-text tabular-nums">{allDay ? `All day${endDayNote(plan.date, plan.end_date).replace(/^ \((.*)\)$/, ' to $1').replace('next day', 'the next day')}` : <>{shown[0]?.time && !shown[0].no_time ? formatTime(shown[0].time) : shown[0]?.no_time ? 'No set start time' : 'Time to be agreed'}{plan.end_time && ` – ${formatTime(plan.end_time)}${endDayNote(plan.date, plan.end_date)}`}</>}</p>}
          {plan.location && <p className="mt-3 text-small text-muted-foreground">Meet up: {plan.location}</p>}
          {plan.host_name && <p className="mt-1 text-small text-muted-foreground">Hosted by <span className="font-semibold text-foreground">{plan.host_name}</span></p>}
        </div>}

        {/* Co-hosts sit right under the event's details (founder, 7 Dec). */}
        <Cohosts planId={plan.id} cohosts={cohosts} isHost={isHost} myId={session?.user.id} onChange={setCohosts}
          trailing={isHost ? <PrivacySwitch isPublic={isPublic} onChange={(v) => void setPublic(v)} /> : undefined} />
        {privacyError && <p role="alert" className="mt-2 text-small text-destructive-text">{privacyError}</p>}

        {plan.event_info && <section className="mt-4 rounded-lg border border-border bg-card p-5">
          <h2 className="text-subheading text-foreground">Event info</h2>
          <p className="mt-2 whitespace-pre-line break-words text-body text-foreground">{plan.event_info}</p>
        </section>}

        {checklistView && !extrasFailed && days && <MdChecklist items={checklist} view={checklistView} canEdit={canEdit}
          onSave={changeChecklist} />}
        {wantsExtras && canEdit && extrasFailed && <p role="status" className="mt-4 text-small text-muted-foreground">{[stopDates && 'Dates for stops', checklistView && 'The checklist'].filter(Boolean).join(' and ')} couldn't load. Close this event and open it again.</p>}

        {/* Countdown: the date and time are already on the card above. */}
        {!undecided && <div className="mt-4 rounded-lg border border-border bg-card p-4 text-center">
          <p className="flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
            <Clock size={14} /> Countdown
          </p>
          <p className="mt-2 text-heading text-foreground">
            {!countdown.isPast
              ? `${plural(countdown.days, 'day')}, ${plural(countdown.hours, 'hour')}, ${plural(countdown.minutes, 'minute')}`
              : event && Date.now() < event.end.getTime()
                ? "It's on now!"
                : 'This event has passed'}
          </p>
          {isOver && reviewable.length > 0 && (
            <p className="mt-1 text-sm text-muted-foreground">Give a review and gain some credits</p>
          )}
        </div>}

        {/* RSVP list */}
        <div className="mt-6">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-heading text-foreground">RSVP</h2>
            <div className="flex shrink-0 items-center gap-1">
              <span className="text-label text-foreground tabular-nums">{confirmedCount}/{rsvps.length} confirmed</span>
              {canInviteInApp && <button className="btn-ghost size-11 p-0 text-info" onClick={() => setInviteOpen(true)} aria-label="Invite friends"><MailPlus size={22} /></button>}
            </div>
          </div>
          {rsvps.length === 0 ? (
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
          {canRemoveGuests && <RemovedGuests planId={plan.id} refreshKey={removedCount} />}
          <ShareLinkStep share={linkShare} className="mt-3" />
          {guestError && <p role="alert" className="mt-2 text-small text-destructive-text">{guestError}</p>}
          {/* Guests answer right here; the list above updates for everyone. */}
          {!isHost && <RsvpForm plan={plan} signedInName={session ? displayName || undefined : undefined} onAnswered={reloadRsvps} />}
          {!canEdit && !plan.canceled && <SavePlanButton planId={plan.id} signedIn={!!session} />}
        </div>

        {/* Itinerary */}
        <div className="mt-6">
          <h2 className="mb-3 text-heading text-foreground">Itinerary</h2>
          <div className="space-y-3">
            {shown.map((stop, i) => {
              const venue = isOver ? sponsoredFor(stop) : undefined;
              return (
                <div key={stop.id}>
                  {severalDays && stop.day && stop.day !== shown[i - 1]?.day && <h3 className="mb-2 mt-4 text-subheading text-foreground">{undecided ? `Day ${Math.round((Date.parse(stop.day) - Date.parse(plan.date)) / 86_400_000) + 1}` : shortDay(stop.day)}</h3>}
                  <StopCard stop={stop} index={i} onSaved={handleStopSaved} canEdit={canEdit} when={stop.day && !undecided ? { date: stop.day, noTime: !!stop.no_time, min: plan.date } : undefined} untimed={isUntimed(plan, stop)} onRemove={canEdit && stops.length > 1 ? () => removeStop(stop) : undefined} />
                  {venue?.can_review && (
                    <button onClick={() => setReviewing(venue)} className={`${venue.reviewed_by_me ? 'btn-outline' : 'btn-secondary'} mt-2 w-full`}>
                      <Star size={18} /> {venue.reviewed_by_me ? 'See your review' : 'Leave a review · earn 1 credit'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {canEdit && onEditPlan && <button className="btn-outline mt-3 w-full" onClick={() => onEditPlan(plan.id)}><Plus size={18} /> Add or change stops</button>}
        </div>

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
          {!undecided && <AddToCalendar plan={plan} stops={severalDays ? shown.map((s) => ({ ...s, name: `${s.name} (${shortDay(s.day!)})` })) : shown} tone="purple" />}
          {canShare && !plan.canceled && <button
            onClick={() => setShareOpen(true)}
            className="btn-primary w-full"
          >
            <Share2 size={18} /> {canEdit ? 'Share your plan' : 'Share this plan'}
          </button>}
        </div>
      </div>

      {canInviteInApp && <InviteFriendsModal open={inviteOpen} onClose={() => setInviteOpen(false)} planId={id}
        onShareLink={canShare && !plan.canceled ? shareLink : undefined} />}
      {isHost && <EventPasswordDialog planId={plan.id} open={askPassword} onClose={() => setAskPassword(false)} />}
      {canShare && <EventShareSheet open={shareOpen} onClose={() => setShareOpen(false)} plan={plan} stops={shown} allowInvite={canInviteInApp} />}
    </div>
  );
}
