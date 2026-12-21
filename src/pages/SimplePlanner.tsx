import { memo, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useBackHandler } from '../lib/back';
import { useStartOver } from '../lib/useStartOver';
import { PageTitle } from '../components/PageTitle';
import { ArrowLeftRight, Bookmark, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronUp, Clock, GripVertical, LocateFixed, Plane, Search, Shuffle, Sun, Trash2, Users, X } from 'lucide-react';
import { Reorder, useDragControls, useReducedMotion } from 'framer-motion';
import { fetchSavedVenues, fetchCollectionVenueIds, fetchPlan, fetchStops, nightKey, sortStopsForNight, canEditPlan, fetchPlannerSixStopSupport, fetchPlannerTimingSupport, fetchPlannerDaysSupport, fetchCollections, fetchEventInfoSupport, hasPremium, type Collection, type SavedVenue } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { CATEGORIES, CATEGORY_LABELS, plannerReducer, distanceKm, randomSaved, savedCandidate, venueKey,
  readPlannerDraft, persistPlannerDraft, localDate, emptyDraft, emptyDetails, draftFromStops, NO_PLACE, ownPlace,
  type DayWay, type PlannerDraft, type PlannerVenue, type PlannerMode, type Category, type DraftStop, type PlanDetails, type PlanFlow } from '../lib/planner';
import { confirmPlannerEvent, savePlannerEdits } from '../lib/plannerApi';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { matchesVenueSearch } from '../lib/venueSearch';
import { geocodeAddress } from '../lib/apiKeys';
import { estimateSeconds } from '../lib/travel';
import { locateUser, quietLocation, type Coord } from '../lib/geolocation';
import { locateFromSaves, suburbsOf } from '../lib/suburbs';
import { VenueThumb } from '../components/VenueThumb';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '../components/ui/dialog';
import { EventInfoField } from '../components/EventInfoField';
import { PrivacySwitch } from '../components/PrivacySwitch';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DayTabs, MoveDayDialog } from '../components/TripDays';
import { FindPlacesDialog } from '../components/FindPlacesDialog';
import { ViewSwitch, VenueSelectItem } from '../components/SavedVenuesControls';
import { CategoryIcon } from '../components/CategoryChips';
import { CategoryList, ChoiceButton, FlowCard, FoundPlace, PlaceSearch, StopTime, type PlaceOption } from '../components/PlanFlow';
import { addDays, dayHeading, MAX_DAYS, planDays } from '../lib/planDays';
import { allDays, moveToDay, openDay, openDayOf, randomiseDays, setDayCount, setDays, stopTotal } from '../lib/trip';
import { NO_DATE } from '../lib/noDate';
import { requestPasswordPrompt } from '../lib/passwordPrompt';
import { DEFAULT_START, detailsProblem, endsNextDay, settleDetails } from '../lib/planDetails';
import { ALL_DAY_END, ALL_DAY_START, eventStart } from '../lib/allDay';
import { loadVenuePrefs, saveVenuePrefs, type VenueView } from '../lib/venueSort';
import { quokkaArt } from '../lib/looks';
import { useLook } from '../components/ThemeProvider';
import { QuokkaLoading } from '../components/Quokka';
import { cn } from '../lib/utils';
import { MdDistanceBar, type DistanceFrom } from '../components/MdDistanceBar';
import { formatKm } from '../lib/venueSort';
import type { PlanPrivacy } from '../lib/mdSettings';
import { formatTime } from '../lib/time';

/**
 * Create plan, a page that grows one card at a time (founder, 20 Dec 2026). It is built for people who go with the
 * flow: one question at a time, each answer folding into a line with an arrow to open it again.
 *   1. Out for a day, or a few?  2. When? (the phone's own calendar, or decide later)
 *   3. For each day: Surprise me (from where, how far, what kinds) / I know where I'm going (saved venues, with
 *      search, collections, categories and views) / No venues needed (a place name or address), or leave it free.
 * Each stop has its own time box over its photo, "No time" until set, and is dragged by its grip to reorder.
 * The quokka says what comes next, and a strip at the top keeps the date, day and stops in sight.
 * Create plan saves straight away and opens the itinerary page (founder, 8 Dec).
 * Editing a plan (the pencil on the itinerary page) opens here too, with its stops already in (founder, 7 Dec).
 */
const MAX_STOPS = 6;
const PAGE = 12;
const modeOf = (w: DayWay): PlannerMode => (w === 'free' ? 'saved' : w);
const shortDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/,/g, '');
// Surprise me's starting place and travel limit, remembered on this phone.
const startKey = (owner: string) => `unsaved:random-night-start:${owner}`;
function readStart(owner: string): { place: string; minutes: number; located?: boolean } {
  try { const v = JSON.parse(localStorage.getItem(startKey(owner)) ?? 'null'); if (v && typeof v.place === 'string' && Number.isInteger(v.minutes)) return v; } catch { /* none */ }
  return { place: '', minutes: 30 };
}
const TIP_KEY = 'unsaved:reorder-tip-seen';

/** A day's way of picking and whether it is finished, kept with the draft so a kept plan reopens where it was. */
function withDay(d: PlannerDraft, i: number, p: { way?: DayWay | null; done?: boolean }): PlannerDraft {
  const n = allDays(d).length; const f = d.flow ?? {};
  const ways = Array.from({ length: n }, (_, k) => f.ways?.[k] ?? null);
  const done = Array.from({ length: n }, (_, k) => !!f.done?.[k]);
  if (p.way !== undefined) ways[i] = p.way;
  if (p.done !== undefined) done[i] = p.done;
  return { ...d, flow: { ...f, ways, done } };
}
const everyDay = (d: PlannerDraft, way: DayWay, done: boolean): PlannerDraft => {
  const n = allDays(d).length;
  return { ...d, flow: { ...d.flow, span: true, ways: Array(n).fill(way), done: Array(n).fill(done) } };
};

function startDraft(owner: string, seed: PlannerVenue[], collectionId: string, mode?: PlannerMode): PlannerDraft {
  let d = readPlannerDraft(owner);
  const unfinished = stopTotal(allDays(d)) > 0 || (d.mode === 'own' && !!d.eventInfo?.trim());
  // A fresh plan must not carry over a name, date or answers from an earlier one.
  if (!unfinished) d = { ...setDayCount(d, 1), details: undefined, name: '', flow: undefined, mode: 'random' };
  if (d.mode !== 'random' && d.mode !== 'saved' && d.mode !== 'own') d = { ...d, mode: 'random' };
  if (!unfinished && (mode === 'random' || mode === 'saved')) d = withDay({ ...d, mode }, 0, { way: mode });
  // A kept plan whose date has passed asks for the date again.
  if (d.details?.date && d.details.date !== NO_DATE && d.details.date < localDate()) d = { ...d, details: { ...d.details, date: '', endDate: '' }, flow: { ...d.flow, when: false } };
  if (seed.length || collectionId) d = { ...d, mode: 'saved' };
  if (collectionId && !unfinished) d = withDay(d, 0, { way: 'saved' });
  // More than fit on one day: spread over as many days as they need.
  if (seed.length > MAX_STOPS) d = setDayCount(d, Math.max(allDays(d).length, Math.ceil(seed.length / MAX_STOPS)));
  for (const venue of seed) {
    if (d.stops.length >= MAX_STOPS && d.days) { const room = allDays(d).findIndex((x) => x.stops.length < MAX_STOPS); if (room >= 0) d = openDay(d, room); }
    d = plannerReducer(d, { type: 'add', venue });
  }
  if (seed.length > MAX_STOPS) d = openDay(d, 0);
  if (seed.length) d = everyDay(d, 'saved', true);
  return d;
}

export function SimplePlanner({ mode, seed = [], collectionId = '', editPlanId, date, startOver = 0, onDone, onCancel, onDirty, distances = false, startPrivacy }: {
  /** MD's Settings, tracker 22. */
  distances?: boolean;
  /** MD's Settings, tracker 27. Every stop now has its own time box (founder, 20 Dec), so this changes nothing. */
  ownStopTime?: boolean;
  /** MD's Settings, tracker 26: how a new plan starts. Left out, as usual: public, or private with your own place. */
  startPrivacy?: PlanPrivacy;
  /** Rises when Create plans is tapped in the menu while already here: back to the first card. */
  startOver?: number;
  /** The calendar day the plan was started from. */
  date?: string;
  mode?: PlannerMode; seed?: PlannerVenue[]; collectionId?: string; editPlanId?: string;
  onDone: (id: string) => void; onCancel: () => void; onDirty: (dirty: boolean) => void;
}) {
  const { session, displayName, subscriptionTier, premiumUnlocked } = useAuth();
  const { look } = useLook();
  const owner = session?.user.id ?? 'anonymous';
  const [draft, dispatch] = useReducer(plannerReducer, undefined, () => editPlanId ? { ...emptyDraft(), editPlanId, mode: 'saved' as const } : startDraft(owner, seed, collectionId, mode));
  // A home address shouldn't be open to anyone with the link, so a plan with an own place starts private.
  const [ownPublic, setOwnPublic] = useState(false);
  // Tracker 26: plans without your own place, and the answer to "Ask me".
  const [planPublic, setPlanPublic] = useState(startPrivacy !== 'private');
  const [askingPrivacy, setAskingPrivacy] = useState(false);
  const askedPublic = useRef<boolean | null>(null);
  const [distanceFrom, setDistanceFrom] = useState<DistanceFrom | null>(null);
  const [measure, setMeasure] = useState<'start' | 'previous'>('start');
  // Off until chosen, so a plan's name never spoils a surprise (founder, 17 Dec).
  const [infoSupported, setInfoSupported] = useState(false);
  useEffect(() => { let live = true; void fetchEventInfoSupport().then((ok) => { if (live) setInfoSupported(ok); }, () => {}); return () => { live = false; }; }, []);
  const [saved, setSaved] = useState<SavedVenue[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingPlan, setLoadingPlan] = useState(!!editPlanId);
  const [collectionIds, setCollectionIds] = useState<string[] | null>(null);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [from, setFrom] = useState(collectionId);
  // Null until the server answers; only a server that can't store days skips "a day, or a few?".
  const [daysSupported, setDaysSupported] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void fetchPlannerDaysSupport().then((ok) => { if (live) setDaysSupported(ok); }, () => { if (live) setDaysSupported(false); });
    fetchCollections().then((rows) => { if (live) setCollections(rows); }, () => {});
    return () => { live = false; };
  }, []);
  const [fewerDays, setFewerDays] = useState<number | null>(null);
  const [moving, setMoving] = useState<DraftStop | null>(null);
  const [searchingGoogle, setSearchingGoogle] = useState(false);
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [shown, setShown] = useState(PAGE);
  const [search, setSearch] = useState('');
  const [view, setView] = useState<VenueView>(() => loadVenuePrefs().view);
  const [place, setPlace] = useState(() => readStart(owner).place);
  const [placeAt, setPlaceAt] = useState<Coord | null>(null);
  const [placeQuery, setPlaceQuery] = useState('');
  const [meetQuery, setMeetQuery] = useState('');
  const [minutes, setMinutes] = useState(() => readStart(owner).minutes);
  const [finding, setFinding] = useState(false);
  const [placeNote, setPlaceNote] = useState('');
  // Where the phone is, kept in memory only. Read without asking; "Use my location" is what asks.
  const [here, setHere] = useState<Coord | null>(null);
  const quiet = useRef<Promise<Coord | null> | null>(null);
  useEffect(() => {
    if (editPlanId) return;
    let live = true;
    const located = readStart(owner).located;
    quiet.current = quietLocation().then((coord) => coord ?? (located ? locateUser().catch(() => null) : null));
    void quiet.current.then((coord) => { if (live && coord) setHere((now) => now ?? coord); });
    return () => { live = false; };
  }, [editPlanId, owner]);
  const [located, setLocated] = useState(() => !!readStart(owner).located);
  // No travel limit, for this visit only: next time starts at the limit again.
  const [anywhere, setAnywhere] = useState(false);
  const [shortNotice, setShortNotice] = useState('');
  const suburbs = useMemo(() => suburbsOf(saved), [saved]);
  useEffect(() => { try { localStorage.setItem(startKey(owner), JSON.stringify({ place, minutes, located })); } catch { /* optional */ } }, [owner, place, minutes, located]);
  // A starting suburb remembered from last time is found in the saves once they load, with no lookup.
  useEffect(() => { if (place && !placeAt && saved.length) setPlaceAt(locateFromSaves(place, saved)); }, [place, placeAt, saved]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // Which answered card is open again, if any.
  const [opened, setOpened] = useState<'span' | 'when' | null>(null);
  const [few, setFew] = useState(false);
  const [dayCount, setDayCountChoice] = useState(3);
  // "Make it a trip" opens a day count here, 2 to 28 (founder, 20 Dec: it stopped at 2).
  const [tripCount, setTripCount] = useState<number | null>(null);
  const [tipSeen, setTipSeen] = useState(() => { try { return !!localStorage.getItem(TIP_KEY); } catch { return false; } });
  // Details: blank means the default (all day, suggested name). Kept with the draft.
  const [details, setDetails] = useState<PlanDetails>(() => {
    const start = draft.details ?? { ...emptyDetails(), name: draft.name };
    return { ...start, ...(date ? { date, endDate: start.endDate > date ? start.endDate : '' } : {}) };
  });
  useEffect(() => { if (!editPlanId) dispatch({ type: 'patch', patch: { details } }); }, [details, editPlanId]);
  const pendingPlanId = useRef<string | undefined>(draft.pendingPlanId);
  const finished = useRef(false);
  const top = useRef<HTMLElement>(null);

  const stops = draft.stops;
  const days = allDays(draft);
  const day = openDayOf(draft);
  const multi = days.length > 1;
  const total = stopTotal(days);
  const flow: PlanFlow = draft.flow ?? {};
  const ways = days.map((_, i) => flow.ways?.[i] ?? null);
  const doneDays = days.map((_, i) => !!flow.done?.[i]);
  const dayWay = ways[day];
  const dayDone = doneDays[day];
  const allDone = doneDays.every(Boolean);
  const anyOwn = ways.includes('own');
  const spanDone = !!editPlanId || !!flow.span || daysSupported === false;
  const whenDone = !!editPlanId || !!date || !!flow.when;
  const dateChosen = !!details.date && details.date !== NO_DATE;
  const tripDate = dateChosen ? details.date : null;
  // A day's settings are open until it is finished, then fold into one line.
  const [panel, setPanel] = useState(() => !editPlanId && !dayDone);

  const resize = (d: PlannerDraft, n: number): PlannerDraft => {
    let next = setDayCount(d, n);
    const f = next.flow ?? {};
    next = { ...next, flow: { ...f, span: true, ways: Array.from({ length: n }, (_, k) => f.ways?.[k] ?? null), done: Array.from({ length: n }, (_, k) => !!f.done?.[k]) } };
    return next;
  };
  const applyDays = (n: number, open?: number) => {
    let next = resize(draft, n);
    if (open !== undefined) next = openDay(next, open);
    dispatch({ type: 'reset', draft: next });
    setDetails((now) => ({ ...now, endDate: n > 1 && now.date && now.date !== NO_DATE ? addDays(now.date, n - 1) : '' }));
    setOpened(null); setFew(false);
    const shown = openDayOf(next);
    setPanel(!next.flow?.done?.[shown]);
  };
  const chooseDays = (n: number) => { setNotice(''); if (days.slice(n).some((x) => x.stops.length)) setFewerDays(n); else applyDays(n); };
  const goToDay = (i: number) => {
    setNotice('');
    const w = ways[i];
    dispatch({ type: 'reset', draft: { ...openDay(draft, i), mode: w ? modeOf(w) : draft.mode } });
    setPanel(!doneDays[i]);
    window.setTimeout(() => top.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 50);
  };
  const dirty = total > 0 || !!editPlanId || (anyOwn && !!draft.eventInfo?.trim());
  // Editing has no address of its own, so the phone's Back would move the page underneath: ask first instead.
  useBackHandler(!!editPlanId, () => setLeaving(true));
  useEffect(() => { onDirty(dirty); return () => onDirty(false); }, [dirty, onDirty]);
  // A new plan's draft is kept on the phone; edits to a saved plan are not.
  useEffect(() => { if (!finished.current && !editPlanId) persistPlannerDraft(owner, draft); }, [draft, owner, editPlanId]);
  useEffect(() => {
    let live = true;
    const savedRequest = fetchSavedVenues();
    savedRequest.then((v) => { if (live) setSaved(v); }, () => { if (live) setError('Your saved venues could not be loaded. Close and reopen Create plan to try again.'); })
      .finally(() => { if (live) setLoading(false); });
    if (editPlanId) Promise.all([fetchPlan(editPlanId), fetchStops(editPlanId), savedRequest.catch(() => [] as SavedVenue[])]).then(async ([p, rows, venues]) => {
      if (!live) return;
      if (!p || !await canEditPlan(p, owner)) { if (live) setError('Only the host or a co-host can edit this plan.'); return; }
      if (!live) return;
      const ordered = sortStopsForNight(rows);
      const start = eventStart(p, ordered) || DEFAULT_START;
      const known = venues.map(savedCandidate);
      const base: PlannerDraft = { ...emptyDraft(), mode: 'saved', name: p.title, date: p.date, startTime: start,
        endTime: p.end_time?.slice(0, 5) ?? '', endNextDay: !!p.end_date && p.end_date > p.date, location: p.location ?? '', editPlanId, originalType: p.type };
      const count = planDays(p, ordered);
      const loaded = count === 1 ? draftFromStops(base, ordered, known)
        : setDays(base, Array.from({ length: count }, (_, i) => draftFromStops(base, ordered.filter((s) => (s.day ?? 1) === i + 1), known).stops));
      dispatch({ type: 'reset', draft: everyDay({ ...loaded, flow: { when: true } }, 'saved', true) });
      const endDate = p.end_date && p.end_time && p.end_date > p.date ? p.end_date : '';
      setDetails({ name: p.title, date: p.date, endDate, startTime: start, endTime: p.end_time?.slice(0, 5) ?? '' });
    }, () => { if (live) setError('This plan could not be loaded. Close and try again.'); }).finally(() => { if (live) setLoadingPlan(false); });
    return () => { live = false; };
  }, [editPlanId, owner]);
  useEffect(() => {
    let live = true;
    setCollectionIds(null);
    if (from) fetchCollectionVenueIds(from).then((ids) => { if (live) setCollectionIds(ids); }, () => { if (live) { setFrom(''); setError('That collection could not be opened. Showing all your saved venues.'); } });
    return () => { live = false; };
  }, [from]);

  const candidates = useMemo(() => saved.map(savedCandidate), [saved]);
  const inCollection = (v: PlannerVenue) => !collectionIds || collectionIds.includes(v.id);
  const rawById = useMemo(() => new Map(saved.map((s) => [s.id, s])), [saved]);
  const matchesSearch = (v: PlannerVenue) => { const raw = rawById.get(v.id); return !search.trim() || (raw ? matchesVenueSearch(raw, search) : false); };
  const searched = candidates.filter(inCollection).filter(matchesSearch);
  const listed = searched.filter((v) => category === 'all' || v.category === category);
  useEffect(() => { setShown(PAGE); }, [category, search, from]);
  const otherDay = (v: PlannerVenue) => days.findIndex((x, i) => i !== day && x.stops.some((s) => venueKey(s) === venueKey(v)));
  const isPicked = (v: PlannerVenue) => stops.some((s) => venueKey(s) === venueKey(v));
  const counts = draft.counts;
  const wanted = Object.values(counts).reduce((sum, n) => sum + n, 0);
  // Surprise me picks from saves not already on another day, within the travel limit of where it starts.
  const onOtherDays = useMemo(() => new Set(days.flatMap((x, i) => (i === day ? [] : x.stops.map(venueKey)))), [days, day]);
  const origin: Coord | null = anywhere ? null : place.trim() ? placeAt : here;
  const near = (pool: PlannerVenue[], at: Coord | null) => (at ? pool.filter((v) => v.lat != null && v.lon != null && estimateSeconds(at, { lat: v.lat, lon: v.lon }, 'driving') <= minutes * 60) : pool);
  const pool = candidates.filter(inCollection).filter((v) => !onOtherDays.has(venueKey(v)));
  const nearby = near(pool, origin);
  const available = Object.fromEntries(CATEGORIES.map((c) => [c, nearby.filter((v) => v.category === c).length])) as Record<Category, number>;
  const suggestedName = multi ? `${days.length}-day trip` : anyOwn && !stops.some((s) => s.source !== 'external') ? (stops[0] ? `Plan at ${stops[0].name}` : 'My plan') : stops[0] ? `Out with ${stops[0].name}` : 'A little adventure';
  // A stop keeps the time typed on it; the rest have none (founder, 20 Dec).
  const withTimes = (list: DraftStop[], start: string) => list.map((s) => (s.timeSet && s.time ? { ...s, timeSet: true } : { ...s, time: start, timeSet: false }));

  const pickWay = (w: DayWay) => {
    setNotice(''); setError('');
    dispatch({ type: 'reset', draft: withDay({ ...draft, mode: modeOf(w) }, day, { way: w, done: w === 'free' }) });
    setPanel(w !== 'free');
  };
  // Back to the ways of picking. The stops stay.
  const backToWays = () => { setNotice(''); dispatch({ type: 'reset', draft: withDay(draft, day, { way: null, done: false }) }); setPanel(true); };
  const finishDay = (next: PlannerDraft = draft) => { dispatch({ type: 'reset', draft: withDay(next, day, { done: true }) }); setPanel(false); };
  useStartOver(startOver, () => {
    setLeaving(false); setOpened(null); setFew(false); setNotice('');
    dispatch({ type: 'reset', draft: { ...draft, flow: { ...flow, span: false, when: false } } });
    // The date is asked again, so it starts blank (a calendar day stays).
    if (!date) setDetails((now) => ({ ...now, date: '', endDate: '' }));
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  });
  // What is saved: the "to be confirmed" stand-in only while the plan has no real place at all.
  const finalStops = (): DraftStop[][] => {
    const byDay = days.map((x) => x.stops.filter((s) => s.name !== NO_PLACE));
    if (byDay.some((l) => l.length)) return byDay;
    const at = Math.max(0, ways.indexOf('own'));
    return byDay.map((l, i) => (i === at ? plannerReducer({ ...draft, mode: 'own', stops: [] }, { type: 'add', venue: ownPlace({ name: NO_PLACE, address: '' })! }).stops : l));
  };
  const toggle = (v: PlannerVenue) => {
    setNotice('');
    if (isPicked(v)) dispatch({ type: 'remove', key: venueKey(v) });
    else if (stops.length >= MAX_STOPS) setNotice(`Six stops is the most for one ${multi ? 'day' : 'plan'}. Remove one to add another.`);
    else dispatch({ type: 'add', venue: { ...v } });
  };
  const addPlace = (v: PlannerVenue) => {
    setNotice(''); setMeetQuery('');
    if (isPicked(v)) { setNotice('That place is already in your plan.'); return; }
    if (stops.length >= MAX_STOPS) { setNotice('Six stops is the most for one day.'); return; }
    dispatch({ type: 'add', venue: v });
  };
  // "Surprise me for the other days too": the same mix for every day still to plan, each day's places close together.
  const surpriseRest = () => {
    setError(''); setNotice('');
    const rest = days.map((_, i) => i).filter((i) => i > day && !doneDays[i]);
    let next = { ...draft, days: allDays(draft).map((x, i) => (rest.includes(i) ? { ...x, counts: { ...counts } } : x)), day } as PlannerDraft;
    next = randomiseDays(next, rest, near(candidates.filter(inCollection), origin));
    for (const i of rest) next = withDay(next, i, { way: 'random', done: true });
    const last = rest[rest.length - 1] ?? day;
    next = openDay(next, last);
    dispatch({ type: 'reset', draft: { ...next, mode: 'random' } });
    const after = allDays(next);
    const short = rest.filter((i) => after[i].stops.length < Math.min(MAX_STOPS, wanted));
    if (short.length) setNotice(`There weren't enough saved venues for ${short.length === 1 ? dayHeading(null, short[0] + 1).toLowerCase() : `${short.length} of the days`}. Open a day to change its mix.`);
    setPanel(false);
  };
  // Nothing is looked up until Plan my stops: then the place is found once (and remembered).
  const randomise = async (noLimit = anywhere) => {
    if (finding) return;
    setError(''); setNotice(''); setPlaceNote('');
    let at: Coord | null = null;
    const typed = noLimit ? '' : place.trim();
    if (typed) {
      at = placeAt;
      if (!at) {
        setFinding(true);
        at = locateFromSaves(typed, saved) ?? await geocodeAddress(typed).catch(() => null);
        setFinding(false);
        if (!at) { setPlaceNote(`Couldn't find “${typed}”. Try a suburb where you've saved a venue, or choose Anywhere.`); return; }
        setPlaceAt(at);
      }
    } else if (!noLimit) {
      at = here;
      // Tapped before the phone answered: wait for it (three seconds at most).
      if (!at && quiet.current) { setFinding(true); at = await Promise.race([quiet.current, new Promise<null>((done) => window.setTimeout(() => done(null), 3000))]); setFinding(false); }
    }
    const picked = randomSaved(draft, near(pool, at), Math.random, at);
    finishDay(plannerReducer({ ...draft, mode: 'random' }, { type: 'random', venues: picked }));
    const kept = stops.filter((s) => s.addedFrom !== 'random');
    const short = CATEGORIES.filter((c) => counts[c] > 0 && picked.filter((v) => v.category === c).length + kept.filter((s) => s.category === c).length < counts[c]);
    const where = typed || (at ? 'you' : '');
    if (short.length) {
      const text = `Found ${picked.length + kept.length} of ${wanted}: not enough ${short.map((c) => CATEGORY_LABELS[c].toLowerCase()).join(', ')} saved${where ? ` within ${minutes} min of ${where}` : ''}. ${where ? 'Try a longer time, or' : 'Save more, or'} change the mix.`;
      setNotice(text); setShortNotice(where ? text : '');
    }
  };
  const searchAnywhere = () => { setAnywhere(true); setPlace(''); setPlaceAt(null); void randomise(true); };
  const startFromMe = async () => {
    setPlaceNote(''); setFinding(true);
    try { setHere(here ?? await locateUser()); setLocated(true); setAnywhere(false); setPlace(''); setPlaceAt(null); setPlaceQuery(''); }
    catch { setLocated(false); setPlaceNote("Couldn't get your location. Search a suburb instead."); }
    finally { setFinding(false); }
  };
  const chooseSuburb = (s: string) => { setPlace(s); setPlaceAt(locateFromSaves(s, saved)); setAnywhere(false); setPlaceQuery(''); setPlaceNote(''); };
  const lookUp = async (text: string) => {
    setPlaceQuery(''); setPlaceNote(''); setFinding(true);
    const at = locateFromSaves(text, saved) ?? await geocodeAddress(text).catch(() => null);
    setFinding(false);
    if (!at) { setPlaceNote(`Couldn't find “${text}”. Check the spelling, or choose Anywhere.`); return; }
    setPlace(text); setPlaceAt(at); setAnywhere(false);
  };
  const placeOptions = (): PlaceOption[] => {
    const q = placeQuery.trim().toLowerCase();
    const matches = suburbs.filter((s) => s.toLowerCase().includes(q)).slice(0, 5);
    return [...matches.map((s): PlaceOption => ({ key: `s:${s}`, label: s, sub: 'Where you have saves', pick: () => chooseSuburb(s) })),
      ...(matches.some((s) => s.toLowerCase() === q) ? [] : [{ key: 'look', label: `Search for “${placeQuery.trim()}”`, sub: 'Find this place', kind: 'search' as const, pick: () => void lookUp(placeQuery.trim()) }])];
  };
  const meetOptions = (): PlaceOption[] => {
    const q = meetQuery.trim();
    const mine = candidates.filter((v) => (rawById.get(v.id) ? matchesVenueSearch(rawById.get(v.id)!, q) : false)).slice(0, 3);
    const typed = /^\d/.test(q) ? ownPlace({ name: '', address: q }) : ownPlace({ name: q, address: '' });
    return [...(typed ? [{ key: 'typed', label: `Use “${q}”`, sub: /^\d/.test(q) ? 'As an address' : 'As a place name', kind: 'place' as const, pick: () => addPlace(typed) }] : []),
      ...mine.map((v): PlaceOption => ({ key: v.id, label: v.name, sub: v.address, pick: () => addPlace(v) }))];
  };

  const create = () => {
    if (startPrivacy === 'ask' && !editPlanId && askedPublic.current === null) { setAskingPrivacy(true); return; }
    void finalise();
  };
  const choosePrivacy = (isPublic: boolean) => { askedPublic.current = isPublic; setAskingPrivacy(false); create(); };
  const finalise = async (chosen: PlanDetails = details) => {
    let d = chosen;
    if (busy || finished.current) return;
    setBusy(true); setError('');
    try {
      if (!d.date) d = { ...d, date: localDate() };
      // Several days: it finishes on the last one, unless a later finish date was chosen.
      const last = multi && d.date !== NO_DATE ? addDays(d.date, days.length - 1) : '';
      d = multi ? { ...d, endDate: last && d.endDate < last ? last : last && d.endDate } : d;
      const problem = detailsProblem(d);
      if (problem) throw new Error(problem);
      const settled = settleDetails(d);
      // No times: all day. Without end times on the server, it can't be stored, so it starts at 7 pm.
      const timing = !!settled.endTime && await fetchPlannerTimingSupport();
      const wantsAllDay = settled.startTime === ALL_DAY_START && settled.endTime === ALL_DAY_END;
      const allDay = wantsAllDay && timing;
      const start = wantsAllDay && !allDay ? DEFAULT_START : settled.startTime || DEFAULT_START;
      const end = wantsAllDay && !allDay ? '' : settled.endTime;
      const byDay = finalStops();
      const list = byDay.flat();
      const withOwn = anyOwn || list.some((s) => s.addedFrom === 'own');
      const isPublic = editPlanId ? undefined
        : startPrivacy === 'ask' && askedPublic.current !== null ? askedPublic.current
        : withOwn ? ownPublic : startPrivacy ? planPublic : undefined;
      const final: PlannerDraft = {
        ...draft, name: d.name.trim() || suggestedName, date: d.date, startTime: start,
        endTime: end, endDate: end ? settled.endDate : '', endNextDay: endsNextDay(settled), pendingPlanId: pendingPlanId.current,
        days: undefined, flow: undefined, stops: byDay.flatMap((l, i) => withTimes(l, start).map((s) => ({ ...s, day: i + 1 }))),
        isPublic, eventInfo: infoSupported ? draft.eventInfo : undefined,
      };
      if (end && !timing) throw new Error('End times are not switched on yet. Clear the end time to finalise without one.');
      const legacyLimit = hasPremium(subscriptionTier, premiumUnlocked) ? 5 : 2;
      if (Math.max(...byDay.map((l) => l.length)) > legacyLimit && !await fetchPlannerSixStopSupport()) throw new Error(`This server still allows ${legacyLimit} stops. Remove some stops to finalise.`);
      const id = editPlanId ? await savePlannerEdits(final, owner) : await confirmPlannerEvent(final, displayName || 'You', (created) => {
        pendingPlanId.current = created; persistPlannerDraft(owner, { ...draft, pendingPlanId: created });
      });
      if (isPublic === false) requestPasswordPrompt(id);
      finished.current = true; if (!editPlanId) persistPlannerDraft(owner, null); onDirty(false); onDone(id);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create this plan. Your venues are kept.'); window.scrollTo?.({ top: 0, behavior: 'smooth' }); }
    finally { setBusy(false); }
  };

  // Tracker 22: from the place entered, or from the last stop chosen.
  const lastPlaced = distances ? [...stops].reverse().find((s) => s.lat != null && s.lon != null) : undefined;
  const measureFrom = measure === 'previous' && lastPlaced ? { lat: lastPlaced.lat!, lon: lastPlaced.lon! } : distanceFrom?.coord;
  const kmTo = (v: PlannerVenue) => distances && measureFrom && v.lat != null && v.lon != null && !isPicked(v) ? `${formatKm(distanceKm(measureFrom, { lat: v.lat, lon: v.lon }))} away` : null;
  // Google ranks places near this day's stops first; a trip's day can be far from where the phone is.
  const anchor = [...stops, ...days.flatMap((x) => x.stops)].find((s) => s.lat != null && s.lon != null);
  const nearGoogle = anchor ? { lat: anchor.lat!, lon: anchor.lon! } : multi ? null : here;
  const whenText = !dateChosen ? 'Decide later' : multi ? `${shortDate(details.date)} – ${shortDate(addDays(details.date, days.length - 1))}` : shortDate(details.date);
  const showNext = !editPlanId && dayDone && multi && day < days.length - 1;
  const firstUndone = doneDays.findIndex((x) => !x);
  const showPending = !editPlanId && dayDone && !allDone && !showNext;
  const showFinish = !editPlanId && spanDone && whenDone && allDone;
  const wayInfo: Record<DayWay, [string, string]> = {
    random: ['Surprise me', anywhere || !origin ? 'From all your saves' : `Within ${minutes} min of ${place.trim() || 'you'}`],
    saved: ["I know where I'm going", 'From your saved venues'],
    own: ['No venues needed', stops[0] ? stops.map((s) => s.name).join(', ') : 'No place yet'],
    free: ['Free day', 'Explore as you go'],
  };
  const quokka = editPlanId ? 'Change the stops, then save.' : !spanDone ? 'Hi! Out for a day, or a few?' : !whenDone ? (multi ? 'When does the trip start?' : 'When are you heading out?')
    : !dayWay ? (multi ? `How should we pick day ${day + 1}?` : 'How should we pick your places?')
    : !dayDone ? { random: 'Where from, and what are you in the mood for?', saved: 'Tap your saved venues. They show up below.', own: 'Where is everyone meeting?', free: '' }[dayWay]
    : showNext ? `Nice! Ready for day ${day + 2}?` : !allDone ? 'Almost! One day still needs planning.' : 'Looking good! Add times if you like, then create it.';
  // The saved list skips redrawing, so it always calls the latest toggle through this.
  const toggleRef = useRef(toggle); toggleRef.current = toggle;
  const pickToggle = useMemo(() => (v: PlannerVenue) => toggleRef.current(v), []);
  // Times stay in order down the day: a stop can't be earlier than the one above it (founder, 20 Dec).
  const setTime = (i: number, time: string) => {
    setNotice('');
    if (time) {
      const before = stops.slice(0, i).reverse().find((x) => x.timeSet);
      const after = stops.slice(i + 1).find((x) => x.timeSet);
      if (before && nightKey(time) < nightKey(before.time)) { setNotice(`${stops[i].name} comes after ${before.name} (${formatTime(before.time)}). Pick a later time, or drag it up first.`); return; }
      if (after && nightKey(time) > nightKey(after.time)) { setNotice(`${stops[i].name} comes before ${after.name} (${formatTime(after.time)}). Pick an earlier time, or drag it down first.`); return; }
    }
    dispatch({ type: 'time', key: venueKey(stops[i]), time });
  };
  const hideTip = () => { setTipSeen(true); try { localStorage.setItem(TIP_KEY, '1'); } catch { /* optional */ } };
  const listClass = { list: 'divide-y divide-border overflow-hidden rounded-lg border border-border bg-card', grid: 'grid grid-cols-2 gap-3 sm:grid-cols-3',
    photo: 'grid grid-cols-3 gap-1 sm:grid-cols-4', large: 'grid grid-cols-1 gap-3 sm:grid-cols-2' }[view];
  const categoryCount = (c: Category | 'all') => searched.filter((v) => c === 'all' || v.category === c).length;

  return <main ref={top} className="ux-page planner-page" data-bar={!!editPlanId}>
    <header className="mb-3 flex items-center justify-between gap-3">
      <PageTitle>{editPlanId ? 'Edit stops' : 'Create plan'}</PageTitle>
      <button className="ux-icon" onClick={() => dirty ? setLeaving(true) : onCancel()} aria-label="Close planner"><X size={18} /></button>
    </header>

    {spanDone && !editPlanId && <div className="sticky top-0 z-10 -mx-4 mb-3 flex flex-wrap gap-2 border-b border-border bg-background px-4 py-2" role="group" aria-label="Your plan so far">
      <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-small font-semibold" onClick={() => setOpened('when')}>
        <CalendarDays size={15} className="text-info" aria-hidden />{whenDone ? whenText : 'When?'}</button>
      {multi && <button type="button" className="inline-flex min-h-9 items-center rounded-full border border-border bg-card px-3 text-small font-semibold tabular-nums" onClick={() => { setOpened('span'); setFew(true); setDayCountChoice(days.length); }}>Day {day + 1} of {days.length}</button>}
      <span className="inline-flex min-h-9 items-center rounded-full bg-primary-soft px-3 text-small font-semibold tabular-nums text-primary-soft-foreground">{total} {total === 1 ? 'stop' : 'stops'}</span>
    </div>}

    <div className="mb-4 flex items-end gap-2">
      <img src={quokkaArt(look.id, 'wave')} alt="" width="262" height="360" className="h-20 w-auto shrink-0" />
      <p role="status" className="mb-3 rounded-lg rounded-bl-sm border border-border bg-card px-4 py-3 text-label">{quokka}</p>
    </div>
    {error && <p role="alert" className="mb-4 rounded-md bg-destructive-soft p-3 text-small text-destructive-text">{error}</p>}

    <div className="space-y-3">
      {!editPlanId && daysSupported !== false && <FlowCard label="How long" summary={multi ? `${days.length} days` : 'Just one day'} title="Out for a day, or a few?"
        open={!spanDone || opened === 'span'} answered={spanDone} onOpen={() => { setOpened('span'); setFew(multi); setDayCountChoice(Math.max(2, days.length)); }} onClose={() => setOpened(null)}>
        <div className="grid gap-2 sm:grid-cols-2">
          <ChoiceButton icon={<Sun size={20} />} title="Just one day" hint="A day or night out" on={spanDone && !multi && !few} onClick={() => chooseDays(1)} />
          <ChoiceButton icon={<Plane size={20} />} title="A few days" hint="A trip or weekend away" on={few || (spanDone && multi)} onClick={() => { setFew(true); setDayCountChoice((n) => Math.max(2, multi ? days.length : n)); }} />
        </div>
        {few && <div className="slide-up mt-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-label">How many days?</span>
            <span className="flex items-center gap-1">
              <button type="button" className="btn-outline size-11 p-0 text-info" aria-label="One day fewer" disabled={dayCount <= 2} onClick={() => setDayCountChoice((n) => n - 1)}>−</button>
              <output className="w-8 text-center text-heading tabular-nums" aria-label="Days">{dayCount}</output>
              <button type="button" className="btn-outline size-11 p-0 text-info" aria-label="One more day" disabled={dayCount >= MAX_DAYS} onClick={() => setDayCountChoice((n) => n + 1)}>+</button>
            </span>
          </div>
          <button type="button" className="btn-ai-soft mt-3 w-full" onClick={() => chooseDays(dayCount)}>Plan {dayCount} days</button>
        </div>}
      </FlowCard>}

      {!editPlanId && spanDone && !date && <FlowCard label="When" summary={whenText} title={multi ? 'When does it start?' : 'When?'}
        open={!whenDone || opened === 'when'} answered={whenDone} onOpen={() => setOpened('when')} onClose={() => setOpened(null)}>
        <div className="grid gap-2 sm:grid-cols-2">
          {/* The phone's own calendar opens on tap (founder, 20 Dec). */}
          <label className={cn('relative flex min-h-16 min-w-0 cursor-pointer items-center gap-3 rounded-lg border px-4 py-3', whenDone && dateChosen ? 'border-primary bg-primary-soft' : 'border-border bg-card')}>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-info-soft text-info" aria-hidden><CalendarDays size={20} /></span>
            <span className="min-w-0"><span className="block text-label">{whenDone && dateChosen ? shortDate(details.date) : multi ? 'Pick the first day' : 'Pick a date'}</span><span className="block text-small text-muted-foreground">Opens your calendar</span></span>
            <input type="date" aria-label="Pick a date" min={localDate()} value={dateChosen ? details.date : ''} className="absolute inset-0 size-full cursor-pointer opacity-0"
              onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* the phone opens its own */ } }}
              onChange={(e) => {
                const v = e.target.value; if (!v || v < localDate()) return;
                setDetails((now) => ({ ...now, date: v, endDate: multi ? addDays(v, days.length - 1) : '' }));
                dispatch({ type: 'patch', patch: { flow: { ...flow, when: true } } }); setOpened(null);
              }} />
          </label>
          <ChoiceButton icon={<Clock size={20} />} title="Decide later" hint="Plan now, date later" on={whenDone && !dateChosen} onClick={() => {
            setDetails((now) => ({ ...now, date: NO_DATE, endDate: '' }));
            dispatch({ type: 'patch', patch: { flow: { ...flow, when: true } } }); setOpened(null);
          }} />
        </div>
      </FlowCard>}

      {spanDone && whenDone && <section aria-labelledby="day-heading" className="slide-up rounded-lg border border-border bg-card p-4">
        {multi && <div className="mb-3 flex items-center gap-2">
          <div className="min-w-0 flex-1"><DayTabs days={days} open={day} date={tripDate} onOpen={goToDay} /></div>
          {!editPlanId && days.length < MAX_DAYS && <button type="button" className="btn-outline btn-sm shrink-0 text-info" onClick={() => applyDays(days.length + 1, days.length)}>+ Add a day</button>}
        </div>}
        <h2 id="day-heading" className="mb-3 text-heading">{multi ? dayHeading(tripDate, day + 1) : editPlanId ? 'Your stops' : 'Your places'}</h2>

        {loadingPlan ? <QuokkaLoading label="Loading your plan…" /> : !dayWay ? <div className="slide-up space-y-2">
          <ChoiceButton icon={<Shuffle size={20} />} title="Surprise me" hint="We pick from your saved venues" onClick={() => pickWay('random')} />
          <ChoiceButton icon={<Bookmark size={20} />} title="I know where I'm going" hint="Choose from your saved venues" onClick={() => pickWay('saved')} />
          <ChoiceButton icon={<Users size={20} />} title="No venues needed" hint="A catch-up, party or meet-up" onClick={() => pickWay('own')} />
          {multi && <button type="button" className="btn-ghost w-full text-info" onClick={() => pickWay('free')}>Leave this day free</button>}
        </div> : <div className="mb-3 flex items-center gap-1 rounded-lg bg-muted p-1.5">
          <button type="button" className="btn-outline btn-sm shrink-0 gap-0.5 pl-1.5 text-info" aria-label="Back: pick another way" onClick={backToWays}><ChevronLeft size={18} aria-hidden />Back</button>
          {(() => {
            const label = <span className="min-w-0"><span className="block text-label">{wayInfo[dayWay][0]}</span><span className="block truncate text-small text-muted-foreground">{wayInfo[dayWay][1]}</span></span>;
            // Once the day is planned, its settings fold away; the arrow opens them again.
            return dayDone && dayWay !== 'free' ? <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 px-2 text-left" aria-expanded={panel} onClick={() => setPanel(!panel)}>
              {label}{panel ? <ChevronUp size={22} className="shrink-0 text-info" aria-hidden /> : <ChevronDown size={22} className="shrink-0 text-info" aria-hidden />}
            </button> : <div className="flex min-h-11 min-w-0 flex-1 items-center px-2">{label}</div>;
          })()}
        </div>}

        {dayWay === 'random' && panel && <div className="slide-up space-y-4">
          <div>
            <PlaceSearch id="random-start" label="From where?" placeholder="Search a suburb or place" value={placeQuery} onChange={setPlaceQuery} options={placeOptions()}
              hint={<FoundPlace>{anywhere || (!place.trim() && !here) ? 'Anywhere: all your saves' : place.trim() ? `${place.trim()} ✓` : 'Your location ✓'}</FoundPlace>} />
            <div className="mt-1 flex flex-wrap gap-1">
              <button type="button" className="btn-ghost btn-sm text-info" disabled={finding} onClick={() => void startFromMe()}><LocateFixed size={16} aria-hidden />Use my location</button>
              <button type="button" className="btn-ghost btn-sm text-info" disabled={finding} onClick={() => { setAnywhere(true); setPlace(''); setPlaceAt(null); setPlaceNote(''); }}>Anywhere</button>
            </div>
            {placeNote && <p role="status" className="mt-1 text-small text-destructive-text">{placeNote}</p>}
          </div>
          {!anywhere && (!!place.trim() || !!here) && <div className="flex min-h-11 items-center gap-3">
            <label className="shrink-0 text-label tabular-nums" htmlFor="random-minutes">How far? {minutes} min<span className="sr-only"> drive</span></label>
            <input id="random-minutes" type="range" min={5} max={60} step={5} value={minutes} aria-valuetext={`${minutes} minutes`}
              onChange={(e) => setMinutes(Number(e.target.value))} className="min-h-11 w-full min-w-0 flex-1 accent-primary" />
          </div>}
          {from && <p className="flex items-center justify-between gap-2 text-small text-muted-foreground">Only from {collections.find((c) => c.id === from)?.name ?? 'this collection'}
            <button type="button" className="btn-ghost btn-sm text-info" onClick={() => setFrom('')}>All saves</button></p>}
          <CategoryList counts={counts} available={loading ? Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number> : available} onChange={(c, delta) => dispatch({ type: 'count', category: c, delta })} />
          <p className="-mt-2 text-small text-muted-foreground">(n) is how many of your saves fit.</p>
          <button type="button" className="btn-brand w-full" disabled={!wanted || loading || finding} onClick={() => void randomise()}>
            <Shuffle size={17} aria-hidden />{finding ? 'Finding…' : !wanted ? 'Pick a kind of place' : `${dayDone ? 'Plan again' : 'Plan my'} ${wanted} ${wanted === 1 ? 'stop' : 'stops'}`}
          </button>
        </div>}

        {dayWay === 'saved' && panel && <div className="slide-up">
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" size={18} aria-hidden />
            <input type="text" className="ux-field w-full !pl-12" value={search} onChange={(e) => setSearch(e.target.value)}
              aria-label="Search your saved venues" placeholder="Suburb, tag or name: Bankstown, pho" />
          </div>
          <div className="mt-3 flex items-center gap-2">
            <div className="-mx-1 flex min-w-0 flex-1 gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Collection">
              {[{ id: '', name: 'All saved' }, ...collections].map((c) => <button key={c.id || 'all'} type="button" aria-pressed={from === c.id} onClick={() => setFrom(c.id)}
                className={cn('inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-small', from === c.id ? 'border-primary bg-primary-soft text-primary-text' : 'border-border bg-card text-foreground')}>{c.name}</button>)}
            </div>
            <ViewSwitch value={view} onChange={(v) => { setView(v); saveVenuePrefs({ ...loadVenuePrefs(), view: v }); }} />
          </div>
          <div className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-2" role="group" aria-label="Category">
            {(['all', ...CATEGORIES] as const).map((c) => {
              const Icon = c === 'all' ? null : CATEGORY_ICONS[c];
              return <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}
                className={cn('inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-small', category === c ? 'border-primary bg-primary-soft text-primary-text' : 'border-border bg-card text-foreground')}>
                {Icon && <Icon size={16} className="text-info" aria-hidden />}{c === 'all' ? 'All' : CATEGORY_LABELS[c]} <span className="tabular-nums text-muted-foreground">({loading ? 0 : categoryCount(c)})</span>
              </button>;
            })}
          </div>
          {distances && <MdDistanceBar saved={saved} from={distanceFrom} onFrom={setDistanceFrom} previous={lastPlaced?.name} measure={measure} onMeasure={setMeasure} />}
          {loading ? <QuokkaLoading label="Loading your saved venues…" />
            : !listed.length ? <p className="rounded-lg border border-dashed border-border p-5 text-small text-muted-foreground">{search.trim() ? `No saved venues match “${search.trim()}”.` : 'No saved venues here yet.'}</p>
            : <>
              <ul aria-label="Saved venues" className={listClass}>{listed.slice(0, shown).map((v) => {
                const raw = rawById.get(v.id);
                if (!raw) return null;
                const elsewhere = otherDay(v);
                return <PickItem key={v.id} view={view} venue={elsewhere >= 0 ? { ...raw, address: `On day ${elsewhere + 1}` } : raw} distance={kmTo(v)} selected={isPicked(v)} onToggle={pickToggle} item={v} />;
              })}</ul>
              {listed.length > shown && <button type="button" className="btn-ghost mt-3 w-full text-info" onClick={() => setShown((n) => n + PAGE)}>Show more ({listed.length - shown} left)</button>}
            </>}
          {!editPlanId && <button type="button" className="btn-brand mt-4 w-full" disabled={!stops.length} onClick={() => finishDay()}>
            {stops.length ? `Done: ${stops.length} ${stops.length === 1 ? 'place' : 'places'}` : 'Tap a place first'}</button>}
        </div>}

        {dayWay === 'own' && panel && <div className="slide-up space-y-4">
          <PlaceSearch id="own-place" label={<>Where are you meeting? <span className="text-small font-normal text-muted-foreground">· optional</span></>}
            placeholder="A place name or address" value={meetQuery} onChange={setMeetQuery} options={meetOptions()} />
          {!editPlanId && infoSupported && <EventInfoField id="event-info" value={draft.eventInfo ?? ''} onChange={(eventInfo) => dispatch({ type: 'patch', patch: { eventInfo } })} />}
          {!editPlanId && startPrivacy !== 'ask' && <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 text-small text-muted-foreground">{ownPublic ? 'Anyone with the link can see this plan.' : 'Only people you invite, or give the password to, can see this plan.'}</p>
            <div className="shrink-0"><PrivacySwitch isPublic={ownPublic} onChange={setOwnPublic} /></div>
          </div>}
          {!editPlanId && <button type="button" className="btn-brand w-full" onClick={() => finishDay()}>Done</button>}
        </div>}

        {!loadingPlan && stops.length > 0 && <div className="mt-4">
          <div className="mb-2 flex items-baseline justify-between gap-2"><h3 className="text-label">{dayWay === 'own' ? 'Meeting at' : 'Your stops'}</h3><span className="text-small tabular-nums text-muted-foreground">{stops.length}/{MAX_STOPS}</span></div>
          {stops.length > 1 && !tipSeen && <div className="slide-up mb-2 flex items-center gap-2 rounded-lg bg-ai-soft py-1 pl-3 pr-1 text-small text-ai-soft-foreground">
            <span className="flex-1">Hold <GripVertical size={14} className="inline align-text-bottom" aria-label="the grip" /> and drag to change the order. Tap a time under a photo to set it.</span>
            <button type="button" className="btn-ghost size-11 shrink-0 p-0 text-info" aria-label="Hide tip" onClick={hideTip}><X size={16} /></button>
          </div>}
          <Reorder.Group as="ol" axis="y" values={stops} onReorder={(next) => dispatch({ type: 'reorder', keys: next.map(venueKey) })} className="space-y-2" aria-label="Itinerary stops">
            {stops.map((s, i) => <StopRow key={venueKey(s)} stop={s} raw={rawById.get(s.id)} index={i} total={stops.length}
              onMove={(delta) => dispatch({ type: 'move', index: i, delta })} onRemove={() => dispatch({ type: 'remove', key: venueKey(s) })}
              onTime={(time) => setTime(i, time)} onMoveDay={multi ? () => setMoving(s) : undefined} />)}
          </Reorder.Group>
        </div>}
        {notice && <div className="mt-3 rounded-lg bg-info-soft p-3 text-small text-info">
          <p role="status">{notice}</p>
          {dayWay === 'random' && notice === shortNotice && <button type="button" className="btn-ai-soft btn-sm mt-2" disabled={finding} onClick={searchAnywhere}>Search anywhere</button>}
        </div>}
        {dayWay === 'random' && dayDone && <button type="button" className="btn-ai-soft mt-3 w-full" disabled={finding} onClick={() => void randomise()}><Shuffle size={17} aria-hidden />Reshuffle</button>}
        {dayWay && dayWay !== 'own' && dayWay !== 'free' && !loadingPlan && stops.length < MAX_STOPS && (dayDone || dayWay === 'saved') && <button type="button" className="btn-ghost mt-2 w-full text-info" onClick={() => setSearchingGoogle(true)}><Search size={17} aria-hidden />Find more places</button>}
        {dayDone && !stops.length && dayWay !== 'own' && <p className="mt-2 rounded-lg border border-dashed border-border p-4 text-small text-muted-foreground">A free day to explore.</p>}
      </section>}

      {showNext && <div className="slide-up space-y-1">
        <button type="button" className="btn-ai-soft w-full" onClick={() => goToDay(day + 1)}>Plan day {day + 2} →</button>
        {dayWay === 'random' && doneDays.some((x, i) => i > day && !x) && <button type="button" className="btn-ai-soft w-full" onClick={surpriseRest}>Surprise me for the other days too</button>}
      </div>}
      {showPending && firstUndone >= 0 && <button type="button" className="slide-up btn-ai-soft w-full" onClick={() => goToDay(firstUndone)}>Day {firstUndone + 1} still needs planning →</button>}

      {showFinish && <section aria-label="Finish" className="slide-up rounded-lg border border-border bg-card p-4">
        {!multi && daysSupported && (tripCount == null
          ? <button type="button" className="btn-ai-soft mb-3 w-full" onClick={() => setTripCount(2)}>+ Make it a trip: add more days</button>
          : <div className="slide-up mb-4 rounded-lg border border-border p-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-label">How many days?</span>
              <span className="flex items-center gap-1">
                <button type="button" className="btn-outline size-11 p-0 text-info" aria-label="One day fewer" disabled={tripCount <= 2} onClick={() => setTripCount(tripCount - 1)}>−</button>
                <output className="w-8 text-center text-heading tabular-nums" aria-label="Days">{tripCount}</output>
                <button type="button" className="btn-outline size-11 p-0 text-info" aria-label="One more day" disabled={tripCount >= MAX_DAYS} onClick={() => setTripCount(tripCount + 1)}>+</button>
              </span>
            </div>
            <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
              <button type="button" className="btn-ai-soft" onClick={() => { applyDays(tripCount, 1); setTripCount(null); }}>Make it {tripCount} days</button>
              <button type="button" className="btn-ghost text-info" onClick={() => setTripCount(null)}>Cancel</button>
            </div>
          </div>)}
        <label className="block text-label" htmlFor="plan-name">Name your plan <span className="text-small font-normal text-muted-foreground">· optional</span></label>
        <input id="plan-name" className="ux-field mt-2 w-full" value={details.name} maxLength={120} placeholder={suggestedName} onChange={(e) => setDetails((now) => ({ ...now, name: e.target.value }))} />
        {startPrivacy && startPrivacy !== 'ask' && !anyOwn && <div className="mt-4 flex items-center justify-between gap-3">
          <p className="min-w-0 text-small text-muted-foreground">{planPublic ? 'Anyone with the link can see this plan.' : 'Only people you invite, or give the password to, can see this plan.'}</p>
          <div className="shrink-0"><PrivacySwitch isPublic={planPublic} onChange={setPlanPublic} /></div>
        </div>}
        <button type="button" className="btn-primary mt-4 w-full" disabled={busy} onClick={create}><Check size={17} aria-hidden />{busy ? 'Creating…' : 'Create plan'}</button>
      </section>}
    </div>

    {editPlanId && <div className="ux-action-bar shadow-2" role="region" aria-label="Save these stops">
      <p className="min-w-0 truncate text-label tabular-nums">{total ? `${total} ${total === 1 ? 'stop' : 'stops'}${multi ? ` · ${days.length} days` : ''}` : 'No stops yet'}</p>
      <button type="button" className="btn-primary shrink-0" disabled={busy || loadingPlan} onClick={() => void finalise()}><Check size={17} />{busy ? 'Saving…' : 'Save stops'}</button>
    </div>}

    <ConfirmDialog open={fewerDays !== null} onOpenChange={(open) => { if (!open) setFewerDays(null); }} confirm={`Change to ${fewerDays} ${fewerDays === 1 ? 'day' : 'days'}`}
      title="Remove days?" body={`The stops after day ${fewerDays} will be taken out of this plan. They stay in your saved venues.`}
      onConfirm={async () => { if (fewerDays) applyDays(fewerDays); }} />
    {moving && <MoveDayDialog name={moving.name} days={days} open={day} date={tripDate} has={(i) => days[i].stops.some((s) => venueKey(s) === venueKey(moving))} onClose={() => setMoving(null)}
      onMove={(to) => { dispatch({ type: 'reset', draft: moveToDay(draft, venueKey(moving), to) }); setNotice(`${moving.name} moved to day ${to + 1}.`); setMoving(null); }} />}
    {searchingGoogle && <FindPlacesDialog near={nearGoogle} isIn={isPicked} full={stops.length >= MAX_STOPS} onAdd={(v) => { setNotice(''); dispatch({ type: 'add', venue: v }); }} onClose={() => setSearchingGoogle(false)} />}
    <Dialog open={askingPrivacy} onOpenChange={setAskingPrivacy}><DialogContent className="sm:max-w-sm">
      <DialogHeader><DialogTitle>Public or private?</DialogTitle>
      <DialogDescription>You can change this on the event page later.</DialogDescription></DialogHeader>
      <button type="button" className="btn-outline" onClick={() => choosePrivacy(true)}>Public: anyone with the link can see it</button>
      <button type="button" className="btn-outline" onClick={() => choosePrivacy(false)}>Private: only people you invite</button>
    </DialogContent></Dialog>
    <Dialog open={leaving} onOpenChange={setLeaving}><DialogContent>{editPlanId ? <>
      <DialogHeader><DialogTitle>Leave without saving?</DialogTitle>
      <DialogDescription>Your changes will be lost. The plan stays as it was.</DialogDescription></DialogHeader>
      <button className="btn-primary" onClick={() => { finished.current = true; onDirty(false); onCancel(); }}>Leave without saving</button>
      <button className="btn-ai-soft" onClick={() => setLeaving(false)}>Keep editing</button>
    </> : <>
      <DialogHeader><DialogTitle>Leave this plan for now?</DialogTitle>
      <DialogDescription>Keep it to pick up later, or discard it.</DialogDescription></DialogHeader>
      <button className="btn-primary" onClick={onCancel}>Keep and leave</button>
      <button className="btn-ai-soft" onClick={() => setLeaving(false)}>Keep planning</button>
      <button className="btn-ghost text-destructive-text" onClick={() => { finished.current = true; persistPlannerDraft(owner, null); onDirty(false); onCancel(); }}>Discard</button>
    </>}</DialogContent></Dialog>
  </main>;
}

/**
 * A saved venue to tap. Kept from drawing again while stops are dragged: only its own props matter, so moving a
 * stop no longer redraws every photo in the list (founder phone test, 20 Dec: dragging got slower down the list).
 */
const PickItem = memo(function PickItem({ item, venue, view, distance, selected, onToggle }: {
  item: PlannerVenue; venue: SavedVenue; view: VenueView; distance: string | null; selected: boolean; onToggle: (v: PlannerVenue) => void;
}) {
  return <VenueSelectItem view={view} venue={venue} distance={distance} canFetch selected={selected} onToggle={() => onToggle(item)} />;
}, (a, b) => a.item === b.item && a.view === b.view && a.distance === b.distance && a.selected === b.selected
  && a.venue.id === b.venue.id && a.venue.address === b.venue.address);

/** The stop's photo as a rounded square with its time over the bottom; the blue category icon when there's no photo. */
function StopPhoto({ stop, raw, onTime }: { stop: DraftStop; raw?: SavedVenue; onTime: (time: string) => void }) {
  const Icon = CATEGORY_ICONS[stop.category];
  return <span className="relative block size-[72px] shrink-0 overflow-hidden rounded-md bg-muted text-info">
    <span className="flex size-full items-center justify-center pb-6" aria-hidden><Icon size={24} /></span>
    {raw && <VenueThumb venueId={raw.id} type={raw.type} photoUrl={raw.photo_url} checked={!!raw.photo_checked_at} canFetch className="absolute inset-0 size-[72px] rounded-md" />}
    <StopTime name={stop.name} time={stop.time} set={!!stop.timeSet} onChange={onTime} />
  </span>;
}

/** One stop: drag the grip to reorder (arrow keys on the grip with a keyboard), bin to remove. */
function StopRow({ stop, raw, index, total, onMove, onRemove, onTime, onMoveDay }: { stop: DraftStop; raw?: SavedVenue; index: number; total: number; onMove: (delta: number) => void; onRemove: () => void; onTime: (time: string) => void; onMoveDay?: () => void }) {
  const controls = useDragControls();
  const reduced = useReducedMotion();
  return <Reorder.Item value={stop} dragListener={false} dragControls={controls} whileDrag={{ scale: reduced ? 1 : 1.02, zIndex: 5 }} transition={{ duration: reduced ? 0 : 0.18 }}
    // No entrance animation here: it fought the drag and made moving a stop jumpy (founder phone test, 20 Dec).
    className="relative grid list-none grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-border bg-card p-2">
    <StopPhoto stop={stop} raw={raw} onTime={onTime} />
    <div className="min-w-0">
      <p className="look-heading line-clamp-2 text-label">{stop.name}</p>
      <p className="line-clamp-2 text-small text-muted-foreground">{stop.address}</p>
    </div>
    <div className="-mr-1 flex shrink-0 items-center">
      {/* The blue category icon between the name and the grip (founder, 20 Dec). */}
      <span className="mr-0.5 flex size-8 items-center justify-center rounded-full bg-muted"><CategoryIcon category={stop.category} size={16} /></span>
      {onMoveDay && <button type="button" className="btn-ghost size-11 p-0 text-info" aria-label={`Move ${stop.name} to another day`} onClick={onMoveDay}><ArrowLeftRight size={17} /></button>}
      <button type="button" data-tip={index === 0 && total > 1 ? 'reorder' : undefined} className="btn-ghost h-11 w-8 cursor-grab touch-none p-0 text-muted-foreground" style={{ touchAction: 'none' }} onPointerDown={(e) => controls.start(e)}
        onKeyDown={(e) => { const delta = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (delta && index + delta >= 0 && index + delta < total) { e.preventDefault(); onMove(delta); } }}
        aria-label={`Reorder ${stop.name}, stop ${index + 1} of ${total}. Drag, or use the arrow keys.`}><GripVertical size={20} /></button>
      <button type="button" className="btn-ghost size-11 p-0 text-destructive-text" aria-label={`Remove ${stop.name} from the itinerary`} onClick={onRemove}><Trash2 size={16} /></button>
    </div>
  </Reorder.Item>;
}
