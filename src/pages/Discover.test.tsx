import { beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AlbumNews, FriendActivity } from '../lib/supabase';
import { resetActivitySharing } from '../lib/activitySharing';
import { resetCacheForTests } from '../lib/cache';
import { addDays } from '../lib/planDays';
import { localDate } from '../lib/planner';

const api = vi.hoisted(() => ({ fetchFriends: vi.fn(), fetchDiscoverFeed: vi.fn(), fetchAlbumNews: vi.fn(), fetchReadyPlans: vi.fn(), fetchSavedVenues: vi.fn(), fetchSuggestedVenues: vi.fn(), fetchFriendEvent: vi.fn(), fetchFriendEventPhotos: vi.fn(), fetchCollections: vi.fn(), copyVenueToLibrary: vi.fn(), deleteSavedVenue: vi.fn(),
  fetchMyMemories: vi.fn(), fetchMemory: vi.fn(), fetchAlbumPhotos: vi.fn(), fetchAlbumPeople: vi.fn(), fetchFeedItem: vi.fn(), fetchPostComments: vi.fn(), fetchAlbumRankings: vi.fn(), setAlbumLists: vi.fn(), fetchActivitySharing: vi.fn(), saveActivitySharing: vi.fn() }));
vi.mock('../lib/supabase', async (real) => ({ ...await real<object>(), ...api }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'me', user_metadata: {} } }, displayName: 'Robin' }) }));
import { DiscoverHead, FindHead } from '../components/DiscoverHead';
import { newestFromFriends } from '../lib/friendsNew';
import { DiscoverPage } from './Discover';

const item = (over: Partial<FriendActivity> = {}): FriendActivity => ({ item_id: 'i1', user_id: 'mia', display_name: 'Mia Chen', kind: 'visited', happened_at: new Date().toISOString(), dated: true, place_id: null,
  name: 'Harbour Noodle House', address: '1 Dixon St, Haymarket NSW 2000', type: 'food', lat: -33.8, lon: 151.2, tags: [], photo_url: null, rating: 4, is_mine: false, body: null, event_date: null, is_own: false, ...over } as FriendActivity);
const news = (over: Partial<AlbumNews> = {}): AlbumNews => ({ post_id: 'a1', kind: 'comment', at: new Date().toISOString(), user_id: 'mia', display_name: 'Mia Chen', title: 'Ramen run', maker_id: 'me', maker: 'Robin', made_at: '2026-12-01T00:00:00Z', is_member: false, said: 'Best broth yet', photo: null, photo_url: null, places: 3, tiers: true, best: [], ...over });
const does = { onSide: vi.fn(), onPlan: vi.fn(), onNewAlbum: vi.fn(), onPhotos: vi.fn(), onRank: vi.fn(), onEvent: vi.fn() };
const open = () => render(<DiscoverPage {...does} />);
const feed = () => screen.findByRole('list', { name: 'Your friends' });

beforeEach(() => {
  localStorage.clear(); resetCacheForTests(); resetActivitySharing(); Object.values(api).forEach((f) => f.mockReset().mockResolvedValue([])); Object.values(does).forEach((f) => f.mockReset());
  api.fetchFriends.mockResolvedValue([{ friendship_id: 'f1', user_id: 'mia', display_name: 'Mia Chen', username: 'mia', status: 'accepted', direction: 'incoming', created_at: '2026-01-01' }]);
  api.fetchFriendEventPhotos.mockResolvedValue({}); api.fetchActivitySharing.mockResolvedValue(true);
});

it('says For you and Friends at the top, with a dot only while something from a friend is unseen (founder, 27 Dec)', async () => {
  api.fetchDiscoverFeed.mockResolvedValue([item()]);
  const onSide = vi.fn(), first = render(<FindHead onSide={onSide} />);
  const friends = await screen.findByRole('tab', { name: 'Friends, something new' });
  expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['For you', 'Friends, something new']);
  await userEvent.click(friends); expect(onSide).toHaveBeenCalledWith('friends');
  first.unmount();
  const page = open(); await feed(); page.unmount();
  render(<FindHead onSide={onSide} />);
  expect(await screen.findByRole('tab', { name: 'Friends' })).toBeInTheDocument();
  await waitFor(() => expect(api.fetchDiscoverFeed).toHaveBeenCalledTimes(3));
  expect(screen.getByRole('tab', { name: 'Friends' })).toBeInTheDocument();
});

it('nothing of my own, and nothing they only saved, puts a dot there', () => {
  expect(newestFromFriends([item({ is_own: true, kind: 'event', can_open: true }), item({ kind: 'saved' })], [])).toBe(0);
  expect(newestFromFriends([], [], [{ status: 'pending', direction: 'incoming', created_at: '2026-12-01T00:00:00Z' }])).toBe(Date.parse('2026-12-01T00:00:00Z'));
});

it('the arrow keys move between the sides', async () => {
  const onSide = vi.fn(); render(<DiscoverHead side="find" onSide={onSide} />);
  await userEvent.tab(); await userEvent.keyboard('{ArrowRight}');
  expect(onSide).toHaveBeenCalledWith('friends');
  cleanup(); render(<DiscoverHead side="friends" onSide={onSide} />);
  expect(screen.getByRole('tab', { name: 'Friends' })).toHaveFocus();
});

it('shows visits, albums, events and comments, and never what mates saved (founder, 26 Dec)', async () => {
  api.fetchDiscoverFeed.mockResolvedValue([item(), item({ item_id: 'i2', name: 'Quiet Bar', kind: 'saved' }), item({ item_id: 'a2', kind: 'post', name: 'x', title: 'Bondi day', rating: null, stops: [], album: [] }), item({ item_id: 'e1', kind: 'event', name: 'Rooftop drinks', address: '', event_date: '2099-01-01', can_open: true })]);
  api.fetchAlbumNews.mockResolvedValue([news()]);
  open();
  const list = within(await feed());
  await waitFor(() => expect(list.getAllByRole('listitem').length).toBeGreaterThan(3));
  expect(await feed()).toHaveTextContent('Mia went to Harbour Noodle House');
  expect(list.getByRole('button', { name: /^Open Bondi day/ })).toBeInTheDocument();
  expect(list.getByRole('button', { name: /^Rooftop drinks.*ask to join/ })).toBeInTheDocument();
  expect(await feed()).toHaveTextContent('commented on your album');
  expect(screen.queryByText('Quiet Bar')).toBeNull();
  expect(screen.getByText("You're all caught up")).toBeInTheDocument();
});

it('an old visit says a while ago, not a day we don’t know', async () => {
  api.fetchDiscoverFeed.mockResolvedValue([item({ dated: false, happened_at: '2026-01-03T02:00:00Z' })]);
  open(); await waitFor(async () => expect(await feed()).toHaveTextContent('Mia has been to Harbour Noodle HouseA while ago'));
});

it('works on a database that has no album news yet', async () => {
  api.fetchAlbumNews.mockRejectedValue(new Error('no such function')); api.fetchReadyPlans.mockRejectedValue(new Error('no such function')); api.fetchDiscoverFeed.mockResolvedValue([item()]);
  open();
  expect(await feed()).toHaveTextContent('went to Harbour Noodle House');
});

it('nothing yet says so, and with no friends there is one way to add one and no share bar', async () => {
  const { unmount } = open();
  expect(await screen.findByText('Nothing from your friends yet')).toBeInTheDocument();
  unmount(); resetCacheForTests(); localStorage.clear(); api.fetchFriends.mockResolvedValue([]);
  open();
  expect(await screen.findByRole('heading', { name: 'See where your friends go' })).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Add friends' })).toHaveLength(1);
  expect(screen.queryByRole('button', { name: /Been somewhere good/ })).toBeNull();
});

it('the day after a plan, the bar starts its album in one tap, or is waved away', async () => {
  const plan = { plan_id: 'p1', title: 'Newtown bar crawl', day: addDays(localDate(), -1), places: 3, people: ['mia'] };
  api.fetchReadyPlans.mockResolvedValue([plan]);
  open();
  const bar = await screen.findByRole('button', { name: /How was Newtown bar crawl\?/ });
  expect(bar).toHaveTextContent('Yesterday, with Mia');
  await userEvent.click(bar); expect(does.onNewAlbum).toHaveBeenCalledWith(plan);
  await userEvent.click(screen.getByRole('button', { name: 'No album for Newtown bar crawl' }));
  expect(screen.getByRole('button', { name: /Been somewhere good\?/ })).toBeInTheDocument();
});

it('the bar offers four things; an open event goes straight to the planner when friends can see me', async () => {
  open();
  await userEvent.click(await screen.findByRole('button', { name: /Been somewhere good\?/ }));
  const win = within(await screen.findByRole('dialog', { name: 'Share with your friends' }));
  for (const name of [/^I went somewhere/, /^Add photos/, /^Rank places/]) expect(win.getByRole('button', { name })).toBeInTheDocument();
  await waitFor(() => expect(api.fetchActivitySharing).toHaveBeenCalled()); await Promise.resolve();
  await userEvent.click(win.getByRole('button', { name: /^Open an event/ }));
  expect(does.onEvent).toHaveBeenCalledOnce();
});

it('asks before sharing is turned on for an open event, and does nothing on Not now', async () => {
  api.fetchActivitySharing.mockResolvedValue(false); api.saveActivitySharing.mockResolvedValue(undefined);
  open();
  await userEvent.click(await screen.findByRole('button', { name: /Been somewhere good\?/ }));
  await userEvent.click(await screen.findByRole('button', { name: /^Open an event/ }));
  await userEvent.click(await screen.findByRole('button', { name: 'Not now' }));
  expect(api.saveActivitySharing).not.toHaveBeenCalled(); expect(does.onEvent).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: /^Open an event/ }));
  await userEvent.click(await screen.findByRole('button', { name: 'Turn on and carry on' }));
  await waitFor(() => expect(does.onEvent).toHaveBeenCalledOnce());
  expect(api.saveActivitySharing).toHaveBeenCalled();
});

it('ranking turns the lists on in my own album, and says why it can’t in someone else’s', async () => {
  const mine = item({ item_id: 'a1', kind: 'post', title: 'Ramen run', is_own: true, stops: [], album: [] }), theirs = item({ item_id: 'a2', kind: 'post', title: 'Bondi day', is_member: true, stops: [], album: [] });
  api.fetchMyMemories.mockResolvedValue([mine, theirs]); api.fetchAlbumRankings.mockResolvedValue({ tiers: false, numbers: false, lists: [] }); api.setAlbumLists.mockResolvedValue(undefined);
  open();
  await userEvent.click(await screen.findByRole('button', { name: /Been somewhere good\?/ }));
  await userEvent.click(await screen.findByRole('button', { name: /^Rank places/ }));
  await userEvent.click(await screen.findByRole('button', { name: 'Rank Bondi day' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Mia Chen has not turned on rankings');
  await userEvent.click(screen.getByRole('button', { name: 'Rank Ramen run' }));
  await waitFor(() => expect(does.onRank).toHaveBeenCalledWith('a1'));
  expect(api.setAlbumLists).toHaveBeenCalledWith('a1', true, true);
});

it('a ranking opens its album on the ranking, even one further back than the feed goes, and a lost one says so', async () => {
  const album = item({ item_id: 'a1', kind: 'post', title: 'Ramen run', rating: null, stops: [{ id: 's1', name: 'Ramen Lane', address: '1 King St', type: 'food', lat: null, lon: null, tags: [], photo_url: null, note: null, is_mine: false, can_remove: false, place_id: null }], album: [] } as Partial<FriendActivity>);
  api.fetchAlbumNews.mockResolvedValue([news({ kind: 'ranking', maker_id: 'mia', maker: 'Mia Chen', best: [{ name: 'Ramen Lane', tier: 'S', photo: null, photo_url: null }] })]);
  api.fetchFeedItem.mockRejectedValueOnce(new Error('gone')).mockResolvedValue(album); api.fetchAlbumRankings.mockResolvedValue({ tiers: true, numbers: false, lists: [{ id: 'mia', list: [{ id: 's1', tier: 'S' }] }] });
  open();
  const tile = await screen.findByRole('button', { name: /^Ramen run\. Open/ });
  await userEvent.click(tile); expect(await screen.findByText(/could not be opened/)).toBeInTheDocument();
  await userEvent.click(tile);
  expect(await screen.findByRole('dialog', { name: 'Ranking' })).toBeInTheDocument();
});
