import { useCallback, useState, type ReactNode } from 'react';
import { Camera, Hand, Images, type LucideIcon } from 'lucide-react';
import { useFreeDays } from '../lib/freeDays';
import { activityDay } from '../lib/friendActivity';
import type { useFriends } from '../lib/useFriends';
import { DiscoverFeed } from './DiscoverFeed';
import { FreeCard, FreeDayDialog, FreePersonDialog, FreeTray } from './FreeDays';
import { FriendsButton } from './FriendsButton';
import { MemoryForm } from './MemoryForm';
import { PlanIcon } from './PlanIcon';
import { PersonInitial } from './PersonInitial';
import { ReviewForm } from './ReviewForm';
import type { PlanVenues } from './PlanVenuesDialog';

/**
 * What Discover is made of under my next plan (founder, 25 Dec 2026): who is free, the box to share from, and the feed
 * of what friends share, save and plan.
 */
export function DiscoverSection({ userId, name, list, friendsFirst = false, aside, onPlanDay, onNewPlan, onPlan, onMemory, unreadCount, onNotifications }: {
  userId: string; name: string; list: ReturnType<typeof useFriends>;
  /** Opened from a friend request: the list of friends comes first. */
  friendsFirst?: boolean;
  /** Something of mine, a few cards into the feed. */
  aside?: ReactNode;
  /** A plan on the day someone is free. */
  onPlanDay: (day: string) => void; onNewPlan: () => void; onPlan: PlanVenues;
  /** An album only its people see: it is on Memories, not here. */
  onMemory: (id: string) => void;
  unreadCount?: number; onNotifications?: () => void;
}) {
  const friends = list.friends.filter((f) => f.status === 'accepted');
  const friendIds = friends.map((f) => f.user_id).sort().join();
  const free = useFreeDays(friendIds);
  const [friendsOpen, setFriendsOpen] = useState(friendsFirst);
  const [making, setMaking] = useState<'free' | 'review' | 'album' | null>(null);
  const [personId, setPersonId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [made, setMade] = useState(0);
  const [status, setStatus] = useState('');
  const start = (what: typeof making) => { setStatus(''); setMaking(what); };
  const closePerson = useCallback(() => setPersonId(null), []);
  const shared = (said: string) => { setMaking(null); setMade((n) => n + 1); setStatus(said); };
  const does = { onKeen: (d: Parameters<typeof free.keen>[0]) => void free.keen(d), onRemove: (d: Parameters<typeof free.remove>[0]) => void free.remove(d), onPlan: onPlanDay };
  const actions: { label: string; Icon: LucideIcon | typeof PlanIcon; go: () => void }[] = [
    { label: 'Free day', Icon: Hand, go: () => start('free') },
    { label: 'Photo review', Icon: Camera, go: () => start('review') },
    { label: 'Album', Icon: Images, go: () => start('album') },
    { label: 'Plan', Icon: PlanIcon, go: onNewPlan },
  ];

  return <>
    <FreeTray days={free.days} onAdd={() => start('free')} onOpen={setPersonId} />
    <section aria-label="Share something" className="reference-panel mt-3 p-3">
      <div className="flex items-center gap-3"><PersonInitial name={name} /><p className="min-w-0 truncate text-muted-foreground">Share something, {name}…</p></div>
      <div className="mt-2 grid grid-cols-4 gap-1 border-t border-border pt-2">{actions.map(({ label, Icon, go }) =>
        <button key={label} type="button" onClick={go} className="grid min-h-14 content-center justify-items-center gap-1 rounded-md text-center text-xs font-semibold leading-tight hover:bg-muted"><Icon size={21} className="text-info" aria-hidden />{label}</button>)}</div>
    </section>
    {status && <p role="status" className="mt-3 text-small font-semibold text-success">{status}</p>}
    {free.problem && !personId && <p role="alert" className="mt-3 text-small text-destructive-text">{free.problem}</p>}
    <div className="mt-6 flex min-h-11 items-center justify-between gap-3">
      <h2 className="look-heading min-w-0 text-heading">What friends are up to</h2>
      <FriendsButton list={list} open={friendsOpen} onOpen={setFriendsOpen} />
    </div>
    <DiscoverFeed mine={false} userId={userId} friends={friends} friendIds={friendIds} hasFriends={friends.length > 0} refresh={made} openId={openId} onOpen={setOpenId}
      onFriends={() => setFriendsOpen(true)} onPlan={onPlan} unreadCount={unreadCount} onNotifications={onNotifications} aside={aside}
      free={free.days.map((d) => ({ id: d.id, at: d.created_at, card: <FreeCard item={d} posted={activityDay(d.created_at)} {...does} /> }))} />
    {making === 'free' && <FreeDayDialog onClose={() => setMaking(null)} onSaved={() => { setMaking(null); setStatus('Your friends can see it now.'); void free.reload(); }} />}
    {making === 'review' && <ReviewForm userId={userId} onBack={() => setMaking(null)}
      onShared={(kept) => shared(kept ? 'Shared with your friends.' : 'Shared. The place could not be added to your venues.')} />}
    {making === 'album' && <MemoryForm userId={userId} friends={friends} showFriends onBack={() => setMaking(null)} onAddFriends={() => setFriendsOpen(true)} onOpen={onMemory}
      onMade={(id, kept, forFriends) => { if (forFriends) shared(kept ? 'Shared with your friends.' : 'Shared. Some places could not be added to your venues.'); else { setMaking(null); onMemory(id); } }} />}
    {personId && <FreePersonDialog days={free.days.filter((d) => d.user_id === personId)} problem={free.problem} onClose={closePerson} onAdd={() => { setPersonId(null); start('free'); }} {...does} />}
  </>;
}
