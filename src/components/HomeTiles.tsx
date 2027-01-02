import { useEffect, useState, type ReactNode } from 'react';
import { ChevronRight, Trophy, UserPlus } from 'lucide-react';
import { shortDay } from '../lib/albums';
import { readCached, useCachedState } from '../lib/cache';
import type { Labels } from '../lib/sharedCalendar';
import { codeFor, eventKind, tokenColor } from '../lib/eventColors';
import { memoryPlacePhoto } from '../lib/friendActivity';
import type { Size } from '../lib/homeLayout';
import { whenOf } from '../lib/homeWords';
import { isUndecided } from '../lib/noDate';
import { addDays, coversDay } from '../lib/planDays';
import { localDate } from '../lib/planner';
import { isVideo } from '../lib/postPhotos';
import { TIER_LOOK } from '../lib/ranking';
import { acceptFriendRequest, fetchEventColors, type AlbumHighlight, type FriendActivity, type Plan } from '../lib/supabase';
import { useFriends } from '../lib/useFriends';
import { useHold } from '../lib/useHold';
import { usePostPhotos } from '../lib/usePostPhotos';
import { cn } from '../lib/utils';
import { eventDay } from './EventCard';
import { Face, Faces } from './Face';
import { FriendsButton } from './FriendsButton';
import { Media } from './Media';
import { ShopPicture } from './ShopPicture';
import { VenueWords } from './VenueWords';

/** `isGuest`: someone else's plan, which decides its colour. */
export type HomePlan = Plan & { isGuest?: boolean };

/** A picture that fills its tile. One that won't load leaves what is behind it, and says so with `onBroken`. */
export function Cover({ url, onBroken }: { url?: string | null; onBroken?: () => void }) {
  const [broken, setBroken] = useState<string | null>(null);
  return url && broken !== url ? <img loading="lazy" src={url} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" onError={() => { setBroken(url); onBroken?.(); }} /> : null;
}

type Person = { id: string; name: string; me?: boolean };

/**
 * A photo that opens one thing, with its words straight on it. Only the big one's event has the purple label, which says when
 * (founder, 26 Dec 2026: a label on every tile was too much). A small one has its page's name at the top, like Plans and Visited.
 * `action` is a round symbol in its top right corner, like Discover's bookmark, so the words have the whole width.
 */
export function PhotoTile({ title, sticker, tag, name, label, lines, people = [], big, plain, lifted, stacked, large, icon, action, className, children, onClick, onHold }: {
  /** The page a small tile stands for. */ title?: string; /** Instead of it: something worth a label, such as how many friends saved a place. */ sticker?: string; /** On the purple label. */ tag?: string; name: string;
  /** What a screen reader says. */ label: string; /** Under the name. */ lines: string[];
  people?: Person[]; big?: boolean; /** There is no photo: dark words on the soft purple. */ plain?: boolean; /** Room for a swipe tile's dots under the words. */ lifted?: boolean; /** Behind the photo, for when there is none. */ icon: ReactNode;
  action?: ReactNode; /** `action` is a row of buttons under the words instead. */ stacked?: boolean; /** A place in Discover's For you: a bigger name. */ large?: boolean; className?: string; children?: ReactNode; onClick: () => void; /** The same options as its "…". */ onHold?: () => void;
}) {
  const hold = useHold(onClick, onHold);
  const ink = plain ? 'text-foreground' : 'album-line';
  return <div className={cn('relative min-w-0', className)}>
    <button type="button" aria-label={label} {...hold} className="album-hero absolute inset-0 size-full select-none overflow-hidden rounded-lg bg-ai-soft text-left">
      <span aria-hidden className={`absolute grid text-ai ${big ? `left-5 ${tag ? 'top-[3.75rem]' : 'top-5'}` : 'inset-x-0 bottom-20 top-9 place-items-center'}`}>{icon}</span>
      {children}
      {!plain && <span aria-hidden className={cn('home-fade absolute inset-0', !big && 'home-fade-small', stacked && 'home-fade-deep')} />}
      {/* At the left, always: the round buttons are at the right on every tile (founder, 30 Dec 2026). */}
      {tag && <span className={cn('venue-label album-tag look-heading home-tag', action && !stacked && 'home-tag-beside')}><span className="line-clamp-2">{tag}</span></span>}
      {sticker && <span className="absolute left-2 right-14 top-2"><span className="venue-label venue-label-small font-bold"><span className="line-clamp-2 text-balance">{sticker}</span></span></span>}
      {title && <span data-title className={cn(ink, 'absolute left-2.5 right-12 top-2 truncate text-label')}>{title}</span>}
      <span className={cn(ink, 'absolute flex items-end gap-2', big ? 'inset-x-3.5 bottom-3' : 'inset-x-2.5 bottom-2', stacked && 'bottom-[4.25rem]', lifted && (stacked ? 'bottom-[5.25rem]' : big ? 'bottom-6' : 'bottom-7'))}>
        <span className="min-w-0 flex-1">{large ? <VenueWords name={name} line={lines[0]} /> : <><span className="line-clamp-2 text-label [overflow-wrap:anywhere]">{name}</span>
          {lines.filter(Boolean).map((line) => <span key={line} className="block truncate text-small">{line}</span>)}</>}</span>
        {people.length > 0 && <Faces people={people} />}</span>
    </button>
    {action}
  </div>;
}

/** A page with nothing in it yet: what it will hold, in place of the photo. */
export function SoftTile({ title, line, icon, tone, onClick }: { title: string; line: string; icon: ReactNode; tone: 'ai' | 'info'; onClick: () => void }) {
  return <button type="button" onClick={onClick} className={`relative min-w-0 rounded-lg p-2.5 text-left ${tone === 'ai' ? 'bg-ai-soft text-ai-soft-foreground' : 'bg-info-soft text-info'}`}>
    <span data-title className="flex h-full flex-col justify-between gap-2">{icon}<span className="block text-foreground"><span className="block text-label">{title}</span><span className="line-clamp-2 text-small">{line}</span></span></span>
  </button>;
}

/** Invitations waiting for an answer: one opens itself, several open Plans. */
export function InviteRow({ plans, today, onOpen }: { plans: Plan[]; today: string; onOpen: () => void }) {
  const [one] = plans, many = plans.length > 1;
  const hosts = [...new Map(plans.filter((p) => p.host_name).map((p) => [p.host_name!, { id: p.host_name!, name: p.host_name! }])).values()];
  return <button type="button" onClick={onOpen} className="home-row w-full rounded-lg border border-border bg-card text-left">
    {hosts.length > 0 && <Faces people={hosts} size={36} />}
    <span className="min-w-0 flex-1"><strong className="block text-label">Can you make it?</strong>
      <span className="line-clamp-2 text-small text-muted-foreground [overflow-wrap:anywhere]">{many ? `${plans.length} invites are waiting` : `${one.title} · ${whenOf(one, today)}`}</span></span>
    <span className="flex shrink-0 items-center text-small font-semibold text-info">Answer<ChevronRight size={18} aria-hidden /></span>
  </button>;
}

const LATER = 'home:requests-later';
/** Somebody wants to be my friend: answered here, without looking for it (founder, 2 Jan 2027). Not now only hides it here; it stays in the friends list. */
export function RequestRow({ tick, onAnswered }: { tick: number; onAnswered: () => void }) {
  const { friends, reload } = useFriends(), [later, setLater] = useCachedState<string[]>(LATER, []), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => { if (tick) void reload(); }, [tick, reload]);
  const one = friends.find((f) => f.status === 'pending' && f.direction === 'incoming' && !later.includes(f.friendship_id));
  if (!one) return null;
  const accept = async () => { setBusy(true); setFailed(false); try { await acceptFriendRequest(one.friendship_id); await reload(); onAnswered(); } catch { setFailed(true); } setBusy(false); };
  return <section aria-label="Friend request" className="rounded-lg border border-border bg-card p-3">
    <div className="flex items-center gap-3"><Face name={one.display_name} className="size-11 text-label" /><p className="min-w-0 flex-1 [overflow-wrap:anywhere]"><strong className="block text-label">{one.display_name} wants to be friends</strong>{one.username && <span className="block text-small text-muted-foreground">@{one.username}</span>}</p></div>
    {failed && <p role="alert" className="mt-2 text-small text-destructive-text">That did not work. Check your connection and try again.</p>}
    <div className="mt-3 grid grid-cols-2 gap-2"><button type="button" className="btn-ai-soft" disabled={busy} onClick={() => setLater([...later, one.friendship_id])}>Not now</button><button type="button" className="btn-primary" disabled={busy} onClick={() => void accept()}>Accept</button></div>
  </section>;
}

/** My friends, a request if one is waiting, and adding one. All of it opens the friends list. */
export function FriendsRow({ userId, tick, small }: { userId?: string; tick: number; small?: boolean }) {
  const list = useFriends(), [open, setOpen] = useState(false), { reload } = list;
  useEffect(() => { if (tick) void reload(); }, [tick, reload]);
  const mates = list.friends.filter((f) => f.status === 'accepted'), asking = list.friends.filter((f) => f.status === 'pending' && f.direction === 'incoming').length;
  const line = asking ? `${asking} ${asking === 1 ? 'request' : 'requests'}` : mates.length ? `${mates.length} connected` : list.loading || list.failed ? '' : 'Better with friends';
  if (!userId) return null;
  if (small) return <FriendsButton list={list} open={open} onOpen={setOpen}>
    <button type="button" aria-label={['Friends', line].filter(Boolean).join(', ')} onClick={() => setOpen(true)} data-title className="flex size-full min-w-0 flex-col justify-between gap-2 rounded-lg border border-border bg-card p-2.5 text-left">
      {mates.length > 0 ? <Faces people={mates.map((f) => ({ id: f.user_id, name: f.display_name }))} /> : <UserPlus size={28} strokeWidth={1.7} className="text-info" aria-hidden />}
      <span className="block min-w-0 max-w-full"><span className="block text-label">Friends</span>{line && <span className={`block truncate text-small ${asking ? 'text-primary-text' : 'text-muted-foreground'}`}>{line}</span>}</span>
    </button>
  </FriendsButton>;
  return <FriendsButton list={list} open={open} onOpen={setOpen}>
    <div className="relative">
      <button type="button" aria-label={['Friends', line].filter(Boolean).join(', ')} onClick={() => setOpen(true)} data-title className="home-row w-full rounded-lg border border-border bg-card pr-16 text-left">
        {mates.length > 0 && <Faces people={mates.map((f) => ({ id: f.user_id, name: f.display_name }))} />}
        <span className="min-w-0 flex-1"><span className="block text-label">Friends</span>{line && <span className={`block truncate text-small ${asking ? 'text-primary-text' : 'text-muted-foreground'}`}>{line}</span>}</span>
      </button>
      <button type="button" onClick={() => setOpen(true)} aria-label="Add friend" className="page-round absolute right-2.5 top-1/2 -translate-y-1/2"><UserPlus size={20} aria-hidden /></button>
    </div>
  </FriendsButton>;
}

/** The next seven days, with a dot in its Plans colour for each plan. */
export function WeekTile({ plans, today, onOpen }: { plans: HomePlan[]; today: string; onOpen: () => void }) {
  const [colors, setColors] = useCachedState<Record<string, string>>('events:colors', {});
  useEffect(() => { let live = true; fetchEventColors().then((mine) => { if (live && mine) setColors(mine); }, () => {}); return () => { live = false; }; }, [setColors]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((day) => ({ day, on: plans.filter((plan) => !isUndecided(plan) && coversDay(plan, day)) }));
  const busy = days.filter(({ on }) => on.length).map(({ day, on }) => `${eventDay(day)}, ${on.map((plan) => plan.title).join(' and ')}`), count = plans.length ? `${plans.length} coming up` : 'Nothing yet';
  return <button type="button" aria-label={`Plans, ${count}.${busy.length ? ` This week: ${busy.join('; ')}` : ''}`} onClick={onOpen} className="min-w-0 rounded-lg border border-border bg-card px-2.5 py-2 text-left">
    <span data-title className="flex items-baseline justify-between gap-2"><span className="shrink-0 whitespace-nowrap text-label">Plans</span><span className="truncate text-small text-muted-foreground">{count}</span></span>
    <span aria-hidden className="mt-1 grid grid-cols-7">{days.map(({ day, on }, i) => <span key={day} className="grid justify-items-center gap-0.5">
      <span className="text-caption text-muted-foreground">{new Date(`${day}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'short' }).charAt(0)}</span>
      <span className={`grid aspect-square w-full max-w-[26px] place-items-center rounded-full text-small font-bold ${i ? '' : 'bg-primary text-primary-foreground'}`}>{Number(day.slice(8))}</span>
      <span className="flex h-1.5 gap-0.5">{on.slice(0, 3).map((plan) => <span key={plan.id} className="size-1.5 rounded-full" style={{ background: tokenColor(codeFor(eventKind(plan), colors[plan.id], readCached<Labels>('events:labels')).token) }} />)}</span>
    </span>)}</span>
  </button>;
}

/** The newest album with friends in it, or my newest one. */
export function MemoryTile({ item, today, onOpen }: { item: FriendActivity; today: string; onOpen: () => void }) {
  const all = (item.album ?? []).map((p) => p.photo), cover = all.find((p) => !isVideo(p)) ?? all[0], { links } = usePostPhotos(cover ? [cover] : []);
  const url = cover ? links?.[0] : memoryPlacePhoto(item), name = item.title ?? item.name, day = localDate(new Date(item.happened_at));
  const when = day === today ? 'today' : day === addDays(today, -1) ? 'yesterday' : shortDay(item.happened_at);
  return <PhotoTile title="Albums" name={name} label={`Albums. Open ${name}, ${when}`} lines={[`Latest: ${when}`]} plain={!cover && !url} icon={null} onClick={onOpen}>
    {url && <Media name={cover ?? ''} url={url} className="absolute inset-0 size-full object-cover" />}
  </PhotoTile>;
}

/** The best three of the newest album with a ranking: my own, or its maker's until I have one. */
export function RankingTile({ ranking, title, page = 'Rankings', size, onOpen, onStart }: { /** Its heading: the album itself, on Discover. */ page?: string; ranking: AlbumHighlight | null; /** The album's name. */ title: string; size: Size; onOpen: (id: string) => void; onStart: () => void }) {
  const best = ranking?.best ?? [], photos = best.flatMap((b) => b.photo ?? []), { links } = usePostPhotos(photos);
  if (!ranking || !best.length) return <SoftTile tone="ai" icon={<Trophy size={32} strokeWidth={1.7} className="shrink-0" aria-hidden />} title="Rankings" line="Rank the places in an album" onClick={onStart} />;
  const spot = (i: number) => ranking.tiers ? best[i].tier : `${i + 1}`, open = () => onOpen(ranking.post_id);
  const said = `${page}. Open ${title}: ${best.map((b, i) => `${spot(i)}, ${b.name}`).join('; ')}`;
  const picture = (i: number, className: string) => { const { photo, photo_url } = best[i], url = (photo && links?.[photos.indexOf(photo)]) || null;
    return photo && url && isVideo(photo) ? <Media name={photo} url={url} className={cn('object-cover', className)} /> : <ShopPicture url={url ?? photo_url} className={cn('rounded-none', className)} />; };
  const badge = (i: number) => <span className={`look-heading grid size-7 shrink-0 place-items-center rounded-full text-label ${ranking.tiers ? TIER_LOOK[best[i].tier] : i ? 'bg-card text-card-foreground' : 'bg-primary text-primary-foreground'}`}>{spot(i)}</span>;
  if (size === 'small') return <PhotoTile title="Rankings" name={best[0].name} label={said} lines={[title]} icon={null} onClick={open}>{picture(0, 'absolute inset-0 size-full')}<span aria-hidden className="absolute right-2 top-2 z-[1]">{badge(0)}</span></PhotoTile>;
  const wide = size === 'wide';
  return <button type="button" aria-label={said} onClick={open} className="flex size-full min-w-0 flex-col gap-2 rounded-lg bg-ai-soft p-2.5 text-left text-foreground">
    <span data-title className={wide ? 'flex w-full items-baseline justify-between gap-3' : 'block w-full'}><span className={cn('block text-label', wide && 'line-clamp-2 min-w-0 [overflow-wrap:anywhere]')}>{page}</span><span className="block min-w-0 shrink-0 truncate text-small text-muted-foreground">{title}</span></span>
    <span className={wide ? 'grid min-h-0 w-full flex-1 grid-cols-3 gap-2' : 'grid min-h-0 w-full flex-1 grid-rows-3 gap-1.5'}>{best.map((b, i) => wide
      ? <span key={i} className="flex min-h-0 min-w-0 flex-col gap-1"><span className="relative min-h-0 flex-1 overflow-hidden rounded-sm">{picture(i, 'absolute inset-0 size-full')}<span className="absolute left-1.5 top-1.5">{badge(i)}</span></span><span className="line-clamp-2 min-h-10 text-small font-semibold [overflow-wrap:anywhere]">{b.name}</span></span>
      : <span key={i} className="flex min-h-0 min-w-0 items-center gap-2"><span className="relative h-full w-14 shrink-0 overflow-hidden rounded-sm">{picture(i, 'absolute inset-0 size-full')}<span className="absolute left-1 top-1">{badge(i)}</span></span><span className="line-clamp-2 min-w-0 text-small font-semibold [overflow-wrap:anywhere]">{b.name}</span></span>)}</span>
  </button>;
}
