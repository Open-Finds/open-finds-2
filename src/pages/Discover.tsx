import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { UserPlus } from 'lucide-react';
import { DiscoverHead, type DiscoverSide } from '../components/DiscoverHead';
import { DiscoverFeed, type FeedDoes } from '../components/DiscoverFeed';
import { FriendsButton } from '../components/FriendsButton';
import { FriendsStrip } from '../components/FriendsStrip';
import { MatesFeed, answerKey } from '../components/MatesFeed';
import type { PlanVenues } from '../components/PlanVenuesDialog';
import { ReviewForm } from '../components/ReviewForm';
import { ShareBar, ShareWindow } from '../components/ShareWithMates';
import { useAuth } from '../context/AuthContext';
import { skipPlan, skippedPlans } from '../lib/albums';
import { readCached, useCachedState, useRefreshOnReturn } from '../lib/cache';
import { markFriendsSeen, newestFromFriends } from '../lib/friendsNew';
import { quokkaArt } from '../lib/looks';
import { matesNews } from '../lib/matesNews';
import { addDays } from '../lib/planDays';
import { localDate } from '../lib/planner';
import { placeKey } from '../lib/quickFind';
import { fetchMyAnswers } from '../lib/sharedCalendar';
import { fetchAlbumNews, fetchFriendEventPhotos, fetchReadyPlans, type AlbumNews, type FriendActivity, type Plan, type ReadyPlan } from '../lib/supabase';
import { useLook } from '../components/ThemeProvider';
import { useFriends } from '../lib/useFriends';
import { useUndoNote } from '../lib/undoNote';

const first = (name: string) => name.trim().split(/\s+/)[0];

/**
 * The Friends side of Discover (founder, 27 Dec 2026), beside For you: a small bar to share something, then friends' albums,
 * rankings, comments, visits and open events. What they save is not here, and what I saved is on You. Pop-ups and Our picks are
 * hidden, not deleted (lib/picks.ts, PickPage), until there are real ones.
 */
export function DiscoverPage({ onSide, onPlan, onNewAlbum, onPhotos, onRank, onEvent, unreadCount, onNotifications }: {
  /** To For you, beside this. */ onSide: (side: DiscoverSide) => void; onPlan: PlanVenues;
  /** An album of a plan that has just ended, or an empty one. */ onNewAlbum: (plan?: ReadyPlan) => void; onPhotos: (album: string, files: File[]) => void; /** Its ranking. */ onRank: (album: string) => void;
  /** A plan mates can ask to join. */ onEvent: () => void; unreadCount?: number; onNotifications?: () => void;
}) {
  const { session } = useAuth(), userId = session?.user.id, { look } = useLook();
  const list = useFriends(), [friendsOpen, setFriendsOpen] = useState(false);
  const accepted = list.friends.filter((f) => f.status === 'accepted'), friendIds = accepted.map((f) => f.user_id).sort().join();
  // Not known yet, or no signal, is not the same as nobody.
  const alone = !accepted.length && !list.loading && !list.failed;
  const asking = list.friends.filter((f) => f.status === 'pending' && f.direction === 'incoming').length;
  // Being here is having seen who asked, too.
  useEffect(() => markFriendsSeen(newestFromFriends([], [], list.friends)), [list.friends]);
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

  return <div className="ux-page !max-w-2xl pb-20">
    <DiscoverHead side="friends" onSide={onSide} />
    {alone ? <section className="mt-6 grid justify-items-center gap-3 text-center">
      <img src={quokkaArt(look.id, 'wave')} alt="" className="h-28 w-auto" />
      <div><h2 className="text-heading">See where your friends go</h2><p className="mt-1 text-small text-muted-foreground">Their albums, rankings and visits show up here.</p></div>
      <FriendsButton list={list} open={friendsOpen} onOpen={setFriendsOpen}><button type="button" className="btn-primary h-12" onClick={() => setFriendsOpen(true)}><UserPlus size={18} aria-hidden />{asking ? `See ${asking === 1 ? 'your friend request' : `${asking} friend requests`}` : 'Add friends'}</button></FriendsButton></section>
    : userId && <>
      <FriendsStrip list={list} open={friendsOpen} onOpen={setFriendsOpen} className="mb-2" />
      <ShareBar plan={plan} names={(plan?.people ?? []).flatMap((id) => { const mate = accepted.find((f) => f.user_id === id); return mate ? first(mate.display_name) : []; })} yesterday={yesterday}
        onOpen={() => setSharing('what')} onAlbum={onNewAlbum} onSkip={(p) => setSkipped(skipPlan(p.plan_id))} />
      <DiscoverFeed mine={false} news layout={layout} onKept={(place) => setKept((all) => [...all, placeKey(place)])} userId={userId} friends={accepted} friendIds={friendIds} hasFriends refresh={shared}
        openId={openId} opens={opens} onOpen={(id) => { setOpenId(id); if (!id) setOpens(undefined); }} onFriends={() => setFriendsOpen(true)} onPlan={onPlan} unreadCount={unreadCount} onNotifications={onNotifications} />
    </>}
    {sharing === 'what' && userId && <ShareWindow userId={userId} onClose={() => setSharing(null)} onWent={() => setSharing('went')} onNewAlbum={() => onNewAlbum()} onPhotos={onPhotos} onRank={onRank} onEvent={onEvent} />}
    {sharing === 'went' && userId && <ReviewForm title="I went somewhere" userId={userId} onBack={() => setSharing(null)} onShared={(placeKept) => { setSharing(null); setShared((n) => n + 1); say(placeKept ? 'Shared with your friends. It is on You too, under Albums' : 'Shared with your friends. The place could not be added to yours', undefined, true); }} />}
    {note.floating()}
  </div>;
}

/** Everything friends did, and what is there when there is nothing. */
function Mates({ items, news, me, does, isSaved, onAlbum, end }: { items: FriendActivity[]; news: AlbumNews[]; me: string; does: FeedDoes; isSaved: (place: { name: string; address: string }) => boolean; onAlbum: (news: AlbumNews) => void; end: ReactNode }) {
  const cards = useMemo(() => matesNews(items, news, does.more), [items, news, does.more]);
  useEffect(() => markFriendsSeen(newestFromFriends(items, news)), [items, news]);
  const [photos, setPhotos] = useCachedState<Record<string, string>>('discover:event-photos', {}), events = cards.flatMap((c) => c.kind === 'event' ? c.id : []).join(), asked = useRef('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!events || asked.current === events) return;
    asked.current = events;
    fetchFriendEventPhotos(events.split(',')).then(setPhotos, () => {});
    // Somebody who is going is not asked to join.
    fetchMyAnswers().then((mine) => {
      // My plans as Home and Plans last had them: nothing more is asked for.
      const plans = ['home:plans', 'events:upcoming'].flatMap((key) => readCached<Pick<Plan, 'id' | 'title' | 'date'>[]>(key) ?? []);
      setAnswers(Object.fromEntries(plans.filter((p) => mine[p.id]).map((p) => [answerKey(p.title, p.date), mine[p.id]])));
    }).catch(() => {});
  }, [events, setPhotos]);
  if (!cards.length) return does.more ? null : <div className="mt-6 text-center"><p className="text-label">Nothing from your friends yet</p><p className="mt-1 text-small text-muted-foreground">Their albums, rankings, comments and visits show here once they share them.</p></div>;
  return <><MatesFeed news={cards} me={me} does={does} eventPhotos={photos} answers={answers} isSaved={isSaved} onAlbum={onAlbum} />{!does.more && end}</>;
}
