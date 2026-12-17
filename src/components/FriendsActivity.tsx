import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Bookmark, Check, CheckCircle2, ChevronRight, Loader2, MapPin, Star, Tag, Users } from 'lucide-react';
import { ACTIVITY_PAGE, fetchFriendsActivity, type FriendActivity, type SavedVenue } from '../lib/supabase';
import { activityDay, activityVenue, samePlace, splitActivity } from '../lib/friendActivity';
import { checkActivitySharing, setActivitySharing, useActivitySharing } from '../lib/activitySharing';
import type { SharedVenue } from '../lib/aiSave';
import { hasCached, useCachedState, useRefreshOnReturn } from '../lib/cache';
import { categoryOf, displayTags, tagLabel } from '../lib/taxonomy';
import { suburbOf } from '../lib/venuePage';
import { CategoryIcon, CategoryTag } from './CategoryChips';
import { LoadError } from './LoadError';
import { MyActivityDialog } from './MyActivityDialog';
import { PersonInitial } from './PersonInitial';
import { SaveVenueSheet } from './SaveVenueSheet';
import { VenueSavedDialog } from './VenueSavedDialog';
import { VenueDetails } from './VenueDetails';
import { VenueThumb } from './VenueThumb';
import { Switch } from './ui/switch';
import { QuokkaLoading } from './Quokka';

const KEY = 'friends:activity';
const mapsLink = (v: SavedVenue) => `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: `${v.name}, ${v.address}` })}`;
/** An old visit has no date of its own, only when the place was saved. */
const when = (item: FriendActivity) => {
  const day = activityDay(item.happened_at);
  return item.dated ? day : `Saved ${day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : day}`;
};

/** The Activity tab: my sharing switch, then friends' saves and visits, newest first. */
export function FriendsActivity({ userId, friendIds, hasFriends, onInvite, onPlan, unreadCount, onNotifications }: {
  userId: string;
  /** Who my friends are: the list loads again when that changes. */
  friendIds: string;
  hasFriends: boolean; onInvite: () => void; onPlan: (venue: SharedVenue) => void;
  unreadCount?: number; onNotifications?: () => void;
}) {
  const { sharing } = useActivitySharing();
  const [switching, setSwitching] = useState(false);
  const [switchFailed, setSwitchFailed] = useState(false);
  const [mineOpen, setMineOpen] = useState(false);
  const [items, setItems] = useCachedState<FriendActivity[]>(KEY, []);
  const [loading, setLoading] = useState(() => !hasCached(KEY));
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [detail, setDetail] = useState<SavedVenue | null>(null);
  const [saving, setSaving] = useState<FriendActivity | null>(null);
  const [justSaved, setJustSaved] = useState<FriendActivity | null>(null);
  // A refresh starts the list again, so an older "Show more" must not add to it.
  const run = useRef(0);

  const load = useCallback(async () => {
    const mine = ++run.current;
    setFailed(false);
    try {
      const rows = await fetchFriendsActivity();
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
    void checkActivitySharing(userId);
    return () => { latestRun.current++; };
  }, [load, userId, friendIds]);
  useRefreshOnReturn(() => void load());

  const loadMore = async () => {
    const mine = run.current;
    setLoadingMore(true); setMoreFailed(false);
    try {
      const rows = await fetchFriendsActivity(items[items.length - 1]);
      if (mine !== run.current) return;
      setItems((now) => [...now, ...rows.filter((r) => !now.some((n) => n.item_id === r.item_id))]);
      setMore(rows.length === ACTIVITY_PAGE);
    } catch { if (mine === run.current) setMoreFailed(true); } finally { setLoadingMore(false); }
  };

  const toggleSharing = async (next: boolean) => {
    setSwitching(true); setSwitchFailed(false);
    try { await setActivitySharing(userId, next); } catch { setSwitchFailed(true); } finally { setSwitching(false); }
  };
  const markSaved = (place: { name: string; address: string }) => setItems((now) => now.map((i) => samePlace(i, place) ? { ...i, is_mine: true } : i));
  const plan = (v: Pick<SavedVenue, 'name' | 'address' | 'type' | 'lat' | 'lon' | 'tags'>) => onPlan({ name: v.name, address: v.address, type: v.type, link: null, lat: v.lat, lon: v.lon, tags: v.tags ?? [] });
  const { latest, older } = splitActivity(items);

  return (
    <div>
      <section aria-label="My sharing" className="flow-box border border-border bg-card p-4">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <label htmlFor="share-activity" className="look-heading text-label">Share my activity</label>
            <p id="share-activity-hint" className="text-small text-muted-foreground">
              {sharing === false ? 'Private. Only you can see your saves and visits.'
                : sharing === null && hasFriends ? 'Not shared yet.'
                : hasFriends ? 'Friends see your saves and visits.' : 'Friends you add will see your saves and visits.'}
            </p>
          </div>
          {/* On by default: until they have been told, nothing is shared, but this is what they will get. */}
          <Switch id="share-activity" aria-describedby="share-activity-hint" checked={sharing !== false} disabled={switching || sharing === undefined} onCheckedChange={(next) => void toggleSharing(next)} />
        </div>
        {switchFailed && <p role="alert" className="mt-2 text-small text-destructive-text">That could not be saved. Check your connection and try again.</p>}
        {sharing !== false && <button type="button" onClick={() => setMineOpen(true)} className="mt-1 inline-flex min-h-11 items-center gap-1 text-small font-semibold text-info">See what friends see<ChevronRight size={16} aria-hidden /></button>}
      </section>

      {loading ? <QuokkaLoading label="Loading what friends are up to…" />
        : failed && items.length === 0 ? <LoadError className="mt-6" onRetry={() => { setLoading(true); void load(); }} />
        : items.length === 0 ? (
          <div className="reference-panel mt-6 p-6 text-center">
            <Users size={32} className="mx-auto mb-3 text-muted-foreground" aria-hidden />
            <p className="text-small text-muted-foreground">{hasFriends ? 'Nothing from your friends yet. Their saves and visits will show here.' : 'Good plans need good company. Add friends to see the places they save and visit.'}</p>
            {!hasFriends && <button type="button" className="btn-outline mt-4" onClick={onInvite}>Invite friends</button>}
          </div>
        ) : <>
          {latest.length > 0 && <section aria-labelledby="latest-activity" className="mt-6">
            <div className="reference-section-heading"><h2 id="latest-activity"><span className="reference-stroke">Latest</span> from friends</h2></div>
            <div className="listing-grid items-start">{latest.map((item, index) => (
              <article key={item.item_id} className="adventure-card flow-box min-w-0 border border-border bg-card p-4 [overflow-wrap:anywhere]">
                <div className="flex items-center gap-3">
                  <PersonInitial name={item.display_name} />
                  <div className="min-w-0"><p><strong>{item.display_name}</strong> {item.kind}</p><p className="text-sm text-muted-foreground">{when(item)}</p></div>
                </div>
                {item.photo_url && <VenueThumb venueId={item.item_id} type={item.type} photoUrl={item.photo_url} checked canFetch={false} className="mt-3 h-44 w-full" />}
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
                    className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full border-2 text-small font-extrabold ${index % 2 ? 'border-accent-highlight text-accent-highlight' : 'border-transparent bg-primary-gradient text-primary-foreground'}`}>
                    Plan It <ArrowRight size={16} aria-hidden />
                  </button>
                </div>
              </article>
            ))}</div>
          </section>}

          {older.length > 0 && <section aria-labelledby="older-activity" className="mt-6">
            <div className="reference-section-heading"><h2 id="older-activity"><span className="reference-stroke">Older</span> saves and visits</h2></div>
            <ul className="reference-panel divide-y divide-border px-4">{older.map((item) => (
              <li key={item.item_id} className="flex items-center gap-3 py-2">
                <PersonInitial name={item.display_name} />
                <button type="button" className="min-h-11 min-w-0 flex-1 text-left [overflow-wrap:anywhere]" onClick={() => setDetail(activityVenue(item))}>
                  <span className="block"><strong>{item.display_name}</strong> {item.kind} <strong>{item.name}</strong></span>
                  <span className="flex items-center gap-1.5 text-sm text-muted-foreground"><CategoryIcon category={categoryOf(item)} size={14} />{when(item)}{item.rating ? ` · ${item.rating}/5` : ''}</span>
                </button>
                {item.is_mine
                  ? <span className="grid size-11 shrink-0 place-items-center text-success" role="img" aria-label={`${item.name} is in your venues`}><Check size={18} aria-hidden /></span>
                  : <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full text-info hover:bg-info-soft" aria-label={`Save ${item.name}`} onClick={() => setSaving(item)}><Bookmark size={18} aria-hidden /></button>}
              </li>
            ))}</ul>
          </section>}
          {moreFailed && <p role="alert" className="mt-3 text-small text-destructive-text">Could not load more. Try again.</p>}
          {more && <button type="button" className="btn-outline mt-4 w-full" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore && <Loader2 size={16} className="animate-spin" aria-hidden />}Show more</button>}
        </>}

      {mineOpen && <MyActivityDialog onClose={() => setMineOpen(false)} />}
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
