import type { FriendActivity, SavedVenue } from './supabase';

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

const RECENT_DAYS = 30;
const CARDS = 10;

/**
 * The newest ten from the last month get a full card; the rest are one line each, so a friend who
 * saves forty places in one evening doesn't bury everyone else.
 */
export function splitActivity(items: FriendActivity[], now = Date.now()): { latest: FriendActivity[]; older: FriendActivity[] } {
  const latest = items.filter((i) => now - Date.parse(i.happened_at) < RECENT_DAYS * 86_400_000).slice(0, CARDS);
  return { latest, older: items.slice(latest.length) };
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

const key = (v: { name: string; address: string }) => `${v.name.trim().toLowerCase()}|${v.address.trim().toLowerCase()}`;
export const samePlace = (a: { name: string; address: string }, b: { name: string; address: string }) => key(a) === key(b);
