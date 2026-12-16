import { askCollection } from '../lib/askCollection';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Loader2, Plus, LocateFixed, MapPin, Navigation, RefreshCw, Search } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { SegmentedControl } from './ui/segmented-control';
import { VenueThumb } from './VenueThumb';
import { fetchPlacePhoto, searchGooglePlaces, type GooglePlaceChoice } from '../lib/apiKeys';
import { attemptIdFor, forgetAttempt } from '../lib/attemptId';
import { ProviderUnavailableError } from '../lib/providerErrors';
import { locateUser, quietLocation, type Coord } from '../lib/geolocation';
import { mapsDirectionsUrl } from '../lib/maps';
import { NATURE_KINDS, QUICK_CATEGORIES, distanceLabel, freshFirst, pickSuburb, googleNature, googlePicks, googleVenuePage, kmFrom, markSeen, planFromGoogle, planFromSaved, recentlySeen, roughOrigin, savedNature, savedPicks, toSave, type NatureKind } from '../lib/quickFind';
import { useBackToClose } from '../lib/useBackToClose';
import { VenueDetails } from './VenueDetails';
import { saveSharedVenue } from '../lib/aiSave';
import type { PlannerVenue } from '../lib/planner';
import { fetchSavedVenues, type SavedVenue } from '../lib/supabase';
import { useCachedState } from '../lib/cache';
import { QuokkaProgress } from './Quokka';
import { type Category } from '../lib/taxonomy';
import { BrandWordmark } from './BrandWordmark';
import { NotificationBell } from './NotificationBell';

/**
 * The venue cards wear the Settings card look (founder, 12 Dec); each has its own searching quokka. The coloured edges
 * (orange left side, torn line underneath) only appear once loading is done, (14 Dec).
 */
const CARD = 'relative isolate flex min-w-0 flex-col border border-border bg-card';
const cardClass = (loaded: boolean) => `${CARD} ${loaded ? 'flow-box' : 'rounded-lg'}`;

type GoogleState = { status: 'idle' | 'loading' } | { status: 'ready'; places: GooglePlaceChoice[] } | { status: 'error'; message: string };
/** Where to search from: the phone's position, or a suburb the user typed. */
type Origin = { coord: Coord; label: string; source: 'device' | 'suburb'; query?: string };

/** The last place searched from is the default next time (founder, 4 Dec). Kept on this phone only. */
type Remembered = { source: 'device'; coord?: Coord } | { source: 'suburb'; query: string; label: string; coord: Coord };
const placeKey = (userId: string | undefined) => `unsaved:quick-find:place:${userId ?? 'signed-out'}`;
function readPlace(userId: string | undefined): Remembered | null {
  try {
    const value = JSON.parse(localStorage.getItem(placeKey(userId)) ?? 'null') as Remembered | null;
    if (value?.source === 'device') {
      return Number.isFinite(value.coord?.lat) && Number.isFinite(value.coord?.lon) ? value : { source: 'device' };
    }
    if (value?.source === 'suburb' && typeof value.query === 'string' && typeof value.label === 'string'
      && Number.isFinite(value.coord?.lat) && Number.isFinite(value.coord?.lon)) return value;
  } catch { /* unreadable or unavailable storage: no default */ }
  return null;
}
const suburbKey = (userId: string | undefined) => `unsaved:quick-find:suburbs:${userId ?? 'signed-out'}`;
function readSuburb(userId: string | undefined, query: string): { coord: Coord; label: string } | null {
  try {
    const hit = (JSON.parse(localStorage.getItem(suburbKey(userId)) ?? '{}') as Record<string, { coord: Coord; label: string }>)[query];
    return hit && Number.isFinite(hit.coord?.lat) && Number.isFinite(hit.coord?.lon) && typeof hit.label === 'string' ? hit : null;
  } catch { return null; }
}
function rememberSuburb(userId: string | undefined, query: string, found: { coord: Coord; label: string }) {
  try {
    const all = JSON.parse(localStorage.getItem(suburbKey(userId)) ?? '{}') as Record<string, unknown>;
    const keys = Object.keys(all).filter((k) => k !== query).slice(-49);
    localStorage.setItem(suburbKey(userId), JSON.stringify({ ...Object.fromEntries(keys.map((k) => [k, all[k]])), [query]: { coord: found.coord, label: found.label } }));
  } catch { /* storage unavailable */ }
}
function rememberPlace(userId: string | undefined, value: Remembered) {
  try { localStorage.setItem(placeKey(userId), JSON.stringify(value)); } catch { /* storage unavailable */ }
}
type Finding = { status: 'idle' | 'finding' } | { status: 'error'; message: string };

/**
 * Staging only lets Google searches through as part of a counted test "attempt" (the AI Save allowance).
 * One Quick Find visit is one attempt, reused for its searches; a spent or expired one is replaced once.
 */
const ATTEMPT_KEY = 'quick-find';
/** Places per category search (founder, 5 Dec): Another steps through these before repeating. Same price as 5. */
const PLACES_PER_SEARCH = 20;
const SPENT = new Set(['attempt_expired', 'attempt_request_limit']);
async function googleSearch(query: string, near?: Coord, limit?: number): Promise<GooglePlaceChoice[]> {
  try {
    return await searchGooglePlaces(query, await attemptIdFor(ATTEMPT_KEY), near, limit);
  } catch (e) {
    if (!(e instanceof ProviderUnavailableError) || !SPENT.has(e.code ?? '')) throw e;
    await forgetAttempt(ATTEMPT_KEY);
    return searchGooglePlaces(query, await attemptIdFor(ATTEMPT_KEY), near, limit);
  }
}
function searchFailure(e: unknown, what: string): string {
  if (e instanceof ProviderUnavailableError && e.reason === 'testing_limit') {
    const minutes = Math.max(1, Math.ceil((e.retryAfterSeconds ?? 60) / 60));
    return `You've hit the testing limit for Google searches. Try again in ${minutes} min.`;
  }
  return `${what} is busy right now. Try again in a minute.`;
}

const tidyLocationError = (e: unknown) =>
  e instanceof Error ? e.message.replace(/ Enter a suburb or postcode instead\.?| or enter a suburb or postcode\.?/, '') : 'Could not get your location.';

/**
 * Quick Find: a page opened from the menu, with a pop-up on top first (like Create plans, founder 12 Dec).
 * In the pop-up, choose current location or a suburb and pick one category; the pop-up closes and the page
 * shows the result: the left card is the nearest place you saved, the right card the nearest new place
 * from Google. One Google search per category and place (rate-limited by resolve-place); "Another"
 * steps through what that search already returned. Change search brings the pop-up back.
 * Nature asks one more thing first (walks or parks), with a switch between the two on the page (founder, 16 Dec).
 */
export function QuickFind({ open, onClose, userId, onPlan, unreadCount, onNotifications }: {
  open: boolean;
  onClose: () => void;
  userId: string | undefined;
  onPlan: (venue: PlannerVenue) => void;
  /** Passed to the venue page so it has the same header as everywhere else. */
  unreadCount?: number;
  onNotifications?: () => void;
}) {
  // Shared with the Saved page's cache: shown at once, refreshed behind it.
  const [saved, setSaved] = useCachedState<SavedVenue[]>('venues', []);
  // Saved when Quick Find opened: a place saved from the Google card stays on that card (ticked), it doesn't vanish.
  const [savedAtOpen, setSavedAtOpen] = useState<SavedVenue[]>([]);
  // The venue page opened from a card's photo, over Quick Find: Back returns to the same suggestions.
  const [detail, setDetail] = useState<{ venue: SavedVenue; owned: boolean; shareUrl?: string; plan: () => PlannerVenue; google?: GooglePlaceChoice } | null>(null);
  const [saving, setSaving] = useState<{ key: string; state: 'saving' | 'saved' | 'error' } | null>(null);
  const [category, setCategory] = useState<Category | null>(null);
  // Nature only: which kind is shown, and whether the pop-up is on its "what kind" step.
  const [nature, setNature] = useState<NatureKind>('walks');
  const [choosingNature, setChoosingNature] = useState(false);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [finding, setFinding] = useState<Finding>({ status: 'idle' });
  const [suburb, setSuburb] = useState('');
  const [google, setGoogle] = useState<GoogleState>({ status: 'idle' });
  const [savedIndex, setSavedIndex] = useState(0);
  const [googleIndex, setGoogleIndex] = useState(0);
  // Searches already made this visit, per category and place, so going back costs nothing.
  const cache = useRef(new Map<string, GooglePlaceChoice[]>());
  // Google photos already fetched this visit (one paid lookup per place shown, never repeated).
  const photos = useRef(new Map<string, Promise<string | null>>());
  const request = useRef(0);
  const [ringOn, setRingOn] = useState(false);
  const [ringKey, setRingKey] = useState(0);
  // Places shown recently, read once per category picked, so Another keeps a steady order while browsing.
  const [seen, setSeen] = useState<Map<string, number>>(() => new Map());
  // The pop-up (where and what) over the page: open first, closed once a category is picked.
  const [asking, setAsking] = useState(true);

  useEffect(() => {
    if (!open) { setCategory(null); setGoogle({ status: 'idle' }); setDetail(null); setAsking(true); setChoosingNature(false); return; }
    const last = readPlace(userId);
    if (last?.source === 'suburb') {
      setOrigin({ coord: last.coord, label: last.label, source: 'suburb', query: last.query });
      setSuburb(last.query);
    } else if (last?.source === 'device') {
      // Speed: start from the last position at once, and refresh it quietly (the phone may have moved).
      setSuburb('');
      if (last.coord) setOrigin((current) => current?.source === 'device' ? current : { coord: last.coord!, label: 'Your current location', source: 'device' });
      void locateUser().then((coord) => {
        setOrigin((current) => current?.source === 'device' ? { ...current, coord } : current);
        rememberPlace(userId, { source: 'device', coord: roughOrigin(coord) });
      }, () => {});
    }
    let live = true;
    setSavedAtOpen(saved);
    void fetchSavedVenues().then((rows) => { if (live) { setSaved(rows); setSavedAtOpen(rows); } }, () => {});
    return () => { live = false; };
    // Only when Quick Find opens: `saved` is read once here as the starting list, not watched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, userId]);

  const locateDevice = async (): Promise<Origin | null> => {
    setFinding({ status: 'finding' });
    try {
      const coord = await locateUser();
      const next: Origin = { coord, label: 'Your current location', source: 'device' };
      setOrigin(next);
      setSuburb('');
      rememberPlace(userId, { source: 'device', coord: roughOrigin(coord) });
      setFinding({ status: 'idle' });
      return next;
    } catch (e) {
      setFinding({ status: 'error', message: `${tidyLocationError(e)} Search a suburb instead.` });
      return null;
    }
  };

  /**
   * Where a typed suburb is. Speed: each suburb is looked up once and remembered on the phone, and the lookup starts
   * while you type (after a short pause), so tapping a category usually needs only the one search.
   */
  const lookups = useRef(new Map<string, Promise<Origin | null>>());
  const lookupSuburb = (text: string): Promise<Origin | null> => {
    const key = text.toLowerCase();
    const known = lookups.current.get(key);
    if (known) return known;
    const remembered = readSuburb(userId, key);
    const job = remembered ? Promise.resolve<Origin>({ ...remembered, source: 'suburb', query: text }) : (async () => {
      // Ranked near the phone (if location is already allowed) or the last place used, so "Liverpool" finds the
      // one nearby (NSW), not the famous one (UK). A hint, not a filter: a faraway suburb typed in full still works.
      const last = readPlace(userId);
      const near = await quietLocation() ?? (origin ? roughOrigin(origin.coord) : null) ?? (last?.coord ?? null);
      const place = pickSuburb(await googleSearch(text, near ?? undefined), near);
      if (!place) return null;
      const found: Origin = { coord: { lat: place.lat, lon: place.lon }, label: place.address || place.name, source: 'suburb', query: text };
      rememberSuburb(userId, key, found);
      return found;
    })();
    lookups.current.set(key, job);
    job.catch(() => lookups.current.delete(key));
    return job;
  };
  useEffect(() => {
    const text = suburb.trim();
    if (!open || text.length < 3 || (origin?.source === 'suburb' && origin.query?.toLowerCase() === text.toLowerCase())) return;
    const timer = setTimeout(() => { void lookupSuburb(text).catch(() => {}); }, 700);
    return () => clearTimeout(timer);
  }, [suburb, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const findSuburb = async (): Promise<Origin | null> => {
    const text = suburb.trim();
    if (!text) return null;
    setFinding({ status: 'finding' });
    try {
      const next = await lookupSuburb(text);
      if (!next) { setFinding({ status: 'error', message: `Couldn't find "${text}". Try a suburb and state, like Newtown NSW.` }); return null; }
      setOrigin(next);
      setFinding({ status: 'idle' });
      rememberPlace(userId, { source: 'suburb', query: text, label: next.label, coord: next.coord });
      return next;
    } catch (e) {
      setFinding({ status: 'error', message: searchFailure(e, 'Suburb search') });
      return null;
    }
  };
  /** The typed suburb, when it is not the place already found: no need to press search first. */
  const typedSuburbPending = () => {
    const text = suburb.trim();
    return !!text && !(origin?.source === 'suburb' && origin.query?.toLowerCase() === text.toLowerCase());
  };

  const search = async (id: Category, from: Origin, kind: NatureKind) => {
    const mine = ++request.current;
    const query = id === 'outdoors' ? NATURE_KINDS.find((k) => k.id === kind)!.search : QUICK_CATEGORIES.find((c) => c.id === id)!.search;
    const key = `${query}|${from.coord.lat.toFixed(3)},${from.coord.lon.toFixed(3)}`;
    const cached = cache.current.get(key);
    if (cached) { setGoogle({ status: 'ready', places: cached }); return; }
    setGoogle({ status: 'loading' });
    try {
      const places = await googleSearch(query, roughOrigin(from.coord), PLACES_PER_SEARCH);
      if (mine !== request.current) return;
      cache.current.set(key, places);
      setGoogle({ status: 'ready', places });
    } catch (e) {
      if (mine !== request.current) return;
      setGoogle({ status: 'error', message: searchFailure(e, 'Google search') });
    }
  };

  const saveNew = async (place: GooglePlaceChoice, id: Category) => {
    const key = `${place.name}|${place.address}`;
    setSaving({ key, state: 'saving' });
    try {
      const { venue, link } = toSave(place, id);
      const row = await saveSharedVenue(venue, link);
      setSaved((rows) => rows.some((r) => r.id === row.id) ? rows : [...rows, row]);
      setSaving({ key, state: 'saved' });
      askCollection(row);
    } catch {
      setSaving({ key, state: 'error' });
    }
  };

  const openSaved = (venue: SavedVenue) => setDetail({ venue, owned: venue.user_id === userId, plan: () => planFromSaved(venue) });
  const openGoogle = async (place: GooglePlaceChoice, id: Category) => {
    const photo = place.venueToken ? await (photos.current.get(place.venueToken) ?? Promise.resolve(null)).catch(() => null) : null;
    const { venue, shareUrl } = googleVenuePage(place, id, photo);
    setDetail({ venue, owned: false, shareUrl, plan: () => planFromGoogle(place, id), google: place });
  };

  const pick = async (id: Category, kind: NatureKind = nature) => {
    let from = origin;
    const mine = ++request.current;
    setSeen(recentlySeen(userId));
    setCategory(id);
    setNature(kind);
    setChoosingNature(false);
    setAsking(false);
    setSavedIndex(0);
    setGoogleIndex(0);
    // Speed: the results screen opens straight away; the suburb (if typed) is found while the ring runs.
    if (typedSuburbPending()) {
      setGoogle({ status: 'loading' });
      from = await findSuburb();
      if (mine !== request.current) return;
      if (!from) { setCategory(null); setAsking(true); return; }
    }
    if (!from) {
      setGoogle({ status: 'loading' });
      from = await locateDevice();
      if (mine !== request.current) return;
      if (!from) { setGoogle({ status: 'error', message: 'Choose a suburb or turn on location to find new places near you.' }); return; }
    }
    await search(id, from, kind);
  };

  const coord = origin?.coord ?? null;
  const kind = category === 'outdoors' ? NATURE_KINDS.find((k) => k.id === nature)! : null;
  // Nature keeps its clear matches ahead of the rest, so the rotation runs within each group.
  const rotate = <T extends { name: string; address: string }>(groups: T[][]) => groups.flatMap((group) => freshFirst(group, seen));
  const savedAll = category ? savedPicks(saved, category, coord) : [];
  const savedList = rotate(kind ? savedNature(savedAll, kind.id) : [savedAll]);
  const googleAll = google.status === 'ready' ? googlePicks(google.places, savedAtOpen, coord, kind?.id === 'walks' ? 'google' : 'nearest') : [];
  const googleList = rotate(kind ? googleNature(googleAll, kind.id) : [googleAll]);
  const mySpot = savedList.length ? savedList[savedIndex % savedList.length] : null;
  const newSpot = googleList.length ? googleList[googleIndex % googleList.length] : null;
  const label = QUICK_CATEGORIES.find((c) => c.id === category);
  const myKey = mySpot && `${mySpot.name}|${mySpot.address}`;
  const newKey = newSpot && `${newSpot.name}|${newSpot.address}`;
  // Counted as shown only once the search has settled (not the brief pick before the location is known).
  const settled = google.status === 'ready' || google.status === 'error';
  useEffect(() => { if (mySpot && settled) markSeen(userId, mySpot); }, [myKey, settled]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (newSpot) markSeen(userId, newSpot); }, [newKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Speed: the next place's photo is fetched in the background, so Another shows it at once.
  useEffect(() => {
    const next = googleList.length > 1 ? googleList[(googleIndex + 1) % googleList.length] : null;
    if (next?.venueToken && !photos.current.has(next.venueToken)) photos.current.set(next.venueToken, fetchPlacePhoto(next.venueToken));
  }, [newKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // The phone's Back closes the venue page first, then Quick Find.
  useBackToClose(open, onClose);
  // The quokka searches above a filling bar while Quick Find is busy: finding where you are (your
  // location or a suburb) or searching Google. It starts with each wait and finishes its lap when that is done.
  const busy = google.status === 'loading' || finding.status === 'finding';
  useEffect(() => { if (busy) { setRingOn(true); setRingKey((k) => k + 1); } }, [busy]);
  // Back closes the pop-up brought back by Change search (returning to the results), then the page. On the first visit's
  // nature step it goes back to the categories.
  useBackToClose(open && asking && (!!category || choosingNature), () => { setChoosingNature(false); if (category) setAsking(false); });
  useBackToClose(!!detail, () => setDetail(null));
  const CatIcon = kind?.Icon ?? label?.Icon ?? MapPin;

  // Both cards show their place together, once the Google search is done and the bar has filled (founder, 14 Dec).
  const loaded = settled && !ringOn;
  const ring = (flip = false) => ringOn && <QuokkaProgress key={ringKey} value={busy ? 0.6 : 1} done={!busy} label="Quick Find progress" onFilled={() => setRingOn(false)} flip={flip} className="p-3" />;

  if (!open) return null;
  return (
    <>
    {/* The page. It is not a pop-up, so the menu wheel works on it as on any page. */}
    <section aria-label="Quick Find" hidden={!!detail} className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-background text-foreground">
      <div className="venue-room mx-auto w-full max-w-2xl px-4 pb-[calc(13rem+env(safe-area-inset-bottom,0px))] pt-[calc(env(safe-area-inset-top,0px)+6px)] sm:px-6">
        {/* The bell sits in the corner, level with this row; the row leaves it room. */}
        <header className="flex min-h-16 items-center gap-2 pr-14">
          <button type="button" onClick={onClose} className="reference-bell shrink-0 rounded-full border border-border bg-card" aria-label="Close Quick Find">
            <ChevronLeft size={24} />
          </button>
          <BrandWordmark className="block w-[clamp(120px,38vw,170px)] min-w-0" />
          <span className="flex-1" />
          {onNotifications && <NotificationBell unreadCount={unreadCount} onClick={onNotifications} />}
        </header>

        <h1 className="page-title mt-3 flex items-center gap-2 text-title">
          {label ? <><span className="reference-stroke">{label.label} near you</span><CatIcon size={26} className="shrink-0 text-info" aria-hidden /></> : <span className="reference-stroke">Quick Find</span>}
        </h1>
        {category ? (
          <>
            <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              {origin
                ? <p className="flex min-w-0 items-center gap-2 text-small text-muted-foreground"><MapPin size={14} aria-hidden className="shrink-0" /><span className="truncate">Near {origin.label}</span></p>
                : finding.status === 'error' ? <p role="status" className="min-w-0 text-small text-muted-foreground">{finding.message} Showing your saved spots without distances.</p> : <span />}
              <button type="button" className="btn-add h-9 px-3 text-sm font-medium" onClick={() => setAsking(true)}>
                <Search size={16} aria-hidden />Change search
              </button>
            </div>
            {kind && <SegmentedControl ariaLabel="Kind of nature" tone="brand" value={nature}
              onChange={(next) => { if (next !== nature) void pick('outdoors', next); }}
              options={NATURE_KINDS.map((k) => ({ value: k.id, label: k.label }))}
              className="mt-4 grid w-full grid-cols-2 [&>button]:min-h-11 [&>button]:min-w-0 [&>button]:whitespace-normal [&>button]:px-1" />}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <section aria-label="From your saved places" className={cardClass(loaded)}>
                <SideLabel text="Your saved venues" />
                {!asking && ring()}
                {!loaded ? (
                  <p role="status" className="px-3 pb-4 text-center text-small text-muted-foreground">Looking through your saves…</p>
                ) : mySpot ? (
                  <PlaceCard
                    name={mySpot.name} address={mySpot.address} distance={distanceLabel(kmFrom(coord, mySpot))}
                    image={<VenueThumb venueId={mySpot.id} type={mySpot.type} photoUrl={mySpot.photo_url} checked={!!mySpot.photo_checked_at}
                      canFetch={mySpot.user_id === userId} className="size-full rounded-none" />}
                    fallback={<CatIcon size={36} className="text-info" aria-hidden />}
                    onOpen={() => openSaved(mySpot)}
                    more={savedList.length > 1 ? () => setSavedIndex((i) => i + 1) : undefined}
                    extra={<button type="button" className="btn-outline btn-sm w-full" onClick={() => onPlan(planFromSaved(mySpot))}>Plan it <ArrowRight size={15} aria-hidden /></button>}
                  />
                ) : <Empty text={kind ? `No saved ${kind.empty} yet. Tap + on a place you like to save it.` : `No saved ${label!.label.toLowerCase()} spots yet.`} />}
              </section>

              <section aria-label="New from Google" className={cardClass(loaded)}>
                <SideLabel text="The Unsaved" />
                {!asking && ring(true)}
                {!loaded ? (
                  <p role="status" className="px-3 pb-4 text-center text-small text-muted-foreground">Looking nearby…</p>
                ) : google.status === 'error' ? (
                  <div className="p-3">
                    <p role="alert" className="text-small text-muted-foreground">{google.message}</p>
                    <button type="button" className="btn-outline btn-sm mt-2 w-full" onClick={() => void pick(category)}><RefreshCw size={15} aria-hidden />Try again</button>
                  </div>
                ) : newSpot ? (
                  <PlaceCard
                    action={<SaveButton name={newSpot.name} state={saving?.key === `${newSpot.name}|${newSpot.address}` ? saving.state : null}
                      onSave={() => void saveNew(newSpot, category)} />}
                    name={newSpot.name} address={newSpot.address} distance={distanceLabel(kmFrom(coord, newSpot))}
                    extra={<button type="button" className="btn-outline btn-sm w-full" onClick={() => onPlan(planFromGoogle(newSpot, category))}>Plan it <ArrowRight size={15} aria-hidden /></button>}
                    image={newSpot.venueToken ? <GooglePhoto key={newSpot.venueToken} token={newSpot.venueToken} cache={photos.current} /> : undefined}
                    fallback={<CatIcon size={36} className="text-info" aria-hidden />}
                    onOpen={() => void openGoogle(newSpot, category)}
                    more={googleList.length > 1 ? () => setGoogleIndex((i) => i + 1) : undefined}
                  />
                ) : <Empty text="Nothing new found nearby." />}
              </section>
            </div>
          </>
        ) : <p className="mt-2 text-small text-muted-foreground">Where are you, and what are you after?</p>}
      </div>
    </section>

    {/* The pop-up: where and what. Closing it before a category is picked leaves Quick Find (like Create plans). */}
    <Dialog open={asking && !detail} onOpenChange={(value) => { if (!value) { setChoosingNature(false); if (category) setAsking(false); else onClose(); } }}>
      <DialogContent className="isolate sm:max-w-2xl" data-back="page">
        {choosingNature ? (
        <div className="min-w-0">
          <button type="button" className="btn-ghost btn-sm -ml-2 mb-2" onClick={() => setChoosingNature(false)}><ChevronLeft size={16} aria-hidden />Back</button>
          <DialogHeader>
            <DialogTitle className="page-title text-title"><span className="reference-stroke">What kind of nature?</span></DialogTitle>
            <DialogDescription className="truncate text-small text-muted-foreground">
              Near {typedSuburbPending() ? suburb.trim() : origin?.label ?? 'you'}
            </DialogDescription>
          </DialogHeader>
          <div className="mt-5 grid gap-3">
            {NATURE_KINDS.map((k) => (
              <button key={k.id} type="button" onClick={() => void pick('outdoors', k.id)}
                className="grid min-h-[88px] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-border bg-card p-4 text-left shadow-1 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <k.Icon size={24} className="text-info" aria-hidden />
                <span className="min-w-0"><span className="block text-subheading">{k.label}</span><span className="block text-small text-muted-foreground">{k.hint}</span></span>
                <ChevronRight size={18} className="text-muted-foreground" aria-hidden />
              </button>
            ))}
          </div>
          {asking && ring()}
        </div>
        ) : (
        <div className="min-w-0">
        <DialogHeader>
          <DialogTitle className="page-title text-title"><span className="reference-stroke">Quick Find</span></DialogTitle>
          <DialogDescription className="text-small text-muted-foreground">Where are you, and what are you after?</DialogDescription>
        </DialogHeader>
        <section aria-label="Search near" className="mt-5 space-y-3">
          <p className="flex min-w-0 items-center gap-2 text-label">
            <MapPin size={16} aria-hidden className="shrink-0 text-primary-text" />
            <span className="min-w-0 truncate">{origin ? `Near ${origin.label}` : 'Near you'}</span>
          </p>
          <form className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2" onSubmit={(e) => { e.preventDefault(); void findSuburb(); }}>
            <label htmlFor="quick-find-suburb" className="sr-only">Suburb or postcode</label>
            <Input id="quick-find-suburb" value={suburb} onChange={(e) => setSuburb(e.target.value)} placeholder="Search a suburb or postcode"
              maxLength={100} autoComplete="off" enterKeyHint="search" />
            <button type="submit" className="btn-outline min-w-11 shrink-0 px-3" disabled={!suburb.trim() || finding.status === 'finding'} aria-label="Search suburb">
              <Search size={17} aria-hidden />
            </button>
            <button type="button" className={`btn-outline min-w-11 shrink-0 px-3 ${origin?.source === 'device' ? 'border-primary bg-primary-soft text-primary-text' : ''}`}
              aria-label="Use my current location" title="Use my current location" aria-pressed={origin?.source === 'device'}
              disabled={finding.status === 'finding'} onClick={() => void locateDevice()}>
              <LocateFixed size={17} aria-hidden />
            </button>
          </form>
          {finding.status !== 'finding' && typedSuburbPending() && <p className="text-small text-muted-foreground">Tap a category to search near “{suburb.trim()}”.</p>}
          {asking && ring()}
          {finding.status === 'finding' && <p role="status" className="text-small text-muted-foreground">Finding where that is…</p>}
          {finding.status === 'error' && <p role="alert" className="text-small text-destructive-text">{finding.message}</p>}
        </section>
        <div className="mt-5 grid grid-cols-4 gap-2">
          {QUICK_CATEGORIES.map((c) => (
            <button key={c.id} type="button" onClick={() => { if (c.id === 'outdoors') setChoosingNature(true); else void pick(c.id); }} disabled={finding.status === 'finding'} aria-pressed={c.id === category}
              className="flex min-h-[88px] min-w-0 flex-col items-center justify-center gap-2 rounded-lg border border-border bg-card px-0.5 py-3 shadow-1 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60">
              <c.Icon size={23} className="text-info" aria-hidden />
              <span className="text-small font-semibold">{c.label}</span>
            </button>
          ))}
        </div>
        </div>
        )}
      </DialogContent>
    </Dialog>
    {detail && <VenueDetails venue={detail.venue} owned={detail.owned} shareUrl={detail.shareUrl} checkAddress={detail.owned}
      unreadCount={unreadCount} onNotifications={onNotifications}
      onClose={() => setDetail(null)}
      onPlan={() => { const venue = detail.plan(); setDetail(null); onPlan(venue); }}
      onSaved={(updated) => { setDetail((d) => d && { ...d, venue: updated }); setSaved((rows) => rows.map((r) => r.id === updated.id ? updated : r)); }}
      onCopied={(row) => {
        setSaved((rows) => rows.some((r) => r.id === row.id) ? rows : [...rows, row]);
        if (detail.google) setSaving({ key: `${detail.google.name}|${detail.google.address}`, state: 'saved' });
      }}
      related={saved} onOpenVenue={(v) => openSaved(v)} />}
    </>
  );
}

/** The Google place's photo, fetched only when its card is shown. The category icon stays underneath if there is none. */
function GooglePhoto({ token, cache }: { token: string; cache: Map<string, Promise<string | null>> }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (!cache.has(token)) cache.set(token, fetchPlacePhoto(token));
    void cache.get(token)!.then((found) => { if (live) setUrl(found); });
    return () => { live = false; };
  }, [token, cache]);
  if (!url) return null;
  return <img src={url} alt="" referrerPolicy="no-referrer" className="size-full object-cover" onError={() => setUrl(null)} />;
}

/** The orange + beside a new place's name: saves it to your venues. Ticks once saved. */
function SaveButton({ name, state, onSave }: { name: string; state: 'saving' | 'saved' | 'error' | null; onSave: () => void }) {
  if (state === 'saved') {
    return <span role="status" aria-label={`${name} saved`} className="flex size-9 shrink-0 items-center justify-center rounded-full bg-success-soft text-success"><Check size={18} aria-hidden /></span>;
  }
  return (
    <button type="button" onClick={onSave} disabled={state === 'saving'} aria-label={state === 'error' ? `Couldn't save ${name}. Try again` : `Save ${name}`}
      className="-my-1 flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60">
      <span className="flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-1">
        {state === 'saving' ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Plus size={20} aria-hidden />}
      </span>
    </button>
  );
}

function SideLabel({ text }: { text: string }) {
  return <p className="border-b border-border px-3 py-2 text-caption text-accent-highlight">{text}</p>;
}

function Empty({ text }: { text: string }) {
  return <p className="p-3 text-small text-muted-foreground">{text}</p>;
}

function PlaceCard({ name, address, distance, image, fallback, more, extra, action, onOpen }: {
  name: string; address: string; distance: string | null; image?: React.ReactNode; fallback: React.ReactNode; action?: React.ReactNode;
  /** Tapping the photo opens the venue page. */
  onOpen?: () => void;
  more?: () => void; extra?: React.ReactNode;
}) {
  const directions = mapsDirectionsUrl([`${name}, ${address}`]);
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <button type="button" onClick={onOpen} disabled={!onOpen} aria-label={`Open ${name}`}
        className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        {fallback}
        {image && <span className="absolute inset-0">{image}</span>}
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-1 p-3">
        <div className="flow-root">
          {action && <span className="float-right -mr-1 ml-1">{action}</span>}
          <h3 lang="en" className="text-subheading hyphens-auto break-words">{name}</h3>
        </div>
        {distance && <p className="text-label tabular-nums text-primary-text">{distance} away</p>}
        <p className="line-clamp-2 text-small text-muted-foreground">{address}</p>
        <div className="mt-auto flex flex-col gap-2 pt-2">
          {extra}
          {directions && <a className="btn-outline btn-sm w-full" href={directions} target="_blank" rel="noreferrer"><Navigation size={15} aria-hidden />Directions</a>}
          {more && <button type="button" className="btn-ghost btn-sm w-full" onClick={more}><RefreshCw size={15} aria-hidden />Another</button>}
        </div>
      </div>
    </div>
  );
}
