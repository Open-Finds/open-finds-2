import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Bookmark, CalendarDays, ChevronRight, Images, Plus, Shuffle, UserPlus, Zap } from 'lucide-react';
import { BrandWordmark } from '../components/BrandWordmark';
import { Faces } from '../components/Face';
import { FriendsButton } from '../components/FriendsButton';
import { LoadError } from '../components/LoadError';
import { Media } from '../components/Media';
import { OfflineNote } from '../components/OfflineNote';
import { PerchedQuokka, QuokkaLoading } from '../components/Quokka';
import { SwipeTile } from '../components/SwipeTile';
import { VenueDetails } from '../components/VenueDetails';
import { VenueThumb } from '../components/VenueThumb';
import { eventDay } from '../components/EventCard';
import { useAuth } from '../context/AuthContext';
import { daySpan, shortDay } from '../lib/albums';
import { asVenue } from '../lib/alsoLike';
import { eventStart, isAllDay } from '../lib/allDay';
import { hasCached, useCachedState, useOnline, useRefreshOnReturn } from '../lib/cache';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { codeFor, eventKind, tokenColor } from '../lib/eventColors';
import { memoryPlacePhoto } from '../lib/friendActivity';
import { readMyRsvp } from '../lib/myRsvp';
import { isUndecided } from '../lib/noDate';
import { addDays, coversDay, isUpcoming } from '../lib/planDays';
import { localDate, type PlannerMode } from '../lib/planner';
import { isVideo } from '../lib/postPhotos';
import { distanceLabel, kmFrom, placeKey, readPlace, readView, roughOrigin } from '../lib/quickFind';
import { suburbOf } from '../lib/shortPlace';
import {
  fetchAllPlans, fetchEventColors, fetchInvitedPlanIds, fetchMyMemories, fetchPlansByIds, fetchRsvps, fetchRsvpsForPlans, fetchSavedPlanIds, fetchSavedVenues, fetchStops, fetchStopsForPlans, fetchSuggestedVenues, saveSeenTips,
  sortStops, type FriendActivity, type Plan, type Rsvp, type SavedVenue,
} from '../lib/supabase';
import { CATEGORIES, categoryOf } from '../lib/taxonomy';
import { formatTime } from '../lib/time';
import { keepSeenTips, seenTips, TAPPED_QUOKKA, TIPS_OFF } from '../lib/tips';
import { useFriends } from '../lib/useFriends';
import { usePostPhotos } from '../lib/usePostPhotos';
import { cn } from '../lib/utils';

/** `isGuest`: someone else's plan, which decides its colour. */
type HomePlan = Plan & { isGuest?: boolean };
/** What a plan's card needs from its stops and answers. */
type Extra = { time: string; going: Rsvp[] | null; photo?: string | null };
/** Cards to swipe in one tile: more than five and people stop looking. */
const SWIPES = 5;

const isMe = (r: Rsvp, userId?: string, name?: string | null) => r.auth_uid ? r.auth_uid === userId : !!name && r.name.trim().toLowerCase() === name.trim().toLowerCase();
/** What I said to an invitation: on this phone, on another one, or (an older answer) by my name. Undefined: nothing yet. */
function myAnswer(planId: string, rsvps: Rsvp[], userId?: string, name?: string | null) {
  const here = readMyRsvp(planId);
  if (here) return here.status;
  const mine = rsvps.filter((r) => isMe(r, userId, name));
  const last = mine[mine.length - 1]?.status;
  return last === 'pending' ? undefined : last;
}
const byDate = (a: Plan, b: Plan) => a.date.localeCompare(b.date);
const unique = (plans: Plan[]) => [...new Map(plans.map((plan) => [plan.id, plan])).values()];

/** The purple label: when it is, by its date. */
function tagOf(plan: Plan, today: string, first: boolean) {
  const end = plan.end_date && plan.end_date > plan.date ? plan.end_date : null, day = (d: string) => shortDay(`${d}T12:00:00`);
  if (!isUndecided(plan) && plan.date <= today && end) return `On now · until ${day(end)}`;
  return `${first ? 'Coming up next' : 'Coming up'} · ${isUndecided(plan) ? eventDay(plan.date) : end ? daySpan([`${plan.date}T12:00:00`, `${end}T12:00:00`]) : day(plan.date)}`;
}

function whenOf(plan: Plan, today: string) {
  if (isUndecided(plan)) return eventDay(plan.date);
  return plan.date < today ? 'On now' : plan.date === today ? 'Today' : plan.date === addDays(today, 1) ? 'Tomorrow' : eventDay(plan.date);
}

/** "Just saved" for a week, then the day. */
function savedWhen(venue: SavedVenue, today: string) {
  const at = new Date(venue.created_at);
  if (Number.isNaN(+at)) return '';
  if (localDate(at) > addDays(today, -7)) return 'Just saved';
  return `Saved ${at.toLocaleDateString('en-AU', at.getFullYear() === new Date().getFullYear() ? { day: 'numeric', month: 'short' } : { month: 'short', year: 'numeric' })}`;
}

/** A picture that fills its tile. One that won't load leaves what is behind it. */
function Cover({ url }: { url?: string | null }) {
  const [broken, setBroken] = useState<string | null>(null);
  return url && broken !== url ? <img src={url} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" onError={() => setBroken(url)} /> : null;
}

type Person = { id: string; name: string; me?: boolean };

/**
 * A photo that opens one thing, with its words straight on it. Only the big one's event has the purple label, which says when
 * (founder, 26 Dec 2026: a label on every tile was too much). A small one has its page's name at the top, like Plans and Visited.
 * `action` stands on it, bottom right.
 */
function PhotoTile({ title, tag, name, label, lines, people = [], big, plain, lifted, icon, action, className, children, onClick }: {
  /** The page a small tile stands for. */ title?: string; /** On the purple label. */ tag?: string; name: string;
  /** What a screen reader says. */ label: string; /** Under the name. */ lines: string[];
  people?: Person[]; big?: boolean; /** There is no photo: dark words on the soft purple. */ plain?: boolean; /** Room for a swipe tile's dots under the words. */ lifted?: boolean; /** Behind the photo, for when there is none. */ icon: ReactNode;
  action?: ReactNode; className?: string; children?: ReactNode; onClick: () => void;
}) {
  const ink = plain ? 'text-foreground' : 'album-line';
  return <div className={cn('relative min-w-0', className)}>
    <button type="button" aria-label={label} onClick={onClick} className="album-hero absolute inset-0 size-full select-none overflow-hidden rounded-lg bg-ai-soft text-left">
      <span aria-hidden className={`absolute grid text-ai ${big ? `left-5 ${tag ? 'top-12' : 'top-5'}` : 'inset-x-0 bottom-20 top-9 place-items-center'}`}>{icon}</span>
      {children}
      {!plain && <span aria-hidden className={cn('home-fade absolute inset-0', !big && 'home-fade-small', action && big && 'home-fade-deep')} />}
      {tag && <span className="venue-label album-tag look-heading home-tag"><span className="line-clamp-2">{tag}</span></span>}
      {title && <span className={cn(ink, 'absolute inset-x-2.5 top-2 truncate text-label')}>{title}</span>}
      <span className={cn(ink, 'absolute flex items-end gap-2', big ? 'inset-x-3.5 bottom-3' : 'inset-x-2.5 bottom-2', action && big && 'bottom-[4.25rem]', lifted && (big ? 'bottom-6' : 'bottom-7'))}>
        <span className="min-w-0 flex-1"><span className={cn('text-label [overflow-wrap:anywhere]', big || lifted ? 'line-clamp-2' : 'line-clamp-1')}>{name}</span>
          {lines.filter(Boolean).map((line) => <span key={line} className={cn('block text-small', action && !big && 'flex h-9 items-center pr-[4.25rem]')}><span className="block truncate">{line}</span></span>)}</span>
        {people.length > 0 && <Faces people={people} className="size-8 text-small" />}</span>
    </button>
    {action}
  </div>;
}

/** A page with nothing in it yet: what it will hold, in place of the photo. */
function SoftTile({ title, line, icon, tone, onClick }: { title: string; line: string; icon: ReactNode; tone: 'ai' | 'info'; onClick: () => void }) {
  return <button type="button" onClick={onClick} className={`relative min-w-0 rounded-lg p-2.5 text-left ${tone === 'ai' ? 'bg-ai-soft text-ai-soft-foreground' : 'bg-info-soft text-info'}`}>
    <span className="flex h-full flex-col justify-between gap-2">{icon}<span className="block text-foreground"><span className="block text-label">{title}</span><span className="line-clamp-2 text-small">{line}</span></span></span>
  </button>;
}

/** Invitations waiting for an answer: one opens itself, several open Plans. */
function InviteRow({ plans, today, onOpen }: { plans: Plan[]; today: string; onOpen: () => void }) {
  const [one] = plans, many = plans.length > 1;
  const hosts = [...new Map(plans.filter((p) => p.host_name).map((p) => [p.host_name!, { id: p.host_name!, name: p.host_name! }])).values()];
  return <button type="button" onClick={onOpen} className="home-row w-full rounded-lg border border-border bg-card text-left">
    {hosts.length > 0 && <Faces people={hosts.slice(0, 3)} className="size-9 text-small" />}
    <span className="min-w-0 flex-1"><strong className="block text-label">Can you make it?</strong>
      <span className="line-clamp-2 text-small text-muted-foreground [overflow-wrap:anywhere]">{many ? `${plans.length} invites are waiting` : `${one.title} · ${whenOf(one, today)}`}</span></span>
    <span className="flex shrink-0 items-center text-small font-semibold text-info">Answer<ChevronRight size={18} aria-hidden /></span>
  </button>;
}

/** My friends, a request if one is waiting, and adding one. All of it opens the friends list. */
function FriendsRow({ userId, tick }: { userId?: string; tick: number }) {
  const list = useFriends(), [open, setOpen] = useState(false), { reload } = list;
  useEffect(() => { if (tick) void reload(); }, [tick, reload]);
  const mates = list.friends.filter((f) => f.status === 'accepted'), asking = list.friends.filter((f) => f.status === 'pending' && f.direction === 'incoming').length;
  const line = asking ? `${asking} ${asking === 1 ? 'request' : 'requests'}` : mates.length ? `${mates.length} connected` : list.loading || list.failed ? '' : 'Better with mates';
  if (!userId) return null;
  return <FriendsButton list={list} open={open} onOpen={setOpen}>
    <div className="relative">
      <button type="button" aria-label={['Friends', line].filter(Boolean).join(', ')} onClick={() => setOpen(true)} className="home-row w-full rounded-lg border border-border bg-card pr-36 text-left">
        {mates.length > 0 && <Faces people={mates.map((f) => ({ id: f.user_id, name: f.display_name }))} />}
        <span className="min-w-0 flex-1"><span className="block text-label">Friends</span>{line && <span className={`block truncate text-small ${asking ? 'text-primary-text' : 'text-muted-foreground'}`}>{line}</span>}</span>
      </button>
      <button type="button" onClick={() => setOpen(true)} className="btn-outline btn-sm absolute right-3 top-1/2 -translate-y-1/2"><UserPlus size={17} aria-hidden />Add friend</button>
    </div>
  </FriendsButton>;
}

/** The next seven days, with a dot in its Plans colour for each plan. */
function WeekTile({ plans, today, onOpen }: { plans: HomePlan[]; today: string; onOpen: () => void }) {
  const [colors, setColors] = useCachedState<Record<string, string>>('events:colors', {});
  useEffect(() => { let live = true; fetchEventColors().then((mine) => { if (live && mine) setColors(mine); }, () => {}); return () => { live = false; }; }, [setColors]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((day) => ({ day, on: plans.filter((plan) => !isUndecided(plan) && coversDay(plan, day)) }));
  const busy = days.filter(({ on }) => on.length).map(({ day, on }) => `${eventDay(day)}, ${on.map((plan) => plan.title).join(' and ')}`), count = plans.length ? `${plans.length} coming up` : 'Nothing yet';
  return <button type="button" aria-label={`Plans, ${count}.${busy.length ? ` This week: ${busy.join('; ')}` : ''}`} onClick={onOpen} className="min-w-0 rounded-lg border border-border bg-card px-2.5 py-2 text-left">
    <span className="flex items-baseline justify-between gap-2"><span className="text-label">Plans</span><span className="truncate text-small text-muted-foreground">{count}</span></span>
    <span aria-hidden className="mt-1 grid grid-cols-7">{days.map(({ day, on }, i) => <span key={day} className="grid justify-items-center gap-0.5">
      <span className="text-caption text-muted-foreground">{new Date(`${day}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'short' }).charAt(0)}</span>
      <span className={`grid size-[26px] place-items-center rounded-full text-small font-bold ${i ? '' : 'bg-primary text-primary-foreground'}`}>{Number(day.slice(8))}</span>
      <span className="flex h-1.5 gap-0.5">{on.slice(0, 3).map((plan) => <span key={plan.id} className="size-1.5 rounded-full" style={{ background: tokenColor(codeFor(eventKind(plan), colors[plan.id]).token) }} />)}</span>
    </span>)}</span>
  </button>;
}

/** The newest album with mates in it, or my newest one. */
function MemoryTile({ item, today, onOpen }: { item: FriendActivity; today: string; onOpen: () => void }) {
  const all = (item.album ?? []).map((p) => p.photo), cover = all.find((p) => !isVideo(p)) ?? all[0], { links } = usePostPhotos(cover ? [cover] : []);
  const url = cover ? links?.[0] : memoryPlacePhoto(item), name = item.title ?? item.name, day = localDate(new Date(item.happened_at));
  const when = day === today ? 'today' : day === addDays(today, -1) ? 'yesterday' : shortDay(item.happened_at);
  return <PhotoTile title="Albums" name={name} label={`Albums. Open ${name}, ${when}`} lines={[`Latest: ${when}`]} plain={!cover && !url} icon={null} onClick={onOpen}>
    {url && <Media name={cover ?? ''} url={url} className="absolute inset-0 size-full object-cover" />}
  </PhotoTile>;
}

/**
 * Home with live tiles (founder, 26 Dec 2026): something real from every page, on one screen. Invitations waiting for an answer
 * come first, then the next five plans, friends, the five places saved last, somewhere new, the latest album, the week and how
 * many places they have visited. With no plan, a saved place takes the big spot and offers one. Nothing here asks Google or AI for anything.
 */
export function HomeDashboard({ onPlan, onFind, onEvent, onEvents, onSave, onAlbum, onAlbums, onNotifications, unreadCount }: {
  onPlan: (mode?: PlannerMode, seed?: SavedVenue) => void;
  onFind: () => void; onEvent: (id: string) => void; onEvents: () => void; onSave: () => void; onAlbum: (id: string) => void; onAlbums: () => void;
  onNotifications: () => void; unreadCount: number;
}) {
  const { displayName, session } = useAuth();
  const user = session?.user, userId = user?.id;
  const [detail, setDetail] = useState<SavedVenue | null>(null);
  const tipsSeen = user ? seenTips(user) : null;
  /** They know the quokka has tips now: it stops asking, on their other phones too. */
  const quokkaTapped = () => {
    if (!user || !tipsSeen || tipsSeen.has(TAPPED_QUOKKA)) return;
    const seen = new Set([...tipsSeen, TAPPED_QUOKKA]);
    keepSeenTips(user.id, seen);
    void saveSeenTips([...seen]).catch(() => {});
  };
  // Kept on the phone (founder, 8 Dec): Home shows the last copy at once and refreshes behind it. "venues" is the copy Places keeps.
  const [venues, setVenues] = useCachedState<SavedVenue[]>('venues', []);
  const [plans, setPlans] = useCachedState<HomePlan[]>('home:plans', []);
  const [invites, setInvites] = useCachedState<Plan[]>('home:invites', []);
  const [found, setFound] = useCachedState<SavedVenue[]>('home:find', []);
  const [memory, setMemory] = useCachedState<FriendActivity | null>('home:memory', null);
  const [extras, setExtras] = useCachedState<Record<string, Extra>>('home:extras', {});
  const kept = () => hasCached('home:plans') && hasCached('venues');
  const [state, setState] = useState<'loading' | 'ready' | 'error'>(() => kept() ? 'ready' : 'loading');
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [another, setAnother] = useState(0);
  const online = useOnline();

  useEffect(() => {
    let live = true;
    setRefreshFailed(false);
    const venuesDone = fetchSavedVenues().then((saved) => { if (live) setVenues(saved); });
    const plansDone = (async () => {
      const [own, invitedIds, savedIds] = await Promise.all([fetchAllPlans(), fetchInvitedPlanIds(), fetchSavedPlanIds()]);
      const mine = new Set(own.map((plan) => plan.id)), asked = new Set(invitedIds.filter((id) => !mine.has(id)));
      const others = (await fetchPlansByIds([...new Set([...invitedIds, ...savedIds])].filter((id) => !mine.has(id)))).filter((plan) => isUpcoming(plan, localDate()));
      const invited = others.filter((plan) => asked.has(plan.id));
      // An answer that can't be read counts as given: better quiet than asking someone twice.
      const known = await fetchRsvpsForPlans(invited.map((plan) => plan.id)).catch(() => null);
      const answers = new Map(await Promise.all(invited.map(async (plan) => {
        const rsvps = known?.get(plan.id) ?? await fetchRsvps(plan.id).catch(() => null);
        return [plan.id, rsvps ? myAnswer(plan.id, rsvps, userId, displayName) ?? 'waiting' : 'in'] as const;
      })));
      if (!live) return;
      setPlans(unique([...own, ...others.filter((plan) => !asked.has(plan.id) || answers.get(plan.id) === 'in').map((plan) => ({ ...plan, isGuest: true }))]).filter((plan) => !plan.canceled && isUpcoming(plan, localDate())).sort(byDate));
      setInvites(invited.filter((plan) => answers.get(plan.id) === 'waiting' && !plan.canceled).sort(byDate));
    })();
    // Extra: Home shows without it.
    fetchMyMemories().then((all) => { if (live) { const named = all.filter((item) => item.title); setMemory(named.find((item) => !item.is_own || !!item.people?.length) ?? named[0] ?? null); } }, () => {});
    // Both, or someone with saved places could see "Save your first place" for a moment.
    Promise.all([venuesDone, plansDone]).then(() => { if (live) setState('ready'); }, () => {
      if (!live) return;
      // With a copy on screen, say so quietly instead of replacing it with an error.
      if (kept()) { setState('ready'); setRefreshFailed(true); } else setState('error');
    });
    return () => { live = false; };
  }, [retry, userId, displayName, setPlans, setInvites, setVenues, setMemory]);
  // Quietly up to date when the signal comes back or the app is reopened.
  useRefreshOnReturn(() => setRetry((count) => count + 1));

  // The copy may be from yesterday: past plans drop off straight away.
  const today = localDate(), next = plans.find((plan) => isUpcoming(plan, today)), waiting = invites.filter((plan) => isUpcoming(plan, today));
  // The next five, one swipe each. When each is, who is going and its photo come after; the last copy shows until then.
  const soon = plans.filter((plan) => isUpcoming(plan, today)), shownPlans = soon.slice(0, SWIPES), shownKey = JSON.stringify(shownPlans.map(({ id, start_time, end_time }) => ({ id, start_time, end_time })));
  useEffect(() => {
    const asked = JSON.parse(shownKey) as Pick<Plan, 'id' | 'start_time' | 'end_time'>[], ids = asked.map((plan) => plan.id);
    if (!ids.length) return;
    let live = true;
    void Promise.all([fetchStopsForPlans(ids).catch(() => null), fetchRsvpsForPlans(ids).catch(() => null)]).then(([allStops, allRsvps]) => asked.forEach(async (plan) => {
      // None can mean they are hidden from a guest: asked again on its own, which can see a shared plan.
      const some = <T,>(all: Map<string, T[]> | null, one: (id: string) => Promise<T[]>) => { const rows = all?.get(plan.id); return rows?.length ? rows : one(plan.id).catch(() => undefined); };
      const [stops, people] = await Promise.all([some(allStops, fetchStops), some(allRsvps, fetchRsvps)]);
      if (!live) return;
      const sorted = stops && sortStops(stops), start = sorted && !isAllDay(plan, sorted) ? eventStart(plan, sorted) : '';
      setExtras((prev) => {
        const old = prev[plan.id];
        const now: Extra = { time: !sorted ? old?.time ?? '' : start ? formatTime(start) : 'All day', going: people?.filter((rsvp) => rsvp.status === 'in') ?? old?.going ?? null, photo: sorted ? sorted.find((stop) => stop.photo_url)?.photo_url ?? null : old?.photo };
        return { ...Object.fromEntries(Object.entries(prev).filter(([id]) => ids.includes(id))), [plan.id]: now };
      });
    }));
    return () => { live = false; };
  }, [shownKey, retry, setExtras]);
  const photoOf = (plan: Plan) => plan.cover_url || extras[plan.id]?.photo;

  // One place a day, the same all day, from those not visited yet. One with a photo first, and never the photo the next plan already shows.
  const planPhoto = next && photoOf(next);
  const toTry = venues.filter((venue) => !venue.visited && (!planPhoto || venue.photo_url !== planPhoto)), pictured = toTry.filter((venue) => venue.photo_url), pool = pictured.length ? pictured : toTry;
  const place = pool.length ? pool[(Math.floor(Date.parse(today) / 86_400_000) + another) % pool.length] : undefined;
  const placeTile = (shown: SavedVenue, big: boolean, lifted = false, onShow = true) => {
    const Icon = CATEGORY_ICONS[categoryOf(shown)], plan = () => onPlan('saved', shown);
    return <PhotoTile big={big} lifted={lifted} className={big ? 'home-hero' : 'size-full'} plain={!shown.photo_url && !!shown.photo_checked_at} name={shown.name} label={big ? `Open ${shown.name}` : `Places, ${venues.length} saved. Open ${shown.name}`}
      title={big ? undefined : 'Places'} lines={big ? ['Nothing planned yet. This one?'] : [savedWhen(shown, today) || suburbOf(shown.address) || 'Saved']} icon={<Icon size={big ? 52 : 44} strokeWidth={1.5} />} onClick={() => setDetail(shown)}
      action={big ? <div className="absolute inset-x-3 bottom-3 flex gap-2"><button type="button" className="btn-primary min-w-0 flex-1" aria-label={`Plan it at ${shown.name}`} onClick={plan}>Plan it<ArrowRight size={18} aria-hidden /></button>
        {pool.length > 1 && <button type="button" className="btn-ai-soft" onClick={() => setAnother(another + 1)}><Shuffle size={18} aria-hidden />Another</button>}</div>
        : <button type="button" className={`btn-outline btn-sm absolute right-2 ${lifted ? 'bottom-7' : 'bottom-2'}`} aria-label={`Plan it at ${shown.name}`} onClick={plan}>Plan it</button>}>
      <VenueThumb key={shown.id} venueId={shown.id} type={shown.type} photoUrl={shown.photo_url} checked={!!shown.photo_checked_at} canFetch={onShow && shown.user_id === userId} className="absolute inset-0 size-full rounded-none" />
    </PhotoTile>;
  };
  // The five saved last and not visited yet, without the one the big spot shows.
  const recent = toTry.filter((venue) => next || venue !== place).sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')).slice(0, SWIPES);
  const places = recent.length ? recent : venues.filter((venue) => venue !== place && (!planPhoto || venue.photo_url !== planPhoto)).slice(0, 1);

  /* Quick Find's tile: a place other people saved. Near where Quick Find last looked and of the kind it opens on; if nobody saved
     one like that, another kind, then near my own saves (founder, 26 Dec: it went blank after using Quick Find). From our own
     database, so it is free; Google is asked only once Quick Find itself is opened. The last ones stay until there are new ones. */
  const lookedAt = readPlace(userId), saved = venues.find((venue) => venue.lat != null && venue.lon != null), kind = readView(userId).id;
  const areas = JSON.stringify([...new Map([lookedAt?.coord, saved && { lat: saved.lat!, lon: saved.lon! }].flatMap((at) => at ? [roughOrigin(at)] : []).map((at) => [JSON.stringify(at), at])).values()]);
  const mine = new Set(venues.map(placeKey)), mineRef = useRef(mine);
  mineRef.current = mine;
  useEffect(() => {
    if (state !== 'ready') return;
    let live = true;
    void (async () => {
      for (const at of JSON.parse(areas) as { lat: number; lon: number }[]) for (const what of [kind, ...CATEGORIES.filter((c) => c !== kind)]) {
        const rows = await fetchSuggestedVenues(at, what), good = rows.filter((row) => row.photo_url && !mineRef.current.has(placeKey(row))).slice(0, 12).map(asVenue);
        if (!live) return;
        if (good.length) { setFound(good); return; }
      }
    })().catch(() => {});
    return () => { live = false; };
  }, [state, areas, kind, retry, setFound]);
  const fresh = found.filter((venue) => !mine.has(placeKey(venue))), find = fresh.length ? fresh[Math.floor(Date.parse(today) / 86_400_000) % fresh.length] : undefined;
  // How far only when it is from the phone itself, not from a suburb they typed.
  const away = find && lookedAt?.source === 'device' && lookedAt.coord ? distanceLabel(kmFrom(lookedAt.coord, find)) : null;
  const been = venues.filter((venue) => venue.visited).length;
  const firstName = displayName?.trim().split(/\s+/)[0] || 'there';
  const planTile = (plan: Plan, i: number) => {
    const extra = extras[plan.id], photo = photoOf(plan), time = extra?.time === 'All day' && isUndecided(plan) ? '' : extra?.time ?? '';
    const when = [whenOf(plan, today), time].filter(Boolean).join(', '), goes = (extra?.going ?? []).map((person) => ({ id: person.id, name: person.name, me: isMe(person, userId, displayName) }));
    return <PhotoTile key={plan.id} big className="size-full" lifted={soon.length > 1} tag={tagOf(plan, today, !i)} name={plan.title} label={`${i ? 'Then' : 'Next up'}: ${plan.title}, ${when}${goes.length ? `, ${goes.length} going` : ''}`}
      plain={!photo} lines={[[plan.date === today || plan.date === addDays(today, 1) ? when : time, goes.length ? `${goes.length} going` : '', plan.location].filter(Boolean).join(' · ')]} people={goes} icon={<CalendarDays size={52} strokeWidth={1.5} />} onClick={() => onEvent(plan.id)}>
      <Cover url={photo} />
    </PhotoTile>;
  };
  const updateVenue = (updated: SavedVenue) => setVenues((all) => all.map((venue) => venue.id === updated.id ? updated : venue));

  return (
    <main className="ux-page reference-home">
      {detail && <VenueDetails venue={detail} owned={detail.user_id === userId}
        checkAddress
        onClose={() => setDetail(null)} onPlan={() => { onPlan('saved', detail); setDetail(null); }}
        onSaved={updated => { setDetail(updated); updateVenue(updated); }}
        related={venues} onOpenVenue={setDetail}
        unreadCount={unreadCount} onNotifications={onNotifications} />}

      {/* The profile picture and the bell beside it are drawn by the app around the page (App.tsx). */}
      <header className="home-top"><BrandWordmark className="home-wordmark" />
        <div className="min-w-0"><h1 className="look-heading line-clamp-2">Hi, {firstName}</h1><p className="text-small text-muted-foreground">{shortDay(new Date())}</p></div>
      </header>

      {state === 'ready' && (!online || refreshFailed) && <OfflineNote offline={!online} onRetry={() => setRetry(count => count + 1)} />}
      {state === 'loading' ? <QuokkaLoading leaves label="Getting your next good plan ready…" className="pt-24" />
        : state === 'error' ? <LoadError onRetry={() => { setState('loading'); setRetry(count => count + 1); }} /> : <div className="grid grid-cols-1 gap-2">
          {waiting.length > 0 && <InviteRow plans={waiting} today={today} onOpen={() => waiting.length > 1 ? onEvents() : onEvent(waiting[0].id)} />}

          {next ? <SwipeTile className="home-hero" label="Your next plans" next="Next plan">{[...shownPlans.map((plan, i) => () => planTile(plan, i)), ...(soon.length > 1 ? [() => <button key="all" type="button" onClick={onEvents} className="grid size-full place-content-center justify-items-center gap-1 rounded-lg bg-ai-soft pb-4 text-foreground">
              <CalendarDays size={34} strokeWidth={1.7} className="text-ai" aria-hidden /><span className="look-heading text-title">See all plans</span><span className="text-small text-muted-foreground">{soon.length > SWIPES ? `${soon.length - SWIPES} more after these` : 'In your calendar'}</span></button>] : [])]}</SwipeTile>
            : place ? placeTile(place, true)
            : venues.length ? <div className="rounded-lg border border-border bg-card p-4"><h2 className="text-heading">You have been everywhere you saved</h2><p className="mt-1 text-small text-muted-foreground">Time for somewhere new.</p>
              <button type="button" className="btn-primary mt-3 w-full" onClick={onFind}><Zap size={18} aria-hidden />Find somewhere new</button></div>
            : <div className="rounded-lg border border-border bg-card p-4"><h2 className="text-title">Save your first place</h2><p className="mt-1 text-body text-muted-foreground">Seen somewhere good on TikTok or Instagram? Add the link and we’ll find it.</p>
              <button type="button" className="btn-primary mt-4 w-full" onClick={onSave}><Plus size={18} aria-hidden />Save a place</button></div>}

          <FriendsRow userId={userId} tick={retry} />

          <div className="home-tiles">
            {places.length ? <SwipeTile className="row-span-2" label="Places you saved last" next="Next saved place">{places.map((venue, i) => (at: number) => placeTile(venue, false, places.length > 1, i === at))}</SwipeTile>
              : <div className="row-span-2 grid"><SoftTile tone="ai" icon={<Bookmark size={32} strokeWidth={1.7} className="shrink-0" aria-hidden />} title="Places" line={venues.length ? `${venues.length} saved. Add another` : 'Your saves live here'} onClick={onSave} /></div>}
            {find ? <PhotoTile title="Quick Find" name={find.name} label={`Quick Find, somewhere new. Open ${find.name}`} lines={[away ? `${away} away` : suburbOf(find.address) || 'Somewhere new']} icon={null} onClick={() => setDetail(find)}
              action={<button type="button" className="btn-outline btn-sm absolute bottom-2 right-2" aria-label="More in Quick Find" onClick={onFind}>More</button>}><Cover url={find.photo_url} /></PhotoTile>
              : <SoftTile tone="info" icon={<Zap size={32} strokeWidth={1.7} className="shrink-0" aria-hidden />} title="Quick Find" line="Find somewhere new" onClick={onFind} />}
            {memory ? <MemoryTile item={memory} today={today} onOpen={() => onAlbum(memory.item_id)} />
              : <SoftTile tone="ai" icon={<Images size={32} strokeWidth={1.7} className="shrink-0" aria-hidden />} title="Albums" line="Share with mates" onClick={onAlbums} />}
          </div>

          <div className="home-week">
            <WeekTile plans={soon} today={today} onOpen={onEvents} />
            {/* Only shows how they are doing: the quokka on it is what can be tapped (founder, 26 Dec: easy to mis-tap). */}
            <div className="home-visited rounded-lg">
              <span className="block text-label">Visited</span>
              {venues.length ? <><span className="flex flex-wrap items-baseline gap-x-1 whitespace-nowrap"><span className="look-heading home-number text-primary-text">{been}</span> <span className="text-small text-muted-foreground">of {venues.length}<span className="sr-only"> saved places</span></span></span>
                <span aria-hidden className="home-track"><span style={{ width: `${been / venues.length * 100}%` }} /></span></> : <span className="block text-small text-muted-foreground">Nothing yet</span>}
              <PerchedQuokka searching={false} intro={!!tipsSeen && !tipsSeen.has(TAPPED_QUOKKA) && !tipsSeen.has(TIPS_OFF)} onTapped={quokkaTapped} />
            </div>
          </div>
        </div>}
    </main>
  );
}
