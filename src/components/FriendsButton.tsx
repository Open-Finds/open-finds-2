import { Suspense, useState, type ReactNode } from 'react';
import { UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { APP_URL, shareOrCopy } from '../lib/invite';
import { friendLink } from '../lib/profilePage';
import type { useFriends } from '../lib/useFriends';
import { lazyPage } from '../lib/lazyPage';

const FriendsList = lazyPage(() => import('./FriendsList').then((m) => m.FriendsList));

/** The person with a plus: adding friends and answering requests, on Discover and Memories. The page holds `open`, so its other buttons can open it too. */
export function FriendsButton({ list, open, onOpen, children }: { list: ReturnType<typeof useFriends>; open: boolean; onOpen: (open: boolean) => void; /** Drawn instead of the round button (Home's Friends row). */ children?: ReactNode }) {
  const [status, setStatus] = useState(''), { username } = useAuth();
  const requests = list.friends.filter((f) => f.status === 'pending' && f.direction === 'incoming').length;
  const invite = async () => {
    // My own link, which opens on adding me (founder, 2 Jan 2027).
    const url = (username && friendLink(username)) || APP_URL;
    setStatus('');
    try { if (await shareOrCopy('The Unsaved', 'Add me on The Unsaved, and we can plan things together.', url) === 'copied') setStatus('Your link is copied. Paste it to a friend.'); }
    catch { setStatus('Copy this link and send it: ' + url); }
  };
  return <>
    {children ?? <button type="button" className="reference-bell shrink-0 border border-border" onClick={() => onOpen(true)} aria-label={requests ? `Add friends, ${requests} waiting for an answer` : 'Add friends'}>
      <UserPlus size={22} aria-hidden />
      {requests > 0 && <span aria-hidden className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{requests}</span>}
    </button>}
    {open && <Suspense fallback={null}><FriendsList friends={list} notice={status} onInvite={() => void invite()} onClose={() => onOpen(false)} /></Suspense>}
  </>;
}
