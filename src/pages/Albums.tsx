import { useCallback, useEffect, useMemo, useState } from 'react';
import { Images, Plus } from 'lucide-react';
import { AlbumCard, AlbumHero, ReadyAlbum, RecapLink } from '../components/AlbumCards';
import { DiscoverFeed } from '../components/DiscoverFeed';
import { FriendsButton } from '../components/FriendsButton';
import { MyPhotos } from '../components/MyPhotos';
import { NewAlbum } from '../components/NewAlbum';
import { PageTitle } from '../components/PageTitle';
import type { PlanVenues } from '../components/PlanVenuesDialog';
import { RecapPage } from '../components/RecapPage';
import { SegmentedControl } from '../components/ui/segmented-control';
import { useAuth } from '../context/AuthContext';
import { latestRecap, markSeen, startSeen, type Recap } from '../lib/albums';
import { readCached, useCachedState, useRefreshOnReturn, writeCached } from '../lib/cache';
import { localDate } from '../lib/planner';
import { fetchAlbumFacts, fetchAlbumHighlights, fetchReadyPlans, setAlbumPlan, type AlbumFact, type AlbumHighlight, type FriendActivity, type ReadyPlan } from '../lib/supabase';
import { useFriends } from '../lib/useFriends';

const SKIPPED = 'albums:skipped';
/** Someone else is in it too. */
const withMates = (item: FriendActivity) => !item.is_own || (item.people?.length ?? 0) > 0;

/**
 * Albums (founder, 25 and 26 Dec 2026), in place of the Discover feed. Shared memories: albums with mates in them, and the month
 * in one picture. My albums: the ones only I am in, and all my own photos. Its address is still /friends. The feed itself is pages/Friends.tsx, behind FRIENDS_FEED.
 */
export function AlbumsPage({ memory = null, friendsFirst = false, startNew = false, onLeft, onPlan, unreadCount, onNotifications }: {
  /** Opened from a notification: the album it is about. */
  memory?: string | null;
  /** Opened from a friend request: the list of friends comes first. */
  friendsFirst?: boolean;
  /** Opened from the menu's plus, to start an album. */
  startNew?: boolean;
  /** Back from the album it opened on: to the page that opened it, not the list. */
  onLeft?: () => void;
  onPlan: PlanVenues; unreadCount?: number; onNotifications?: () => void;
}) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const list = useFriends();
  const [friendsOpen, setFriendsOpen] = useState(friendsFirst);
  const [tab, setTab] = useState<'mates' | 'mine'>('mates');
  const [openId, setOpenId] = useState(memory);
  const [friendAlbum, setFriendAlbum] = useState<string | null>(null);
  const [making, setMaking] = useState<ReadyPlan | 'new' | null>(startNew ? 'new' : null);
  const [recap, setRecap] = useState<Recap | null>(null);
  const [made, setMade] = useState(0);
  const [status, setStatus] = useState('');
  const [facts, setFacts] = useCachedState<AlbumFact[]>('albums:facts', []);
  const [highlights, setHighlights] = useCachedState<AlbumHighlight[]>('albums:highlights', []);
  const [ready, setReady] = useCachedState<ReadyPlan[]>('albums:ready', []);
  const [skipped, setSkipped] = useState<string[]>(() => readCached<string[]>(SKIPPED) ?? []);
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
  const go = (id: string, mates: boolean) => { setMaking(null); setTab(mates ? 'mates' : 'mine'); setOpenId(id); };

  const layout = (items: FriendActivity[], does: { open: (item: FriendActivity) => void; hold: (item: FriendActivity) => (() => void) | undefined }) => {
    startSeen(items);
    const card = (item: FriendActivity) => ({ item, userId: userId!, day: days.get(item.item_id) ?? item.happened_at, best: highlights.find((h) => h.post_id === item.item_id), onOpen: () => { markSeen(item); does.open(item); }, onHold: does.hold(item) });
    const shared = tab === 'mates', [newest, ...rest] = items.filter((item) => withMates(item) === shared), month = shared && latestRecap(items, facts, userId!);
    return <>
      {newest && <AlbumHero {...card(newest)} />}
      {shared && waiting.map((plan) => <ReadyAlbum key={plan.plan_id} plan={plan} yesterday={yesterday} onAdd={() => { setStatus(''); setMaking(plan); }}
        onSkip={() => { const next = [...skipped, plan.plan_id].slice(-50); writeCached(SKIPPED, next); setSkipped(next); }} />)}
      {!newest && <div className="reference-panel mt-5 p-6 text-center">
        <Images size={34} className="mx-auto mb-3 text-muted-foreground" aria-hidden />
        <h2 className="text-heading">{shared ? "One album, everyone's photos" : 'Albums just for you'}</h2>
        <p className="mt-1 text-small text-muted-foreground">{shared ? 'Start one from a day out and add the mates who came. They can add their photos too.' : 'Start one without adding mates, and only you can see it.'}</p>
        <button type="button" className="btn-outline mt-4" onClick={() => setMaking('new')}>Start an album</button>
      </div>}
      {!shared && <MyPhotos userId={userId!} refresh={made} onChanged={() => setMade((n) => n + 1)} onAlbum={setOpenId} />}
      {rest.length > 0 && <ul aria-label="More albums" className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">{rest.map((item) => <li key={item.item_id} className="min-w-0"><AlbumCard {...card(item)} /></li>)}</ul>}
      {month && <RecapLink recap={month} onOpen={() => setRecap(month)} />}
    </>;
  };

  return <div className="ux-page pb-20">
    {/* Friends sits beside the bell, which is fixed in the top right corner: the row leaves it room (founder, 17 Dec). */}
    <div className="-mt-[60px] flex min-h-11 items-center gap-2 pr-14">
      <div className="mr-auto min-w-0"><PageTitle>Albums</PageTitle></div>
      {userId && <button type="button" aria-label="New album" onClick={() => { setStatus(''); setMaking('new'); }} className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-gradient text-primary-foreground shadow-1"><Plus size={24} aria-hidden /></button>}
      <FriendsButton list={list} open={friendsOpen} onOpen={setFriendsOpen} />
    </div>
    <SegmentedControl ariaLabel="What to show" tone="brand" className="mt-4 w-full auto-cols-fr [&>button]:min-h-11 [&>button]:px-1 [&>button]:text-[0.9375rem]" value={tab} onChange={(next) => { setTab(next); setOpenId(null); setStatus(''); }}
      options={[{ value: 'mates', label: 'Shared memories' }, { value: 'mine', label: 'My albums' }]} />
    {status && <p role="status" className="mt-3 text-small text-primary-text">{status}</p>}
    {userId && <>
      <DiscoverFeed mine layout={layout} userId={userId} friends={accepted} friendIds={friendIds} hasFriends={accepted.length > 0} refresh={made}
        openId={openId} onOpen={(id) => { if (!id && onLeft && openId === memory) onLeft(); else setOpenId(id); }} onFriends={() => setFriendsOpen(true)} onPlan={onPlan} unreadCount={unreadCount} onNotifications={onNotifications} />
      {tab === 'mates' && <DiscoverFeed mine={false} albumsOnly userId={userId} friends={accepted} friendIds={friendIds} hasFriends={accepted.length > 0} refresh={made}
        openId={friendAlbum} onOpen={setFriendAlbum} onFriends={() => setFriendsOpen(true)} onPlan={onPlan} unreadCount={unreadCount} onNotifications={onNotifications} />}
    </>}
    {making && userId && <NewAlbum userId={userId} friends={accepted} start={making === 'new' ? undefined : making} onBack={() => setMaking(null)} onAddFriends={() => setFriendsOpen(true)}
      onMade={(id, kept, mates) => {
        const plan = making === 'new' ? null : making.plan_id;
        if (plan) { setReady((now) => now.filter((p) => p.plan_id !== plan)); void setAlbumPlan(id, plan).catch(() => {}).then(extras); }
        go(id, mates); setMade((n) => n + 1); if (!kept) setStatus('Saved. Some places could not be added to your venues.');
      }} />}
    {recap && <RecapPage recap={recap} onBack={() => setRecap(null)} />}
  </div>;
}
