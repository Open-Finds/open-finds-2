import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { BookOpen, Bookmark, ChevronDown, ChevronRight, LocateFixed, MapPin, RefreshCw, Search, Tag, Undo2, Users, X } from 'lucide-react';
import { Input } from './ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { SegmentedControl } from './ui/segmented-control';
import { Skeleton } from './ui/skeleton';
import { PhotoCredit } from './PhotoCredit';
import { ReachDialog } from './ReachDialog';
import { SwipeCard, type SwipeCardHandle } from './SwipeCard';
import { PhotoLimitError, SearchLimitError, discoverPlaces, fetchQuickFindPhoto, searchGooglePlaces, type GooglePlaceChoice, type PlacePhoto } from '../lib/apiKeys';
import { inAttempt as inOneAttempt } from '../lib/inAttempt';
import { ProviderUnavailableError } from '../lib/providerErrors';
import { locateUser, quietLocation, type Coord } from '../lib/geolocation';
import {
  cardOf, DECK_MAX_AGE_MS, FEW_SAVES, FAR_KM, NATURE_KINDS, QUICK_CATEGORIES, REACH_MODES, cardCategory, deckCards, deckKey, distanceLabel, googleVenuePage, kmFrom, madeBySave,
  markSeen, pickSuburb, placeKey, reachFor, reachKm, reachLabel, reachMinutes, readReach, rememberReach, widen, planFromGoogle, planFromSaved, recentlySeen, restamp, roughOrigin, shortPlace, toSave, viewSearch, viewTitle,
  readPlace, readView, rememberPlace, rememberView,
  type Decision, type Deck, type NatureKind, type QuickCard, type QuickView, type Reach,
} from '../lib/quickFind';
import { useBackToClose } from '../lib/useBackToClose';
import { useStartOver } from '../lib/useStartOver';
import { VenueDetails } from './VenueDetails';
import { saveSharedVenue, sharedPageLink } from '../lib/aiSave';
import { asVenue } from '../lib/alsoLike';
import type { PlannerVenue } from '../lib/planner';
import { copyVenueToLibrary, deleteSavedVenue, fetchSavedVenues, fetchSuggestedVenues, type SavedVenue } from '../lib/supabase';
import { useCachedState } from '../lib/cache';
import { categoryOf, tagLabel, tagSuggestions, type Category } from '../lib/taxonomy';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { suburbOf } from '../lib/venuePage';
import { NotificationBell } from './NotificationBell';

/** Where to search from: the phone's position, or a suburb the user typed. */
type Origin = { coord: Coord; label: string; source: 'device' | 'suburb'; query?: string };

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
type Finding = { status: 'idle' | 'finding' } | { status: 'error'; message: string };
type Detail = { venue: SavedVenue; owned: boolean; plan: () => PlannerVenue; card?: { place: QuickCard; deck: string; category: Category; credit: PlacePhoto['credit'] } };
type SaveResult = { row: SavedVenue; made: boolean };
/** Opening on "my location" waits this long for the phone before starting from where it was last time. */
const LOCATE_WAIT_MS = 800;
/** The free cards get this long before Google is asked as well. */
const FREE_WAIT_MS = 1500;
/** Further than this from where the cards were searched, a late position is worth a new search. */
const MOVED_KM = 2;

/** The set that holds only the place Home's tile showed, so it can be swiped before the others have arrived. */
const LEAD = 'lead';

const inAttempt = <T,>(ask: (attempt: string) => Promise<T>) => inOneAttempt('quick-find', ask);
const googleSearch = (query: string, near?: Coord, limit?: number): Promise<GooglePlaceChoice[]> =>
  inAttempt((attempt) => searchGooglePlaces(query, attempt, near, limit));
/** Places other people have saved near here. Free, and only an extra: slow or failing, the cards go on without them. */
const sharedNear = (view: QuickView, near: Coord): Promise<SavedVenue[]> => view.kind !== 'category' ? Promise.resolve([]) : Promise.race([
  fetchSuggestedVenues(near, view.id).then((rows) => rows.map(asVenue)).catch(() => []),
  new Promise<SavedVenue[]>((r) => { setTimeout(() => r([]), 4000); }),
]);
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
 * Quick Find: discover a new place nearby and save it (founder, 24 Dec 2026). One card at a time from Google: right or
 * Save keeps it, left or Skip passes, Undo goes back one. Mixed in are places other people have saved (On The Unsaved) and
 * the user's own saves (From Saved: right opens its page). Swiping is unlimited; searches are limited each day by the server. The search bar and the categories never leave the screen.
 * It is not a planning tool: Add to plan is on the venue page that a card opens.
 *
 * One Google search per category (or tag, or name) and area, asked only after a choice is tapped. Each set of cards is
 * kept, so going back to one finds the same card and costs nothing. No AI is used.
 *
 * It is the first side of Discover (founder, 27 Dec 2026), so it is on screen before anyone has asked for anything. It then
 * starts on the free cards, and asks Google at the first swipe or choice, or at once when there are none.
 */
export function QuickFind({ open, first, keep = false, startOver = 0, head, userId, unlimited = false, onPlan, unreadCount, onNotifications }: {
  open: boolean;
  /** The place to open on, before the usual cards: what Home's tile showed. It needs a position. */
  first?: SavedVenue | null;
  /** Back from Friends beside it: the same card, its Undo and what was saved are still there. */
  keep?: boolean;
  /** Rises when Quick Find is tapped in the menu while already here: back to the cards. */
  startOver?: number;
  /** The words at the top of Discover. */
  head?: React.ReactNode;
  userId: string | undefined;
  /** An admin: no daily limit on searches, so none is shown. The server decides it for itself. */
  unlimited?: boolean;
  onPlan: (venue: PlannerVenue) => void;
  /** Passed to the venue page so it has the same header as everywhere else. */
  unreadCount?: number;
  onNotifications?: () => void;
}) {
  // Shared with the Saved page's cache: shown at once, refreshed behind it.
  const [saved, setSaved] = useCachedState<SavedVenue[]>('venues', []);
  // Saved when Quick Find opened: these are never offered as new. Saves made here are handled by the cards themselves.
  const [savedAtOpen, setSavedAtOpen] = useState<SavedVenue[]>([]);
  // Ids of every save, once really fetched: Undo deletes only a save that is certain to be its own.
  const known = useRef<Set<string> | null>(null);
  const [visitSaves, setVisitSaves] = useState<SavedVenue[]>([]);
  const [view, setView] = useState<QuickView>(() => readView(userId));
  const [lead, setLead] = useState<QuickCard | null>(null);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [finding, setFinding] = useState<Finding>({ status: 'finding' });
  const [text, setText] = useState('');
  const [searching, setSearching] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [reachOpen, setReachOpen] = useState(false);
  // The venue page opened from a card, over Quick Find: Back returns to the same card.
  const [detail, setDetail] = useState<Detail | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const page = useRef<HTMLElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const cardRef = useRef<SwipeCardHandle>(null);

  // Sets of cards, kept while the app is open.
  const decks = useRef<Record<string, Deck>>({});
  const loads = useRef<Record<string, 'loading' | { error: string }>>({});
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  // Google photos already fetched, by place (one paid lookup per place shown, never repeated).
  const photos = useRef(new Map<string, Promise<PlacePhoto | null>>());
  // The photo limit is reached: no more are asked for until Quick Find opens again.
  const [photosOut, setPhotosOut] = useState(false);
  const noPhotos = useRef(false);
  // Searches left today, as the server last said, and a "20 more" under way or failed.
  const [left, setLeft] = useState<number | null>(null);
  const [more, setMore] = useState<{ key: string; error?: string } | null>(null);
  const links = useRef(new Map<string, Promise<string>>());
  const saves = useRef(new Map<number, Promise<SaveResult | null>>());
  const queue = useRef(new Map<string, Promise<unknown>>());
  const edited = useRef(new Set<string>());
  const visit = useRef(0);
  /** They have swiped or chosen something since it opened, so a search is worth its cost. */
  const asked = useRef(false);
  /** The two cards on screen. */
  const onTop = useRef<string[]>([]);
  const ids = useRef(0);
  // The latest choice of where to search: an earlier lookup still running must not replace it.
  const whereChoice = useRef(0);

  const patchDeck = (key: string, change: (deck: Deck) => Deck) => {
    const deck = decks.current[key];
    if (deck) { decks.current[key] = change(deck); redraw(); }
  };

  const startFrom = (coord: Coord) => {
    setOrigin({ coord, label: 'Your current location', source: 'device' });
    rememberPlace(userId, { source: 'device', coord: roughOrigin(coord) });
  };

  // Another account: its own saves, and stamps are only good for the person they were made for.
  const account = useRef(userId);
  useEffect(() => {
    if (account.current === userId) return;
    account.current = userId;
    decks.current = {}; loads.current = {}; known.current = null;
    photos.current.clear(); links.current.clear(); lookups.current.clear();
    setOrigin(null);
  }, [userId]);

  useEffect(() => {
    if (!open) {
      setDetail(null); setSearching(false); setText(''); setListOpen(false); setReachOpen(false); setMessage(null); setFinding({ status: 'finding' });
      return;
    }
    if (keep && visit.current) { setFinding({ status: 'idle' }); return; }
    setVisitSaves([]);
    visit.current++;
    asked.current = !!first;
    const mine = ++whereChoice.current;
    let live = true;
    const current = () => live && mine === whereChoice.current;
    setView(readView(userId));
    noPhotos.current = false; setPhotosOut(false); setLeft(null); setMore(null);
    delete decks.current[LEAD];
    setLead(null);
    if (first?.lat != null && first.lon != null) {
      // The cards after it are more of the same kind. What they usually open on stays as it was.
      const next: QuickView = { kind: 'category', id: categoryOf(first), nature: readView(userId).nature };
      decks.current[LEAD] = { view: next, coord: { lat: first.lat, lon: first.lon }, places: [], shared: [first], seen: new Map(), decided: [], fetchedAt: Date.now() };
      setLead(cardOf(first, first.user_id === userId ? 'saved' : 'shared')); setView(next);
    }
    // What was shown last time goes to the back, so Quick Find never opens on the same place twice running.
    const seen = recentlySeen(userId);
    for (const key of Object.keys(decks.current)) decks.current[key] = { ...decks.current[key], seen };
    for (const key of Object.keys(loads.current)) if (loads.current[key] !== 'loading') delete loads.current[key];
    const last = readPlace(userId);
    if (last?.source === 'suburb') {
      setOrigin({ coord: last.coord, label: last.label, source: 'suburb', query: last.query });
      setFinding({ status: 'idle' });
    } else if (last?.source === 'device') {
      // The phone may have moved since last time, and a search costs money, so its position gets a moment to arrive.
      setOrigin(null); setFinding({ status: 'finding' });
      let started: Coord | null = null;
      const timer = setTimeout(() => {
        if (!current()) return;
        if (last.coord) { started = last.coord; startFrom(last.coord); }
        setFinding({ status: 'idle' });
      }, LOCATE_WAIT_MS);
      void locateUser().then((coord) => {
        clearTimeout(timer);
        if (!current()) return;
        if (!started || kmFrom(started, coord)! > MOVED_KM) startFrom(coord);
        setFinding({ status: 'idle' });
      }, () => {
        clearTimeout(timer);
        if (!current() || started) return;
        if (last.coord) startFrom(last.coord);
        setFinding({ status: 'idle' });
      });
    } else {
      setOrigin(null); setFinding({ status: 'idle' });
    }
    setSavedAtOpen(saved);
    void fetchSavedVenues().then((rows) => {
      if (!live) return;
      known.current = new Set(rows.map((r) => r.id));
      setSaved(rows); setSavedAtOpen(rows);
    }, () => {});
    return () => { live = false; };
    // Only when Quick Find opens: `saved` is read once here as the starting list, not watched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, userId]);

  // Choosing something ends the typing, so the phone's keyboard gets out of the way of the cards.
  useEffect(() => { if (!searching) box.current?.blur(); }, [searching]);

  useStartOver(startOver, () => {
    setDetail(null); setSearching(false); setText(''); setListOpen(false); setReachOpen(false); setMessage(null);
    if (page.current) page.current.scrollTop = 0;
  });

  const locateDevice = async () => {
    asked.current = true;
    const mine = ++whereChoice.current;
    setSearching(false); setText(''); setMessage(null); setLead(null);
    setFinding({ status: 'finding' });
    try {
      const coord = await locateUser();
      if (mine !== whereChoice.current) return;
      startFrom(coord);
      setView((v) => v.kind === 'name' ? readView(userId) : v);
      setFinding({ status: 'idle' });
    } catch (e) {
      if (mine === whereChoice.current) setFinding({ status: 'error', message: `${tidyLocationError(e)} Search a suburb instead.` });
    }
  };

  /** Where a typed suburb is. Each is looked up once and then remembered on the phone. */
  const lookups = useRef(new Map<string, Promise<Origin | null>>());
  const lookupSuburb = (query: string): Promise<Origin | null> => {
    const key = query.toLowerCase();
    const running = lookups.current.get(key);
    if (running) return running;
    const remembered = readSuburb(userId, key);
    const job = remembered ? Promise.resolve<Origin>({ ...remembered, source: 'suburb', query }) : (async () => {
      // Ranked near the phone (if location is already allowed) or the last place used, so "Liverpool" finds the
      // one nearby (NSW), not the famous one (UK). A hint, not a filter: a faraway suburb typed in full still works.
      const last = readPlace(userId);
      const near = await quietLocation() ?? (origin ? roughOrigin(origin.coord) : null) ?? (last?.coord ?? null);
      const place = pickSuburb(await googleSearch(query, near ?? undefined), near);
      if (!place) return null;
      const found: Origin = { coord: { lat: place.lat, lon: place.lon }, label: place.address || place.name, source: 'suburb', query };
      rememberSuburb(userId, key, found);
      return found;
    })();
    lookups.current.set(key, job);
    job.catch(() => lookups.current.delete(key));
    return job;
  };
  const findSuburb = async (query: string) => {
    asked.current = true;
    const mine = ++whereChoice.current;
    setSearching(false); setText(''); setMessage(null); setLead(null);
    setFinding({ status: 'finding' });
    try {
      const next = await lookupSuburb(query);
      if (mine !== whereChoice.current) return;
      if (!next) { setFinding({ status: 'error', message: `Couldn't find "${query}". Try a suburb and state, like Newtown NSW.` }); return; }
      setOrigin(next);
      setView((v) => v.kind === 'name' ? readView(userId) : v);
      setFinding({ status: 'idle' });
      rememberPlace(userId, { source: 'suburb', query, label: next.label, coord: next.coord });
    } catch (e) {
      if (mine === whereChoice.current) setFinding({ status: 'error', message: searchFailure(e, 'Suburb search') });
    }
  };

  const key = origin ? deckKey(view, origin.coord) : null;
  const deck = key ? decks.current[key] : undefined;
  const load = key ? loads.current[key] : undefined;

  const loadDeck = async (id: string, what: QuickView, from: Coord) => {
    if (loads.current[id]) return;
    const old = decks.current[id];
    if (old && (old.held ? !asked.current : Date.now() - old.fetchedAt < DECK_MAX_AGE_MS)) return;
    loads.current[id] = 'loading';
    redraw();
    const whose = account.current;
    const { query, limit } = viewSearch(what);
    try {
      const near = roughOrigin(from);
      const few = what.kind === 'category' && saved.filter((v) => v.user_id === userId && categoryOf(v) === what.id).length < FEW_SAVES;
      const others = old ? Promise.resolve(old.shared ?? []) : sharedNear(what, near);
      if (!old && !asked.current) {
        const shared = await Promise.race([others, new Promise<SavedVenue[]>((r) => { setTimeout(() => r([]), FREE_WAIT_MS); })]);
        if (whose !== account.current) return;
        const free: Deck = { view: what, coord: from, places: [], shared, seen: recentlySeen(userId), decided: [], fetchedAt: 0, held: true };
        if (!asked.current && deckCards(free, saved, [], reachKm(readReach(userId, reachFor(what)))).length) {
          decks.current[id] = free;
          delete loads.current[id];
          redraw();
          return;
        }
      }
      // Together, so one set of cards arrives already mixed and never changes under a finger.
      const [found, shared] = await Promise.all([
        what.kind === 'name' ? googleSearch(query, near, limit).then((places) => ({ places, next: null, left: null, limited: undefined }))
          : inAttempt((attempt) => discoverPlaces(query, attempt, near, few ? { first: what.id } : {})).then((r) => ({ ...r, limited: undefined }), (e) => {
            if (!(e instanceof SearchLimitError)) throw e;
            return { places: [], next: null, left: 0, limited: e.retryAfterSeconds * 1000 };
          }),
        others,
      ]);
      if (whose !== account.current) return;
      if (found.left !== null) setLeft(found.left);
      const was = decks.current[id];
      // With no searches left, it is asked for again once there are some.
      const fetchedAt = found.limited === undefined ? Date.now() : Date.now() - DECK_MAX_AGE_MS + Math.min(DECK_MAX_AGE_MS, found.limited);
      const fresh: Deck = { view: what, coord: from, places: found.places, shared, next: found.next, limited: found.limited !== undefined, seen: recentlySeen(userId), decided: [], fetchedAt };
      // An older set keeps its cards and what was decided; only the stamps are new.
      decks.current[id] = !was ? fresh : was.held ? { ...fresh, seen: was.seen, decided: was.decided, pinned: [...was.decided.map((d) => d.key), ...onTop.current] } : was.places.length ? { ...was, places: restamp(was.places, found.places), next: was.more?.length || fresh.limited ? was.next : found.next, fetchedAt }
        : { ...fresh, seen: was.seen, decided: was.decided };
      delete loads.current[id];
    } catch (e) {
      if (whose !== account.current) return;
      if (decks.current[id]?.held) loads.current[id] = { error: searchFailure(e, 'Google search') };
      else if (decks.current[id]) {
        // The cards still work with old stamps (a save is then not linked): try again in 10 minutes, not at once.
        decks.current[id] = { ...decks.current[id], fetchedAt: Date.now() - DECK_MAX_AGE_MS + 10 * 60 * 1000 };
        delete loads.current[id];
      } else loads.current[id] = { error: searchFailure(e, 'Google search') };
    }
    redraw();
  };
  /** The next 20 places for these cards: one more search. */
  const findMore = async () => {
    const page = deck?.next;
    if (!deck || !key || !page || (more && !more.error)) return;
    const whose = account.current;
    setMessage(null); setMore({ key });
    try {
      const found = await inAttempt((attempt) => discoverPlaces(viewSearch(deck.view).query, attempt, roughOrigin(deck.coord), { page }));
      if (whose !== account.current) return;
      if (found.left !== null) setLeft(found.left);
      patchDeck(key, (d) => ({ ...d, more: [...(d.more ?? []), found.places], next: found.next }));
      setMore(null);
    } catch (e) {
      if (whose !== account.current) return;
      if (e instanceof SearchLimitError) { setLeft(0); setMore(null); } else setMore({ key, error: searchFailure(e, 'Google search') });
    }
  };
  const decidedCount = deck?.decided.length ?? 0;
  useEffect(() => {
    if (open && key && origin) void loadDeck(key, view, origin.coord);
    // `key` stands for the view and place. After each card, a set that has grown old is stamped again.
  }, [open, key, decidedCount]); // eslint-disable-line react-hooks/exhaustive-deps

  const show = (next: QuickView) => {
    asked.current = true;
    setSearching(false); setText(''); setMessage(null); setLead(null);
    if (next.kind === 'category') rememberView(userId, next.id, next.nature);
    if (finding.status === 'error' && origin) setFinding({ status: 'idle' });
    setView(next);
    if (!origin) return;
    const id = deckKey(next, origin.coord);
    // Tapping a category that failed tries it again.
    if (loads.current[id] && loads.current[id] !== 'loading') delete loads.current[id];
    else if (!decks.current[id]?.held) return;
    void loadDeck(id, next, origin.coord);
  };
  /** Google's places too, when only the free ones are here. */
  const askGoogle = () => { asked.current = true; if (deck?.held && key && origin) void loadDeck(key, view, origin.coord); };

  const reach = readReach(userId, reachFor(view));
  const out = view.kind !== 'name' && (!!deck?.limited || (!unlimited && left === 0));
  const cardsWithin = (km: number) => deck ? deckCards(deck, savedAtOpen, savedAtOpen.filter((v) => v.user_id === userId), km, out) : [];
  const leadDeck = lead ? decks.current[LEAD] : undefined, leading = !!leadDeck && !leadDeck.decided.length;
  const others = cardsWithin(reachKm(reach)).filter((c) => !lead || placeKey(c) !== placeKey(lead));
  const cards = leading ? [lead!, ...others] : others;
  onTop.current = cards.slice(0, 2).map(placeKey);
  // Saved since, or closer than the distance chosen: the free cards can run out without a swipe.
  const dry = !!deck?.held && !cards.length;
  useEffect(() => { if (open && dry) askGoogle(); }, [open, dry]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The set the card on top belongs to. */
  const at = leading ? LEAD : key;
  // Only once this distance has run out: what is just beyond it.
  const beyond = deck && !cards.length ? cardsWithin(Infinity).map((c) => kmFrom(deck.coord, c)).filter((km) => km !== null).sort((a, b) => a - b) : [];
  const further = beyond.length ? widen(reach, beyond[Math.min(4, beyond.length - 1)]) : null;
  const setReach = (next: Reach) => { rememberReach(userId, reachFor(view), next); setReachOpen(false); setMessage(null); redraw(); };
  const travel = REACH_MODES.find((m) => m.id === reach.mode)!;
  const card = cards[0];
  const categoryFor = (c: QuickCard): Category => c.saved ? categoryOf(c.saved) : cardCategory(view, c);
  const category = card ? categoryFor(card) : null;
  const undoFrom = [key, LEAD].find((id) => { const d = id === LEAD ? leadDeck : deck; return d?.decided[d.decided.length - 1]?.visit === visit.current; });
  const undoable = !!undoFrom;
  const skipped = deck?.decided.filter((d) => d.action === 'skip').length ?? 0;

  // One paid lookup per place; the next two cards' are fetched ahead so quick swiping doesn't outrun them.
  const photoOf = useCallback((place: GooglePlaceChoice): Promise<PlacePhoto | null> => {
    const token = place.venueToken, id = placeKey(place);
    const asked = photos.current.get(id);
    if (asked) return asked;
    if (!token || noPhotos.current) return Promise.resolve(null);
    // A slip (a weak signal) gets one more try. A failure isn't kept, so the next time the card is shown asks again.
    const ask = (again: boolean): Promise<PlacePhoto | null> => fetchQuickFindPhoto(token).catch((e) => {
      if (e instanceof PhotoLimitError) { noPhotos.current = true; setPhotosOut(true); }
      else if (again) return new Promise<void>((r) => { setTimeout(r, 1000); }).then(() => ask(false));
      photos.current.delete(id);
      return null;
    });
    const found = ask(true);
    photos.current.set(id, found);
    return found;
  }, []);
  const cardKey = card && placeKey(card);
  useEffect(() => {
    if (!open || !card) return;
    markSeen(userId, card);
    for (const next of cards.slice(1, 3)) {
      const ready = (url: string | null | undefined) => { if (url) { const image = new Image(); image.referrerPolicy = 'no-referrer'; image.src = url; } };
      const kept = (next.saved ?? next.shared)?.photo_url;
      if (next.saved || kept) ready(kept); else if (next.venueToken) void photoOf(next).then((photo) => ready(photo?.url));
    }
  }, [open, cardKey, !!deck]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Saves and undos of one place run one after another, so a quick save, undo, save ends saved. */
  const inTurn = <T,>(place: string, work: () => Promise<T>): Promise<T> => {
    const next = (queue.current.get(place) ?? Promise.resolve()).catch(() => {}).then(work);
    queue.current.set(place, next.catch(() => {}));
    return next;
  };
  const addRow = (row: SavedVenue) => {
    setSaved((rows) => rows.some((r) => r.id === row.id) ? rows : [...rows, row]);
    setVisitSaves((rows) => rows.some((r) => r.id === row.id) ? rows : [...rows, row]);
  };
  const savePlace = async (place: QuickCard, as: Category): Promise<SaveResult> => {
    const startedAt = Date.now();
    const { venue, link } = toSave(place, as);
    const row = place.shared ? (await copyVenueToLibrary(place.shared, null)).venue : await saveSharedVenue(venue, link);
    const made = madeBySave(row, known.current, startedAt);
    known.current?.add(row.id);
    return { row, made };
  };

  const decide = (to: 'left' | 'right') => {
    if (!card || !at || !category) return;
    asked.current = true;
    const own = card.saved;
    const action: Decision['action'] = to === 'left' ? 'skip' : own ? 'open' : 'save';
    const place = card, deckId = at, as = category, thisVisit = visit.current;
    const entry: Decision = { id: ++ids.current, key: placeKey(place), action, visit: thisVisit };
    cardRef.current?.flyOut(to);
    patchDeck(deckId, (d) => ({ ...d, decided: [...d.decided, entry] }));
    setMessage({ text: `${{ save: 'Saved', skip: 'Skipped', open: 'Opened' }[action]} ${place.name}` });
    if (own && action === 'open') openSaved(own);
    if (action !== 'save') return;
    saves.current.set(entry.id, inTurn(entry.key, () => savePlace(place, as)).then((result) => {
      if (thisVisit === visit.current && decks.current[deckId]?.decided.some((d) => d.id === entry.id)) addRow(result.row);
      else setSaved((rows) => rows.some((r) => r.id === result.row.id) ? rows : [...rows, result.row]);
      return result;
    }, () => {
      // The card comes back, unless Undo already brought it.
      if (decks.current[deckId]?.decided.some((d) => d.id === entry.id)) {
        patchDeck(deckId, (d) => ({ ...d, decided: d.decided.filter((x) => x.id !== entry.id) }));
        if (thisVisit === visit.current) setMessage({ text: `Couldn't save ${place.name}, so it's back. Try again.`, bad: true });
      }
      return null;
    }));
  };

  const undo = async () => {
    const from = undoFrom && decks.current[undoFrom];
    if (!from) return;
    const last = from.decided[from.decided.length - 1];
    const name = [...from.places, ...(from.more ?? []).flat(), ...(from.shared ?? []), ...savedAtOpen].find((p) => placeKey(p) === last.key)?.name ?? 'That place';
    patchDeck(undoFrom!, (d) => ({ ...d, decided: d.decided.filter((x) => x.id !== last.id) }));
    setMessage({ text: `${name} is back` });
    if (last.action !== 'save') return;
    const job = saves.current.get(last.id);
    const outcome = await inTurn(last.key, async () => {
      const result = await job;
      if (!result) return 'gone';
      // Only a save this swipe made, and nobody has changed since, is removed.
      if (!result.made || edited.current.has(result.row.id)) return 'kept';
      await deleteSavedVenue(result.row.id);
      setSaved((rows) => rows.filter((r) => r.id !== result.row.id));
      setVisitSaves((rows) => rows.filter((r) => r.id !== result.row.id));
      return 'removed';
    }).catch(() => 'failed');
    if (outcome === 'kept') setMessage({ text: `${name} stays in your saved venues` });
    if (outcome === 'failed') setMessage({ text: `Couldn't undo the save. ${name} is still in your saved venues.`, bad: true });
  };

  const openSaved = (venue: SavedVenue) => { setSearching(false); setListOpen(false); setDetail({ venue, owned: venue.user_id === userId, plan: () => planFromSaved(venue) }); };
  const openCard = async () => {
    if (!card || !at || !category) return;
    if (card.saved) { openSaved(card.saved); return; }
    const place = card, deckId = at, as = category, mine = visit.current;
    // The photo, if it is already here; the page doesn't wait long for a slow one.
    const photo = place.venueToken && !place.shared?.photo_url ? await Promise.race([photoOf(place), new Promise<null>((r) => { setTimeout(() => r(null), 1500); })]) : null;
    if (mine !== visit.current) return;
    const { shared } = place;
    setDetail({ venue: shared ? { ...shared, photo_url: shared.photo_url ?? photo?.url ?? null } : googleVenuePage(place, as, photo?.url ?? null).venue,
      owned: false, plan: () => shared ? planFromSaved(shared) : planFromGoogle(place, as),
      card: { place, deck: deckId, category: as, credit: photo?.credit ?? null } });
  };
  /** The place's shared page, made only now that someone shares it. Its Google Maps link if that can't be done. */
  const shareLink = ({ place, category: as }: NonNullable<Detail['card']>): Promise<string> => {
    const id = placeKey(place);
    const { venue, link } = toSave(place, as);
    let made = links.current.get(id);
    if (!made) {
      made = sharedPageLink({ ...venue, link }).catch(() => null).then((shared) => { if (!shared) links.current.delete(id); return shared ?? link; });
      links.current.set(id, made);
    }
    return made;
  };

  // The phone's Back closes what is on top (the venue page, the search list). One entry for all of them, because the list
  // can open a venue page. Quick Find itself is a page like any other.
  useBackToClose(open && (!!detail || searching || listOpen || reachOpen), () => {
    if (detail) setDetail(null); else { setListOpen(false); setReachOpen(false); setSearching(false); }
  });

  const typed = text.trim();
  const choices = useMemo(() => {
    if (typed.length < 2) return null;
    const lower = typed.toLowerCase();
    return {
      tags: tagSuggestions(typed),
      saved: saved.filter((v) => v.user_id === userId && v.name.toLowerCase().includes(lower)).slice(0, 3),
      place: typed.length >= 3,
    };
  }, [typed, saved, userId]);

  if (!open) return null;

  const where = origin?.source === 'suburb' ? `near ${shortPlace(origin.label)}` : 'near you';
  const activeCategory = view.kind === 'category' ? view.id : null;
  const loading = !leading && (finding.status === 'finding' || (!!origin && (!deck || dry) && !(load && load !== 'loading')));
  const canFindMore = !!deck?.next && !out;
  const findingMore = !!more && !more.error;
  const nextCategory = QUICK_CATEGORIES[(QUICK_CATEGORIES.findIndex((c) => c.id === activeCategory) + 1) % QUICK_CATEGORIES.length];
  // The card fills what is left between the categories and the menu; its photo takes all the words don't need.
  const cardSize = activeCategory === 'outdoors'
    ? '[--card-height:clamp(200px,calc(100dvh-550px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px)),560px)] lg:[--card-height:clamp(260px,calc(100dvh-476px),600px)]'
    : '[--card-height:clamp(200px,calc(100dvh-496px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px)),560px)] lg:[--card-height:clamp(260px,calc(100dvh-422px),600px)]';
  const nature: NatureKind = view.kind === 'category' ? view.nature : 'walks';
  const pickCategory = (id: Category) => show({ kind: 'category', id, nature: view.kind === 'category' ? view.nature : readView(userId).nature });

  return (
    <>
    {/* A side of Discover, not a pop-up, so the menu works on it as on any page. */}
    <section ref={page} aria-label="Quick Find" hidden={!!detail} className={`fixed inset-0 z-50 lg:left-64 overflow-y-auto overflow-x-hidden overscroll-contain bg-background text-foreground ${cardSize}`}>
      <div className="venue-room mx-auto w-full max-w-2xl px-[18px] pb-32 max-[360px]:px-3 lg:px-8">
        {/* The bell sits in the corner, level with this row; the row leaves it room. */}
        {head}
        {onNotifications && <NotificationBell unreadCount={unreadCount} onClick={onNotifications} />}

        <div>
          {/* Always on screen: search and categories stay put while the rest scrolls under them. */}
          <div className="sticky top-[calc(env(safe-area-inset-top,0px)+4rem)] z-20 -mx-[18px] bg-background px-[18px] pb-2 pt-1 max-[360px]:-mx-3 max-[360px]:px-3 lg:-mx-8 lg:px-8">
            <form role="search" className="grid grid-cols-[minmax(0,1fr)_auto] gap-2" onSubmit={(e) => { e.preventDefault(); box.current?.blur(); }}>
              <label htmlFor="quick-find-search" className="sr-only">Search a suburb, tag or venue</label>
              <div className="relative">
                <Search size={18} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input ref={box} id="quick-find-search" value={text} onChange={(e) => { setText(e.target.value); setSearching(true); }} onFocus={() => setSearching(true)}
                  placeholder="Suburb, tag or venue" maxLength={100} autoComplete="off" enterKeyHint="search" className="px-10" />
                {(text || searching) && <button type="button" aria-label="Clear search" onClick={() => { setText(''); setSearching(false); }}
                  className="absolute right-0 top-0 grid size-12 place-items-center rounded-md text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X size={18} aria-hidden /></button>}
              </div>
              <button type="button" className={`btn-outline h-12 min-w-12 shrink-0 px-3 text-info ${origin?.source === 'device' ? 'border-info bg-info-soft' : ''}`}
                aria-label="Use my current location" title="Use my current location" aria-pressed={origin?.source === 'device'}
                disabled={finding.status === 'finding'} onClick={() => void locateDevice()}>
                <LocateFixed size={18} aria-hidden />
              </button>
            </form>
            <div role="group" aria-label="Categories" className="mt-2 grid grid-cols-7 gap-0.5 max-[359px]:flex max-[359px]:[&>button]:flex-auto">
              {QUICK_CATEGORIES.map((c) => (
                <button key={c.id} type="button" aria-pressed={c.id === activeCategory} onClick={() => pickCategory(c.id)}
                  className={`flex min-h-[54px] min-w-0 flex-col items-center justify-center gap-1 rounded-md border px-0 text-xs font-semibold tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${c.id === activeCategory ? 'border-primary bg-card ring-2 ring-inset ring-primary text-primary-text' : 'border-transparent hover:bg-muted'}`}>
                  <c.Icon size={20} className="text-info" aria-hidden />{c.label}
                </button>
              ))}
            </div>
          </div>

          {searching ? (
            <section aria-label="Search choices" className="mt-2">
              {!choices ? <p className="px-1 py-3 text-small text-muted-foreground">Type a suburb or postcode, a tag like matcha, or a venue’s name.</p>
                : <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                  {choices.tags.map((tag) => <Choice key={tag} icon={<Tag size={18} />} title={tagLabel(tag)} detail={`Tag, ${where}`}
                    onPick={() => tag.startsWith('category:') ? pickCategory(tag.slice(9) as Category) : show({ kind: 'tag', tag })} />)}
                  {choices.saved.map((v) => <Choice key={v.id} icon={<Bookmark size={18} />} title={v.name} detail={`Your saved venue, ${suburbOf(v.address)}`} onPick={() => openSaved(v)} />)}
                  {(choices.place || /^\d{4}$/.test(typed)) && <>
                    <Choice icon={<MapPin size={18} />} title={`Near “${typed}”`} detail="Search around this suburb or postcode" onPick={() => void findSuburb(typed)} />
                    <Choice icon={<Search size={18} />} title={`Find a place called “${typed}”`} detail="Search Google by name"
                      onPick={() => { if (origin) show({ kind: 'name', text: typed }); else { setSearching(false); setFinding({ status: 'error', message: 'Choose a suburb or turn on location first.' }); } }} />
                  </>}
                </ul>}
            </section>
          ) : <>
            <div className="mb-1 flex min-h-11 items-center justify-between gap-2">
              <h2 className="text-heading mr-auto min-w-0 truncate outline-none">{viewTitle(view)} {view.kind === 'name' ? '' : where}</h2>
              {visitSaves.length > 0 && <button type="button" onClick={() => setListOpen(true)} aria-label={`Saved ${visitSaves.length}`}
                className="btn-ai-soft btn-sm shrink-0 px-3 tabular-nums"><Bookmark size={16} aria-hidden />{visitSaves.length}</button>}
              {origin && view.kind !== 'name' && <button type="button" onClick={() => { askGoogle(); setReachOpen(true); }} aria-label={`Distance: ${reachLabel(reach)}, ${travel.label}`}
                className="btn-outline btn-sm shrink-0 rounded-full px-3 tabular-nums text-info"><travel.Icon size={16} aria-hidden />{reachLabel(reach)}<ChevronDown size={16} aria-hidden /></button>}
            </div>
            {activeCategory === 'outdoors' && <SegmentedControl ariaLabel="Kind of nature" tone="brand" value={nature}
              onChange={(next) => show({ kind: 'category', id: 'outdoors', nature: next })}
              options={NATURE_KINDS.map((k) => ({ value: k.id, label: k.label }))}
              className="mb-2 grid w-full grid-cols-2 [&>button]:min-h-11 [&>button]:min-w-0 [&>button]:whitespace-normal [&>button]:px-1" />}

            {finding.status === 'error' && <p role="alert" className="mb-2 text-small text-destructive-text">{finding.message}</p>}
            {loading ? (
              <div role="status" aria-label={finding.status === 'finding' ? 'Finding where that is' : 'Looking nearby'} className="overflow-hidden rounded-lg border border-border bg-card">
                <Skeleton className="h-[calc(var(--card-height)-84px)] rounded-none" />
                <div className="h-[84px] space-y-2 p-4"><Skeleton className="h-6 w-2/3" /><Skeleton className="h-4 w-1/2" /></div>
              </div>
            ) : !origin && !leading ? (
              <div className="rounded-lg border border-border bg-card p-5 text-center">
                <MapPin size={32} className="mx-auto text-info" aria-hidden />
                <h2 className="mt-2 text-subheading">Where should we look?</h2>
                <p className="mt-1 text-small text-muted-foreground">Type a suburb above, or use where you are now.</p>
                <button type="button" className="btn-primary mt-4 w-full" onClick={() => void locateDevice()}><LocateFixed size={18} aria-hidden />Use my location</button>
              </div>
            ) : load && load !== 'loading' && (!deck || dry) && !leading ? (
              <div className="rounded-lg border border-border bg-card p-5 text-center">
                <p role="alert" className="text-body">{load.error}</p>
                <button type="button" className="btn-outline mt-4 w-full" onClick={() => show(view)}><RefreshCw size={16} aria-hidden />Try again</button>
              </div>
            ) : card && category ? <>
              {/* The next card waits behind, already drawn: the same element comes forward when this one goes. */}
              <div className="relative h-[var(--card-height)]">
                {cards.slice(0, 2).map((c, i) => {
                  const kind = categoryFor(c);
                  const Icon = CATEGORY_ICONS[kind];
                  const km = origin && kmFrom(origin.coord, c);
                  const minutes = km === null ? null : reachMinutes(reach.mode, km);
                  return (
                    <SwipeCard key={`${lead && placeKey(c) === placeKey(lead) ? LEAD : key}|${placeKey(c)}`} ref={i === 0 ? cardRef : undefined} behind={i > 0} label={c.name} rightLabel={c.saved ? 'Open' : 'Save'} onSwipe={decide} onTap={() => void openCard()}
                      className="flow-box h-full overflow-hidden border border-border bg-card shadow-1">
                      <CardPhoto place={c} load={photoOf} fallback={<Icon size={56} strokeWidth={1.5} className="text-info" aria-hidden />}>
                        {(credit) => <div className="shrink-0 px-4 pb-4 pt-3">
                          <h2 className="line-clamp-2 break-words text-heading">{c.name}</h2>
                          <p className="mt-1 flex min-w-0 items-center gap-1.5 text-small">
                            <Icon size={16} className="shrink-0 text-info" aria-hidden />
                            <span className="sr-only">{QUICK_CATEGORIES.find((q) => q.id === kind)!.label}</span>
                            <span className="min-w-0 truncate tabular-nums">{[distanceLabel(km), minutes !== null && `~${minutes} min ${reach.mode === 'transit' ? 'transit' : travel.by}`, suburbOf(c.address)].filter(Boolean).join(' · ')}</span>
                          </p>
                          {kind === 'outdoors' && km !== null && km > FAR_KM && <p className="mt-1 text-small font-semibold text-info">Worth the drive</p>}
                          {credit ? <PhotoCredit credit={credit} className="mt-1" /> : photosOut && !c.saved && <p className="mt-1 truncate text-xs text-muted-foreground">Photo limit reached for now</p>}
                        </div>}
                      </CardPhoto>
                    </SwipeCard>
                  );
                })}
              </div>
              {/* Stays above the menu on a short phone, over the end of the card. */}
              <div className="sticky bottom-[calc(96px+env(safe-area-inset-bottom,0px))] z-20 bg-background pb-1 lg:bottom-4">
                <Message message={message} hint={card.saved ? 'Already saved. Swipe right to open it' : deck?.limited ? 'Today’s searches are used. Swipe right to save' : 'Swipe right to save, left to skip'} />
                <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2">
                <button type="button" className="btn-ai-soft btn-lg px-3" onClick={() => decide('left')}><X size={20} aria-hidden />Skip</button>
                <button type="button" className="btn-ghost btn-lg px-3 text-info" disabled={!undoable} onClick={() => void undo()}><Undo2 size={20} aria-hidden />Undo</button>
                <button type="button" className="btn-primary btn-lg px-3" onClick={() => decide('right')}>{card.saved ? <><BookOpen size={20} aria-hidden />Open</> : <><Bookmark size={20} aria-hidden />Save</>}</button>
                </div>
              </div>
            </> : <>
              <div className="rounded-lg border border-border bg-card p-5 text-center">
                <h2 className="text-subheading">{further ? `Nothing ${decidedCount ? 'else ' : ''}within ${reachLabel(reach)}` : out ? 'You’ve used today’s searches' : canFindMore ? 'Want to see more?' : decidedCount ? 'That’s everything here' : 'Nothing new found here'}</h2>
                <p className="mt-1 text-small text-muted-foreground">{further ? `There ${beyond.length === 1 ? 'is 1 more place' : `are ${beyond.length} more places`} further away.` : out ? 'More tomorrow. Other categories still have places to swipe.' : canFindMore ? (unlimited || left === null ? 'Google has more places here.' : `This uses 1 of your ${left} ${left === 1 ? 'search' : 'searches'} left today.`) : decidedCount ? 'Try another kind of place, or search somewhere else.' : 'Try another kind of place, or a bigger suburb nearby.'}</p>
                <div className="mt-4 grid gap-2">
                  {further && <button type="button" className="btn-primary w-full" onClick={() => setReach(further)}>
                    {(() => { const By = REACH_MODES.find((m) => m.id === further.mode)!.Icon; return <By size={18} aria-hidden />; })()}{Number.isFinite(reachKm(further)) ? `Look within ${reachLabel(further)}` : 'Look any distance'}</button>}
                  {canFindMore && <button type="button" className={`${further ? 'btn-outline' : 'btn-primary'} w-full`} disabled={findingMore} onClick={() => void findMore()}>
                    <Search size={18} aria-hidden />{findingMore ? 'Finding more…' : 'Find 20 more'}</button>}
                  {more?.key === key && more?.error && <p role="alert" className="text-small text-destructive-text">{more.error}</p>}
                  <button type="button" className={`${further || canFindMore ? 'btn-outline' : 'btn-primary'} w-full`} onClick={() => pickCategory(nextCategory.id)}><nextCategory.Icon size={18} aria-hidden />Try {nextCategory.label}</button>
                  <button type="button" className="btn-ai-soft w-full" onClick={() => box.current?.focus()}><Search size={18} aria-hidden />Search somewhere else</button>
                  {skipped > 0 && key && <button type="button" className="btn-ghost w-full text-info" onClick={() => { setMessage(null); patchDeck(key, (d) => ({ ...d, decided: d.decided.filter((x) => x.action !== 'skip') })); }}>
                    <RefreshCw size={18} aria-hidden />See {skipped} skipped again</button>}
                  {undoable && <button type="button" className="btn-ghost w-full text-info" onClick={() => void undo()}><Undo2 size={18} aria-hidden />Undo</button>}
                </div>
              </div>
              <Message message={message} />
            </>}
          </>}
        </div>
      </div>
    </section>

    <Dialog open={listOpen && !detail} onOpenChange={setListOpen}>
      <DialogContent className="sm:max-w-md"><div className="min-w-0">
        <DialogHeader>
          <DialogTitle>Saved this visit</DialogTitle>
          <DialogDescription>They’re in your saved venues too.</DialogDescription>
        </DialogHeader>
        <ul className="mt-2 divide-y divide-border">
          {visitSaves.map((v) => { const RowIcon = CATEGORY_ICONS[categoryOf(v)]; return <Choice key={v.id} icon={<RowIcon size={18} />} title={v.name} detail={suburbOf(v.address)} onPick={() => openSaved(v)} />; })}
        </ul>
      </div></DialogContent>
    </Dialog>

    {reachOpen && !detail && <ReachDialog reach={reach} count={(r) => deck ? cardsWithin(reachKm(r)).length : null} onClose={() => setReachOpen(false)} onDone={setReach} />}

    {detail && <VenueDetails venue={detail.venue} owned={detail.owned} checkAddress={detail.owned}
      shareLink={detail.card && !detail.card.place.shared ? () => shareLink(detail.card!) : undefined} photoCredit={detail.card?.credit}
      saveVenue={detail.card && (async () => {
        const { place, category: as } = detail.card!;
        const had = known.current;
        const before = had && new Set(had);
        const { row } = await inTurn(placeKey(place), () => savePlace(place, as));
        return { venue: row, existed: !!before?.has(row.id) };
      })}
      unreadCount={unreadCount} onNotifications={onNotifications}
      onClose={() => setDetail(null)}
      onPlan={() => { const venue = detail.plan(); setDetail(null); onPlan(venue); }}
      onSaved={(updated) => {
        edited.current.add(updated.id);
        setDetail((d) => d && { ...d, venue: updated });
        const swap = (rows: SavedVenue[]) => rows.map((r) => r.id === updated.id ? updated : r);
        setSaved(swap); setSavedAtOpen(swap); setVisitSaves(swap);
      }}
      onCopied={(row) => {
        addRow(row);
        // Saved on its page: the card is done. Undo brings the card back but never deletes a save made there.
        const from = detail.card;
        if (!from) return;
        edited.current.add(row.id);
        const entry: Decision = { id: ++ids.current, key: placeKey(from.place), action: 'save', visit: visit.current };
        saves.current.set(entry.id, Promise.resolve({ row, made: false }));
        patchDeck(from.deck, (d) => ({ ...d, decided: [...d.decided.filter((x) => x.key !== entry.key), entry] }));
        setMessage({ text: `Saved ${row.name}` });
      }}
      related={saved} onOpenVenue={(v) => openSaved(v)} />}
    </>
  );
}

/** The place's Google photo over its category icon, which stays if there is no photo. Opens the venue page. */
function CardPhoto({ place, load, fallback, children }: {
  place: QuickCard; load: (place: GooglePlaceChoice) => Promise<PlacePhoto | null>; fallback: React.ReactNode; children: (credit: PlacePhoto['credit']) => React.ReactNode;
}) {
  // A place someone has saved keeps its photo with it: no lookup, no cost.
  const kept = (place.saved ?? place.shared)?.photo_url;
  const [photo, setPhoto] = useState<PlacePhoto | null>(kept ? { url: kept, credit: null } : null);
  const token = kept ? undefined : place.venueToken;
  // A card is keyed by its place, so a new stamp for the same place doesn't pay for its photo again.
  useEffect(() => {
    if (!token) return;
    let live = true;
    void load(place).then((found) => { if (live) setPhoto(found); });
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    <button type="button" aria-label={`Open ${place.name}`}
      className="relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
      {fallback}
      {photo && <img src={photo.url} alt="" draggable={false} referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" onError={() => setPhoto(null)} />}
      {place.saved && <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-ai-soft px-3 py-1.5 text-label text-ai-soft-foreground shadow-2"><Bookmark size={16} aria-hidden />From Saved</span>}
      {place.shared && <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-label text-foreground shadow-2"><Users size={16} className="text-info" aria-hidden />On The Unsaved</span>}
    </button>
    {children(photo?.credit ?? null)}
  </>;
}

/** What just happened, in a line that keeps its height so the buttons never move. */
function Message({ message, hint = '' }: { message: { text: string; bad?: boolean } | null; hint?: string }) {
  return <p role={message?.bad ? 'alert' : 'status'} className={`mt-2 min-h-5 truncate text-center text-small ${message?.bad ? 'whitespace-normal text-destructive-text' : 'text-muted-foreground'}`}>{message?.text ?? hint}</p>;
}

function Choice({ icon, title, detail, onPick }: { icon: React.ReactNode; title: string; detail: string; onPick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onPick} className="grid min-h-14 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        <span className="text-info" aria-hidden>{icon}</span>
        <span className="min-w-0"><span className="block truncate text-body font-medium">{title}</span><span className="block truncate text-small text-muted-foreground">{detail}</span></span>
        <ChevronRight size={18} className="text-muted-foreground" aria-hidden />
      </button>
    </li>
  );
}
