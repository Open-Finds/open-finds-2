import { useState } from 'react';
import { Camera } from 'lucide-react';
import { PageTitle } from '../components/PageTitle';
import { DiscoverFeed } from '../components/DiscoverFeed';
import { DiscoverSection } from '../components/DiscoverSection';
import { FriendsButton } from '../components/FriendsButton';
import { MemoryForm } from '../components/MemoryForm';
import { MyProfile } from '../components/MyProfile';
import { SegmentedControl } from '../components/ui/segmented-control';
import { useAuth } from '../context/AuthContext';
import type { PlanVenues } from '../components/PlanVenuesDialog';
import { useFriends } from '../lib/useFriends';

/**
 * Discover (founder, 17 Dec). Discover: who is free, and what friends share, save and plan. My memories: my own albums,
 * under my picture. Its address is still /friends: /discover opens the planner on old links.
 */
export function FriendsPage({ memory = null, friendsFirst = false, onPlan, onPlanDay, onNewPlan, unreadCount, onNotifications }: {
  /** Opened from a notification: the memory it is about. */
  memory?: string | null;
  /** Opened from a friend request: the list of friends comes first. */
  friendsFirst?: boolean;
  /** A plan on the day someone is free. */
  onPlanDay: (day: string) => void; onNewPlan: () => void;
  onPlan: PlanVenues; unreadCount?: number; onNotifications?: () => void;
}) {
  const { session, displayName } = useAuth();
  const userId = session?.user.id;
  const list = useFriends();
  const [friendsOpen, setFriendsOpen] = useState(friendsFirst);
  const [making, setMaking] = useState(false);
  const [openId, setOpenId] = useState(memory);
  const [tab, setTab] = useState<'friends' | 'mine'>(memory ? 'mine' : 'friends');
  const go = (id: string) => { setMaking(false); setTab('mine'); setOpenId(id); };
  const [made, setMade] = useState(0);
  const [status, setStatus] = useState('');
  const accepted = list.friends.filter((f) => f.status === 'accepted');

  return <div className="ux-page">
    {/* Friends sits beside the bell, which is fixed in the top right corner: the row leaves it room (founder, 17 Dec). */}
    <div className="-mt-[60px] flex min-h-11 items-center justify-between gap-3 pr-14">
      <PageTitle>Discover</PageTitle>
      <FriendsButton list={list} open={friendsOpen} onOpen={setFriendsOpen} />
    </div>
    <SegmentedControl ariaLabel="What to show" tone="brand" className="mt-5 w-full auto-cols-fr" value={tab} onChange={(next) => { setTab(next); setOpenId(null); setStatus(''); }}
      options={[{ value: 'friends', label: 'Discover' }, { value: 'mine', label: 'My memories' }]} />
    {tab === 'friends' && userId && <DiscoverSection userId={userId} name={displayName?.trim().split(/\s+/)[0] || 'there'} friends={accepted} onFriends={() => setFriendsOpen(true)}
      onPlanDay={onPlanDay} onNewPlan={onNewPlan} onPlan={onPlan} onMemory={go} unreadCount={unreadCount} onNotifications={onNotifications} />}
    {tab === 'mine' && <><button type="button" className="mt-5 flex w-full items-center gap-4 rounded-lg bg-primary-gradient p-4 text-left text-primary-foreground shadow-1 hover:bg-primary-gradient-hover" onClick={() => { setStatus(''); setMaking(true); }}>
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary-foreground text-primary"><Camera size={24} aria-hidden /></span>
      <span className="min-w-0"><span className="look-heading block text-heading">Save a memory</span><span className="block text-small">An album you fill with friends</span></span>
    </button>
    {status && <p role="status" className="mt-3 text-small text-primary-text">{status}</p>}
    <MyProfile />
    {userId && <DiscoverFeed mine userId={userId} friends={accepted} friendIds={accepted.map((f) => f.user_id).sort().join()} hasFriends={accepted.length > 0} refresh={made}
      openId={openId} onOpen={setOpenId} onFriends={() => setFriendsOpen(true)} onPlan={onPlan} unreadCount={unreadCount} onNotifications={onNotifications} />}</>}
    {making && userId && <MemoryForm userId={userId} friends={accepted} onBack={() => setMaking(false)} onAddFriends={() => setFriendsOpen(true)} onOpen={go}
      onMade={(id, kept) => { go(id); setMade((n) => n + 1); if (!kept) setStatus('Saved. Some places could not be added to your venues.'); }} />}
  </div>;
}
