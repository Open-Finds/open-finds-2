import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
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
import { SwipeTile } from '../components/SwipeTile';
import { Media } from '../components/Media';
import { BirthdaysWindow, BirthdayWindow } from '../components/Birthdays';
import { CalendarColours } from '../components/CalendarColours';
import { birthdayDay, birthdayIn, fetchBirthdays, fetchLabels, fetchMyAnswers, nextBirthday, NO_LABELS, outingDays, possessive, turning, type Answer, type Birthday, type Labels } from '../lib/sharedCalendar';
import { readMyRsvp } from '../lib/myRsvp';
import { useAlbumRecord, type Outing } from '../lib/albumRecord';
import { usePostPhotos } from '../lib/usePostPhotos';
import { EventCard, eventDay } from '../components/EventCard';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EventMenu } from '../components/EventMenu';
import { CalendarExportDialog } from '../components/AddToCalendar';
import { planToCalendarEvent, type CalendarEvent } from '../lib/calendar';
import { codeFor, eventKind, isEventColor, tokenColor, type Coded, type EventColor } from '../lib/eventColors';
import { useGlide } from '../lib/useGlide';
import { localDate } from '../lib/planner';
import { isUndecided } from '../lib/noDate';
import { addDays, coversDay, datesOf, isUpcoming } from '../lib/planDays';
import { groupEvents } from '../lib/eventGroups';
import { eventPhase } from '../lib/eventNow';
import { draftCard, dropDraft, keepDraft, placesSoFar, readDrafts, type DraftCard } from '../lib/planDrafts';
import { useUndoNote } from '../lib/undoNote';
import { MoreWindow } from '../components/MoreMenu';
import { Cake, CalendarDays, CalendarPlus, ChevronDown, Globe, Lock, MoreHorizontal, Palette, Pencil, Plus, Trash2 } from 'lucide-react';
import { QuokkaLoading } from '../components/Quokka';

type PlanWithMeta = Plan & {
  /** The first stop's time, "19:30"; absent in copies kept before 10 Dec. */
  startTime?: string;
  /** Names of the people who said yes; absent in copies kept before 10 Dec. */
  going?: string[];
  isGuest: boolean;
  /** Someone else's event the user co-hosts: they can edit it, not cancel it. */
  isCohost?: boolean;
  /** Someone invited me in the app. */
  invited?: boolean;
};

type TripWithMeta = Trip & {
  dayCount: number;
  totalStops: number;
};

const tripEnd = (t: Trip) => addDays(t.start_date, t.num_days - 1);

/** Outings on show before Show all. */
const FEW_DONE = 4;
/** As many as Home's. */
const NEXT_FEW = 5;

/** An album's first photo, or the picture a plan was given. */
function OutingPicture({ photo, url }: { photo?: string; url?: string | null }) {
  const { links } = usePostPhotos(photo ? [photo] : []);
  return photo ? links?.[0] ? <Media name={photo} url={links[0]} className="absolute inset-0 size-full object-cover" /> : null : <Cover url={url} />;
}

/** The years birthdays are drawn in, from this one. */
const YEARS = [-3, -2, -1, 0, 1, 2, 3, 4, 5];
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export function EventsPage({
  onOpenPlan, onPlan, onAlbum, owner, onDraft, currentFirst = false,
}: {
  /** Whose unfinished plans to show. */
  owner?: string;
  /** Carries on with an unfinished plan. */
  onDraft?: (id: string) => void;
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
  /** What I answered, by plan. null: not known, so nothing says "waiting". */
  const [answers, setAnswers] = useCachedState<Record<string, Answer> | null>('events:answers', null);
  const [labels, setLabels] = useCachedState<Labels>('events:labels', NO_LABELS);
  const [birthdays, setBirthdays] = useCachedState<Birthday[]>('events:birthdays', []);
  /** A birthday's id, everyone's, a new one, or the colours. */
  const [windowOpen, setWindowOpen] = useState<{ person: string } | 'birthdays' | 'add-birthday' | 'colours' | null>(null);
  const [notGoingOpen, setNotGoingOpen] = useState(false);
  const labelEdits = useRef(0);
  const readBirthdays = useCallback(() => { fetchBirthdays().then(setBirthdays, () => {}); }, [setBirthdays]);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  // Plans started and not finished, on this phone only (founder, 30 Dec 2026).
  const readCards = useCallback(() => (owner ? readDrafts(owner).map(draftCard) : []), [owner]);
  const [drafts, setDrafts] = useState<DraftCard[]>(readCards), [draftMenu, setDraftMenu] = useState<string | null>(null);
  const { floating: draftNote, say } = useUndoNote();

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
        const names = labelEdits.current;
        fetchLabels().then((mine) => { if (names === labelEdits.current) setLabels(mine); }, () => {});
        fetchMyAnswers().then(setAnswers, () => {});
        readBirthdays();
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
      const asked = new Set(invitedIds);
      const markCohost = (p: PlanWithMeta) => ({ ...p, invited: asked.has(p.id), isCohost: !!uid && !!p.owner_id && p.owner_id !== uid && hostedIds.has(p.id) });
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
  }, [setUpcoming, setCanceled, setTrips, setColors, setLabels, setAnswers, readBirthdays]);

  useEffect(() => {
    void load();
  }, [load]);
  // Quietly up to date when the signal comes back or the app is reopened.
  useRefreshOnReturn(() => { void load(); setDrafts(readCards()); });
  const online = useOnline();

  /** The window stays open and says so when it could not be cancelled. */
  const handleCancel = async () => {
    const plan = upcoming.find((p) => p.id === confirmId);
    if (!plan) return;
    await markPlanCanceled(plan.id);
    setUpcoming((prev) => prev.filter((p) => p.id !== plan.id));
    setCanceled((prev) => [{ ...plan, canceled: true }, ...prev]);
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
  const codeOf = (p: PlanWithMeta) => codeFor(eventKind(p), colors[p.id], labels);
  // What I said to somebody else's plan. This phone's own answer is newer than a list read before it.
  const answerOf = (p: PlanWithMeta) => !p.isGuest ? undefined : readMyRsvp(p.id)?.status ?? answers?.[p.id];
  /** Invited, and nothing said yet; and one I might come to. Both wear a ring. */
  const isWaiting = (p: PlanWithMeta) => !!p.invited && p.isGuest && !!answers && !p.canceled && isUpcoming(p, localDate()) && !['in', 'maybe', 'declined'].includes(answerOf(p) ?? '');
  const isOpen = (p: PlanWithMeta) => isWaiting(p) || (answerOf(p) === 'maybe' && isUpcoming(p, localDate()));
  const isOut = (p: PlanWithMeta) => answerOf(p) === 'declined';
  const everyPlan = [...upcoming, ...canceled], today = localDate(), birthdayCode = codeFor('birthday', null, labels);
  const trip = codeFor('trip', null, labels);
  const codes = [...new Map([...everyPlan.filter((p) => !isOut(p)).map(codeOf), ...(trips.length ? [trip] : []), ...(birthdays.length ? [birthdayCode] : [])].map((c) => [c.key, c])).values()];
  const kindsFirst = ['host', 'guest', 'trip', 'birthday'];
  const rank = (c: Coded) => (kindsFirst.includes(c.key) ? kindsFirst.indexOf(c.key) : kindsFirst.length);
  codes.sort((a, b) => rank(a) - rank(b));
  // The last event of the chosen colour may just have changed colour: show everything again.
  const active = codes.some((c) => c.key === filter) ? filter : null;
  const matches = (p: PlanWithMeta) => !isOut(p) && (!active || codeOf(p).key === active);
  const shownBirthdays = !active || active === birthdayCode.key ? birthdays : [];
  /** Said no to: off the calendar, but still to be found. */
  const notGoing = active ? [] : upcoming.filter(isOut);
  const shownTrips = !active || active === trip.key ? trips : [];
  const shownNow = happening.filter(matches);
  const shownUpcoming = ahead.filter(matches);
  const shownPast = past.filter((p) => !p.canceled && matches(p)), shownCanceled = past.filter((p) => p.canceled && matches(p));
  // Been and done: plans that are over, each with its album's photo, and albums that never had a plan (founder, 26 Dec 2026).
  const albumOf = new Map(outings.flatMap((o) => o.planId ? [[o.planId, o] as const] : []));
  const planIds = new Set(everyPlan.map((p) => p.id));
  const loose = active ? [] : outings.filter((o) => !(o.planId && planIds.has(o.planId)));

  // Mine, so they go with the colour of what I host.
  const hostCode = codeFor('host', null, labels), shownDrafts = !active || active === hostCode.key ? drafts : [];
  const discard = (d: DraftCard) => {
    const whole = owner && readDrafts(owner).find((x) => x.draftId === d.id);
    if (!owner || !whole) return;
    rememberPlaces();
    dropDraft(owner, d.id); setDrafts(readCards());
    say('Draft discarded', () => { keepDraft(owner, whole); setDrafts(readCards()); });
  };

  // The big tile shows the chosen day's events, or the next five when there are none (founder, 27 Dec 2026).
  // Canceled ones stay under Canceled.
  const onDay = (p: PlanWithMeta, day: string) => !p.canceled && !isUndecided(p) && coversDay(p, day);
  const tripOnDay = (t: TripWithMeta, day: string) => t.start_date <= day && day <= tripEnd(t);
  const chosen = selectedDate ? [...shownNow, ...shownUpcoming, ...shownPast].filter((p) => onDay(p, selectedDate)) : [];
  const chosenTrips = selectedDate ? shownTrips.filter((t) => tripOnDay(t, selectedDate)) : [];
  const chosenAlbums = selectedDate ? loose.filter((o) => o.day <= selectedDate && selectedDate <= (o.dayEnd ?? o.day)) : [];
  const chosenBirthdays = selectedDate ? shownBirthdays.filter((b) => birthdayIn(b, Number(selectedDate.slice(0, 4))) === selectedDate) : [];
  const chosenDrafts = selectedDate ? shownDrafts.filter((d) => d.dates.includes(selectedDate)) : [];
  const chosenIds = new Set([...chosenDrafts, ...chosen, ...chosenTrips, ...chosenAlbums, ...chosenBirthdays].map((p) => p.id));

  // Nothing on that day: offer to start one, above the next five.
  const emptyDay = !loading && !!selectedDate && chosenIds.size === 0;
  const hiddenByFilter = emptyDay && (everyPlan.some((p) => !isOut(p) && onDay(p, selectedDate)) || trips.some((t) => tripOnDay(t, selectedDate)) || birthdays.some((b) => birthdayIn(b, Number(selectedDate.slice(0, 4))) === selectedDate) || drafts.some((d) => d.dates.includes(selectedDate)));

  const marks = [
    ...shownDrafts.filter((d) => d.dates.length).map((d) => ({ id: d.id, dates: d.dates, token: hostCode.token, draft: true })),
    ...[...shownNow, ...shownUpcoming, ...shownPast].filter((p) => !isUndecided(p) && !p.canceled).map((p) => ({ id: p.id, dates: datesOf(p), token: codeOf(p).token, open: isOpen(p) })),
    // Every year: some behind, and as far ahead as anyone turns the pages.
    ...shownBirthdays.map((b) => ({ id: b.id, dates: YEARS.map((n) => birthdayIn(b, Number(today.slice(0, 4)) + n)), token: birthdayCode.token, birthday: true })),
    ...loose.filter((o) => o.day <= localDate()).map((o) => ({ id: o.id, dates: outingDays(o), token: outingDays(o).length > 1 ? trip.token : '--ai' })),
    ...shownTrips.map((t) => ({ id: t.id, dates: Array.from({ length: t.num_days }, (_, i) => addDays(t.start_date, i)), token: trip.token })),
  ].sort((a, b) => a.dates[0].localeCompare(b.dates[0]));

  // A day that has been shows a photo. Over several days, each shows another one of the album's.
  const pictures = new Map<string, DayPicture>(), done = localDate();
  for (const o of loose) outingDays(o).forEach((day, i) => { const photo = o.photos[i], url = i ? null : o.placePhoto; if (day <= done && !pictures.has(day) && (photo || url)) pictures.set(day, { photo, url }); });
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

  const openPerson = windowOpen && typeof windowOpen === 'object' ? birthdays.find((b) => b.id === windowOpen.person) : undefined;
  const menuPlan = everyPlan.find((p) => p.id === menuId);

  const menuDraft = drafts.find((d) => d.id === draftMenu);
  const confirmPlan = upcoming.find((p) => p.id === confirmId);


  // Only the soonest event says "Next up".
  const nextId = ahead.find((p) => p.date >= today && !isUndecided(p))?.id;
  const tag = (label: string) => (
    <span className="shrink-0 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-primary-soft-foreground">{label}</span>
  );

  // Past and canceled events have nothing left to cancel.
  const canCancel = (p: PlanWithMeta) => !p.isGuest && !p.isCohost && upcoming.some((u) => u.id === p.id) && (!currentFirst || eventPhase(p, now) !== 'past');
  const renderPlanCard = (p: PlanWithMeta) => (
    <div key={p.id} data-glide={p.id} data-date={p.date} className="relative">
      <EventCard
        compact
        hasAction
        token={codeOf(p).token}
        // Guests get the plan as their invite link shows it (RSVP, map,
        // calendar); the dashboard is the host's.
        onClick={() => (p.isGuest ? navigate(`/plan/${p.id}`) : onOpenPlan(p.id))}
        // Under Today, and under Date to be decided, the date goes without saying.
        badge={happening.includes(p) ? 'Happening now' : isWaiting(p) ? `Answer · ${eventDay(p.date)}` : p.id === nextId ? (p.date === today ? 'Next up' : `Next up · ${eventDay(p.date)}`) : (p.date === today || isUndecided(p)) && !p.canceled ? undefined : eventDay(p.date)}
        tags={p.isGuest ? tag(isWaiting(p) ? 'Invited' : answerOf(p) === 'maybe' ? 'Maybe' : 'Guest') : p.isCohost ? tag('Co-host') : null}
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

  const draftMore = (d: DraftCard, className: string, size: number) => <button type="button" aria-label={`Options for the draft ${d.title}`} onClick={() => setDraftMenu(d.id)} className={className}><MoreHorizontal size={size} aria-hidden /></button>;
  const renderDraftCard = (d: DraftCard) => <div key={d.id} data-glide={d.id} className="relative">
    <EventCard compact hasAction token="--muted-foreground" icon={<Pencil size={20} aria-hidden />} onClick={() => onDraft?.(d.id)} badge={d.date === today || isUndecided(d) ? undefined : eventDay(d.date)} tags={tag('Draft')} title={d.title} meta={placesSoFar(d.places)} />
    {draftMore(d, 'absolute right-1 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-info transition-colors hover:bg-muted', 22)}
  </div>;

  const open = (p: PlanWithMeta) => (p.isGuest ? navigate(`/plan/${p.id}`) : onOpenPlan(p.id));
  const more = (p: PlanWithMeta) => <button type="button" aria-label={`Options for ${p.title}`} onClick={() => setMenuId(p.id)} className="photo-round photo-chip after:absolute after:-inset-0.5 after:content-['']"><MoreHorizontal size={20} aria-hidden /></button>;
  /** The big tile's own size: a little higher with dots under the words. */
  const tall = (many: boolean) => ({ big: true, lifted: many, className: many ? 'h-52' : 'h-48' });
  /** A plan to come, on its photo: one of the next five, or of the chosen day (`onDay`), where the label is its time. */
  const renderNext = (p: PlanWithMeta, i: number, many: boolean, ofDay = false) => {
    // Short, so the label stays clear of the round buttons: no year on the first, only the day on the others.
    const day = p.date <= today ? 'Today' : eventDay(p.date), when = i || ofDay ? day : `Next up · ${day.replace(/ \d{4}$/, '')}`, isPublic = p.guests_can_invite !== false, Privacy = isPublic ? Globe : Lock;
    const time = p.startTime && (isAllDay(p, [{ time: p.startTime }]) ? 'All day' : formatTime(p.startTime)), going = p.going?.length ? `${p.going.length} going` : '';
    return <div key={p.id} data-glide={i ? undefined : p.id} data-date={p.date}><PhotoTile {...tall(many)} plain={!p.cover_url} tag={isWaiting(p) ? 'Are you in?' : (ofDay && time) || when} name={p.title} label={[p.title, isWaiting(p) && 'waiting for your answer', when, time, p.location, going].filter(Boolean).join(', ')}
      lines={[[isWaiting(p) && day, (!ofDay || isWaiting(p)) && time, p.location].filter(Boolean).join(' · ') || 'Meet-up details inside', [p.isGuest ? answerOf(p) === 'maybe' ? 'Maybe' : isWaiting(p) ? 'Invited' : 'Guest' : p.isCohost ? 'Co-host' : '', going].filter(Boolean).join(' · ')]}
      icon={<CalendarDays size={48} strokeWidth={1.5} />} onClick={() => open(p)}
      action={<span className="absolute left-2.5 top-2.5 flex gap-2">{more(p)}<span className="photo-round photo-chip"><Privacy size={18} role="img" aria-label={isPublic ? 'Public event' : 'Private event'} /></span></span>}><Cover url={p.cover_url} /></PhotoTile></div>;
  };
  /** Something that has been: a plan, or an album without one. */
  type Done = { day: string; plan?: PlanWithMeta; album?: Outing };
  const renderDone = ({ day, plan: p, album }: Done, big?: { many: boolean; first: boolean }) => {
    const name = p?.title ?? album!.title, photo = album?.photos[0], url = album?.placePhoto ?? p?.cover_url, n = album?.item.album?.length ?? 0;
    const about = n ? `${n} ${n === 1 ? 'photo' : 'photos'}` : p?.going?.length ? `${p.going.length} went` : p?.location ?? '';
    return <div key={p?.id ?? album!.id} data-glide={big && !big.first ? undefined : p?.id ?? album!.id}><PhotoTile {...(big ? { ...tall(big.many), tag: 'Been and done' } : { className: 'h-44', title: eventDay(day) })} plain={!photo && !url} name={name} label={[`Open ${name}`, eventDay(day), about].filter(Boolean).join(', ')} lines={[about]}
      icon={<CalendarDays size={40} strokeWidth={1.5} />} onClick={() => (p ? open(p) : onAlbum?.(album!.id))} action={p && <span className={big ? 'absolute left-2.5 top-2.5' : 'absolute right-1.5 top-1.5'}>{more(p)}</span>}><OutingPicture photo={photo} url={url} /></PhotoTile></div>;
  };

  const tripDates = (t: TripWithMeta) => (t.num_days > 1 ? `${eventDay(t.start_date)} – ${eventDay(tripEnd(t))}` : eventDay(t.start_date));

  const tripAbout = (t: TripWithMeta) => [t.destination, `${t.dayCount} day${t.dayCount === 1 ? '' : 's'}`, `${t.totalStops} stop${t.totalStops === 1 ? '' : 's'}`].filter(Boolean).join(' · ');
  const renderTripCard = (t: TripWithMeta) => (
    <div key={t.id} data-glide={t.id}><EventCard
      compact
      token={trip.token}
      onClick={() => navigate(`/trip/${t.id}`)}
      badge={tripDates(t)}
      tags={tag('Trip')}
      title={t.name}
      meta={tripAbout(t)}
    /></div>
  );
  const heading = 'text-sm font-semibold uppercase tracking-wide text-muted-foreground';
  /** What the big tile swipes through (founder, 27 Dec 2026), like Home's: everything on the chosen day, else the next five. */
  const dayTiles: { id: string; card: (many: boolean, first: boolean) => ReactNode }[] = [
    // First, as Finish plan above is about it.
    ...chosenDrafts.map((d) => ({ id: d.id, card: (many: boolean, first: boolean) => <div key={d.id} data-glide={first ? d.id : undefined}><PhotoTile {...tall(many)} plain tag="Draft" name={d.title} label={`Finish your draft, ${d.title}, ${placesSoFar(d.places)}`}
      lines={[placesSoFar(d.places), 'Only you can see this']} icon={<Pencil size={44} strokeWidth={1.5} />} onClick={() => onDraft?.(d.id)} onHold={() => setDraftMenu(d.id)}
      action={<span className="absolute left-2.5 top-2.5">{draftMore(d, "photo-round photo-chip after:absolute after:-inset-0.5 after:content-['']", 20)}</span>} /></div> })),
    ...chosen.map((p) => ({ id: p.id, card: (many: boolean, first: boolean) => isUpcoming(p, today) ? renderNext(p, first ? 0 : 1, many, true) : renderDone({ day: selectedDate!, plan: p, album: albumOf.get(p.id) }, { many, first }) })),
    ...chosenTrips.map((t) => ({ id: t.id, card: (many: boolean, first: boolean) => <div key={t.id} data-glide={first ? t.id : undefined}><PhotoTile {...tall(many)} plain tag="Trip" name={t.name} label={`Trip, ${t.name}, ${tripDates(t)}`} lines={[tripDates(t), tripAbout(t)]} icon={<CalendarDays size={48} strokeWidth={1.5} />} onClick={() => navigate(`/trip/${t.id}`)} /></div> })),
    ...chosenBirthdays.map((b) => ({ id: b.id, card: (many: boolean) => <PhotoTile key={b.id} {...tall(many)} plain tag="Birthday" name={`${possessive(b.name)} birthday`} label={[`${possessive(b.name)} birthday`, turning(b, selectedDate!)].filter(Boolean).join(', ')}
      lines={[turning(b, selectedDate!), b.note].filter(Boolean)} icon={<Cake size={48} strokeWidth={1.5} />} onClick={() => setWindowOpen({ person: b.id })} /> })),
    ...chosenAlbums.map((o) => ({ id: o.id, card: (many: boolean, first: boolean) => renderDone({ day: o.day, album: o }, { many, first }) })),
  ];
  const nextBirthdays = [...shownBirthdays].sort((a, b) => nextBirthday(a, today).localeCompare(nextBirthday(b, today)));
  const soon = shownUpcoming.filter((p) => p.date >= today && !isUndecided(p)).slice(0, NEXT_FEW);
  const nextTiles: typeof dayTiles = soon.map((p, i) => ({ id: p.id, card: (many) => renderNext(p, i, many) }));
  const tiles = dayTiles.length ? dayTiles : nextTiles;
  const bigTile = tiles.length > 0 && <SwipeTile key={tiles.map((t) => t.id).join()} label={dayTiles.length ? 'Events on this day' : 'Your next plans'} next={dayTiles.length ? 'Next event' : 'Next plan'}>{tiles.map((t, i) => () => t.card(tiles.length > 1, !i))}</SwipeTile>;
  // Only the tile's first card leaves the list: the others stay, so nothing is only behind a swipe.
  const inList = (p: { id: string }) => p.id !== tiles[0]?.id;
  const comingUp = [...shownUpcoming, ...shownDrafts].filter(inList).sort((a, b) => a.date.localeCompare(b.date));
  const doneList: Done[] = [...shownPast.filter(inList).map((p) => ({ day: p.date, plan: p, album: albumOf.get(p.id) })), ...loose.filter((o) => o.day <= today && inList(o)).map((o) => ({ day: o.day, album: o }))]
    .sort((a, b) => b.day.localeCompare(a.day));
  /** The next three, and the way to everyone's. */
  const birthdaySection = <section aria-label="Birthdays">
    <div className="mb-1 flex items-center justify-between gap-2"><h2 className={heading}>Birthdays</h2>
      <button type="button" className="min-h-11 px-1 text-small text-info" onClick={() => setWindowOpen('birthdays')}>{birthdays.length ? 'See all' : 'Add'}</button></div>
    {nextBirthdays.length ? <ul className="divide-y divide-border rounded-lg border border-border bg-card px-3">{nextBirthdays.slice(0, 3).map((b) => { const day = nextBirthday(b, today); return <li key={b.id}><button type="button" className="flex min-h-14 w-full items-center gap-3 text-left" onClick={() => setWindowOpen({ person: b.id })}>
      <Cake size={20} className="shrink-0" style={{ color: tokenColor(birthdayCode.token) }} aria-hidden /><span className="min-w-0 flex-1 truncate text-label">{b.name}</span><span className="shrink-0 text-small text-muted-foreground">{[day === today ? 'Today' : birthdayDay(day), turning(b, day)].filter(Boolean).join(' · ')}</span></button></li>; })}</ul>
      : <p className="text-small text-muted-foreground">Add your family and friends, and never miss one.</p>}
  </section>;
  const clearDay = <button type="button" className="min-h-11 shrink-0 px-1 text-small text-info" onClick={() => chooseDay(null)}>Clear day</button>;
  const dayName = selectedDate ? parseLocalDate(selectedDate).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' }) : '';

  /** Under a chosen day, planned or not. Any other plan starts from Add. */
  const canPlanDay = !!onPlan && !!selectedDate && selectedDate >= today;
  /** One unfinished plan on that day: that is what they came back for. Another one starts from Add. */
  const toFinish = chosenDrafts.length === 1 ? chosenDrafts[0] : undefined;
  /** Right under the calendar, so a tap on a date and a tap here starts a plan, without scrolling (founder, 28 Dec 2026). */
  const dayNote = !emptyDay ? '' : hiddenByFilter ? 'Your events this day are another colour. Choose All to see them.' : selectedDate! >= today ? 'Nothing planned yet.' : 'This day has passed. Plans start from today.';
  const dayBar = selectedDate && <section aria-label="The chosen day" className="relative z-10 mb-4">
    <div className="flex items-center justify-between gap-2"><h2 className={heading}>{dayName}</h2>{clearDay}</div>
    {dayNote && <p className="mb-2 text-small text-muted-foreground">{dayNote}</p>}
    <div className="flex gap-2">
      {toFinish ? <button type="button" className="btn-primary min-w-0 flex-1 px-3" onClick={() => onDraft?.(toFinish.id)}><Pencil size={17} className="shrink-0" aria-hidden />Finish plan</button> : canPlanDay && <button type="button" className="btn-primary min-w-0 flex-1 px-3" onClick={() => onPlan?.(selectedDate)}><Plus size={18} className="shrink-0" aria-hidden />Create plan</button>}
      {signedIn && <button type="button" className="btn-ai-soft min-w-0 flex-1 px-3" aria-label="Add a birthday" onClick={() => setWindowOpen('add-birthday')}><Cake size={17} className="shrink-0" aria-hidden />{canPlanDay ? 'Birthday' : 'Add a birthday'}</button>}
    </div>
  </section>;

  return (
    <div className="ux-page plans-page">
      {/* Its month is the top of the page; on a wide screen it stays beside the list. */}
      <div className="plans-month"><EventCalendar marks={marks} pictures={pictures} selected={selectedDate} onSelect={chooseDay} />
      {dayBar}</div>
      <div className="mx-auto w-full">
        {/* The last one fades out under the edge, so it is clear there are more; the colours stay beside them (founder, 28 Dec 2026). */}
        {(codes.length > 1 || signedIn) && <div className="mb-4 flex items-center gap-1">
          <div role="group" aria-label="Show events by colour" className="chip-row -ml-[18px] flex min-w-0 flex-1 gap-2 overflow-x-auto py-0.5 pl-[18px] pr-10 [scrollbar-width:none]">
          {codes.length > 1 && [null, ...codes].map((c) => {
            const on = active === (c?.key ?? null);
            return <button key={c?.key ?? 'all'} type="button" aria-pressed={on} onClick={() => chooseFilter(c?.key ?? null)}
              className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-small font-semibold transition-colors ${on ? 'border-primary bg-card ring-2 ring-inset ring-primary' : 'border-border bg-card text-foreground hover:bg-muted'}`}>
              {c && <span aria-hidden className="size-2.5 rounded-full" style={{ background: tokenColor(c.token) }} />}{c?.label ?? 'All'}
            </button>;
          })}
          </div>
          {signedIn && <button type="button" className="page-round shrink-0" aria-label="Colours" onClick={() => setWindowOpen('colours')}><Palette size={20} aria-hidden /></button>}
        </div>}
        {colorError && <p role="alert" className="mb-4 text-small text-destructive-text">{colorError}</p>}

        <div ref={listRef}>
        {chosenIds.size > 0 && <section aria-label="Events on the chosen day" className="mb-6">
          {bigTile}
        </section>}

        {!loading && (!online || failed) && (upcoming.length > 0 || canceled.length > 0 || trips.length > 0 || drafts.length > 0) && <OfflineNote offline={!online} onRetry={() => { void load(); }} />}
        {loading ? (
          <QuokkaLoading />
        ) : failed && upcoming.length === 0 && canceled.length === 0 && !drafts.length ? (
          <LoadError onRetry={load} />
        ) : (
          <>
            {upcoming.length === 0 && canceled.length === 0 && trips.length === 0 && loose.length === 0 && !drafts.length ? !emptyDay && (
              <div className="rounded-lg border border-border bg-card p-8 text-center">
                <p className="text-sm text-muted-foreground">
                  Your next good night starts here.
                </p>
                {onPlan && <button type="button" className="btn-primary mt-4" onClick={() => onPlan()}><Plus size={18} aria-hidden />Create plan</button>}
                {signedIn && <div className="mt-6 text-left">{birthdaySection}</div>}
              </div>
            ) : (
              <div className="space-y-6">
                {shownNow.some(inList) && (
                  <section aria-label="Happening now">
                    <h2 className={`mb-2 ${heading}`}>Happening now</h2>
                    <div className="listing-grid">{shownNow.filter(inList).map((p) => renderPlanCard(p))}</div>
                  </section>
                )}
                {!dayTiles.length && bigTile && <section aria-label="Next up">{bigTile}</section>}
                {groupEvents(comingUp).map((group) => (
                  <section key={group.label} aria-label={group.label}>
                    <h2 className={`mb-2 ${heading}`}>{group.label}</h2>
                    <div className="listing-grid">{group.events.map((p) => ('draft' in p ? renderDraftCard(p) : renderPlanCard(p)))}</div>
                  </section>
                ))}

                {signedIn && (!active || active === birthdayCode.key) && birthdaySection}

                {shownUpcoming.length === 0 && shownNow.length === 0 && shownTrips.length === 0 && !shownDrafts.length && active !== birthdayCode.key && !(emptyDay && canPlanDay) && (
                  <div className="rounded-lg border border-border bg-card p-6 text-center"><p className="text-small text-muted-foreground">No upcoming events.</p>
                    {onPlan && <button type="button" className="btn-primary mt-3" onClick={() => onPlan()}><Plus size={18} aria-hidden />Create plan</button>}</div>
                )}

                {shownTrips.some(inList) && (
                  <section aria-label="Trips">
                    <h2 className={`mb-2 ${heading}`}>Trips</h2>
                    <div className="listing-grid">{shownTrips.filter(inList).map(renderTripCard)}</div>
                  </section>
                )}

                {doneList.length > 0 && <section aria-label="Been and done">
                  <h2 className={`mb-2 ${heading}`}>Been and done</h2>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{(allDone ? doneList : doneList.slice(0, FEW_DONE)).map((d) => renderDone(d))}</div>
                  {doneList.length > FEW_DONE && !allDone && <button type="button" className="btn-outline btn-sm mt-2 w-full text-info" onClick={() => setAllDone(true)}>Show all {doneList.length}</button>}
                </section>}

                {notGoing.length > 0 && <section aria-label="Not going">
                  <h2><button type="button" aria-expanded={notGoingOpen} onClick={() => setNotGoingOpen((o) => !o)} className="flex min-h-11 items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                    Not going ({notGoing.length})<ChevronDown size={16} aria-hidden className={`transition-transform ${notGoingOpen ? 'rotate-180' : ''}`} /></button></h2>
                  {notGoingOpen && <div className="listing-grid mt-2 opacity-60">{notGoing.map((p) => renderPlanCard(p))}</div>}
                </section>}

                {/* Folded away until asked for (founder, 10 Dec). */}
                {shownCanceled.length > 0 && (
                  <section aria-label="Cancelled">
                    <h2><button type="button" aria-expanded={pastOpen} onClick={() => setPastOpen((o) => !o)}
                      className="flex min-h-11 items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                      Cancelled ({shownCanceled.length})
                      <ChevronDown size={16} aria-hidden className={`transition-transform ${pastOpen ? 'rotate-180' : ''}`} />
                    </button></h2>
                    {pastOpen && <div className="listing-grid mt-2 opacity-60">{shownCanceled.map((p) => renderPlanCard(p))}</div>}
                  </section>
                )}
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

      {draftNote()}
      {menuDraft && <MoreWindow title={menuDraft.title} about={`Draft · ${eventDay(menuDraft.date)}`} onClose={() => setDraftMenu(null)} actions={[
        { label: 'Finish plan', icon: Pencil, onChoose: () => onDraft?.(menuDraft.id) },
        { label: 'Discard', hint: 'Take it off your calendar', icon: Trash2, danger: true, onChoose: () => discard(menuDraft) }]} />}
      {windowOpen === 'colours' && <CalendarColours labels={labels} onChange={(next) => { labelEdits.current++; setLabels(next); }} onClose={() => setWindowOpen(null)} />}
      {(windowOpen === 'birthdays' || windowOpen === 'add-birthday') && <BirthdaysWindow adding={windowOpen === 'add-birthday'} on={selectedDate} people={nextBirthdays} today={today} onOpen={(b) => setWindowOpen({ person: b.id })} onChanged={readBirthdays} onClose={() => setWindowOpen(null)} />}
      {openPerson && <BirthdayWindow key={openPerson.id} person={openPerson} today={today} onPlan={onPlan} onChanged={readBirthdays} onClose={() => setWindowOpen(null)} />}
      {menuPlan && <EventMenu key={menuPlan.id} plan={menuPlan} labels={labels} onColours={() => { setMenuId(null); setWindowOpen('colours'); }} kind={eventKind(menuPlan)} signedIn={signedIn} canCancel={canCancel(menuPlan)}
        color={isEventColor(colors[menuPlan.id]) ? colors[menuPlan.id] as EventColor : undefined}
        onColor={(color) => void changeColor(menuPlan.id, color)}
        onCancel={() => { setMenuId(null); setConfirmId(menuPlan.id); }} onClose={() => setMenuId(null)} />}
      {Array.isArray(exporting) && <CalendarExportDialog open events={exporting} name="The Unsaved events" onClose={() => setExporting(null)} />}

      <ConfirmDialog open={!!confirmPlan} onOpenChange={(open) => { if (!open) setConfirmId(null); }} title="Cancel this event?" confirm="Cancel event" keep="Keep event"
        body={`“${confirmPlan?.title ?? ''}” will show as cancelled. Anyone with the link sees that it is off, and the places stay on it.`} onConfirm={handleCancel} />
    </div>
  );
}
