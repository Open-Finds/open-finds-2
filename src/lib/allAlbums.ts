import { ACTIVITY_PAGE, fetchMyMemories, type FriendActivity } from './supabase';

/** Every album I made or am in, a page at a time. */
export async function allAlbums(): Promise<FriendActivity[]> {
  const all: FriendActivity[] = [];
  for (let page = 0; page < 20; page++) {
    const rows = await fetchMyMemories(all[all.length - 1]);
    all.push(...rows);
    if (rows.length < ACTIVITY_PAGE) break;
  }
  return all;
}
