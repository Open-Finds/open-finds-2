import { expect, it } from 'vitest';
import { activityDay, activityVenue, groupFeed, outingName } from './friendActivity';
import type { FriendActivity } from './supabase';

const now = new Date(2026, 11, 16, 1, 0);
it('names days the way people say them', () => {
  expect(activityDay(new Date(2026, 11, 16, 0, 5).toISOString(), now)).toBe('Today');
  expect(activityDay(new Date(2026, 11, 15, 23, 55).toISOString(), now)).toBe('Yesterday');
  expect(activityDay(new Date(2026, 11, 13).toISOString(), now)).toBe('3 days ago');
  expect(activityDay(new Date(2026, 9, 3).toISOString(), now)).toBe('3 October');
  expect(activityDay(new Date(2025, 9, 3).toISOString(), now)).toBe('3 October 2025');
});
it('groups only a long run of one friend’s saves within a week', () => {
  const at = (kind: string, user_id: string, hour: number) => ({ kind, user_id, happened_at: new Date(2026, 11, 16, hour).toISOString() }) as FriendActivity;
  const feed = [at('saved', 'a', 9), at('saved', 'a', 8), at('saved', 'a', 7), at('post', 'a', 6), at('saved', 'b', 5), at('saved', 'b', 4), at('saved', 'a', -20)];
  expect(groupFeed(feed).map((g) => g.length)).toEqual([3, 1, 1, 1, 1]);
  const days = [16, 13, 10, 8].map((d) => ({ kind: 'saved', user_id: 'a', happened_at: new Date(2026, 11, d).toISOString() }) as FriendActivity);
  expect(groupFeed(days).map((g) => g.length)).toEqual([3, 1]);
});
it('names an outing after its day and suburb', () => {
  expect(outingName({ address: '1 King St, Newtown NSW 2042' }, now)).toBe('Wednesday in Newtown');
  expect(outingName({ address: '1 King St' }, now)).toBe('Wednesday out');
  expect(outingName(undefined, now)).toBe('Wednesday out');
});
it('never claims a friend’s place is their saved venue', () => {
  const venue = activityVenue({ item_id: 'x', place_id: null, name: 'A', address: 'B' } as FriendActivity);
  expect(venue).toMatchObject({ id: 'friend:x', link: null, personal_note: null });
});
