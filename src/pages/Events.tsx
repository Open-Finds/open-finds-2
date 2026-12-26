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
  fetchEventColors,
  saveEventColor,
  fetchStopsForPlans,
  type Plan,
  type Trip,
  supabase,
} from '../lib/supabase';
import { navigate } from '../lib/router';
import { hasCached, useCachedState, useOnline, useRefreshOnReturn } from '../lib/cache';
import { OfflineNote } from '../components/OfflineNote';
import { LoadError } from '../components/LoadError';
import { EventCalendar, type DayPicture } from '../components/EventCalendar';
import { Cover, PhotoTile } from '../components/HomeTiles';
import { Media } from '../components/Media';
import { useAlbumRecord, type Outing } from '../lib/albumRecord';
import { usePostPhotos } from '../lib/usePostPhotos';
import { EventCard, eventDay } from '../components/EventCard';
import { EventMenu } from '../components/EventMenu';
import { CalendarExportDialog } from '../components/AddToCalendar';
import { planToCalendarEvent, type CalendarEvent } from '../lib/calendar';
import { codeFor, eventKind, isEventColor, tokenColor, type Coded, type EventColor } from '../lib/eventColors';
import { useGlide } from '../lib/useGlide';
import { localDate } from '../lib/planner';
import { isUndecided } from '../lib/noDate';
import { addDays, coversDay, datesOf, isUpcoming, lastDay } from '../lib/planDays';
import { groupEvents } from '../lib/eventGroups';
import { eventPhase } from '../lib/eventNow';
import { CalendarDays, CalendarPlus, ChevronDown, Globe, Lock, MoreHorizontal, Plus, X } from 'lucide-react';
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

const tripEnd = (t: Trip) => addDays(t.start_date, t.num_days - 1);
const TRIP = codeFor('trip');

/** Outings on show before Show all. */
const FEW_DONE = 4;

/** An album's first photo, or the picture a plan was given. */
function OutingPicture({ photo, url }: { photo?: string; url?: string | null }) {
  const { links } = usePostPhotos(photo ? [photo] : []);
  return photo ? links?.[0] ? <Media name={photo} url={links[0]} className="absolute inset-0 size-full object-cover" /> : null : <Cover url={url} />;
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export function EventsPage({
  onOpenPlan, onPlan, onAlbum, currentFirst = false,
}: {
  /** Opens an album that wasn't made from a plan. */
  onAlbum?: (id: string) => void;
  onOpenPlan: (planId: string) => void; /** Starts a plan, on the calendar day that's selected if there is one (never a day that has passed). */
  onPlan?: (date?: string) => void;
  /** MD's Settings, tracker 14: what's on now at the top, and nothing moves to past until it has ended. */
  currentFirst?: boolean;
}) {
  // A day tapped in the calendar: its events move to the top of the list.
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  // Remembered between visits; the fresh lists load behind them.
  const [upcoming, setUpcoming] = useCachedState<PlanWithMeta[]>('events:upcoming', []);
  const [canceled, setCanceled] = useCachedState<PlanWithMeta[]>('events:canceled', []);
  const [trips, setTrips] = useCachedState<TripWithMeta[]>('events:trips', []);
  const [loading, setLoading] = useState(() => !hasCached('events:upcoming'));
  // The person's own event colours, kept on the phone too, so they show at once and with no signal (founder, 23 Dec).
  const [colors, setColors] = useCachedState<Record<string, string>>('events:colors', {});
  const [colorError, setColorError] = useState('');
  const [signedIn, setSignedIn] = useState(false);
  const [filter, setFilter] = useState<Coded['key'] | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'loading' | CalendarEvent[] | null>(null);
  const [exportError, setExportError] = useState('');
  const [failed, setFailed] = useState(false);
  const [pastOpen, setPastOpen] = useState(false), [allDone, setAllDone] = useState(false);
  const { outings } = useAlbumRecord(signedIn);
  const listRef = useRef<HTMLDivElement>(null);
  const rememberPlaces = useGlide(listRef);
  // A colour picked while the list loads must not be undone by the older answer.
  const colorEdits = useRef(0);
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
      const startTime = p.start_time ?? startTimes.get(p.id) ?? (guest ? sortStops(await fetchStops(p.id))[0]?.time : undefined);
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
      setSignedIn(!!session);
      if (session) {
        const edits = colorEdits.current;
        // Not worth holding up the list, or failing it.
        void fetchEventColors().then((mine) => { if (mine && edits === colorEdits.current) setColors(mine); }, () => {});
      }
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
      const upcomingPlans = allActive.filter((p) => isUpcoming(p, todayStr)).sort((a, b) => a.date.localeCompare(b.date));
      const canceledPlans = Array.from(new Map(
        [...hostedCanceled.filter((p) => !isOld(p)), ...allActive.filter((p) => !isUpcoming(p, todayStr))].map((p) => [p.id, p]),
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
  }, [setUpcoming, setCanceled, setTrips, setColors]);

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
    rememberPlaces();
    setSelectedDate(date);
  };
  const chooseFilter = (key: Coded['key'] | null) => {
    rememberPlaces();
    setFilter(key);
  };

  // Every event's colour, and the filter: the kinds and own colours in use (founder, 23 Dec).
  const codeOf = (p: PlanWithMeta) => codeFor(eventKind(p), colors[p.id]);
  const everyPlan = [...upcoming, ...canceled];
  const codes = [...new Map([...everyPlan.map(codeOf), ...(trips.length ? [TRIP] : [])].map((c) => [c.key, c])).values()];
  const kindsFirst = ['host', 'guest', 'trip'];
  const rank = (c: Coded) => (kindsFirst.includes(c.key) ? kindsFirst.indexOf(c.key) : kindsFirst.length);
  codes.sort((a, b) => rank(a) - rank(b));
  // The last event of the chosen colour may just have changed colour: show everything again.
  const active = codes.some((c) => c.key === filter) ? filter : null;
  const matches = (p: PlanWithMeta) => !active || codeOf(p).key === active;
  const shownTrips = !active || active === TRIP.key ? trips : [];
  const shownNow = happening.filter(matches);
  const shownUpcoming = ahead.filter(matches);
  const shownPast = past.filter((p) => !p.canceled && matches(p)), shownCanceled = past.filter((p) => p.canceled && matches(p));
  // Been and done: plans that are over, each with its album's photo, and albums that never had a plan (founder, 26 Dec 2026).
  const albumOf = new Map(outings.flatMap((o) => o.planId ? [[o.planId, o] as const] : []));
  const planIds = new Set(everyPlan.map((p) => p.id));
  const loose = active ? [] : outings.filter((o) => !(o.planId && planIds.has(o.planId)));

  // The chosen day's events move to the top, on bigger cards, and push the rest down (founder, 20 and 23 Dec).
  // Canceled ones stay under Canceled.
  const onDay = (p: PlanWithMeta, day: string) => !p.canceled && !isUndecided(p) && coversDay(p, day);
  const tripOnDay = (t: TripWithMeta, day: string) => t.start_date <= day && day <= tripEnd(t);
  const chosen = selectedDate ? [...shownNow, ...shownUpcoming, ...shownPast].filter((p) => onDay(p, selectedDate)) : [];
  const chosenTrips = selectedDate ? shownTrips.filter((t) => tripOnDay(t, selectedDate)) : [];
  const chosenAlbums = selectedDate ? loose.filter((o) => o.day === selectedDate) : [];
  const chosenIds = new Set([...chosen, ...chosenTrips, ...chosenAlbums].map((p) => p.id));
  const notChosen = (p: { id: string }) => !chosenIds.has(p.id);

  // Nothing on that day: offer to start one, above what's still to come that month (founder, 23 Dec).
  const emptyDay = !loading && !!selectedDate && chosenIds.size === 0;
  const hiddenByFilter = emptyDay && (everyPlan.some((p) => onDay(p, selectedDate)) || trips.some((t) => tripOnDay(t, selectedDate)));
  const month = selectedDate?.slice(0, 7) ?? '';
  const inMonth = (from: string, to: string) => from.slice(0, 7) <= month && month <= to.slice(0, 7);
  const monthName = selectedDate ? parseLocalDate(selectedDate).toLocaleDateString('en-AU', { month: 'long' }) : '';
  const monthPlans = emptyDay ? [...shownNow, ...shownUpcoming].filter((p) => !isUndecided(p) && inMonth(p.date, lastDay(p))) : [];
  const monthTrips = emptyDay ? shownTrips.filter((t) => tripEnd(t) >= localDate() && inMonth(t.start_date, tripEnd(t))) : [];

  const marks = [
    ...[...shownNow, ...shownUpcoming, ...shownPast].filter((p) => !isUndecided(p) && !p.canceled).map((p) => ({ id: p.id, dates: datesOf(p), token: codeOf(p).token })),
    ...loose.filter((o) => o.day <= localDate()).map((o) => ({ id: o.id, dates: [o.day], token: '--ai' })),
    ...shownTrips.map((t) => ({ id: t.id, dates: Array.from({ length: t.num_days }, (_, i) => addDays(t.start_date, i)), token: TRIP.token })),
  ].sort((a, b) => a.dates[0].localeCompare(b.dates[0]));

  // A day that has been shows a photo. Over several days, each shows another one of the album's.
  const pictures = new Map<string, DayPicture>(), done = localDate();
  for (const o of loose) if (o.day <= done && !pictures.has(o.day) && (o.photos[0] || o.placePhoto)) pictures.set(o.day, { photo: o.photos[0], url: o.placePhoto });
  for (const p of [...shownPast, ...shownNow, ...shownUpcoming]) if (!isUndecided(p)) datesOf(p).forEach((day, i) => {
    const album = albumOf.get(p.id), photo = album?.photos[i], url = i ? null : album?.placePhoto ?? p.cover_url;
    if (day <= done && (photo || (url && day < done))) pictures.set(day, { photo, url });
  });

  const changeColor = async (id: string, color: EventColor | null) => {
    const before = colors[id];
    const put = (value?: string | null) => setColors((all) => {
      const next = { ...all };
      if (value) next[id] = value; else delete next[id];
      return next;
    });
    const edit = ++colorEdits.current;
    setColorError('');
    put(color);
    try { await saveEventColor(id, color); }
    catch {
      if (edit === colorEdits.current) put(before);
      setColorError("Couldn't save the colour. Check your connection and try again.");
    }
  };

  // Every upcoming event with a date, as one calendar file.
  const datedUpcoming = [...happening, ...ahead].filter((p) => !isUndecided(p));
  const exportAll = async () => {
    setExporting('loading'); setExportError('');
    try {
      const stops = await fetchStopsForPlans(datedUpcoming.map((p) => p.id));
      // As in enrichPlans: only someone else's event can have stops the table hides.
      const events = await Promise.all(datedUpcoming.map(async (p) =>
        planToCalendarEvent(p, stops.get(p.id) ?? (p.isGuest ? await fetchStops(p.id) : []))));
      setExporting(events);
    } catch {
      setExporting(null);
      setExportError("Couldn't load your events. Check your connection and try again.");
    }
  };

  const menuPlan = everyPlan.find((p) => p.id === menuId);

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
  const renderPlanCard = (p: PlanWithMeta, big = false) => (
    <div key={p.id} data-glide={p.id} data-date={p.date} data-chosen={big ? '' : undefined} className="relative">
      <EventCard
        compact={!big}
        hasAction
        token={codeOf(p).token}
        // Guests get the plan as their invite link shows it (RSVP, map,
        // calendar); the dashboard is the host's.
        onClick={() => (p.isGuest ? navigate(`/plan/${p.id}`) : onOpenPlan(p.id))}
        // Under Today, and under Date to be decided, the date goes without saying.
        badge={happening.includes(p) ? 'Happening now' : p.id === nextId ? (p.date === today ? 'Next up' : `Next up · ${eventDay(p.date)}`) : (p.date === today || isUndecided(p)) && !p.canceled ? undefined : eventDay(p.date)}
        tags={p.isGuest ? tag('Guest') : p.isCohost ? tag('Co-host') : null}
        title={p.title}
        isPublic={p.guests_can_invite !== false}
        meta={[p.startTime && (isAllDay(p, [{ time: p.startTime }]) ? !isUndecided(p) && 'All day' : formatTime(p.startTime)), p.location].filter(Boolean).join(' · ') || 'Meet-up details inside'}
        going={p.going}
        coverUrl={p.cover_url}
      />
      <button
        type="button"
        onClick={() => setMenuId(p.id)}
        aria-label={`Options for ${p.title}`}
        className="absolute right-1 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-info transition-colors hover:bg-muted"
      >
        <MoreHorizontal size={22} aria-hidden />
      </button>
    </div>
  );

  const open = (p: PlanWithMeta) => (p.isGuest ? navigate(`/plan/${p.id}`) : onOpenPlan(p.id));
  const more = (p: PlanWithMeta) => <button type="button" aria-label={`Options for ${p.title}`} onClick={() => setMenuId(p.id)} className="photo-round photo-chip after:absolute after:-inset-0.5 after:content-['']"><MoreHorizontal size={20} aria-hidden /></button>;
  /** What is next, on its photo. */
  const renderNext = (p: PlanWithMeta) => {
    const when = p.date <= today ? 'Next up · Today' : `Next up · ${eventDay(p.date)}`, isPublic = p.guests_can_invite !== false, Privacy = isPublic ? Globe : Lock;
    const time = p.startTime && (isAllDay(p, [{ time: p.startTime }]) ? 'All day' : formatTime(p.startTime)), going = p.going?.length ? `${p.going.length} going` : '';
    return <div key={p.id} data-glide={p.id} data-date={p.date}><PhotoTile big plain={!p.cover_url} className="h-48" tag={when} name={p.title} label={[p.title, when, time, p.location, going].filter(Boolean).join(', ')}
      lines={[[time, p.location].filter(Boolean).join(' · ') || 'Meet-up details inside', [p.isGuest ? 'Guest' : p.isCohost ? 'Co-host' : '', going].filter(Boolean).join(' · ')]}
      icon={<CalendarDays size={48} strokeWidth={1.5} />} onClick={() => open(p)}
      action={<span className="absolute left-2.5 top-2.5 flex gap-2">{more(p)}<span className="photo-round photo-chip"><Privacy size={18} role="img" aria-label={isPublic ? 'Public event' : 'Private event'} /></span></span>}><Cover url={p.cover_url} /></PhotoTile></div>;
  };
  /** Something that has been: a plan, or an album without one. */
  type Done = { day: string; plan?: PlanWithMeta; album?: Outing };
  const renderDone = ({ day, plan: p, album }: Done) => {
    const name = p?.title ?? album!.title, photo = album?.photos[0], url = album?.placePhoto ?? p?.cover_url, n = album?.item.album?.length ?? 0;
    const about = n ? `${n} ${n === 1 ? 'photo' : 'photos'}` : p?.going?.length ? `${p.going.length} went` : p?.location ?? '';
    return <div key={p?.id ?? album!.id} data-glide={p?.id ?? album!.id}><PhotoTile className="h-44" plain={!photo && !url} title={eventDay(day)} name={name} label={[`Open ${name}`, eventDay(day), about].filter(Boolean).join(', ')} lines={[about]}
      icon={<CalendarDays size={40} strokeWidth={1.5} />} onClick={() => (p ? open(p) : onAlbum?.(album!.id))} action={p && <span className="absolute right-1.5 top-1.5">{more(p)}</span>}><OutingPicture photo={photo} url={url} /></PhotoTile></div>;
  };

  const tripDates = (t: TripWithMeta) => (t.num_days > 1 ? `${eventDay(t.start_date)} – ${eventDay(tripEnd(t))}` : eventDay(t.start_date));

  const renderTripCard = (t: TripWithMeta) => (
    <div key={t.id} data-glide={t.id}><EventCard
      compact
      token={TRIP.token}
      onClick={() => navigate(`/trip/${t.id}`)}
      badge={tripDates(t)}
      tags={tag('Trip')}
      title={t.name}
      meta={[t.destination, `${t.dayCount} day${t.dayCount === 1 ? '' : 's'}`, `${t.totalStops} stop${t.totalStops === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
    /></div>
  );
  const heading = 'text-sm font-semibold uppercase tracking-wide text-muted-foreground';
  const doneList: Done[] = [...shownPast.filter(notChosen).map((p) => ({ day: p.date, plan: p, album: albumOf.get(p.id) })), ...loose.filter((o) => o.day <= today && notChosen(o)).map((o) => ({ day: o.day, album: o }))]
    .sort((a, b) => b.day.localeCompare(a.day));
  const next = shownUpcoming.find((p) => p.id === nextId && notChosen(p));
  const chosenNow = chosen.filter((p) => isUpcoming(p, today)), chosenDone: Done[] = [...chosen.filter((p) => !isUpcoming(p, today)).map((p) => ({ day: selectedDate!, plan: p, album: albumOf.get(p.id) })), ...chosenAlbums.map((o) => ({ day: o.day, album: o }))];
  const clearDay = <button type="button" className="min-h-11 shrink-0 px-1 text-small text-info" onClick={() => chooseDay(null)}>Clear day</button>;
  const dayName = selectedDate ? parseLocalDate(selectedDate).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' }) : '';

  return (
    <div className="ux-page">
      <div className="mx-auto w-full">
        {/* Level with the bell, which is fixed in the top right corner. */}
        <div className="-mt-[60px] mb-6 flex min-h-11 items-center justify-between gap-3 pr-14"><PageTitle>Plans</PageTitle>{onPlan && <button type="button" className="btn-primary btn-sm" onClick={planDay}><Plus size={17} />New</button>}</div>
        <EventCalendar marks={marks} pictures={pictures} selected={selectedDate} onSelect={chooseDay} />
        {codes.length > 1 && <div role="group" aria-label="Show events by colour" className="-mx-[18px] mb-4 flex gap-2 overflow-x-auto px-[18px] py-0.5 [scrollbar-width:none]">
          {[null, ...codes].map((c) => {
            const on = active === (c?.key ?? null);
            return <button key={c?.key ?? 'all'} type="button" aria-pressed={on} onClick={() => chooseFilter(c?.key ?? null)}
              className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-small font-semibold transition-colors ${on ? 'border-primary bg-card ring-2 ring-inset ring-primary' : 'border-border bg-card text-foreground hover:bg-muted'}`}>
              {c && <span aria-hidden className="size-2.5 rounded-full" style={{ background: tokenColor(c.token) }} />}{c?.label ?? 'All'}
            </button>;
          })}
        </div>}
        {colorError && <p role="alert" className="mb-4 text-small text-destructive-text">{colorError}</p>}

        <div ref={listRef}>
        {chosenIds.size > 0 && <section aria-label="Events on the chosen day" className="mb-6">
          <div className="mb-1 flex items-center justify-between gap-2"><h2 className={heading}>{dayName}</h2>{clearDay}</div>
          {chosenNow.length + chosenTrips.length > 0 && <div className="listing-grid">{chosenNow.map((p) => renderPlanCard(p, true))}{chosenTrips.map(renderTripCard)}</div>}
          {chosenDone.length > 0 && <div className={`mt-2 grid gap-2 ${chosenDone.length > 1 ? 'grid-cols-2 sm:grid-cols-3' : ''}`}>{chosenDone.map(renderDone)}</div>}
        </section>}
        {emptyDay && <>
          <section data-glide="empty-day" aria-label="The chosen day" className="mb-6 rounded-lg border border-border bg-card p-4">
            <div className="flex items-center justify-between gap-2"><h2 className="text-subheading">{dayName}</h2>{clearDay}</div>
            <p className="text-small text-muted-foreground">{hiddenByFilter ? 'Your events this day are another colour. Choose All to see them.' : selectedDate >= today ? 'Nothing planned yet.' : 'Nothing was planned.'}</p>
            {onPlan && selectedDate >= today && <button type="button" className="btn-ai-soft mt-3 w-full" onClick={planDay}><Plus size={17} aria-hidden />Create event on this day</button>}
          </section>
          <section aria-label={`Coming up in ${monthName}`}>
            <h2 className={`mb-2 ${heading}`}>Coming up in {monthName}</h2>
            {monthPlans.length + monthTrips.length > 0
              ? <div className="listing-grid">{monthPlans.map((p) => renderPlanCard(p))}{monthTrips.map(renderTripCard)}</div>
              : <p className="text-small text-muted-foreground">Nothing else coming up in {monthName}.</p>}
          </section>
        </>}

        {!loading && (!online || failed) && (upcoming.length > 0 || canceled.length > 0 || trips.length > 0) && <OfflineNote offline={!online} onRetry={() => { void load(); }} />}
        {loading ? (
          <QuokkaLoading />
        ) : failed && upcoming.length === 0 && canceled.length === 0 ? (
          <LoadError onRetry={load} />
        ) : (
          <>
            {upcoming.length === 0 && canceled.length === 0 && trips.length === 0 && loose.length === 0 ? !emptyDay && (
              <div className="rounded-lg border border-border bg-card p-8 text-center">
                <p className="text-sm text-muted-foreground">
                  Your next good night starts here.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {!emptyDay && <>
                {shownNow.some(notChosen) && (
                  <section aria-label="Happening now">
                    <h2 className={`mb-2 ${heading}`}>Happening now</h2>
                    <div className="listing-grid">{shownNow.filter(notChosen).map((p) => renderPlanCard(p))}</div>
                  </section>
                )}
                {next && <section aria-label="Next up">{renderNext(next)}</section>}
                {groupEvents(shownUpcoming.filter((p) => notChosen(p) && p !== next)).map((group) => (
                  <section key={group.label} aria-label={group.label}>
                    <h2 className={`mb-2 ${heading}`}>{group.label}</h2>
                    <div className="listing-grid">{group.events.map((p) => renderPlanCard(p))}</div>
                  </section>
                ))}

                {shownUpcoming.length === 0 && shownNow.length === 0 && shownTrips.length === 0 && (
                  <p className="rounded-lg border border-border bg-card p-6 text-center text-sm text-muted-foreground">No upcoming events.</p>
                )}

                {shownTrips.some(notChosen) && (
                  <section aria-label="Trips">
                    <h2 className={`mb-2 ${heading}`}>Trips</h2>
                    <div className="listing-grid">{shownTrips.filter(notChosen).map(renderTripCard)}</div>
                  </section>
                )}

                {doneList.length > 0 && <section aria-label="Been and done">
                  <h2 className={`mb-2 ${heading}`}>Been and done</h2>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{(allDone ? doneList : doneList.slice(0, FEW_DONE)).map(renderDone)}</div>
                  {doneList.length > FEW_DONE && !allDone && <button type="button" className="btn-outline btn-sm mt-2 w-full text-info" onClick={() => setAllDone(true)}>Show all {doneList.length}</button>}
                </section>}

                {/* Folded away until asked for (founder, 10 Dec). */}
                {shownCanceled.length > 0 && (
                  <section aria-label="Canceled">
                    <h2><button type="button" aria-expanded={pastOpen} onClick={() => setPastOpen((o) => !o)}
                      className="flex min-h-11 items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                      Canceled ({shownCanceled.length})
                      <ChevronDown size={16} aria-hidden className={`transition-transform ${pastOpen ? 'rotate-180' : ''}`} />
                    </button></h2>
                    {pastOpen && <div className="listing-grid mt-2 opacity-60">{shownCanceled.map((p) => renderPlanCard(p))}</div>}
                  </section>
                )}
                </>}
              </div>
            )}
            {datedUpcoming.length > 0 && <div className="mt-6 text-center">
              <button type="button" className="inline-flex min-h-11 items-center gap-2 px-2 text-small font-semibold text-info disabled:opacity-50" disabled={exporting === 'loading'} onClick={() => void exportAll()}>
                <CalendarPlus size={17} aria-hidden />{exporting === 'loading' ? 'Getting your events…' : 'Add all events to my calendar'}
              </button>
              {exportError && <p role="alert" className="text-small text-destructive-text">{exportError}</p>}
            </div>}
          </>
        )}
        </div>
      </div>

      {menuPlan && <EventMenu key={menuPlan.id} plan={menuPlan} kind={eventKind(menuPlan)} signedIn={signedIn} canCancel={canCancel(menuPlan)}
        color={isEventColor(colors[menuPlan.id]) ? colors[menuPlan.id] as EventColor : undefined}
        onColor={(color) => void changeColor(menuPlan.id, color)}
        onCancel={() => { setMenuId(null); setConfirmId(menuPlan.id); }} onClose={() => setMenuId(null)} />}
      {Array.isArray(exporting) && <CalendarExportDialog open events={exporting} name="The Unsaved events" onClose={() => setExporting(null)} />}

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
