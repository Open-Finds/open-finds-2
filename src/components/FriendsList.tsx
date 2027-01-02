import { useEffect, useRef, useState } from 'react';
import { Loader2, Share2, UserMinus, UserPlus, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { checkActivitySharing } from '../lib/activitySharing';
import { useCachedState } from '../lib/cache';
import { askProblem } from '../lib/people';
import { fetchPeopleFromPlans, type PlanPerson } from '../lib/profilePage';
import { acceptFriendRequest, declineFriendRequest, removeFriend, searchUsers, sendFriendRequest, type FriendWithProfile, type PublicProfile } from '../lib/supabase';
import type { useFriends } from '../lib/useFriends';
import { ConfirmDialog } from './ConfirmDialog';
import { Face } from './Face';
import { FriendPage, type Person } from './FriendPage';
import { FullPage } from './FullPage';
import { LoadError } from './LoadError';
import { MoreMenu } from './MoreMenu';
import { SearchBox } from './planner/Calm';
import { QuokkaLoading } from './Quokka';

const personOf = (f: FriendWithProfile): Person => ({ id: f.user_id, name: f.display_name, username: f.username });

/**
 * Friends (founder, 2 Jan 2027): find somebody or send my link, then who is asking, people I have been on a plan with, and my friends.
 * A tap on anybody opens their page.
 */
export function FriendsList({ friends: { friends, loading, failed, reload }, notice, onInvite, onClose }: {
  friends: ReturnType<typeof useFriends>; notice?: string; onInvite: () => void; onClose: () => void;
}) {
  const { session } = useAuth(), me = session?.user.id;
  const [query, setQuery] = useState(''), [results, setResults] = useState<PublicProfile[] | null>(null), [searchFailed, setSearchFailed] = useState(false);
  // Each keystroke starts a search; only the latest one may update the list.
  const latest = useRef(0), words = query.trim().replace(/^@/, '');
  const [met, setMet] = useCachedState<PlanPerson[]>('friends:met', []);
  const [busy, setBusy] = useState<string | null>(null), [problem, setProblem] = useState('');
  const [removing, setRemoving] = useState<FriendWithProfile | null>(null), [person, setPerson] = useState<Person | null>(null);

  // An extra: the page works without it, and where the database doesn't have it yet.
  useEffect(() => { fetchPeopleFromPlans().then(setMet, () => {}); }, [setMet]);
  useEffect(() => {
    const at = ++latest.current;
    setResults(null); setSearchFailed(false);
    if (!words) return;
    const timer = window.setTimeout(() => { searchUsers(words).then((found) => { if (at === latest.current) setResults(found); }, () => { if (at === latest.current) setSearchFailed(true); }); }, 250);
    return () => window.clearTimeout(timer);
  }, [words]);

  const run = async (id: string, work: () => Promise<void>, wrong: (e: unknown) => string = () => 'That did not work. Check your connection and try again.') => {
    setBusy(id); setProblem('');
    try { await work(); await reload(); } catch (e) { setProblem(wrong(e)); }
    setBusy(null);
  };
  const ask = (id: string) => void run(id, () => sendFriendRequest(id), askProblem);
  const accept = (f: FriendWithProfile) => void run(f.user_id, async () => { await acceptFriendRequest(f.friendship_id); /* A first friend: time to tell them their saves will show. */ if (me) void checkActivitySharing(me); });
  const decline = (f: FriendWithProfile) => void run(f.user_id, () => declineFriendRequest(f.friendship_id));

  const known = new Map(friends.map((f) => [f.user_id, f])), plansOf = (id: string) => met.find((p) => p.user_id === id)?.plans;
  const accepted = friends.filter((f) => f.status === 'accepted'), asking = friends.filter((f) => f.status === 'pending' && f.direction === 'incoming'), asked = friends.filter((f) => f.status === 'pending' && f.direction === 'outgoing');
  // Not somebody I asked, answered or said no to already.
  const suggested = loading || failed ? [] : met.filter((p) => !known.has(p.user_id)).slice(0, 10);

  const row = (who: Person, line?: string) => {
    const f = known.get(who.id), isMe = who.id === me, said = line || plansOf(who.id)?.join(', ') || (who.username ? `@${who.username}` : '');
    return <li key={who.id} className="flex min-h-16 items-center gap-2">
      <button type="button" disabled={isMe} onClick={() => { setProblem(''); setPerson(who); }} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Face name={isMe ? 'You' : who.name} className="size-12 text-label" /><span className="min-w-0"><span className="block truncate text-label">{who.name}</span>{said && <span className="block truncate text-small text-muted-foreground">{said}</span>}</span></button>
      {isMe ? <span className="shrink-0 text-small text-muted-foreground">That's you</span>
        : f?.status === 'accepted' ? <MoreMenu label={`More for ${who.name}`} title={who.name} about={who.username ? `@${who.username}` : undefined} className="-mr-2" actions={[{ label: 'Remove friend', icon: UserMinus, danger: true, onChoose: () => setRemoving(f) }]} />
        : f?.status === 'pending' && f.direction === 'incoming' ? <><button type="button" className="btn-primary btn-sm shrink-0" aria-label={`Accept ${who.name}`} disabled={!!busy} onClick={() => accept(f)}>Accept</button>
          <MoreMenu label={`More for ${who.name}`} title={who.name} about="They aren't told if you say no." className="-mr-2" actions={[{ label: 'Say no', icon: X, danger: true, onChoose: () => decline(f) }]} /></>
        : f?.status === 'pending' ? <span className="shrink-0 text-small text-muted-foreground">Asked</span>
        : <button type="button" className="btn-ai-soft btn-sm shrink-0" aria-label={`Add ${who.name}`} disabled={!!busy} onClick={() => ask(who.id)}>{busy === who.id ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <UserPlus size={16} aria-hidden />}Add</button>}
    </li>;
  };
  const part = (title: string, rows: JSX.Element[]) => rows.length > 0 && <section className="mt-6" aria-label={title}><h2 className="mb-1 text-heading">{title}</h2><ul>{rows}</ul></section>;
  const shown = person && known.get(person.id);

  return <FullPage title="Friends" onBack={onClose}>
    <div className="mt-2"><SearchBox value={query} onChange={setQuery} label="Find by name or username" /></div>
    {problem && !person && <p role="alert" className="mt-3 text-small text-destructive-text">{problem}</p>}
    {words ? <div className="mt-3">{searchFailed ? <p role="alert" className="text-small text-destructive-text">Search failed. Check your connection and try again.</p>
      : !results ? <p role="status" className="flex items-center gap-2 text-small text-muted-foreground"><Loader2 size={16} className="animate-spin" aria-hidden />Looking…</p>
      : results.length ? <ul aria-label="People found">{results.map((p) => row({ id: p.id, name: p.display_name, username: p.username }, p.username ? `@${p.username}` : undefined))}</ul>
      : <p className="text-small text-muted-foreground">Nobody matches “{words}”. Send them your link instead.</p>}</div> : <>
      <button type="button" className="btn-primary btn-lg mt-3 w-full" onClick={onInvite}><Share2 size={18} aria-hidden />Send my friend link</button>
      <p role={notice ? 'status' : undefined} className="mt-2 text-small text-muted-foreground">{notice || 'Whoever opens it can ask to be your friend in one tap.'}</p>
      {part('Wants to be friends', asking.map((f) => row(personOf(f))))}
      {part('From your plans', suggested.map((p) => row({ id: p.user_id, name: p.display_name })))}
      {loading ? <QuokkaLoading /> : failed && !friends.length ? <div className="mt-6"><LoadError onRetry={() => void reload()} /></div>
        : accepted.length ? part(`${accepted.length} ${accepted.length === 1 ? 'friend' : 'friends'}`, accepted.map((f) => row(personOf(f)))) : <p className="mt-6 text-body text-muted-foreground">No friends yet. Good plans need good company.</p>}
      {part('Waiting for an answer', asked.map((f) => row(personOf(f))))}
    </>}
    {person && <FriendPage key={person.id} person={person} friendship={shown ?? undefined} friends={accepted} plans={plansOf(person.id)} busy={!!busy} problem={problem}
      onAdd={() => ask(person.id)} onAccept={() => { if (shown) accept(shown); }} onRemove={() => { if (shown) setRemoving(shown); }} onAddFriends={() => setPerson(null)} onBack={() => { setProblem(''); setPerson(null); }} />}
    <ConfirmDialog open={!!removing} onOpenChange={(open) => { if (!open) setRemoving(null); }}
      title={removing ? `Remove ${removing.display_name}?` : ''} body="You will stop seeing each other's posts, saves, visits and ratings." confirm="Remove friend"
      onConfirm={async () => { if (removing) { await removeFriend(removing.friendship_id); setPerson(null); await reload(); } }} />
  </FullPage>;
}
