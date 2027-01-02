import type { AlbumFact, AlbumPhoto, FriendActivity } from './supabase';
import { isVideo } from './postPhotos';
import { readCached, writeCached } from './cache';
import { localDate } from './planner';

/** "Sat 20 Dec", with the year when it isn't this one. */
export const shortDay = (day: Date | string, now = new Date()) => {
  const d = new Date(day);
  return d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' as const } : {}) }).replace(',', '');
};
/** "11 to 20 Dec", or one day. */
export const daySpan = (days: string[], now = new Date()) => {
  const all = days.map((d) => new Date(d)).sort((a, b) => +a - +b), a = all[0], b = all[all.length - 1];
  if (a.toDateString() === b.toDateString()) return shortDay(a, now);
  const apart = a.getFullYear() !== b.getFullYear(), dated = apart || b.getFullYear() !== now.getFullYear(), sameMonth = !apart && a.getMonth() === b.getMonth();
  const say = (d: Date, month: boolean, year: boolean) => d.toLocaleDateString('en-AU', { day: 'numeric', ...(month ? { month: 'short' as const } : {}), ...(year ? { year: 'numeric' as const } : {}) });
  return `${say(a, !sameMonth, apart)} to ${say(b, true, dated)}`;
};
export const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }).replace(/\s?([ap])m$/i, (_, h: string) => ` ${h.toUpperCase()}M`);
export const monthOf = (iso: string, now = new Date()) => {
  const d = new Date(iso);
  return d.toLocaleDateString('en-AU', { month: 'long', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' as const } : {}) });
};

/** Everyone in an album by their real name, me last: letters and colours stay the same everywhere. */
export function facesOf(item: FriendActivity, me: string): { id: string; name: string; me: boolean }[] {
  const all = [{ id: item.user_id, name: item.display_name }, ...(item.people ?? [])].map((p) => ({ id: p.id, name: p.name, me: p.id === me }));
  return [...all.filter((p) => !p.me), ...all.filter((p) => p.me)];
}

export type Span = { w: 1 | 2 | 3; h: 1 | 2 };
/**
 * Sizes for `n` photos on a grid three across, with no gaps: a big one beside two small, then a plain row, then the big one
 * on the other side. One or two left over stretch to fill their row.
 */
export function mosaic(n: number): Span[] {
  const big: Span = { w: 2, h: 2 }, small: Span = { w: 1, h: 1 };
  const out: Span[] = [];
  for (let row = 0; out.length < n; row++) {
    const left = n - out.length;
    if (left === 1) out.push({ w: 3, h: 2 });
    else if (left === 2) out.push({ w: 3, h: 2 }, { w: 3, h: 2 });
    else out.push(...(row % 2 ? [small, small, small] : row % 4 ? [small, big, small] : [big, small, small]));
  }
  return out;
}

/** What the album says about its photos before the rest has loaded, or with no signal. No hearts then: they are not known. */
export type Shot = Omit<AlbumPhoto, 'added_at' | 'likes'> & { added_at: string | null; likes: number | null };
export function shotsOf(item: FriendActivity, known: AlbumPhoto[] | null): Shot[] {
  const byId = new Map((known ?? []).map((p) => [p.id, p]));
  return (item.album ?? []).map((p) => byId.has(p.id) ? { ...byId.get(p.id)!, maker: item.is_own ? 'You' : item.display_name } : {
    id: p.id, post_id: item.item_id, title: item.title ?? item.name, photo: p.photo, user_id: '', by_name: p.by, is_own: p.by === 'You', taken_at: null, added_at: null,
    place_id: null, place_name: null, place_address: null, likes: null, liked: false, comments: p.comments ?? 0, said_by: null, said: null,
    can_remove: p.can_remove, shared: !!item.shared, maker: item.is_own ? 'You' : item.display_name,
  });
}

/* ── New photos ── */

/** `ids`: the photos there were. Older phones only kept the last one, which says nothing once photos can be moved. */
type Seen = Record<string, { last: string | null; others: number; ids?: string[] }>;
const SEEN = 'albums:seen';
const others = (item: FriendActivity) => (item.album ?? []).filter((p) => p.by !== 'You');
/** I have looked at it: nothing in it is new any more. */
export function markSeen(item: FriendActivity) {
  writeCached(SEEN, { ...readCached<Seen>(SEEN), [item.item_id]: { last: item.album?.[item.album.length - 1]?.id ?? null, others: others(item).length, ids: (item.album ?? []).map((p) => p.id) } });
}
/** The first time this page is used nothing counts as new, or every old album would. */
export function startSeen(items: FriendActivity[]) { if (!readCached<Seen>(SEEN)) { writeCached(SEEN, {}); items.forEach(markSeen); } }
/** How many photos friends added since I last opened it, on this phone. */
export function newPhotos(item: FriendActivity): number {
  const seen = readCached<Seen>(SEEN);
  if (!seen) return 0;
  const was = seen[item.item_id];
  if (!was) return others(item).length;
  if (was.ids) { const ids = new Set(was.ids); return others(item).filter((p) => !ids.has(p.id)).length; }
  const at = (item.album ?? []).findIndex((p) => p.id === was.last);
  return at >= 0 ? item.album!.slice(at + 1).filter((p) => p.by !== 'You').length : Math.max(0, others(item).length - was.others);
}

/* ── A month with friends ── */

export type Recap = { month: string; days: number; places: number; mates: number; photos: string[] };
/** The newest month with photos from a day with friends. Photos: up to six, one from each album before a second from any. */
export function latestRecap(items: FriendActivity[], facts: AlbumFact[], me: string, now = new Date()): Recap | null {
  const dayOf = new Map(facts.map((f) => [f.post_id, f.day]));
  const dated = items.filter((i) => i.title && (i.people?.length ?? 0) > 0 && (i.album ?? []).some((p) => !isVideo(p.photo)))
    .map((item) => ({ item, day: localDate(new Date(dayOf.get(item.item_id) ?? item.happened_at)) }))
    .sort((a, b) => b.day.localeCompare(a.day));
  if (!dated.length) return null;
  const month = dated[0].day.slice(0, 7), these = dated.filter((d) => d.day.startsWith(month));
  const rolls = these.map(({ item }) => item.album!.filter((p) => !isVideo(p.photo)).map((p) => p.photo));
  const photos: string[] = [];
  for (let n = 0; photos.length < 6 && rolls.some((r) => r.length > n); n++) for (const roll of rolls) if (roll[n] && photos.length < 6) photos.push(roll[n]);
  return {
    month: monthOf(`${month}-15T12:00`, now), photos,
    days: new Set(these.map((d) => d.day)).size,
    places: new Set(these.flatMap(({ item }) => (item.stops ?? []).map((s) => `${s.name}|${s.address}`.toLowerCase()))).size,
    mates: new Set(these.flatMap(({ item }) => [item.user_id, ...(item.people ?? []).map((p) => p.id)]).filter((id) => id !== me)).size,
  };
}

/** Who can read the comments on a photo. */
export const seenBy = (shot: Shot) => shot.shared ? `${shot.maker === 'You' || (shot.is_own && shot.maker === shot.by_name) ? 'Your' : `${shot.maker}'s`} friends can see comments.` : 'Only the people in this album see comments.';

/* ── A plan that has just ended ── */

const SKIPPED = 'albums:skipped';
/** Plans I don't want an album of. */
export const skippedPlans = () => readCached<string[]>(SKIPPED) ?? [];
export function skipPlan(id: string): string[] { const next = [...skippedPlans(), id].slice(-50); writeCached(SKIPPED, next); return next; }
