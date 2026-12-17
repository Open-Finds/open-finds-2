import type { FriendActivity, OutingStop, SavedVenue } from './supabase';
import { suburbOf } from './venuePage';

const DAY = 86_400_000;
const key = (v: { name: string; address: string }) => `${v.name.trim().toLowerCase()}|${v.address.trim().toLowerCase()}`;
export const isOuting = (item: FriendActivity) => !!item.title && !!item.stops?.length;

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

/** Sharing an outing marks its places visited: those visits are already told by the outing. */
export function withoutRepeats(items: FriendActivity[]): FriendActivity[] {
  const told = new Set(items.filter(isOuting).flatMap((o) => o.stops!.map((s) => `${o.user_id}|${key(s)}`)));
  return items.filter((i) => (i.kind !== 'saved' && i.kind !== 'visited') || !told.has(`${i.user_id}|${key(i)}`));
}

/** The newest outing of each friend from the last two weeks. Not my own. */
export function outLately(items: FriendActivity[], now = Date.now()): FriendActivity[] {
  const seen = new Set<string>();
  return items.filter((i) => {
    if (!isOuting(i) || i.is_own || seen.has(i.user_id) || now - new Date(i.happened_at).getTime() > 14 * DAY) return false;
    seen.add(i.user_id);
    return true;
  });
}

/** "Saturday in Newtown": what an outing is called when someone leaves the name empty. */
export function outingName(place?: { address: string }, now = new Date()): string {
  const day = now.toLocaleDateString('en-AU', { weekday: 'long' });
  const suburb = place ? suburbOf(place.address).split(',')[0] : '';
  return (suburb && !/\d/.test(suburb) ? `${day} in ${suburb}` : `${day} out`).slice(0, 80);
}

/** One place of an outing, for the venue page. */
export function stopVenue(outing: FriendActivity, stop: OutingStop): SavedVenue {
  return activityVenue({ ...outing, item_id: `${outing.item_id}:${outing.stops!.indexOf(stop)}`, place_id: stop.place_id, name: stop.name, address: stop.address,
    type: stop.type, lat: stop.lat, lon: stop.lon, tags: stop.tags, photo_url: stop.photo_url });
}

/** A friend's place, for the venue page. It isn't their saved venue: that stays theirs, link and notes included. */
export function activityVenue(item: FriendActivity): SavedVenue {
  return {
    id: item.place_id ?? `friend:${item.item_id}`, user_id: item.user_id, created_at: item.happened_at,
    name: item.name, address: item.address, type: item.type, link: null, lat: item.lat, lon: item.lon, tags: item.tags,
    collection: null, visited: false, personal_note: null, rating: null,
    photo_url: item.photo_url, photo_checked_at: item.happened_at,
  };
}

export const samePlace = (a: { name: string; address: string }, b: { name: string; address: string }) => key(a) === key(b);
