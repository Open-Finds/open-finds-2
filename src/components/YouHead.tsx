import { Suspense, useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { readCached, useCachedState, useRefreshOnReturn, writeCached } from '../lib/cache';
import { lazyPage } from '../lib/lazyPage';
import { usePeople } from '../lib/people';
import { fetchProfilePage, NO_PAGE, saveProfilePage, type ProfilePage, type TopPlace } from '../lib/profilePage';
import { fetchSavedVenues, type SavedVenue } from '../lib/supabase';
import { useFriends } from '../lib/useFriends';
import { FriendsStrip } from './FriendsStrip';
import { ProfilePicture } from './ProfileButton';
import { PickTop, TopPlaces } from './TopPlaces';
import { PageTabs } from './ui/page-tabs';

const VenueDetails = lazyPage(() => import('./VenueDetails').then((m) => m.VenueDetails));
const EditProfile = lazyPage(() => import('../pages/settings/EditProfile').then((m) => m.EditProfile));

export type YouSide = 'places' | 'albums';
type Friends = { list: ReturnType<typeof useFriends>; open: boolean; onOpen: (open: boolean) => void };

function OwnFriends() {
  const list = useFriends(), [open, setOpen] = useState(false);
  return <FriendsStrip list={list} open={open} onOpen={setOpen} />;
}

/**
 * The top of You, the same on both sides (founder, 2 Jan 2027): a profile, as my friends see it. My picture and a line about me,
 * my friends, and my three favourite places; then Albums and Places. Settings is beside the bell, as on every page of the menu.
 */
export function YouHead({ side, onSide, friends }: { side: YouSide; onSide: (side: YouSide) => void; /** When the page itself opens the friends list too. */ friends?: Friends }) {
  const { session, displayName } = useAuth(), me = session?.user.id, people = usePeople();
  const [page, setPage] = useCachedState<ProfilePage>('you:page', NO_PAGE), [ready, setReady] = useState(() => !!readCached('you:page'));
  const [open, setOpen] = useState<'edit' | 'top' | null>(null), [venues, setVenues] = useState<SavedVenue[]>(() => readCached<SavedVenue[]>('venues') ?? []), [detail, setDetail] = useState<SavedVenue | null>(null), [problem, setProblem] = useState('');
  // Extras: the page shows without them, and where the database doesn't have them yet.
  const load = () => { if (me) fetchProfilePage(me).then((now) => { if (now) { setPage(now); setReady(true); } }, () => {}); };
  useEffect(load, [me, open, setPage]);
  useRefreshOnReturn(load);

  const myPlaces = async () => { const all = await fetchSavedVenues(); setVenues(all); writeCached('venues', all); return all; };
  const pick = async () => { setProblem(''); setOpen('top'); await myPlaces().catch(() => {}); };
  const see = async (place: TopPlace) => {
    setProblem('');
    const found = venues.find((v) => v.id === place.id) ?? await myPlaces().then((all) => all.find((v) => v.id === place.id), () => undefined);
    if (found) setDetail(found); else setProblem('That place could not be opened. Check your connection and try again.');
  };
  return <>
    <header className="page-head page-head-bell"><h1 className="page-tab min-w-0 truncate">{displayName?.trim() || 'You'}</h1></header>
    <button type="button" aria-label={page.bio ? `Edit profile. About you: ${page.bio}` : 'Edit profile'} onClick={() => setOpen('edit')} className="mb-4 flex w-full items-center gap-3.5 rounded-lg text-left">
      <ProfilePicture className="!size-[72px] shrink-0 text-title" />
      <span className="min-w-0"><span className={`line-clamp-3 text-body [overflow-wrap:anywhere] ${page.bio ? '' : 'text-muted-foreground'}`}>{page.bio || 'Add a line about you'}</span>
        <span className="mt-1.5 inline-flex min-h-7 items-center gap-1.5 rounded-full bg-ai-soft px-3 text-small font-semibold text-ai-soft-foreground"><Pencil size={14} aria-hidden />Edit</span></span></button>
    {friends ? <FriendsStrip {...friends} /> : <OwnFriends />}
    {ready && <section aria-labelledby="my-top" className="mt-4">
      <div className="flex min-h-11 items-center justify-between"><h2 id="my-top" className="text-heading">My top 3</h2>{page.top.length > 0 && <button type="button" className="btn-ghost btn-sm -mr-3 text-info" aria-label="Change my top 3" onClick={() => void pick()}>Change</button>}</div>
      {page.top.length > 0 ? <TopPlaces mine places={page.top} says={(p) => p.name} onOpen={(p) => void see(p)} />
        : <button type="button" onClick={() => void pick()} className="w-full text-left"><span aria-hidden className="grid grid-cols-3 gap-2">{[1, 2, 3].map((n) => <span key={n} className="grid h-16 place-items-center rounded-lg bg-ai-soft text-heading text-ai-soft-foreground">{n}</span>)}</span>
          <span className="flex min-h-11 items-center text-label text-info">Pick three places you love</span></button>}
      {problem && <p role="alert" className="mt-2 text-small text-destructive-text">{problem}</p>}
    </section>}
    <div data-sides className="mb-3 mt-3"><PageTabs label="You" value={side} onChange={onSide} options={[{ value: 'albums', label: 'Albums' }, { value: 'places', label: 'Places' }]} /></div>
    <Suspense fallback={null}>
      {open === 'edit' && <EditProfile onBack={() => setOpen(null)} />}
      {detail && <VenueDetails venue={detail} owned checkAddress onClose={() => setDetail(null)} onPlan={() => { people.onPlanPlace(detail); setDetail(null); }}
        onSaved={(now) => { setDetail(now); setVenues((all) => all.map((v) => v.id === now.id ? now : v)); }} related={venues} onOpenVenue={setDetail} />}
    </Suspense>
    {open === 'top' && me && <PickTop key={venues.length ? 'places' : 'none'} venues={venues.filter((v) => !v.activity_hidden)} now={page.top.map((p) => p.id)} onBack={() => setOpen(null)}
      onSave={async (ids) => { await saveProfilePage(me, { top: ids }); setPage({ ...page, top: ids.flatMap((id) => venues.find((v) => v.id === id) ?? page.top.find((p) => p.id === id) ?? []) }); setOpen(null); }} />}
  </>;
}
