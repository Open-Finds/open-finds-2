import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Bookmark, History, MapPin, Search, SlidersHorizontal, Tag, X } from 'lucide-react';
import { FindHead, type DiscoverSide } from '../components/DiscoverHead';
import { EmptySide, PlacesToCome } from '../components/EmptySide';
import { LoadError } from '../components/LoadError';
import { FeedSkeleton } from '../components/PageSkeleton';
import { PickPage } from '../components/PickPage';
import { PlaceFilter, WhereWindow } from '../components/PlaceFilter';
import { PlacePost, type Social } from '../components/PlacePost';
import { Choice } from '../components/QuickFind';
import { regionOf } from '../lib/regions';
import { useLook } from '../components/ThemeProvider';
import { VenueDetails } from '../components/VenueDetails';
import { useAuth } from '../context/AuthContext';
import { readCached, useCachedState, useSignInBack, writeCached } from '../lib/cache';
import { IDEAS, NO_CHOICES, about, askFor, dietLabel, fitsSearch, howMany, labelOf, markPlaceSeen, onGoogle, picksFor, placeVenue, placesSeen, withPicks, type Choices } from '../lib/discoverPlaces';
import { lookupSuburb, searchFailure, tidyLocationError } from '../lib/findSuburb';
import { locateUser, quietLocation, type Coord } from '../lib/geolocation';
import { shareOrCopy } from '../lib/invite';
import { quokkaArt } from '../lib/looks';
import { NOTHING_ASKED, forgetSearches, isSuburb, placeGuesses, recentSearches, rememberSearch, tiktokSearch, understand, whatOf, type Asked } from '../lib/plainSearch';
import { usePicks, type Pick } from '../lib/picks';
import { savedCandidate, type PlannerVenue } from '../lib/planner';
import { saveSharedVenue } from '../lib/aiSave';
import { SYDNEY as START, googleVenuePage, kmFrom, madeBySave, markSeen, placeKey, planFromGoogle, readPlace, rememberPlace, roughOrigin, shortPlace, toSave } from '../lib/quickFind';
import { venueShareUrl } from '../lib/venuePage';
import { suburbOf } from '../lib/shortPlace';
import { locateFromSaves, suburbsOf } from '../lib/suburbs';
import { fetchAvoid, reportPlace, saveAvoid, setPlaceHidden, type PlaceProblem } from '../lib/placeSocial';
import { PLACES_PAGE, countForYou, fetchForYou, fetchSavedVenues, type ForYouPlace, type SavedVenue } from '../lib/supabase';
import { CATEGORY_LABELS, tagLabel, tagSuggestions, type Category } from '../lib/taxonomy';
import { useBackToClose } from '../lib/useBackToClose';
import { ENOUGH_PLACES, useFeedTopUp, useSearchTopUp, type FeedGoogle } from '../lib/feedTopUp';
import { useKeepPlace } from '../lib/useKeepPlace';
import { useUndoNote } from '../lib/undoNote';
import { useCloseUp } from '../lib/useCloseUp';

type Where = { coord: Coord; label: string; /** We know this is where they want to look, so distances mean something. */ known: boolean };
/** Until they say where: Sydney is where the app starts. No question before the first place. */
const SYDNEY: Where = { ...START, known: false };
const MOVED_KM = 2;
const startWhere = (userId?: string): Where => {
  const last = readPlace(userId);
  return last?.source === 'suburb' ? { coord: last.coord, label: shortPlace(last.label), known: true } : last?.coord ? { coord: last.coord, label: 'Near you', known: true } : SYDNEY;
};
/** What was searched. `area`: only for this search, so clearing it goes back to where they usually look. `km`: how far round it. */
type Search = { text: string; asked: Asked; area: Where | null; km: number | null };
const NO_SEARCH: Search = { text: '', asked: NOTHING_ASKED, area: null, km: null };
/** A suburb is the streets around it, a city is all of it. Then "Look within 10 km", 25 at most. */
const SUBURB_KM = 3, CITY_KM = 30, WIDER = [10, 25];
type Listed = { rows: ForYouPlace[]; more: boolean };
/** What was searched, chosen and found, so going to Friends and back keeps it. Tapping Discover in the menu starts again, with what was
 * looked at by then (`seen`) at the end. It doesn't change while they scroll, or the list would move under them. */
const start = (who: string, userId?: string) => ({ who, search: NO_SEARCH, choices: NO_CHOICES, seen: placesSeen(userId), at: '', list: null as Listed | null });
let kept = start('');
/** The first page of the plain feed is kept on the phone, only for when there is no signal. */
const FRONT = 'for-you:places';

const FeedHeading = ({ title, text }: { title: string; text?: string }) => <li className="-mb-3 pt-1"><h2 className="text-heading">{title}</h2>{text && <p className="mt-0.5 text-small text-muted-foreground">{text}</p>}</li>;

/**
 * For you, the first side of Discover (founder, 27 Dec 2026): places from what everyone saves, the ones this person is most likely to
 * want first, one under the other, for as long as there are any. It is for exploring (founder, 28 Dec 2026): what they have not seen comes
 * first, and every third place is a kind they don't usually save. Nobody is named. The search and the suburb stay at the top; Quick Find and
 * Filter scroll away. It never runs dry (founder, 28 Dec 2026): after what is new come a few places from Google (once a day, `useFeedTopUp`),
 * then their own that they have not been to, then what they have seen before. A search or filter shows their own that fit first, and one
 * that finds few places is filled up from Google (founder, 30 Dec 2026, `useSearchTopUp`). The search reads normal sentences ("ramen in
 * Newtown", `lib/plainSearch.ts`); a suburb in one counts for that search only.
 */
export function ForYouPage({ visit, onSide, onPlan }: {
  /** Changes when Discover is tapped in the menu again. */ visit: number; onSide: (side: DiscoverSide) => void; onPlan: (venue: PlannerVenue) => void;
}) {
  const { session, dietaryPreferences: needs } = useAuth(), userId = session?.user.id, { look } = useLook(), who = `${userId}:${visit}`;
  if (kept.who !== who) kept = start(who, userId);
  const [typed, setTyped] = useState(kept.search.text), [query, setQuery] = useState<Search>(kept.search), { text, asked } = query, [choices, setChoices] = useState<Choices>(kept.choices), [searching, setSearching] = useState(false);
  const [home, setHome] = useState(() => startWhere(userId)), where = query.area ?? home, [finding, setFinding] = useState(false), [whereError, setWhereError] = useState('');
  const [open, setOpen] = useState<'filter' | 'where' | null>(null), [detail, setDetail] = useState<{ venue: SavedVenue; owned: boolean; /** Who took its photo. */ credit?: { name: string; uri: string | null } | null; /** Straight from Google. */ google?: FeedGoogle } | null>(null), [pick, setPick] = useState<Pick | null>(null);
  const plain = !text && !howMany(choices), box = useRef<HTMLInputElement>(null);
  const at = `${roughOrigin(where.coord).lat},${roughOrigin(where.coord).lon}`;
  const back = useRef(kept.at === at && !!kept.list), [list, setList] = useState<Listed | null>(() => kept.at === at ? kept.list : null);
  const [failed, setFailed] = useState<'all' | 'more' | null>(null), [loadingMore, setLoadingMore] = useState(false);
  const [saved, setSaved] = useCachedState<SavedVenue[]>('venues', []), [added, setAdded] = useState<Record<string, true>>({});
  const [avoid, setAvoid] = useState<string[] | null>(null);
  const { picks } = usePicks(), note = useUndoNote(), { say } = note, run = useRef(0), end = useRef<HTMLDivElement>(null);
  kept.search = query; kept.choices = choices; kept.at = at; kept.list = list;

  const km = choices.km ?? query.km, wanted = useMemo(() => askFor(asked, choices), [asked, choices]);
  // Never mine here: my own that fit are listed first, from the phone, and counting them twice made the filter's number wrong (founder, 30 Dec 2026).
  const ask = useCallback((shown: string[]) => fetchForYou(roughOrigin(where.coord), { ...wanted, km, mine: false, shown, seen: plain ? kept.seen : [] }), [where.coord, wanted, km, plain]);
  /** My own places that fit what is searched and chosen, nearest first, whether or not anybody else has them. */
  const ownThatFit = useCallback((picked: Choices, within: number | null) => saved.filter((v) => v.user_id === userId && fitsSearch(v, asked, picked) && (kmFrom(where.coord, v) ?? (within ? Infinity : 0)) <= (within ?? 50))
    // One with no spot on the map is mine all the same: last, and only while no distance is chosen.
    .sort((a, b) => (kmFrom(where.coord, a) ?? Infinity) - (kmFrom(where.coord, b) ?? Infinity)), [saved, userId, asked, where.coord]);
  // The same sum as the page shows once it is chosen: other people's, and my own.
  const countDraft = useCallback(async (draft: Choices) => { const within = draft.km ?? query.km; return await countForYou(roughOrigin(where.coord), { ...askFor(asked, draft), km: within, mine: false, shown: [] }) + ownThatFit(draft, within).length; }, [where.coord, asked, query.km, ownThatFit]);
  const load = useCallback(async () => {
    const mine = ++run.current;
    setFailed(null); setLoadingMore(false);
    try {
      const rows = await ask([]);
      if (mine !== run.current) return;
      setList({ rows, more: rows.length === PLACES_PAGE });
      if (plain) writeCached(FRONT, { at, rows });
    } catch {
      if (mine !== run.current) return;
      const front = plain ? readCached<{ at: string; rows: ForYouPlace[] }>(FRONT) : null;
      if (front?.at === at && front.rows.length) setList((now) => now ?? { rows: front.rows, more: false });
      setFailed('all');
    }
  }, [ask, plain, at]);
  // Back from Friends: the same list, where new ones would push away what they were looking at.
  useEffect(() => { const latest = run; if (back.current) back.current = false; else void load(); return () => { latest.current++; }; }, [load]);
  /** Something else was asked for: the old answer goes, so nobody reads it as the new one. */
  const fresh = () => { setList(null); window.scrollTo?.({ top: 0, behavior: 'instant' }); };

  useSignInBack(() => { if (failed) void load(); });
  const loadMore = async () => {
    if (!list?.more || loadingMore) return;
    const mine = run.current;
    setLoadingMore(true); setFailed(null);
    try {
      const rows = await ask(list.rows.map((r) => r.place_id));
      if (mine !== run.current) return;
      setList((now) => now && { rows: [...now.rows, ...rows.filter((r) => !now.rows.some((n) => n.place_id === r.place_id))], more: rows.length === PLACES_PAGE });
    } catch { if (mine === run.current) setFailed('more'); }
    if (mine === run.current) setLoadingMore(false);
  };
  // The choices are shorter than the feed: without this the box could end up behind the words at the top.
  useEffect(() => { if (searching) window.scrollTo?.({ top: 0, behavior: 'instant' }); }, [searching]);
  const next = useRef(loadMore);
  next.current = loadMore;
  const more = !!list?.more, count = list?.rows.length ?? 0;
  useEffect(() => {
    if (!more || failed || !end.current || typeof IntersectionObserver === 'undefined') return;
    // Well before the end, so a scroll never stops at a spinner.
    const watch = new IntersectionObserver((seen) => { if (seen.some((s) => s.isIntersecting)) void next.current(); }, { rootMargin: '900px' });
    watch.observe(end.current);
    return () => watch.disconnect();
  }, [more, failed, count]);

  useEffect(() => { let live = true; fetchAvoid().then((tags) => { if (live) setAvoid(tags); }, () => {}); return () => { live = false; }; }, [userId]);
  // Mine, to open my own copy, and to know what is saved.
  useEffect(() => { let live = true; fetchSavedVenues().then((rows) => { if (live) setSaved(rows); }, () => {}); return () => { live = false; }; }, [setSaved, userId]);
  // Looking where they are: the phone may have moved since last time.
  useEffect(() => {
    if (readPlace(userId)?.source !== 'device') return;
    let live = true;
    quietLocation().then((coord) => { if (live && coord) setHome((now) => now.label === 'Near you' && (kmFrom(now.coord, coord) ?? 0) <= MOVED_KM ? now : { coord, label: 'Near you', known: true }); }, () => {});
    return () => { live = false; };
  }, [userId]);

  const oldFrom = plain ? list?.rows.find((r) => r.seen)?.place_id : undefined;
  const running = plain && !!list && failed !== 'all' && (!!oldFrom || !more);
  const top = useFeedTopUp({ userId, coord: where.coord, wanted: running, saved, avoid, added });

  // A search or filter: my own places that fit come first, whether or not anybody else has them; then, when there are few, Google's.
  const mineToo = useMemo(() => {
    if (plain || !list) return [];
    const listed = new Set(list.rows.flatMap((r) => [r.place_id, placeKey(r)]));
    return ownThatFit(choices, km).filter((v) => !listed.has(placeKey(v)) && !(v.venue_id && listed.has(v.venue_id)));
  }, [plain, list, ownThatFit, choices, km]);
  // Nobody at Google says what is gluten free, so a dietary need is never filled up.
  const few = !plain && !!list && !list.more && !failed && !wanted.diets.length && Math.max(list.rows.length, list.rows[0]?.total ?? 0) + mineToo.length < ENOUGH_PLACES;
  const extra = useSearchTopUp({ userId, coord: where.coord, view: few ? onGoogle(asked, choices) ?? null : null, km: choices.km ?? (query.km && Math.max(query.km, WIDER[0])), saved, avoid });
  const fromGoogle = extra.places.filter((g) => !extra.isOwn(g) || added[placeKey(g.place)]).filter((g) => !list?.rows.some((r) => placeKey(r) === placeKey(g.place)))
    // Asked for a suburb or for near them: the closest first.
    .sort((a, b) => query.area && query.area.label !== 'Sydney' ? (kmFrom(where.coord, a.place) ?? Infinity) - (kmFrom(where.coord, b.place) ?? Infinity) : 0);

  const goTo = (next: Where) => { setHome(next); lookups.current++; if (query.area) { const what = whatOf(asked) ?? ''; setQuery(what ? { ...query, text: what, area: null, km: null } : NO_SEARCH); setTyped(what); } setOpen(null); setWhereError(''); setSearching(false); fresh(); };
  const here = async () => {
    setFinding(true); setWhereError('');
    try { const coord = await locateUser(); rememberPlace(userId, { source: 'device', coord: roughOrigin(coord) }); goTo({ coord, label: 'Near you', known: true }); }
    catch (e) { setWhereError(`${tidyLocationError(e)} Type a suburb instead.`); }
    setFinding(false);
  };
  const suburb = async (query: string) => {
    setFinding(true); setWhereError('');
    try {
      // A suburb they have saved places in costs nothing to find.
      const own = suburbsOf(saved).find((s) => s.toLowerCase() === query.toLowerCase()), free = own && locateFromSaves(own, saved);
      const found = free ? { coord: free, label: own } : await lookupSuburb(userId, query, async () => await quietLocation() ?? roughOrigin(where.coord));
      if (found) { rememberPlace(userId, { source: 'suburb', query, label: found.label, coord: found.coord }); setTyped(text); goTo({ coord: found.coord, label: shortPlace(found.label), known: true }); }
      else { setWhereError(`Couldn’t find “${query}”. Try a suburb and state, like Newtown NSW.`); setOpen('where'); }
    } catch (e) { setWhereError(searchFailure(e, 'Suburb search')); setOpen('where'); }
    setFinding(false);
  };
  const lookups = useRef(0), mySuburbs = useMemo(() => suburbsOf(saved), [saved]), byName = (name: string): Asked => ({ ...NOTHING_ASKED, name });
  /** Where a place in a search is: known from their saves for free, else one lookup, kept on the phone. Null: there is no such place. */
  const areaOf = async ({ place, nearMe }: Asked): Promise<Where | null> => {
    if (nearMe) return { coord: await locateUser(), label: 'Near you', known: true };
    if (!place) return null;
    if (/^sydney( cbd)?$/i.test(place)) return { ...SYDNEY, label: 'Sydney' };
    const region = regionOf(place);
    if (region) return { coord: region.coord, label: region.name, known: true };
    const free = mySuburbs.find((s) => s.toLowerCase() === place.toLowerCase()), coord = free && locateFromSaves(free, saved);
    if (coord) return { coord, label: free, known: true };
    const found = await lookupSuburb(userId, place, async () => await quietLocation() ?? roughOrigin(home.coord));
    return found && { coord: found.coord, label: shortPlace(found.label), known: true };
  };
  /** `named`: the words are a venue's name, whatever else they could mean. */
  const search = async (typedIn: string, named = false) => {
    const words = typedIn.trim(), mine = ++lookups.current;
    setTyped(words); setSearching(false); box.current?.blur();
    if (!words) { if (text) { setQuery(NO_SEARCH); fresh(); } return; }
    let means = named ? byName(words) : understand(words, mySuburbs), area: Where | null = null;
    fresh(); run.current++;
    if (means.place || means.nearMe) {
      try {
        area = await areaOf(means);
        if (!area && means.place && isSuburb(means.place, mySuburbs)) throw new Error('not found');
        if (!area) means = byName(words);
      }
      catch (e) { if (mine === lookups.current) say(means.nearMe ? tidyLocationError(e) : `Couldn’t look up ${means.place} just now. Showing ${home.label === 'Near you' ? 'places near you' : home.label}`); }
      if (mine !== lookups.current) return;
    }
    rememberSearch(words);
    setQuery({ text: words, asked: means, area, km: area && (means.nearMe ? WIDER[0] : area.label === 'Sydney' ? CITY_KM : regionOf(area.label)?.km ?? SUBURB_KM) });
  };
  /** One thing taken off what was searched. What is left stays, with its area. */
  const without = (less: Partial<Asked>) => {
    const left = { ...asked, ...less, missed: [] }, what = whatOf(left) ?? left.diets.map(dietLabel).join(', ');
    const near = query.area?.label === 'Near you', next = near ? `${what} near me`.trim() : [what, query.area?.label].filter(Boolean).join(' in ');
    setTyped(next); setQuery(next ? { ...query, text: next, asked: left } : NO_SEARCH); fresh();
  };
  const choose = (next: Choices) => { setOpen(null); setChoices(next); fresh(); };
  /** From the Filter window: what they never want is kept with their account first, so the new list already leaves it out. */
  const filtered = async (next: Choices, never: string[] | null) => {
    if (never && avoid && userId && [...never].sort().join() !== [...avoid].sort().join()) {
      setOpen(null); fresh();
      try { await saveAvoid(userId, never); setAvoid(never); } catch { say('Couldn’t save what you never want. Try again.'); }
    }
    choose({ ...next });
  };
  const shelf = useCloseUp<HTMLUListElement>();
  const change = (id: string, to: Partial<Social>) => setList((now) => now && { ...now, rows: now.rows.map((r) => r.place_id === id ? { ...r, ...(to.liked === undefined ? {} : { liked: to.liked, likes: to.likes! }), ...(to.reviews === undefined ? {} : { reviews: to.reviews, stars: to.stars ?? null }) } : r) });
  const hide = async (place: ForYouPlace) => {
    const at = list?.rows.findIndex((r) => r.place_id === place.place_id) ?? 0;
    const back = () => setList((now) => now && !now.rows.some((r) => r.place_id === place.place_id) ? { ...now, rows: [...now.rows.slice(0, at), place, ...now.rows.slice(at)] } : now);
    setList((now) => now && { ...now, rows: now.rows.filter((r) => r.place_id !== place.place_id) });
    try {
      await setPlaceHidden(place.place_id, true);
      say(`${place.name} won’t come up again`, () => { back(); setPlaceHidden(place.place_id, false).catch(() => say('Couldn’t undo that. Try again.')); });
    } catch { back(); say('That didn’t work. Check your connection and try again.'); }
  };
  const wrong = async (place: ForYouPlace, reason: PlaceProblem) => {
    const at = list?.rows.findIndex((r) => r.place_id === place.place_id) ?? 0;
    setList((now) => now && { ...now, rows: now.rows.filter((r) => r.place_id !== place.place_id) });
    try { await reportPlace(place.place_id, reason); say('Thanks. We’ll check it, and you won’t see it until then'); }
    catch { setList((now) => now && { ...now, rows: [...now.rows.slice(0, at), place, ...now.rows.slice(at)] }); say('That didn’t work. Check your connection and try again.'); }
  };
  const only = (category: Category) => { lookups.current++; setTyped(''); setQuery(NO_SEARCH); setSearching(false); setChoices({ ...choices, categories: [category] }); fresh(); };
  const submit = (e: FormEvent) => { e.preventDefault(); void search(typed); };
  useBackToClose(searching || !!detail || !!pick, () => { if (detail) setDetail(null); else if (pick) setPick(null); else { setSearching(false); setTyped(text); box.current?.blur(); } });

  const key = (v: { name: string; address: string }) => placeKey(v);
  const unmark = (...gone: SavedVenue[]) => setAdded((all) => { const rest = { ...all }; gone.forEach((v) => { delete rest[key(v)]; }); return rest; });
  const keep = useKeepPlace({ userId, say, onStart: (place) => setAdded((all) => ({ ...all, [key(place)]: true })), onFailed: (place) => unmark(place), onKept: (place, venue) => { setAdded((all) => ({ ...all, [key(place)]: true, [key(venue)]: true })); setSaved((all) => [...all.filter((v) => v.id !== venue.id), venue]); },
    onUndone: (place, venue) => { unmark(place, venue); setSaved((all) => all.filter((v) => v.id !== venue.id)); say(`${place.name} is not saved any more`); } });
  const own = (venue: SavedVenue) => saved.find((v) => v.user_id === userId && ((venue.venue_id && v.venue_id === venue.venue_id) || key(v) === key(venue)));
  const isSaved = (venue: SavedVenue) => !!added[key(venue)] || !!own(venue);
  const openPlace = (venue: SavedVenue) => { const mine = own(venue); const by = list?.rows.find((r) => r.place_id === venue.id && r.photo_by);
    setDetail({ venue: mine ?? venue, owned: !!mine, credit: !mine && by ? { name: by.photo_by!, uri: by.photo_by_link ?? null } : null }); };
  /** A place straight from Google: saved like Quick Find's cards, onto the shared place, so the next person finds it here for free. */
  const saveGoogle = async ({ place, category }: FeedGoogle) => {
    const known = new Set(saved.map((v) => v.id)), startedAt = Date.now(), { venue, link } = toSave(place, category), row = await saveSharedVenue(venue, link);
    return { venue: row, existed: !madeBySave(row, known, startedAt) };
  };
  const openGoogle = (g: FeedGoogle) => { const { venue } = googleVenuePage(g.place, g.category, g.photo?.url ?? null), mine = own(venue); setDetail(mine ? { venue: mine, owned: true } : { venue, owned: false, credit: g.photo?.credit, google: g }); };
  const share = async (venue: SavedVenue) => {
    try { if (await shareOrCopy(venue.name, '', await venueShareUrl(venue)) === 'copied') say('Link copied'); } catch { say(`Couldn’t share ${venue.name}. Try again.`); }
  };

  const tags = wanted.tags, from = where.known ? where.coord : null, near = where.label === 'Near you' ? 'near you' : `near ${where.label}`;
  const items = useMemo(() => withPicks(list?.rows ?? [], picksFor(picks, where.coord, !!text, choices)), [list, picks, where.coord, text, choices]);
  const guesses = useMemo(() => searching ? placeGuesses(typed, mySuburbs) : [], [searching, typed, mySuburbs]), [recent, setRecent] = useState<string[]>([]);
  const words = typed.trim(), total = (list?.rows[0]?.total ?? 0) + mineToo.length, /** With Google's, which are on the page too. */ all = total + fromGoogle.length;
  const active = [...(asked.name ? [{ label: `“${asked.name}”`, off: () => without({ name: null }) }] : []), ...(asked.tag ? [{ label: tagLabel(asked.tag), off: () => without({ tag: null }) }] : []),
    ...(asked.kindLabel ? [{ label: asked.kindLabel, off: () => without({ kinds: [], kindLabel: null }) }] : []), ...asked.diets.map((d) => ({ label: dietLabel(d), off: () => without({ diets: asked.diets.filter((x) => x !== d) }) })),
    ...choices.diets.map((d) => ({ label: dietLabel(d), off: () => choose({ ...choices, diets: choices.diets.filter((x) => x !== d) }) })),
    ...choices.categories.map((c) => ({ label: CATEGORY_LABELS[c], off: () => choose({ ...choices, categories: choices.categories.filter((x) => x !== c) }) })), ...(choices.km ? [{ label: `${choices.km} km`, off: () => choose({ ...choices, km: null }) }] : [])];
  // Only a suburb was searched: it can be taken off too.
  if (!active.length && query.area) active.push({ label: query.area.label, off: () => { void search(''); } });
  const clear = () => { lookups.current++; setTyped(''); setQuery(NO_SEARCH); choose(NO_CHOICES); };
  /** The end of a search: a little further first, then the same words on TikTok, and what they find there comes back through Share. */
  const wider = query.area && !choices.km ? WIDER.find((n) => n > (query.km ?? 0)) : undefined, what = whatOf(asked);
  const widen = wider && <button type="button" className="btn-primary" onClick={() => { setQuery({ ...query, km: wider }); fresh(); }}><MapPin size={18} aria-hidden />Look within {wider} km</button>;
  const onTikTok = text && <><a className="btn-ai-soft h-12" href={tiktokSearch(text)} target="_blank" rel="noopener noreferrer"><Search size={18} aria-hidden />Search TikTok instead</a>
    <p className="text-small text-muted-foreground">Found one there? Share it to The Unsaved and we’ll save the place.</p></>;
  /** The end of what we know here. It searches Google by itself now, so there is no other page to go to (Quick Find, founder, 30 Dec 2026). */
  const elsewhere = <button type="button" className="btn-ai-soft h-12" onClick={() => setOpen('where')}><MapPin size={18} aria-hidden />Look somewhere else</button>;

  const googlePost = (g: FeedGoogle) => { const { venue } = googleVenuePage(g.place, g.category, null);
    return <li key={venue.id} className="min-w-0"><PlacePost venue={venue} about={about(venue, from)} google photoWanted loadPhoto={() => top.photoOf(g)} saved={isSaved(venue)} onSeen={() => markSeen(userId, venue)}
      onOpen={() => openGoogle(g)} onSave={() => void keep(venue, () => saveGoogle(g))} onPlan={() => onPlan(own(venue) ? savedCandidate(own(venue)!) : planFromGoogle(g.place, g.category))} /></li>; };
  const minePost = (venue: SavedVenue) => <li key={venue.id} className="min-w-0"><PlacePost venue={venue} about={about(venue, from, tags)} planFirst saved onSeen={() => markSeen(userId, venue)} onOpen={() => setDetail({ venue, owned: true })} onSave={() => {}} onPlan={() => onPlan(savedCandidate(venue))} onShare={() => void share(venue)} /></li>;
  /** After what is new: places from Google, then their own to go to, then what they have seen before. */
  const topUp = running && <>
    {!top.done && <li ref={top.end} aria-hidden className="-mb-7 h-0" />}
    {top.finding ? <li><FeedSkeleton label={`Finding more ${near}…`} /></li> : top.google.length > 0 && <FeedHeading title={`${count ? 'More' : 'Popular'} ${near}`} text="Save what you like, and this gets more like you." />}
    {!top.finding && top.google.map(googlePost)}
    {!top.finding && top.mine.length > 0 && <><FeedHeading title="Saved, not visited yet" text="Pick one and make it a plan." />
      {top.mine.map(minePost)}</>}
    {oldFrom && !top.finding && (top.google.length + top.mine.length > 0 ? <FeedHeading title="You’ve seen these before" />
      : <li className="grid justify-items-center gap-3 rounded-lg bg-muted px-4 py-6 text-center"><div><p className="text-heading">You’ve seen everything {near}</p><p className="mt-1 text-small text-muted-foreground">Look for new places, or keep going for ones you’ve seen before.</p></div>{elsewhere}</li>)}
  </>;
  const filled = running && (top.finding || !top.done || top.google.length + top.mine.length > 0) || mineToo.length > 0 || extra.finding || fromGoogle.length > 0;

  return <div className="ux-page !max-w-2xl pb-20">
    <FindHead onSide={onSide} />
    {/* It stays under the sides while the places scroll (founder, 28 Dec 2026), like Quick Find's. */}
    <div className="sticky top-[calc(env(safe-area-inset-top,0px)+3.75rem)] z-20 -mx-[18px] -mt-2 bg-background px-[18px] py-2 max-[360px]:-mx-3 max-[360px]:px-3 lg:-mx-8 lg:px-8">
    <form role="search" onSubmit={submit} className="flex h-[52px] items-stretch overflow-hidden rounded-md border border-input bg-card focus-within:ring-2 focus-within:ring-ring">
      <label className="flex min-w-0 flex-1 items-center gap-2 pl-3"><Search size={18} className="shrink-0 text-muted-foreground" aria-hidden /><span className="sr-only">Search for a food, a venue or a suburb</span>
        <input ref={box} value={typed} onChange={(e) => { setTyped(e.target.value); setSearching(true); }} onFocus={() => { setRecent(recentSearches()); setSearching(true); }} placeholder="Try “food in Sydney”" maxLength={100} autoComplete="off" enterKeyHint="search"
          className="h-full w-full min-w-0 bg-transparent text-base outline-none focus-visible:!outline-none focus-visible:!ring-0 focus-visible:!shadow-none placeholder:text-muted-foreground" /></label>
      {(typed || searching) && <button type="button" aria-label="Clear search" className="grid w-11 shrink-0 place-items-center text-muted-foreground" onClick={() => void search('')}><X size={18} aria-hidden /></button>}
      <button type="button" aria-label={`Where: ${where.label}. Change`} onClick={() => { setWhereError(''); setOpen('where'); }} className="flex max-w-[42%] shrink-0 items-center gap-1.5 border-l border-border px-3 text-small font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        <MapPin size={18} className="shrink-0" aria-hidden /><span className="truncate">{where.label}</span></button>
    </form></div>

    {searching ? <section aria-label="Search choices" className="mt-3">
      {words.length > 1 ? <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
        {guesses.map((g) => <Choice key={g.place} icon={g.what ? <Search size={18} /> : <MapPin size={18} />} title={g.what ? `${g.what} in ${g.place}` : `Everything in ${g.place}`} detail={g.what ? 'Every one we know there' : 'Food, bars and things to do'} onPick={() => void search(g.text)} />)}
        {guesses[0]?.what && <Choice icon={<MapPin size={18} />} title={`Everything in ${guesses[0].place}`} detail="Food, bars and things to do" onPick={() => void search(guesses[0].place)} />}
        {tagSuggestions(words).map((tag) => <Choice key={tag} icon={<Tag size={18} />} title={tagLabel(tag)} detail={`Places ${near}`} onPick={() => tag.startsWith('category:') ? only(tag.slice(9) as Category) : void search(tagLabel(tag))} />)}
        {saved.filter((v) => v.user_id === userId && v.name.toLowerCase().includes(words.toLowerCase())).slice(0, 3).map((v) => <Choice key={v.id} icon={<Bookmark size={18} />} title={v.name} detail={`Your saved place, ${suburbOf(v.address)}`} onPick={() => { setSearching(false); setTyped(text); setDetail({ venue: v, owned: true }); }} />)}
        <Choice icon={<Search size={18} />} title={`Places called “${words}”`} detail="Search by name" onPick={() => void search(words, true)} />
        {!guesses.length && <Choice icon={<MapPin size={18} />} title={finding ? 'Finding it…' : `Look around “${words}”`} detail="A suburb or postcode" onPick={() => { if (!finding) void suburb(words); }} />}
      </ul> : <div className="grid gap-4">
        {recent.length > 0 && <section aria-labelledby="searched-lately"><div className="flex min-h-11 items-center justify-between"><h2 id="searched-lately" className="text-label">Lately</h2><button type="button" className="btn-ghost btn-sm -mr-3" onClick={() => { forgetSearches(); setRecent([]); }}>Clear</button></div>
          <div className="flex flex-wrap gap-2">{recent.map((t) => <button key={t} type="button" className="btn-ai-soft min-w-0 max-w-full" onClick={() => void search(t)}><History size={16} className="shrink-0" aria-hidden /><span className="truncate">{t}</span></button>)}</div></section>}
        <section aria-labelledby="search-ideas"><h2 id="search-ideas" className="text-label">Ideas</h2><div className="mt-2 flex flex-wrap gap-2">{IDEAS.map((idea) => <button key={idea} type="button" className="btn-ai-soft" onClick={() => void search(idea)}>{idea}</button>)}</div></section></div>}
    </section> : <>
      {/* On a search or filter, what is chosen takes Quick Find's place, so the first photo stays high. */}
      <div className="mb-3 mt-1 flex items-start gap-2">
        {active.length ? <div className="flex min-w-0 flex-1 flex-wrap gap-2">{active.map((a) => <button key={a.label} type="button" onClick={a.off} aria-label={`Take off ${a.label}`} className="btn-ai-soft min-w-0 max-w-full px-4"><span className="truncate">{a.label}</span><X size={16} className="shrink-0" aria-hidden /></button>)}</div>
          : null}
        <button type="button" className={active.length ? 'btn-ai-soft shrink-0' : 'btn-ai-soft flex-1'} aria-label={howMany(choices) ? `Filter, ${howMany(choices)} on` : 'Filter'} onClick={() => setOpen('filter')}><SlidersHorizontal size={18} aria-hidden />Filter</button>
      </div>
      <h2 role={plain ? undefined : 'status'} className={plain ? 'sr-only' : 'mb-2 text-label'}>{!plain && all ? `${all} ${all === 1 ? 'place' : 'places'}` : 'Places'} {near}</h2>
      {asked.missed.length > 0 && <p className="-mt-1 mb-3 text-small text-muted-foreground">We can’t check “{asked.missed.join('”, “')}” yet.</p>}

      {!list && failed !== 'all' ? <FeedSkeleton label="Finding places…" /> : !count && !filled ? failed ? <LoadError onRetry={() => void load()} />
        : <EmptySide picture={<PlacesToCome />} title={query.area ? `No ${asked.name ? what : what?.toLowerCase() ?? 'places'} ${near} yet` : !plain ? 'Nothing like that yet' : `Nothing saved ${near} yet`} text={!plain ? wanted.diets.length ? `Nobody has marked one ${wanted.diets.map((d) => dietLabel(d).toLowerCase()).join(' and ')} ${near} yet.` : `Nobody on The Unsaved has saved one ${near}.` : 'Look somewhere else, or be the first to find something here.'}>
          {widen || (text && (asked.name || query.area) ? <button type="button" className="btn-primary" onClick={clear}>{howMany(choices) ? 'Clear search and filter' : 'Clear search'}</button> : null)}{text && !howMany(choices) ? onTikTok : !plain ? <button type="button" className="btn-ai-soft h-12" onClick={clear}>Clear search and filter</button> : <button type="button" className="btn-ai-soft h-12" onClick={() => setOpen('where')}><MapPin size={18} aria-hidden />Look somewhere else</button>}</EmptySide>
      : <><ul ref={shelf} aria-label="Places for you" className={`place-feed grid gap-7 ${plain ? '' : 'place-feed-found'}`}>
        {mineToo.length > 0 && <><FeedHeading title="In your places" />{mineToo.map(minePost)}{count > 0 && <FeedHeading title={`More ${near}`} />}</>}
        {items.map((item) => {
        if ('pick' in item) { const { venue, sample } = item.pick;
          return <li key={item.id} className="min-w-0"><PlacePost venue={venue} label={sample ? 'Sponsored. Sample: not a real place' : 'Sponsored'}
            about={about(venue, from)} saved={isSaved(venue)} onOpen={() => setPick(item.pick)} onSave={() => void keep(venue)} onPlan={() => onPlan(savedCandidate(venue))} /></li>; }
        const { place } = item, venue = placeVenue(place);
        return <Fragment key={item.id}>
          {item.id === oldFrom && topUp}
          <li className="min-w-0"><PlacePost venue={venue} label={labelOf(place, needs)} credit={place.photo_by ? { name: place.photo_by, uri: place.photo_by_link ?? null } : null} photoWanted={place.photo_checked === false} onSeen={() => markPlaceSeen(userId, place.place_id)} onProblem={(reason) => void wrong(place, reason)} about={about(venue, from, tags)} saved={item.place.is_mine && !own(venue) ? true : isSaved(venue)}
          social={{ id: item.place.place_id, liked: item.place.liked, likes: item.place.likes, reviews: item.place.reviews, stars: item.place.stars }} onSocial={(to) => change(item.place.place_id, to)} onHide={() => void hide(item.place)} onSay={say}
          onOpen={() => openPlace(venue)} onSave={() => void keep(venue)} onPlan={() => onPlan(savedCandidate(own(venue) ?? venue))} onShare={() => void share(venue)} /></li></Fragment>;
      })}{!oldFrom && topUp}
        {extra.finding ? <li><FeedSkeleton label={`Finding more ${near}…`} /></li> : fromGoogle.length > 0 && <><FeedHeading title={`${total ? 'More' : 'New'} places ${near}`} text={total ? undefined : 'Nobody on The Unsaved has saved one here yet.'} />{fromGoogle.map(googlePost)}</>}</ul>
      <div ref={end} className="mt-8 grid justify-items-center gap-3 text-center">
        {failed ? <><p role="alert" className="text-small">{failed === 'more' ? 'More places could not be loaded.' : 'These could not be refreshed.'} Check your connection.</p><button type="button" className="btn-ai-soft" onClick={() => void (failed === 'more' ? loadMore() : load())}>Try again</button></>
          : more ? <button type="button" className="btn-ai-soft" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? 'Finding more…' : 'Show more'}</button>
          : <><img src={quokkaArt(look.id, 'wave')} alt="" className="h-24 w-auto" /><p className="text-label">{what && !asked.name ? `That’s all the ${what.toLowerCase()} we know ${near}` : `That’s every place ${near}`}</p>{text ? <div className="grid w-full max-w-sm gap-2">{widen}{onTikTok}</div> : elsewhere}</>}
      </div></>}
    </>}

    {open === 'filter' && <PlaceFilter choices={choices} near={where.label === 'Near you' ? 'you' : where.label} needs={needs} avoid={avoid} count={countDraft} filledUnder={ENOUGH_PLACES} onClose={() => setOpen(null)} onDone={(next, never) => void filtered(next, never)} />}
    {open === 'where' && <WhereWindow busy={finding} error={whereError} onClose={() => setOpen(null)} onHere={() => void here()} onSuburb={(t) => void suburb(t)} />}
    {pick && <PickPage pick={pick} saved={isSaved(pick.venue)} onBack={() => setPick(null)} onSave={() => void keep(pick.venue)} onPlan={() => onPlan(savedCandidate(pick.venue))} />}
    {detail && <VenueDetails venue={detail.venue} owned={detail.owned} photoCredit={detail.credit} checkAddress={detail.owned} {...(detail.google ? { saveVenue: () => saveGoogle(detail.google!), shareLink: async () => toSave(detail.google!.place, detail.google!.category).link } : {})} onClose={() => setDetail(null)} onSocial={(to) => { const id = detail.venue.venue_id; if (id) change(id, to); }} onPlan={() => onPlan(detail.google ? planFromGoogle(detail.google.place, detail.google.category) : savedCandidate(detail.venue))}
      onSaved={(venue) => { setDetail((d) => d && { ...d, venue }); setSaved((all) => all.map((v) => v.id === venue.id ? venue : v)); }} onCopied={(venue) => { setAdded((all) => ({ ...all, [key(detail.venue)]: true, [key(venue)]: true })); setSaved((all) => [...all.filter((v) => v.id !== venue.id), venue]); }}
      related={saved} onOpenVenue={openPlace} />}
    {note.floating()}
  </div>;
}
