import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { UserPlus, Users } from 'lucide-react';
import { DiscoverFeed, type FeedDoes } from '../components/DiscoverFeed';
import { FindTile } from '../components/FindTile';
import { FriendsButton } from '../components/FriendsButton';
import { MatesFeed } from '../components/MatesFeed';
import { PageTitle } from '../components/PageTitle';
import type { PlanVenues } from '../components/PlanVenuesDialog';
import { ReviewForm } from '../components/ReviewForm';
import { ShareBar, ShareWindow } from '../components/ShareWithMates';
import { useAuth } from '../context/AuthContext';
import { skipPlan, skippedPlans } from '../lib/albums';
import { useCachedState, useRefreshOnReturn } from '../lib/cache';
import { quokkaArt } from '../lib/looks';
import { matesNews } from '../lib/matesNews';
import { addDays } from '../lib/planDays';
import { localDate } from '../lib/planner';
import { placeKey } from '../lib/quickFind';
import { fetchAlbumNews, fetchFriendEventPhotos, fetchReadyPlans, type AlbumNews, type FriendActivity, type ReadyPlan, type SavedVenue } from '../lib/supabase';
import { useLook } from '../components/ThemeProvider';
import { useFriends } from '../lib/useFriends';
import { useUndoNote } from '../lib/undoNote';

const first = (name: string) => name.trim().split(/\s+/)[0];

/**
 * Discover (founder, 26 Dec 2026): one page to scroll, for finding somewhere and seeing what mates are up to. Quick Find on top,
 * then a small bar to share something, then their albums, rankings, comments, visits and open events. What they save is not here,
 * and what I saved is on You. Pop-ups and Our picks are hidden, not deleted (lib/picks.ts, PickPage), until there are real ones.
 */
export function DiscoverPage({ onFind, onPlan, onNewAlbum, onPhotos, onRank, onEvent, unreadCount, onNotifications }: {
  /** Quick Find, on this place. */ onFind: (place?: SavedVenue) => void; onPlan: PlanVenues;
  /** An album of a plan that has just ended, or an empty one. */ onNewAlbum: (plan?: ReadyPlan) => void; onPhotos: (album: string, files: File[]) => void; /** Its ranking. */ onRank: (album: string) => void;
  /** A plan mates can ask to join. */ onEvent: () => void; unreadCount?: number; onNotifications?: () => void;
}) {
  const { session } = useAuth(), userId = session?.user.id, { look } = useLook();
  const list = useFriends(), [friendsOpen, setFriendsOpen] = useState(false);
  const accepted = list.friends.filter((f) => f.status === 'accepted'), friendIds = accepted.map((f) => f.user_id).sort().join();
  // Not known yet, or no signal, is not the same as nobody.
  const alone = !accepted.length && !list.loading && !list.failed;
  const [news, setNews] = useCachedState<AlbumNews[]>('discover:news', []), [ready, setReady] = useCachedState<ReadyPlan[]>('albums:ready', []);
  const [skipped, setSkipped] = useState(skippedPlans), [kept, setKept] = useState<string[]>([]);
  /** The album that is open, and the window over it that is open from the start. */
  const [openId, setOpenId] = useState<string | null>(null), [opens, setOpens] = useState<'ranking' | 'comments'>();
  const [sharing, setSharing] = useState<'what' | 'went' | null>(null), [shared, setShared] = useState(0);
  const note = useUndoNote(), { say } = note;

  // Extras: the feed shows without them, and where the app's database doesn't have them yet.
  const extras = useCallback(() => { fetchAlbumNews().then(setNews, () => {}); fetchReadyPlans(localDate()).then(setReady, () => {}); }, [setNews, setReady]);
  useEffect(extras, [extras, userId, friendIds, shared]);
  useRefreshOnReturn(extras);

  const yesterday = addDays(localDate(), -1), plan = ready.find((p) => p.day >= yesterday && !skipped.includes(p.plan_id));
  const openNews = (does: FeedDoes) => async (n: AlbumNews) => {
    // Before the album: it reads this as it opens.
    setOpens(n.kind === 'ranking' ? 'ranking' : 'comments');
    if (!await does.openAlbum(n.post_id, n.made_at)) { setOpens(undefined); say('That album could not be opened. Check your connection and try again.'); }
  };
  const layout = (items: FriendActivity[], does: FeedDoes) => <Mates items={items} news={news} me={userId!} does={does} isSaved={(place) => kept.includes(placeKey(place))} onAlbum={(n) => void openNews(does)(n)}
    end={<div className="mt-8 grid justify-items-center gap-2 text-center"><img src={quokkaArt(look.id, 'wave')} alt="" className="h-24 w-auto" /><p className="text-label">You're all caught up</p></div>} />;

  return <div className="ux-page pb-20">
    {/* Beside the bell, which is fixed in the top right corner: the row leaves it room. */}
    <div className="-mt-[60px] flex min-h-11 items-center justify-between gap-2 pr-14"><PageTitle className="min-w-0">Discover</PageTitle><FriendsButton list={list} open={friendsOpen} onOpen={setFriendsOpen} /></div>
    <FindTile userId={userId} say={say} onFind={onFind} />
    {alone ? <section className="mt-6 rounded-lg border border-border bg-card p-4">
      <h2 className="flex items-center gap-2 text-subheading"><Users size={20} className="shrink-0 text-ai" aria-hidden />See where your mates go</h2>
      <p className="mb-3 mt-1 text-small text-muted-foreground">Their albums, rankings and visits show up here.</p>
      <button type="button" className="btn-ai-soft w-full" onClick={() => setFriendsOpen(true)}><UserPlus size={18} aria-hidden />Add a mate</button></section>
    : userId && <>
      <h2 className="mb-2 mt-6 text-heading">Your mates</h2>
      <ShareBar plan={plan} names={(plan?.people ?? []).flatMap((id) => { const mate = accepted.find((f) => f.user_id === id); return mate ? first(mate.display_name) : []; })} yesterday={yesterday}
        onOpen={() => setSharing('what')} onAlbum={onNewAlbum} onSkip={(p) => setSkipped(skipPlan(p.plan_id))} />
      <DiscoverFeed mine={false} news layout={layout} onKept={(place) => setKept((all) => [...all, placeKey(place)])} userId={userId} friends={accepted} friendIds={friendIds} hasFriends refresh={shared}
        openId={openId} opens={opens} onOpen={(id) => { setOpenId(id); if (!id) setOpens(undefined); }} onFriends={() => setFriendsOpen(true)} onPlan={onPlan} unreadCount={unreadCount} onNotifications={onNotifications} />
    </>}
    {sharing === 'what' && userId && <ShareWindow userId={userId} onClose={() => setSharing(null)} onWent={() => setSharing('went')} onNewAlbum={() => onNewAlbum()} onPhotos={onPhotos} onRank={onRank} onEvent={onEvent} />}
    {sharing === 'went' && userId && <ReviewForm title="I went somewhere" userId={userId} onBack={() => setSharing(null)} onShared={(placeKept) => { setSharing(null); setShared((n) => n + 1); say(placeKept ? 'Shared with your mates. It is on You too, under Albums' : 'Shared with your mates. The place could not be added to yours'); }} />}
    {note.node && <div className="fixed inset-x-4 bottom-[calc(7.5rem+env(safe-area-inset-bottom,0px))] z-40 mx-auto max-w-xl">{note.node}</div>}
  </div>;
}

/** Everything in "Your mates", and what is there when there is nothing. */
function Mates({ items, news, me, does, isSaved, onAlbum, end }: { items: FriendActivity[]; news: AlbumNews[]; me: string; does: FeedDoes; isSaved: (place: { name: string; address: string }) => boolean; onAlbum: (news: AlbumNews) => void; end: ReactNode }) {
  const cards = useMemo(() => matesNews(items, news, does.more), [items, news, does.more]);
  const [photos, setPhotos] = useCachedState<Record<string, string>>('discover:event-photos', {}), events = cards.flatMap((c) => c.kind === 'event' ? c.id : []).join(), asked = useRef('');
  useEffect(() => {
    if (!events || asked.current === events) return;
    asked.current = events;
    fetchFriendEventPhotos(events.split(',')).then(setPhotos, () => {});
  }, [events, setPhotos]);
  if (!cards.length) return does.more ? null : <div className="mt-6 text-center"><p className="text-label">Quiet week</p><p className="mt-1 text-small text-muted-foreground">Been somewhere good? Your mates will see it here.</p></div>;
  return <><MatesFeed news={cards} me={me} does={does} eventPhotos={photos} isSaved={isSaved} onAlbum={onAlbum} />{!does.more && end}</>;
}
