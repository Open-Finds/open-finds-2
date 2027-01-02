import { Suspense, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { ArrowRight, Bookmark, CalendarDays, CalendarPlus, Compass, Images, Link2, Plus, Shuffle } from 'lucide-react';
import { BrandWordmark } from '../components/BrandWordmark';
import { Cover, FriendsRow, InviteRow, MemoryTile, RequestRow, PhotoTile, RankingTile, SoftTile, WeekTile, type HomePlan } from '../components/HomeTiles';
import { LoadError } from '../components/LoadError';
import { OfflineNote } from '../components/OfflineNote';
import { PerchedQuokka, QuokkaLoading } from '../components/Quokka';
import { SwipeTile } from '../components/SwipeTile';
import { UnsavedTile } from '../components/UnsavedTile';
import { lazyPage } from '../lib/lazyPage';
import { VenueThumb } from '../components/VenueThumb';
import { useAuth } from '../context/AuthContext';
import { shortDay } from '../lib/albums';
import { placeVenue, placesSeen } from '../lib/discoverPlaces';
import { eventStart, isAllDay } from '../lib/allDay';
import { hasCached, useCachedState, useOnline, useRefreshOnReturn } from '../lib/cache';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { gridStyle, placeTiles, spotProps, useHomeLayout, type Tile, type WidgetId } from '../lib/homeLayout';
import { savedWhen, tagOf, whenOf } from '../lib/homeWords';
import { readMyRsvp } from '../lib/myRsvp';
import { isUndecided } from '../lib/noDate';
import { addDays, isUpcoming } from '../lib/planDays';
import { localDate, type PlannerMode } from '../lib/planner';
import { distanceLabel, kmFrom, markSeen, placeKey, readPlace, roughOrigin, freshFirst, homeFind, recentlySeen } from '../lib/quickFind';
import { suburbOf } from '../lib/shortPlace';
import {
  fetchAlbumHighlights, fetchAllPlans, fetchInvitedPlanIds, fetchMyMemories, fetchPlansByIds, fetchRsvps, fetchRsvpsForPlans, fetchSavedPlanIds, fetchSavedVenues, fetchStops, fetchStopsForPlans, fetchForYou, saveSeenTips,
  sortStops, type AlbumHighlight, type FriendActivity, type Plan, type Rsvp, type SavedVenue, type SharedDetails,
} from '../lib/supabase';
import { categoryOf } from '../lib/taxonomy';
import { formatTime } from '../lib/time';
import { keepSeenTips, seenTips, TAPPED_QUOKKA, TIPS_OFF } from '../lib/tips';
import { useHold } from '../lib/useHold';

// Opened from Home, not part of what it shows first.
const VenueDetails = lazyPage(() => import('../components/VenueDetails').then((m) => m.VenueDetails));
const HomeEdit = lazyPage(() => import('../components/HomeEdit').then((m) => m.HomeEdit));

/** What a plan's card needs from its stops and answers. */
type Extra = { time: string; going: Rsvp[] | null; photo?: string | null };
/** One round symbol in a tile's top right corner, where Discover has its bookmark. It looks 40px and is 44 to tap. */
const CORNER = "photo-round photo-chip absolute right-1.5 top-1.5";
/** With fewer than this from other people, my own unvisited places join in. */
const FEW_FINDS = 6;
/** Cards to swipe in one tile: more than five and people stop looking. */
const SWIPES = 5;
/** With fewer saved places than this, Home offers Paste a link. */
const FEW_PLACES = 3;

const isMe = (r: Rsvp, userId?: string, name?: string | null) => r.auth_uid ? r.auth_uid === userId : !!name && r.name.trim().toLowerCase() === name.trim().toLowerCase();
/** What I said to an invitation: on this phone, on another one, or (an older answer) by my name. Undefined: nothing yet. */
function myAnswer(planId: string, rsvps: Rsvp[], userId?: string, name?: string | null) {
  const here = readMyRsvp(planId);
  if (here) return here.status;
  const mine = rsvps.filter((r) => isMe(r, userId, name));
  const last = mine[mine.length - 1]?.status;
  return last === 'pending' ? undefined : last;
}
const byDate = (a: Plan, b: Plan) => a.date.localeCompare(b.date);
const unique = (plans: Plan[]) => [...new Map(plans.map((plan) => [plan.id, plan])).values()];

/**
 * Home with live tiles (founder, 26 Dec 2026): something real from every page, on one screen. Invitations waiting for an answer
 * come first, then the next five plans, friends, the five places saved last, somewhere new, the latest album, the week and how
 * many places they have visited. With no plan, a saved place takes the big spot and offers one. Nothing here asks Google or AI for anything.
 * That is our own Home: everyone can choose what is on theirs, in what order and how big (Edit Home in Settings, or hold any tile).
 */
export function HomeDashboard({ onPlan, onDiscover, onEvent, onEvents, onSave, onAlbum, onAlbums, onNotifications, unreadCount, editing: startEditing = false, onEdited }: {
  onPlan: (mode?: PlannerMode, seed?: SavedVenue) => void;
  /** Discover's For you. */ onDiscover: () => void; onEvent: (id: string) => void; onEvents: () => void; onSave: () => void; onAlbum: (id: string) => void; onAlbums: () => void;
  onNotifications: () => void; unreadCount: number;
  /** Opened from Settings to change it. */ editing?: boolean; onEdited?: () => void;
}) {
  const { displayName, session } = useAuth();
  const user = session?.user, userId = user?.id;
  const [detail, setDetail] = useState<SavedVenue | null>(null);
  const tipsSeen = user ? seenTips(user) : null;
  /** They know the quokka has tips now: it stops asking, on their other phones too. */
  const quokkaTapped = () => {
    if (!user || !tipsSeen || tipsSeen.has(TAPPED_QUOKKA)) return;
    const seen = new Set([...tipsSeen, TAPPED_QUOKKA]);
    keepSeenTips(user.id, seen);
    void saveSeenTips([...seen]).catch(() => {});
  };
  // Kept on the phone (founder, 8 Dec): Home shows the last copy at once and refreshes behind it. "venues" is the copy Discover keeps.
  const [venues, setVenues] = useCachedState<SavedVenue[]>('venues', []);
  const [plans, setPlans] = useCachedState<HomePlan[]>('home:plans', []);
  const [invites, setInvites] = useCachedState<Plan[]>('home:invites', []);
  /** A friend request was answered on Home: the Friends tile counts again. */
  const [friendsChanged, setFriendsChanged] = useState(0);
  const [found, setFound] = useCachedState<SavedVenue[]>('home:find', []);
  const [memory, setMemory] = useCachedState<FriendActivity | null>('home:memory', null);
  const [extras, setExtras] = useCachedState<Record<string, Extra>>('home:extras', {});
  const kept = () => hasCached('home:plans') && hasCached('venues');
  const [state, setState] = useState<'loading' | 'ready' | 'error'>(() => kept() ? 'ready' : 'loading');
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  /** Rises when what is on screen first has come: then the rest is fetched. */
  const [later, setLater] = useState(0);
  const [another, setAnother] = useState(0);
  const online = useOnline();
  const { tiles, change } = useHomeLayout(user), [editing, setEditing] = useState<'edit' | 'add' | null>(startEditing ? 'edit' : null);
  // One thing moves at a time: first The Unsaved tile shows how to swipe it, then the quokka asks to be tapped.
  const [quokkaWaits] = useState(() => tiles.some((tile) => tile.id === 'find') ? 7000 : 900);
  const uses = (id: WidgetId) => !!editing || tiles.some((tile) => tile.id === id);
  const [rankings, setRankings] = useCachedState<AlbumHighlight[]>('home:rankings', []), [albumNames, setAlbumNames] = useCachedState<Record<string, string>>('home:albums', {});
  const [showing, setShowing] = useState(() => homeFind.now?.userId === userId ? homeFind.now?.venue : undefined);
  const hold = useHold(() => {}, () => setEditing('edit'));
  /** Not in a window that a tile opened: React sends those here too. */
  /** The stops and answers that came with plans shared with me, so they are not asked for again. */
  const shared = useRef<SharedDetails>(new Map());
  /** Rises each time the plans have come: a plan shared with me brings its stops and answers with it, so those wait for that. */
  const [answered, setAnswered] = useState(0), asking = useRef('');
  const inPage = (e: SyntheticEvent) => e.currentTarget.contains(e.target as Node);

  useEffect(() => {
    let live = true;
    setRefreshFailed(false);
    const venuesDone = fetchSavedVenues().then((saved) => { if (live) setVenues(saved); });
    const plansDone = (async () => {
      const [own, invitedIds, savedIds] = await Promise.all([fetchAllPlans(), fetchInvitedPlanIds(), fetchSavedPlanIds()]);
      const mine = new Set(own.map((plan) => plan.id)), asked = new Set(invitedIds.filter((id) => !mine.has(id)));
      const details: SharedDetails = new Map();
      const others = (await fetchPlansByIds([...new Set([...invitedIds, ...savedIds])].filter((id) => !mine.has(id)), details)).filter((plan) => isUpcoming(plan, localDate()));
      const invited = others.filter((plan) => asked.has(plan.id));
      // An answer that can't be read counts as given: better quiet than asking someone twice.
      const unread = invited.filter((plan) => !details.get(plan.id)?.rsvps.length).map((plan) => plan.id), known = unread.length ? await fetchRsvpsForPlans(unread).catch(() => null) : null;
      const answers = new Map(await Promise.all(invited.map(async (plan) => {
        const rsvps = details.get(plan.id)?.rsvps ?? known?.get(plan.id) ?? await fetchRsvps(plan.id).catch(() => null);
        return [plan.id, rsvps ? myAnswer(plan.id, rsvps, userId, displayName) ?? 'waiting' : 'in'] as const;
      })));
      if (!live) return;
      shared.current = details;
      setAnswered((count) => count + 1);
      setPlans(unique([...own, ...others.filter((plan) => !asked.has(plan.id) || answers.get(plan.id) === 'in').map((plan) => ({ ...plan, isGuest: true }))]).filter((plan) => !plan.canceled && isUpcoming(plan, localDate())).sort(byDate));
      setInvites(invited.filter((plan) => answers.get(plan.id) === 'waiting' && !plan.canceled).sort(byDate));
    })();
    // Extra: Home shows without it, so it waits until plans and places have come.
    void Promise.allSettled([venuesDone, plansDone]).then(() => live ? fetchMyMemories() : []).then((all) => { if (live) { const named = all.filter((item) => item.title); setAlbumNames(Object.fromEntries(named.map((item) => [item.item_id, item.title!]))); setMemory(named.find((item) => !item.is_own || !!item.people?.length) ?? named[0] ?? null); } }, () => {}).then(() => { if (live) setLater(retry + 1); });
    // Both, or someone with saved places could see "Save your first place" for a moment.
    Promise.all([venuesDone, plansDone]).then(() => { if (live) setState('ready'); }, () => {
      if (!live) return;
      // With a copy on screen, say so quietly instead of replacing it with an error.
      if (kept()) { setState('ready'); setRefreshFailed(true); } else setState('error');
    });
    return () => { live = false; };
  }, [retry, userId, displayName, setPlans, setInvites, setVenues, setMemory, setAlbumNames]);
  // Only for someone who has it on Home. The newest album first.
  const wantsRanks = uses('ranks');
  useEffect(() => {
    if (!wantsRanks || !later) return;
    let live = true;
    fetchAlbumHighlights().then((all) => { if (live) setRankings(all.filter((album) => album.best?.length)); }, () => {});
    return () => { live = false; };
  }, [wantsRanks, later, setRankings]);
  // Quietly up to date when the signal comes back or the app is reopened.
  useRefreshOnReturn(() => { homeFind.now = null; setShowing(undefined); setRetry((count) => count + 1); });

  // The copy may be from yesterday: past plans drop off straight away.
  const today = localDate(), next = plans.find((plan) => isUpcoming(plan, today)), waiting = invites.filter((plan) => isUpcoming(plan, today));
  // The next five, one swipe each. When each is, who is going and its photo come after; the last copy shows until then.
  const soon = plans.filter((plan) => isUpcoming(plan, today)), shownPlans = soon.slice(0, SWIPES), shownKey = JSON.stringify(shownPlans.map(({ id, start_time, end_time, isGuest }) => ({ id, start_time, end_time, isGuest })));
  useEffect(() => {
    const all = JSON.parse(shownKey) as Pick<HomePlan, 'id' | 'start_time' | 'end_time' | 'isGuest'>[], ids = all.map((plan) => plan.id), key = `${shownKey}${retry}`, mineAsked = asking.current === key;
    const asked = all.filter((plan) => plan.isGuest ? answered > 0 : !mineAsked);
    asking.current = key;
    if (!asked.length) return;
    const ask = asked.map((plan) => plan.id).filter((id) => !shared.current.has(id));
    void Promise.all([ask.length ? fetchStopsForPlans(ask).catch(() => null) : null, ask.length ? fetchRsvpsForPlans(ask).catch(() => null) : null]).then(([allStops, allRsvps]) => asked.forEach(async (plan) => {
      // None can mean they are hidden from a guest: asked again on its own, which can see a shared plan. All at the same time.
      const came = shared.current.get(plan.id);
      const some = <T,>(all: Map<string, T[]> | null, one: (id: string) => Promise<T[]>) => { const rows = all?.get(plan.id); return rows?.length || (all && !plan.isGuest) ? rows ?? [] : one(plan.id).catch(() => undefined); };
      const [stops, people] = came ? [came.stops, came.rsvps] : await Promise.all([some(allStops, fetchStops), some(allRsvps, fetchRsvps)]);
      // Something newer has been asked for since.
      if (asking.current !== key) return;
      const sorted = stops && sortStops(stops), start = sorted && !isAllDay(plan, sorted) ? eventStart(plan, sorted) : '';
      setExtras((prev) => {
        const old = prev[plan.id];
        const now: Extra = { time: !sorted ? old?.time ?? '' : start ? formatTime(start) : 'All day', going: people?.filter((rsvp) => rsvp.status === 'in') ?? old?.going ?? null, photo: sorted ? sorted.find((stop) => stop.photo_url)?.photo_url ?? null : old?.photo };
        return { ...Object.fromEntries(Object.entries(prev).filter(([id]) => ids.includes(id))), [plan.id]: now };
      });
    }));
  }, [shownKey, retry, answered, setExtras]);
  const photoOf = (plan: Plan) => plan.cover_url || extras[plan.id]?.photo;

  // One place a day, the same all day, from those not visited yet. One with a photo first, and never the photo the next plan already shows.
  const planPhoto = next && photoOf(next);
  const toTry = venues.filter((venue) => !venue.visited && (!planPhoto || venue.photo_url !== planPhoto)), pictured = toTry.filter((venue) => venue.photo_url), pool = pictured.length ? pictured : toTry;
  const place = pool.length ? pool[(Math.floor(Date.parse(today) / 86_400_000) + another) % pool.length] : undefined;
  const hero = tiles.some((tile) => tile.id === 'next' && tile.size === 'wide') && !next ? place : undefined;
  /** The big tile already asks for their first place. */
  const firstPlace = !venues.length && !next && tiles.some((tile) => tile.id === 'next' && tile.size === 'wide');
  const placeTile = (shown: SavedVenue, big: boolean, lifted = false, onShow = true, small = false) => {
    const Icon = CATEGORY_ICONS[categoryOf(shown)], plan = () => onPlan('saved', shown);
    return <PhotoTile big={big} stacked={big} lifted={lifted} className="size-full" plain={!shown.photo_url && !!shown.photo_checked_at} name={shown.name} label={big ? `Open ${shown.name}` : `Saved places, ${venues.length}. Open ${shown.name}`}
      title={big ? undefined : 'Saved places'} lines={big ? ['Nothing planned yet. This one?'] : [savedWhen(shown, today) || suburbOf(shown.address) || 'Saved']} icon={!small && <Icon size={big ? 52 : 44} strokeWidth={1.5} />} onClick={() => setDetail(shown)}
      action={big ? <div className="absolute inset-x-3 bottom-3 flex gap-2"><button type="button" className="btn-primary min-w-0 flex-1" aria-label={`Plan it at ${shown.name}`} onClick={plan}>Plan it<ArrowRight size={18} aria-hidden /></button>
        {pool.length > 1 && <button type="button" className="btn-ai-soft" onClick={() => setAnother(another + 1)}><Shuffle size={18} aria-hidden />Another</button>}</div>
        : <button type="button" className={CORNER} aria-label={`Plan it at ${shown.name}`} onClick={plan}><CalendarPlus size={19} aria-hidden /></button>}>
      <VenueThumb key={shown.id} venueId={shown.id} type={shown.type} photoUrl={shown.photo_url} checked={!!shown.photo_checked_at} canFetch={onShow && shown.user_id === userId} className="absolute inset-0 size-full rounded-none" />
    </PhotoTile>;
  };
  // The five saved last and not visited yet, without the one the big spot shows.
  const recent = toTry.filter((venue) => venue !== hero).sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')).slice(0, SWIPES);
  const places = recent.length ? recent : venues.filter((venue) => venue !== hero && (!planPhoto || venue.photo_url !== planPhoto)).slice(0, 1);

  /* The Unsaved's tile: somewhere new, chosen for them like Discover's For you, from what everyone saves. Near where they last looked,
     then near my own saves. From our own database, so it is free. The last ones stay until there are new ones, and my own places fill
     in, so it is never blank. A new one each time the app is opened or refreshed (founder, 26 Dec 2026), with its page
     one swipe away and the whole feed the other (founder, 27 Dec 2026). */
  const wantsFind = uses('find'), lookedAt = readPlace(userId), saved = venues.find((venue) => venue.lat != null && venue.lon != null);
  const areas = JSON.stringify([...new Map([lookedAt?.coord, saved && { lat: saved.lat!, lon: saved.lon! }].flatMap((at) => at ? [roughOrigin(at)] : []).map((at) => [JSON.stringify(at), at])).values()]);
  const mine = new Set(venues.map(placeKey));
  useEffect(() => {
    if (state !== 'ready' || !wantsFind) return;
    let live = true;
    void (async () => {
      const all = new Map<string, SavedVenue>();
      for (const at of JSON.parse(areas) as { lat: number; lon: number }[]) {
        const rows = await fetchForYou(at, { categories: [], tags: null, words: null, diets: [], km: null, mine: false, shown: [], seen: placesSeen(userId) });
        if (!live) return;
        for (const row of rows) if (row.photo_url && !all.has(row.place_id)) all.set(row.place_id, placeVenue(row));
        if (all.size) setFound([...all.values()]);
        if (all.size >= FEW_FINDS) return;
      }
    })().catch(() => {});
    return () => { live = false; };
  }, [state, wantsFind, areas, retry, setFound, userId]);
  // One whose photo is gone, with no new one to be had, makes room for another. Three at most: with no signal none of them load.
  const [bare, setBare] = useState<string[]>([]);
  const fresh = found.filter((venue) => !mine.has(placeKey(venue)) && !bare.includes(venue.id));
  const own = fresh.length < FEW_FINDS ? toTry.filter((venue) => venue.photo_url && !bare.includes(venue.id) && venue.lat != null && venue.lon != null && venue !== hero && !places.includes(venue)) : [];
  const held = showing && !bare.includes(showing.id) && (showing.user_id === userId ? own.some((venue) => venue.id === showing.id) : !mine.has(placeKey(showing))) ? showing : undefined;
  // Somewhere not shown yet, here or in Quick Find, then whatever was shown longest ago.
  const find = held ?? freshFirst([...fresh, ...own], recentlySeen(userId))[0], isOwn = !!find && find.user_id === userId;
  useEffect(() => {
    if (state !== 'ready' || !wantsFind || !find || find === held) return;
    homeFind.now = { userId, venue: find };
    markSeen(userId, find); setShowing(find);
  }, [state, wantsFind, find, held, userId]);
  // How far only when it is from the phone itself, not from a suburb they typed.
  const away = find && lookedAt?.source === 'device' && lookedAt.coord ? distanceLabel(kmFrom(lookedAt.coord, find)) : null;
  const been = venues.filter((venue) => venue.visited).length;
  const firstName = displayName?.trim().split(/\s+/)[0] || 'there';
  const planTile = (plan: Plan, i: number, big: boolean, swipes: boolean, small: boolean) => {
    const extra = extras[plan.id], photo = photoOf(plan), time = extra?.time === 'All day' && isUndecided(plan) ? '' : extra?.time ?? '';
    const when = [whenOf(plan, today), time].filter(Boolean).join(', '), goes = (extra?.going ?? []).map((person) => ({ id: person.id, name: person.name, me: isMe(person, userId, displayName) }));
    return <PhotoTile key={plan.id} big={big} className="size-full" lifted={swipes} tag={tagOf(plan, today, !i, !big)} name={plan.title} label={`${i ? 'Then' : 'Next up'}: ${plan.title}, ${when}${goes.length ? `, ${goes.length} going` : ''}`}
      plain={!photo} lines={[[big && (plan.date === today || plan.date === addDays(today, 1)) ? when : time, goes.length ? `${goes.length} going` : '', big && plan.location].filter(Boolean).join(' · ')]} people={big ? goes : []} icon={!small && <CalendarDays size={big ? 52 : 40} strokeWidth={1.5} />} onClick={() => onEvent(plan.id)}>
      <Cover url={photo} />
    </PhotoTile>;
  };
  // Rankings with none yet is one line, not a big empty space. A wide next plan without one: the words decide how high it is, unless a place to try takes the spot.
  const loose: WidgetId[] = [...(next || place ? [] : ['next' as const]), ...(rankings.length ? [] : ['ranks' as const])], { placed, rows } = placeTiles(tiles, loose);
  const widget = ({ id, size, of }: Tile) => {
    const wide = size === 'wide', small = size === 'small';
    if (id === 'friends') return <FriendsRow userId={userId} tick={retry + friendsChanged} small={small} />;
    if (id === 'week') return <WeekTile plans={soon} today={today} onOpen={onEvents} />;
    // The one they chose, or the newest: also when the chosen one is gone.
    const ranking = rankings.find((r) => r.post_id === of) ?? rankings[0] ?? null;
    if (id === 'ranks') return <RankingTile ranking={ranking} title={(ranking && albumNames[ranking.post_id]) || 'Your album'} size={size} onOpen={onAlbum} onStart={onAlbums} />;
    if (id === 'albums') return memory ? <MemoryTile item={memory} today={today} onOpen={() => onAlbum(memory.item_id)} />
      : <SoftTile tone="ai" icon={<Images size={32} strokeWidth={1.7} className="shrink-0" aria-hidden />} title="Albums" line="Share with friends" onClick={onAlbums} />;
    // How they are doing: the quokka stands on the bar along the bottom. A tap anywhere on it gets a tip (founder, 26 Dec).
    if (id === 'visited') return <div className="home-visited rounded-lg">
      <span data-title className="block text-label">Visited</span>
      {venues.length ? <><span className="flex flex-wrap items-baseline gap-x-1 whitespace-nowrap"><span className="look-heading home-number text-primary-text">{been}</span> <span className="text-small text-muted-foreground">of {venues.length}<span className="sr-only"> saved places</span></span></span>
        <span aria-hidden className="home-track"><span className={been ? 'min-w-6' : ''} style={{ width: `${been / venues.length * 100}%` }} /></span></> : <span className="block text-small text-muted-foreground">Nothing yet</span>}
      <PerchedQuokka introAfter={quokkaWaits} searching={false} intro={!!tipsSeen && !tipsSeen.has(TAPPED_QUOKKA) && !tipsSeen.has(TIPS_OFF)} onTapped={quokkaTapped} />
    </div>;
    if (id === 'places') {
      const cards = small ? places.slice(0, 1) : places;
      return cards.length ? <SwipeTile className="size-full" label="Places you saved last" next="Next saved place">{cards.map((venue, i) => (at: number) => placeTile(venue, false, cards.length > 1, i === at, small))}</SwipeTile>
        : <SoftTile tone="ai" icon={<Bookmark size={32} strokeWidth={1.7} className="shrink-0" aria-hidden />} title="Saved places" line={venues.length ? `${venues.length} saved. Add another` : 'Your saves live here'} onClick={onSave} />;
    }
    if (id === 'find') {
      if (!find) return <SoftTile tone="ai" icon={<Compass size={32} strokeWidth={1.7} className="shrink-0" aria-hidden />} title="The Unsaved" line="Discover somewhere new" onClick={onDiscover} />;
      const see = () => setDetail(isOwn ? venues.find((venue) => venue.id === find.id) ?? find : find);
      return <UnsavedTile venue={find} own={isOwn} onNoPhoto={() => setBare((ids) => ids.length < 3 && navigator.onLine && fresh.length + own.length > 1 ? [...ids, find.id] : ids)} line={isOwn ? 'From your saves' : away ? `${away} away` : suburbOf(find.address) || 'Somewhere new'} still={!!editing} play={retry} onVenue={see} onDiscover={onDiscover} />;
    }
    if (next) {
      const cards = small ? shownPlans.slice(0, 1) : shownPlans, all = !small && soon.length > 1;
      return <SwipeTile className="size-full" label="Your next plans" next="Next plan">{[...cards.map((plan, i) => () => planTile(plan, i, wide, all, small)), ...(all ? [() => <button key="all" type="button" onClick={onEvents} className="grid size-full place-content-center justify-items-center gap-1 rounded-lg bg-ai-soft px-2 pb-4 text-center text-foreground">
        <CalendarDays size={34} strokeWidth={1.7} className="text-ai" aria-hidden /><span className={`look-heading ${wide ? 'text-title' : 'text-heading'}`}>See all plans</span><span className="text-small text-muted-foreground">{soon.length > SWIPES ? `${soon.length - SWIPES} more after these` : 'In your calendar'}</span></button>] : [])]}</SwipeTile>;
    }
    if (!wide) return <SoftTile tone="ai" icon={<CalendarDays size={32} strokeWidth={1.7} className="shrink-0" aria-hidden />} title="Next plan" line="Nothing yet. Make one" onClick={() => onPlan()} />;
    if (place) return placeTile(place, true);
    return venues.length ? <div className="rounded-lg border border-border bg-card p-4"><h2 className="text-heading">You have been everywhere you saved</h2><p className="mt-1 text-small text-muted-foreground">Time for somewhere new.</p>
        <button type="button" className="btn-primary mt-3 w-full" onClick={() => onDiscover()}><Compass size={18} aria-hidden />Find somewhere new</button></div>
      : <div className="rounded-lg border border-border bg-card p-4"><h2 className="text-title">Save your first place</h2><p className="mt-1 text-body text-muted-foreground">Seen somewhere good on TikTok or Instagram? Add the link and we’ll find it.</p>
        <button type="button" className="btn-primary mt-4 w-full" onClick={onSave}><Link2 size={18} aria-hidden />Paste a link</button></div>;
  };
  const updateVenue = (updated: SavedVenue) => setVenues((all) => all.map((venue) => venue.id === updated.id ? updated : venue));

  return (
    <main className="ux-page reference-home">
      <Suspense fallback={null}>{detail && <VenueDetails venue={detail} owned={detail.user_id === userId}
        checkAddress
        onClose={() => setDetail(null)} onPlan={() => { onPlan('saved', detail); setDetail(null); }}
        onSaved={updated => { setDetail(updated); updateVenue(updated); }}
        related={venues} onOpenVenue={setDetail}
        unreadCount={unreadCount} onNotifications={onNotifications} />}
      {editing && <HomeEdit tiles={tiles} loose={loose} rankings={rankings.map((r) => ({ id: r.post_id, title: albumNames[r.post_id] || 'Your album' }))} render={widget} onChange={change} onBack={() => { setEditing(null); onEdited?.(); }} startAdding={editing === 'add'} />}</Suspense>

      {/* The bell beside it is drawn by the app around the page (App.tsx). */}
      <header className="home-top"><BrandWordmark className="home-wordmark" />
        <div className="min-w-0"><h1 className="look-heading line-clamp-2">Hi, {firstName}</h1><p className="text-small text-muted-foreground">{shortDay(new Date())}</p></div>
      </header>

      {state === 'ready' && (!online || refreshFailed) && <OfflineNote offline={!online} onRetry={() => setRetry(count => count + 1)} />}
      {state === 'loading' ? <QuokkaLoading leaves label="Getting your next good plan ready…" className="pt-24" />
        : state === 'error' ? <LoadError onRetry={() => { setState('loading'); setRetry(count => count + 1); }} /> : <div className="grid grid-cols-1 gap-2">
          {waiting.length > 0 && <InviteRow plans={waiting} today={today} onOpen={() => waiting.length > 1 ? onEvents() : onEvent(waiting[0].id)} />}
          {userId && <RequestRow tick={retry} onAnswered={() => setFriendsChanged((n) => n + 1)} />}

          {/* Until they have a few: on an iPhone a link can't be shared into the app, so it is pasted (founder, 2 Jan 2027). */}
          {venues.length < FEW_PLACES && !firstPlace && <div className="rounded-lg border border-border bg-card p-4"><h2 className="text-heading">Seen somewhere good?</h2><p className="mt-1 text-small text-muted-foreground">Paste a link from Instagram or TikTok and we’ll find the place.</p>
            <button type="button" className="btn-primary mt-3 w-full" onClick={onSave}><Link2 size={18} aria-hidden />Paste a link</button></div>}

          {tiles.length ? <div className="home-grid select-none [-webkit-touch-callout:none]" style={gridStyle(rows)} onPointerDown={(e) => { if (inPage(e)) hold.onPointerDown(e); }} onContextMenu={(e) => { if (inPage(e)) hold.onContextMenu(e); }}
              onPointerMove={hold.onPointerMove} onPointerUp={hold.onPointerUp} onPointerLeave={hold.onPointerLeave} onPointerCancel={hold.onPointerCancel}>
              {placed.map((tile) => <div key={tile.id} className="grid min-w-0" {...spotProps(tile)}>{widget(tile)}</div>)}</div>
            : <div className="rounded-lg border border-border bg-card p-4"><h2 className="text-heading">Your Home is empty</h2><p className="mt-1 text-small text-muted-foreground">Put what you use most here.</p>
              <button type="button" className="btn-primary mt-3 w-full" onClick={() => setEditing('add')}><Plus size={18} aria-hidden />Add a widget</button></div>}
        </div>}
    </main>
  );
}
