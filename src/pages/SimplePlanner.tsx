import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { ArrowLeft, Bookmark, Check, GripVertical, Plus, Search, Shuffle, Trash2, X } from 'lucide-react';
import { Reorder, useDragControls, useReducedMotion } from 'framer-motion';
import { fetchSavedVenues, fetchCollectionVenueIds, fetchPlan, fetchStops, sortStopsForNight, canEditPlan, fetchPlannerSixStopSupport, fetchPlannerTimingSupport, hasPremium, type SavedVenue } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { CATEGORIES, CATEGORY_LABELS, plannerReducer, randomSaved, savedCandidate, venueKey, minutesAfter,
  readPlannerDraft, persistPlannerDraft, localDate, emptyDraft, emptyDetails, draftFromStops, type PlannerDraft, type PlannerVenue, type PlannerMode, type Category, type DraftStop, type PlanDetails } from '../lib/planner';
import { confirmPlannerEvent, savePlannerEdits } from '../lib/plannerApi';
import { CategoryChips, CategoryIcon, CategoryTag } from '../components/CategoryChips';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { matchesVenueSearch } from '../lib/venueSearch';
import { geocodeAddress } from '../lib/apiKeys';
import { estimateSeconds } from '../lib/travel';
import { locateFromSaves, suburbsOf } from '../lib/suburbs';
import { CategoryCounters } from '../components/CategoryCounters';
import { SegmentedControl } from '../components/ui/segmented-control';
import { VenueThumb } from '../components/VenueThumb';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '../components/ui/dialog';
import { PlanDetailsFields } from '../components/PlanDetailsFields';
import { DEFAULT_START, detailsProblem } from '../lib/planDetails';

/**
 * Create plan, simplified (founder, 6 Dec): only two ways to pick venues.
 * A new plan opens with the "Start your plan" pop-up (founder, 8 Dec): name,
 * start and finish date and time, all optional, then Randomise or Saved venues.
 * Randomise: choose up to six categories, randomise, reshuffle until happy.
 * Saved venues: tap venues to add them. The switch at the top stays, in case
 * they change their mind. Then the details page to check them, and Finalise
 * plan, which opens the existing itinerary page.
 * Editing a plan (the pencil on the itinerary page) opens here too, with its
 * stops already in (founder, 7 Dec).
 */
type Way = 'random' | 'saved';
const MAX_STOPS = 6;
const PAGE = 10;
const GAP_MINUTES = 90;
// Random night's starting place and travel limit, remembered on this phone.
const startKey = (owner: string) => `unsaved:random-night-start:${owner}`;
function readStart(owner: string): { place: string; minutes: number } {
  try { const v = JSON.parse(localStorage.getItem(startKey(owner)) ?? 'null'); if (v && typeof v.place === 'string' && Number.isInteger(v.minutes)) return v; } catch { /* none */ }
  return { place: '', minutes: 30 };
}

function startDraft(owner: string, seed: PlannerVenue[], collectionId: string, mode?: PlannerMode): PlannerDraft {
  let d = readPlannerDraft(owner);
  // A fresh plan starts on Random night; an unfinished one keeps its way of picking.
  if ((d.mode !== 'random' && d.mode !== 'saved') || !d.stops.length) d = { ...d, mode: 'random' };
  if (mode === 'random' || mode === 'saved') d = { ...d, mode };
  if (seed.length || collectionId) d = { ...d, mode: 'saved' };
  for (const venue of seed) d = plannerReducer(d, { type: 'add', venue });
  return d;
}

export function SimplePlanner({ mode, seed = [], collectionId = '', editPlanId, onDone, onCancel, onDirty }: {
  mode?: PlannerMode; seed?: PlannerVenue[]; collectionId?: string; editPlanId?: string;
  onDone: (id: string) => void; onCancel: () => void; onDirty: (dirty: boolean) => void;
}) {
  const { session, displayName, subscriptionTier, premiumUnlocked } = useAuth();
  const owner = session?.user.id ?? 'anonymous';
  const [draft, dispatch] = useReducer(plannerReducer, undefined, () => editPlanId ? { ...emptyDraft(), editPlanId, mode: 'saved' as const } : startDraft(owner, seed, collectionId, mode));
  const way: Way = draft.mode === 'saved' ? 'saved' : 'random';
  const [saved, setSaved] = useState<SavedVenue[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingPlan, setLoadingPlan] = useState(!!editPlanId);
  // The plan's start time when opened: unchanged, its stops keep the times set on the itinerary page.
  const originalStart = useRef('');
  const [collectionIds, setCollectionIds] = useState<string[] | null>(null);
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [shown, setShown] = useState(PAGE);
  const [search, setSearch] = useState('');
  const [place, setPlace] = useState(() => readStart(owner).place);
  const [minutes, setMinutes] = useState(() => readStart(owner).minutes);
  const [finding, setFinding] = useState(false);
  const [placeNote, setPlaceNote] = useState('');
  const suburbs = useMemo(() => suburbsOf(saved), [saved]);
  useEffect(() => { try { localStorage.setItem(startKey(owner), JSON.stringify({ place, minutes })); } catch { /* optional */ } }, [owner, place, minutes]);
  const [step, setStep] = useState<'pick' | 'details'>('pick');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // Details: blank means the default (today, 7 pm, suggested name). Kept with the draft.
  const [details, setDetails] = useState<PlanDetails>(() => draft.details ?? { ...emptyDetails(), name: draft.name });
  useEffect(() => { if (!editPlanId) dispatch({ type: 'patch', patch: { details } }); }, [details, editPlanId]);
  // A new, empty plan starts with the pop-up; a plan from a venue, or one already started, doesn't.
  const [asking, setAsking] = useState(() => !editPlanId && !draft.stops.length);
  const [askError, setAskError] = useState('');
  const pendingPlanId = useRef<string | undefined>(draft.pendingPlanId);
  const finished = useRef(false);
  const itineraryRef = useRef<HTMLElement>(null);

  const stops = draft.stops;
  const dirty = stops.length > 0 || !!editPlanId;
  useEffect(() => { onDirty(dirty); return () => onDirty(false); }, [dirty, onDirty]);
  // A new plan's draft is kept on the phone; edits to a saved plan are not.
  useEffect(() => { if (!finished.current && !editPlanId) persistPlannerDraft(owner, draft); }, [draft, owner, editPlanId]);
  useEffect(() => {
    let live = true;
    const savedRequest = fetchSavedVenues();
    savedRequest.then((v) => { if (live) setSaved(v); }, () => { if (live) setError('Your saved venues could not be loaded. Close and reopen Create plan to try again.'); })
      .finally(() => { if (live) setLoading(false); });
    if (collectionId) fetchCollectionVenueIds(collectionId).then((ids) => { if (live) setCollectionIds(ids); }, () => { if (live) setCollectionIds(null); });
    if (editPlanId) Promise.all([fetchPlan(editPlanId), fetchStops(editPlanId), savedRequest.catch(() => [] as SavedVenue[])]).then(async ([p, rows, venues]) => {
      if (!live) return;
      if (!p || !await canEditPlan(p, owner)) { if (live) setError('Only the host or a co-host can edit this plan.'); return; }
      if (!live) return;
      const ordered = sortStopsForNight(rows);
      const start = ordered[0]?.time.slice(0, 5) || DEFAULT_START;
      originalStart.current = start;
      dispatch({ type: 'reset', draft: draftFromStops({ ...emptyDraft(), mode: 'saved', name: p.title, date: p.date, startTime: start,
        endTime: p.end_time?.slice(0, 5) ?? '', endNextDay: !!p.end_date && p.end_date > p.date, location: p.location ?? '', editPlanId, originalType: p.type },
      ordered, venues.map(savedCandidate)) });
      // A finish date more than a morning later is kept as it is.
      const endDate = p.end_date && p.end_time && p.end_date > p.date ? p.end_date : '';
      setDetails({ name: p.title, date: p.date, endDate, startTime: start, endTime: p.end_time?.slice(0, 5) ?? '' });
    }, () => { if (live) setError('This plan could not be loaded. Close and try again.'); }).finally(() => { if (live) setLoadingPlan(false); });
    return () => { live = false; };
  }, [collectionId, editPlanId, owner]);

  const candidates = useMemo(() => saved.map(savedCandidate), [saved]);
  const inCollection = (v: PlannerVenue) => !collectionIds || collectionIds.includes(v.id);
  const rawById = useMemo(() => new Map(saved.map((s) => [s.id, s])), [saved]);
  const listed = candidates.filter(inCollection).filter((v) => category === 'all' || v.category === category)
    .filter((v) => { const raw = rawById.get(v.id); return !search.trim() || (raw ? matchesVenueSearch(raw, search) : false); });
  useEffect(() => { setShown(PAGE); }, [category, search]);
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
  const suggestedName = stops[0] ? `Out with ${stops[0].name}` : 'A little adventure';
  // Stops are 90 minutes apart. When editing with the same start time, a kept stop keeps its own
  // time (set on the itinerary page) as long as it still comes after the stop before it.
  const timesFrom = (start: string) => stops.reduce<string[]>((times, s, i) => {
    const prev = times[i - 1];
    const keep = !!editPlanId && !!s.existingStopId && start === originalStart.current && i > 0 && s.time > prev;
    return [...times, i === 0 ? start : keep ? s.time : minutesAfter(prev, GAP_MINUTES)];
  }, []);

  const chooseWay = (next: Way) => { setNotice(''); setError(''); dispatch({ type: 'patch', patch: { mode: next } }); };
  const begin = (next: Way) => {
    const problem = detailsProblem(details);
    if (problem) { setAskError(problem); return; }
    setAskError(''); setAsking(false); chooseWay(next);
  };
  const toggle = (v: PlannerVenue) => {
    setNotice('');
    if (isPicked(v)) dispatch({ type: 'remove', key: venueKey(v) });
    else if (stops.length >= MAX_STOPS) setNotice('Six stops is the most for one plan. Remove one to add another.');
    else dispatch({ type: 'add', venue: v });
  };
  // Nothing is looked up until Randomise: then the place is found once (and remembered), and only
  // saves within the travel limit are used. Travel time is estimated from distance (founder, 6 Dec).
  const randomise = async () => {
    if (finding) return;
    setError(''); setNotice(''); setPlaceNote('');
    let pool = candidates.filter(inCollection);
    const where = place.trim();
    if (where) {
      setFinding(true);
      // From the saves in that suburb first (free, instant); only then a lookup.
      const origin = locateFromSaves(where, saved) ?? await geocodeAddress(where);
      setFinding(false);
      if (!origin) { setPlaceNote(`Couldn't find “${where}”. Try a suburb where you've saved a venue, or clear it to use all your saved venues.`); return; }
      pool = pool.filter((v) => v.lat != null && v.lon != null && estimateSeconds(origin, { lat: v.lat, lon: v.lon }, 'driving') <= minutes * 60);
    }
    const picked = randomSaved(draft, pool);
    dispatch({ type: 'random', venues: picked });
    // Show the result: the itinerary sits below the mix on a phone.
    window.setTimeout(() => itineraryRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 50);
    const kept = stops.filter((s) => s.addedFrom !== 'random');
    const short = CATEGORIES.filter((c) => counts[c] > 0 && picked.filter((v) => v.category === c).length + kept.filter((s) => s.category === c).length < counts[c]);
    if (short.length) setNotice(`Found ${picked.length + kept.length} of ${wanted}: not enough ${short.map((c) => CATEGORY_LABELS[c].toLowerCase()).join(', ')} saved${where ? ` within ${minutes} min of ${where}` : ''}. ${where ? 'Try a longer time, or' : 'Save more, or'} change the mix.`);
  };

  const finalise = async () => {
    if (busy || finished.current) return;
    setBusy(true); setError('');
    try {
      const problem = detailsProblem(details);
      if (problem) throw new Error(problem);
      const start = details.startTime || DEFAULT_START;
      const end = details.endTime;
      const times = timesFrom(start);
      const final: PlannerDraft = {
        ...draft, name: details.name.trim() || suggestedName, date: details.date || localDate(), startTime: start,
        endTime: end, endDate: details.endDate, endNextDay: !details.endDate && !!end && end <= start, pendingPlanId: pendingPlanId.current,
        stops: stops.map((s, i) => ({ ...s, time: times[i] })),
      };
      if (end && !await fetchPlannerTimingSupport()) throw new Error('End times are not switched on yet. Clear the end time to finalise without one.');
      const legacyLimit = hasPremium(subscriptionTier, premiumUnlocked) ? 5 : 2;
      if (stops.length > legacyLimit && !await fetchPlannerSixStopSupport()) throw new Error(`This server still allows ${legacyLimit} stops. Remove some stops to finalise.`);
      const id = editPlanId ? await savePlannerEdits(final, owner) : await confirmPlannerEvent(final, displayName || 'You', (created) => {
        pendingPlanId.current = created; persistPlannerDraft(owner, { ...final, pendingPlanId: created });
      });
      finished.current = true; if (!editPlanId) persistPlannerDraft(owner, null); onDirty(false); onDone(id);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not finalise this plan. Your venues are kept.'); }
    finally { setBusy(false); }
  };

  const itinerary = <section ref={itineraryRef} className="mt-8 scroll-mt-6" aria-labelledby="itinerary-heading">
    <div className="mb-3 flex items-start justify-between"><div><h2 id="itinerary-heading" className="text-heading">Your itinerary</h2>{stops.length > 1 && <p className="text-small text-muted-foreground">Drag to reorder</p>}</div><span className="text-small text-muted-foreground tabular-nums">{stops.length}/{MAX_STOPS}</span></div>
    {notice && <p role="status" className="mb-3 rounded-lg bg-info-soft p-3 text-small text-info">{notice}</p>}
    {loadingPlan ? <p role="status" className="text-small text-muted-foreground">Loading your plan…</p> : !stops.length ? <p className="rounded-lg border border-dashed border-border p-5 text-small text-muted-foreground">{way === 'random' ? 'Choose a mix, then tap Randomise.' : 'Tap your saved venues above to add them.'}</p>
      : <Reorder.Group as="ol" axis="y" values={stops} onReorder={(next) => dispatch({ type: 'reorder', keys: next.map(venueKey) })} className="space-y-1.5" aria-label="Itinerary stops">
        {stops.map((s, i) => <StopRow key={venueKey(s)} stop={s} raw={rawById.get(s.id)} index={i} total={stops.length}
          onMove={(delta) => dispatch({ type: 'move', index: i, delta })} onRemove={() => dispatch({ type: 'remove', key: venueKey(s) })} />)}
      </Reorder.Group>}
  </section>;

  return <main className="ux-page planner-page" data-bar={stops.length > 0}>
    <header className="mb-6 flex items-center justify-between gap-3">
      <div><p className="text-caption text-info">Find your vibe. Make it real.</p><h1 className="mt-1 text-title">{editPlanId ? 'Edit stops' : step === 'pick' ? 'Create plan' : 'Finalise plan'}</h1></div>
      <button className="ux-icon" onClick={() => dirty ? setLeaving(true) : onCancel()} aria-label="Close planner"><X size={18} /></button>
    </header>
    {error && <p role="alert" className="mb-4 rounded-md bg-destructive-soft p-3 text-small text-destructive-text">{error}</p>}

    {step === 'pick' ? <>
      <SegmentedControl ariaLabel="How to pick venues" value={way} onChange={chooseWay} className="w-full grid-cols-2"
        options={[{ value: 'random', label: 'Randomise', icon: Shuffle }, { value: 'saved', label: 'Saved venues', icon: Bookmark }]} />

      {way === 'random' ? <section className="mt-6" aria-labelledby="mix-heading">
        <h2 id="mix-heading" className="sr-only">Randomise</h2>
        <label className="block text-label" htmlFor="random-start">Starting from <span className="text-small font-normal text-muted-foreground">· optional</span></label>
        <div className="relative mt-2">
          <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" size={18} />
          <input id="random-start" type="text" className="ux-field w-full !pl-12" value={place} placeholder="Search location…" list="random-suburbs" autoComplete="off"
            onChange={(e) => { setPlace(e.target.value); setPlaceNote(''); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
        </div>
        <datalist id="random-suburbs">{suburbs.map((s) => <option key={s} value={s} />)}</datalist>
        {placeNote && <p role="status" className="mt-2 text-small text-destructive-text">{placeNote}</p>}
        <label className="mb-5 mt-3 block text-small" htmlFor="random-minutes">
          <span className="text-label tabular-nums">Within {minutes} min drive</span>
          <input id="random-minutes" type="range" min={5} max={60} step={5} value={minutes} disabled={!place.trim()}
            onChange={(e) => setMinutes(Number(e.target.value))} className="mt-2 min-h-11 w-full accent-primary disabled:opacity-40" />
          <span className="block text-muted-foreground">{place.trim() ? 'Estimated from distance. Checked when you tap Randomise.' : 'Add a starting place to limit travel time.'}</span>
        </label>
        <CategoryCounters counts={counts} available={loading ? undefined : available} legend="How many of each" onChange={(c, delta) => dispatch({ type: 'count', category: c, delta })} />
        <button type="button" className="btn-brand w-full" disabled={!wanted || loading || finding} onClick={() => void randomise()}>
          <Shuffle size={17} />{finding ? 'Finding…' : stops.some((s) => s.addedFrom === 'random') ? 'Reshuffle' : 'Randomise'}
        </button>
        {!wanted && <p className="mt-2 text-small text-muted-foreground">Pick at least one category first.</p>}
      </section> : <section className="mt-6" aria-labelledby="saves-heading">
        <h2 id="saves-heading" className="text-heading">Your saved venues</h2>
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" size={18} />
          <input type="text" className="ux-field w-full !pl-12" value={search} onChange={(e) => setSearch(e.target.value)}
            aria-label="Search your saved venues" placeholder="Suburb, tag or category: Bankstown, pho, cafe" />
        </div>
        <CategoryChips value={category} onChange={setCategory} className="mt-3" />
        {loading ? <p role="status" className="mt-3 text-small text-muted-foreground">Loading your saved venues…</p>
          : !listed.length ? <p className="mt-3 rounded-lg border border-dashed border-border p-5 text-small text-muted-foreground">{search.trim() ? `No saved venues match “${search.trim()}”.` : 'No saved venues here yet.'}</p>
          : <>
            <ul className="mt-3 grid grid-cols-2 gap-3" aria-label="Saved venues">{listed.slice(0, shown).map((v) => {
              const raw = saved.find((s) => s.id === v.id);
              const picked = isPicked(v);
              return <li key={v.id}><button type="button" aria-pressed={picked} aria-label={`${picked ? 'Remove' : 'Add'} ${v.name}`} onClick={() => toggle(v)}
                className={`relative flex w-full flex-col overflow-hidden rounded-lg border text-left ${picked ? 'border-primary bg-primary-soft' : 'border-border bg-card'}`}>
                {raw && <VenueThumb venueId={raw.id} type={raw.type} photoUrl={raw.photo_url} checked={!!raw.photo_checked_at} canFetch className="h-24 w-full" />}
                <span className="block min-w-0 p-3"><span className="block truncate text-label">{v.name}</span><CategoryTag category={v.category} className="max-w-full truncate" /></span>
                <span aria-hidden="true" className={`absolute right-2 top-2 flex size-8 items-center justify-center rounded-full border-2 ${picked ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground'}`}>{picked ? <Check size={16} strokeWidth={3} /> : <Plus size={16} />}</span>
              </button></li>;
            })}</ul>
            {listed.length > shown && <button type="button" className="btn-outline mt-3 w-full" onClick={() => setShown((n) => n + PAGE)}>Show more ({listed.length - shown} left)</button>}
          </>}
      </section>}
      {itinerary}
      {stops.length > 0 && <div className="ux-action-bar shadow-2" role="region" aria-label="Create this plan">
        <p className="min-w-0 truncate text-label tabular-nums">{stops.length} {stops.length === 1 ? 'stop' : 'stops'}</p>
        {editPlanId
          // Editing: name, date and times are changed on the Event summary, so save straight back there (founder, 7 Dec).
          ? <button type="button" className="btn-primary shrink-0" disabled={busy || loadingPlan} onClick={finalise}><Check size={17} />{busy ? 'Saving…' : 'Save stops'}</button>
          : <button type="button" className="btn-primary shrink-0" onClick={() => { setError(''); setStep('details'); window.scrollTo({ top: 0 }); }}>Create plan</button>}
      </div>}
    </> : <>
      <button type="button" className="btn-ghost -ml-2 mb-4" onClick={() => setStep('pick')}><ArrowLeft size={16} />Back to venues</button>
      <div className="max-w-xl space-y-5">
        <PlanDetailsFields value={details} onChange={setDetails} namePlaceholder={suggestedName} />
        <section aria-labelledby="summary-heading"><h2 id="summary-heading" className="mb-2 text-heading">Itinerary</h2>
          <ol className="space-y-2">{stops.map((s, i) => <li key={venueKey(s)} className="flex items-center gap-3 rounded-lg border border-border bg-card p-3">
            <span className="w-16 shrink-0 text-small text-muted-foreground tabular-nums">{timesFrom(details.startTime || DEFAULT_START)[i]}</span>
            <span className="min-w-0"><span className="block truncate text-label">{s.name}</span><span className="block truncate text-small text-muted-foreground">{s.address}</span></span></li>)}</ol>
          <p className="mt-2 text-small text-muted-foreground">Stops are 90 minutes apart. You can change times on the itinerary page.</p>
        </section>
      </div>
      <div className="ux-action-bar shadow-2" role="region" aria-label="Finalise this plan">
        <p className="min-w-0 truncate text-label">{details.name.trim() || suggestedName}</p>
        <button type="button" className="btn-primary shrink-0" disabled={busy} onClick={finalise}><Check size={17} />{busy ? 'Saving…' : 'Finalise plan'}</button>
      </div>
    </>}

    {/* Start your plan (founder, 8 Dec): closing it leaves Create plan. */}
    {/* In the middle of the screen; the keyboard only opens when a box is tapped,
        and the tapped box scrolls into view above it (founder, 8 Dec). */}
    <Dialog open={asking} onOpenChange={(open) => { if (!open) onCancel(); }}><DialogContent centered aria-describedby="start-plan-note"
      onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement | null)?.focus({ preventScroll: true }); }}
      onFocus={(e) => { const box = e.target; if (box instanceof HTMLInputElement) setTimeout(() => box.scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 300); }}>
      <DialogHeader><DialogTitle>Start your plan</DialogTitle>
      <DialogDescription id="start-plan-note">Everything here is optional. You can change it before you finalise.</DialogDescription></DialogHeader>
      <PlanDetailsFields value={details} onChange={(next) => { setDetails(next); setAskError(''); }} />
      {askError && <p role="alert" className="text-small text-destructive-text">{askError}</p>}
      <p className="text-label">How do you want to pick venues?</p>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className="btn-brand" onClick={() => begin('random')}><Shuffle size={17} />Randomise</button>
        <button type="button" className="btn-outline" onClick={() => begin('saved')}><Bookmark size={17} />Saved venues</button>
      </div>
    </DialogContent></Dialog>

    <Dialog open={leaving} onOpenChange={setLeaving}><DialogContent centered>{editPlanId ? <>
      <DialogHeader><DialogTitle>Leave without saving?</DialogTitle>
      <DialogDescription>Your changes will be lost. The plan stays as it was.</DialogDescription></DialogHeader>
      <button className="btn-primary" onClick={() => { finished.current = true; onDirty(false); onCancel(); }}>Leave without saving</button>
      <button className="btn-outline" onClick={() => setLeaving(false)}>Keep editing</button>
    </> : <>
      <DialogHeader><DialogTitle>Leave this plan for now?</DialogTitle>
      <DialogDescription>Keep your venues to pick up later, or discard them.</DialogDescription></DialogHeader>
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
function StopRow({ stop, raw, index, total, onMove, onRemove }: { stop: DraftStop; raw?: SavedVenue; index: number; total: number; onMove: (delta: number) => void; onRemove: () => void }) {
  const controls = useDragControls();
  const reduced = useReducedMotion();
  return <Reorder.Item value={stop} dragListener={false} dragControls={controls} whileDrag={{ scale: reduced ? 1 : 1.02, zIndex: 5 }} transition={{ duration: reduced ? 0 : 0.18 }}
    className="relative grid list-none grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-border bg-card p-2">
    <StopPhoto stop={stop} raw={raw} number={index + 1} />
    <div className="min-w-0">
      <p className="truncate text-label">{stop.name}</p>
      <p className="line-clamp-2 text-small text-muted-foreground">{stop.address}</p>
    </div>
    {/* Category icon, then the grip close to the bin, on one line in the same spot on every row (founder, 7 Dec). */}
    <div className="-mr-1 flex shrink-0 items-center">
      <span className="mr-1 flex size-8 items-center justify-center rounded-full bg-muted"><CategoryIcon category={stop.category} size={16} /></span>
      <button type="button" className="btn-ghost h-11 w-8 touch-none p-0 text-muted-foreground" style={{ touchAction: 'none' }} onPointerDown={(e) => controls.start(e)}
        onKeyDown={(e) => { const delta = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (delta && index + delta >= 0 && index + delta < total) { e.preventDefault(); onMove(delta); } }}
        aria-label={`Reorder ${stop.name}, stop ${index + 1} of ${total}. Drag, or use the arrow keys.`}><GripVertical size={20} /></button>
      <button type="button" className="btn-ghost size-11 p-0 text-destructive-text" aria-label={`Remove ${stop.name} from the itinerary`} onClick={onRemove}><Trash2 size={16} /></button>
    </div>
  </Reorder.Item>;
}
