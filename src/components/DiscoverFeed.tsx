import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Bookmark, CalendarDays, Check, ChevronDown, Flag, Heart, Loader2, MapPin, MessageCircle, Star, Tag, Trash2, Users } from 'lucide-react';
import { ACTIVITY_PAGE, copyVenueToLibrary, deleteFriendPost, fetchDiscoverFeed, reportFriendPost, setPostLiked, type FriendActivity, type OutingStop, type SavedVenue } from '../lib/supabase';
import { activityDay, activityVenue, groupFeed, isOuting, outLately, samePlace, stopVenue, withoutRepeats } from '../lib/friendActivity';
import { removePostPhotos } from '../lib/postPhotos';
import { hasCached, useCachedState, useRefreshOnReturn } from '../lib/cache';
import { NO_DATE } from '../lib/noDate';
import { categoryOf, displayTags, tagLabel } from '../lib/taxonomy';
import { suburbOf } from '../lib/venuePage';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { CategoryTag } from './CategoryChips';
import { ConfirmDialog } from './ConfirmDialog';
import { LoadError } from './LoadError';
import { OutingActions, OutingBubble, OutingCard, OutingPage } from './Outing';
import { PersonInitial } from './PersonInitial';
import { PostComments } from './PostComments';
import type { PlanVenues } from './PlanVenuesDialog';
import { PostPhotos } from './PostPhotos';
import { SaveVenueSheet } from './SaveVenueSheet';
import { VenueSavedDialog } from './VenueSavedDialog';
import { VenueDetails } from './VenueDetails';
import { VenueThumb } from './VenueThumb';
import { QuokkaLoading } from './Quokka';

const KEY = 'discover:feed';
const mapsLink = (v: SavedVenue) => `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: `${v.name}, ${v.address}` })}`;
/** An old visit has no date of its own, only when the place was saved. */
const when = (item: FriendActivity) => {
  const day = activityDay(item.happened_at);
  return item.dated ? day : `Saved ${day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : day}`;
};

const DID: Record<FriendActivity['kind'], string> = { saved: 'saved a place', visited: 'visited', post: 'posted', event: 'made a plan' };
const eventDay = (date: string | null) => (!date || date === NO_DATE ? 'Day to be decided'
  : new Date(`${date}T00:00`).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' }));

/** An outing by its name, an older post by its place. */
const called = (item: FriendActivity) => item.title ?? `the post about ${item.name}`;
const shared = (v: Pick<SavedVenue, 'name' | 'address' | 'type' | 'lat' | 'lon' | 'tags'>) => ({ name: v.name, address: v.address, type: v.type, link: null, lat: v.lat, lon: v.lon, tags: v.tags ?? [] });

/** What friends share, save, visit and plan, and my own outings, newest first. */
export function DiscoverFeed({ userId, friendIds, hasFriends, refresh, onFriends, onPlan, unreadCount, onNotifications }: {
  userId: string;
  /** Who my friends are: the list loads again when that changes. */
  friendIds: string;
  hasFriends: boolean;
  /** Goes up when I have posted something. */
  refresh: number;
  onFriends: () => void; onPlan: PlanVenues;
  unreadCount?: number; onNotifications?: () => void;
}) {
  const [items, setItems] = useCachedState<FriendActivity[]>(KEY, []);
  const [loading, setLoading] = useState(() => !hasCached(KEY));
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [detail, setDetail] = useState<SavedVenue | null>(null);
  const [saving, setSaving] = useState<SavedVenue | null>(null);
  const [deleting, setDeleting] = useState<FriendActivity | null>(null);
  const [reporting, setReporting] = useState<FriendActivity | null>(null);
  const [reported, setReported] = useState(false);
  const [commenting, setCommenting] = useState<FriendActivity | null>(null);
  /** Likes on their way, so a second tap waits for the first. */
  const [liking, setLiking] = useState<Set<string>>(new Set());
  const [likeFailed, setLikeFailed] = useState<string | null>(null);
  /** Long runs of saves that were opened. */
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [justSaved, setJustSaved] = useState<SavedVenue | null>(null);
  /** The outing on screen, by its post. */
  const [outingId, setOutingId] = useState<string | null>(null);
  // A refresh starts the list again, so an older "Show more" must not add to it.
  const run = useRef(0);

  const load = useCallback(async () => {
    const mine = ++run.current;
    setFailed(false);
    try {
      const rows = await fetchDiscoverFeed();
      if (mine !== run.current) return;
      setItems(rows);
      setMore(rows.length === ACTIVITY_PAGE);
    } catch {
      if (mine === run.current) setFailed(true);
    } finally {
      if (mine === run.current) setLoading(false);
    }
  }, [setItems]);
  useEffect(() => {
    const latestRun = run;
    void load();
    return () => { latestRun.current++; };
  }, [load, userId, friendIds, refresh]);
  useRefreshOnReturn(() => void load());

  const loadMore = async () => {
    const mine = run.current;
    setLoadingMore(true); setMoreFailed(false);
    try {
      const rows = await fetchDiscoverFeed(items[items.length - 1]);
      if (mine !== run.current) return;
      setItems((now) => [...now, ...rows.filter((r) => !now.some((n) => n.item_id === r.item_id))]);
      setMore(rows.length === ACTIVITY_PAGE);
    } catch { if (mine === run.current) setMoreFailed(true); } finally { setLoadingMore(false); }
  };

  const drop = (item: FriendActivity) => setItems((now) => now.filter((i) => i.item_id !== item.item_id));
  const markSaved = (place: { name: string; address: string }) => setItems((now) => now.map((i) => i.kind === 'event' ? i : {
    ...i, is_mine: i.is_mine || samePlace(i, place), ...(i.stops ? { stops: i.stops.map((s) => samePlace(s, place) ? { ...s, is_mine: true } : s) } : {}),
  }));
  const plan = (v: Parameters<typeof shared>[0]) => onPlan(shared(v));
  const saveAll = async (item: FriendActivity) => {
    let failed: unknown = null;
    // One after the other, and the rest still go when one fails.
    for (const stop of item.stops!.filter((s) => !s.is_mine)) {
      try { await copyVenueToLibrary(stopVenue(item, stop), null); markSaved(stop); } catch (problem) { failed = problem ?? true; }
    }
    if (failed) throw failed;
  };
  const actions = (item: FriendActivity) => <OutingActions item={item} onSaveAll={() => saveAll(item)} onPlan={() => { const [first, ...more] = item.stops!.map(shared); setOutingId(null); onPlan(first, more); }} />;
  const openStop = (item: FriendActivity) => (stop: OutingStop) => setDetail(stopVenue(item, stop));

  const change = useCallback((id: string, next: (item: FriendActivity) => FriendActivity) => setItems((now) => now.map((i) => i.item_id === id ? next(i) : i)), [setItems]);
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
  const commentingId = commenting?.item_id;
  const countComments = useCallback((count: number) => { if (commentingId) change(commentingId, (i) => ({ ...i, comment_count: count })); }, [change, commentingId]);

  const talk = (item: FriendActivity) => {
    const likes = item.like_count ?? 0, comments = item.comment_count ?? 0;
    return <>
      <div className="mt-3 flex gap-1 border-t border-border pt-2">
        <button type="button" aria-pressed={!!item.liked} aria-label={`Like ${called(item)}, ${likes} ${likes === 1 ? 'like' : 'likes'}`} onClick={() => void like(item)}
          className={`inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-full px-3 text-small tabular-nums hover:bg-muted ${item.liked ? 'font-semibold text-primary-text' : 'text-muted-foreground'}`}>
          <Heart size={19} fill={item.liked ? 'currentColor' : 'none'} aria-hidden />{likes > 0 && likes}
        </button>
        <button type="button" aria-label={`Comments on ${called(item)}, ${comments}`} onClick={() => setCommenting(item)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-small tabular-nums text-muted-foreground hover:bg-muted">
          <MessageCircle size={19} aria-hidden />{comments > 0 ? comments : 'Comment'}
        </button>
      </div>
      {likeFailed === item.item_id && <p role="alert" className="text-small text-destructive-text">That could not be saved. Try again.</p>}
    </>;
  };

  const who = (item: FriendActivity, did: string) => <div className="flex items-center gap-3">
    <PersonInitial name={item.display_name} />
    <div className="min-w-0 flex-1"><p><strong>{item.is_own ? 'You' : item.display_name}</strong> {did}</p><p className="text-sm text-muted-foreground">{when(item)}</p></div>
    {item.kind === 'post' && (item.is_own
      ? <button type="button" className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground" aria-label={item.title ? `Delete ${item.title}` : `Delete your post about ${item.name}`} onClick={() => setDeleting(item)}><Trash2 size={17} aria-hidden /></button>
      : <button type="button" className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground" aria-label={item.title ? `Report ${item.title}, by ${item.display_name}` : `Report ${item.display_name}'s post about ${item.name}`} onClick={() => setReporting(item)}><Flag size={17} aria-hidden /></button>)}
  </div>;

  /** A plan a friend made: its name and day, nothing more. */
  const event = (item: FriendActivity) => <>
    {who(item, DID.event)}
    <div className="mt-3 flex items-center gap-3 rounded-lg bg-muted p-3">
      <CalendarDays size={22} className="shrink-0 text-info" aria-hidden />
      <div className="min-w-0"><p className="look-heading font-semibold">{item.name}</p><p className="text-small text-muted-foreground">{eventDay(item.event_date)}</p></div>
    </div>
  </>;

  /** Several saves in a row: one card, a line each. */
  const several = (group: FriendActivity[]) => {
    const [item] = group;
    const all = open.has(item.item_id);
    return <>
      {who(item, `saved ${group.length} places`)}
      <ul className="mt-2 divide-y divide-border">{(all ? group : group.slice(0, 3)).map((g) => <li key={g.item_id} className="flex items-center gap-2 py-1">
        <button type="button" className="min-h-11 min-w-0 flex-1 text-left" onClick={() => setDetail(activityVenue(g))}>
          <span className="look-heading block font-semibold">{g.name}</span><span className="block text-sm text-muted-foreground">{suburbOf(g.address)}</span>
        </button>
        {g.is_mine
          ? <span className="grid size-11 shrink-0 place-items-center text-success" role="img" aria-label={`${g.name} is in your venues`}><Check size={18} aria-hidden /></span>
          : <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full text-info hover:bg-info-soft" aria-label={`Save ${g.name}`} onClick={() => setSaving(activityVenue(g))}><Bookmark size={18} aria-hidden /></button>}
      </li>)}</ul>
      {!all && group.length > 3 && <button type="button" className="btn-ghost btn-sm mt-1 w-full" onClick={() => setOpen((now) => new Set(now).add(item.item_id))}><ChevronDown size={16} aria-hidden />Show all {group.length}</button>}
    </>;
  };

  const outing = (item: FriendActivity) => <>
    {who(item, 'went out')}
    <OutingCard item={item} onOpen={() => setOutingId(item.item_id)} onPlace={openStop(item)} />
    <div className="mt-3">{actions(item)}</div>
    {talk(item)}
  </>;

  /** One save or visit: a small card, so outings stand out. */
  const small = (item: FriendActivity) => {
    const category = categoryOf(item), Icon = CATEGORY_ICONS[category];
    return <>
        <button type="button" className="flex min-h-11 w-full min-w-0 items-center gap-3 text-left" aria-label={item.name} onClick={() => setDetail(activityVenue(item))}>
          <VenueThumb venueId={item.item_id} type={item.type} photoUrl={item.photo_url} checked canFetch={false} fallback={<Icon size={24} className="text-info" />} />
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
      : <button type="button" className="btn-outline btn-sm min-h-11 text-info" aria-label={`Save ${item.name}`} onClick={() => setSaving(activityVenue(item))}><Bookmark size={16} aria-hidden />Save</button>}
    <button type="button" aria-label={`Plan it at ${item.name}`} onClick={() => plan(item)}
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border-2 border-accent-highlight text-small font-extrabold text-accent-highlight">Plan It <ArrowRight size={16} aria-hidden /></button>
  </>;

  /** A post about one place, from before outings. */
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

  const out = outLately(items);
  const onScreen = items.find((i) => i.item_id === outingId && isOuting(i));
  /** On a place's page: who went, what they said, and the photos of that outing. */
  const friendsSaid = (venue: SavedVenue) => {
    const went = items.filter((i) => isOuting(i) && !i.is_own && i.stops!.some((s) => samePlace(s, venue))).slice(0, 5);
    return went.length > 0 && <section aria-label="From your friends" className="mt-4 grid gap-3">{went.map((item) => <div key={item.item_id} className="rounded-lg border border-border bg-card p-4 [overflow-wrap:anywhere]">
      <div className="flex items-center gap-3"><PersonInitial name={item.display_name} /><p className="min-w-0"><strong>{item.display_name}</strong> went here<span className="block text-small text-muted-foreground">{item.title} · {when(item)}</span></p></div>
      {item.stops!.filter((s) => s.note && samePlace(s, venue)).map((s, i) => <p key={i} className="mt-2">{s.note}</p>)}
      {!!item.photos?.length && <PostPhotos photos={item.photos.slice(0, 4)} about={item.title!} />}
    </div>)}</section>;
  };

  return (
    <div>
      {reported && <p role="status" className="mt-4 text-small text-muted-foreground">Thanks. We'll take a look.</p>}
      {loading ? <QuokkaLoading label="Loading what friends are up to…" />
        : failed && items.length === 0 ? <LoadError className="mt-6" onRetry={() => { setLoading(true); void load(); }} />
        : items.length === 0 ? (
          <div className="reference-panel mt-6 p-6 text-center">
            <Users size={32} className="mx-auto mb-3 text-muted-foreground" aria-hidden />
            <p className="text-small text-muted-foreground">{hasFriends ? 'Nothing from your friends yet. Be the first: share an outing, and theirs will show here too.' : 'Good plans need good company. Add friends to see where they go.'}</p>
            {!hasFriends && <button type="button" className="btn-outline mt-4" onClick={onFriends}>Add friends</button>}
          </div>
        ) : <>
          {out.length > 1 && <ul className="-mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-1" aria-label="Friends out lately">{out.map((item) => <li key={item.item_id}><OutingBubble item={item} onOpen={() => setOutingId(item.item_id)} /></li>)}</ul>}
          <ul className="listing-grid mt-5 items-start" aria-label="From your friends">{groupFeed(withoutRepeats(items)).map((group) => {
            const [item] = group;
            return <li key={item.item_id} className="adventure-card flow-box min-w-0 border border-border bg-card p-4 [overflow-wrap:anywhere]">
              {group.length > 1 ? several(group) : item.kind === 'event' ? event(item) : isOuting(item) ? outing(item) : item.kind === 'post' ? place(item) : small(item)}
            </li>;
          })}</ul>
          {moreFailed && <p role="alert" className="mt-3 text-small text-destructive-text">Could not load more. Try again.</p>}
          {more && <button type="button" className="btn-outline mt-4 w-full" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore && <Loader2 size={16} className="animate-spin" aria-hidden />}Show more</button>}
        </>}

      {onScreen && <OutingPage item={onScreen} onClose={() => setOutingId(null)} onPlace={openStop(onScreen)} onSave={(stop) => setSaving(stopVenue(onScreen, stop))}
        talk={talk(onScreen)} actions={actions(onScreen)} />}
      <ConfirmDialog open={!!deleting} onOpenChange={(o) => { if (!o) setDeleting(null); }} title="Delete this post?" body="Friends will no longer see it. This can't be undone." confirm="Delete post"
        onConfirm={async () => { if (deleting) { await deleteFriendPost(deleting.item_id); void removePostPhotos(deleting.photos ?? []); drop(deleting); } }} />
      <ConfirmDialog open={!!reporting} onOpenChange={(o) => { if (!o) setReporting(null); }} title="Report this post?" body="The Unsaved team will look at it, and you won't see it again. Your friend isn't told." confirm="Report post"
        onConfirm={async () => { if (reporting) { await reportFriendPost(reporting.item_id); drop(reporting); setReported(true); } }} />
      {commenting && <PostComments postId={commenting.item_id} about={commenting.title ?? commenting.name} onCount={countComments} onClose={() => setCommenting(null)} />}
      {saving && <SaveVenueSheet venue={saving} onClose={() => setSaving(null)} onSaved={() => { markSaved(saving); setJustSaved(saving); setSaving(null); }} />}
      {justSaved && <VenueSavedDialog onClose={() => setJustSaved(null)} onPlan={(v) => { setJustSaved(null); setOutingId(null); onPlan(v); }} venue={shared(justSaved)} />}
      {detail && <VenueDetails venue={detail} owned={false} shareUrl={detail.id.startsWith('friend:') ? mapsLink(detail) : undefined}
        onClose={() => setDetail(null)} onSaved={() => {}} onCopied={() => markSaved(detail)}
        onPlan={() => { plan(detail); setDetail(null); setOutingId(null); }} friendsSaid={friendsSaid(detail)}
        unreadCount={unreadCount} onNotifications={onNotifications} />}
    </div>
  );
}
