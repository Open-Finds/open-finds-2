import { useState } from 'react';
import { SquarePen, Users } from 'lucide-react';
import { PageTitle } from '../components/PageTitle';
import { DiscoverFeed } from '../components/DiscoverFeed';
import { FriendsWindow } from '../components/FriendsWindow';
import { PostDialog } from '../components/PostDialog';
import { useAuth } from '../context/AuthContext';
import type { SharedVenue } from '../lib/aiSave';
import { APP_URL, copyToClipboard } from '../lib/invite';
import { useFriends } from '../lib/useFriends';

/**
 * Discover (founder, 17 Dec; was the Friends page): what friends post, save, visit and plan, newest first. The
 * friends list sits behind the small button. Its address is still /friends: /discover opens the planner on old links.
 */
export function FriendsPage({ onPlan, unreadCount, onNotifications }: {
  onPlan: (venue: SharedVenue) => void; unreadCount?: number; onNotifications?: () => void;
}) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const list = useFriends();
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [posting, setPosting] = useState(false);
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
    <PageTitle>Discover</PageTitle>
    {/* Friends stays on the left: the bell is fixed in the top right corner and covered it (founder, 17 Dec). */}
    <div className="mt-5 flex gap-2">
      <button type="button" data-tip="friends" className="btn-outline btn-sm min-h-12 shrink-0" onClick={() => setFriendsOpen(true)} aria-label={requests ? `Friends, ${requests} waiting for an answer` : 'Friends'}>
        <Users size={17} aria-hidden />Friends
        {requests > 0 && <span aria-hidden className="grid size-5 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{requests}</span>}
      </button>
      <button type="button" className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-card px-3 text-left text-small text-muted-foreground" onClick={() => setPosting(true)}>
        <SquarePen size={18} className="shrink-0 text-info" aria-hidden />Post about a place
      </button>
    </div>
    {status && <p role="status" className="mt-3 text-small text-primary-text">{status}</p>}
    {userId && <DiscoverFeed userId={userId} friendIds={accepted.map((f) => f.user_id).sort().join()} hasFriends={accepted.length > 0} refresh={posts}
      onFriends={() => setFriendsOpen(true)} onPlan={onPlan} unreadCount={unreadCount} onNotifications={onNotifications} />}
    {friendsOpen && <FriendsWindow friends={list} onInvite={() => void invite()} onClose={() => setFriendsOpen(false)} />}
    {posting && userId && <PostDialog userId={userId} onClose={() => setPosting(false)} onPosted={() => { setPosting(false); setStatus('Posted.'); setPosts((n) => n + 1); }} />}
  </div>;
}
