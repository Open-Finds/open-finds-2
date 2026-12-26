import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, Bookmark, CalendarDays, ChevronRight, Plus, Shuffle, Zap } from 'lucide-react';
import { BrandWordmark } from '../components/BrandWordmark';
import { Faces } from '../components/Face';
import { LoadError } from '../components/LoadError';
import { Media } from '../components/Media';
import { OfflineNote } from '../components/OfflineNote';
import { PlanIcon } from '../components/PlanIcon';
import { PerchedQuokka } from '../components/Quokka';
import { VenueDetails } from '../components/VenueDetails';
import { VenueThumb } from '../components/VenueThumb';
import { eventDay } from '../components/EventCard';
import { useAuth } from '../context/AuthContext';
import { facesOf, shortDay } from '../lib/albums';
import { eventStart, isAllDay } from '../lib/allDay';
import { hasCached, useCachedState, useOnline, useRefreshOnReturn } from '../lib/cache';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { memoryPlacePhoto } from '../lib/friendActivity';
import { readMyRsvp } from '../lib/myRsvp';
import { isUndecided } from '../lib/noDate';
import { addDays, isUpcoming } from '../lib/planDays';
import { localDate, type PlannerMode } from '../lib/planner';
import { isVideo } from '../lib/postPhotos';
import { suburbOf } from '../lib/shortPlace';
import {
  fetchAllPlans, fetchInvitedPlanIds, fetchMyMemories, fetchPlansByIds, fetchRsvps, fetchRsvpsForPlans, fetchSavedPlanIds, fetchSavedVenues, fetchStops, saveSeenTips,
  sortStops, type FriendActivity, type Plan, type Rsvp, type SavedVenue,
} from '../lib/supabase';
import { categoryOf } from '../lib/taxonomy';
import { formatTime } from '../lib/time';
import { keepSeenTips, seenTips, TAPPED_QUOKKA, TIPS_OFF } from '../lib/tips';
import { usePostPhotos } from '../lib/usePostPhotos';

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

/** Everything on Home is one of these: a photo with its name on the purple label, and the whole of it opens one thing. */
function PhotoTile({ name, label, lines, people = [], big, plain, icon, children, onClick }: {
  name: string; /** What a screen reader says. */ label: string; /** Along the bottom, the first one stronger. */ lines: string[];
  people?: { id: string; name: string; me?: boolean }[]; big?: boolean; /** There is no photo: dark words on the soft purple. */ plain?: boolean; /** Behind the photo, for when there is none. */ icon: ReactNode; children?: ReactNode; onClick: () => void;
}) {
  return <button type="button" aria-label={label} onClick={onClick} className={`album-hero relative block w-full select-none overflow-hidden rounded-lg bg-ai-soft text-left ${big ? 'h-56 sm:h-80' : 'h-44 sm:h-56'}`}>
    <span aria-hidden className={`absolute grid text-ai ${big ? 'left-5 top-6' : 'inset-x-0 bottom-6 top-12 place-items-center'}`}>{icon}</span>
    {children}
    {!plain && <span aria-hidden className="photo-fades absolute inset-0" />}
    <span className={`venue-label album-tag look-heading ${big ? '' : 'album-tag-small'}`}><span className={big ? 'line-clamp-3' : 'line-clamp-2'}>{name}</span></span>
    <span className={`${plain ? 'text-foreground' : 'album-line'} absolute flex items-end gap-2 ${big ? 'inset-x-3.5 bottom-3' : 'inset-x-2.5 bottom-2'}`}>
      <span className="min-w-0 flex-1">{lines.filter(Boolean).map((line, i) => <span key={line} className={`block truncate text-small ${i ? '' : big ? '!text-label' : 'font-semibold'}`}>{line}</span>)}</span>
      {people.length > 0 && <Faces people={people} className={big ? 'size-8 text-small' : 'size-7 text-xs'} />}</span>
  </button>;
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => <section aria-label={title} className="min-w-0"><h2 className="mb-2 text-label">{title}</h2>{children}</section>;

function InviteRow({ plan, today, onOpen }: { plan: Plan; today: string; onOpen: () => void }) {
  return <button type="button" onClick={onOpen} className="flex min-h-[4.5rem] w-full items-center gap-3 rounded-lg border border-border bg-card p-3 text-left">
    <span className="relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-sm bg-ai-soft text-ai"><CalendarDays size={22} aria-hidden /><Cover url={plan.cover_url} /></span>
    <span className="min-w-0 flex-1"><strong className="line-clamp-2 [overflow-wrap:anywhere]">{plan.title}</strong><span className="block text-small text-muted-foreground">{plan.host_name ? `${plan.host_name} · ` : ''}{whenOf(plan, today)}</span></span>
    <span className="flex shrink-0 items-center text-small font-semibold text-info">Answer<ChevronRight size={18} aria-hidden /></span>
  </button>;
}

/** The newest album with mates in it, or my newest one. */
function MemoryTile({ item, userId, onOpen }: { item: FriendActivity; userId: string; onOpen: () => void }) {
  const all = (item.album ?? []).map((p) => p.photo), cover = all.find((p) => !isVideo(p)) ?? all[0], { links } = usePostPhotos(cover ? [cover] : []);
  const url = cover ? links?.[0] : memoryPlacePhoto(item), people = facesOf(item, userId), name = item.title ?? item.name;
  return <PhotoTile name={name} label={`Open ${name}, ${shortDay(item.happened_at)}`} lines={[shortDay(item.happened_at)]} people={people.length > 1 ? people : []} icon={null} onClick={onOpen}>
    {url && <Media name={cover ?? ''} url={url} className="absolute inset-0 size-full object-cover" />}
  </PhotoTile>;
}

/**
 * Home (founder, 26 Dec 2026): what is next, and nothing that only repeats the menu. The next plan, invitations waiting for an
 * answer, one saved place still to try, and the latest memory. With no plan, the place takes the big spot and offers one.
 */
export function HomeDashboard({ onPlan, onFind, onEvent, onEvents, onSave, onAlbum, onNotifications, unreadCount }: {
  onPlan: (mode?: PlannerMode, seed?: SavedVenue) => void;
  onFind: () => void; onEvent: (id: string) => void; onEvents: () => void; onSave: () => void; onAlbum: (id: string) => void;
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
  const [plans, setPlans] = useCachedState<Plan[]>('home:plans', []);
  const [invites, setInvites] = useCachedState<Plan[]>('home:invites', []);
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
      setPlans(unique([...own, ...others.filter((plan) => !asked.has(plan.id) || answers.get(plan.id) === 'in')]).filter((plan) => !plan.canceled && isUpcoming(plan, localDate())).sort(byDate));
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

  // One place a day, the same all day, from those not visited yet. One with a photo first.
  const toTry = venues.filter((venue) => !venue.visited), pictured = toTry.filter((venue) => venue.photo_url), pool = pictured.length ? pictured : toTry;
  const place = pool.length ? pool[(Math.floor(Date.parse(today) / 86_400_000) + another) % pool.length] : undefined;
  const placeTile = (big: boolean) => {
    if (!place) return null;
    const Icon = CATEGORY_ICONS[categoryOf(place)], suburb = suburbOf(place.address);
    return <PhotoTile big={big} plain={!place.photo_url && !!place.photo_checked_at} name={place.name} label={`Open ${place.name}`} lines={big ? ['Nothing planned yet. This one?', suburb] : [suburb]} icon={<Icon size={big ? 52 : 40} strokeWidth={1.5} />} onClick={() => setDetail(place)}>
      <VenueThumb key={place.id} venueId={place.id} type={place.type} photoUrl={place.photo_url} checked={!!place.photo_checked_at} canFetch={place.user_id === userId} className="absolute inset-0 size-full rounded-none" />
    </PhotoTile>;
  };
  const firstName = displayName?.trim().split(/\s+/)[0] || 'there';
  const time = extra?.time === 'All day' && next && isUndecided(next) ? '' : extra?.time ?? '';
  const goes = (extra?.going ?? []).map((person) => ({ id: person.id, name: person.name })), when = next ? whenOf(next, today) : '';
  const smallPlace = next ? placeTile(false) : null, updateVenue = (updated: SavedVenue) => setVenues((all) => all.map((venue) => venue.id === updated.id ? updated : venue));

  return (
    <main className="ux-page reference-home">
      {detail && <VenueDetails venue={detail} owned={detail.user_id === userId}
        checkAddress
        onClose={() => setDetail(null)} onPlan={() => { onPlan('saved', detail); setDetail(null); }}
        onSaved={updated => { setDetail(updated); updateVenue(updated); }}
        related={venues} onOpenVenue={setDetail}
        unreadCount={unreadCount} onNotifications={onNotifications} />}

      {/* The profile picture and the bell beside it are drawn by the app around the page (App.tsx). */}
      <header className="reference-header"><BrandWordmark className="reference-wordmark" /></header>

      <div className="reference-greeting">
        <div className="min-w-0">
          <h1>Hi, <span className="reference-stroke">{firstName}</span></h1>
          <p>{new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
        {/* Stands on the top edge of the card below, without making the row taller. */}
        <PerchedQuokka searching={state === 'loading'} intro={!!tipsSeen && !tipsSeen.has(TAPPED_QUOKKA) && !tipsSeen.has(TIPS_OFF)} onTapped={quokkaTapped} />
      </div>

      {state === 'ready' && (!online || refreshFailed) && <OfflineNote offline={!online} onRetry={() => setRetry(count => count + 1)} />}
      {state === 'loading' ? <div role="status" className="reference-panel reference-loading flow-box">Getting your next good plan ready…</div>
        : state === 'error' ? <LoadError onRetry={() => { setState('loading'); setRetry(count => count + 1); }} /> : <div className="grid grid-cols-1 gap-6">
          {next ? <PhotoTile big name={next.title} label={`Next up: ${next.title}, ${[when, time].filter(Boolean).join(', ')}${goes.length ? `, ${goes.length} going` : ''}`}
            plain={!next.cover_url && !extra?.photo} lines={[[when, time].filter(Boolean).join(', '), [next.location, goes.length ? `${goes.length} going` : ''].filter(Boolean).join(' · ')]} people={goes} icon={<CalendarDays size={52} strokeWidth={1.5} />} onClick={() => onEvent(next.id)}>
            <Cover url={next.cover_url || extra?.photo} />
          </PhotoTile>
            : place ? <div>{placeTile(true)}
              <div className="mt-2 flex gap-2"><button type="button" className="btn-primary min-w-0 flex-1" aria-label={`Plan it at ${place.name}`} onClick={() => onPlan('saved', place)}>Plan it<ArrowRight size={18} aria-hidden /></button>
                {pool.length > 1 && <button type="button" className="btn-ai-soft" onClick={() => setAnother(another + 1)}><Shuffle size={18} aria-hidden />Another</button>}</div>
            </div>
            : <div className="reference-panel p-6 text-center">{venues.length ? <>
              <PlanIcon size={34} className="mx-auto mb-3 text-ai" /><h2 className="text-heading">You have been everywhere you saved</h2><p className="mt-1 text-small text-muted-foreground">Time for somewhere new.</p>
              <button type="button" className="btn-primary mt-4 w-full" onClick={onFind}><Zap size={18} aria-hidden />Find somewhere new</button>
              <button type="button" className="btn-ai-soft mt-2 w-full" onClick={() => onPlan()}><PlanIcon size={18} />Make a plan</button>
            </> : <>
              <Bookmark size={34} className="mx-auto mb-3 text-primary-text" aria-hidden /><h2 className="text-heading">Save your first place</h2><p className="mt-1 text-small text-muted-foreground">Seen somewhere good on TikTok or Instagram? Add its link and we find the place.</p>
              <button type="button" className="btn-primary mt-4 w-full" onClick={onSave}><Plus size={18} aria-hidden />Save a place</button>
              <p className="mt-4 text-small text-muted-foreground">Nothing in mind?</p>
              <button type="button" className="btn-ai-soft mt-1 w-full" onClick={onFind}><Zap size={18} aria-hidden />Look around near you</button>
            </>}</div>}

          {waiting.length > 0 && <Section title="Can you make it?"><div className="grid grid-cols-1 gap-2">
            {waiting.slice(0, 2).map((plan) => <InviteRow key={plan.id} plan={plan} today={today} onOpen={() => onEvent(plan.id)} />)}
            {waiting.length > 2 && <button type="button" className="btn-ghost text-info" onClick={onEvents}>See all {waiting.length} invites</button>}
          </div></Section>}

          {(smallPlace || memory || (next && !venues.length)) && <div className={`grid gap-2 ${smallPlace && memory ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {smallPlace && <Section title="Still to try">{smallPlace}</Section>}
            {memory && userId && <Section title="Latest memory"><MemoryTile item={memory} userId={userId} onOpen={() => onAlbum(memory.item_id)} /></Section>}
            {next && !venues.length && <button type="button" className="btn-ai-soft mt-2 w-full" onClick={onSave}><Plus size={18} aria-hidden />Save your first place</button>}
          </div>}
        </div>}
    </main>
  );
}
