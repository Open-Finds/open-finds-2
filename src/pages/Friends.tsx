import { useState } from 'react';
import { Camera, UserPlus } from 'lucide-react';
import { PageTitle } from '../components/PageTitle';
import { DiscoverFeed } from '../components/DiscoverFeed';
import { FriendsList } from '../components/FriendsList';
import { MemoryForm } from '../components/MemoryForm';
import { MyProfile } from '../components/MyProfile';
import { SegmentedControl } from '../components/ui/segmented-control';
import { useAuth } from '../context/AuthContext';
import type { PlanVenues } from '../components/PlanVenuesDialog';
import { APP_URL, copyToClipboard } from '../lib/invite';
import { useFriends } from '../lib/useFriends';

/**
 * Discover (founder, 17 Dec; was the Friends page). Friends: the memories they show, large, and what they save, visit
 * and plan. My memories: my own albums, under my picture. Adding friends is behind the small button. Its address is still /friends: /discover opens the planner on old links.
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
  const [tab, setTab] = useState<'friends' | 'mine'>(memory ? 'mine' : 'friends');
  const [openId, setOpenId] = useState(memory);
  const go = (id: string) => { setMaking(false); setTab('mine'); setOpenId(id); };
  const [made, setMade] = useState(0);
  const [status, setStatus] = useState('');
  const accepted = list.friends.filter((f) => f.status === 'accepted');
  const requests = list.friends.filter((f) => f.status === 'pending' && f.direction === 'incoming').length;
  const invite = async () => {
    const text = 'Good plans need good company. Join me on The Unsaved.';
    try {
      if (navigator.share) await navigator.share({ title: 'The Unsaved', text, url: APP_URL });
      else setStatus(await copyToClipboard(APP_URL) ? 'App link copied. Send it to a friend, then add each other here.' : 'Copy this app link: ' + APP_URL);
    } catch { /* closed without sharing */ }
  };

  return <div className="ux-page">
    {/* Friends sits beside the bell, which is fixed in the top right corner: the row leaves it room (founder, 17 Dec). */}
    <div className="-mt-[60px] flex min-h-11 items-center justify-between gap-3 pr-14">
      <PageTitle>Discover</PageTitle>
      <button type="button" data-tip="friends" className="reference-bell shrink-0 border border-border" onClick={() => setFriendsOpen(true)} aria-label={requests ? `Add friends, ${requests} waiting for an answer` : 'Add friends'}>
        <UserPlus size={22} aria-hidden />
        {requests > 0 && <span aria-hidden className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{requests}</span>}
      </button>
    </div>
    <button type="button" className="mt-5 flex w-full items-center gap-4 rounded-lg bg-primary-gradient p-4 text-left text-primary-foreground shadow-1 hover:bg-primary-gradient-hover" onClick={() => { setStatus(''); setMaking(true); }}>
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary-foreground text-primary"><Camera size={24} aria-hidden /></span>
      <span className="min-w-0"><span className="look-heading block text-heading">Save a memory</span><span className="block text-small">An album you fill with friends</span></span>
    </button>
    {status && <p role="status" className="mt-3 text-small text-primary-text">{status}</p>}
    <SegmentedControl ariaLabel="What to show" tone="brand" className="mt-5 w-full auto-cols-fr" value={tab} onChange={(next) => { setTab(next); setOpenId(null); setStatus(''); }}
      options={[{ value: 'friends', label: 'Discover' }, { value: 'mine', label: 'My memories' }]} />
    {tab === 'mine' && <MyProfile />}
    {userId && <DiscoverFeed key={tab} mine={tab === 'mine'} userId={userId} friends={accepted} friendIds={accepted.map((f) => f.user_id).sort().join()} hasFriends={accepted.length > 0} refresh={made}
      openId={openId} onOpen={setOpenId} onFriends={() => setFriendsOpen(true)} onPlan={onPlan} unreadCount={unreadCount} onNotifications={onNotifications} />}
    {making && userId && <MemoryForm userId={userId} friends={accepted} onBack={() => setMaking(false)} onAddFriends={() => setFriendsOpen(true)} onOpen={go}
      onMade={(id, kept) => { go(id); setMade((n) => n + 1); if (!kept) setStatus('Saved. Some places could not be added to your venues.'); }} />}
    {friendsOpen && <FriendsList friends={list} onInvite={() => void invite()} onClose={() => setFriendsOpen(false)} />}
  </div>;
}
