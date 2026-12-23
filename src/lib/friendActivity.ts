import type { FriendActivity, MemoryStop, SavedVenue } from './supabase';
import { suburbOf } from './venuePage';

const DAY = 86_400_000;
const key = (v: { name: string; address: string }) => `${v.name.trim().toLowerCase()}|${v.address.trim().toLowerCase()}`;
export const isMemory = (item: FriendActivity) => !!item.title;

/** "Today", "Yesterday", "3 days ago", then "3 October" (with the year when it isn't this one). */
export function activityDay(iso: string, now = new Date()): string {
  const day = new Date(iso);
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  // Rounded: a day is 23 or 25 hours when the clocks change.
  const days = Math.round((midnight(now) - midnight(day)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return day.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', ...(day.getFullYear() !== now.getFullYear() ? { year: 'numeric' as const } : {}) });
}

/**
 * The feed as it is shown: one entry each, except that a friend's saves in a row within a week (three or
 * more) share one, so someone who saves forty places doesn't bury everyone else.
 */
export function groupFeed(items: FriendActivity[]): FriendActivity[][] {
  const runs: FriendActivity[][] = [];
  for (const item of items) {
    const last = runs[runs.length - 1]?.[0];
    if (last && item.kind === 'saved' && last.kind === 'saved' && last.user_id === item.user_id
      && new Date(last.happened_at).getTime() - new Date(item.happened_at).getTime() < 7 * DAY) runs[runs.length - 1].push(item);
    else runs.push([item]);
  }
  return runs.flatMap((run) => (run.length >= 3 ? [run] : run.map((item) => [item])));
}

/** Making a memory marks its places visited: those visits are already told by the memory. */
export function withoutRepeats(items: FriendActivity[]): FriendActivity[] {
  const told = new Set(items.filter(isMemory).flatMap((o) => (o.stops ?? []).map((s) => `${o.user_id}|${key(s)}`)));
  return items.filter((i) => (i.kind !== 'saved' && i.kind !== 'visited') || !told.has(`${i.user_id}|${key(i)}`));
}

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
const videosIn = (item: FriendActivity) => (item.album ?? []).filter((p) => !p.photo.endsWith('.jpg')).length;
/** What a memory wears on its cover: its first photo, or else its first video. */
export const memoryCover = (item: FriendActivity): string[] => [item.photos?.[0] ?? item.album?.[0]?.photo].filter((name): name is string => !!name);
/** "7 photos · 1 video · 3 places" */
export const memoryContents = (item: FriendActivity) => [item.photos?.length && count(item.photos.length, 'photo'), videosIn(item) && count(videosIn(item), 'video'), item.stops?.length && count(item.stops.length, 'place')].filter(Boolean).join(' · ') || 'Nothing in it yet';
/** Without photos of its own, a memory wears a photo of one of its places. */
export const memoryPlacePhoto = (item: FriendActivity) => item.stops?.find((s) => s.photo_url)?.photo_url ?? null;
/** Everyone in it, whoever made it first, and me last as "you". */
export function everyoneIn(item: FriendActivity, me: string): { id: string; name: string }[] {
  const all = [{ id: item.user_id, name: item.display_name }, ...(item.people ?? [])];
  return [...all.filter((p) => p.id !== me), ...all.filter((p) => p.id === me).map((p) => ({ ...p, name: 'You' }))];
}
/** "Mia, Jordan and you" */
export function nameList(people: { name: string }[]): string {
  const names = people.map((p, i) => p.name === 'You' && i > 0 ? 'you' : p.name);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] ?? '';
}

/** "Saturday in Newtown": what a memory is called when someone leaves the name empty. */
export function memoryName(place?: { address: string }, now = new Date()): string {
  const day = now.toLocaleDateString('en-AU', { weekday: 'long' });
  const suburb = place ? suburbOf(place.address).split(',')[0] : '';
  return (suburb && !/\d/.test(suburb) ? `${day} in ${suburb}` : `${day} out`).slice(0, 80);
}

/** One place of a memory, for the venue page. */
export function stopVenue(memory: FriendActivity, stop: MemoryStop): SavedVenue {
  return activityVenue({ ...memory, item_id: `${memory.item_id}:${stop.id}`, place_id: stop.place_id, name: stop.name, address: stop.address,
    type: stop.type, lat: stop.lat, lon: stop.lon, tags: stop.tags, photo_url: stop.photo_url });
}

/** A friend's place, for the venue page. It isn't their saved venue: that stays theirs, link and notes included. */
export function activityVenue(item: FriendActivity): SavedVenue {
  return {
    id: item.place_id ?? `friend:${item.item_id}`, venue_id: item.place_id, user_id: item.user_id, created_at: item.happened_at,
    name: item.name, address: item.address, type: item.type, link: null, lat: item.lat, lon: item.lon, tags: item.tags,
    collection: null, visited: false, personal_note: null, rating: null,
    photo_url: item.photo_url, photo_checked_at: item.happened_at,
  };
}

export const samePlace = (a: { name: string; address: string }, b: { name: string; address: string }) => key(a) === key(b);
