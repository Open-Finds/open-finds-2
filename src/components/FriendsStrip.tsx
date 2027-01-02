import { UserPlus } from 'lucide-react';
import type { useFriends } from '../lib/useFriends';
import { Faces } from './Face';
import { FriendsButton } from './FriendsButton';

/** My friends, any request, and adding one, with words: the same row on You and on Discover's Friends side (founder, 2 Jan 2027). */
export function FriendsStrip({ list, open, onOpen, className = '' }: { list: ReturnType<typeof useFriends>; open: boolean; onOpen: (open: boolean) => void; className?: string }) {
  const { friends, loading, failed } = list, mine = friends.filter((f) => f.status === 'accepted'), asking = friends.filter((f) => f.status === 'pending' && f.direction === 'incoming').length;
  const title = mine.length ? `${mine.length} ${mine.length === 1 ? 'friend' : 'friends'}` : loading || failed ? 'Friends' : 'No friends yet';
  const line = asking ? `${asking} ${asking === 1 ? 'request' : 'requests'}` : mine.length || loading || failed ? '' : 'Better with company';
  return <FriendsButton list={list} open={open} onOpen={onOpen}><div className={`flex min-h-16 items-center gap-2 rounded-lg bg-muted px-2.5 py-2 ${className}`}>
    <button type="button" aria-label={[title, line].filter(Boolean).join(', ')} onClick={() => onOpen(true)} className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-md text-left">
      {mine.length > 0 && <span className="max-[359px]:hidden"><Faces people={mine.map((f) => ({ id: f.user_id, name: f.display_name }))} size={32} most={3} count={false} /></span>}
      <span className="min-w-0"><span className="block truncate text-label">{title}</span>{line && <span className={`block truncate text-small ${asking ? 'font-semibold text-primary-text' : 'text-muted-foreground'}`}>{line}</span>}</span></button>
    <button type="button" className="btn-ai-soft shrink-0" onClick={() => onOpen(true)}><UserPlus size={18} aria-hidden />Add friends</button>
  </div></FriendsButton>;
}
