import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, Bookmark, CalendarDays, ChevronRight, Images, MapPin, Plus, Shuffle, UserPlus, Zap } from 'lucide-react';
import { BrandWordmark } from '../components/BrandWordmark';
import { Faces } from '../components/Face';
import { FriendsButton } from '../components/FriendsButton';
import { LoadError } from '../components/LoadError';
import { Media } from '../components/Media';
import { OfflineNote } from '../components/OfflineNote';
import { PerchedQuokka, QuokkaLoading } from '../components/Quokka';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { VenueDetails } from '../components/VenueDetails';
import { VenueThumb } from '../components/VenueThumb';
import { eventDay } from '../components/EventCard';
import { useAuth } from '../context/AuthContext';
import { shortDay } from '../lib/albums';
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
import { placeKey, readPlace, readView, roughOrigin } from '../lib/quickFind';
import { suburbOf } from '../lib/shortPlace';
import {
  fetchAllPlans, fetchEventColors, fetchInvitedPlanIds, fetchMyMemories, fetchPlansByIds, fetchRsvps, fetchRsvpsForPlans, fetchSavedPlanIds, fetchSavedVenues, fetchStops, fetchSuggestedVenues, saveSeenTips,
  sortStops, type FriendActivity, type Plan, type Rsvp, type SavedVenue,
} from '../lib/supabase';
import { categoryOf } from '../lib/taxonomy';
import { formatTime } from '../lib/time';
import { keepSeenTips, seenTips, TAPPED_QUOKKA, TIPS_OFF } from '../lib/tips';
import { useFriends } from '../lib/useFriends';
import { usePostPhotos } from '../lib/usePostPhotos';
import { cn } from '../lib/utils';

/** `isGuest`: someone else's plan, which decides its colour. */
type HomePlan = Plan & { isGuest?: boolean };

/** What I said to an invitation: on this phone, on another one, or (an older answer) by my name. Undefined: nothing yet. */
function myAnswer(planId: string, rsvps: Rsvp[], userId?: string, name?: string | null) {
  const here = readMyRsvp(planId);
  if (here) return here.status;
  const same = (r: Rsvp) => r.auth_uid ? r.auth_uid === userId : !!name && r.name.trim().toLowerCase() === name.trim().toLowerCase();
  const mine = rsvps.filter(same);
  const last = mine[mine.length - 1]?.status;
  return last === 'pending' ? undefined : last;
}
const byDate = (a: Plan, b: Plan) => a.date.localeCompare(b.date);
const unique = (plans: Plan[]) => [...new Map(plans.map((plan) => [plan.id, plan])).values()];

function whenOf(plan: Plan, today: string) {
  if (isUndecided(plan)) return eventDay(plan.date);
  return plan.date < today ? 'On now' : plan.date === today ? 'Today' : plan.date === addDays(today, 1) ? 'Tomorrow' : eventDay(plan.date);
}

/** A picture that fills its tile. One that won't load leaves what is behind it. */
function Cover({ url }: { url?: string | null }) {
  const [broken, setBroken] = useState<string | null>(null);
  return url && broken !== url ? <img src={url} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" onError={() => setBroken(url)} /> : null;
}

type Person = { id: string; name: string; me?: boolean };

/** A photo with its name on the purple label; the whole of it opens one thing. `action` stands on it, bottom right. */
function PhotoTile({ name, label, lines, people = [], big, plain, icon, action, className, children, onClick }: {
  name: string; /** What a screen reader says. */ label: string; /** Along the bottom, the first one stronger. */ lines: string[];
  people?: Person[]; big?: boolean; /** There is no photo: dark words on the soft purple. */ plain?: boolean; /** Behind the photo, for when there is none. */ icon: ReactNode;
  action?: ReactNode; className?: string; children?: ReactNode; onClick: () => void;
}) {
  return <div className={cn('relative min-w-0', className)}>
    <button type="button" aria-label={label} onClick={onClick} className="album-hero absolute inset-0 size-full select-none overflow-hidden rounded-lg bg-ai-soft text-left">
      <span aria-hidden className={`absolute grid text-ai ${big ? 'left-5 top-6' : 'inset-x-0 bottom-10 top-12 place-items-center'}`}>{icon}</span>
      {children}
      {!plain && <span aria-hidden className={cn('home-fade absolute inset-0', action && big && 'home-fade-deep')} />}
      <span className={`venue-label album-tag look-heading ${big ? 'home-tag' : 'album-tag-small'}`}><span className="line-clamp-2">{name}</span></span>
      <span className={cn(plain ? 'text-foreground' : 'album-line', 'absolute flex items-end gap-2', big ? 'inset-x-3.5 bottom-3' : 'inset-x-2.5 bottom-2', action && !big && 'right-[5.25rem]', action && big && 'bottom-[4.25rem]')}>
        <span className="min-w-0 flex-1">{lines.filter(Boolean).map((line, i) => <span key={line} className={`block truncate ${i ? 'text-small' : 'text-label'}`}>{line}</span>)}</span>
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
  return <PhotoTile name={name} label={`Albums. Open ${name}, ${when}`} lines={['Albums', `Latest: ${when}`]} plain={!cover && !url} icon={null} onClick={onOpen}>
    {url && <Media name={cover ?? ''} url={url} className="absolute inset-0 size-full object-cover" />}
  </PhotoTile>;
}

/**
 * Home with live tiles (founder, 26 Dec 2026): something real from every page, on one screen. Invitations waiting for an answer
 * come first, then the next plan, friends, a saved place still to try, somewhere new, the latest album, the week and what turned
 * real. With no plan, a saved place takes the big spot and offers one. Nothing here asks Google or AI for anything.
 */
export function HomeDashboard({ onPlan, onFind, onEvent, onEvents, onSave, onAlbum, onAlbums, onNotifications, unreadCount }: {
  onPlan: (mode?: PlannerMode, seed?: SavedVenue) => void;
  /** `first`: the place the Quick Find tile showed. */
  onFind: (first?: SavedVenue) => void; onEvent: (id: string) => void; onEvents: () => void; onSave: () => void; onAlbum: (id: string) => void; onAlbums: () => void;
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
  const [beenOpen, setBeenOpen] = useState(false);
  const [memory, setMemory] = useCachedState<FriendActivity | null>('home:memory', null);
  const [nextExtra, setNextExtra] = useCachedState<{ id: string; time: string; going: Rsvp[] | null; photo?: string | null }>('home:next', { id: '', time: '', going: null });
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
  const nextId = next?.id, nextStart = next?.start_time, nextEnd = next?.end_time, extra = nextExtra.id === nextId ? nextExtra : null;
  useEffect(() => {
    if (!nextId) return;
    let live = true;
    void Promise.all([fetchStops(nextId).then(sortStops).catch(() => undefined), fetchRsvps(nextId).then((rsvps) => rsvps.filter((rsvp) => rsvp.status === 'in')).catch(() => undefined)]).then(([stops, people]) => {
      if (!live) return;
      setNextExtra((prev) => {
        const old = prev.id === nextId ? prev : null, start = stops && !isAllDay({ start_time: nextStart, end_time: nextEnd }, stops) ? eventStart({ start_time: nextStart }, stops) : '';
        return { id: nextId, time: !stops ? old?.time ?? '' : start ? formatTime(start) : 'All day', going: people ?? old?.going ?? null, photo: stops ? stops.find((stop) => stop.photo_url)?.photo_url ?? null : old?.photo };
      });
    });
    return () => { live = false; };
  }, [nextId, nextStart, nextEnd, retry, setNextExtra]);

  // One place a day, the same all day, from those not visited yet. One with a photo first, and never the photo the next plan already shows.
  const planPhoto = next && (next.cover_url || extra?.photo);
  const toTry = venues.filter((venue) => !venue.visited && (!planPhoto || venue.photo_url !== planPhoto)), pictured = toTry.filter((venue) => venue.photo_url), pool = pictured.length ? pictured : toTry;
  const place = pool.length ? pool[(Math.floor(Date.parse(today) / 86_400_000) + another) % pool.length] : undefined;
  // With no plan the big spot has one, so Places shows the next.
  const placeTile = (shown: SavedVenue, big: boolean) => {
    const Icon = CATEGORY_ICONS[categoryOf(shown)], plan = () => onPlan('saved', shown);
    return <PhotoTile big={big} className={big ? 'home-hero' : 'row-span-2'} plain={!shown.photo_url && !!shown.photo_checked_at} name={shown.name} label={big ? `Open ${shown.name}` : `Places, ${venues.length} saved. Open ${shown.name}`}
      lines={big ? ['Nothing planned yet. This one?', suburbOf(shown.address)] : ['Places', `${venues.length} saved`]} icon={<Icon size={big ? 52 : 44} strokeWidth={1.5} />} onClick={() => setDetail(shown)}
      action={big ? <div className="absolute inset-x-3 bottom-3 flex gap-2"><button type="button" className="btn-primary min-w-0 flex-1" aria-label={`Plan it at ${shown.name}`} onClick={plan}>Plan it<ArrowRight size={18} aria-hidden /></button>
        {pool.length > 1 && <button type="button" className="btn-ai-soft" onClick={() => setAnother(another + 1)}><Shuffle size={18} aria-hidden />Another</button>}</div>
        : <button type="button" className="btn-outline btn-sm absolute bottom-2 right-2" aria-label={`Plan it at ${shown.name}`} onClick={plan}>Plan it</button>}>
      <VenueThumb key={shown.id} venueId={shown.id} type={shown.type} photoUrl={shown.photo_url} checked={!!shown.photo_checked_at} canFetch={shown.user_id === userId} className="absolute inset-0 size-full rounded-none" />
    </PhotoTile>;
  };
  const small = (next ? place : pool.length > 1 ? pool[(pool.indexOf(place!) + 1) % pool.length] : undefined) ?? venues.find((venue) => venue !== place && (!planPhoto || venue.photo_url !== planPhoto));

  /* Quick Find's tile: a place other people saved, near where Quick Find last looked (or near a saved place), in the category it
     opens on. From our own database, so it is free; Google is asked only once Quick Find itself is opened. */
  const lookedAt = readPlace(userId)?.coord, saved = venues.find((venue) => venue.lat != null && venue.lon != null);
  const from = lookedAt ?? (saved ? { lat: saved.lat!, lon: saved.lon! } : null), near = from && roughOrigin(from), lat = near?.lat, lon = near?.lon, kind = readView(userId).id;
  useEffect(() => {
    if (state !== 'ready' || lat === undefined || lon === undefined) return;
    let live = true;
    fetchSuggestedVenues({ lat, lon }, kind).then((rows) => { if (live) setFound(rows.filter((row) => row.photo_url).slice(0, 12).map(asVenue)); }, () => {});
    return () => { live = false; };
  }, [state, lat, lon, kind, retry, setFound]);
  const mine = new Set(venues.map(placeKey)), fresh = found.filter((venue) => !mine.has(placeKey(venue))), find = fresh.length ? fresh[Math.floor(Date.parse(today) / 86_400_000) % fresh.length] : undefined;
  const been = venues.filter((venue) => venue.visited);
  const firstName = displayName?.trim().split(/\s+/)[0] || 'there';
  const time = extra?.time === 'All day' && next && isUndecided(next) ? '' : extra?.time ?? '';
  const goes = (extra?.going ?? []).map((person) => ({ id: person.id, name: person.name })), when = next ? whenOf(next, today) : '';
  const updateVenue = (updated: SavedVenue) => setVenues((all) => all.map((venue) => venue.id === updated.id ? updated : venue));

  return (
    <main className="ux-page reference-home">
      {detail && <VenueDetails venue={detail} owned={detail.user_id === userId}
        checkAddress
        onClose={() => setDetail(null)} onPlan={() => { onPlan('saved', detail); setDetail(null); }}
        onSaved={updated => { setDetail(updated); updateVenue(updated); }}
        related={venues} onOpenVenue={setDetail}
        unreadCount={unreadCount} onNotifications={onNotifications} />}

      {/* Tapping the number shows them; each opens its page. */}
      <Dialog open={beenOpen} onOpenChange={setBeenOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Turned real</DialogTitle><DialogDescription>{been.length === 1 ? 'The saved place you have been to.' : `The ${been.length} saved places you have been to.`}</DialogDescription></DialogHeader>
          <ul className="grid gap-1">{been.map((venue) => <li key={venue.id}><button type="button" className="flex min-h-14 w-full items-center gap-3 rounded-md px-1 text-left hover:bg-muted" onClick={() => { setBeenOpen(false); setDetail(venue); }}>
            <VenueThumb venueId={venue.id} type={venue.type} photoUrl={venue.photo_url} checked canFetch={false} className="size-12" fallback={<MapPin size={20} className="text-muted-foreground" />} />
            <span className="min-w-0 flex-1"><span className="line-clamp-2 text-label [overflow-wrap:anywhere]">{venue.name}</span><span className="block truncate text-small text-muted-foreground">{suburbOf(venue.address)}</span></span><ChevronRight size={18} className="shrink-0 text-muted-foreground" aria-hidden />
          </button></li>)}</ul>
        </DialogContent>
      </Dialog>

      {/* The profile picture and the bell beside it are drawn by the app around the page (App.tsx). */}
      <header className="home-top"><BrandWordmark className="home-wordmark" />
        <div className="min-w-0"><h1 className="look-heading line-clamp-2">Hi, {firstName}</h1><p className="text-small text-muted-foreground">{shortDay(new Date())}</p></div>
      </header>

      {state === 'ready' && (!online || refreshFailed) && <OfflineNote offline={!online} onRetry={() => setRetry(count => count + 1)} />}
      {state === 'loading' ? <QuokkaLoading leaves label="Getting your next good plan ready…" className="pt-24" />
        : state === 'error' ? <LoadError onRetry={() => { setState('loading'); setRetry(count => count + 1); }} /> : <div className="grid grid-cols-1 gap-2">
          {waiting.length > 0 && <InviteRow plans={waiting} today={today} onOpen={() => waiting.length > 1 ? onEvents() : onEvent(waiting[0].id)} />}

          {next ? <PhotoTile big className="home-hero" name={next.title} label={`Next up: ${next.title}, ${[when, time].filter(Boolean).join(', ')}${goes.length ? `, ${goes.length} going` : ''}`}
            plain={!planPhoto} lines={[[when, time].filter(Boolean).join(', '), [next.location, goes.length ? `${goes.length} going` : ''].filter(Boolean).join(' · ')]} people={goes} icon={<CalendarDays size={52} strokeWidth={1.5} />} onClick={() => onEvent(next.id)}>
            <Cover url={planPhoto} />
          </PhotoTile>
            : place ? placeTile(place, true)
            : venues.length ? <div className="rounded-lg border border-border bg-card p-4"><h2 className="text-heading">You have been everywhere you saved</h2><p className="mt-1 text-small text-muted-foreground">Time for somewhere new.</p>
              <button type="button" className="btn-primary mt-3 w-full" onClick={() => onFind()}><Zap size={18} aria-hidden />Find somewhere new</button></div>
            : <div className="rounded-lg border border-border bg-card p-4"><h2 className="text-title">Save your first place</h2><p className="mt-1 text-body text-muted-foreground">Seen somewhere good on TikTok or Instagram? Add the link and we’ll find it.</p>
              <button type="button" className="btn-primary mt-4 w-full" onClick={onSave}><Plus size={18} aria-hidden />Save a place</button></div>}

          <FriendsRow userId={userId} tick={retry} />

          <div className="home-tiles">
            {small ? placeTile(small, false) : <div className="row-span-2 grid"><SoftTile tone="ai" icon={<Bookmark size={32} strokeWidth={1.7} className="shrink-0" aria-hidden />} title="Places" line={venues.length ? `${venues.length} saved. Add another` : 'Your saves live here'} onClick={onSave} /></div>}
            {find ? <PhotoTile name={find.name} label={`Quick Find, somewhere new. Open ${find.name}`} lines={['Quick Find', 'Somewhere new']} icon={null} onClick={() => onFind(find)}><Cover url={find.photo_url} /></PhotoTile>
              : <SoftTile tone="info" icon={<Zap size={32} strokeWidth={1.7} className="shrink-0" aria-hidden />} title="Quick Find" line="Look near you" onClick={() => onFind()} />}
            {memory ? <MemoryTile item={memory} today={today} onOpen={() => onAlbum(memory.item_id)} />
              : <SoftTile tone="ai" icon={<Images size={32} strokeWidth={1.7} className="shrink-0" aria-hidden />} title="Albums" line="Share with mates" onClick={onAlbums} />}
          </div>

          <div className="home-week">
            <WeekTile plans={plans.filter((plan) => isUpcoming(plan, today))} today={today} onOpen={onEvents} />
            {/* The quokka stands on the tile, not in its button: tapping it shows a tip. */}
            <div className="home-real">
              <button type="button" aria-label={been.length ? `${been.length} turned real` : 'Where to first? Make a plan'} onClick={() => been.length ? setBeenOpen(true) : onPlan()} className="absolute inset-0 size-full rounded-lg bg-primary-soft p-2.5 text-left text-primary-soft-foreground">
                {been.length ? <><span className="look-heading home-number block text-primary-text">{been.length}</span><span className="block w-14 text-small font-semibold leading-4">turned real</span></> : <span className="block w-14 text-small font-semibold">Where to first?</span>}
              </button>
              <PerchedQuokka searching={false} intro={!!tipsSeen && !tipsSeen.has(TAPPED_QUOKKA) && !tipsSeen.has(TIPS_OFF)} onTapped={quokkaTapped} />
            </div>
          </div>
        </div>}
    </main>
  );
}
