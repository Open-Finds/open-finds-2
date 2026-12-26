import { useEffect, useState } from 'react';
import { Bookmark, CalendarDays, Check, UserPlus, Users, Zap } from 'lucide-react';
import { DiscoverFeed, kindOf, stillOn, type FeedDoes, type Show } from '../components/DiscoverFeed';
import { DiscoverHead, type DiscoverTab } from '../components/DiscoverHead';
import { FriendsButton } from '../components/FriendsButton';
import { PhotoTile } from '../components/HomeTiles';
import type { SharedVenue } from '../lib/aiSave';
import type { PlanVenues } from '../components/PlanVenuesDialog';
import { SwipeTile } from '../components/SwipeTile';
import { VenueThumb } from '../components/VenueThumb';
import { eventDay } from '../components/EventCard';
import { useAuth } from '../context/AuthContext';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { friendPlaces, type FriendPlace } from '../lib/discover';
import { nameList } from '../lib/friendActivity';
import { placeKey } from '../lib/quickFind';
import { suburbOf } from '../lib/shortPlace';
import { useSomewhereNew } from '../lib/somewhereNew';
import { fetchFriendEventPhotos, type FriendActivity, type SavedVenue } from '../lib/supabase';
import { useCachedState } from '../lib/cache';
import { popUpDays, usePicks, type Pick } from '../lib/picks';
import { PickPage } from '../components/PickPage';
import { Cover } from '../components/HomeTiles';
import { localDate } from '../lib/planner';
import { categoryOf } from '../lib/taxonomy';
import { useFriends } from '../lib/useFriends';

type Chip = Extract<Show, 'all' | 'saves' | 'events'> | 'popups' | 'picks';
const CHIPS: { value: Chip; label: string }[] = [{ value: 'all', label: 'All' }, { value: 'saves', label: 'Friends' }, { value: 'events', label: 'Events' }, { value: 'popups', label: 'Pop-ups' }, { value: 'picks', label: 'Our picks' }];
const SWIPES = 5;
const first = (name: string) => name.trim().split(/\s+/)[0];

/** Two across; one left over at the end takes the whole row, so there is no hole. */
const PAIRS = 'grid grid-cols-2 gap-2 max-sm:[&>li:last-child:nth-child(odd)]:col-span-2 sm:grid-cols-3';

/** A place on its photo: who saved it on top (a label when it is more than one friend), its name below, and a bookmark that saves it. */
function PlaceTile({ venue, by = [], line, saved, onOpen, onSave }: { venue: SavedVenue; /** Friends who saved it. */ by?: string[]; line: string; saved: boolean; onOpen: () => void; onSave: () => void }) {
  const Icon = CATEGORY_ICONS[categoryOf(venue)];
  return <li className="relative min-w-0">
    <PhotoTile className="h-44" title={by.length === 1 ? first(by[0]) : undefined} sticker={by.length > 1 ? `${by.length} friends saved this` : undefined} name={venue.name} label={[venue.name, line, by.length && `saved by ${nameList(by.map((name) => ({ name: first(name) })))}`].filter(Boolean).join(', ')} lines={[line]} plain={!venue.photo_url} icon={<Icon size={44} strokeWidth={1.5} />} onClick={onOpen}>
      {venue.photo_url && <VenueThumb venueId={venue.id} type={venue.type} photoUrl={venue.photo_url} checked canFetch={false} className="absolute inset-0 size-full rounded-none" />}
    </PhotoTile>
    {saved ? <span role="img" aria-label={`${venue.name} is in your places`} className="photo-round photo-chip absolute right-1.5 top-1.5"><Check size={18} aria-hidden /></span>
      : <button type="button" aria-label={`Save ${venue.name}`} onClick={onSave} className="photo-round photo-chip absolute right-1.5 top-1.5 after:absolute after:-inset-1 after:content-['']"><Bookmark size={18} aria-hidden /></button>}
  </li>;
}

/**
 * Open events, soonest first: one tile to swipe, or all of them. With the event's own photo for its host and people already
 * let in, and its first place's for other friends (friend_event_photos). Without one, a calendar.
 */
function OpenEvents({ events, all, does }: { events: FriendActivity[]; all: boolean; does: FeedDoes }) {
  const [photos, setPhotos] = useCachedState<Record<string, string>>('discover:event-photos', {}), ids = events.map((e) => e.item_id).join();
  useEffect(() => {
    let live = true;
    fetchFriendEventPhotos(ids.split(',')).then((found) => { if (live) setPhotos(found); }, () => {});
    return () => { live = false; };
  }, [ids, setPhotos]);
  const tile = (item: FriendActivity) => {
    const by = item.is_own ? 'Your open event' : `Open event by ${first(item.display_name)}`, day = eventDay(item.event_date ?? '2099-12-31'), photo = photos[item.item_id];
    return <PhotoTile big plain={!photo} className="h-44" tag={day} name={item.name} label={`${item.name}, ${day}. ${by}`} lines={[by]}
      people={item.is_own ? [] : [{ id: item.user_id, name: item.display_name }]} icon={<CalendarDays size={48} strokeWidth={1.5} />} onClick={() => does.openEvent(item)}><Cover url={photo} /></PhotoTile>;
  };
  return <section aria-label="Open events" className="mt-3">
    {all ? <ul className="grid gap-2 sm:grid-cols-2">{events.map((e) => <li key={e.item_id}>{tile(e)}</li>)}</ul>
      : <SwipeTile className="h-44" label="Open events" next="Next event">{events.slice(0, SWIPES).map((e) => () => tile(e))}</SwipeTile>}
  </section>;
}

/**
 * Discover, For you (founder, 26 Dec 2026): what friends saved and the events they opened up, then places other people
 * saved, so it is never empty. Albums are on their own page. Pop-ups and Our picks are here whenever there are any (lib/picks.ts).
 */
export function DiscoverPage({ onTab, onFind, onPlan, onPlanOn, unreadCount, onNotifications }: {
  onTab: (tab: DiscoverTab) => void; onFind: () => void; onPlan: PlanVenues;
  /** A plan with this place, on that day. */ onPlanOn: (venue: SharedVenue, date: string) => void; unreadCount?: number; onNotifications?: () => void;
}) {
  const { session } = useAuth(), userId = session?.user.id;
  const list = useFriends(), [friendsOpen, setFriendsOpen] = useState(false);
  const accepted = list.friends.filter((f) => f.status === 'accepted'), friendIds = accepted.map((f) => f.user_id).sort().join(), alone = !accepted.length;
  const [show, setShow] = useState<Chip>('all');
  const [kept, setKept] = useState<string[]>([]);
  /** Friends whose whole list of saves was asked for. */
  const [whole, setWhole] = useState<string[]>([]);
  const { places: fresh, city } = useSomewhereNew(userId);
  const { popUps, picks } = usePicks(), [picked, setPicked] = useState<Pick | null>(null);
  const has: Record<Chip, boolean> = { all: true, saves: !alone, events: !alone, popups: popUps.length > 0, picks: picks.length > 0 };
  const chips = CHIPS.filter((c) => has[c.value]);
  const isSaved = (v: { name: string; address: string }) => kept.includes(placeKey(v));

  const pickTile = (p: Pick) => <li key={p.venue.id} className="min-w-0"><PhotoTile className="h-44" title={p.from ? popUpDays(p, localDate()) : 'Sponsored'} name={p.venue.name} lines={[[p.sample && 'Sample', suburbOf(p.venue.address)].filter(Boolean).join(' · ')]}
    label={[p.venue.name, p.from ? popUpDays(p, localDate()) : 'Sponsored', p.sample && 'Sample', suburbOf(p.venue.address)].filter(Boolean).join(', ')} icon={null} onClick={() => setPicked(p)}><Cover url={p.venue.photo_url} /></PhotoTile></li>;
  const pickList = (name: string, about: string, list: Pick[], kind: Chip) => list.length > 0 && (show === 'all' || show === kind) && <section aria-label={name} className="mt-5">
    <div className="mb-2 flex items-end justify-between gap-3"><div className="min-w-0"><h2 className="text-heading">{name}</h2><p className="text-small text-muted-foreground">{about}</p></div>
      {show === 'all' && list.length > 2 && <button type="button" className="min-h-11 shrink-0 px-1 text-small font-semibold text-info" aria-label={`See all ${name}`} onClick={() => setShow(kind)}>See all</button>}</div>
    <ul className={PAIRS}>{(show === 'all' ? list.slice(0, 2) : list).map(pickTile)}</ul></section>;
  const layout = (items: FriendActivity[], does: FeedDoes) => {
    const events = items.filter((i) => i.kind === 'event' && i.can_open && stillOn(i)).sort((a, b) => (a.event_date ?? '2099').localeCompare(b.event_date ?? '2099'));
    const { shown, more } = friendPlaces(items.filter((i) => !i.is_own && (kindOf(i) === 'saves' || kindOf(i) === 'reviews')), whole);
    const theirs = new Set(shown.map((p) => placeKey(p.item))), others = fresh.filter((v) => !theirs.has(placeKey(v)));
    const placeTile = ({ item, venue, people, rating }: FriendPlace) => <PlaceTile key={item.item_id} venue={venue} by={people} line={[suburbOf(item.address), rating && `${rating}/5`].filter(Boolean).join(' · ')}
      saved={item.is_mine || isSaved(item)} onOpen={() => does.open(item)} onSave={() => does.save(venue)} />;
    const page = picked && <PickPage pick={picked} saved={isSaved(picked.venue)} onBack={() => setPicked(null)} onSave={() => does.save(picked.venue)} onPlan={() => { const { name, address, type, link, lat, lon } = picked.venue, v = { name, address, type: type as SharedVenue['type'], link, lat, lon }; if (picked.from) onPlanOn(v, picked.from < localDate() ? localDate() : picked.from); else onPlan(v); }} />;
    if (show === 'popups' || show === 'picks') return <>{pickList('Pop-ups', 'Here for a short time', popUps, 'popups')}{pickList('Our picks', 'Venues that pay to be here', picks, 'picks')}{page}</>;
    return <>
      {show !== 'saves' && events.length > 0 && <OpenEvents events={events} all={show !== 'all'} does={does} />}
      {show === 'events' && !events.length && <p className="reference-panel mt-3 p-6 text-center text-small text-muted-foreground">No open events right now. Turn on "Show friends in Discover" in a plan of yours and your friends can ask to join.</p>}
      {show !== 'events' && shown.length > 0 && <section aria-label="Friends saved" className="mt-5"><h2 className="mb-2 text-heading">Friends saved</h2>
        <ul className={PAIRS}>{shown.map(placeTile)}</ul>
        {more.map((m) => <button key={m.id} type="button" className="btn-outline btn-sm mt-2 w-full text-info" onClick={() => setWhole((all) => [...all, m.id])}>Show {m.count} more from {first(m.name)}</button>)}</section>}
      {show !== 'events' && !shown.length && !alone && <p className="mt-5 text-center text-small text-muted-foreground">Nothing new from your friends yet. What they save shows up here.</p>}
      {pickList('Pop-ups', 'Here for a short time', popUps, 'popups')}
      {pickList('Our picks', 'Venues that pay to be here', picks, 'picks')}
      {page}
      {show === 'all' && others.length > 0 && <section aria-label="Somewhere new" className="mt-5"><h2 className="mb-2 text-heading">{city ? 'Somewhere new in Sydney' : 'Somewhere new'}</h2>
        <ul className={PAIRS}>{others.map((v) => <PlaceTile key={v.id} venue={v} line={suburbOf(v.address)} saved={isSaved(v)} onOpen={() => does.openPlace(v)} onSave={() => does.save(v)} />)}</ul></section>}
      {alone && show !== 'events' && <section className="mt-5 rounded-lg border border-border bg-card p-4">
        <h2 className="flex items-center gap-2 text-subheading"><Users size={20} className="shrink-0 text-info" aria-hidden />See what your mates are saving</h2>
        <p className="mb-3 mt-1 text-small text-muted-foreground">Their new places and open events show up here.</p>
        <button type="button" className="btn-primary w-full" onClick={() => setFriendsOpen(true)}><UserPlus size={18} aria-hidden />Add a friend</button></section>}
      {show === 'all' && <button type="button" className="btn-ai-soft mt-3 w-full" onClick={onFind}><Zap size={18} aria-hidden />Find more with Quick Find</button>}
    </>;
  };

  return <div className="ux-page">
    <div className="-mt-[60px]"><DiscoverHead tab="you" onTab={onTab}><FriendsButton list={list} open={friendsOpen} onOpen={setFriendsOpen} /></DiscoverHead></div>
    {chips.length > 1 && <div role="group" aria-label="Show" className="-mx-[18px] mt-3 flex gap-2 overflow-x-auto px-[18px] py-0.5 [scrollbar-width:none]">{chips.map(({ value, label }) => <button key={value} type="button" aria-pressed={show === value} onClick={() => setShow(value)}
      className={`min-h-11 shrink-0 rounded-full border px-4 text-small font-semibold ${show === value ? 'border-primary bg-card ring-2 ring-inset ring-primary' : 'border-border bg-card'}`}>{label}</button>)}</div>}
    {userId && <DiscoverFeed mine={false} layout={layout} filter={show === 'popups' || show === 'picks' ? 'all' : show} onKept={(place) => setKept((all) => [...all, placeKey(place)])} userId={userId} friends={accepted} friendIds={friendIds} hasFriends={!alone} refresh={0}
      openId={null} onOpen={() => {}} onFriends={() => setFriendsOpen(true)} onPlan={onPlan} unreadCount={unreadCount} onNotifications={onNotifications} />}
  </div>;
}
