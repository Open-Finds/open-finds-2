import { Suspense, useEffect, useState } from 'react';
import { Bookmark, CalendarDays, Check, Folder, Images, Loader2, UserMinus, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCachedState } from '../lib/cache';
import { samePlace } from '../lib/friendActivity';
import { lazyPage } from '../lib/lazyPage';
import { usePeople } from '../lib/people';
import { fetchProfilePage, type ProfilePage, type TopPlace } from '../lib/profilePage';
import { fetchCollections, fetchSavedVenues, insertSavedVenue, shareCollectionWithFriends, type Collection, type FriendWithProfile } from '../lib/supabase';
import { useUndoNote } from '../lib/undoNote';
import { Face } from './Face';
import { FullPage } from './FullPage';
import { LoadError } from './LoadError';
import { MoreMenu } from './MoreMenu';
import { TopPlaces } from './TopPlaces';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

const NewAlbum = lazyPage(() => import('./NewAlbum').then((m) => m.NewAlbum));
export type Person = { id: string; name: string; username?: string | null };

/**
 * One person (founder, 2 Jan 2027). A friend: a line about them, what we can do together, and their three favourite places, which a
 * tap saves. Anybody else: only their name and where we met, until they say yes.
 */
export function FriendPage({ person, friendship, friends, plans, busy, problem, onAdd, onAccept, onRemove, onAddFriends, onBack }: {
  person: Person; friendship?: FriendWithProfile; /** The friends I have, for an album. */ friends: FriendWithProfile[]; plans?: string[]; busy: boolean; problem?: string;
  onAdd: () => void; onAccept: () => void; onRemove: () => void; onAddFriends: () => void; onBack: () => void;
}) {
  const { session } = useAuth(), me = session?.user.id, people = usePeople(), { node, say } = useUndoNote();
  const isFriend = friendship?.status === 'accepted', asked = friendship?.status === 'pending', theyAsked = asked && friendship.direction === 'incoming';
  const [page, setPage] = useCachedState<ProfilePage | null>(`friend:${person.id}`, null), [failed, setFailed] = useState(false), [again, setAgain] = useState(0);
  const [open, setOpen] = useState<'album' | 'collection' | null>(null), [kept, setKept] = useState<string[]>([]), [saving, setSaving] = useState<string | null>(null);
  useEffect(() => {
    if (!isFriend) return;
    let live = true; setFailed(false);
    fetchProfilePage(person.id).then((now) => { if (live) setPage(now); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [isFriend, person.id, again, setPage]);
  const top = isFriend ? page?.top : undefined, hasTop = !!top?.length;
  // Which of them are mine already.
  useEffect(() => {
    if (!hasTop) return;
    let live = true;
    fetchSavedVenues().then((mine) => { if (live) setKept((now) => [...now, ...(top ?? []).filter((p) => mine.some((v) => samePlace(v, p))).map((p) => p.id)]); }, () => {});
    return () => { live = false; };
  }, [hasTop, top]);
  const save = async (p: TopPlace) => {
    if (saving) return;
    if (kept.includes(p.id)) { say(`${p.name} is in your places already`); return; }
    setSaving(p.id);
    try { await insertSavedVenue({ name: p.name, address: p.address, type: p.type, link: null, lat: p.lat, lon: p.lon, tags: p.tags ?? [], photo_url: p.photo_url ?? null }); setKept((now) => [...now, p.id]); say(`${p.name} is in your places`, undefined, true); }
    catch { say('That could not be saved. Check your connection and try again.'); }
    setSaving(null);
  };
  const first = person.name.trim().split(/\s+/)[0], met = plans?.length ? `You were both in ${plans.join(', ')}` : '';
  return <FullPage title={person.name} onBack={onBack} note={node}
    action={isFriend && <MoreMenu label={`More for ${person.name}`} title={person.name} about={person.username ? `@${person.username}` : undefined} className="page-round" actions={[{ label: 'Remove friend', icon: UserMinus, danger: true, onChoose: onRemove }]} />}>
    <div className="mt-2 flex items-center gap-3.5"><Face name={person.name} className="size-[72px] text-title" />
      <div className="min-w-0 [overflow-wrap:anywhere]"><p className="text-body">{isFriend ? page?.bio || (person.username ? `@${person.username}` : 'Your friend') : theyAsked ? 'Wants to be friends' : asked ? 'You asked to be friends' : 'Not your friend yet'}</p>
        {met && <p className="mt-0.5 text-small text-muted-foreground">{met}</p>}</div></div>
    {isFriend ? <>
      <button type="button" className="btn-primary btn-lg mt-5 w-full" onClick={() => people.onPlanWith(person.id)}><CalendarDays size={19} aria-hidden />Plan something</button>
      <div className="mt-2 grid grid-cols-2 gap-2"><button type="button" className="btn-ai-soft min-w-0 !px-2" onClick={() => setOpen('album')}><Images size={18} aria-hidden />Start album</button>
        <button type="button" className="btn-ai-soft min-w-0 !px-2" onClick={() => setOpen('collection')}><Folder size={18} aria-hidden />Share collection</button></div>
      {hasTop ? <section aria-labelledby="their-top" className="mt-6"><h2 id="their-top" className="mb-2 text-heading">{first}'s top 3</h2>
        <TopPlaces places={top!} says={(p) => kept.includes(p.id) ? `${p.name}, in your places` : `Save ${p.name} to your places`} onOpen={(p) => void save(p)}
          mark={(p) => <span className="grid size-7 place-items-center rounded-full bg-background text-foreground">{saving === p.id ? <Loader2 size={15} className="animate-spin" /> : kept.includes(p.id) ? <Check size={16} strokeWidth={3} /> : <Bookmark size={15} />}</span>} />
        <p className="mt-2 text-small text-muted-foreground">Tap one to save it to your places.</p></section>
        : failed && !page ? <div className="mt-6"><LoadError onRetry={() => setAgain((n) => n + 1)} /></div> : page && <p className="mt-6 text-small text-muted-foreground">{first} has not picked a top 3 yet.</p>}
    </> : <>
      {theyAsked ? <button type="button" className="btn-primary btn-lg mt-5 w-full" disabled={busy} onClick={onAccept}><Check size={19} aria-hidden />Accept</button>
        : !asked && <button type="button" className="btn-primary btn-lg mt-5 w-full" disabled={busy} onClick={onAdd}><UserPlus size={19} aria-hidden />Add friend</button>}
      <p className="mt-4 text-small text-muted-foreground">{asked && !theyAsked ? `We'll tell you when ${first} says yes.` : "Once you're friends, you see each other's top 3, albums and visits."}</p></>}
    {problem && <p role="alert" className="mt-3 text-small text-destructive-text">{problem}</p>}
    <Suspense fallback={null}>{open === 'album' && me && <NewAlbum userId={me} friends={friends} start={{ title: '', places: [], people: [person.id] }} onBack={() => setOpen(null)} onAddFriends={onAddFriends} onMade={(id) => { setOpen(null); people.onAlbum(id); }} />}</Suspense>
    {open === 'collection' && me && <ShareCollection me={me} friend={person} first={first} onClose={() => setOpen(null)} onShared={(name) => { setOpen(null); say(`${first} can see ${name} now`, undefined, true); }} />}
  </FullPage>;
}

/** One of my collections, for this friend: a tap shares it. */
function ShareCollection({ me, friend, first, onClose, onShared }: { me: string; friend: Person; first: string; onClose: () => void; onShared: (name: string) => void }) {
  const [mine, setMine] = useState<Collection[] | null>(null), [failed, setFailed] = useState(false), [busy, setBusy] = useState<string | null>(null), [problem, setProblem] = useState(''), [again, setAgain] = useState(0);
  useEffect(() => { let live = true; setFailed(false); fetchCollections().then((all) => { if (live) setMine(all.filter((c) => c.user_id === me)); }, () => { if (live) setFailed(true); }); return () => { live = false; }; }, [me, again]);
  const share = async (c: Collection) => {
    setBusy(c.id); setProblem('');
    try { if (await shareCollectionWithFriends(c.id, [friend.id])) onShared(c.name); else setProblem(`${first} is in ${c.name} already.`); } catch { setProblem('That could not be shared. Check your connection and try again.'); }
    setBusy(null);
  };
  return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}><DialogContent className="max-w-sm">
    <DialogHeader><DialogTitle>Share a collection</DialogTitle><DialogDescription>{first} sees its places and can add their own.</DialogDescription></DialogHeader>
    {failed ? <LoadError onRetry={() => setAgain((n) => n + 1)} /> : !mine ? <p role="status" className="text-small text-muted-foreground">Loading your collections…</p>
      : !mine.length ? <p className="text-body text-muted-foreground">You have no collections yet. Make one in You, under Places.</p>
      : <ul aria-label="Your collections" className="max-h-[46dvh] divide-y divide-border overflow-y-auto overscroll-contain">{mine.map((c) => <li key={c.id}><button type="button" disabled={!!busy} onClick={() => void share(c)} className="flex min-h-14 w-full items-center gap-3 text-left disabled:opacity-60">
        <Folder size={20} className="shrink-0 text-info" aria-hidden /><span className="min-w-0 flex-1 text-label [overflow-wrap:anywhere]">{c.name}</span>{busy === c.id && <Loader2 size={18} className="animate-spin" aria-hidden />}</button></li>)}</ul>}
    {problem && <p role="alert" className="text-small text-destructive-text">{problem}</p>}
  </DialogContent></Dialog>;
}
