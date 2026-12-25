import { useCallback, useEffect, useMemo, useState } from 'react';
import { Images, Plus } from 'lucide-react';
import { AlbumHero, AlbumStack, ReadyAlbum, RecapLink } from '../components/AlbumCards';
import { DiscoverFeed } from '../components/DiscoverFeed';
import { FriendsButton } from '../components/FriendsButton';
import { MemoryForm } from '../components/MemoryForm';
import { MyPhotos } from '../components/MyPhotos';
import { PageTitle } from '../components/PageTitle';
import type { PlanVenues } from '../components/PlanVenuesDialog';
import { RecapPage } from '../components/RecapPage';
import { SegmentedControl } from '../components/ui/segmented-control';
import { useAuth } from '../context/AuthContext';
import { latestRecap, markSeen, startSeen, type Recap } from '../lib/albums';
import { readCached, useCachedState, useRefreshOnReturn, writeCached } from '../lib/cache';
import { localDate } from '../lib/planner';
import { fetchAlbumFacts, fetchReadyPlans, setAlbumPlan, type AlbumFact, type FriendActivity, type ReadyPlan } from '../lib/supabase';
import { useFriends } from '../lib/useFriends';

const SKIPPED = 'albums:skipped';

/**
 * Albums (founder, 25 Dec 2026), in place of the Discover feed: albums shared with mates, my own photos, and the month in one
 * picture. Its address is still /friends. The feed itself is pages/Friends.tsx, behind FRIENDS_FEED.
 */
export function AlbumsPage({ memory = null, friendsFirst = false, onPlan, unreadCount, onNotifications }: {
  /** Opened from a notification: the album it is about. */
  memory?: string | null;
  /** Opened from a friend request: the list of friends comes first. */
  friendsFirst?: boolean;
  onPlan: PlanVenues; unreadCount?: number; onNotifications?: () => void;
}) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const list = useFriends();
  const [friendsOpen, setFriendsOpen] = useState(friendsFirst);
  const [tab, setTab] = useState<'mates' | 'mine'>('mates');
  const [openId, setOpenId] = useState(memory);
  const [friendAlbum, setFriendAlbum] = useState<string | null>(null);
  const [making, setMaking] = useState<ReadyPlan | 'new' | null>(null);
  const [recap, setRecap] = useState<Recap | null>(null);
  const [made, setMade] = useState(0);
  const [status, setStatus] = useState('');
  const [facts, setFacts] = useCachedState<AlbumFact[]>('albums:facts', []);
  const [ready, setReady] = useCachedState<ReadyPlan[]>('albums:ready', []);
  const [skipped, setSkipped] = useState<string[]>(() => readCached<string[]>(SKIPPED) ?? []);
  const accepted = list.friends.filter((f) => f.status === 'accepted'), friendIds = accepted.map((f) => f.user_id).sort().join();

  // Extras: the albums show without them.
  const extras = useCallback(() => { fetchAlbumFacts().then(setFacts, () => {}); fetchReadyPlans(localDate()).then(setReady, () => {}); }, [setFacts, setReady]);
  useEffect(() => { extras(); }, [extras, userId, made]);
  useRefreshOnReturn(extras);

  const days = useMemo(() => new Map(facts.map((f) => [f.post_id, f.day])), [facts]);
  const yesterday = localDate(new Date(Date.now() - 86_400_000));
  const waiting = ready.filter((p) => !skipped.includes(p.plan_id)).slice(0, 2);
  const go = (id: string) => { setMaking(null); setTab('mates'); setOpenId(id); };

  const layout = (items: FriendActivity[], does: { open: (item: FriendActivity) => void; hold: (item: FriendActivity) => (() => void) | undefined }) => {
    startSeen(items);
    const card = (item: FriendActivity) => ({ item, userId: userId!, day: days.get(item.item_id) ?? item.happened_at, onOpen: () => { markSeen(item); does.open(item); }, onHold: does.hold(item) });
    const [newest, ...rest] = items, month = latestRecap(items, facts, userId!);
    return <>
      {newest && <AlbumHero {...card(newest)} />}
      {waiting.map((plan) => <ReadyAlbum key={plan.plan_id} plan={plan} yesterday={yesterday} onAdd={() => { setStatus(''); setMaking(plan); }}
        onSkip={() => { const next = [...skipped, plan.plan_id].slice(-50); writeCached(SKIPPED, next); setSkipped(next); }} />)}
      {!newest && <div className="reference-panel mt-5 p-6 text-center">
        <Images size={34} className="mx-auto mb-3 text-muted-foreground" aria-hidden />
        <h2 className="text-heading">One album, everyone's photos</h2>
        <p className="mt-1 text-small text-muted-foreground">Start one from a day out and add the mates who came. They can add their photos too.</p>
        <button type="button" className="btn-primary mt-4" onClick={() => setMaking('new')}>Start an album</button>
      </div>}
      {rest.length > 0 && <ul aria-label="More albums" className="mt-6 grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3">{rest.map((item, i) => <li key={item.item_id} className="min-w-0"><AlbumStack index={i} {...card(item)} /></li>)}</ul>}
      {month && <RecapLink recap={month} onOpen={() => setRecap(month)} />}
    </>;
  };

  return <div className="ux-page pb-20">
    {/* Friends sits beside the bell, which is fixed in the top right corner: the row leaves it room (founder, 17 Dec). */}
    <div className="-mt-[60px] flex min-h-11 items-center justify-between gap-3 pr-14">
      <PageTitle>Albums</PageTitle>
      <FriendsButton list={list} open={friendsOpen} onOpen={setFriendsOpen} />
    </div>
    <SegmentedControl ariaLabel="What to show" tone="brand" className="mt-5 w-full auto-cols-fr" value={tab} onChange={(next) => { setTab(next); setOpenId(null); setStatus(''); }}
      options={[{ value: 'mates', label: 'With mates' }, { value: 'mine', label: 'My photos' }]} />
    {status && <p role="status" className="mt-3 text-small text-primary-text">{status}</p>}
    {userId && tab === 'mates' && <>
      <DiscoverFeed mine layout={layout} userId={userId} friends={accepted} friendIds={friendIds} hasFriends={accepted.length > 0} refresh={made}
        openId={openId} onOpen={setOpenId} onFriends={() => setFriendsOpen(true)} onPlan={onPlan} unreadCount={unreadCount} onNotifications={onNotifications} />
      <DiscoverFeed mine={false} albumsOnly userId={userId} friends={accepted} friendIds={friendIds} hasFriends={accepted.length > 0} refresh={made}
        openId={friendAlbum} onOpen={setFriendAlbum} onFriends={() => setFriendsOpen(true)} onPlan={onPlan} unreadCount={unreadCount} onNotifications={onNotifications} />
    </>}
    {userId && tab === 'mine' && <MyPhotos userId={userId} refresh={made} onAlbum={go} />}
    {userId && <button type="button" aria-label="New album" onClick={() => { setStatus(''); setMaking('new'); }}
      className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+116px)] right-4 z-30 grid size-14 place-items-center rounded-lg bg-foreground text-background shadow-3 md:bottom-8 md:right-8"><Plus size={26} aria-hidden /></button>}
    {making && userId && <MemoryForm userId={userId} friends={accepted} start={making === 'new' ? undefined : making} onBack={() => setMaking(null)} onAddFriends={() => setFriendsOpen(true)} onOpen={go}
      onMade={(id, kept) => {
        const plan = making === 'new' ? null : making.plan_id;
        if (plan) { setReady((now) => now.filter((p) => p.plan_id !== plan)); void setAlbumPlan(id, plan).catch(() => {}).then(extras); }
        go(id); setMade((n) => n + 1); if (!kept) setStatus('Saved. Some places could not be added to your venues.');
      }} />}
    {recap && <RecapPage recap={recap} onBack={() => setRecap(null)} />}
  </div>;
}
