import { expect, it } from 'vitest';
import { newestFromFriends } from './friendsNew';
import { matesNews } from './matesNews';
import type { AlbumNews, FriendActivity } from './supabase';

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const item = (over: Partial<FriendActivity>): FriendActivity => ({ item_id: 'i1', user_id: 'mia', display_name: 'Mia Chen', kind: 'visited', happened_at: ago(1), dated: true, place_id: null, name: 'Noodle House', address: '1 Dixon St, Haymarket NSW 2000', type: 'food', lat: null, lon: null, tags: [], photo_url: null, rating: null, is_mine: false, body: null, event_date: null, is_own: false, ...over } as FriendActivity);
const news = (over: Partial<AlbumNews> = {}): AlbumNews => ({ post_id: 'a1', kind: 'ranking', at: ago(2), user_id: 'jo', display_name: 'Jo Park', title: 'Ramen run', maker_id: 'mia', maker: 'Mia Chen', made_at: ago(9), is_member: false, said: null, photo: null, photo_url: null, places: 3, tiers: true, best: [], ...over });

it('never shows what mates saved, my own albums, or events that are over', () => {
  expect(matesNews([item({ kind: 'saved' }), item({ item_id: 'i3', name: 'C', kind: 'post', title: 'Mine', is_own: true }), item({ item_id: 'i4', name: 'D', kind: 'event', event_date: '2020-01-01', can_open: true })], [], false)).toEqual([]);
});

it('an old visit with no day is still there, one card for each person, however long ago (founder, 28 Dec 2026)', () => {
  const cards = matesNews([item({}), item({ item_id: 'i2', name: 'B', dated: false, happened_at: ago(2) }), item({ item_id: 'i3', name: 'C', dated: false, happened_at: ago(400) })], [], false);
  expect(cards.map((c) => c.kind === 'visits' && [!!c.undated, c.items.map((i) => i.name)])).toEqual([[false, ['Noodle House']], [true, ['B', 'C']]]);
});

it('an old visit with no day never lights the dot on Friends', () => {
  expect(newestFromFriends([item({ dated: false })], [])).toBe(0);
  expect(newestFromFriends([item({})], [])).toBeGreaterThan(0);
});

it('one card for a mate’s visits within a week, and another for older ones', () => {
  const cards = matesNews([item({}), item({ item_id: 'i2', name: 'B', happened_at: ago(3) }), item({ item_id: 'i3', name: 'C', user_id: 'jo', happened_at: ago(3) }), item({ item_id: 'i4', name: 'D', happened_at: ago(12) })], [], false);
  expect(cards.map((c) => c.kind === 'visits' && c.items.map((i) => i.name))).toEqual([['Noodle House', 'B'], ['C'], ['D']]);
});

it('puts rankings and comments in by time, and keeps ones older than the last loaded page for later', () => {
  const items = [item({}), item({ item_id: 'a9', kind: 'post', title: 'Bondi', name: 'Bondi', stops: [], happened_at: ago(5) })], old = news({ kind: 'comment', at: ago(8), said: 'Yum' });
  expect(matesNews(items, [news(), old], false).map((c) => c.kind)).toEqual(['visits', 'ranking', 'album', 'comment']);
  expect(matesNews(items, [news(), old], true).map((c) => c.kind)).toEqual(['visits', 'ranking', 'album']);
});
