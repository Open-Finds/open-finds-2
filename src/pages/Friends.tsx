import { useState } from 'react';
import { Camera } from 'lucide-react';
import { PageTitle } from '../components/PageTitle';
import { DiscoverFeed } from '../components/DiscoverFeed';
import { FriendsButton } from '../components/FriendsButton';
import { MemoryForm } from '../components/MemoryForm';
import { MyProfile } from '../components/MyProfile';
import { useAuth } from '../context/AuthContext';
import type { PlanVenues } from '../components/PlanVenuesDialog';
import { useFriends } from '../lib/useFriends';

/**
 * Memories: my picture and my own albums. What friends share moved to the first page (founder, 25 Dec 2026: Home and
 * Discover became one). Its address is still /friends, so old links and notifications keep working.
 */
export function FriendsPage({ memory = null, onPlan, unreadCount, onNotifications }: {
  /** Opened from a notification: the memory it is about. */
  memory?: string | null;
  onPlan: PlanVenues; unreadCount?: number; onNotifications?: () => void;
}) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const list = useFriends();
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [making, setMaking] = useState(false);
  const [openId, setOpenId] = useState(memory);
  const go = (id: string) => { setMaking(false); setOpenId(id); };
  const [made, setMade] = useState(0);
  const [status, setStatus] = useState('');
  const accepted = list.friends.filter((f) => f.status === 'accepted');

  return <div className="ux-page">
    {/* Friends sits beside the bell, which is fixed in the top right corner: the row leaves it room (founder, 17 Dec). */}
    <div className="-mt-[60px] flex min-h-11 items-center justify-between gap-3 pr-14">
      <PageTitle>Memories</PageTitle>
      <FriendsButton list={list} open={friendsOpen} onOpen={setFriendsOpen} />
    </div>
    <button type="button" className="mt-5 flex w-full items-center gap-4 rounded-lg bg-primary-gradient p-4 text-left text-primary-foreground shadow-1 hover:bg-primary-gradient-hover" onClick={() => { setStatus(''); setMaking(true); }}>
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary-foreground text-primary"><Camera size={24} aria-hidden /></span>
      <span className="min-w-0"><span className="look-heading block text-heading">Save a memory</span><span className="block text-small">An album you fill with friends</span></span>
    </button>
    {status && <p role="status" className="mt-3 text-small text-primary-text">{status}</p>}
    <MyProfile />
    {userId && <DiscoverFeed mine userId={userId} friends={accepted} friendIds={accepted.map((f) => f.user_id).sort().join()} hasFriends={accepted.length > 0} refresh={made}
      openId={openId} onOpen={setOpenId} onFriends={() => setFriendsOpen(true)} onPlan={onPlan} unreadCount={unreadCount} onNotifications={onNotifications} />}
    {making && userId && <MemoryForm userId={userId} friends={accepted} onBack={() => setMaking(false)} onAddFriends={() => setFriendsOpen(true)} onOpen={go}
      onMade={(id, kept) => { go(id); setMade((n) => n + 1); if (!kept) setStatus('Saved. Some places could not be added to your venues.'); }} />}
  </div>;
}
