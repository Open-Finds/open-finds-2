import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useBackHandler } from '../lib/back';
import { useStartOver } from '../lib/useStartOver';
import { PageHead } from '../components/PageHead';
import { LeaveDialog } from '../components/LeaveDialog';
import { SavingButton } from '../components/DrawnTick';
import { CalendarDays, Check, ChevronRight, Clock, Minus, Plane, Plus, Sun } from 'lucide-react';
import { fetchSavedVenues, fetchAllCollectionMemberships, fetchPlan, fetchStops, nightKey, sortStopsForNight, canEditPlan, fetchPlannerSixStopSupport, fetchPlannerTimingSupport, fetchPlannerDaysSupport, fetchCollections, fetchEventInfoSupport, hasPremium, updatePlan, type Collection, type SavedVenue } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { plannerReducer, savedCandidate, venueKey,
  readPlannerDraft, persistPlannerDraft, localDate, emptyDraft, emptyDetails, draftFromStops, NO_PLACE, ownPlace,
  type PlannerDraft, type PlannerVenue, type PlannerMode, type DraftStop, type MeetFirst, type PlanDetails, type PlanFlow } from '../lib/planner';
import { confirmPlannerEvent, savePlannerEdits } from '../lib/plannerApi';
import { fetchPickedPlace } from '../lib/apiKeys';
import { locateUser, quietLocation, type Coord } from '../lib/geolocation';
import { keepEarlierPlaces } from '../lib/mapsPlaces';
import { suburbOf } from '../lib/suburbs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '../components/ui/dialog';
import { EventInfoField } from '../components/EventInfoField';
import { PrivacySwitch } from '../components/PrivacySwitch';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { MoveDayDialog } from '../components/TripDays';
import { AnswerLine, ChoiceTile, TILES, tileLook, TileWords } from '../components/PlanFlow';
import { Dock, PlanPage, TextButton } from '../components/planner/Calm';
import { MapsPage, type MapsPick } from '../components/planner/MapsPage';
import { OrderWindow, PlanDays, StopWindow, type Way } from '../components/planner/PlanDays';
import { isMyCopy } from '../lib/keptPages';
import { readCached, writeCached } from '../lib/cache';
import { SavedPage } from '../components/planner/SavedPage';
import { SurprisePage, type SurpriseResult } from '../components/planner/SurprisePage';
import { MeetRow, MeetWindow } from '../components/planner/MeetWindow';
import { useToast } from '../components/planner/useToast';
import { addDays, MAX_DAYS, planDays } from '../lib/planDays';
import { allDays, moveToDay, openDay, openDayOf, randomiseDays, setDayCount, setDays, stopTotal } from '../lib/trip';
import { NO_DATE } from '../lib/noDate';
import { requestInvitePrompt } from '../lib/invitePrompt';
import { requestPasswordPrompt } from '../lib/passwordPrompt';
import { DEFAULT_START, detailsProblem, endsNextDay, settleDetails } from '../lib/planDetails';
import { ALL_DAY_END, ALL_DAY_START, eventStart } from '../lib/allDay';
import { quokkaArt } from '../lib/looks';
import { useLook } from '../components/ThemeProvider';
import { QuokkaLoading } from '../components/Quokka';
import { cn } from '../lib/utils';
import { formatTime } from '../lib/time';
import { MdDistanceBar, type DistanceFrom } from '../components/MdDistanceBar';
import type { PlanPrivacy } from '../lib/mdSettings';
import { moved } from '../lib/useDragOrder';

/** Long enough to see that the plan is made (DrawnTick). */
const TICK_MS = 320;

/**
 * Create plan (made calmer 22 Dec 2026: "the buttons are too big"; see components/planner/Calm.tsx).
 *   1. Out for a day, or a few?  2. When? (the phone's own calendar, or decide later)
 *   3. The plan: its days side by side, each with up to six places. Surprise me, My saved places and Search on Maps
 *      are pages of their own that add several places at once. A day may stay empty.
 *   4. The last step: its name, event info and who can see it.
 * A stop's time is on its row; its other actions are behind the three dots.
 * Create plan saves straight away and opens the itinerary page (founder, 8 Dec).
 * Editing a plan (the pencil on the itinerary page) opens here too, with its stops already in (founder, 7 Dec).
 */
const MAX_STOPS = 6;
const shortDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/,/g, '');
/** "Mon 4 – Wed 6 Jan", with the month said once when it's the same one. */
const span = (from: string, days: number) => {
  const [a, b] = [shortDate(from), shortDate(addDays(from, days - 1))];
  return days < 2 ? a : `${a.slice(-3) === b.slice(-3) && days < 28 ? a.slice(0, -4) : a} – ${b}`;
};
// Someone who tapped "Use my location" before is located again without asking twice.
const locatedKey = (owner: string) => `unsaved:plan-located:${owner}`;
const wasLocated = (owner: string) => { try { return localStorage.getItem(locatedKey(owner)) === '1'; } catch { return false; } };

function startDraft(owner: string, seed: PlannerVenue[], collectionId: string): PlannerDraft {
  let d = readPlannerDraft(owner);
  const unfinished = stopTotal(allDays(d)) > 0 || !!d.eventInfo?.trim() || !!d.flow?.ways?.includes('own');
  // A fresh plan must not carry over a name, date or answers from an earlier one.
  if (!unfinished) d = { ...setDayCount(d, 1), details: undefined, name: '', flow: undefined, meet: undefined, mode: 'random' };
  if (d.mode !== 'random' && d.mode !== 'saved' && d.mode !== 'own') d = { ...d, mode: 'random' };
  // A kept plan whose date has passed asks for the date again.
  if (d.details?.date && d.details.date !== NO_DATE && d.details.date < localDate()) d = { ...d, details: { ...d.details, date: '', endDate: '' }, flow: { ...d.flow, when: false } };
  if (seed.length || collectionId) d = { ...d, mode: 'saved' };
  // More than fit on one day: spread over as many days as they need.
  if (seed.length > MAX_STOPS) d = setDayCount(d, Math.max(allDays(d).length, Math.ceil(seed.length / MAX_STOPS)));
  for (const venue of seed) {
    if (d.stops.length >= MAX_STOPS && d.days) { const room = allDays(d).findIndex((x) => x.stops.length < MAX_STOPS); if (room >= 0) d = openDay(d, room); }
    d = plannerReducer(d, { type: 'add', venue });
  }
  if (seed.length > MAX_STOPS) d = openDay(d, 0);
  // Venues to plan with: straight to the date, with no "a day, or a few?".
  if (seed.length) d = { ...d, flow: { ...d.flow, span: true } };
  return d;
}

export function SimplePlanner({ mode, seed = [], collectionId = '', editPlanId, date, startOver = 0, forMates = false, onDone, onCancel, onDirty, distances = false, startPrivacy }: {
  /** MD's Settings, tracker 22. */
  distances?: boolean;
  /** MD's Settings, tracker 27. Every stop now has its own time (founder, 20 Dec), so this changes nothing. */
  ownStopTime?: boolean;
  /** MD's Settings, tracker 26: how a new plan starts. Left out, as usual: public, or private with a place from the map. */
  startPrivacy?: PlanPrivacy;
  /** Rises when Create plans is tapped in the menu while already here: back to the first card. */
  startOver?: number;
  /** The calendar day the plan was started from. */
  date?: string;
  mode?: PlannerMode; seed?: PlannerVenue[]; collectionId?: string; editPlanId?: string;
  /** Started as an open event: mates see it in Discover once it is made, unless it is private (a typed-in address starts that way). */
  forMates?: boolean;
  /** `hidden`: it was meant for mates, but could not be shown to them. */
  onDone: (id: string, hidden?: boolean) => void; onCancel: () => void; onDirty: (dirty: boolean) => void;
}) {
  const { session, displayName, subscriptionTier, premiumUnlocked } = useAuth();
  const { look } = useLook();
  const owner = session?.user.id ?? 'anonymous';
  const [draft, dispatch] = useReducer(plannerReducer, undefined, () => editPlanId ? { ...emptyDraft(), editPlanId, mode: 'saved' as const } : startDraft(owner, seed, collectionId));
  // Null until the switch is used. A home address shouldn't be open to anyone with the link, so a plan with a place
  // from Search on Maps starts private.
  const [publicChoice, setPublicChoice] = useState<boolean | null>(null);
  const [askingPrivacy, setAskingPrivacy] = useState(false);
  const [distanceFrom, setDistanceFrom] = useState<DistanceFrom | null>(null);
  const [measure, setMeasure] = useState<'start' | 'previous'>('start');
  // What the phone kept from last time shows straight away; the fresh copy takes its place. A plan being edited always waits
  // for the fresh one, so nothing newer is saved over.
  const [kept] = useState(() => { const mine = isMyCopy(session?.user.id), read = <T,>(key: string) => (mine ? readCached<T>(key) : undefined);
    return { venues: read<SavedVenue[]>('venues'), collections: read<Collection[]>('venues:collections'), members: read<Record<string, string[]>>('venues:memberships'), days: read<true>('planner:days'), info: read<true>('planner:info') }; });
  const keep = (key: string, value: unknown) => { if (isMyCopy(session?.user.id)) writeCached(key, value); };
  const [infoSupported, setInfoSupported] = useState(!!kept.info);
  useEffect(() => { let live = true; void fetchEventInfoSupport().then((ok) => { if (live) { setInfoSupported(ok); if (ok) keep('planner:info', true); } }, () => {}); return () => { live = false; };
  // Once: `keep` only writes the phone's copy.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [saved, setSaved] = useState<SavedVenue[]>(kept.venues ?? []);
  const [loading, setLoading] = useState(!kept.venues);
  const [loadingPlan, setLoadingPlan] = useState(!!editPlanId);
  // Which collections each venue is in; null until it's known.
  const [members, setMembers] = useState<Record<string, string[]> | null>(kept.members ?? null);
  const [collections, setCollections] = useState<Collection[]>(kept.collections ?? []);
  const [from, setFrom] = useState(collectionId);
  // Null until the server answers; only a server that can't store days skips "a day, or a few?".
  const [daysSupported, setDaysSupported] = useState<boolean | null>(kept.days ?? null);
  useEffect(() => {
    let live = true;
    void fetchPlannerDaysSupport().then((ok) => { if (live) { setDaysSupported(ok); if (ok) keep('planner:days', true); } }, () => { if (live && !kept.days) setDaysSupported(false); });
    fetchCollections().then((rows) => { if (live) { setCollections(rows); keep('venues:collections', rows); } }, () => {});
    fetchAllCollectionMemberships().then((map) => { if (live) { setMembers(map); keep('venues:memberships', map); } }, () => { if (live && !kept.members) { setMembers({}); setFrom(''); setCollections([]); } });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [fewerDays, setFewerDays] = useState<number | null>(null);
  const [moving, setMoving] = useState<DraftStop | null>(null);
  // The page open on top of the plan, if any.
  const [page, setPage] = useState<Way | 'finish' | null>(null);
  // The page to open once the first questions are answered, when the plan was started from it.
  const [next, setNext] = useState<Way | null>(() => (editPlanId || seed.length ? null : collectionId ? 'saved' : stopTotal(allDays(draft)) ? null : mode === 'random' || mode === 'saved' ? mode : null));
  const [mapsQuery, setMapsQuery] = useState('');
  const [ordering, setOrdering] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [meeting, setMeeting] = useState(false);
  const [toast, showToast] = useToast();
  // Where the phone is, kept in memory only. Read without asking; "Use my location" is what asks.
  const [here, setHere] = useState<Coord | null>(null);
  useEffect(() => {
    let live = true;
    void quietLocation().then((coord) => coord ?? (wasLocated(owner) ? locateUser().catch(() => null) : null)).then((coord) => { if (live && coord) setHere((now) => now ?? coord); });
    return () => { live = false; };
  }, [owner]);
  const locate = async (): Promise<boolean> => {
    try { setHere(await locateUser()); try { localStorage.setItem(locatedKey(owner), '1'); } catch { /* optional */ } return true; }
    catch { return false; }
  };
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // Which answered card is open again, if any.
  const [opened, setOpened] = useState<'span' | 'when' | null>(null);
  const [few, setFew] = useState(false);
  const [dayCount, setDayCountChoice] = useState(3);
  // The window that changes how long the plan is and when, once both are answered.
  const [basics, setBasics] = useState<{ days: number; date: string } | null>(null);
  // Details: blank means the default (all day, suggested name). Kept with the draft.
  const [details, setDetails] = useState<PlanDetails>(() => {
    const start = draft.details ?? { ...emptyDetails(), name: draft.name };
    return { ...start, ...(date ? { date, endDate: start.endDate > date ? start.endDate : '' } : {}) };
  });
  useEffect(() => { if (!editPlanId) dispatch({ type: 'patch', patch: { details } }); }, [details, editPlanId]);
  const pendingPlanId = useRef<string | undefined>(draft.pendingPlanId);
  const finished = useRef(false);

  const stops = draft.stops;
  const days = allDays(draft);
  const day = openDayOf(draft);
  const multi = days.length > 1;
  const total = stopTotal(days);
  const flow: PlanFlow = draft.flow ?? {};
  // "Decide the place later" was chosen, so the plan can be made with no place yet.
  const placeLater = !!flow.ways?.includes('own');
  const spanDone = !!editPlanId || !!flow.span || daysSupported === false;
  const whenDone = !!editPlanId || !!date || !!flow.when;
  const dateChosen = !!details.date && details.date !== NO_DATE;
  const tripDate = dateChosen ? details.date : null;
  const ready = !!editPlanId || (spanDone && whenDone);
  useEffect(() => { if (ready && next) { setPage(next); setNext(null); } }, [ready, next]);
  const applyDays = (n: number, open?: number) => {
    let grown = setDayCount(draft, n);
    grown = { ...grown, flow: { ...grown.flow, span: true } };
    if (open !== undefined) grown = openDay(grown, open);
    dispatch({ type: 'reset', draft: grown });
    setDetails((now) => ({ ...now, endDate: n > 1 && now.date && now.date !== NO_DATE ? addDays(now.date, n - 1) : '' }));
    setOpened(null); setFew(false);
  };
  const chooseDays = (n: number) => { if (days.slice(n).some((x) => x.stops.length)) setFewerDays(n); else applyDays(n); };
  /** Changes the plan and says so. Undo puts the plan back as it was. */
  const commit = (changed: PlannerDraft, text: string) => {
    const before = draft;
    dispatch({ type: 'reset', draft: changed });
    showToast({ text, undo: () => { dispatch({ type: 'reset', draft: before }); showToast(null); } });
  };
  const openPage = (to: Way | 'finish') => { showToast(null); setPage(to); };
  const closePage = () => { if (page === 'finish') setError(''); setPage(null); setMapsQuery(''); window.scrollTo?.({ top: 0 }); };
  const dirty = total > 0 || !!editPlanId || placeLater || !!draft.eventInfo?.trim();
  // Editing has no address of its own, so the phone's Back would move the page underneath: ask first instead.
  useBackHandler(!!editPlanId && !page, () => setLeaving(true));
  /** One question at a time. Back goes to the one before, then leaves. */
  const asking = !spanDone || opened === 'span' ? 'span' : 'when', askSpan = () => { setOpened('span'); setFew(multi); setDayCountChoice(Math.max(2, days.length)); };
  const hasEarlier = !ready && asking === 'when' && daysSupported !== false;
  useBackHandler(hasEarlier && !page, askSpan);
  useEffect(() => { onDirty(dirty); return () => onDirty(false); }, [dirty, onDirty]);
  // A new plan's draft is kept on the phone; edits to a saved plan are not.
  useEffect(() => { if (!finished.current && !editPlanId) persistPlannerDraft(owner, draft); }, [draft, owner, editPlanId]);
  useEffect(() => {
    let live = true;
    const savedRequest = fetchSavedVenues();
    savedRequest.then((v) => { if (live) { setSaved(v); keep('venues', v); } }, () => { if (live && !kept.venues) setError('Your saved venues could not be loaded. Close and reopen Create plan to try again.'); })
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
      dispatch({ type: 'reset', draft: loaded });
      const endDate = p.end_date && p.end_time && p.end_date > p.date ? p.end_date : '';
      setDetails({ name: p.title, date: p.date, endDate, startTime: start, endTime: p.end_time?.slice(0, 5) ?? '' });
    }, () => { if (live) setError('This plan could not be loaded. Close and try again.'); }).finally(() => { if (live) setLoadingPlan(false); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editPlanId, owner]);

  const candidates = useMemo(() => saved.map(savedCandidate), [saved]);
  const rawById = useMemo(() => new Map(saved.map((v) => [v.id, v])), [saved]);
  const has = (list: DraftStop[], v: PlannerVenue) => list.some((s) => venueKey(s) === venueKey(v));
  const inCollection = (v: PlannerVenue) => !from || !!members?.[v.id]?.includes(from);
  /** "Tue 22 Dec", or "Day 2" while there is no date. */
  const dayName = (i: number) => (tripDate ? shortDate(addDays(tripDate, i)) : multi ? `Day ${i + 1}` : '');
  const room = MAX_STOPS - stops.length;
  // Distances are from the last stop: this day's, else the day before's, else where the phone is.
  const lastStop = days.slice(0, day + 1).reverse().flatMap((x) => [...x.stops].reverse()).find((s) => s.lat != null && s.lon != null);
  const at: Coord | null = useMemo(() => (lastStop ? { lat: lastStop.lat!, lon: lastStop.lon! } : here), [lastStop, here]);
  // Places typed in or found on the map may be someone's home.
  const anyOwn = days.some((x) => x.stops.some((s) => s.addedFrom === 'own' && s.name !== NO_PLACE)) || (placeLater && !total);
  const isPublic = publicChoice ?? (!anyOwn && startPrivacy !== 'private');
  // Tracker 22: from the place entered, or from the last stop chosen.
  const entered = distances && distanceFrom && !(measure === 'previous' && lastStop) ? distanceFrom : null;
  const suggestedName = multi ? `${days.length}-day trip` : anyOwn && !stops.some((s) => s.source !== 'external') ? (stops[0] ? `Plan at ${stops[0].name}` : 'My plan') : stops[0] ? `Out with ${stops[0].name}` : 'A little adventure';
  // A stop keeps the time typed on it; the rest have none (founder, 20 Dec).
  const withTimes = (list: DraftStop[], start: string) => list.map((s) => (s.timeSet && s.time ? { ...s, timeSet: true } : { ...s, time: start, timeSet: false }));

  useStartOver(startOver, () => {
    setLeaving(false); setOpened(null); setFew(false); setPage(null); setNext(null); setBasics(null); setMenu(null); setOrdering(null); showToast(null);
    dispatch({ type: 'reset', draft: { ...draft, flow: { ...flow, span: false, when: false } } });
    // The date is asked again, so it starts blank (a calendar day stays).
    if (!date) setDetails((now) => ({ ...now, date: '', endDate: '' }));
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  });
  // What is saved: the "to be confirmed" stand-in only while the plan has no real place at all.
  const finalStops = (): DraftStop[][] => {
    const byDay = days.map((x) => x.stops.filter((s) => s.name !== NO_PLACE));
    if (byDay.some((l) => l.length)) return byDay;
    const open = Math.max(0, flow.ways?.indexOf('own') ?? 0);
    return byDay.map((l, i) => (i === open ? plannerReducer({ ...draft, mode: 'own', stops: [] }, { type: 'add', venue: ownPlace({ name: NO_PLACE, address: '' })! }).stops : l));
  };
  const addAll = (d: PlannerDraft, venues: PlannerVenue[], way: Way) => venues.reduce((now, venue) => plannerReducer(now, { type: 'add', venue }), { ...d, mode: way } as PlannerDraft);
  const added = (d: PlannerDraft) => stopTotal(allDays(d)) - total;
  const inPlan = (i: number) => (dayName(i) ? ` to ${dayName(i)}` : '');
  const addSaved = (venues: PlannerVenue[]) => { const d = addAll(draft, venues, 'saved'); commit(d, `Added ${added(d)}${inPlan(day)}`); closePage(); };
  const addFromMaps = (picks: MapsPick[]) => {
    const d = addAll(draft, picks.map((p) => p.venue), 'own');
    commit(d, `Added ${added(d)}${inPlan(day)}`); closePage();
    // They go in at once; Google's full street address and position follow a moment later (founder, 22 Dec: Wentworth Park had none).
    for (const { venue, placeId } of picks) if (placeId) void fetchPickedPlace(placeId).then((found) => {
      if (found) dispatch({ type: 'located', key: venueKey(venue), name: found.name || venue.name, address: found.address || venue.address, lat: found.lat, lon: found.lon });
    });
  };
  const emptyDays = days.map((_, i) => i).filter((i) => i !== day && !days[i].stops.length);
  const addSurprise = ({ picks, counts, also, inReach }: SurpriseResult) => {
    let d = { ...addAll(draft, picks, 'random'), counts } as PlannerDraft;
    let text = '';
    if (also) {
      // The same mix for the days with nothing on them, each day's places close together.
      if (d.days) d = { ...d, days: allDays(d).map((x, i) => (emptyDays.includes(i) ? { ...x, counts: { ...counts } } : x)) };
      d = randomiseDays(d, emptyDays, candidates.filter(inCollection).filter(inReach));
      const wanted = Object.values(counts).reduce((sum, n) => sum + n, 0);
      const short = emptyDays.filter((i) => allDays(d)[i].stops.length < wanted).length;
      text = ` and ${emptyDays.length > 2 ? 'the empty days' : emptyDays.map(dayName).join(' and ')}.${short ? ` There weren't enough saved places for ${short === 1 ? 'one of them' : `${short} of them`}.` : ''}`;
    }
    commit(d, `Added ${added(d)}${inPlan(day)}${text}`); closePage();
  };
  const decideLater = () => {
    const ways = days.map((_, i) => (i === day ? 'own' as const : flow.ways?.[i] ?? null));
    commit({ ...draft, flow: { ...flow, ways } }, `Place left open${dayName(day) ? ` for ${dayName(day)}` : ''}`); closePage();
  };

  const [made, setMade] = useState(false);
  /** Tracker 26, Ask me: the answer comes just before the plan is made. */
  const create = () => { if (startPrivacy === 'ask' && publicChoice === null) setAskingPrivacy(true); else void finalise(); };
  const choosePrivacy = (open: boolean) => { setPublicChoice(open); setAskingPrivacy(false); void finalise(details, open); };
  const finalise = async (chosen: PlanDetails = details, visibility?: boolean) => {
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
      // When it starts: the time to meet first, else the first place's own time (founder, 30 Dec 2026). With neither it is all day; a trip
      // only starts at a time when there is one to meet at.
      const one = days[0].stops[0];
      if (!editPlanId) d = { ...d, startTime: draft.meet?.time || (!multi && one?.timeSet && one.name !== NO_PLACE ? one.time : '') || d.startTime };
      const settled = settleDetails(d);
      // No times: all day. Without end times on the server, it can't be stored, so it starts at 7 pm.
      const timing = !!settled.endTime && await fetchPlannerTimingSupport();
      const wantsAllDay = settled.startTime === ALL_DAY_START && settled.endTime === ALL_DAY_END;
      const allDay = wantsAllDay && timing;
      const start = wantsAllDay && !allDay ? DEFAULT_START : settled.startTime || DEFAULT_START;
      const end = wantsAllDay && !allDay ? '' : settled.endTime;
      const byDay = finalStops();
      const list = byDay.flat();
      // Left out for a plan of saved places whose switch wasn't touched: the usual privacy.
      const visible = editPlanId || (publicChoice === null && !startPrivacy && !forMates && !list.some((s) => s.addedFrom === 'own')) ? undefined : visibility ?? isPublic;
      const final: PlannerDraft = {
        ...draft, name: d.name.trim() || suggestedName, date: d.date, startTime: start,
        endTime: end, endDate: end ? settled.endDate : '', endNextDay: endsNextDay(settled), pendingPlanId: pendingPlanId.current,
        days: undefined, flow: undefined, stops: byDay.flatMap((l, i) => withTimes(l, start).map((s) => ({ ...s, day: i + 1 }))),
        ...(draft.meet ? { location: draft.meet.place } : {}), isPublic: visible, eventInfo: infoSupported ? draft.eventInfo : undefined,
      };
      if (end && !timing) throw new Error('End times are not switched on yet. Clear the end time to finalise without one.');
      const legacyLimit = hasPremium(subscriptionTier, premiumUnlocked) ? 5 : 2;
      if (Math.max(...byDay.map((l) => l.length)) > legacyLimit && !await fetchPlannerSixStopSupport()) throw new Error(`This server still allows ${legacyLimit} stops. Remove some stops to finalise.`);
      const id = editPlanId ? await savePlannerEdits(final, owner) : await confirmPlannerEvent(final, displayName || 'You', (created) => {
        pendingPlanId.current = created; persistPlannerDraft(owner, { ...draft, pendingPlanId: created });
      });
      if (visible === false) requestPasswordPrompt(id);
      if (!editPlanId) requestInvitePrompt(id);
      keepEarlierPlaces(owner, list);
      finished.current = true; if (!editPlanId) persistPlannerDraft(owner, null); onDirty(false);
      const open = forMates && (visibility ?? isPublic) && !editPlanId;
      const hidden = open && !await updatePlan(id, { show_to_friends: true, open_to_friends: true }).then(() => true, () => false);
      const go = () => { if (hidden) onDone(id, true); else onDone(id); };
      // The tick draws itself, then the plan opens.
      if (editPlanId) go(); else { setMade(true); window.setTimeout(go, TICK_MS); }
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create this plan. Your venues are kept.'); window.scrollTo?.({ top: 0, behavior: 'smooth' }); }
    finally { setBusy(false); }
  };

  // Google ranks places near this day's stops first; a trip's day can be far from where the phone is.
  const anchor = [...stops, ...days.flatMap((x) => x.stops)].find((s) => s.lat != null && s.lon != null);
  const nearGoogle = anchor ? { lat: anchor.lat!, lon: anchor.lon! } : multi ? null : here;
  const whenText = dateChosen ? span(details.date, days.length) : 'Decide later';
  const quokka = asking === 'span' ? 'Hi! Out for a day, or a few?' : multi ? 'When does the trip start?' : 'When are you heading out?';
  const menuAt = stops.findIndex((s) => venueKey(s) === menu);
  const orderAt = stops.findIndex((s) => venueKey(s) === ordering);
  // Times stay in order down the day: a stop can't be earlier than the one above it (founder, 20 Dec).
  const setTime = (i: number, time: string): string => {
    if (time) {
      const before = stops.slice(0, i).reverse().find((x) => x.timeSet);
      const after = stops.slice(i + 1).find((x) => x.timeSet);
      const meet = day === 0 ? draft.meet : undefined;
      if (!before && meet?.time && nightKey(time) < nightKey(meet.time)) return `You're meeting first at ${formatTime(meet.time)}. Pick a later time, or change when you meet.`;
      if (before && nightKey(time) < nightKey(before.time)) return `${stops[i].name} comes after ${before.name} (${formatTime(before.time)}). Pick a later time, or move it up first.`;
      if (after && nightKey(time) > nightKey(after.time)) return `${stops[i].name} comes before ${after.name} (${formatTime(after.time)}). Pick an earlier time, or move it down first.`;
    }
    showToast(null);
    dispatch({ type: 'time', key: venueKey(stops[i]), time });
    return '';
  };
  const setMeet = (meet: MeetFirst | undefined): string => {
    const first = days[0].stops.find((x) => x.timeSet);
    if (meet?.time && first && nightKey(meet.time) > nightKey(first.time)) return `${first.name} is at ${formatTime(first.time)}. Meet before then.`;
    showToast(null);
    dispatch({ type: 'patch', patch: { meet } });
    return '';
  };
  /** Slid away, or from its window: the same change, and both can be undone. */
  const remove = (stop: DraftStop) => commit(plannerReducer(draft, { type: 'remove', key: venueKey(stop) }), `Removed ${stop.name}`);
  /** Dragged, or moved from its dots: the same change, and both can be undone. */
  const reorder = (at: number, to: number) => {
    const stop = stops[at];
    if (stop && stops[to]) commit(plannerReducer(draft, { type: 'reorder', keys: moved(stops.map(venueKey), at, to) }), `${stop.name} is number ${to + 1}`);
  };
  const moveStop = (stop: DraftStop, to: number) => {
    let d = moveToDay(draft, venueKey(stop), to);
    if (d === draft) { showToast({ text: `${stop.name} is already on ${dayName(to)}.` }); return; }
    // It goes last on its new day. A time earlier than that day's other times would be out of order, so it's cleared.
    const late = days[to].stops.some((s) => s.timeSet && nightKey(s.time) > nightKey(stop.time));
    if (stop.timeSet && late) d = { ...d, days: d.days?.map((x, i) => (i === to ? { ...x, stops: x.stops.map((s) => (venueKey(s) === venueKey(stop) ? { ...s, timeSet: false } : s)) } : x)) };
    commit(d, `Moved to ${dayName(to)}`);
  };
  const saveBasics = () => {
    if (!basics) return;
    setDetails((now) => ({ ...now, date: basics.date || NO_DATE, endDate: '' }));
    if (basics.days !== days.length) chooseDays(basics.days);
    else if (basics.date && multi) setDetails((now) => ({ ...now, endDate: addDays(basics.date, days.length - 1) }));
    setBasics(null);
  };
  const problem = error && <p role="alert" className="mb-4 rounded-md bg-destructive-soft p-3 text-small text-destructive-text">{error}</p>;

  const note = dayName(day);
  if (page === 'saved') return <SavedPage owner={owner} saved={saved} loading={loading} problem={error} room={room} day={note} at={entered?.coord ?? at} atName={entered?.label ?? (lastStop ? suburbOf(lastStop.address) ?? lastStop.name : null)}
    extra={distances && <MdDistanceBar saved={saved} from={distanceFrom} onFrom={setDistanceFrom} previous={lastStop?.name} measure={measure} onMeasure={setMeasure} />} onLocate={locate}
    collections={collections} members={members} collectionId={from} onBack={closePage} onAdd={addSaved} onMaps={(q) => { setMapsQuery(q); setPage('own'); }}
    taken={(v) => { if (has(stops, v)) return { here: true, label: 'Already on this day' }; const other = days.findIndex((x) => has(x.stops, v)); return other < 0 ? null : { here: false, label: `On ${dayName(other)}` }; }} />;
  if (page === 'random') return <SurprisePage owner={owner} saved={saved} pool={candidates.filter(inCollection)} planned={days.flatMap((x) => x.stops)} loading={loading || (!!from && !members)} room={room} day={note} startCounts={draft.counts}
    here={here} onLocate={locate} emptyDays={emptyDays.map(dayName)} only={from ? collections.find((c) => c.id === from)?.name ?? 'this collection' : null} onAllSaves={() => setFrom('')} onBack={closePage} onAdd={addSurprise} />;
  if (page === 'own') return <MapsPage owner={owner} startQuery={mapsQuery} near={nearGoogle} room={room} day={note} taken={(v) => has(stops, v)} onBack={closePage} onAdd={addFromMaps} onLater={!editPlanId && !total ? decideLater : undefined} />;
  if (page === 'finish') return <PlanPage title="Last step" onBack={closePage} toast={toast}
    dock={<SavingButton className="btn-primary w-full shadow-2" busy={busy} done={made} doneWords="Plan created" onClick={create}>{busy ? 'Creating…' : <><Check size={17} aria-hidden />Create plan</>}</SavingButton>}>
    {problem}
    <p className="mb-4 text-muted-foreground">{whenText}, {total ? `${total} ${total === 1 ? 'place' : 'places'}` : 'place to be confirmed'}{draft.meet && <span className="block">Meet first: {draft.meet.place}{draft.meet.time && `, ${formatTime(draft.meet.time)}`}</span>}</p>
    <label className="block text-label" htmlFor="plan-name">Name your plan <span className="text-small font-normal text-muted-foreground">· optional</span></label>
    <input id="plan-name" className="ux-field mt-2 w-full" value={details.name} maxLength={120} placeholder={suggestedName} onChange={(e) => setDetails((now) => ({ ...now, name: e.target.value }))} />
    {infoSupported && <div className="mt-6"><EventInfoField id="event-info" value={draft.eventInfo ?? ''} onChange={(eventInfo) => dispatch({ type: 'patch', patch: { eventInfo } })} /></div>}
    {startPrivacy !== 'ask' && <div className="mt-6 flex items-center justify-between gap-3">
      <p className="min-w-0 text-small text-muted-foreground">{isPublic ? forMates ? 'Your friends see this plan in Discover and can ask to join.' : 'Anyone with the link can see this plan.' : forMates ? 'Private, so your friends will not see this plan in Discover.' : 'Only people you invite, or give the password to, can see this plan.'}</p>
      <div className="shrink-0"><PrivacySwitch isPublic={isPublic} onChange={setPublicChoice} /></div>
    </div>}
    <Dialog open={askingPrivacy} onOpenChange={setAskingPrivacy}><DialogContent className="sm:max-w-sm">
      <DialogHeader><DialogTitle>Public or private?</DialogTitle>
      <DialogDescription>You can change this on the event page later.</DialogDescription></DialogHeader>
      <button type="button" className="btn-outline" onClick={() => choosePrivacy(true)}>Public: anyone with the link can see it</button>
      <button type="button" className="btn-outline" onClick={() => choosePrivacy(false)}>Private: only people you invite</button>
    </DialogContent></Dialog>
  </PlanPage>;

  return <main className="ux-page ux-narrow planner-page" data-bar={!!editPlanId}>
    <PageHead title={editPlanId ? 'Edit stops' : 'Create plan'} onBack={() => hasEarlier ? askSpan() : dirty ? setLeaving(true) : onCancel()} bell={!editPlanId} />

    {hasEarlier && <AnswerLine label="How long" answer={multi ? `${days.length} days` : 'Just one day'} icon={multi ? Plane : Sun} onChange={askSpan} />}
    {!ready && <div className="mb-3 flex items-end gap-2">
      <img src={quokkaArt(look.id, 'wave')} alt="" width="262" height="360" className="h-20 w-auto shrink-0" />
      <h2 aria-live="polite" className="plain-title mb-3 rounded-lg rounded-bl-sm bg-muted px-4 py-3 text-subheading">{quokka}</h2>
    </div>}
    {problem}

    {!ready && asking === 'span' && <div key="span" className="slide-up">
      <div className={TILES}>
        <ChoiceTile tone="blue" icon={Sun} title="Just one day" hint="A day or night out" on={spanDone && !multi && !few} onClick={() => chooseDays(1)} />
        <ChoiceTile tone="purple" icon={Plane} title="A few days" hint="A trip or weekend away" on={few || (spanDone && multi)} onClick={() => { setFew(true); setDayCountChoice((n) => Math.max(2, multi ? days.length : n)); }} />
      </div>
      {few && <div className="slide-up mt-4">
        <div className="flex items-center justify-between gap-3">
          <span className="text-label">How many days?</span>
          <span className="flex items-center gap-1">
            <button type="button" className="btn-outline size-11 p-0 text-info" aria-label="One day fewer" disabled={dayCount <= 2} onClick={() => setDayCountChoice((n) => n - 1)}><Minus size={20} aria-hidden /></button>
            <output className="w-8 text-center text-heading tabular-nums" aria-label="Days">{dayCount}</output>
            <button type="button" className="btn-outline size-11 p-0 text-info" aria-label="One more day" disabled={dayCount >= MAX_DAYS} onClick={() => setDayCountChoice((n) => n + 1)}><Plus size={20} aria-hidden /></button>
          </span>
        </div>
        <button type="button" className="btn-primary mt-3 w-full" onClick={() => chooseDays(dayCount)}>Plan {dayCount} days</button>
      </div>}
    </div>}

    {!ready && asking === 'when' && <div key="when" className={cn('slide-up', TILES)}>
      {/* The phone's own calendar opens on tap (founder, 20 Dec). */}
      <label className={cn(tileLook('blue', whenDone && dateChosen), 'cursor-pointer focus-within:ring-2 focus-within:ring-ring')}>
        <TileWords icon={CalendarDays} title={whenDone && dateChosen ? shortDate(details.date) : multi ? 'Pick the first day' : 'Pick a date'} hint="Opens your calendar" on={whenDone && dateChosen} />
        <input type="date" aria-label="Pick a date" min={localDate()} value={dateChosen ? details.date : ''} className="absolute inset-0 size-full cursor-pointer opacity-0"
          onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* the phone opens its own */ } }}
          onChange={(e) => {
            const v = e.target.value; if (!v || v < localDate()) return;
            setDetails((now) => ({ ...now, date: v, endDate: multi ? addDays(v, days.length - 1) : '' }));
            dispatch({ type: 'patch', patch: { flow: { ...flow, when: true } } }); setOpened(null);
          }} />
      </label>
      <ChoiceTile tone="purple" icon={Clock} title="Decide later" hint="Plan now, date later" on={whenDone && !dateChosen} onClick={() => {
        setDetails((now) => ({ ...now, date: NO_DATE, endDate: '' }));
        dispatch({ type: 'patch', patch: { flow: { ...flow, when: true } } }); setOpened(null);
      }} />
    </div>}

    {ready && <>
      {!editPlanId && <div className="flex items-center justify-between gap-3">
        <button type="button" className="inline-flex min-h-11 min-w-0 items-center gap-1.5 text-left text-muted-foreground" onClick={() => setBasics({ days: days.length, date: dateChosen ? details.date : '' })}>
          <CalendarDays size={18} className="shrink-0 text-info" aria-hidden /><span className="min-w-0 [overflow-wrap:anywhere]">{dateChosen ? whenText : 'No date yet'}, {days.length} {multi ? 'days' : 'day'}</span><ChevronRight size={18} className="shrink-0 text-info" aria-hidden /></button>
        {daysSupported && days.length < MAX_DAYS && <TextButton className="shrink-0" onClick={() => { showToast(null); applyDays(days.length + 1, days.length); }}>Add a day</TextButton>}
      </div>}
      {loadingPlan ? <QuokkaLoading label="Loading your plan…" /> : <PlanDays days={days} open={day} date={tripDate} rawOf={(s) => rawById.get(s.id)} first={editPlanId ? undefined : <MeetRow meet={draft.meet} onOpen={() => setMeeting(true)} />}
        onOpen={(i) => dispatch({ type: 'reset', draft: openDay(draft, i) })} onWay={openPage} onStop={(s) => setMenu(venueKey(s))} onOrder={(s) => setOrdering(venueKey(s))} onMove={reorder} onRemove={remove} />}
    </>}
    <Dock toast={toast}>{ready && !editPlanId && (total > 0 || placeLater) && <button type="button" className="btn-primary w-full shadow-2" onClick={() => openPage('finish')}>Continue</button>}</Dock>

    {editPlanId && <div className="ux-action-bar shadow-2" role="region" aria-label="Save these stops">
      <p className="min-w-0 truncate text-label tabular-nums">{total ? `${total} ${total === 1 ? 'stop' : 'stops'}${multi ? ` · ${days.length} days` : ''}` : 'No stops yet'}</p>
      <button type="button" className="btn-primary shrink-0" disabled={busy || loadingPlan} onClick={() => void finalise()}><Check size={17} />{busy ? 'Saving…' : 'Save stops'}</button>
    </div>}

    <ConfirmDialog open={fewerDays !== null} onOpenChange={(open) => { if (!open) setFewerDays(null); }} confirm={`Change to ${fewerDays} ${fewerDays === 1 ? 'day' : 'days'}`}
      title="Remove days?" body={`The stops after day ${fewerDays} will be taken out of this plan. They stay in your saved venues.`}
      onConfirm={async () => { if (fewerDays) applyDays(fewerDays); }} />
    {moving && <MoveDayDialog name={moving.name} days={days} open={day} date={tripDate} has={(i) => has(days[i].stops, moving)} onClose={() => setMoving(null)}
      onMove={(to) => { moveStop(moving, to); setMoving(null); }} />}
    {meeting && <MeetWindow meet={draft.meet} near={nearGoogle} onSave={setMeet} onClose={() => setMeeting(false)} />}
    {menuAt >= 0 && <StopWindow key={menu} stop={stops[menuAt]} days={days.map((x, i) => ({ day: i, label: dayName(i), full: x.stops.length >= MAX_STOPS })).filter((x) => x.day !== day)}
      onClose={() => setMenu(null)} onSave={(time) => setTime(menuAt, time)}
      onMove={(to) => { moveStop(stops[menuAt], to); setMenu(null); }} onMoveOther={() => { setMoving(stops[menuAt]); setMenu(null); }}
      onRemove={() => { remove(stops[menuAt]); setMenu(null); }} />}
    {orderAt >= 0 && <OrderWindow stop={stops[orderAt]} index={orderAt} total={stops.length} onClose={() => setOrdering(null)} onMove={(to) => reorder(orderAt, to)} />}
    <Dialog open={!!basics} onOpenChange={(o) => { if (!o) setBasics(null); }}>{basics && <DialogContent className="max-w-sm">
      <DialogHeader><DialogTitle className="plain-title">Days and date</DialogTitle><DialogDescription className="sr-only">Change how long the plan is and when it starts.</DialogDescription></DialogHeader>
      {daysSupported !== false && <div className="flex items-center justify-between gap-3">
        <span className="text-label">How many days?</span>
        <span className="flex items-center gap-1">
          <button type="button" className="grid size-11 place-items-center text-info" aria-label="One day fewer" disabled={basics.days <= 1} onClick={() => setBasics({ ...basics, days: basics.days - 1 })}><Minus size={20} aria-hidden /></button>
          <output className="w-8 text-center text-label tabular-nums" aria-label="Days">{basics.days}</output>
          <button type="button" className="grid size-11 place-items-center text-info" aria-label="One more day" disabled={basics.days >= MAX_DAYS} onClick={() => setBasics({ ...basics, days: basics.days + 1 })}><Plus size={20} aria-hidden /></button>
        </span>
      </div>}
      <div><label htmlFor="plan-date" className="block text-label">{basics.days > 1 ? 'First day' : 'Date'}</label>
        <input id="plan-date" type="date" className="ux-field mt-2 w-full" min={localDate()} value={basics.date} onChange={(e) => setBasics({ ...basics, date: e.target.value })} />
        {basics.date ? <TextButton onClick={() => setBasics({ ...basics, date: '' })}>Decide the date later</TextButton> : <p className="mt-2 text-small text-muted-foreground">No date yet. You can add one any time.</p>}</div>
      <button type="button" className="btn-primary w-full" disabled={!!basics.date && basics.date < localDate()} onClick={saveBasics}>Save</button>
    </DialogContent>}</Dialog>
    <LeaveDialog open={leaving && !!editPlanId} text="Your changes will be lost. The plan stays as it was." onStay={() => setLeaving(false)} onLeave={() => { finished.current = true; onDirty(false); onCancel(); }} />
    <Dialog open={leaving && !editPlanId} onOpenChange={setLeaving}><DialogContent>
      <DialogHeader><DialogTitle>Leave this plan for now?</DialogTitle>
      <DialogDescription>Keep it to pick up later, or discard it.</DialogDescription></DialogHeader>
      <button className="btn-primary" onClick={onCancel}>Keep and leave</button>
      <button className="btn-ai-soft" onClick={() => setLeaving(false)}>Keep planning</button>
      <button className="btn-ghost text-destructive-text" onClick={() => { finished.current = true; persistPlannerDraft(owner, null); onDirty(false); onCancel(); }}>Discard</button>
    </DialogContent></Dialog>
  </main>;
}
