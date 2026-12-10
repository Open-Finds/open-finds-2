import { useCallback, useEffect, useState } from 'react';
import { PageTitle } from '../components/PageTitle';
import { parseLocalDate } from '../lib/time';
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
  fetchAllTrips,
  fetchTripDays,
  fetchStopCounts,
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
import { localDate } from '../lib/planner';
import { CalendarDays, MapPin, Users, ChevronRight, Trash2, X, Compass, Lock } from 'lucide-react';

type PlanWithMeta = Plan & {
  stopCount: number;
  confirmedCount: number;
  rsvpTotal: number;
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
  onOpenPlan, onPlan,
}: {
  onOpenPlan: (planId: string) => void; onPlan?: () => void;
}) {
  const [calendarView, setCalendarView] = useState(true);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  // Remembered between visits; the fresh lists load behind them.
  const [upcoming, setUpcoming] = useCachedState<PlanWithMeta[]>('events:upcoming', []);
  const [canceled, setCanceled] = useCachedState<PlanWithMeta[]>('events:canceled', []);
  const [trips, setTrips] = useCachedState<TripWithMeta[]>('events:trips', []);
  const [loading, setLoading] = useState(() => !hasCached('events:upcoming'));
  const [failed, setFailed] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [canceling, setCanceling] = useState(false);

  /*
    Stop and RSVP counts for every event in two requests, not two per event
    (founder, 8 Dec: the Calendar lagged). An event the user hosts with no rows
    has none; a guest's or invitee's event with no rows may just be hidden from
    them, so only those are read one by one, through the share view.
  */
  const enrichPlans = async (plans: Plan[], isGuest: (p: Plan) => boolean): Promise<PlanWithMeta[]> => {
    const ids = plans.map((p) => p.id);
    const [stopCounts, rsvpsByPlan] = await Promise.all([fetchStopCounts(ids), fetchRsvpsForPlans(ids)]);
    return Promise.all(plans.map(async (p) => {
      const guest = isGuest(p);
      const stopCount = stopCounts.get(p.id) ?? (guest ? (await fetchStops(p.id)).length : 0);
      const rsvps = rsvpsByPlan.get(p.id) ?? (guest ? await fetchRsvps(p.id) : []);
      return {
        ...p,
        stopCount,
        confirmedCount: rsvps.filter((r) => r.status === 'in').length,
        rsvpTotal: rsvps.length,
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
      const [hostedActive, hostedCanceled, invitedIds, confirmedIds] = await Promise.all([
        fetchAllPlans(),
        fetchCanceledPlans(),
        fetchInvitedPlanIds(),
        session ? Promise.resolve<string[]>([]) : fetchConfirmedPlanIds(getGuestName()),
      ]);

      const hostedIds = new Set([...hostedActive, ...hostedCanceled].map((p) => p.id));
      const guestOnlyIds = confirmedIds.filter((id) => !hostedIds.has(id));
      const invitedOnlyIds = invitedIds.filter((id) => !hostedIds.has(id) && !confirmedIds.includes(id));
      const [guestPlans, invitedPlans] = await Promise.all([
        fetchPlansByIds(guestOnlyIds),
        fetchPlansByIds(invitedOnlyIds),
      ]);

      const isOld = (p: Plan) => today.getTime() - parseLocalDate(p.date).getTime() > THIRTY_DAYS_MS;
      // Viewing events must never cancel plans or delete historical user data.

      // Upcoming: active plans from today on. Cancelled: cancelled in the last
      // 30 days, plus anything active whose date has passed.
      const allActive = [...hostedActive, ...guestPlans, ...invitedPlans];
      const upcomingPlans = allActive.filter((p) => p.date >= todayStr);
      const canceledPlans = Array.from(new Map(
        [...hostedCanceled.filter((p) => !isOld(p)), ...allActive.filter((p) => p.date < todayStr)].map((p) => [p.id, p]),
      ).values());

      // Stop and RSVP counts for both lists in one go.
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
        setCanceled((prev) => [canceledPlan, ...prev]);
      }
      setConfirmId(null);
    } catch {
      /* ignore */
    } finally {
      setCanceling(false);
    }
  };

  const confirmPlan = upcoming.find((p) => p.id === confirmId);

  const renderPlanCard = (p: PlanWithMeta) => (
    <div
      key={p.id}
      className="relative flex items-center gap-3 rounded-lg border border-border bg-card p-4 transition-all hover:border-input"
    >
      <button
        // Guests get the plan as their invite link shows it (RSVP, map,
        // calendar); the dashboard is the host's.
        onClick={() => (p.isGuest ? navigate(`/plan/${p.id}`) : onOpenPlan(p.id))}
        className="flex min-w-0 flex-1 items-center gap-3 text-left active:scale-[0.98]"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="min-w-0 truncate font-bold text-foreground">{p.title}</h3>
            {/* Private events wear the same blue lock as the event page, after the
                name (founder, 9 Dec); long names are cut short to keep room for it. */}
            {p.guests_can_invite === false && <Lock size={16} className="shrink-0 text-info" aria-label="Private event" role="img" />}
            {p.isGuest && (
              <span className="shrink-0 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-primary-soft-foreground">
                Guest
              </span>
            )}
            {p.isCohost && (
              <span className="shrink-0 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-primary-soft-foreground">
                Co-host
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <CalendarDays size={14} className="text-muted-foreground" />
              {parseLocalDate(p.date).toLocaleDateString('en-AU', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin size={14} className="text-muted-foreground" /> {p.stopCount} stop{p.stopCount === 1 ? '' : 's'}
            </span>
            <span className="inline-flex items-center gap-1">
              <Users size={14} className="text-muted-foreground" />
              {p.confirmedCount}/{p.rsvpTotal} confirmed
            </span>
          </div>
        </div>
        <ChevronRight size={20} className="shrink-0 text-muted-foreground" />
      </button>
      {p.isGuest || p.isCohost ? (
        <div className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center">
          <Users size={15} className="text-muted-foreground" />
        </div>
      ) : (
        <button
          onClick={() => setConfirmId(p.id)}
          aria-label="Cancel event"
          className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full text-destructive-text transition-all hover:bg-destructive-soft hover:text-destructive-text active:scale-90"
        >
          <Trash2 size={15} />
        </button>
      )}
    </div>
  );

  const renderTripCard = (t: TripWithMeta) => (
    <div
      key={t.id}
      className="relative flex items-center gap-3 rounded-lg border-2 border-border bg-card p-4 transition-all hover:border-input"
    >
      <button
        onClick={() => navigate(`/trip/${t.id}`)}
        className="flex min-w-0 flex-1 items-center gap-3 text-left active:scale-[0.98]"
      >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-primary bg-background">
          <Compass size={18} className="text-muted-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate font-bold text-foreground">{t.name}</h3>
            <span className="shrink-0 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-primary-soft-foreground">
              Trip
            </span>
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <MapPin size={14} className="text-muted-foreground" /> {t.destination}
            </span>
            <span className="inline-flex items-center gap-1">
              <CalendarDays size={14} className="text-muted-foreground" />
              {parseLocalDate(t.start_date).toLocaleDateString('en-AU', {
                day: 'numeric',
                month: 'short',
              })}
              {t.num_days > 1 && (
                <> — {new Date(parseLocalDate(t.start_date).getTime() + (t.num_days - 1) * 86400000).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}</>
              )}
            </span>
            <span className="inline-flex items-center gap-1">
              <Compass size={14} className="text-muted-foreground" /> {t.dayCount} day{t.dayCount === 1 ? '' : 's'} · {t.totalStops} stop{t.totalStops === 1 ? '' : 's'}
            </span>
          </div>
        </div>
        <ChevronRight size={20} className="shrink-0 text-muted-foreground" />
      </button>
    </div>
  );

  return (
    <div className="ux-page">
      <div className="mx-auto w-full">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3"><PageTitle>Events</PageTitle><div className="flex gap-1 rounded-md bg-muted p-1"><button className={`min-h-11 rounded-sm px-4 text-small ${calendarView ? 'bg-card text-primary-text' : 'text-muted-foreground'}`} aria-pressed={calendarView} onClick={() => setCalendarView(true)}>Month</button><button className={`min-h-11 rounded-sm px-4 text-small ${!calendarView ? 'bg-card text-primary-text' : 'text-muted-foreground'}`} aria-pressed={!calendarView} onClick={() => { setCalendarView(false); setSelectedDate(null); }}>List</button></div></div>
        {calendarView && <EventCalendar dates={[...upcoming, ...canceled].map((p) => p.date)} selected={selectedDate} onSelect={setSelectedDate} />}
        {selectedDate && ![...upcoming, ...canceled].some((p) => p.date === selectedDate) && <div className="mb-5 rounded-lg border border-border bg-card p-5"><h2 className="text-heading">Nothing planned yet.</h2><p className="my-3 text-small text-muted-foreground">Pick a day, then invite your people.</p><button className="btn-primary" onClick={onPlan}>Start planning</button></div>}

        {!loading && (!online || failed) && (upcoming.length > 0 || canceled.length > 0 || trips.length > 0) && <OfflineNote offline={!online} onRetry={() => { void load(); }} />}
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading...</p>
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
              <>
                {trips.length > 0 && (
                  <div className="listing-grid mb-6">
                    <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                      Trips
                    </h2>
                    {trips.map(renderTripCard)}
                  </div>
                )}

                {upcoming.length > 0 && (
                  <div className="listing-grid">
                    {trips.length > 0 && (
                      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                        Single Events
                      </h2>
                    )}
                    {upcoming.filter((p) => !selectedDate || p.date === selectedDate).map(renderPlanCard)}
                  </div>
                )}

                {upcoming.length === 0 && canceled.length > 0 && trips.length === 0 && (
                  <div className="rounded-lg border border-border bg-card p-8 text-center">
                    <p className="text-sm text-muted-foreground">
                      No upcoming events. Canceled events shown below.
                    </p>
                  </div>
                )}

                {canceled.length > 0 && (
                  <div className="mt-8">
                    <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                      Past & canceled
                    </h2>
                    <div className="space-y-3 opacity-60">
                      {canceled.filter((p) => !selectedDate || p.date === selectedDate).map(renderPlanCard)}
                    </div>
                  </div>
                )}
              </>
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
