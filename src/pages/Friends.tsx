import { useState } from 'react';
import { Camera, Users } from 'lucide-react';
import { PageTitle } from '../components/PageTitle';
import { DiscoverFeed } from '../components/DiscoverFeed';
import { FriendsWindow } from '../components/FriendsWindow';
import { OutingDialog } from '../components/OutingDialog';
import { useAuth } from '../context/AuthContext';
import type { PlanVenues } from '../components/PlanVenuesDialog';
import { APP_URL, copyToClipboard } from '../lib/invite';
import { useFriends } from '../lib/useFriends';

/**
 * Discover (founder, 17 Dec; was the Friends page): friends' outings, large, and what they save, visit and plan,
 * newest first. The friends list sits behind the small button. Its address is still /friends: /discover opens the planner on old links.
 */
export function FriendsPage({ onPlan, unreadCount, onNotifications }: {
  onPlan: PlanVenues; unreadCount?: number; onNotifications?: () => void;
}) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const list = useFriends();
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [posts, setPosts] = useState(0);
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
      <button type="button" data-tip="friends" className="reference-bell shrink-0 border border-border" onClick={() => setFriendsOpen(true)} aria-label={requests ? `Friends, ${requests} waiting for an answer` : 'Friends'}>
        <Users size={21} aria-hidden />
        {requests > 0 && <span aria-hidden className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{requests}</span>}
      </button>
    </div>
    <button type="button" className="mt-5 flex w-full items-center gap-4 rounded-lg bg-primary-gradient p-4 text-left text-primary-foreground shadow-1 hover:bg-primary-gradient-hover" onClick={() => setSharing(true)}>
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary-foreground text-primary"><Camera size={24} aria-hidden /></span>
      <span className="min-w-0"><span className="look-heading block text-heading">Share an outing</span><span className="block text-small">Photos, a few words, where you went</span></span>
    </button>
    {status && <p role="status" className="mt-3 text-small text-primary-text">{status}</p>}
    {userId && <DiscoverFeed userId={userId} friendIds={accepted.map((f) => f.user_id).sort().join()} hasFriends={accepted.length > 0} refresh={posts}
      onFriends={() => setFriendsOpen(true)} onPlan={onPlan} unreadCount={unreadCount} onNotifications={onNotifications} />}
    {friendsOpen && <FriendsWindow friends={list} onInvite={() => void invite()} onClose={() => setFriendsOpen(false)} />}
    {sharing && userId && <OutingDialog userId={userId} onClose={() => setSharing(false)} onShared={(kept) => { setSharing(false); setStatus(kept ? 'Shared with your friends.' : 'Shared with your friends. Some places could not be added to your venues.'); setPosts((n) => n + 1); }} />}
  </div>;
}
