import { useCallback, useEffect, useMemo, useState } from 'react';
import { Images, Plus } from 'lucide-react';
import { AlbumCard, AlbumHero, ReadyAlbum, RecapLink } from '../components/AlbumCards';
import { DiscoverFeed } from '../components/DiscoverFeed';
import { FriendsButton } from '../components/FriendsButton';
import { MyPhotos } from '../components/MyPhotos';
import { NewAlbum } from '../components/NewAlbum';
import type { PlanVenues } from '../components/PlanVenuesDialog';
import { RecapPage } from '../components/RecapPage';
import { YouHead, type YouSide } from '../components/YouHead';
import { useAuth } from '../context/AuthContext';
import { latestRecap, markSeen, skipPlan, skippedPlans, startSeen, type Recap } from '../lib/albums';
import { useCachedState, useRefreshOnReturn } from '../lib/cache';
import { localDate } from '../lib/planner';
import { fetchAlbumFacts, fetchAlbumHighlights, fetchReadyPlans, setAlbumPlan, type AlbumFact, type AlbumHighlight, type FriendActivity, type ReadyPlan } from '../lib/supabase';
import { useFriends } from '../lib/useFriends';

/**
 * The Albums side of You (founder, 25 and 26 Dec 2026): every album I am in, just mine and with friends, in one list, newest first.
 * Each says who can see it. Its address is still /friends. The old feed is pages/Friends.tsx, behind FRIENDS_FEED.
 */
export function AlbumsPage({ you, memory = null, opens, friendsFirst = false, startNew = null, onLeft, onPlan, unreadCount, onNotifications }: {
  /** The two sides of You, and Settings. */
  you: { side: YouSide; onSide: (side: YouSide) => void; onSettings: () => void };
  /** Opened from a notification: the album it is about. */
  memory?: string | null;
  /** What is open in that album from the start. */
  opens?: 'ranking';
  /** Opened from a friend request: the list of friends comes first. */
  friendsFirst?: boolean;
  /** Opened to start an album: an empty one, or of a plan that has just ended. */
  startNew?: ReadyPlan | 'new' | null;
  /** Back from the album it opened on: to the page that opened it, not the list. */
  onLeft?: () => void;
  onPlan: PlanVenues; unreadCount?: number; onNotifications?: () => void;
}) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const list = useFriends();
  const [friendsOpen, setFriendsOpen] = useState(friendsFirst);
  const [openId, setOpenId] = useState(memory);
  const [making, setMaking] = useState<ReadyPlan | 'new' | null>(startNew);
  const [recap, setRecap] = useState<Recap | null>(null);
  const [made, setMade] = useState(0);
  const [status, setStatus] = useState('');
  const [facts, setFacts] = useCachedState<AlbumFact[]>('albums:facts', []);
  const [highlights, setHighlights] = useCachedState<AlbumHighlight[]>('albums:highlights', []);
  const [ready, setReady] = useCachedState<ReadyPlan[]>('albums:ready', []);
  const [skipped, setSkipped] = useState(skippedPlans);
  const accepted = list.friends.filter((f) => f.status === 'accepted'), friendIds = accepted.map((f) => f.user_id).sort().join();

  // Extras: the albums show without them.
  const extras = useCallback(() => { fetchAlbumFacts().then(setFacts, () => {}); fetchReadyPlans(localDate()).then(setReady, () => {}); }, [setFacts, setReady]);
  useEffect(() => { extras(); }, [extras, userId, made]);
  useRefreshOnReturn(extras);
  // Again after an album was open: something may have been said or ranked in it.
  useEffect(() => { if (!openId) fetchAlbumHighlights().then(setHighlights, () => {}); }, [setHighlights, userId, made, openId]);

  const days = useMemo(() => new Map(facts.map((f) => [f.post_id, f.day])), [facts]);
  const yesterday = localDate(new Date(Date.now() - 86_400_000));
  const waiting = ready.filter((p) => !skipped.includes(p.plan_id)).slice(0, 2);

  const layout = (items: FriendActivity[], does: { open: (item: FriendActivity) => void; hold: (item: FriendActivity) => (() => void) | undefined }) => {
    startSeen(items);
    const card = (item: FriendActivity) => ({ item, userId: userId!, day: days.get(item.item_id) ?? item.happened_at, best: highlights.find((h) => h.post_id === item.item_id), onOpen: () => { markSeen(item); does.open(item); }, onHold: does.hold(item) });
    const [newest, ...rest] = items, month = latestRecap(items, facts, userId!);
    return <>
      {newest && <AlbumHero {...card(newest)} />}
      {waiting.map((plan) => <ReadyAlbum key={plan.plan_id} plan={plan} yesterday={yesterday} onAdd={() => { setStatus(''); setMaking(plan); }} onSkip={() => setSkipped(skipPlan(plan.plan_id))} />)}
      {!newest && <div className="reference-panel mt-5 p-6 text-center">
        <Images size={34} className="mx-auto mb-3 text-muted-foreground" aria-hidden />
        <h2 className="text-heading">Keep the good days</h2>
        <p className="mt-1 text-small text-muted-foreground">Make an album for yourself, or add friends so everyone can put photos in.</p>
        <button type="button" className="btn-primary mt-4" onClick={() => setMaking('new')}><Plus size={18} aria-hidden />Start an album</button>
      </div>}
      {rest.length > 0 && <ul aria-label="More albums" className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">{rest.map((item) => <li key={item.item_id} className="min-w-0"><AlbumCard {...card(item)} /></li>)}</ul>}
      {newest && <button type="button" className="btn-ai-soft mt-4 w-full" onClick={() => { setStatus(''); setMaking('new'); }}><Plus size={18} aria-hidden />New album</button>}
      <MyPhotos userId={userId!} refresh={made} onChanged={() => setMade((n) => n + 1)} onAlbum={setOpenId} />
      {month && <RecapLink recap={month} onOpen={() => setRecap(month)} />}
    </>;
  };

  return <div className="ux-page pb-20">
    <YouHead {...you} friends={<FriendsButton list={list} open={friendsOpen} onOpen={setFriendsOpen} />} />
    {status && <p role="status" className="mt-3 text-small text-primary-text">{status}</p>}
    {userId && <>
      <DiscoverFeed mine layout={layout} userId={userId} friends={accepted} friendIds={friendIds} hasFriends={accepted.length > 0} refresh={made}
        openId={openId} opens={openId === memory ? opens : undefined} onOpen={(id) => { if (!id && onLeft && openId === memory) onLeft(); else setOpenId(id); }} onFriends={() => setFriendsOpen(true)} onPlan={onPlan} unreadCount={unreadCount} onNotifications={onNotifications} />
    </>}
    {making && userId && <NewAlbum userId={userId} friends={accepted} start={making === 'new' ? undefined : making} onBack={() => setMaking(null)} onAddFriends={() => setFriendsOpen(true)}
      onMade={(id, kept) => {
        const plan = making === 'new' ? null : making.plan_id;
        if (plan) { setReady((now) => now.filter((p) => p.plan_id !== plan)); void setAlbumPlan(id, plan).catch(() => {}).then(extras); }
        setMaking(null); setOpenId(id); setMade((n) => n + 1); if (!kept) setStatus('Saved. Some places could not be added to your places.');
      }} />}
    {recap && <RecapPage recap={recap} onBack={() => setRecap(null)} />}
  </div>;
}
