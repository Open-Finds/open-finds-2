import { Suspense, useState, type ReactNode } from 'react';
import { UserPlus } from 'lucide-react';
import { APP_URL, copyToClipboard } from '../lib/invite';
import type { useFriends } from '../lib/useFriends';
import { lazyPage } from '../lib/lazyPage';

const FriendsList = lazyPage(() => import('./FriendsList').then((m) => m.FriendsList));

/** The person with a plus: adding friends and answering requests, on Discover and Memories. The page holds `open`, so its other buttons can open it too. */
export function FriendsButton({ list, open, onOpen, children }: { list: ReturnType<typeof useFriends>; open: boolean; onOpen: (open: boolean) => void; /** Drawn instead of the round button (Home's Friends row). */ children?: ReactNode }) {
  const [status, setStatus] = useState('');
  const requests = list.friends.filter((f) => f.status === 'pending' && f.direction === 'incoming').length;
  const invite = async () => {
    const text = 'Good plans need good company. Join me on The Unsaved.';
    try {
      if (navigator.share) await navigator.share({ title: 'The Unsaved', text, url: APP_URL });
      else setStatus(await copyToClipboard(APP_URL) ? 'App link copied. Send it to a friend, then add each other here.' : 'Copy this app link: ' + APP_URL);
    } catch { /* closed without sharing */ }
  };
  return <>
    {children ?? <button type="button" className="reference-bell shrink-0 border border-border" onClick={() => onOpen(true)} aria-label={requests ? `Add friends, ${requests} waiting for an answer` : 'Add friends'}>
      <UserPlus size={22} aria-hidden />
      {requests > 0 && <span aria-hidden className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{requests}</span>}
    </button>}
    {open && <Suspense fallback={null}><FriendsList friends={list} notice={status} onInvite={() => void invite()} onClose={() => onOpen(false)} /></Suspense>}
  </>;
}
