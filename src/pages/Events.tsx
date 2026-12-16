import { useCallback, useEffect, useRef, useState } from 'react';
import { PageTitle } from '../components/PageTitle';
import { formatTime, parseLocalDate } from '../lib/time';
import { isAllDay } from '../lib/allDay';
import {
  fetchAllPlans,
  fetchCanceledPlans,
  fetchRsvps,
  fetchStops,
  markPlanCanceled,
  getGuestName,
  fetchConfirmedPlanIds,
  fetchPlansByIds,
  fetchInvitedPlanIds,
  fetchSavedPlanIds,
  fetchAllTrips,
  fetchTripDays,
  fetchStopCounts,
  fetchFirstStopTimes,
  sortStops,
  fetchRsvpsForPlans,
  type Plan,
  type Trip,
  supabase,
} from '../lib/supabase';
import { navigate } from '../lib/router';
import { hasCached, useCachedState, useOnline, useRefreshOnReturn } from '../lib/cache';
import { OfflineNote } from '../components/OfflineNote';
import { LoadError } from '../components/LoadError';
import { EventCalendar } from '../components/EventCalendar';
import { EventCard, eventDay } from '../components/EventCard';
import { localDate } from '../lib/planner';
import { isUndecided } from '../lib/noDate';
import { groupEvents } from '../lib/eventGroups';
import { eventPhase } from '../lib/eventNow';
import { ChevronDown, Compass, Plus, Trash2, X } from 'lucide-react';
import { QuokkaLoading } from '../components/Quokka';

type PlanWithMeta = Plan & {
  /** The first stop's time, "19:30"; absent in copies kept before 10 Dec. */
  startTime?: string;
  /** Names of the people who said yes; absent in copies kept before 10 Dec. */
  going?: string[];
  isGuest: boolean;
  /** Someone else's event the user co-hosts: they can edit it, not cancel it. */
  isCohost?: boolean;
};

type TripWithMeta = Trip & {
  dayCount: number;
  totalStops: number;
};

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export function EventsPage({
  onOpenPlan, onPlan, currentFirst = false,
}: {
  onOpenPlan: (planId: string) => void; /** Starts a plan, on the calendar day that's selected if there is one (never a day that has passed). */
  onPlan?: (date?: string) => void;
  /** MD's Settings, tracker 14: what's on now at the top, and nothing moves to past until it has ended. */
  currentFirst?: boolean;
}) {
  // A day tapped in the calendar: its events are scrolled to and outlined.
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  // Remembered between visits; the fresh lists load behind them.
  const [upcoming, setUpcoming] = useCachedState<PlanWithMeta[]>('events:upcoming', []);
  const [canceled, setCanceled] = useCachedState<PlanWithMeta[]>('events:canceled', []);
  const [trips, setTrips] = useCachedState<TripWithMeta[]>('events:trips', []);
  const [loading, setLoading] = useState(() => !hasCached('events:upcoming'));
  const [failed, setFailed] = useState(false);
  const [pastOpen, setPastOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [canceling, setCanceling] = useState(false);

  /*
    Start times and RSVPs for every event in two requests, not two per event
    (founder, 8 Dec: the Calendar lagged). An event the user hosts with no rows
    has none; a guest's or invitee's event with no rows may just be hidden from
    them, so only those are read one by one, through the share view.
  */
  const enrichPlans = async (plans: Plan[], isGuest: (p: Plan) => boolean): Promise<PlanWithMeta[]> => {
    const ids = plans.map((p) => p.id);
    const [startTimes, rsvpsByPlan] = await Promise.all([fetchFirstStopTimes(ids), fetchRsvpsForPlans(ids)]);
    return Promise.all(plans.map(async (p) => {
      const guest = isGuest(p);
      const startTime = startTimes.get(p.id) ?? (guest ? sortStops(await fetchStops(p.id))[0]?.time : undefined);
      const rsvps = rsvpsByPlan.get(p.id) ?? (guest ? await fetchRsvps(p.id) : []);
      return {
        ...p,
        startTime,
        going: rsvps.filter((r) => r.status === 'in').map((r) => r.name),
        isGuest: guest,
      };
    }));
  };

  /*
    Independent reads run together. Viewing this page never modifies plans. Legacy
    automatic cancellation and deletion have been removed; history is retained.
    The screen can render before background trip enrichment completes.

  */
  const load = useCallback(async () => {
    if (!hasCached('events:upcoming')) setLoading(true);
    setFailed(false);
    try {
      const today = new Date();
      const todayStr = localDate(today);

      // Signed-in users already get hosted + invited plans; guest-name RSVP
      // matching is only for anonymous RSVP discovery.
      const { data: { session } } = await supabase.auth.getSession();
      const [hostedActive, hostedCanceled, invitedIds, savedIds, confirmedIds] = await Promise.all([
        fetchAllPlans(),
        fetchCanceledPlans(),
        fetchInvitedPlanIds(),
        fetchSavedPlanIds(),
        session ? Promise.resolve<string[]>([]) : fetchConfirmedPlanIds(getGuestName()),
      ]);

      const hostedIds = new Set([...hostedActive, ...hostedCanceled].map((p) => p.id));
      const guestOnlyIds = confirmedIds.filter((id) => !hostedIds.has(id));
      const invitedOnlyIds = [...new Set([...invitedIds, ...savedIds])].filter((id) => !hostedIds.has(id) && !confirmedIds.includes(id));
      const [guestPlans, invitedPlans] = await Promise.all([
        fetchPlansByIds(guestOnlyIds),
        fetchPlansByIds(invitedOnlyIds),
      ]);

      // With no date, it ages from the day it was made.
      const isOld = (p: Plan) => today.getTime() - (isUndecided(p) ? new Date(p.created_at) : parseLocalDate(p.date)).getTime() > THIRTY_DAYS_MS;
      // Viewing events must never cancel plans or delete historical user data.

      // Upcoming: active plans from today on. Cancelled: cancelled in the last
      // 30 days, plus anything active whose date has passed.
      const allActive = [...hostedActive, ...guestPlans, ...invitedPlans];
      const upcomingPlans = allActive.filter((p) => p.date >= todayStr).sort((a, b) => a.date.localeCompare(b.date));
      const canceledPlans = Array.from(new Map(
        [...hostedCanceled.filter((p) => !isOld(p)), ...allActive.filter((p) => p.date < todayStr)].map((p) => [p.id, p]),
      ).values());

      // Start times and RSVPs for both lists in one go.
      const guestOf = (p: Plan) => !hostedIds.has(p.id);
      const enriched = await enrichPlans([...upcomingPlans, ...canceledPlans], guestOf);
      const enrichedUpcoming = enriched.slice(0, upcomingPlans.length);
      const enrichedCanceled = enriched.slice(upcomingPlans.length);
      const uid = session?.user.id;
      const markCohost = (p: PlanWithMeta) => ({ ...p, isCohost: !!uid && !!p.owner_id && p.owner_id !== uid && hostedIds.has(p.id) });
      enrichedUpcoming.splice(0, enrichedUpcoming.length, ...enrichedUpcoming.map(markCohost));
      enrichedCanceled.splice(0, enrichedCanceled.length, ...enrichedCanceled.map(markCohost));

      setUpcoming(enrichedUpcoming);
      setCanceled(enrichedCanceled);
      // Show the list immediately — trip enrichment must not block this screen.
      setLoading(false);

      // Fetch trips in the background
      try {
        const allTrips = await fetchAllTrips();
        const tripDays = await Promise.all(allTrips.map((t) => fetchTripDays(t.id)));
        // All the trips' day stops in one go, instead of one request per day.
        const dayIds = tripDays.flat().map((d) => d.id);
        const dayStops = dayIds.length ? await fetchStopCounts(dayIds) : new Map<string, number>();
        const tripsWithMeta = allTrips.map((t, i) => ({
          ...t,
          dayCount: tripDays[i].length,
          totalStops: tripDays[i].reduce((sum, d) => sum + (dayStops.get(d.id) ?? 0), 0),
        }));
        setTrips(tripsWithMeta);
      } catch {
        // ignore trip fetch errors
      }
    } catch {
      setFailed(true);
      setLoading(false);
    }
  }, [setUpcoming, setCanceled, setTrips]);

  useEffect(() => {
    void load();
  }, [load]);
  // Quietly up to date when the signal comes back or the app is reopened.
  useRefreshOnReturn(() => { void load(); });
  const online = useOnline();

  const handleCancel = async () => {
    if (!confirmId) return;
    setCanceling(true);
    try {
      await markPlanCanceled(confirmId);
      const canceledPlan = upcoming.find((p) => p.id === confirmId);
      setUpcoming((prev) => prev.filter((p) => p.id !== confirmId));
      if (canceledPlan) {
        setCanceled((prev) => [{ ...canceledPlan, canceled: true }, ...prev]);
      }
      setConfirmId(null);
    } catch {
      /* ignore */
    } finally {
      setCanceling(false);
    }
  };

  // Checked every minute, so an event moves on by itself while the page is open.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!currentFirst) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [currentFirst]);
  const every = currentFirst ? [...new Map([...canceled, ...upcoming].map((p) => [p.id, p])).values()].sort((a, b) => a.date.localeCompare(b.date)) : [];
  const inPhase = (phase: ReturnType<typeof eventPhase>) => every.filter((p) => !p.canceled && eventPhase(p, now) === phase);
  const happening = currentFirst ? inPhase('now') : [];
  const ahead = currentFirst ? inPhase('upcoming') : upcoming;
  // Canceled before a date was decided: after the dated ones.
  const past = (currentFirst ? every.filter((p) => p.canceled || eventPhase(p, now) === 'past') : [...canceled]).sort((a, b) => Number(isUndecided(a)) - Number(isUndecided(b)) || b.date.localeCompare(a.date));
  const chooseDay = (date: string | null) => {
    setSelectedDate(date);
    // A day whose events are all past or canceled opens that list.
    if (date && past.some((p) => p.date === date) && ![...happening, ...ahead].some((p) => p.date === date)) setPastOpen(true);
  };
  useEffect(() => {
    if (!selectedDate) return;
    // After the month has folded away and the list is in its final place.
    const t = window.setTimeout(() => listRef.current?.querySelector(`[data-date="${selectedDate}"]`)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 60);
    return () => window.clearTimeout(t);
  }, [selectedDate]);

  const confirmPlan = upcoming.find((p) => p.id === confirmId);

  const planDay = () => onPlan?.(selectedDate && selectedDate >= localDate() ? selectedDate : undefined);

  // Only the soonest event says "Next up".
  const today = localDate();
  const nextId = ahead.find((p) => p.date >= today && !isUndecided(p))?.id;
  const tag = (label: string) => (
    <span className="shrink-0 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-primary-soft-foreground">{label}</span>
  );

  // Past and canceled events have nothing left to cancel.
  const canCancel = (p: PlanWithMeta) => !p.isGuest && !p.isCohost && upcoming.some((u) => u.id === p.id) && (!currentFirst || eventPhase(p, now) !== 'past');
  const renderPlanCard = (p: PlanWithMeta) => (
    <div key={p.id} data-date={p.date} className={`relative scroll-mt-24 ${p.date === selectedDate ? 'rounded-lg ring-2 ring-ring' : ''}`}>
      <EventCard
        compact
        hasAction={canCancel(p)}
        // Guests get the plan as their invite link shows it (RSVP, map,
        // calendar); the dashboard is the host's.
        onClick={() => (p.isGuest ? navigate(`/plan/${p.id}`) : onOpenPlan(p.id))}
        // Under Today the date goes without saying.
        badge={happening.includes(p) ? 'Happening now' : p.id === nextId ? (p.date === today ? 'Next up' : `Next up · ${eventDay(p.date)}`) : (p.date === today || isUndecided(p)) && !p.canceled ? undefined : eventDay(p.date)}
        tags={p.isGuest ? tag('Guest') : p.isCohost ? tag('Co-host') : null}
        title={p.title}
        isPublic={p.guests_can_invite !== false}
        meta={[p.startTime && (isAllDay(p, [{ time: p.startTime }]) ? !isUndecided(p) && 'All day' : formatTime(p.startTime)), p.location].filter(Boolean).join(' · ') || 'Meet-up details inside'}
        going={p.going}
        coverUrl={p.cover_url}
      />
      {canCancel(p) && (
        <button
          onClick={() => setConfirmId(p.id)}
          aria-label="Cancel event"
          className="absolute right-8 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-destructive-text transition-all hover:bg-destructive-soft active:scale-90"
        >
          <Trash2 size={15} />
        </button>
      )}
    </div>
  );

  const tripDates = (t: TripWithMeta) => {
    const last = parseLocalDate(t.start_date);
    last.setDate(last.getDate() + t.num_days - 1);
    return t.num_days > 1 ? `${eventDay(t.start_date)} – ${eventDay(localDate(last))}` : eventDay(t.start_date);
  };

  const renderTripCard = (t: TripWithMeta) => (
    <EventCard
      compact
      key={t.id}
      onClick={() => navigate(`/trip/${t.id}`)}
      badge={tripDates(t)}
      tags={tag('Trip')}
      title={t.name}
      meta={[t.destination, `${t.dayCount} day${t.dayCount === 1 ? '' : 's'}`, `${t.totalStops} stop${t.totalStops === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
      icon={Compass}
    />
  );

  return (
    <div className="ux-page">
      <div className="mx-auto w-full">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3"><PageTitle>Events</PageTitle>{onPlan && <button type="button" className="btn-primary btn-sm" onClick={planDay}><Plus size={17} />New</button>}</div>
        <EventCalendar dates={[...upcoming, ...canceled].filter((p) => !isUndecided(p)).map((p) => p.date)} selected={selectedDate} onSelect={chooseDay} />
        {selectedDate && ![...upcoming, ...canceled].some((p) => p.date === selectedDate) && <div className="mb-5 rounded-lg border border-border bg-card p-5"><h2 className="text-heading">Nothing planned yet.</h2><p className="my-3 text-small text-muted-foreground">Pick a day, then invite your people.</p><button className="btn-outline" onClick={planDay}>Start planning</button></div>}

        {!loading && (!online || failed) && (upcoming.length > 0 || canceled.length > 0 || trips.length > 0) && <OfflineNote offline={!online} onRetry={() => { void load(); }} />}
        {loading ? (
          <QuokkaLoading />
        ) : failed && upcoming.length === 0 && canceled.length === 0 ? (
          <LoadError onRetry={load} />
        ) : (
          <>
            {upcoming.length === 0 && canceled.length === 0 && trips.length === 0 ? (
              <div className="rounded-lg border border-border bg-card p-8 text-center">
                <p className="text-sm text-muted-foreground">
                  Your next good night starts here.
                </p>
              </div>
            ) : (
              <div ref={listRef} className="space-y-6">
                {happening.length > 0 && (
                  <section aria-label="Happening now">
                    <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Happening now</h2>
                    <div className="listing-grid">{happening.map(renderPlanCard)}</div>
                  </section>
                )}
                {groupEvents(ahead).map((group) => (
                  <section key={group.label} aria-label={group.label}>
                    <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{group.label}</h2>
                    <div className="listing-grid">{group.events.map(renderPlanCard)}</div>
                  </section>
                ))}

                {ahead.length === 0 && happening.length === 0 && trips.length === 0 && (
                  <p className="rounded-lg border border-border bg-card p-6 text-center text-sm text-muted-foreground">No upcoming events.</p>
                )}

                {trips.length > 0 && (
                  <section aria-label="Trips">
                    <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Trips</h2>
                    <div className="listing-grid">{trips.map(renderTripCard)}</div>
                  </section>
                )}

                {/* Folded away until asked for (founder, 10 Dec). */}
                {past.length > 0 && (
                  <section aria-label="Past and canceled">
                    <h2><button type="button" aria-expanded={pastOpen} onClick={() => setPastOpen((o) => !o)}
                      className="flex min-h-11 items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                      Past & canceled ({past.length})
                      <ChevronDown size={16} aria-hidden className={`transition-transform ${pastOpen ? 'rotate-180' : ''}`} />
                    </button></h2>
                    {pastOpen && <div className="listing-grid mt-2 opacity-60">{past.map(renderPlanCard)}</div>}
                  </section>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Confirmation modal */}
      {confirmPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/60 px-6" onClick={() => !canceling && setConfirmId(null)}>
          <div
            className="w-full max-w-sm rounded-lg border border-border bg-card p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-heading text-foreground">Cancel this event?</h2>
              <button
                onClick={() => setConfirmId(null)}
                disabled={canceling}
                aria-label="Close"
                className="text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
              >
                <X size={20} />
              </button>
            </div>
            <p className="mb-6 text-sm text-muted-foreground">
              "{confirmPlan.title}" will be marked as canceled. Attendees with the share link will see a cancellation notice, but the itinerary stays visible.
            </p>
            <div className="listing-grid">
              <button
                onClick={handleCancel}
                disabled={canceling}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-destructive px-4 py-3 text-sm font-bold text-destructive-foreground transition-all active:scale-[0.98] disabled:opacity-50"
              >
                {canceling ? 'Canceling...' : 'Yes, Cancel'}
              </button>
              <button
                onClick={() => setConfirmId(null)}
                disabled={canceling}
                className="flex min-h-[44px] w-full items-center justify-center rounded-md border border-border bg-background px-4 py-3 text-sm font-medium text-muted-foreground transition-all active:scale-[0.98] disabled:opacity-50"
              >
                Never mind
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
