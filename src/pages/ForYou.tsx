import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Bookmark, MapPin, Search, SlidersHorizontal, Star, Tag, X, Zap } from 'lucide-react';
import { FindHead, type DiscoverSide } from '../components/DiscoverHead';
import { EmptySide, PlacesToCome } from '../components/EmptySide';
import { LoadError } from '../components/LoadError';
import { FeedSkeleton } from '../components/PageSkeleton';
import { PickPage } from '../components/PickPage';
import { PlaceFilter, WhereWindow } from '../components/PlaceFilter';
import { PlacePost, type Social } from '../components/PlacePost';
import { Choice } from '../components/QuickFind';
import { useLook } from '../components/ThemeProvider';
import { VenueDetails } from '../components/VenueDetails';
import { useAuth } from '../context/AuthContext';
import { useCachedState } from '../lib/cache';
import { NO_CHOICES, POPULAR, about, dietLabel, howMany, onGoogle, picksFor, placeVenue, searchFor, why, withPicks, type Choices } from '../lib/discoverPlaces';
import { lookupSuburb, searchFailure, tidyLocationError } from '../lib/findSuburb';
import { locateUser, quietLocation, type Coord } from '../lib/geolocation';
import { shareOrCopy } from '../lib/invite';
import { quokkaArt } from '../lib/looks';
import { usePicks, type Pick } from '../lib/picks';
import { savedCandidate, type PlannerVenue } from '../lib/planner';
import { kmFrom, placeKey, readPlace, rememberPlace, roughOrigin, shortPlace, type QuickView } from '../lib/quickFind';
import { venueShareUrl } from '../lib/venuePage';
import { suburbOf } from '../lib/shortPlace';
import { locateFromSaves, suburbsOf } from '../lib/suburbs';
import { fetchAvoid, saveAvoid, setPlaceHidden } from '../lib/placeSocial';
import { PLACES_PAGE, fetchForYou, fetchSavedVenues, type ForYouPlace, type SavedVenue } from '../lib/supabase';
import { CATEGORY_LABELS, tagLabel, tagSuggestions, type Category } from '../lib/taxonomy';
import { useBackToClose } from '../lib/useBackToClose';
import { useKeepPlace } from '../lib/useKeepPlace';
import { useUndoNote } from '../lib/undoNote';

type Where = { coord: Coord; label: string; /** We know this is where they want to look, so distances mean something. */ known: boolean };
/** Until they say where: Sydney is where the app starts. No question before the first place. */
const SYDNEY: Where = { coord: { lat: -33.8688, lon: 151.2093 }, label: 'Sydney', known: false };
const MOVED_KM = 2;
const startWhere = (userId?: string): Where => {
  const last = readPlace(userId);
  return last?.source === 'suburb' ? { coord: last.coord, label: shortPlace(last.label), known: true } : last?.coord ? { coord: last.coord, label: 'Near you', known: true } : SYDNEY;
};
/** What was searched and chosen, so going to Friends and back keeps it. Tapping Discover in the menu starts again. */
let kept = { who: '', text: '', choices: NO_CHOICES };

/**
 * For you, the first side of Discover (founder, 27 Dec 2026): places from what everyone saves, the ones this person is most likely to
 * want first, one under the other, for as long as there are any. Nobody is named: it says what it was chosen for, not who saved it. A search, a suburb and one Filter button on top. Free: Google is asked only for a suburb we have not looked up
 * before, or in Quick Find, which is where the end of the list leads.
 */
export function ForYouPage({ visit, onSide, onPlan, onQuickFind }: {
  /** Changes when Discover is tapped in the menu again. */ visit: number; onSide: (side: DiscoverSide) => void; onPlan: (venue: PlannerVenue) => void;
  /** New places from Google, for what was being looked for. */ onQuickFind: (start?: QuickView) => void;
}) {
  const { session, dietaryPreferences: needs } = useAuth(), userId = session?.user.id, { look } = useLook(), who = `${userId}:${visit}`;
  if (kept.who !== who) kept = { who, text: '', choices: NO_CHOICES };
  const [typed, setTyped] = useState(kept.text), [text, setText] = useState(kept.text), [choices, setChoices] = useState<Choices>(kept.choices), [searching, setSearching] = useState(false);
  const [where, setWhere] = useState(() => startWhere(userId)), [finding, setFinding] = useState(false), [whereError, setWhereError] = useState('');
  const [open, setOpen] = useState<'filter' | 'where' | null>(null), [detail, setDetail] = useState<{ venue: SavedVenue; owned: boolean } | null>(null), [pick, setPick] = useState<Pick | null>(null);
  const plain = !text && !howMany(choices), box = useRef<HTMLInputElement>(null);
  // Only the first page of the plain feed is kept on the phone.
  const [front, setFront] = useCachedState<{ at: string; rows: ForYouPlace[] } | null>('for-you:places', null);
  const at = `${roughOrigin(where.coord).lat},${roughOrigin(where.coord).lon}`;
  const [list, setList] = useState<{ rows: ForYouPlace[]; more: boolean } | null>(() => plain && front?.at === at ? { rows: front.rows, more: false } : null);
  const [failed, setFailed] = useState<'all' | 'more' | null>(null), [loadingMore, setLoadingMore] = useState(false);
  const [saved, setSaved] = useCachedState<SavedVenue[]>('venues', []), [added, setAdded] = useState<Record<string, true>>({});
  const [avoid, setAvoid] = useState<string[] | null>(null);
  const { picks } = usePicks(), note = useUndoNote(), { say } = note, run = useRef(0), end = useRef<HTMLDivElement>(null);
  kept.text = text; kept.choices = choices;

  const ask = useCallback((shown: string[]) => fetchForYou(roughOrigin(where.coord), { ...searchFor(text), categories: choices.categories, diets: choices.diets, km: choices.km, mine: !plain, shown }), [where.coord, text, choices, plain]);
  const load = useCallback(async () => {
    const mine = ++run.current;
    setFailed(null); setLoadingMore(false);
    try {
      const rows = await ask([]);
      if (mine !== run.current) return;
      setList({ rows, more: rows.length === PLACES_PAGE });
      if (plain) setFront({ at, rows });
    } catch { if (mine === run.current) setFailed('all'); }
  }, [ask, plain, at, setFront]);
  useEffect(() => { const latest = run; void load(); return () => { latest.current++; }; }, [load]);
  /** Something else was asked for: the old answer goes, so nobody reads it as the new one. */
  const fresh = () => { setList(null); window.scrollTo?.({ top: 0, behavior: 'instant' }); };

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
    quietLocation().then((coord) => { if (live && coord) setWhere((now) => now.label === 'Near you' && (kmFrom(now.coord, coord) ?? 0) <= MOVED_KM ? now : { coord, label: 'Near you', known: true }); }, () => {});
    return () => { live = false; };
  }, [userId]);

  const goTo = (next: Where) => { setWhere(next); setOpen(null); setWhereError(''); setSearching(false); fresh(); };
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
  const search = (words: string) => { setTyped(words); setSearching(false); box.current?.blur(); if (words !== text) { setText(words); fresh(); } };
  const choose = (next: Choices) => { setOpen(null); setChoices(next); fresh(); };
  /** From the Filter window: what they never want is kept with their account first, so the new list already leaves it out. */
  const filtered = async (next: Choices, never: string[] | null) => {
    if (never && avoid && userId && [...never].sort().join() !== [...avoid].sort().join()) {
      setOpen(null); fresh();
      try { await saveAvoid(userId, never); setAvoid(never); } catch { say('Couldn’t save what you never want. Try again.'); }
    }
    choose({ ...next });
  };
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
  const only = (category: Category) => { setTyped(''); setText(''); setSearching(false); setChoices({ ...choices, categories: [category] }); fresh(); };
  const submit = (e: FormEvent) => { e.preventDefault(); search(typed.trim()); };
  useBackToClose(searching || !!detail || !!pick, () => { if (detail) setDetail(null); else if (pick) setPick(null); else { setSearching(false); setTyped(text); box.current?.blur(); } });

  const key = (v: { name: string; address: string }) => placeKey(v);
  const keep = useKeepPlace({ userId, say, onKept: (place, venue) => { setAdded((all) => ({ ...all, [key(place)]: true })); setSaved((all) => [...all.filter((v) => v.id !== venue.id), venue]); },
    onUndone: (place, venue) => { setAdded((all) => { const rest = { ...all }; delete rest[key(place)]; return rest; }); setSaved((all) => all.filter((v) => v.id !== venue.id)); say(`${place.name} is not saved any more`); } });
  const own = (venue: SavedVenue) => saved.find((v) => v.user_id === userId && ((venue.venue_id && v.venue_id === venue.venue_id) || key(v) === key(venue)));
  const isSaved = (venue: SavedVenue) => !!added[key(venue)] || !!own(venue);
  const openPlace = (venue: SavedVenue) => { const mine = own(venue); setDetail({ venue: mine ?? venue, owned: !!mine }); };
  const share = async (venue: SavedVenue) => {
    try { if (await shareOrCopy(venue.name, '', await venueShareUrl(venue)) === 'copied') say('Link copied'); } catch { say(`Couldn’t share ${venue.name}. Try again.`); }
  };

  const tags = searchFor(text).tags, from = where.known ? where.coord : null, near = where.label === 'Near you' ? 'near you' : `near ${where.label}`;
  const items = useMemo(() => withPicks(list?.rows ?? [], picksFor(picks, where.coord, text, choices)), [list, picks, where.coord, text, choices]);
  const words = typed.trim(), total = list?.rows[0]?.total ?? 0;
  const active = [...(text ? [{ label: tags ? tagLabel(tags[0]) : `“${text}”`, off: () => { search(''); } }] : []), ...choices.diets.map((d) => ({ label: dietLabel(d), off: () => choose({ ...choices, diets: choices.diets.filter((x) => x !== d) }) })),
    ...choices.categories.map((c) => ({ label: CATEGORY_LABELS[c], off: () => choose({ ...choices, categories: choices.categories.filter((x) => x !== c) }) })), ...(choices.km ? [{ label: `${choices.km} km`, off: () => choose({ ...choices, km: null }) }] : [])];
  const clear = () => { setTyped(''); setText(''); choose(NO_CHOICES); };
  const google = <button type="button" className={count ? 'btn-ai-soft h-12' : 'btn-primary'} onClick={() => onQuickFind(onGoogle(text, choices))}><Zap size={18} aria-hidden />Find new places in Quick Find</button>;

  return <div className="ux-page !max-w-2xl pb-20">
    <FindHead onSide={onSide} />
    <form role="search" onSubmit={submit} className="flex h-[52px] items-stretch overflow-hidden rounded-md border border-input bg-card focus-within:ring-2 focus-within:ring-ring">
      <label className="flex min-w-0 flex-1 items-center gap-2 pl-3"><Search size={18} className="shrink-0 text-muted-foreground" aria-hidden /><span className="sr-only">Search for a food, a venue or a suburb</span>
        <input ref={box} value={typed} onChange={(e) => { setTyped(e.target.value); setSearching(true); }} onFocus={() => setSearching(true)} placeholder="Matcha, pho, a venue" maxLength={100} autoComplete="off" enterKeyHint="search"
          className="h-full w-full min-w-0 bg-transparent text-base outline-none focus-visible:!outline-none focus-visible:!ring-0 focus-visible:!shadow-none placeholder:text-muted-foreground" /></label>
      {(typed || searching) && <button type="button" aria-label="Clear search" className="grid w-11 shrink-0 place-items-center text-muted-foreground" onClick={() => search('')}><X size={18} aria-hidden /></button>}
      <button type="button" aria-label={`Where: ${where.label}. Change`} onClick={() => { setWhereError(''); setOpen('where'); }} className="flex max-w-[42%] shrink-0 items-center gap-1.5 border-l border-border px-3 text-small font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        <MapPin size={18} className="shrink-0" aria-hidden /><span className="truncate">{where.label}</span></button>
    </form>

    {searching ? <section aria-label="Search choices" className="mt-3">
      {words.length > 1 ? <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
        {tagSuggestions(words).map((tag) => <Choice key={tag} icon={<Tag size={18} />} title={tagLabel(tag)} detail={`Places ${near}`} onPick={() => tag.startsWith('category:') ? only(tag.slice(9) as Category) : search(tagLabel(tag))} />)}
        {saved.filter((v) => v.user_id === userId && v.name.toLowerCase().includes(words.toLowerCase())).slice(0, 3).map((v) => <Choice key={v.id} icon={<Bookmark size={18} />} title={v.name} detail={`Your saved place, ${suburbOf(v.address)}`} onPick={() => { setSearching(false); setTyped(text); setDetail({ venue: v, owned: true }); }} />)}
        <Choice icon={<Search size={18} />} title={`Places called “${words}”`} detail="Saved by people on The Unsaved" onPick={() => search(words)} />
        <Choice icon={<MapPin size={18} />} title={finding ? 'Finding it…' : `Look around “${words}”`} detail="A suburb or postcode" onPick={() => { if (!finding) void suburb(words); }} />
      </ul> : <><h2 className="text-label">Try one of these</h2><div className="mt-2 flex flex-wrap gap-2">{POPULAR.map((tag) => <button key={tag} type="button" className="btn-ai-soft" onClick={() => search(tagLabel(tag))}>{tagLabel(tag)}</button>)}</div></>}
    </section> : <>
      <div className="mb-3 mt-2 flex items-center gap-2">
        <h2 role={active.length ? 'status' : undefined} className="min-w-0 flex-1 text-label">{active.length && count ? `${total} ${total === 1 ? 'place' : 'places'}` : 'Places'} {near}</h2>
        <button type="button" className="btn-ai-soft shrink-0" aria-label={howMany(choices) ? `Filter, ${howMany(choices)} on` : 'Filter'} onClick={() => setOpen('filter')}><SlidersHorizontal size={18} aria-hidden />Filter</button>
      </div>
      {active.length > 0 && <div className="mb-4 flex flex-wrap gap-2">{active.map((a) => <button key={a.label} type="button" onClick={a.off} aria-label={`Take off ${a.label}`} className="btn-ai-soft min-w-0 max-w-full px-4"><span className="truncate">{a.label}</span><X size={16} className="shrink-0" aria-hidden /></button>)}</div>}

      {!list && failed !== 'all' ? <FeedSkeleton label="Finding places…" /> : !count ? failed ? <LoadError onRetry={() => void load()} />
        : <EmptySide picture={<PlacesToCome />} title={active.length ? 'Nothing like that yet' : `Nothing saved ${near} yet`} text={active.length ? choices.diets.length ? `Nobody has marked one ${choices.diets.map((d) => dietLabel(d).toLowerCase()).join(' and ')} ${near} yet.` : `Nobody on The Unsaved has saved one ${near}.` : 'Look somewhere else, or be the first to find something here.'}>
          {google}{active.length ? <button type="button" className="btn-ai-soft h-12" onClick={clear}>Clear search and filter</button> : <button type="button" className="btn-ai-soft h-12" onClick={() => setOpen('where')}><MapPin size={18} aria-hidden />Look somewhere else</button>}</EmptySide>
      : <><ul aria-label="Places for you" className="grid gap-7">{items.map((item) => {
        if ('pick' in item) { const { venue, sample } = item.pick;
          return <li key={item.id} className="min-w-0"><PlacePost venue={venue} face={<span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-ai-soft text-ai"><Star size={18} /></span>} title="Our picks" line={sample ? 'Sample: not a real place' : 'Paid to be here'} badge="Sponsored"
            about={about(venue, from)} saved={isSaved(venue)} onOpen={() => setPick(item.pick)} onSave={() => void keep(venue)} onPlan={() => onPlan(savedCandidate(venue))} /></li>; }
        const venue = placeVenue(item.place), reason = why(item.place, needs);
        return <li key={item.id} className="min-w-0"><PlacePost venue={venue} title={reason.title} line={reason.line} about={about(venue, from, tags)} saved={item.place.is_mine && !own(venue) ? true : isSaved(venue)}
          face={<img src="/brand/orbit-standalone.webp" alt="" className="size-9 shrink-0 object-contain" />}
          social={{ id: item.place.place_id, liked: item.place.liked, likes: item.place.likes, reviews: item.place.reviews, stars: item.place.stars }} onSocial={(to) => change(item.place.place_id, to)} onHide={() => void hide(item.place)} onProblem={say}
          onOpen={() => openPlace(venue)} onSave={() => void keep(venue)} onPlan={() => onPlan(savedCandidate(own(venue) ?? venue))} onShare={() => void share(venue)} /></li>;
      })}</ul>
      <div ref={end} className="mt-8 grid justify-items-center gap-3 text-center">
        {failed ? <><p role="alert" className="text-small">{failed === 'more' ? 'More places could not be loaded.' : 'These could not be refreshed.'} Check your connection.</p><button type="button" className="btn-ai-soft" onClick={() => void (failed === 'more' ? loadMore() : load())}>Try again</button></>
          : more ? <button type="button" className="btn-ai-soft" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? 'Finding more…' : 'Show more'}</button>
          : <><img src={quokkaArt(look.id, 'wave')} alt="" className="h-24 w-auto" /><p className="text-label">That’s every place {near}</p>{google}</>}
      </div></>}
    </>}

    {open === 'filter' && <PlaceFilter choices={choices} near={where.label === 'Near you' ? 'you' : where.label} needs={needs} avoid={avoid} onClose={() => setOpen(null)} onDone={(next, never) => void filtered(next, never)} />}
    {open === 'where' && <WhereWindow busy={finding} error={whereError} onClose={() => setOpen(null)} onHere={() => void here()} onSuburb={(t) => void suburb(t)} />}
    {pick && <PickPage pick={pick} saved={isSaved(pick.venue)} onBack={() => setPick(null)} onSave={() => void keep(pick.venue)} onPlan={() => onPlan(savedCandidate(pick.venue))} />}
    {detail && <VenueDetails venue={detail.venue} owned={detail.owned} checkAddress={detail.owned} onClose={() => setDetail(null)} onSocial={(to) => { const id = detail.venue.venue_id; if (id) change(id, to); }} onPlan={() => onPlan(savedCandidate(detail.venue))}
      onSaved={(venue) => { setDetail((d) => d && { ...d, venue }); setSaved((all) => all.map((v) => v.id === venue.id ? venue : v)); }} onCopied={(venue) => { setAdded((all) => ({ ...all, [key(detail.venue)]: true })); setSaved((all) => [...all.filter((v) => v.id !== venue.id), venue]); }}
      related={saved} onOpenVenue={openPlace} />}
    {note.node && <div className="fixed inset-x-4 bottom-[calc(7.5rem+env(safe-area-inset-bottom,0px))] z-40 mx-auto max-w-xl">{note.node}</div>}
  </div>;
}
