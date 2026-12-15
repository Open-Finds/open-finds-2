import { expect, it } from 'vitest';
import { activityDay, activityVenue, splitActivity } from './friendActivity';
import type { FriendActivity } from './supabase';

const now = new Date(2026, 11, 16, 1, 0);
it('names days the way people say them', () => {
  expect(activityDay(new Date(2026, 11, 16, 0, 5).toISOString(), now)).toBe('Today');
  expect(activityDay(new Date(2026, 11, 15, 23, 55).toISOString(), now)).toBe('Yesterday');
  expect(activityDay(new Date(2026, 11, 13).toISOString(), now)).toBe('3 days ago');
  expect(activityDay(new Date(2026, 9, 3).toISOString(), now)).toBe('3 October');
  expect(activityDay(new Date(2025, 9, 3).toISOString(), now)).toBe('3 October 2025');
});
it('gives cards to the newest ten of the last month only', () => {
  const at = (days: number) => ({ happened_at: new Date(now.getTime() - days * 86_400_000).toISOString() }) as FriendActivity;
  const { latest, older } = splitActivity([...Array.from({ length: 12 }, () => at(1)), at(60)], now.getTime());
  expect([latest.length, older.length]).toEqual([10, 3]);
});
it('never claims a friend’s place is their saved venue', () => {
  const venue = activityVenue({ item_id: 'x', place_id: null, name: 'A', address: 'B' } as FriendActivity);
  expect(venue).toMatchObject({ id: 'friend:x', link: null, personal_note: null });
});
