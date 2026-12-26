import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, ArrowUp, Bookmark, CalendarDays, Check, ChevronDown, ChevronUp, EyeOff, Flag, Heart, Loader2, LogOut, MapPin, MessageCircle, Star, Tag, Trash2, Users } from 'lucide-react';
import { ACTIVITY_PAGE, copyVenueToLibrary, deleteFriendPost, fetchDiscoverFeed, fetchMemory, fetchMyMemories, leaveMemory, reportFriendPost, setPostLiked, updateMemory, type FriendActivity, type FriendWithProfile, type MemoryStop, type SavedVenue } from '../lib/supabase';
import { activityDay, activityVenue, everyoneIn, groupFeed, isMemory, nameList, samePlace, stopVenue, withoutRepeats } from '../lib/friendActivity';
import { removePostPhotos } from '../lib/postPhotos';
import { hasCached, useCachedState, useRefreshOnReturn } from '../lib/cache';
import { NO_DATE } from '../lib/noDate';
import { categoryOf, displayTags, tagLabel } from '../lib/taxonomy';
import { suburbOf } from '../lib/venuePage';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { CategoryTag } from './CategoryChips';
import { ConfirmDialog } from './ConfirmDialog';
import { FriendEventPage } from './FriendEventPage';
import { LoadError } from './LoadError';
import { MemoryActions, MemoryCard, MemoryPictures, MemoryTile, People } from './Memory';
import { MemoryPage } from './MemoryPage';
import { PersonInitial } from './PersonInitial';
import { PostComments } from './PostComments';
import { PlanVenuesDialog, type PlanVenues } from './PlanVenuesDialog';
import { STOPS_A_DAY } from '../lib/addToPlan';
import { PostPhotos } from './PostPhotos';
import { SaveVenueSheet } from './SaveVenueSheet';
import { VenueSavedDialog } from './VenueSavedDialog';
import { VenueDetails } from './VenueDetails';
import { VenueThumb } from './VenueThumb';
import { QuokkaLoading } from './Quokka';
import { FeedSkeleton } from './PageSkeleton';
import { localDate } from '../lib/planner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

const mapsLink = (v: SavedVenue) => `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: `${v.name}, ${v.address}` })}`;
/** An old visit has no date of its own, only when the place was saved. */
const when = (item: FriendActivity) => {
  const day = activityDay(item.happened_at);
  return item.dated ? day : `Saved ${day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : day}`;
};

const DID: Record<FriendActivity['kind'], string> = { saved: 'saved a place', visited: 'visited', post: 'posted', event: 'made a plan' };
const eventDay = (date: string | null) => (!date || date === NO_DATE ? 'Day to be decided'
  : new Date(`${date}T00:00`).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' }));

/** Its category, where a place has no photo. */
function PlaceIcon({ item }: { item: FriendActivity }) { const Icon = CATEGORY_ICONS[categoryOf(item)]; return <Icon size={24} className="text-info" />; }
/** A memory by its name, an older post by its place. */
const called = (item: FriendActivity) => item.title ?? `the post about ${item.name}`;
const shared = (v: Pick<SavedVenue, 'name' | 'address' | 'type' | 'lat' | 'lon' | 'tags' | 'venue_id'>) => ({ ...(v.venue_id ? { knownVenueId: v.venue_id } : {}), name: v.name, address: v.address, type: v.type, link: null, lat: v.lat, lon: v.lon, tags: v.tags ?? [] });

/** Comments, opened in place. */
function Comments({ item, change }: { item: FriendActivity; change: (id: string, next: (item: FriendActivity) => FriendActivity) => void }) {
  const id = item.item_id;
  const count = useCallback((comment_count: number) => change(id, (i) => ({ ...i, comment_count })), [change, id]);
  return <PostComments postId={id} onCount={count}
    seenBy={item.shared === false ? 'Only the people in this memory see comments.' : `${item.is_own ? 'Your' : `${item.display_name}'s`} friends can see comments.`} />;
}

/** The buttons over the feed (founder, 25 Dec 2026). */
export type Show = 'all' | 'free' | 'reviews' | 'albums' | 'saves' | 'events';
const SHOW: { value: Show; label: string; none: string }[] = [
  { value: 'all', label: 'All', none: '' }, { value: 'free', label: 'Free days', none: 'Nobody has said they are free yet. You could be the first.' },
  { value: 'reviews', label: 'Reviews', none: 'No reviews yet. Share a photo review of a place you know.' }, { value: 'albums', label: 'Albums', none: 'No albums yet. Share one from a day out.' },
  { value: 'saves', label: 'Saves', none: 'No saved places yet.' }, { value: 'events', label: 'Open events', none: 'No events to join right now.' },
];
/** Stars for one place. An album of several places is an album, whatever was rated in it. */
const isReview = (item: FriendActivity) => item.kind === 'post' && (!isMemory(item) || (!!item.rating && (item.stops?.length ?? 0) < 2));
export const kindOf = (item: FriendActivity): Show => item.kind === 'event' ? 'events' : item.kind !== 'post' ? 'saves' : isReview(item) ? 'reviews' : 'albums';
/** A plan whose day has gone is old news. One with no day yet stays. */
export const stillOn = (item: FriendActivity) => item.kind !== 'event' || !item.event_date || item.event_date >= localDate();
/** What a page that draws the feed itself can do with it. */
export type FeedDoes = {
  open: (item: FriendActivity) => void; hold: (item: FriendActivity) => (() => void) | undefined;
  /** A friend's open event. */ openEvent: (item: FriendActivity) => void;
  /** Any place, a friend's or not: its page, and the window that saves it. */ openPlace: (venue: SavedVenue) => void; save: (venue: SavedVenue) => void;
};
/** A short list under a button looks further back by itself, this many pages at most. */
const LOOK_BACK = 5;

/**
 * Friends: what they show, save, visit and plan, and my own memories that friends can see, newest first.
 * My memories (`mine`): every album I made or was added to.
 */
export function DiscoverFeed({ mine, userId, friends, friendIds, hasFriends, refresh, openId, onOpen, onFriends, onPlan, unreadCount, onNotifications, free = [], layout, filter, onKept, albumsOnly = false }: {
  mine: boolean;
  userId: string;
  friends: FriendWithProfile[];
  /** Who my friends are: the list loads again when that changes. */
  friendIds: string;
  hasFriends: boolean;
  /** Goes up when I have made something. */
  refresh: number;
  /** The memory on screen, by its post. */
  openId: string | null; onOpen: (id: string | null) => void;
  onFriends: () => void; onPlan: PlanVenues;
  unreadCount?: number; onNotifications?: () => void;
  /** Friends' free days, put in by when they were shared. */
  free?: { id: string; at: string; card: ReactNode }[];
  /** Draws the list itself (the Albums and Discover pages). An empty list too. */
  layout?: (items: FriendActivity[], does: FeedDoes) => ReactNode;
  /** With `layout`: the button chosen on the page, in place of the feed's own row. */
  filter?: Show;
  /** A place was just saved from here. */
  onKept?: (place: { name: string; address: string }) => void;
  /** Only albums friends show to all their friends, not the ones I am in, and nothing at all when there are none. */
  albumsOnly?: boolean;
}) {
  const KEY = mine ? 'discover:mine' : 'discover:feed';
  const fetchPage = mine ? fetchMyMemories : fetchDiscoverFeed;
  const [items, setItems] = useCachedState<FriendActivity[]>(KEY, []);
  const [loading, setLoading] = useState(() => !hasCached(KEY));
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [detail, setDetail] = useState<SavedVenue | null>(null);
  const [saving, setSaving] = useState<SavedVenue | null>(null);
  const [deleting, setDeleting] = useState<FriendActivity | null>(null);
  /** The album held down on My memories, and what was asked of it. */
  const [holding, setHolding] = useState<FriendActivity | null>(null);
  const [leaving, setLeaving] = useState<FriendActivity | null>(null);
  const [holdBusy, setHoldBusy] = useState(false);
  const [holdError, setHoldError] = useState('');
  const [reporting, setReporting] = useState<FriendActivity | null>(null);
  const [reported, setReported] = useState(false);
  /** Whose comments are open, on the list or on the memory's own page. */
  const [talking, setTalking] = useState<string | null>(null);
  /** Likes on their way, so a second tap waits for the first. */
  const [liking, setLiking] = useState<Set<string>>(new Set());
  const [likeFailed, setLikeFailed] = useState<string | null>(null);
  /** Long runs of saves that were opened. */
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [justSaved, setJustSaved] = useState<SavedVenue | null>(null);
  const [eventOpen, setEventOpen] = useState<FriendActivity | null>(null);
  /** Too many places for one day: choose which. */
  const [choosing, setChoosing] = useState<ReturnType<typeof shared>[] | null>(null);
  /** The memory on screen. Kept here too: the list starts again when the phone comes back from choosing photos. */
  const [kept, setKept] = useState<FriendActivity | null>(null);
  // A refresh starts the list again, so an older "Show more" must not add to it.
  const run = useRef(0);
  const [chosen, setShow] = useState<Show>(albumsOnly ? 'albums' : 'all'), show = filter ?? chosen;
  /** Pages fetched by themselves for the button chosen. */
  const lookedBack = useRef(0);
  /** News that came while they were reading further down: it waits, so the list never jumps. */
  const [waiting, setWaiting] = useState<FriendActivity[] | null>(null);
  const latest = useRef(items);
  latest.current = items;

  const load = useCallback(async (quiet = false) => {
    const mine = ++run.current;
    setFailed(false);
    try {
      const rows = await fetchPage();
      if (mine !== run.current) return;
      if (quiet && latest.current.length && window.scrollY > 400) {
        const now = new Map(rows.map((r) => [r.item_id, r]));
        const known = new Set(latest.current.map((i) => i.item_id));
        setItems((old) => old.map((i) => now.get(i.item_id) ?? i));
        if (rows.some((r) => !known.has(r.item_id)) && !albumsOnly) setWaiting(rows);
        return;
      }
      setWaiting(null);
      setItems(rows);
      setMore(rows.length === ACTIVITY_PAGE);
    } catch {
      if (mine === run.current) setFailed(true);
    } finally {
      if (mine === run.current) setLoading(false);
    }
  }, [setItems, fetchPage, albumsOnly]);
  useEffect(() => {
    const latestRun = run;
    void load();
    return () => { latestRun.current++; };
  }, [load, userId, friendIds, refresh]);
  useRefreshOnReturn(() => void load(true));

  const loadMore = async () => {
    const mine = run.current;
    setLoadingMore(true); setMoreFailed(false);
    try {
      const rows = await fetchPage(items[items.length - 1]);
      if (mine !== run.current) return;
      setItems((now) => [...now, ...rows.filter((r) => !now.some((n) => n.item_id === r.item_id))]);
      setMore(rows.length === ACTIVITY_PAGE);
    } catch { if (mine === run.current) setMoreFailed(true); } finally { setLoadingMore(false); }
  };

  const listed = mine ? [] : groupFeed(withoutRepeats(items).filter((i) => albumsOnly ? isMemory(i) && !i.is_own && !i.is_member : stillOn(i) && (show === 'all' || kindOf(i) === show)));
  const cards: { id: string; at: string; card: ReactNode }[] = [];
  const looking = !mine && show !== 'all' && show !== 'free' && more && !moreFailed && listed.length < 5;
  useEffect(() => {
    if (!looking || loadingMore || lookedBack.current >= LOOK_BACK) return;
    lookedBack.current++;
    void loadMore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [looking, loadingMore, items.length, show]);
  // Opened from a photo or a notification, and further back than the list goes.
  const missing = mine && !!openId && more && !moreFailed && !items.some((i) => i.item_id === openId);
  useEffect(() => { if (missing && !loadingMore) void loadMore(); }, [missing, loadingMore, items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { lookedBack.current = 0; setMoreFailed(false); }, [filter]);
  const choose = (next: Show) => { lookedBack.current = 0; setMoreFailed(false); setShow(next); };

  /** Changes what the list shows, and the memory on screen. */
  const everywhere = useCallback((next: (item: FriendActivity) => FriendActivity) => { setItems((now) => now.map(next)); setKept((now) => now && next(now)); }, [setItems]);
  const drop = (item: FriendActivity) => setItems((now) => now.filter((i) => i.item_id !== item.item_id));
  /** My own files in it: only those can be deleted with it, videos too. */
  const myFiles = (item: FriendActivity) => [...new Set([...(item.photos ?? []), ...(item.album ?? []).map((p) => p.photo)])].filter((name) => name.startsWith(`${userId}/`));
  /** Off Discover for friends, still in My memories; or back again. */
  const hideOrShow = async (item: FriendActivity) => {
    setHoldBusy(true); setHoldError('');
    try {
      await updateMemory(item.item_id, { title: item.title ?? item.name, body: item.body ?? '', shared: !item.shared });
      setItems((now) => now.map((i) => i.item_id === item.item_id ? { ...i, shared: !item.shared } : i));
      setHolding(null);
    } catch { setHoldError('That could not be changed. Check your connection and try again.'); } finally { setHoldBusy(false); }
  };
  const markSaved = (place: { name: string; address: string }) => { onKept?.(place); everywhere((i) => i.kind === 'event' ? i : {
    ...i, is_mine: i.is_mine || samePlace(i, place), ...(i.stops ? { stops: i.stops.map((s) => samePlace(s, place) ? { ...s, is_mine: true } : s) } : {}),
  }); };
  const plan = (v: Parameters<typeof shared>[0]) => onPlan(shared(v));
  const saveAll = async (item: FriendActivity) => {
    let failed: unknown = null;
    // One after the other, and the rest still go when one fails.
    for (const stop of item.stops!.filter((s) => !s.is_mine)) {
      try { await copyVenueToLibrary(stopVenue(item, stop), null); markSaved(stop); } catch (problem) { failed = problem ?? true; }
    }
    if (failed) throw failed;
  };
  const leaveFor: PlanVenues = (venue, more) => { setChoosing(null); onOpen(null); onPlan(venue, more); };
  const planAll = (item: FriendActivity) => { const [first, ...more] = item.stops!.map(shared); if (more.length < STOPS_A_DAY) leaveFor(first, more); else setChoosing([first, ...more]); };
  const actions = (item: FriendActivity) => <MemoryActions item={item} onSaveAll={() => saveAll(item)} onPlan={() => planAll(item)} />;
  const openIt = (item: FriendActivity) => isMemory(item) ? onOpen(item.item_id) : setDetail(activityVenue(item));
  const hold = (item: FriendActivity) => isMemory(item) && (item.is_own || item.is_member) ? () => { setHoldError(''); setHolding(item); } : undefined;
  const openStop = (item: FriendActivity) => (stop: MemoryStop) => setDetail(stopVenue(item, stop));

  const change = useCallback((id: string, next: (item: FriendActivity) => FriendActivity) => everywhere((i) => i.item_id === id ? next(i) : i), [everywhere]);
  // The heart changes at once, and back again if it couldn't be saved.
  const like = async (item: FriendActivity) => {
    const id = item.item_id;
    if (liking.has(id)) return;
    const flip = (liked: boolean) => change(id, (i) => !!i.liked === liked ? i : { ...i, liked, like_count: Math.max(0, (i.like_count ?? 0) + (liked ? 1 : -1)) });
    setLiking((now) => new Set(now).add(id)); setLikeFailed(null);
    flip(!item.liked);
    try { await setPostLiked(id, !item.liked); } catch { flip(!!item.liked); setLikeFailed(id); }
    setLiking((now) => { const left = new Set(now); left.delete(id); return left; });
  };
  const talk = (item: FriendActivity, where = 'list') => {
    const spot = `${where}:${item.item_id}`, open = talking === spot;
    const likes = item.like_count ?? 0, comments = item.comment_count ?? 0;
    return <>
      <div className="mt-3 flex gap-1 border-t border-border pt-2">
        <button type="button" aria-pressed={!!item.liked} aria-label={`Like ${called(item)}, ${likes} ${likes === 1 ? 'like' : 'likes'}`} onClick={() => void like(item)}
          className={`inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-full px-3 text-small tabular-nums hover:bg-muted ${item.liked ? 'font-semibold text-primary-text' : 'text-muted-foreground'}`}>
          <Heart size={19} fill={item.liked ? 'currentColor' : 'none'} aria-hidden />{likes > 0 && likes}
        </button>
        <button type="button" aria-label={`Comments on ${called(item)}, ${comments}`} aria-expanded={open} onClick={() => setTalking(open ? null : spot)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-small tabular-nums text-muted-foreground hover:bg-muted">
          <MessageCircle size={19} aria-hidden />{comments > 0 ? comments : 'Comment'}{open ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
        </button>
      </div>
      {likeFailed === item.item_id && <p role="alert" className="text-small text-destructive-text">That could not be saved. Try again.</p>}
      {open && <Comments item={item} change={change} />}
    </>;
  };

  const who = (item: FriendActivity, did: string) => <div className="flex items-center gap-3">
    <PersonInitial name={item.display_name} />
    <div className="min-w-0 flex-1"><p><strong>{item.is_own ? 'You' : item.display_name}</strong> {did}</p><p className="text-sm text-muted-foreground">{when(item)}</p></div>
    {item.kind === 'post' && (item.is_own
      ? <button type="button" className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground" aria-label={`Delete your post about ${item.name}`} onClick={() => setDeleting(item)}><Trash2 size={17} aria-hidden /></button>
      : <button type="button" className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground" aria-label={`Report ${item.display_name}'s post about ${item.name}`} onClick={() => setReporting(item)}><Flag size={17} aria-hidden /></button>)}
  </div>;

  /** A plan a friend made: its name and day. It opens when the host lets friends ask to join. */
  const event = (item: FriendActivity) => <>
    {who(item, DID.event)}
    <div className="mt-3 flex items-center gap-3 rounded-lg bg-muted p-3">
      <CalendarDays size={22} className="shrink-0 text-info" aria-hidden />
      <div className="min-w-0"><p className="look-heading font-semibold">{item.name}</p><p className="text-small text-muted-foreground">{eventDay(item.event_date)}</p>
        {/* Back on top because the date was set or moved (bump_changed_plan). */}
        {item.body && <p className="mt-1 inline-flex rounded-full bg-primary-soft px-2 py-0.5 text-small font-semibold text-primary-text">Updated · {item.body}</p>}</div>
    </div>
    {item.can_open && <button type="button" aria-label={`See ${item.name}`} onClick={() => setEventOpen(item)}
      className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border-2 border-accent-highlight bg-card text-small font-extrabold text-accent-highlight">{item.is_own ? 'See the plan' : 'See the plan and ask to join'} <ArrowRight size={16} aria-hidden /></button>}
  </>;

  /** Several saves in a row: one card, a line each. */
  const several = (group: FriendActivity[]) => {
    const [item] = group;
    const all = open.has(item.item_id);
    return <>
      {who(item, `saved ${group.length} places`)}
      <ul className="mt-2 divide-y divide-border">{(all ? group : group.slice(0, 3)).map((g) => <li key={g.item_id} className="flex items-center gap-2 py-1">
        <button type="button" className="flex min-h-14 min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setDetail(activityVenue(g))}>
          <VenueThumb venueId={g.item_id} type={g.type} photoUrl={g.photo_url} checked canFetch={false} className="size-12" fallback={<PlaceIcon item={g} />} />
          <span className="min-w-0"><span className="look-heading block font-semibold">{g.name}</span><span className="block text-sm text-muted-foreground">{suburbOf(g.address)}</span></span>
        </button>
        {g.is_mine
          ? <span className="grid size-11 shrink-0 place-items-center text-success" role="img" aria-label={`${g.name} is in your venues`}><Check size={18} aria-hidden /></span>
          : <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full text-info hover:bg-info-soft" aria-label={`Save ${g.name}`} onClick={() => setSaving(activityVenue(g))}><Bookmark size={18} aria-hidden /></button>}
      </li>)}</ul>
      {!all && group.length > 3 && <button type="button" className="btn-ghost btn-sm mt-1 w-full" onClick={() => setOpen((now) => new Set(now).add(item.item_id))}><ChevronDown size={16} aria-hidden />Show all {group.length}</button>}
    </>;
  };

  const memory = (item: FriendActivity) => {
    const people = everyoneIn(item, userId);
    return <>
      <div className="flex items-center gap-3">
        <People people={people} />
        <div className="min-w-0 flex-1"><p className="font-semibold">{nameList(people)}</p><p className="text-sm text-muted-foreground">{when(item)}</p></div>
        {!item.is_own && <button type="button" className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground" aria-label={`Report ${item.title}, by ${item.display_name}`} onClick={() => setReporting(item)}><Flag size={17} aria-hidden /></button>}
      </div>
      <MemoryCard item={item} onOpen={() => onOpen(item.item_id)} onPlace={openStop(item)} />
      {actions(item)}
      {talk(item)}
    </>;
  };

  /** A photo review: pictures, stars, the place, and what they said. */
  const review = (item: FriendActivity) => <>
    {who(item, 'shared a review')}
    <MemoryPictures item={item} onOpen={() => onOpen(item.item_id)} label={`Open the photos of ${item.name}`} />
    <button type="button" className="mt-3 block min-h-11 w-full text-left" aria-label={item.name} onClick={() => setDetail(activityVenue(item))}>
      <span className="look-heading block text-title">{item.name}</span><span className="flex items-center gap-1 text-small text-muted-foreground"><MapPin size={13} className="shrink-0" aria-hidden />{suburbOf(item.address)}</span></button>
    <p className="mt-1 flex items-center gap-0.5 text-primary" role="img" aria-label={`Rated ${item.rating} out of 5`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={20} fill={n <= item.rating! ? 'currentColor' : 'none'} aria-hidden />)}</p>
    {item.body && <p className="mt-2 whitespace-pre-line">{item.body}</p>}
    <div className="mt-3 grid grid-cols-2 gap-2">{keep(item)}</div>
    {talk(item)}
  </>;

  /** One save or visit: a small card, so memories stand out. */
  const small = (item: FriendActivity) => {
    return <>
        <button type="button" className="flex min-h-11 w-full min-w-0 items-center gap-3 text-left" aria-label={item.name} onClick={() => setDetail(activityVenue(item))}>
          <VenueThumb venueId={item.item_id} type={item.type} photoUrl={item.photo_url} checked canFetch={false} fallback={<PlaceIcon item={item} />} />
          <span className="min-w-0"><span className="block text-small"><strong>{item.display_name}</strong> {DID[item.kind]}</span>
            <span className="look-heading block font-semibold">{item.name}</span>
            <span className="block text-small text-muted-foreground"><span>{when(item)}</span>{' · '}{suburbOf(item.address)}{item.rating ? ` · ${item.rating}/5` : ''}</span></span>
        </button>
      <div className="mt-2 grid grid-cols-2 gap-2">{keep(item)}</div>
    </>;
  };

  const keep = (item: FriendActivity) => <>
    {item.is_mine
      ? <span className="inline-flex min-h-11 items-center justify-center gap-1.5 text-small font-semibold text-success"><Check size={16} aria-hidden />In your venues</span>
      : <button type="button" className="btn-outline btn-sm text-info" aria-label={`Save ${item.name}`} onClick={() => setSaving(activityVenue(item))}><Bookmark size={16} aria-hidden />Save</button>}
    <button type="button" aria-label={`Plan it at ${item.name}`} onClick={() => plan(item)}
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border-2 border-accent-highlight text-small font-extrabold text-accent-highlight">Plan It <ArrowRight size={16} aria-hidden /></button>
  </>;

  /** A post about one place, from before memories. */
  const place = (item: FriendActivity) => <>
    {who(item, DID[item.kind])}
    {item.body && <p className="mt-3 whitespace-pre-line">{item.body}</p>}
    {item.photos?.length ? <PostPhotos photos={item.photos} about={item.name} />
      : item.photo_url && <VenueThumb venueId={item.item_id} type={item.type} photoUrl={item.photo_url} checked canFetch={false} className="mt-3 h-44 w-full" />}
    <h3 className="mt-3 text-subheading"><button type="button" className="min-h-11 text-left" onClick={() => setDetail(activityVenue(item))}>{item.name}</button></h3>
    <p className="flex items-start gap-1 text-sm text-muted-foreground"><MapPin size={13} className="mt-1 shrink-0" aria-hidden />{suburbOf(item.address)}</p>
    <div className="mt-2 flex flex-wrap gap-1.5">
      {item.rating && <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs text-foreground" aria-label={`Rated ${item.rating} out of 5`}><Star size={11} fill="currentColor" aria-hidden />{item.rating}/5</span>}
      <span className="inline-flex items-center rounded-full border border-border bg-muted px-2.5 py-0.5"><CategoryTag category={categoryOf(item)} className="text-xs text-foreground" /></span>
      {displayTags(item.tags).slice(0, 4).map((tag) => <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-ai-soft px-2 py-0.5 text-xs font-medium text-ai-soft-foreground"><Tag size={12} aria-hidden />{tagLabel(tag)}</span>)}
    </div>
    <div className="mt-3 grid grid-cols-2 gap-2">{keep(item)}</div>
    {talk(item)}
  </>;

  if (!mine) {
    for (const group of listed) {
      const [item] = group;
      cards.push({ id: item.item_id, at: item.happened_at, card: group.length > 1 ? several(group) : item.kind === 'event' ? event(item) : isMemory(item) ? (isReview(item) ? review(item) : memory(item)) : item.kind === 'post' ? place(item) : small(item) });
    }
    if (show === 'all' || show === 'free') for (const day of free) {
      const older = cards.findIndex((c) => Date.parse(c.at) < Date.parse(day.at));
      cards.splice(older < 0 ? cards.length : older, 0, day);
    }
  }
  const nothing = mine ? items.length === 0 : cards.length === 0;
  const row = ({ id, card }: { id: string; card: ReactNode }) => <li key={id} className="adventure-card flow-box min-w-0 border border-border bg-card p-4 [overflow-wrap:anywhere]">{card}</li>;

  const found = items.find((i) => i.item_id === openId && isMemory(i));
  useEffect(() => { if (found) setKept(found); }, [found]);
  const onScreen = found ?? (kept?.item_id === openId ? kept : undefined);
  /** On a place's page: who went, what they said, and the photos of that memory. */
  const friendsSaid = (venue: SavedVenue) => {
    const went = items.filter((i) => isMemory(i) && !i.is_own && (i.stops ?? []).some((s) => samePlace(s, venue))).slice(0, 5);
    return went.length > 0 && <section aria-label="From your friends" className="mt-4 grid gap-3">{went.map((item) => <div key={item.item_id} className="rounded-lg border border-border bg-card p-4 [overflow-wrap:anywhere]">
      <div className="flex items-center gap-3"><PersonInitial name={item.display_name} /><p className="min-w-0"><strong>{item.display_name}</strong> went here<span className="block text-small text-muted-foreground">{item.title} · {when(item)}</span></p></div>
      {item.stops!.filter((s) => s.note && samePlace(s, venue)).map((s, i) => <p key={i} className="mt-2">{s.note}</p>)}
      {!!item.photos?.length && <PostPhotos photos={item.photos.slice(0, 4)} about={item.title!} />}
    </div>)}</section>;
  };

  return (
    <div>
      {reported && <p role="status" className="mt-4 text-small text-muted-foreground">Thanks. We'll take a look.</p>}
      {!mine && !albumsOnly && !layout && <div role="group" aria-label="What to show" className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">{SHOW.map(({ value, label }) => <button key={value} type="button" aria-pressed={show === value} onClick={() => choose(value)}
        className={`min-h-11 shrink-0 rounded-full border px-4 text-small font-semibold ${show === value ? 'border-primary bg-card ring-2 ring-inset ring-primary text-primary-text' : 'border-border bg-card'}`}>{label}</button>)}</div>}
      {waiting && !albumsOnly && <button type="button" className="btn-ai-soft btn-sm fixed left-1/2 top-[calc(env(safe-area-inset-top,0px)+1rem)] z-40 -translate-x-1/2 shadow-2" onClick={() => { setItems(waiting); setMore(waiting.length === ACTIVITY_PAGE); setWaiting(null); choose('all'); window.scrollTo({ top: 0 }); }}><ArrowUp size={16} aria-hidden />New from friends</button>}
      {albumsOnly ? cards.length > 0 && <><h2 className="mt-8 text-heading">From your friends</h2><ul className="listing-grid mt-3 items-start" aria-label="From your friends">{cards.map(row)}</ul></>
        : loading && nothing ? (mine && !layout ? <QuokkaLoading label="Loading your memories…" /> : <FeedSkeleton />)
        : failed && nothing && items.length === 0 ? <LoadError className="mt-6" onRetry={() => { setLoading(true); void load(); }} />
        : layout ? layout(mine ? items : withoutRepeats(items).filter(stillOn), { open: openIt, hold, openEvent: setEventOpen, openPlace: setDetail, save: setSaving })
        : nothing && looking && lookedBack.current < LOOK_BACK ? <FeedSkeleton />
        : nothing ? (
          mine ? <p className="mt-6 text-center text-small text-muted-foreground">Nothing here yet. Make your first memory above, and add the friends who were there.</p>
          : show !== 'all' ? <p className="mt-6 text-center text-small text-muted-foreground">{SHOW.find((s) => s.value === show)!.none}</p>
          : <div className="reference-panel mt-6 p-6 text-center">
            <Users size={32} className="mx-auto mb-3 text-muted-foreground" aria-hidden />
            <p className="text-small text-muted-foreground">{hasFriends ? 'Nothing from your friends yet. Be the first: make a memory and show it to them.' : 'Good plans need good company. Add friends to see where they go.'}</p>
            {!hasFriends && <button type="button" className="btn-outline mt-4" onClick={onFriends}>Add friends</button>}
          </div>
        ) : <>
          {mine ? <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="My memories">{items.map((item) => <li key={item.item_id}><MemoryTile item={item} onOpen={() => openIt(item)} onHold={hold(item)} /></li>)}</ul>
          : <ul className="listing-grid mt-4 items-start" aria-label="From your friends">{cards.map(row)}</ul>}
        </>}
      {moreFailed && !(albumsOnly && !cards.length) && <p role="alert" className="mt-3 text-small text-destructive-text">Could not load more. Try again.</p>}
      {more && (!albumsOnly || cards.length > 0) && <button type="button" className="btn-outline mt-4 w-full" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore && <Loader2 size={16} className="animate-spin" aria-hidden />}Show more</button>}

      {onScreen && <MemoryPage key={onScreen.item_id} item={onScreen} userId={userId} friends={friends} onBack={() => onOpen(null)} onPlace={openStop(onScreen)} onSave={(stop) => setSaving(stopVenue(onScreen, stop))}
        onChanged={async () => { const now = await fetchMemory(onScreen); change(now.item_id, () => now); }} onGone={() => { drop(onScreen); onOpen(null); }} onAddFriends={onFriends}
        talk={talk(onScreen, 'page')} onSaveAll={() => saveAll(onScreen)} onPlan={() => planAll(onScreen)} />}
      {eventOpen && <FriendEventPage itemId={eventOpen.item_id} title={eventOpen.name} isOwn={eventOpen.is_own} onBack={() => setEventOpen(null)} />}
      {choosing && <PlanVenuesDialog venues={choosing} onClose={() => setChoosing(null)} onPlan={leaveFor} />}
      <ConfirmDialog open={!!deleting} onOpenChange={(o) => { if (!o) setDeleting(null); }} title={deleting?.title ? 'Delete this album?' : 'Delete this post?'} body={deleting?.title ? "It goes for everyone, photos and comments included. This can't be undone." : "Friends will no longer see it. This can't be undone."} confirm={deleting?.title ? 'Delete album' : 'Delete post'}
        onConfirm={async () => { if (deleting) { await deleteFriendPost(deleting.item_id); void removePostPhotos(myFiles(deleting)); drop(deleting); } }} />
      <Dialog open={!!holding} onOpenChange={(o) => { if (!o && !holdBusy) setHolding(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>{holding?.title ?? holding?.name}</DialogTitle>
            <DialogDescription>{holding?.is_own ? (holding.shared ? 'All your friends can see it.' : 'Only the people in it can see it.') : `${holding?.display_name} made this album.`}</DialogDescription></DialogHeader>
          {holding?.is_own && <button type="button" className="btn-outline w-full" disabled={holdBusy} onClick={() => void hideOrShow(holding)}>
            {holdBusy ? <Loader2 size={17} className="animate-spin" aria-hidden /> : holding.shared ? <EyeOff size={17} aria-hidden /> : <Users size={17} aria-hidden />}{holding.shared ? 'Hide from friends' : 'Show to all my friends'}</button>}
          {holding?.is_own && <button type="button" className="btn-ghost w-full text-destructive-text" disabled={holdBusy} onClick={() => { setDeleting(holding); setHolding(null); }}><Trash2 size={17} aria-hidden />Delete album</button>}
          {holding && !holding.is_own && holding.is_member && <button type="button" className="btn-ghost w-full text-destructive-text" onClick={() => { setLeaving(holding); setHolding(null); }}><LogOut size={17} aria-hidden />Leave album</button>}
          {holdError && <p role="alert" className="text-small text-destructive-text">{holdError}</p>}
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={!!leaving} onOpenChange={(o) => { if (!o) setLeaving(null); }} title="Leave this album?" body="The photos and videos you added go with you. The places stay." confirm="Leave"
        onConfirm={async () => { if (leaving) { void removePostPhotos(await leaveMemory(leaving.item_id)); drop(leaving); } }} />
      <ConfirmDialog open={!!reporting} onOpenChange={(o) => { if (!o) setReporting(null); }} title="Report this post?" body="The Unsaved team will look at it, and you won't see it again. Your friend isn't told." confirm="Report post"
        onConfirm={async () => { if (reporting) { await reportFriendPost(reporting.item_id); drop(reporting); setReported(true); } }} />
      {saving && <SaveVenueSheet venue={saving} onClose={() => setSaving(null)} onSaved={() => { markSaved(saving); setJustSaved(saving); setSaving(null); }} />}
      {justSaved && <VenueSavedDialog onClose={() => setJustSaved(null)} onPlan={(v) => { setJustSaved(null); onOpen(null); onPlan(v); }} venue={shared(justSaved)} />}
      {detail && <VenueDetails venue={detail} owned={false} shareUrl={detail.id.startsWith('friend:') ? mapsLink(detail) : undefined}
        onClose={() => setDetail(null)} onSaved={() => {}} onCopied={() => markSaved(detail)}
        onPlan={() => { plan(detail); setDetail(null); onOpen(null); }} friendsSaid={friendsSaid(detail)}
        unreadCount={unreadCount} onNotifications={onNotifications} />}
    </div>
  );
}
