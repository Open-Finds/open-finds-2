import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, ChevronRight, Loader2, Plus, LocateFixed, MapPin, Navigation, RefreshCw, Search } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './ui/sheet';
import { Input } from './ui/input';
import { VenueThumb } from './VenueThumb';
import { fetchPlacePhoto, searchGooglePlaces, type GooglePlaceChoice } from '../lib/apiKeys';
import { attemptIdFor, forgetAttempt } from '../lib/attemptId';
import { ProviderUnavailableError } from '../lib/providerErrors';
import { locateUser, quietLocation, type Coord } from '../lib/geolocation';
import { mapsDirectionsUrl } from '../lib/maps';
import { QUICK_CATEGORIES, distanceLabel, freshFirst, nearbySaves, pickSuburb, shortPlace, googlePicks, googleVenuePage, kmFrom, markSeen, planFromGoogle, planFromSaved, recentlySeen, roughOrigin, savedPicks, toSave } from '../lib/quickFind';
import { useBackToClose } from '../lib/useBackToClose';
import { VenueDetails } from './VenueDetails';
import { saveSharedVenue } from '../lib/aiSave';
import type { PlannerVenue } from '../lib/planner';
import { fetchSavedVenues, type SavedVenue } from '../lib/supabase';
import { useSwipeDown } from '../lib/useSwipeDown';
import { useCachedState } from '../lib/cache';
import { ProgressBorder } from './ProgressBorder';
import { categoryOf, type Category } from '../lib/taxonomy';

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
 * Quick Find: an overlay opened from the middle of the bottom menu. Choose current location or a suburb,
 * pick one category; the left card is the nearest place you saved, the right card the nearest new place
 * from Google. One Google search per category and place (rate-limited by resolve-place); "Another"
 * steps through what that search already returned.
 */
export function QuickFind({ open, onClose, userId, onPlan, unreadCount, onNotifications, onSettings, onSeeSaved }: {
  open: boolean;
  onClose: () => void;
  userId: string | undefined;
  onPlan: (venue: PlannerVenue) => void;
  /** Passed to the venue page so it has the same header as everywhere else. */
  unreadCount?: number;
  onNotifications?: () => void;
  onSettings?: () => void;
  /** See more: your saved venues, searching for the place chosen here (empty for current location). */
  onSeeSaved?: (search: string) => void;
}) {
  // Shared with the Saved page's cache: shown at once, refreshed behind it.
  const [saved, setSaved] = useCachedState<SavedVenue[]>('venues', []);
  // Saved when Quick Find opened: a place saved from the Google card stays on that card (ticked), it doesn't vanish.
  const [savedAtOpen, setSavedAtOpen] = useState<SavedVenue[]>([]);
  // The venue page opened from a card's photo, over Quick Find: Back returns to the same suggestions.
  const [detail, setDetail] = useState<{ venue: SavedVenue; owned: boolean; shareUrl?: string; plan: () => PlannerVenue; google?: GooglePlaceChoice } | null>(null);
  const [saving, setSaving] = useState<{ key: string; state: 'saving' | 'saved' | 'error' } | null>(null);
  const [category, setCategory] = useState<Category | null>(null);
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
  const swipe = useSwipeDown(onClose);
  // Places shown recently, read once per category picked, so Another keeps a steady order while browsing.
  const [seen, setSeen] = useState<Map<string, number>>(() => new Map());

  useEffect(() => {
    if (!open) { setCategory(null); setGoogle({ status: 'idle' }); setDetail(null); return; }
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

  const search = async (id: Category, from: Origin) => {
    const mine = ++request.current;
    const key = `${id}|${from.coord.lat.toFixed(3)},${from.coord.lon.toFixed(3)}`;
    const cached = cache.current.get(key);
    if (cached) { setGoogle({ status: 'ready', places: cached }); return; }
    setGoogle({ status: 'loading' });
    try {
      const places = await googleSearch(QUICK_CATEGORIES.find((c) => c.id === id)!.search, roughOrigin(from.coord), PLACES_PER_SEARCH);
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

  const pick = async (id: Category) => {
    let from = origin;
    const mine = ++request.current;
    setSeen(recentlySeen(userId));
    setCategory(id);
    setSavedIndex(0);
    setGoogleIndex(0);
    // Speed: the results screen opens straight away; the suburb (if typed) is found while the ring runs.
    if (typedSuburbPending()) {
      setGoogle({ status: 'loading' });
      from = await findSuburb();
      if (mine !== request.current) return;
      if (!from) { setCategory(null); return; }
    }
    if (!from) {
      setGoogle({ status: 'loading' });
      from = await locateDevice();
      if (mine !== request.current) return;
      if (!from) { setGoogle({ status: 'error', message: 'Choose a suburb or turn on location to find new places near you.' }); return; }
    }
    await search(id, from);
  };

  const coord = origin?.coord ?? null;
  const nearby = nearbySaves(saved, coord);
  const savedList = category ? freshFirst(savedPicks(saved, category, coord), seen) : [];
  const googleList = google.status === 'ready' ? freshFirst(googlePicks(google.places, savedAtOpen, coord), seen) : [];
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
  // The Quick Save loading ring runs round the whole overlay while Quick Find is busy: finding where you are (your
  // location or a suburb) or searching Google. It starts with each wait and finishes its lap when that is done.
  const busy = google.status === 'loading' || finding.status === 'finding';
  useEffect(() => { if (busy) { setRingOn(true); setRingKey((k) => k + 1); } }, [busy]);
  useBackToClose(!!detail, () => setDetail(null));
  const CatIcon = label?.Icon ?? MapPin;

  return (
    <>
    {/* While a venue page is open, Quick Find steps aside (its suggestions stay in this component) so the venue page is
        the same full page as everywhere else and scrolls normally; Back brings Quick Find straight back. */}
    <Sheet open={open && !detail} onOpenChange={(value) => !value && onClose()}>
      <SheetContent side="bottom" closeButton={false} style={swipe.style} className="pt-2 lg:mx-auto lg:max-w-2xl">
        {ringOn && <ProgressBorder key={ringKey} value={busy ? 0.6 : 1} done={!busy} label="Quick Find progress" onFilled={() => setRingOn(false)} />}
        <div {...swipe.handlers} data-testid="quick-find-grab" className="-mx-5 -mt-2 cursor-grab select-none px-5 pt-2 active:cursor-grabbing">
        <div className="flex flex-col items-center gap-1 pb-3" aria-hidden>
          <span className="h-1.5 w-12 rounded-full bg-border" />
          <span className="flex items-center gap-1 text-caption text-muted-foreground"><ChevronDown size={14} />Slide down to close</span>
        </div>
        <SheetHeader className="pr-0 text-left">
          {category ? (
            <button type="button" className="btn-ghost btn-sm -ml-2 w-fit" onClick={() => { request.current++; setCategory(null); }}>
              <ArrowLeft size={16} aria-hidden />Categories
            </button>
          ) : null}
          <SheetTitle className="page-title flex items-center gap-2 text-title">{label ? <><CatIcon size={26} className="shrink-0 text-info" aria-hidden /><span className="reference-stroke">{label.label} near you</span></> : <span className="reference-stroke">Quick Find</span>}</SheetTitle>
          <SheetDescription className="text-small text-muted-foreground">
            {category ? 'One of yours, one new. Tap Another to see the next one.' : 'Where are you, and what are you after?'}
          </SheetDescription>
        </SheetHeader>
        </div>

        {!category ? (
          <>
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
              {finding.status === 'finding' && <p role="status" className="text-small text-muted-foreground">Finding where that is…</p>}
              {finding.status === 'error' && <p role="alert" className="text-small text-destructive-text">{finding.message}</p>}
            </section>
            <div className="mt-5 grid grid-cols-4 gap-2">
              {QUICK_CATEGORIES.map((c) => (
                <button key={c.id} type="button" onClick={() => void pick(c.id)} disabled={finding.status === 'finding'}
                  className="flex min-h-[88px] min-w-0 flex-col items-center justify-center gap-2 rounded-lg border border-border bg-card px-0.5 py-3 shadow-1 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60">
                  <c.Icon size={23} className="text-info" aria-hidden />
                  <span className="text-small font-semibold">{c.label}</span>
                </button>
              ))}
            </div>
            {nearby.length > 0 && (
              <section aria-labelledby="quick-find-nearby" className="mt-6">
                <div className="flex items-center justify-between gap-2">
                  <h3 id="quick-find-nearby" className="min-w-0 text-subheading">
                    {!origin ? 'Your latest saved venues' : origin.source === 'device' ? 'Your saved venues near you' : `Your saved venues near ${shortPlace(origin.label)}`}
                  </h3>
                  {onSeeSaved && (
                    <button type="button" className="btn-ghost btn-sm -mr-2 shrink-0 text-info" onClick={() => onSeeSaved(origin?.source === 'suburb' ? origin.query ?? '' : '')}>
                      See more <ChevronRight size={15} aria-hidden />
                    </button>
                  )}
                </div>
                <ul className="-mx-5 mt-3 flex snap-x gap-3 overflow-x-auto px-5 pb-2">
                  {nearby.map((v) => {
                    const CatIcon2 = QUICK_CATEGORIES.find((c) => c.id === categoryOf(v))?.Icon ?? MapPin;
                    const km = distanceLabel(kmFrom(coord, v));
                    return (
                      <li key={v.id} className="flex w-36 shrink-0 snap-start">
                        <button type="button" onClick={() => openSaved(v)} aria-label={`Open ${v.name}`}
                          className="flex h-full w-full flex-col overflow-hidden rounded-lg border border-border bg-card text-left shadow-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          <span className="relative flex aspect-[4/3] items-center justify-center bg-muted">
                            <CatIcon2 size={26} className="text-info" aria-hidden />
                            <span className="absolute inset-0"><VenueThumb venueId={v.id} type={v.type} photoUrl={v.photo_url} checked={!!v.photo_checked_at}
                              canFetch={v.user_id === userId} className="size-full rounded-none" /></span>
                          </span>
                          <span className="flex min-w-0 flex-col gap-0.5 p-2">
                            {/* Always two lines tall, so every card is the same size (founder, 5 Dec). */}
                            <span className="line-clamp-2 min-h-[2.5rem] text-small font-semibold">{v.name}</span>
                            {km && <span className="text-small font-semibold tabular-nums text-primary-text">{km} away</span>}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </>
        ) : (
          <>
            {origin
              ? <p className="mt-3 flex min-w-0 items-center gap-2 text-small text-muted-foreground"><MapPin size={14} aria-hidden className="shrink-0" /><span className="truncate">Near {origin.label}</span></p>
              : finding.status === 'error' && <p role="status" className="mt-3 text-small text-muted-foreground">{finding.message} Showing your saved spots without distances.</p>}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <section aria-label="From your saved places" className="flex min-w-0 flex-col rounded-lg border border-border bg-card shadow-1">
                <SideLabel text="Your saved venues" />
                {mySpot ? (
                  <PlaceCard
                    name={mySpot.name} address={mySpot.address} distance={distanceLabel(kmFrom(coord, mySpot))}
                    image={<VenueThumb venueId={mySpot.id} type={mySpot.type} photoUrl={mySpot.photo_url} checked={!!mySpot.photo_checked_at}
                      canFetch={mySpot.user_id === userId} className="size-full rounded-none" />}
                    fallback={<CatIcon size={36} className="text-info" aria-hidden />}
                    onOpen={() => openSaved(mySpot)}
                    more={savedList.length > 1 ? () => setSavedIndex((i) => i + 1) : undefined}
                    extra={<button type="button" className="btn-outline btn-sm w-full" onClick={() => onPlan(planFromSaved(mySpot))}>Plan it <ArrowRight size={15} aria-hidden /></button>}
                  />
                ) : <Empty text={`No saved ${label!.label.toLowerCase()} spots yet.`} />}
              </section>

              <section aria-label="New from Google" className="flex min-w-0 flex-col rounded-lg border border-border bg-card shadow-1">
                <SideLabel text="The Unsaved" />
                {google.status === 'loading' || google.status === 'idle' ? (
                  <p role="status" className="p-3 text-small text-muted-foreground">Looking nearby…</p>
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
        )}
      </SheetContent>
    </Sheet>
    {detail && <VenueDetails venue={detail.venue} owned={detail.owned} shareUrl={detail.shareUrl} checkAddress={detail.owned}
      unreadCount={unreadCount} onNotifications={onNotifications} onSettings={onSettings}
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
  return <p className="border-b border-border px-3 py-2 text-caption text-muted-foreground">{text}</p>;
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
