import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Bookmark, CalendarDays, Check, CheckCircle2, ChevronDown, Flag, Heart, Loader2, MapPin, MessageCircle, Star, Tag, Trash2, Users } from 'lucide-react';
import { ACTIVITY_PAGE, deleteFriendPost, fetchDiscoverFeed, reportFriendPost, setPostLiked, type FriendActivity, type SavedVenue } from '../lib/supabase';
import { activityDay, activityVenue, groupFeed, samePlace } from '../lib/friendActivity';
import { removePostPhotos } from '../lib/postPhotos';
import type { SharedVenue } from '../lib/aiSave';
import { hasCached, useCachedState, useRefreshOnReturn } from '../lib/cache';
import { NO_DATE } from '../lib/noDate';
import { categoryOf, displayTags, tagLabel } from '../lib/taxonomy';
import { suburbOf } from '../lib/venuePage';
import { CategoryTag } from './CategoryChips';
import { ConfirmDialog } from './ConfirmDialog';
import { LoadError } from './LoadError';
import { PersonInitial } from './PersonInitial';
import { PostComments } from './PostComments';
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

/** What friends post, save, visit and plan, and my own posts, newest first. */
export function DiscoverFeed({ userId, friendIds, hasFriends, refresh, onFriends, onPlan, unreadCount, onNotifications }: {
  userId: string;
  /** Who my friends are: the list loads again when that changes. */
  friendIds: string;
  hasFriends: boolean;
  /** Goes up when I have posted something. */
  refresh: number;
  onFriends: () => void; onPlan: (venue: SharedVenue) => void;
  unreadCount?: number; onNotifications?: () => void;
}) {
  const [items, setItems] = useCachedState<FriendActivity[]>(KEY, []);
  const [loading, setLoading] = useState(() => !hasCached(KEY));
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [detail, setDetail] = useState<SavedVenue | null>(null);
  const [saving, setSaving] = useState<FriendActivity | null>(null);
  const [deleting, setDeleting] = useState<FriendActivity | null>(null);
  const [reporting, setReporting] = useState<FriendActivity | null>(null);
  const [reported, setReported] = useState(false);
  const [commenting, setCommenting] = useState<FriendActivity | null>(null);
  /** Likes on their way, so a second tap waits for the first. */
  const [liking, setLiking] = useState<Set<string>>(new Set());
  const [likeFailed, setLikeFailed] = useState<string | null>(null);
  /** Long runs of saves that were opened. */
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [justSaved, setJustSaved] = useState<FriendActivity | null>(null);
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
  const markSaved = (place: { name: string; address: string }) => setItems((now) => now.map((i) => i.kind !== 'event' && samePlace(i, place) ? { ...i, is_mine: true } : i));
  const plan = (v: Pick<SavedVenue, 'name' | 'address' | 'type' | 'lat' | 'lon' | 'tags'>) => onPlan({ name: v.name, address: v.address, type: v.type, link: null, lat: v.lat, lon: v.lon, tags: v.tags ?? [] });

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
        <button type="button" aria-pressed={!!item.liked} aria-label={`Like the post about ${item.name}, ${likes} ${likes === 1 ? 'like' : 'likes'}`} onClick={() => void like(item)}
          className={`inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-full px-3 text-small tabular-nums hover:bg-muted ${item.liked ? 'font-semibold text-primary-text' : 'text-muted-foreground'}`}>
          <Heart size={19} fill={item.liked ? 'currentColor' : 'none'} aria-hidden />{likes > 0 && likes}
        </button>
        <button type="button" aria-label={`Comments on the post about ${item.name}, ${comments}`} onClick={() => setCommenting(item)}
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
      ? <button type="button" className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground" aria-label={`Delete your post about ${item.name}`} onClick={() => setDeleting(item)}><Trash2 size={17} aria-hidden /></button>
      : <button type="button" className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground" aria-label={`Report ${item.display_name}'s post about ${item.name}`} onClick={() => setReporting(item)}><Flag size={17} aria-hidden /></button>)}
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
          : <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full text-info hover:bg-info-soft" aria-label={`Save ${g.name}`} onClick={() => setSaving(g)}><Bookmark size={18} aria-hidden /></button>}
      </li>)}</ul>
      {!all && group.length > 3 && <button type="button" className="btn-ghost btn-sm mt-1 w-full" onClick={() => setOpen((now) => new Set(now).add(item.item_id))}><ChevronDown size={16} aria-hidden />Show all {group.length}</button>}
    </>;
  };

  const place = (item: FriendActivity) => <>
    {who(item, DID[item.kind])}
    {item.body && <p className="mt-3 whitespace-pre-line">{item.body}</p>}
    {item.photos?.length ? <PostPhotos photos={item.photos} about={item.name} />
      : item.photo_url && <VenueThumb venueId={item.item_id} type={item.type} photoUrl={item.photo_url} checked canFetch={false} className="mt-3 h-44 w-full" />}
    <h3 className="mt-3 text-subheading"><button type="button" className="min-h-11 text-left" onClick={() => setDetail(activityVenue(item))}>{item.name}</button></h3>
    <p className="flex items-start gap-1 text-sm text-muted-foreground"><MapPin size={13} className="mt-1 shrink-0" aria-hidden />{suburbOf(item.address)}</p>
    <div className="mt-2 flex flex-wrap gap-1.5">
      {item.kind === 'visited' && <span className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success-soft px-2.5 py-0.5 text-xs font-medium text-success"><CheckCircle2 size={11} aria-hidden />Visited</span>}
      {item.rating && <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs text-foreground" aria-label={`Rated ${item.rating} out of 5`}><Star size={11} fill="currentColor" aria-hidden />{item.rating}/5</span>}
      <span className="inline-flex items-center rounded-full border border-border bg-muted px-2.5 py-0.5"><CategoryTag category={categoryOf(item)} className="text-xs text-foreground" /></span>
      {displayTags(item.tags).slice(0, 4).map((tag) => <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-ai-soft px-2 py-0.5 text-xs font-medium text-ai-soft-foreground"><Tag size={12} aria-hidden />{tagLabel(tag)}</span>)}
    </div>
    <div className="mt-3 grid grid-cols-2 gap-2">
      {item.is_mine
        ? <span className="inline-flex min-h-11 items-center justify-center gap-1.5 text-small font-semibold text-success"><Check size={16} aria-hidden />In your venues</span>
        : <button type="button" className="btn-outline btn-sm min-h-11 text-info" aria-label={`Save ${item.name}`} onClick={() => setSaving(item)}><Bookmark size={16} aria-hidden />Save</button>}
      <button type="button" aria-label={`Plan it at ${item.name}`} onClick={() => plan(item)}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border-2 border-accent-highlight text-small font-extrabold text-accent-highlight">Plan It <ArrowRight size={16} aria-hidden /></button>
    </div>
    {item.kind === 'post' && talk(item)}
  </>;

  return (
    <div>
      {reported && <p role="status" className="mt-4 text-small text-muted-foreground">Thanks. We'll take a look.</p>}
      {loading ? <QuokkaLoading label="Loading what friends are up to…" />
        : failed && items.length === 0 ? <LoadError className="mt-6" onRetry={() => { setLoading(true); void load(); }} />
        : items.length === 0 ? (
          <div className="reference-panel mt-6 p-6 text-center">
            <Users size={32} className="mx-auto mb-3 text-muted-foreground" aria-hidden />
            <p className="text-small text-muted-foreground">{hasFriends ? 'Nothing from your friends yet. Their posts, saves and plans will show here.' : 'Good plans need good company. Add friends to see what they post, save and plan.'}</p>
            {!hasFriends && <button type="button" className="btn-outline mt-4" onClick={onFriends}>Add friends</button>}
          </div>
        ) : <>
          <ul className="listing-grid mt-5 items-start" aria-label="From your friends">{groupFeed(items).map((group) => {
            const [item] = group;
            return <li key={item.item_id} className="adventure-card flow-box min-w-0 border border-border bg-card p-4 [overflow-wrap:anywhere]">
              {group.length > 1 ? several(group) : item.kind === 'event' ? event(item) : place(item)}
            </li>;
          })}</ul>
          {moreFailed && <p role="alert" className="mt-3 text-small text-destructive-text">Could not load more. Try again.</p>}
          {more && <button type="button" className="btn-outline mt-4 w-full" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore && <Loader2 size={16} className="animate-spin" aria-hidden />}Show more</button>}
        </>}

      <ConfirmDialog open={!!deleting} onOpenChange={(o) => { if (!o) setDeleting(null); }} title="Delete this post?" body="Friends will no longer see it. This can't be undone." confirm="Delete post"
        onConfirm={async () => { if (deleting) { await deleteFriendPost(deleting.item_id); void removePostPhotos(deleting.photos ?? []); drop(deleting); } }} />
      <ConfirmDialog open={!!reporting} onOpenChange={(o) => { if (!o) setReporting(null); }} title="Report this post?" body="The Unsaved team will look at it, and you won't see it again. Your friend isn't told." confirm="Report post"
        onConfirm={async () => { if (reporting) { await reportFriendPost(reporting.item_id); drop(reporting); setReported(true); } }} />
      {commenting && <PostComments postId={commenting.item_id} about={commenting.name} onCount={countComments} onClose={() => setCommenting(null)} />}
      {saving && <SaveVenueSheet venue={activityVenue(saving)} onClose={() => setSaving(null)} onSaved={() => { markSaved(saving); setJustSaved(saving); setSaving(null); }} />}
      {justSaved && <VenueSavedDialog onClose={() => setJustSaved(null)} onPlan={(v) => { setJustSaved(null); onPlan(v); }}
        venue={{ name: justSaved.name, address: justSaved.address, type: justSaved.type, link: null, lat: justSaved.lat, lon: justSaved.lon, tags: justSaved.tags ?? [] }} />}
      {detail && <VenueDetails venue={detail} owned={false} shareUrl={detail.id.startsWith('friend:') ? mapsLink(detail) : undefined}
        onClose={() => setDetail(null)} onSaved={() => {}} onCopied={() => markSaved(detail)}
        onPlan={() => { plan(detail); setDetail(null); }}
        unreadCount={unreadCount} onNotifications={onNotifications} />}
    </div>
  );
}
