import { useEffect, useState } from 'react';
import { Check, UserPlus } from 'lucide-react';
import { Face } from '../components/Face';
import { LoadError } from '../components/LoadError';
import { PageHead } from '../components/PageHead';
import { PageSkeleton } from '../components/PageSkeleton';
import { useAuth } from '../context/AuthContext';
import { askProblem } from '../lib/people';
import { clearVenueAction } from '../lib/pendingVenue';
import { acceptFriendRequest, searchUsers, sendFriendRequest, type PublicProfile } from '../lib/supabase';
import { useFriends } from '../lib/useFriends';

/**
 * Somebody's friend link (/u/<username>), opened by someone signed in (founder, 2 Jan 2027). Adding them sends a request, so a link
 * that is passed on never lets a stranger in by itself.
 */
export function AddFriendPage({ username, onBack, onFriends }: { username: string; onBack: () => void; onFriends: () => void }) {
  const { session } = useAuth(), list = useFriends();
  const [who, setWho] = useState<PublicProfile | null>(), [failed, setFailed] = useState(false), [again, setAgain] = useState(0), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  // Being here is what the link was waiting for.
  useEffect(() => clearVenueAction(), []);
  useEffect(() => {
    let live = true; setFailed(false); setWho(undefined);
    searchUsers(username).then((found) => { if (live) setWho(found.find((p) => p.username?.toLowerCase() === username.toLowerCase()) ?? null); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [username, again]);
  const between = who && list.friends.find((f) => f.user_id === who.id), isFriend = between?.status === 'accepted', theyAsked = between?.status === 'pending' && between.direction === 'incoming';
  const add = async () => {
    setBusy(true); setProblem('');
    try { if (theyAsked) await acceptFriendRequest(between.friendship_id); else await sendFriendRequest(who!.id); await list.reload(); } catch (e) { setProblem(askProblem(e)); }
    setBusy(false);
  };
  const first = who?.display_name.trim().split(/\s+/)[0];
  return <div className="ux-page ux-narrow"><PageHead title="Add a friend" onBack={onBack} />
    {failed ? <LoadError onRetry={() => setAgain((n) => n + 1)} /> : who === undefined || (list.loading && who) ? <PageSkeleton />
      : !who ? <p className="mt-6 text-center text-body text-muted-foreground">Nobody is called @{username} any more. Ask them to send you a new link.</p>
      : <section className="mt-6 grid justify-items-center gap-3 text-center [overflow-wrap:anywhere]">
        <Face name={who.display_name} className="size-24 text-title" />
        <div><h2 className="text-title">{who.display_name}</h2><p className="text-small text-muted-foreground">@{who.username}</p></div>
        {who.id === session?.user.id ? <p className="text-body">This is your own link. Send it to a friend.</p>
          : isFriend ? <><p role="status" className="text-body">You and {first} are friends.</p><button type="button" className="btn-primary btn-lg w-full max-w-sm" onClick={onFriends}>See your friends</button></>
          : between?.status === 'pending' && !theyAsked ? <p role="status" className="flex items-center gap-2 text-body"><Check size={18} aria-hidden />Asked. We'll tell you when {first} says yes.</p>
          : <><p className="text-body text-muted-foreground">Friends see each other's top 3, albums and visits.</p><button type="button" className="btn-primary btn-lg w-full max-w-sm" disabled={busy} onClick={() => void add()}><UserPlus size={19} aria-hidden />{busy ? 'One moment…' : theyAsked ? 'Accept' : `Add ${first}`}</button></>}
        {problem && <p role="alert" className="text-small text-destructive-text">{problem}</p>}
      </section>}
  </div>;
}
