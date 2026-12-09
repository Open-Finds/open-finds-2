import { useCallback, useEffect, useState } from 'react';
import { parseLocalDate } from '../lib/time';
import {
  fetchAllPlans,
  fetchCanceledPlans,
  fetchRsvps,
  fetchStops,
  markPlanCanceled,
  deletePlanAndNotify,
  fetchHiddenPlanIds,
  hidePlan,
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
import { CalendarDays, MapPin, Users, ChevronRight, ChevronDown, Trash2, Compass, Lock, Plus, EyeOff, Clock } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '../components/ui/dialog';
import { formatTime } from '../lib/time';
import { startOf } from '../lib/eventTiming';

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
  onOpenPlan: (planId: string) => void;
  /** Create plan, with the day tapped on the calendar when there is one (founder, 9 Dec). */
  onPlan?: (date?: string) => void;
}) {
  const [calendarView, setCalendarView] = useState(true);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  // Remembered between visits; the fresh lists load behind them.
  const [upcoming, setUpcoming] = useCachedState<PlanWithMeta[]>('events:upcoming', []);
  const [canceled, setCanceled] = useCachedState<PlanWithMeta[]>('events:canceled', []);
  const [trips, setTrips] = useCachedState<TripWithMeta[]>('events:trips', []);
  const [loading, setLoading] = useState(() => !hasCached('events:upcoming'));
  const [failed, setFailed] = useState(false);
  // The event whose Cancel / Delete / Remove pop-up is open.
  const [acting, setActing] = useState<{ plan: PlanWithMeta; past: boolean } | null>(null);
  const [busy, setBusy] = useState<'' | 'cancel' | 'delete' | 'hide'>('');
  const [actionError, setActionError] = useState('');
  const [showPast, setShowPast] = useState(false);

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
      const [hostedActiveAll, hostedCanceledAll, invitedIds, confirmedIds, hidden] = await Promise.all([
        fetchAllPlans(),
        fetchCanceledPlans(),
        fetchInvitedPlanIds(),
        session ? Promise.resolve<string[]>([]) : fetchConfirmedPlanIds(getGuestName()),
        fetchHiddenPlanIds(),
      ]);
      // Events this account took off its calendar stay off it (founder, 9 Dec).
      const shown = (p: Plan) => !hidden.has(p.id);
      const hostedActive = hostedActiveAll.filter(shown);
      const hostedCanceled = hostedCanceledAll.filter(shown);

      const hostedIds = new Set([...hostedActive, ...hostedCanceled].map((p) => p.id));
      const guestOnlyIds = confirmedIds.filter((id) => !hostedIds.has(id) && !hidden.has(id));
      const invitedOnlyIds = invitedIds.filter((id) => !hostedIds.has(id) && !confirmedIds.includes(id) && !hidden.has(id));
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

  const closeAction = () => { if (!busy) { setActing(null); setActionError(''); } };
  const removeLocally = (id: string) => {
    setUpcoming((prev) => prev.filter((p) => p.id !== id));
    setCanceled((prev) => prev.filter((p) => p.id !== id));
  };
  // Cancel keeps the event: guests with the link see a cancellation notice.
  const handleCancel = async () => {
    if (!acting) return;
    const target = acting.plan;
    setBusy('cancel'); setActionError('');
    try {
      await markPlanCanceled(target.id);
      setUpcoming((prev) => prev.filter((p) => p.id !== target.id));
      setCanceled((prev) => [{ ...target, canceled: true }, ...prev]);
      setActing(null);
    } catch {
      setActionError('Could not cancel this event. Try again.');
    } finally { setBusy(''); }
  };
  // Delete removes it for everyone (founder, 9 Dec); people who answered an upcoming event are told.
  const handleDelete = async () => {
    if (!acting) return;
    const target = acting.plan;
    setBusy('delete'); setActionError('');
    try {
      await deletePlanAndNotify(target.id);
      removeLocally(target.id);
      setActing(null);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not delete this event. Try again.');
    } finally { setBusy(''); }
  };
  // Someone else's event: off this account's calendar only.
  const handleHide = async () => {
    if (!acting) return;
    const target = acting.plan;
    setBusy('hide'); setActionError('');
    try {
      await hidePlan(target.id);
      removeLocally(target.id);
      setActing(null);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not remove this event. Try again.');
    } finally { setBusy(''); }
  };

  const isHost = (p: PlanWithMeta) => !p.isGuest && !p.isCohost;
  const pastIds = new Set(canceled.map((p) => p.id));

  const renderPlanCard = (p: PlanWithMeta) => {
    const past = pastIds.has(p.id);
    const time = startOf(p);
    return (
    <div
      key={p.id}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 rounded-lg border border-border bg-card p-2 pl-4 transition-all hover:border-input"
    >
      <button
        // Guests get the plan as their invite link shows it (RSVP, map,
        // calendar); the dashboard is the host's.
        onClick={() => (p.isGuest ? navigate(`/plan/${p.id}`) : onOpenPlan(p.id))}
        className="flex min-w-0 items-center gap-3 py-2 text-left active:scale-[0.98]"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className={`min-w-0 truncate font-bold ${past ? 'text-muted-foreground' : 'text-foreground'}`}>{p.title}</h3>
            {/* Private events wear the same blue lock as the event page, after the
                name (founder, 9 Dec); long names are cut short to keep room for it. */}
            {p.guests_can_invite === false && <Lock size={16} className="shrink-0 text-info" aria-label="Private event" role="img" />}
            {p.canceled && (
              <span className="shrink-0 rounded-full bg-destructive-soft px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-destructive-text">
                Cancelled
              </span>
            )}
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
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground tabular-nums">
            <span className="inline-flex items-center gap-1">
              <CalendarDays size={14} className="text-muted-foreground" />
              {parseLocalDate(p.date).toLocaleDateString('en-AU', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
              })}
            </span>
            {time && (
              <span className="inline-flex items-center gap-1">
                <Clock size={14} className="text-muted-foreground" /> {formatTime(time)}
              </span>
            )}
            {/* An event can be just a date (founder, 9 Dec): no stops line then. */}
            {p.stopCount > 0 && (
              <span className="inline-flex items-center gap-1">
                <MapPin size={14} className="text-muted-foreground" /> {p.stopCount} stop{p.stopCount === 1 ? '' : 's'}
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <Users size={14} className="text-muted-foreground" />
              {p.confirmedCount}/{p.rsvpTotal} confirmed
            </span>
          </div>
        </div>
        <ChevronRight size={20} className="shrink-0 text-muted-foreground" />
      </button>
      {isHost(p) ? (
        <button
          onClick={() => setActing({ plan: p, past })}
          aria-label={past ? `Delete ${p.title}` : `Cancel or delete ${p.title}`}
          className="btn-ghost size-11 shrink-0 p-0 text-destructive-text"
        >
          <Trash2 size={17} />
        </button>
      ) : (
        // Guests and co-hosts can't delete someone else's event, only take it off their calendar.
        <button
          onClick={() => setActing({ plan: p, past })}
          aria-label={`Remove ${p.title} from my calendar`}
          className="btn-ghost size-11 shrink-0 p-0 text-muted-foreground"
        >
          <EyeOff size={17} />
        </button>
      )}
    </div>
    );
  };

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

  const all = [...upcoming, ...canceled];
  const onDay = selectedDate ? all.filter((p) => p.date === selectedDate) : [];
  const dayLabel = selectedDate ? parseLocalDate(selectedDate).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
  const shortDay = selectedDate ? parseLocalDate(selectedDate).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : '';
  const isPastDay = !!selectedDate && selectedDate < localDate();
  const acted = acting?.plan;
  // Only an upcoming event's guests are told it was deleted.
  const willTell = !!acted && !acting?.past && !acted.canceled && acted.rsvpTotal > 0;

  return (
    <div className="ux-page">
      <div className="mx-auto w-full">
        {/* New event is always in reach (founder, 9 Dec: Create plan was hard to find). */}
        <div className="mb-4 flex items-center justify-between gap-3">
          <h1 className="text-title">Events</h1>
          <button className="btn-brand shrink-0" onClick={() => onPlan?.(selectedDate && !isPastDay ? selectedDate : undefined)}>
            <Plus size={18} />New event
          </button>
        </div>
        <div className="mb-5 grid grid-cols-2 gap-1 rounded-md bg-muted p-1" role="group" aria-label="Calendar view">
          <button className={`min-h-11 rounded-sm px-4 text-small ${calendarView ? 'bg-card text-primary-text shadow-1' : 'text-muted-foreground'}`} aria-pressed={calendarView} onClick={() => setCalendarView(true)}>Month</button>
          <button className={`min-h-11 rounded-sm px-4 text-small ${!calendarView ? 'bg-card text-primary-text shadow-1' : 'text-muted-foreground'}`} aria-pressed={!calendarView} onClick={() => { setCalendarView(false); setSelectedDate(null); }}>List</button>
        </div>
        {calendarView && <EventCalendar dates={all.map((p) => p.date)} selected={selectedDate} onSelect={setSelectedDate} />}

        {/* A tapped day: its events, and adding one on that day. */}
        {selectedDate && (
          <section className="mb-8" aria-labelledby="day-heading">
            <h2 id="day-heading" className="mb-3 text-heading">{dayLabel}</h2>
            {onDay.length > 0
              ? <div className="listing-grid mb-3">{onDay.map(renderPlanCard)}</div>
              : <p className="mb-3 text-small text-muted-foreground">{isPastDay ? 'Nothing happened on this day.' : 'Nothing planned yet.'}</p>}
            {!isPastDay && (
              <button className={onDay.length ? 'btn-outline w-full' : 'btn-brand w-full'} onClick={() => onPlan?.(selectedDate)}>
                <Plus size={18} />{onDay.length ? `Add another on ${shortDay}` : `Add an event on ${shortDay}`}
              </button>
            )}
          </section>
        )}

        {!loading && (!online || failed) && (upcoming.length > 0 || canceled.length > 0 || trips.length > 0) && <OfflineNote offline={!online} onRetry={() => { void load(); }} />}
        {selectedDate ? null : loading ? (
          <p className="text-sm text-muted-foreground">Loading...</p>
        ) : failed && upcoming.length === 0 && canceled.length === 0 ? (
          <LoadError onRetry={load} />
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

            <section aria-labelledby="upcoming-heading">
              <h2 id="upcoming-heading" className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Upcoming</h2>
              {upcoming.length > 0
                ? <div className="listing-grid">{upcoming.map(renderPlanCard)}</div>
                : (
                  <div className="rounded-lg border border-border bg-card p-6 text-center">
                    <p className="text-small text-muted-foreground">Nothing coming up. Tap a day, or New event, to add one: a night out, or just a date with your people.</p>
                  </div>
                )}
            </section>

            {/* Past & cancelled, folded away and full strength (founder, 9 Dec: they sat
                there half visible). Each one can be deleted, or removed from my calendar. */}
            {canceled.length > 0 && (
              <section className="mt-8">
                <button className="flex min-h-11 w-full items-center justify-between gap-3 text-left" aria-expanded={showPast} onClick={() => setShowPast((v) => !v)}>
                  <span className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Past & cancelled <span className="tabular-nums">({canceled.length})</span></span>
                  <ChevronDown size={18} className={`shrink-0 text-muted-foreground transition-transform ${showPast ? 'rotate-180' : ''}`} />
                </button>
                {showPast && <div className="listing-grid mt-3">{canceled.map(renderPlanCard)}</div>}
              </section>
            )}
          </>
        )}
      </div>

      <Dialog open={!!acting} onOpenChange={(open) => { if (!open) closeAction(); }}>
        <DialogContent centered>
          {acted && isHost(acted) ? (acting?.past ? <>
            <DialogHeader>
              <DialogTitle>Delete this event?</DialogTitle>
              <DialogDescription>"{acted.title}" will be removed for everyone, guests included. This can't be undone.</DialogDescription>
            </DialogHeader>
            {actionError && <p role="alert" className="text-small text-destructive-text">{actionError}</p>}
            <button className="btn-destructive w-full" disabled={!!busy} onClick={handleDelete}>{busy === 'delete' ? 'Deleting…' : 'Delete event'}</button>
            <button className="btn-outline w-full" disabled={!!busy} onClick={closeAction}>Keep it</button>
          </> : <>
            <DialogHeader>
              <DialogTitle>Cancel or delete?</DialogTitle>
              <DialogDescription>
                Cancel keeps "{acted.title}" in Past & cancelled, and guests with the link see it's cancelled.
                Delete removes it for everyone and can't be undone.{willTell ? ' Guests with an account get a notification.' : ''}
              </DialogDescription>
            </DialogHeader>
            {actionError && <p role="alert" className="text-small text-destructive-text">{actionError}</p>}
            <button className="btn-outline w-full" disabled={!!busy} onClick={handleCancel}>{busy === 'cancel' ? 'Cancelling…' : 'Cancel event'}</button>
            <button className="btn-destructive w-full" disabled={!!busy} onClick={handleDelete}>{busy === 'delete' ? 'Deleting…' : 'Delete event'}</button>
            <button className="btn-ghost w-full" disabled={!!busy} onClick={closeAction}>Never mind</button>
          </>) : acted ? <>
            <DialogHeader>
              <DialogTitle>Remove from your calendar?</DialogTitle>
              <DialogDescription>"{acted.title}" stays for the host and everyone else. You just won't see it here.</DialogDescription>
            </DialogHeader>
            {actionError && <p role="alert" className="text-small text-destructive-text">{actionError}</p>}
            <button className="btn-primary w-full" disabled={!!busy} onClick={handleHide}>{busy === 'hide' ? 'Removing…' : 'Remove'}</button>
            <button className="btn-outline w-full" disabled={!!busy} onClick={closeAction}>Keep it</button>
          </> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
