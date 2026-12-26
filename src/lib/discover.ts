import { activityVenue } from './friendActivity';
import type { FriendActivity, SavedVenue } from './supabase';

/** A place from friends, once: whoever saved it last is `item`, and everyone who did is in `people`. */
export type FriendPlace = { item: FriendActivity; venue: SavedVenue; people: string[]; rating: number | null };
/** From one friend before the rest folds away, so someone who saves forty places doesn't bury everyone else. */
export const EACH = 4;
const key = (v: { name: string; address: string }) => `${v.name.trim().toLowerCase()}|${v.address.trim().toLowerCase()}`;

/** Friends' places in the order they came, one tile each. `whole`: friends whose every place is asked for. */
export function friendPlaces(items: FriendActivity[], whole: string[] = []): { shown: FriendPlace[]; more: { id: string; name: string; count: number }[] } {
  const places = new Map<string, FriendPlace>();
  for (const item of items) {
    const known = places.get(key(item));
    if (!known) places.set(key(item), { item, venue: activityVenue(item), people: [item.display_name], rating: item.rating });
    else {
      if (!known.people.includes(item.display_name)) known.people.push(item.display_name);
      known.rating ??= item.rating;
      if (!known.venue.photo_url && item.photo_url) known.venue = { ...known.venue, photo_url: item.photo_url };
    }
  }
  const count = new Map<string, number>(), more = new Map<string, { id: string; name: string; count: number }>(), shown: FriendPlace[] = [];
  for (const place of places.values()) {
    const { user_id: id, display_name: name } = place.item, n = (count.get(id) ?? 0) + 1;
    count.set(id, n);
    if (n <= EACH || whole.includes(id)) shown.push(place);
    else more.set(id, { id, name, count: n - EACH });
  }
  return { shown, more: [...more.values()] };
}
