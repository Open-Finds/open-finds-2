import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useBackHandler } from '../lib/back';
import { useStartOver } from '../lib/useStartOver';
import { PageTitle } from '../components/PageTitle';
import { ArrowLeftRight, CalendarDays, Check, ChevronLeft, ChevronRight, GripVertical, LocateFixed, Plus, Search, Shuffle, Trash2, X } from 'lucide-react';
import { Reorder, useDragControls, useReducedMotion } from 'framer-motion';
import { fetchSavedVenues, fetchCollectionVenueIds, fetchPlan, fetchStops, nightKey, sortStopsForNight, canEditPlan, fetchPlannerSixStopSupport, fetchPlannerTimingSupport, fetchPlannerDaysSupport, fetchCollections, fetchEventInfoSupport, hasPremium, type Collection, type SavedVenue } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { CATEGORIES, CATEGORY_LABELS, plannerReducer, distanceKm, randomSaved, savedCandidate, venueKey,
  readPlannerDraft, persistPlannerDraft, localDate, emptyDraft, emptyDetails, draftFromStops, NO_PLACE, ownPlace, type PlannerDraft, type PlannerVenue, type PlannerMode, type Category, type DraftStop, type PlanDetails } from '../lib/planner';
import { confirmPlannerEvent, savePlannerEdits } from '../lib/plannerApi';
import { CategoryChips, CategoryIcon, CategoryTag } from '../components/CategoryChips';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { matchesVenueSearch } from '../lib/venueSearch';
import { geocodeAddress } from '../lib/apiKeys';
import { estimateSeconds } from '../lib/travel';
import { locateUser, quietLocation, type Coord } from '../lib/geolocation';
import { locateFromSaves, suburbsOf } from '../lib/suburbs';
import { CategoryCounters } from '../components/CategoryCounters';
import { SegmentedControl } from '../components/ui/segmented-control';
import { VenueThumb } from '../components/VenueThumb';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '../components/ui/dialog';
import { EventInfoField } from '../components/EventInfoField';
import { OwnPlaceForm } from '../components/OwnPlaceForm';
import { PrivacySwitch } from '../components/PrivacySwitch';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DaysField, DayTabs, MoveDayDialog, StopsWanted } from '../components/TripDays';
import { FindPlacesDialog } from '../components/FindPlacesDialog';
import { addDays, dayHeading, planDays } from '../lib/planDays';
import { allDays, DEFAULT_WANT, mixTotal, moveToDay, openDay, openDayOf, randomiseDays, sameMixEveryDay, setDayCount, setDays, stopTotal } from '../lib/trip';
import { NO_DATE } from '../lib/noDate';
import { requestPasswordPrompt } from '../lib/passwordPrompt';
import { PlanDetailsFields } from '../components/PlanDetailsFields';
import { WhenDialog, type When } from '../components/WhenDialog';
import { DEFAULT_START, detailsProblem, endsNextDay, settleDetails, whenSummary } from '../lib/planDetails';
import { ALL_DAY_END, ALL_DAY_START, eventStart, isUntimed } from '../lib/allDay';
import { QuokkaLoading } from '../components/Quokka';
import { MdDistanceBar, type DistanceFrom } from '../components/MdDistanceBar';
import { formatKm } from '../lib/venueSort';
import { formatTime } from '../lib/time';
import type { PlanPrivacy } from '../lib/mdSettings';

/**
 * Create plan, simplified (founder, 6 Dec): only two ways to pick venues.
 * A new plan opens straight on picking venues, with no page before it (founder,
 * 17 Dec). Create plan asks "When is it?" once, unless a date is already known
 * (a calendar day, or set under Own place). All of it can be changed on the event page.
 * Own place: type a place, such as someone's house, and what guests should know.
 * Randomise: choose up to six categories, then from where and how far (30 minutes
 * from you when location is already allowed), randomise, reshuffle until happy.
 * Saved venues: tap venues to add them. The switch at the top stays, in case
 * they change their mind. Create plan saves it straight away and opens the
 * itinerary page, with no separate Finalise page (founder, 8 Dec).
 * Several days (founder, 17 Dec): the same page for the day that's open, with a
 * button for each day, and Randomise for that day or all of them. See trip.ts.
 * Editing a plan (the pencil on the itinerary page) opens here too, with its
 * stops already in (founder, 7 Dec).
 */
type Way = 'random' | 'saved' | 'own';
const MAX_STOPS = 6;
const PAGE = 10;
// Random night's starting place and travel limit, remembered on this phone.
const startKey = (owner: string) => `unsaved:random-night-start:${owner}`;
function readStart(owner: string): { place: string; minutes: number; located?: boolean } {
  try { const v = JSON.parse(localStorage.getItem(startKey(owner)) ?? 'null'); if (v && typeof v.place === 'string' && Number.isInteger(v.minutes)) return v; } catch { /* none */ }
  return { place: '', minutes: 30 };
}

function startDraft(owner: string, seed: PlannerVenue[], collectionId: string, mode?: PlannerMode): PlannerDraft {
  let d = readPlannerDraft(owner);
  // A fresh plan starts on Random night; an unfinished one keeps its way of picking.
  const unfinished = stopTotal(allDays(d)) > 0 || (d.mode === 'own' && !!d.eventInfo?.trim());
  // Only Own place shows the name and date, so a fresh plan must not carry over ones typed for an earlier plan.
  if (!unfinished) d = { ...setDayCount(d, 1), details: undefined, name: '' };
  if ((d.mode !== 'random' && d.mode !== 'saved' && d.mode !== 'own') || !unfinished) d = { ...d, mode: 'random' };
  if (mode === 'random' || mode === 'saved') d = { ...d, mode };
  if (seed.length || collectionId) d = { ...d, mode: 'saved' };
  // More than fit on one day: spread over as many days as they need.
  if (seed.length > MAX_STOPS) d = setDayCount(d, Math.max(allDays(d).length, Math.ceil(seed.length / MAX_STOPS)));
  for (const venue of seed) {
    if (d.stops.length >= MAX_STOPS && d.days) { const room = allDays(d).findIndex((x) => x.stops.length < MAX_STOPS); if (room >= 0) d = openDay(d, room); }
    d = plannerReducer(d, { type: 'add', venue });
  }
  if (seed.length > MAX_STOPS) d = openDay(d, 0);
  return d;
}

export function SimplePlanner({ mode, seed = [], collectionId = '', editPlanId, date, startOver = 0, onDone, onCancel, onDirty, distances = false, ownStopTime = false, startPrivacy }: {
  /** MD's Settings, tracker 22. */
  distances?: boolean;
  /** MD's Settings, tracker 27: a time box when adding your own place. */
  ownStopTime?: boolean;
  /** MD's Settings, tracker 26: how a new plan starts. Left out, as usual: public, or private with your own place. */
  startPrivacy?: PlanPrivacy;
  /** Rises when Create plans is tapped in the menu while already here: back to the first screen. */
  startOver?: number;
  /** The calendar day the plan was started from. */
  date?: string;
  mode?: PlannerMode; seed?: PlannerVenue[]; collectionId?: string; editPlanId?: string;
  onDone: (id: string) => void; onCancel: () => void; onDirty: (dirty: boolean) => void;
}) {
  const { session, displayName, subscriptionTier, premiumUnlocked } = useAuth();
  const owner = session?.user.id ?? 'anonymous';
  const [draft, dispatch] = useReducer(plannerReducer, undefined, () => editPlanId ? { ...emptyDraft(), editPlanId, mode: 'saved' as const } : startDraft(owner, seed, collectionId, mode));
  const way: Way = draft.mode === 'saved' || draft.mode === 'own' ? draft.mode : 'random';
  const [own, setOwn] = useState({ name: '', address: '' });
  // A home address shouldn't be open to anyone with the link, so a plan with an own place starts private.
  const [ownPublic, setOwnPublic] = useState(false);
  // Tracker 26: plans without your own place, and the answer to "Ask me".
  const [planPublic, setPlanPublic] = useState(startPrivacy !== 'private');
  const [askingPrivacy, setAskingPrivacy] = useState(false);
  const askedPublic = useRef<boolean | null>(null);
  // Tracker 27: the time typed for an own place, and the times given to own places already added (by place).
  const [ownTime, setOwnTime] = useState('');
  const ownTimes = useRef(new Map<string, string>());
  // Off until chosen, so a plan's name never spoils a surprise (founder, 17 Dec).
  const [infoSupported, setInfoSupported] = useState(false);
  useEffect(() => { let live = true; void fetchEventInfoSupport().then((ok) => { if (live) setInfoSupported(ok); }, () => {}); return () => { live = false; }; }, []);
  const [saved, setSaved] = useState<SavedVenue[]>([]);
  const [distanceFrom, setDistanceFrom] = useState<DistanceFrom | null>(null);
  const [measure, setMeasure] = useState<'start' | 'previous'>('start');
  const [loading, setLoading] = useState(true);
  const [loadingPlan, setLoadingPlan] = useState(!!editPlanId);
  // The times chosen on the itinerary page. They belong to the stop, not to its place in the list.
  const chosenTimes = useRef(new Map<string, string>());
  const [collectionIds, setCollectionIds] = useState<string[] | null>(null);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [from, setFrom] = useState(collectionId);
  const [daysSupported, setDaysSupported] = useState(false);
  useEffect(() => {
    let live = true;
    void fetchPlannerDaysSupport().then((ok) => { if (live) setDaysSupported(ok); }, () => {});
    fetchCollections().then((rows) => { if (live) setCollections(rows); }, () => {});
    return () => { live = false; };
  }, []);
  const [fewerDays, setFewerDays] = useState<number | null>(null);
  const [moving, setMoving] = useState<DraftStop | null>(null);
  const [searchingGoogle, setSearchingGoogle] = useState(false);
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [shown, setShown] = useState(PAGE);
  const [search, setSearch] = useState('');
  const [place, setPlace] = useState(() => readStart(owner).place);
  const [minutes, setMinutes] = useState(() => readStart(owner).minutes);
  const [finding, setFinding] = useState(false);
  const [placeNote, setPlaceNote] = useState('');
  // Where the phone is, kept in memory only. Read without asking; "Use my location" is what asks.
  const [here, setHere] = useState<Coord | null>(null);
  const quiet = useRef<Promise<Coord | null> | null>(null);
  useEffect(() => {
    if (editPlanId) return;
    let live = true;
    // Some phones can't say that location is allowed, so a successful "Use my location" is remembered (as in Quick Find).
    const located = readStart(owner).located;
    quiet.current = quietLocation().then((coord) => coord ?? (located ? locateUser().catch(() => null) : null));
    void quiet.current.then((coord) => { if (live && coord) setHere((now) => now ?? coord); });
    return () => { live = false; };
  }, [editPlanId, owner]);
  const [located, setLocated] = useState(() => !!readStart(owner).located);
  // No travel limit, for this visit only: next time starts at the limit again.
  const [anywhere, setAnywhere] = useState(false);
  // The "not enough nearby" notice, which offers a search with no limit.
  const [shortNotice, setShortNotice] = useState('');
  const suburbs = useMemo(() => suburbsOf(saved), [saved]);
  useEffect(() => { try { localStorage.setItem(startKey(owner), JSON.stringify({ place, minutes, located })); } catch { /* optional */ } }, [owner, place, minutes, located]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // Details: blank means the default (today, all day, suggested name). Kept with the draft.
  const [details, setDetails] = useState<PlanDetails>(() => {
    const start = draft.details ?? { ...emptyDetails(), name: draft.name };
    // Today is filled in to begin with, and instead of a kept draft's date once that has passed.
    return { ...start, ...(date ? { date, endDate: start.endDate > date ? start.endDate : '' } : { date: start.date > localDate() ? start.date : localDate() }) };
  });
  // Whether someone chose the date; if not, Create plan asks for it.
  const [dateKnown, setDateKnown] = useState(() => {
    const kept = draft.details;
    return !!editPlanId || !!date || (!!kept && (kept.date > localDate() || (kept.date === localDate() && !!(kept.startTime || kept.endTime || kept.endDate))));
  });
  const [askingWhen, setAskingWhen] = useState(false);
  const changeDetails = (next: PlanDetails) => {
    if ((['date', 'endDate', 'startTime', 'endTime'] as const).some((k) => next[k] !== details[k])) setDateKnown(!!next.date);
    // The finish date and the number of days say the same thing, so one follows the other. Days with stops stay.
    let { endDate } = next;
    if (daysSupported && next.date && next.date !== NO_DATE) {
      const used = Math.max(1, ...days.map((x, i) => (x.stops.length ? i + 1 : 0)));
      if (multi && next.date !== details.date && endDate === details.endDate) endDate = addDays(next.date, days.length - 1);
      else if (endDate !== details.endDate || next.endTime !== details.endTime) {
        const n = Math.max(used, planDays({ date: next.date, end_date: endDate || null, end_time: next.endTime || null }, []));
        if (n !== days.length) dispatch({ type: 'reset', draft: setDayCount(draft, n) });
        if (n === used && used > 1 && endDate < addDays(next.date, n - 1)) endDate = addDays(next.date, n - 1);
      }
    }
    setDetails({ ...next, endDate });
  };
  useEffect(() => { if (!editPlanId) dispatch({ type: 'patch', patch: { details } }); }, [details, editPlanId]);
  const pendingPlanId = useRef<string | undefined>(draft.pendingPlanId);
  const finished = useRef(false);
  const itineraryRef = useRef<HTMLElement>(null);

  const stops = draft.stops;
  const days = allDays(draft);
  const day = openDayOf(draft);
  const multi = days.length > 1;
  const total = stopTotal(days);
  const tripDate = dateKnown && details.date && details.date !== NO_DATE ? details.date : null;
  const applyDays = (n: number) => {
    dispatch({ type: 'reset', draft: setDayCount(draft, n) });
    setDetails((now) => ({ ...now, endDate: n > 1 && now.date && now.date !== NO_DATE ? addDays(now.date, n - 1) : '' }));
  };
  const changeDays = (n: number) => { setNotice(''); if (days.slice(n).some((x) => x.stops.length)) setFewerDays(n); else applyDays(n); };
  const goToDay = (i: number) => { setNotice(''); dispatch({ type: 'reset', draft: openDay(draft, i) }); };
  const typedOwn = !!ownPlace(own) || (way === 'own' && !!draft.eventInfo?.trim());
  const dirty = total > 0 || !!editPlanId || typedOwn;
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
      const ordered = sortStopsForNight(rows).map((s) => ({ ...s, time_set: !isUntimed(p, s) }));
      const start = eventStart(p, ordered) || DEFAULT_START;
      chosenTimes.current = new Map(ordered.filter((s) => s.time_set).map((s) => [s.id, s.time.slice(0, 5)]));
      const known = venues.map(savedCandidate);
      const base: PlannerDraft = { ...emptyDraft(), mode: 'saved', name: p.title, date: p.date, startTime: start,
        endTime: p.end_time?.slice(0, 5) ?? '', endNextDay: !!p.end_date && p.end_date > p.date, location: p.location ?? '', editPlanId, originalType: p.type };
      const count = planDays(p, ordered);
      dispatch({ type: 'reset', draft: count === 1 ? draftFromStops(base, ordered, known)
        : setDays(base, Array.from({ length: count }, (_, i) => draftFromStops(base, ordered.filter((s) => (s.day ?? 1) === i + 1), known).stops)) });
      // A finish date more than a morning later is kept as it is.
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
  const listed = candidates.filter(inCollection).filter((v) => category === 'all' || v.category === category)
    .filter((v) => { const raw = rawById.get(v.id); return !search.trim() || (raw ? matchesVenueSearch(raw, search) : false); });
  useEffect(() => { setShown(PAGE); }, [category, search]);
  const otherDay = (v: PlannerVenue) => days.findIndex((x, i) => i !== day && x.stops.some((s) => venueKey(s) === venueKey(v)));
  const isPicked = (v: PlannerVenue) => stops.some((s) => venueKey(s) === venueKey(v));
  const counts = draft.counts;
  // How many saves each category has; the mix can't ask for more than that.
  const available = useMemo(() => {
    const tally = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>;
    for (const v of candidates) if (inCollection(v)) tally[v.category]++;
    return tally;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inCollection reads collectionIds
  }, [candidates, collectionIds]);
  const wanted = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const suggestedName = way === 'own' && !stops.some((s) => s.source !== 'external') ? (stops[0] ?? ownPlace(own) ? `Plan at ${(stops[0] ?? ownPlace(own))!.name}` : 'My plan') : stops[0] ? `Out with ${stops[0].name}` : 'A little adventure';
  // Stops have no time until someone sets one on the itinerary page (founder, 17 Dec). When editing, a
  // stop keeps the time it was given, unless it was moved to before a stop that's earlier in the night.
  const withTimes = (list: DraftStop[], start: string) => {
    let last = '';
    return list.map((s) => {
      const typed = ownStopTime && s.addedFrom === 'own' ? ownTimes.current.get(venueKey(s)) : undefined;
      const chosen = chosenTimes.current.get(s.existingStopId ?? '') ?? typed;
      // A time typed for your own place is kept as typed; the itinerary is shown in time order.
      const keep = !!chosen && (!!typed || nightKey(chosen) >= last);
      if (keep) last = nightKey(chosen);
      return { ...s, time: keep ? chosen : start, timeSet: keep };
    });
  };

  const chooseWay = (next: Way) => { setNotice(''); setError(''); dispatch({ type: 'patch', patch: { mode: next } }); };
  // The stops, and anything typed, are kept.
  useStartOver(startOver, () => { setAskingWhen(false); setLeaving(false); chooseWay('random'); });
  const addOwn = () => {
    const place = ownPlace(own);
    if (!place) return;
    if (isPicked(place)) { setNotice('That place is already in your itinerary.'); return; }
    if (ownStopTime && ownTime) ownTimes.current.set(venueKey(place), ownTime);
    setNotice(''); dispatch({ type: 'add', venue: place }); setOwn({ name: '', address: '' }); setOwnTime('');
  };
  // What gets saved: a place typed but not added yet counts, and the "to be
  // confirmed" stand-in is only there while there's no real place.
  const finalStops = (): DraftStop[][] => {
    const typed = ownPlace(own);
    let list = typed ? plannerReducer(draft, { type: 'add', venue: typed }).stops : stops;
    const rest = days.map((x, i) => (i === day ? [] : x.stops));
    if ([list, ...rest].some((l) => l.some((s) => s.name !== NO_PLACE))) list = list.filter((s) => s.name !== NO_PLACE);
    if (!list.length && !rest.some((l) => l.length) && way === 'own') list = plannerReducer({ ...draft, stops: [] }, { type: 'add', venue: ownPlace({ name: NO_PLACE, address: '' })! }).stops;
    return rest.map((l, i) => (i === day ? list : l.filter((s) => s.name !== NO_PLACE)));
  };
  const toggle = (v: PlannerVenue) => {
    setNotice('');
    if (isPicked(v)) dispatch({ type: 'remove', key: venueKey(v) });
    else if (stops.length >= MAX_STOPS) setNotice(`Six stops is the most for one ${multi ? 'day' : 'plan'}. Remove one to add another.`);
    else dispatch({ type: 'add', venue: v });
  };
  const randomiseTrip = (which: number[]) => {
    setError(''); setNotice('');
    const next = randomiseDays(draft, which, candidates.filter(inCollection));
    dispatch({ type: 'reset', draft: next });
    const after = allDays(next);
    const short = which.filter((i) => after[i].stops.length < Math.min(MAX_STOPS, mixTotal(after[i].counts) || after[i].want));
    if (short.length) setNotice(`There weren't enough saved venues${from ? ' in this collection' : ''} for ${which.length === 1 ? 'this day' : short.length === 1 ? dayHeading(null, short[0] + 1) : `${short.length} of the days`}. Change the mix, or find more places.`);
    window.setTimeout(() => itineraryRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 50);
  };
  // Nothing is looked up until Randomise: then the place is found once (and remembered), and only
  // saves within the travel limit are used. Travel time is estimated from distance (founder, 6 Dec).
  const randomise = async (noLimit = anywhere) => {
    if (finding) return;
    setError(''); setNotice(''); setPlaceNote('');
    let pool = candidates.filter(inCollection);
    // A trip has no travel limit from home: each day's places are near one another instead.
    if (multi) { randomiseTrip([day]); return; }
    const typed = noLimit ? '' : place.trim();
    let mine: Coord | null = null;
    if (!noLimit && !typed) {
      mine = here;
      // Tapped before the phone answered: wait for it (three seconds at most).
      if (!mine && quiet.current) { setFinding(true); mine = await Promise.race([quiet.current, new Promise<null>((done) => window.setTimeout(() => done(null), 3000))]); setFinding(false); }
    }
    const where = typed || (mine ? 'you' : '');
    if (where) {
      let origin = mine;
      if (typed) {
        setFinding(true);
        // From the saves in that suburb first (free, instant); only then a lookup.
        origin = locateFromSaves(typed, saved) ?? await geocodeAddress(typed);
        setFinding(false);
      }
      if (!origin) { setPlaceNote(`Couldn't find “${where}”. Try a suburb where you've saved a venue, or clear it to use all your saved venues.`); return; }
      const from = origin;
      pool = pool.filter((v) => v.lat != null && v.lon != null && estimateSeconds(from, { lat: v.lat, lon: v.lon }, 'driving') <= minutes * 60);
    }
    const picked = randomSaved(draft, pool);
    dispatch({ type: 'random', venues: picked });
    // Show the result: the itinerary sits below the mix on a phone.
    window.setTimeout(() => itineraryRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 50);
    const kept = stops.filter((s) => s.addedFrom !== 'random');
    const short = CATEGORIES.filter((c) => counts[c] > 0 && picked.filter((v) => v.category === c).length + kept.filter((s) => s.category === c).length < counts[c]);
    if (short.length) {
      const text = `Found ${picked.length + kept.length} of ${wanted}: not enough ${short.map((c) => CATEGORY_LABELS[c].toLowerCase()).join(', ')} saved${where ? ` within ${minutes} min of ${where}` : ''}. ${where ? 'Try a longer time, or' : 'Save more, or'} change the mix.`;
      setNotice(text); setShortNotice(where ? text : '');
    }
  };

  const searchAnywhere = () => { setAnywhere(true); setPlace(''); void randomise(true); };
  const startFromMe = async () => {
    setPlaceNote(''); setFinding(true);
    try { setHere(here ?? await locateUser()); setLocated(true); setAnywhere(false); setPlace(''); }
    catch { setLocated(false); setPlaceNote("Couldn't get your location. Type a suburb instead."); }
    finally { setFinding(false); }
  };

  const create = () => {
    if (startPrivacy === 'ask' && !editPlanId && askedPublic.current === null) { setAskingPrivacy(true); return; }
    if (dateKnown) void finalise(); else setAskingWhen(true);
  };
  const choosePrivacy = (isPublic: boolean) => { askedPublic.current = isPublic; setAskingPrivacy(false); create(); };
  const chooseWhen = (when: When) => {
    const next = { ...details, ...when };
    setAskingWhen(false); setDetails(next); setDateKnown(true);
    void finalise(next);
  };
  const finalise = async (chosen: PlanDetails = details) => {
    let d = chosen;
    if (busy || finished.current) return;
    setBusy(true); setError('');
    try {
      // Several days: it finishes on the last one, unless a later finish date was chosen.
      const last = multi && d.date !== NO_DATE ? addDays(d.date || localDate(), days.length - 1) : '';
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
      const typedPlace = ownPlace(own);
      if (ownStopTime && ownTime && typedPlace) ownTimes.current.set(venueKey(typedPlace), ownTime);
      const byDay = finalStops();
      const list = byDay.flat();
      const withOwn = way === 'own' || list.some((s) => s.addedFrom === 'own');
      const isPublic = editPlanId ? undefined
        : startPrivacy === 'ask' && askedPublic.current !== null ? askedPublic.current
        : withOwn ? ownPublic : startPrivacy ? planPublic : undefined;
      const final: PlannerDraft = {
        ...draft, name: d.name.trim() || suggestedName, date: d.date || localDate(), startTime: start,
        endTime: end, endDate: end ? settled.endDate : '', endNextDay: endsNextDay(settled), pendingPlanId: pendingPlanId.current,
        days: undefined, stops: byDay.flatMap((l, i) => withTimes(l, start).map((s) => ({ ...s, day: i + 1 }))),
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
  const kmTo = (v: PlannerVenue) => distances && measureFrom && v.lat != null && v.lon != null && !isPicked(v) ? distanceKm(measureFrom, { lat: v.lat, lon: v.lon }) : null;

  // Randomise keeps to the travel limit only with somewhere to measure from.
  const limited = !anywhere && (!!place.trim() || !!here);
  // Google ranks places near this day's stops first; a trip's day can be far from where the phone is.
  const anchor = [...stops, ...days.flatMap((x) => x.stops)].find((s) => s.lat != null && s.lon != null);
  const near = anchor ? { lat: anchor.lat!, lon: anchor.lon! } : multi ? null : here;
  const showBar = total > 0 || (way === 'own' && !editPlanId);
  const itinerary = <section ref={itineraryRef} className="mt-8 scroll-mt-6" aria-labelledby="itinerary-heading">
    <div className="mb-3 flex items-start justify-between"><div><h2 id="itinerary-heading" className="text-heading">{multi ? dayHeading(tripDate, day + 1) : 'Your itinerary'}</h2>{stops.length > 1 && <p className="text-small text-muted-foreground">Drag to reorder</p>}</div><div className="flex shrink-0 items-center gap-1"><span className="text-small text-muted-foreground tabular-nums">{stops.length}/{MAX_STOPS}</span>
      {/* The day buttons are further up the page; these are beside the stops. */}
      {multi && <><button type="button" className="btn-ghost size-11 p-0 text-info" aria-label="Previous day" disabled={day === 0} onClick={() => goToDay(day - 1)}><ChevronLeft size={20} /></button>
        <button type="button" className="btn-ghost size-11 p-0 text-info" aria-label="Next day" disabled={day === days.length - 1} onClick={() => goToDay(day + 1)}><ChevronRight size={20} /></button></>}</div></div>
    {notice && <div className="mb-3 rounded-lg bg-info-soft p-3 text-small text-info">
      <p role="status">{notice}</p>
      {way === 'random' && !multi && notice === shortNotice && <button type="button" className="btn-outline btn-sm mt-2" disabled={finding} onClick={searchAnywhere}>Search anywhere</button>}
    </div>}
    {loadingPlan ? <QuokkaLoading label="Loading your plan…" /> : !stops.length ? <p className="rounded-lg border border-dashed border-border p-5 text-small text-muted-foreground">{multi ? 'Nothing on this day yet. You can leave it free.' : way === 'own' ? 'Add a place above, or create the plan now and add it later.' : way === 'random' ? 'Choose a mix, then tap Randomise.' : 'Tap your saved venues above to add them.'}</p>
      : <Reorder.Group as="ol" axis="y" values={stops} onReorder={(next) => dispatch({ type: 'reorder', keys: next.map(venueKey) })} className="space-y-1.5" aria-label="Itinerary stops">
        {stops.map((s, i) => <StopRow key={venueKey(s)} stop={s} raw={rawById.get(s.id)} index={i} total={stops.length}
          time={ownStopTime && s.addedFrom === 'own' ? ownTimes.current.get(venueKey(s)) : undefined}
          onMove={(delta) => dispatch({ type: 'move', index: i, delta })} onRemove={() => dispatch({ type: 'remove', key: venueKey(s) })} onMoveDay={multi ? () => setMoving(s) : undefined} />)}
      </Reorder.Group>}
    {way !== 'own' && !loadingPlan && stops.length < MAX_STOPS && <button type="button" className="btn-outline mt-3 w-full text-info" onClick={() => setSearchingGoogle(true)}><Search size={17} aria-hidden />Find more places</button>}
  </section>;

  return <main className="ux-page planner-page" data-bar={showBar}>
    <header className="mb-6 flex items-center justify-between gap-3">
      <PageTitle>{editPlanId ? 'Edit stops' : 'Create plan'}</PageTitle>
      <button className="ux-icon" onClick={() => dirty ? setLeaving(true) : onCancel()} aria-label="Close planner"><X size={18} /></button>
    </header>
    {error && <p role="alert" className="mb-4 rounded-md bg-destructive-soft p-3 text-small text-destructive-text">{error}</p>}

    {/* A date already chosen (from the calendar, say) stays in sight; Own place shows it in its own boxes. */}
    {!editPlanId && dateKnown && way !== 'own' && <p className="-mt-3 mb-4 flex items-center gap-2 text-small text-muted-foreground"><CalendarDays size={16} className="shrink-0" aria-hidden />{whenSummary(details)}</p>}
    <SegmentedControl tone="purple" ariaLabel="How to pick venues" value={way} onChange={chooseWay} className="w-full [&>button]:px-2"
      /* Their tips are for a fresh start, not for someone already part way through a plan. */
      options={[{ value: 'random', label: 'Randomise', tip: 'random', tipWait: total > 0 }, { value: 'saved', label: 'Saved venues', tip: 'saved', tipWait: total > 0 }, { value: 'own', label: 'Own place', tip: 'own', tipWait: total > 0 }]} />

    {(daysSupported || multi) && <div className="mt-5 space-y-3">
      <DaysField value={days.length} onChange={changeDays} />
      {multi && <DayTabs days={days} open={day} date={tripDate} onOpen={goToDay} />}
    </div>}
    {way !== 'own' && collections.length > 0 && <div className="mt-4 flex items-center justify-between gap-3">
      <label htmlFor="plan-from" className="text-label">Pick from</label>
      <select id="plan-from" className="ux-field w-52 min-w-0" value={from} onChange={(e) => setFrom(e.target.value)}>
        <option value="">All saved venues</option>{collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </div>}

    {way === 'own' ? <section className="mt-6 space-y-6" aria-label="Own place">
      {!editPlanId && <PlanDetailsFields value={details} onChange={changeDetails} />}
      <OwnPlaceForm value={own} onChange={setOwn} onAdd={addOwn} full={stops.length >= MAX_STOPS} hasStops={stops.length > 0}
        time={ownStopTime ? { value: ownTime, onChange: setOwnTime, day: multi ? `${dayHeading(tripDate, day + 1)}` : undefined } : undefined} />
      {!editPlanId && infoSupported && <EventInfoField id="event-info" value={draft.eventInfo ?? ''} onChange={(eventInfo) => dispatch({ type: 'patch', patch: { eventInfo } })} />}
      {!editPlanId && startPrivacy !== 'ask' && <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 text-small text-muted-foreground">{ownPublic ? 'Anyone with the link can see this plan.' : 'Only people you invite, or give the password to, can see this plan.'}</p>
        <div className="shrink-0"><PrivacySwitch isPublic={ownPublic} onChange={setOwnPublic} /></div>
      </div>}
    </section> : way === 'random' ? <section className="mt-6" aria-labelledby="mix-heading">
      <h2 id="mix-heading" className="sr-only">Randomise</h2>
      {multi && !wanted && <StopsWanted value={draft.want ?? DEFAULT_WANT} onChange={(want) => dispatch({ type: 'patch', patch: { want } })} />}
      <CategoryCounters counts={counts} available={loading ? undefined : available} legend={multi ? `Mix for day ${day + 1}` : 'How many of each'} onChange={(c, delta) => dispatch({ type: 'count', category: c, delta })} />
      {multi ? <>
        <button type="button" className="btn-ghost btn-sm mb-2 w-full text-info" onClick={() => { dispatch({ type: 'reset', draft: sameMixEveryDay(draft) }); setNotice('Every day now has this mix. Tap Randomise all days to fill them.'); }}>Use this mix for every day</button>
        <div className="grid grid-cols-2 gap-2 [&>button]:px-2">
          <button type="button" className="btn-outline" disabled={loading || !candidates.length} onClick={() => randomiseTrip([day])}><Shuffle size={17} aria-hidden />This day</button>
          <button type="button" className="btn-brand" disabled={loading || !candidates.length} onClick={() => randomiseTrip(days.map((_, n) => n))}><Shuffle size={17} aria-hidden />All {days.length} days</button>
        </div>
        <p className="mt-2 text-small text-muted-foreground">Each day's places are close together. Ones you add yourself stay.</p>
      </> : <>
      {/* What, then from where and how far, then the button (founder, 17 Dec). */}
      <label className="block text-label" htmlFor="random-start">From where, and how far? <span className="text-small font-normal text-muted-foreground">· optional</span></label>
      <div className="relative mt-2">
        <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" size={18} />
        <input id="random-start" type="text" className="ux-field w-full !pl-12" value={place} placeholder={here && !anywhere ? 'Your location' : 'Any suburb'} list="random-suburbs" autoComplete="off"
          onChange={(e) => { setPlace(e.target.value); setPlaceNote(''); if (e.target.value.trim()) setAnywhere(false); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
      </div>
      <datalist id="random-suburbs">{suburbs.map((s) => <option key={s} value={s} />)}</datalist>
      {placeNote && <p role="status" className="mt-2 text-small text-destructive-text">{placeNote}</p>}
      {/* One line, so the button below stays above the menu on a phone. */}
      <div className="mt-1 flex min-h-11 items-center justify-between gap-3">
        {limited ? <>
          <label className="shrink-0 text-label tabular-nums" htmlFor="random-minutes">About {minutes} min{' '}<span className="sr-only">drive</span></label>
          <input id="random-minutes" type="range" min={5} max={60} step={5} value={minutes} aria-valuetext={`${minutes} minutes`}
            onChange={(e) => setMinutes(Number(e.target.value))} className="min-h-11 w-full min-w-0 flex-1 accent-primary" />
          <button type="button" className="btn-ghost btn-sm shrink-0 px-2 text-info" disabled={finding} onClick={() => { setAnywhere(true); setPlace(''); setPlaceNote(''); }}>Anywhere</button>
        </> : <>
          <span className="text-label">Anywhere</span>
          <button type="button" className="btn-ghost btn-sm shrink-0 text-info" disabled={finding} onClick={() => void startFromMe()}><LocateFixed size={16} aria-hidden />Use my location</button>
        </>}
      </div>
      <button type="button" className="btn-brand mt-3 w-full" disabled={!wanted || loading || finding} onClick={() => void randomise()}>
        <Shuffle size={17} />{finding ? 'Finding…' : stops.some((s) => s.addedFrom === 'random') ? 'Reshuffle' : 'Randomise'}
      </button>
      {!wanted && <p className="mt-2 text-small text-muted-foreground">Pick at least one category first.</p>}
      </>}
    </section> : <section className="mt-6" aria-labelledby="saves-heading">
      <h2 id="saves-heading" className="text-heading">Your saved venues</h2>
      <div className="relative mt-3">
        <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" size={18} />
        <input type="text" className="ux-field w-full !pl-12" value={search} onChange={(e) => setSearch(e.target.value)}
          aria-label="Search your saved venues" placeholder="Suburb, tag or category: Bankstown, pho, cafe" />
      </div>
      <CategoryChips value={category} onChange={setCategory} className="mt-3" />
      {distances && <MdDistanceBar saved={saved} from={distanceFrom} onFrom={setDistanceFrom} previous={lastPlaced?.name} measure={measure} onMeasure={setMeasure} />}
      {loading ? <QuokkaLoading label="Loading your saved venues…" />
        : !listed.length ? <p className="mt-3 rounded-lg border border-dashed border-border p-5 text-small text-muted-foreground">{search.trim() ? `No saved venues match “${search.trim()}”.` : 'No saved venues here yet.'}</p>
        : <>
          <ul className="mt-3 grid grid-cols-2 gap-3" aria-label="Saved venues">{listed.slice(0, shown).map((v) => {
            const raw = saved.find((s) => s.id === v.id);
            const picked = isPicked(v);
            const km = kmTo(v);
            return <li key={v.id}><button type="button" aria-pressed={picked} aria-label={`${picked ? 'Remove' : 'Add'} ${v.name}`} onClick={() => toggle(v)}
              className={`relative flex w-full flex-col overflow-hidden rounded-lg border text-left ${picked ? 'border-primary bg-primary-soft' : 'border-border bg-card'}`}>
              {raw && <VenueThumb venueId={raw.id} type={raw.type} photoUrl={raw.photo_url} checked={!!raw.photo_checked_at} canFetch className="h-24 w-full" />}
              <span className="block min-w-0 p-3"><span className="look-heading block truncate text-label">{v.name}</span><CategoryTag category={v.category} className="max-w-full truncate" />{otherDay(v) >= 0 && <span className="block text-small text-muted-foreground">On day {otherDay(v) + 1}</span>}{km != null && <span className="block text-small tabular-nums text-muted-foreground">{formatKm(km)} away</span>}</span>
              <span aria-hidden="true" className={`absolute right-2 top-2 flex size-8 items-center justify-center rounded-full border-2 ${picked ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground'}`}>{picked ? <Check size={16} strokeWidth={3} /> : <Plus size={16} />}</span>
            </button></li>;
          })}</ul>
          {listed.length > shown && <button type="button" className="btn-outline mt-3 w-full" onClick={() => setShown((n) => n + PAGE)}>Show more ({listed.length - shown} left)</button>}
        </>}
    </section>}
    {itinerary}
    {startPrivacy && startPrivacy !== 'ask' && !editPlanId && way !== 'own' && <div className="mt-6 flex items-center justify-between gap-3">
      <p className="min-w-0 text-small text-muted-foreground">{planPublic ? 'Anyone with the link can see this plan.' : 'Only people you invite, or give the password to, can see this plan.'}</p>
      <div className="shrink-0"><PrivacySwitch isPublic={planPublic} onChange={setPlanPublic} /></div>
    </div>}
    {showBar && <div className="ux-action-bar shadow-2" role="region" aria-label="Create this plan">
      <p className="min-w-0 truncate text-label tabular-nums">{total ? `${total} ${total === 1 ? 'stop' : 'stops'}${multi ? ` · ${days.length} days` : ''}` : 'No stops yet'}</p>
      {editPlanId
        // Editing: name, date and times are changed on the Event summary, so save straight back there (founder, 7 Dec).
        ? <button type="button" className="btn-primary shrink-0" disabled={busy || loadingPlan} onClick={() => void finalise()}><Check size={17} />{busy ? 'Saving…' : 'Save stops'}</button>
        : <button type="button" className="btn-primary shrink-0" disabled={busy} onClick={create}><Check size={17} />{busy ? 'Creating…' : 'Create plan'}</button>}
    </div>}

    <ConfirmDialog open={fewerDays !== null} onOpenChange={(open) => { if (!open) setFewerDays(null); }} confirm={`Change to ${fewerDays} ${fewerDays === 1 ? 'day' : 'days'}`}
      title="Remove days?" body={`The stops after day ${fewerDays} will be taken out of this plan. They stay in your saved venues.`}
      onConfirm={async () => { if (fewerDays) applyDays(fewerDays); }} />
    {moving && <MoveDayDialog name={moving.name} days={days} open={day} date={tripDate} has={(i) => days[i].stops.some((s) => venueKey(s) === venueKey(moving))} onClose={() => setMoving(null)}
      onMove={(to) => { dispatch({ type: 'reset', draft: moveToDay(draft, venueKey(moving), to) }); setNotice(`${moving.name} moved to day ${to + 1}.`); setMoving(null); }} />}
    {searchingGoogle && <FindPlacesDialog near={near} isIn={isPicked} full={stops.length >= MAX_STOPS} onAdd={(v) => { setNotice(''); dispatch({ type: 'add', venue: v }); }} onClose={() => setSearchingGoogle(false)} />}
    <Dialog open={askingPrivacy} onOpenChange={setAskingPrivacy}><DialogContent className="sm:max-w-sm">
      <DialogHeader><DialogTitle>Public or private?</DialogTitle>
      <DialogDescription>You can change this on the event page later.</DialogDescription></DialogHeader>
      <button type="button" className="btn-outline" onClick={() => choosePrivacy(true)}>Public: anyone with the link can see it</button>
      <button type="button" className="btn-outline" onClick={() => choosePrivacy(false)}>Private: only people you invite</button>
    </DialogContent></Dialog>
    <WhenDialog open={askingWhen} days={days.length} onClose={() => setAskingWhen(false)} onChoose={chooseWhen} />
    <Dialog open={leaving} onOpenChange={setLeaving}><DialogContent>{editPlanId ? <>
      <DialogHeader><DialogTitle>Leave without saving?</DialogTitle>
      <DialogDescription>Your changes will be lost. The plan stays as it was.</DialogDescription></DialogHeader>
      <button className="btn-primary" onClick={() => { finished.current = true; onDirty(false); onCancel(); }}>Leave without saving</button>
      <button className="btn-outline" onClick={() => setLeaving(false)}>Keep editing</button>
    </> : <>
      <DialogHeader><DialogTitle>Leave this plan for now?</DialogTitle>
      <DialogDescription>Keep it to pick up later, or discard it.</DialogDescription></DialogHeader>
      <button className="btn-primary" onClick={onCancel}>Keep and leave</button>
      <button className="btn-outline" onClick={() => setLeaving(false)}>Keep planning</button>
      <button className="btn-ghost text-destructive-text" onClick={() => { finished.current = true; persistPlannerDraft(owner, null); onDirty(false); onCancel(); }}>Discard</button>
    </>}</DialogContent></Dialog>
  </main>;
}

/** The stop's photo as a rounded square with its number on the corner; the blue category icon when there's no photo. */
function StopPhoto({ stop, raw, number }: { stop: PlannerVenue; raw?: SavedVenue; number: number }) {
  const Icon = CATEGORY_ICONS[stop.category];
  return <span className="relative block size-16 shrink-0">
    <span className="flex size-16 items-center justify-center overflow-hidden rounded-md bg-muted text-info" aria-hidden="true">
      <Icon size={24} />
      {raw && <VenueThumb venueId={raw.id} type={raw.type} photoUrl={raw.photo_url} checked={!!raw.photo_checked_at} canFetch className="absolute inset-0 size-16 rounded-md" />}
    </span>
    <span className="absolute -left-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full border border-border bg-card text-small font-semibold tabular-nums shadow-1">{number}</span>
  </span>;
}

/** One itinerary stop: drag the grip to reorder (arrow keys on the grip with a keyboard), bin to remove. */
function StopRow({ stop, raw, index, total, time, onMove, onRemove, onMoveDay }: { stop: DraftStop; raw?: SavedVenue; index: number; total: number; time?: string; onMove: (delta: number) => void; onRemove: () => void; onMoveDay?: () => void }) {
  const controls = useDragControls();
  const reduced = useReducedMotion();
  return <Reorder.Item value={stop} dragListener={false} dragControls={controls} whileDrag={{ scale: reduced ? 1 : 1.02, zIndex: 5 }} transition={{ duration: reduced ? 0 : 0.18 }}
    className="relative grid list-none grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-border bg-card p-2">
    <StopPhoto stop={stop} raw={raw} number={index + 1} />
    <div className="min-w-0">
      {time && <p className="text-small font-semibold text-primary-text tabular-nums">{formatTime(time)}</p>}
      <p className="look-heading truncate text-label">{stop.name}</p>
      <p className="line-clamp-2 text-small text-muted-foreground">{stop.address}</p>
    </div>
    {/* Category icon, then the grip close to the bin, on one line in the same spot on every row (founder, 7 Dec). */}
    <div className="-mr-1 flex shrink-0 items-center">
      {onMoveDay ? <button type="button" className="btn-ghost size-11 p-0 text-info" aria-label={`Move ${stop.name} to another day`} onClick={onMoveDay}><ArrowLeftRight size={17} /></button>
        : <span className="mr-1 flex size-8 items-center justify-center rounded-full bg-muted"><CategoryIcon category={stop.category} size={16} /></span>}
      <button type="button" data-tip={index === 0 && total > 1 ? 'reorder' : undefined} className="btn-ghost h-11 w-8 touch-none p-0 text-muted-foreground" style={{ touchAction: 'none' }} onPointerDown={(e) => controls.start(e)}
        onKeyDown={(e) => { const delta = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (delta && index + delta >= 0 && index + delta < total) { e.preventDefault(); onMove(delta); } }}
        aria-label={`Reorder ${stop.name}, stop ${index + 1} of ${total}. Drag, or use the arrow keys.`}><GripVertical size={20} /></button>
      <button type="button" className="btn-ghost size-11 p-0 text-destructive-text" aria-label={`Remove ${stop.name} from the itinerary`} onClick={onRemove}><Trash2 size={16} /></button>
    </div>
  </Reorder.Item>;
}
