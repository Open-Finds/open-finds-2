import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FriendActivity } from '../lib/supabase';

const api = vi.hoisted(() => ({
  fetchFriends: vi.fn(), sendFriendRequest: vi.fn(), acceptFriendRequest: vi.fn(), declineFriendRequest: vi.fn(), removeFriend: vi.fn(),
  searchUsers: vi.fn(), fetchCollections: vi.fn(), fetchCollectionMembers: vi.fn(), createCollection: vi.fn(), removeCollectionMember: vi.fn(),
  fetchDiscoverFeed: vi.fn(), fetchActivitySharing: vi.fn(), saveActivitySharing: vi.fn(),
  fetchSavedVenues: vi.fn(), updateSavedVenue: vi.fn(), copyVenueToLibrary: vi.fn(), fetchFriendsRatings: vi.fn(), fetchSuggestedVenues: vi.fn(),
  createFriendPost: vi.fn(), deleteFriendPost: vi.fn(), reportFriendPost: vi.fn(),
}));
vi.mock('../lib/supabase', () => ({ ACTIVITY_PAGE: 30, POST_MAX: 500, ...api }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'me' } } }) }));
import { FriendsPage } from './Friends';
import { ActivityNotice } from '../components/ActivityNotice';
import { resetActivitySharing } from '../lib/activitySharing';
import { resetCacheForTests } from '../lib/cache';

const friend = (over = {}) => ({ friendship_id: 'fs1', user_id: 'mia', display_name: 'Mia Chen', username: 'mia', status: 'accepted', direction: 'incoming', created_at: '2026-01-01', ...over });
const item = (over: Partial<FriendActivity> = {}): FriendActivity => ({
  item_id: 'i1', user_id: 'mia', display_name: 'Mia Chen', kind: 'visited', happened_at: new Date().toISOString(), dated: true, place_id: null,
  name: 'Harbour Noodle House', address: '1 Dixon St, Haymarket NSW 2000', type: 'food', lat: -33.8, lon: 151.2, tags: ['specialty:ramen'], photo_url: null, rating: 5, is_mine: false, body: null, event_date: null, is_own: false, ...over,
});
const open = (onPlan = vi.fn()) => { render(<><ActivityNotice userId="me" /><FriendsPage onPlan={onPlan} /></>); return onPlan; };

const openSharing = async () => {
  await userEvent.click(screen.getByRole('button', { name: /^Friends/ }));
  await userEvent.click(await screen.findByRole('tab', { name: 'Sharing' }));
};

beforeEach(() => {
  localStorage.clear(); resetCacheForTests(); resetActivitySharing();
  Object.values(api).forEach((f) => f.mockReset());
  api.fetchFriends.mockResolvedValue([friend()]);
  api.fetchDiscoverFeed.mockResolvedValue([item()]);
  api.fetchActivitySharing.mockResolvedValue(true);
  api.saveActivitySharing.mockResolvedValue(undefined);
  api.fetchCollections.mockResolvedValue([]); api.fetchFriendsRatings.mockResolvedValue([]); api.fetchSuggestedVenues.mockResolvedValue([]);
});

it('shows friends’ visits first, and plans or saves from them', async () => {
  api.copyVenueToLibrary.mockResolvedValue({ venue: { id: 'mine' }, existed: false });
  const onPlan = open();
  expect(await screen.findByRole('heading', { name: 'Discover' })).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Harbour Noodle House' })).toBeInTheDocument();
  expect(screen.getByText('Today')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Plan it at Harbour Noodle House' }));
  expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ name: 'Harbour Noodle House', link: null }));
  await userEvent.click(screen.getByRole('button', { name: 'Save Harbour Noodle House' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Save venue' }));
  expect(await screen.findByText('In your venues')).toBeInTheDocument();
});

it('an old visit says when it was saved, not when they went', async () => {
  api.fetchDiscoverFeed.mockResolvedValue([item({ happened_at: '2026-01-03T02:00:00Z', dated: false })]);
  open();
  expect(await screen.findByText(/^Saved 3 January/)).toBeInTheDocument();
});

it('tells someone with a friend once, before anything is shared, and can stay private', async () => {
  api.fetchActivitySharing.mockResolvedValue(null);
  open();
  const notice = await screen.findByRole('dialog', { name: 'Friends can now see your saves' });
  expect(api.saveActivitySharing).not.toHaveBeenCalled();
  await userEvent.click(within(notice).getByRole('button', { name: 'Keep mine private' }));
  expect(api.saveActivitySharing).toHaveBeenCalledWith('me', false);
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await userEvent.click(await screen.findByRole('button', { name: 'Change' }));
  expect(await screen.findByText(/^Private\. Friends see none/)).toBeInTheDocument();
  expect(screen.getByRole('switch', { name: 'Share my activity' })).not.toBeChecked();
});

it('closing the message shares; if that can’t be saved it says nothing is shared', async () => {
  api.fetchActivitySharing.mockResolvedValue(null);
  api.saveActivitySharing.mockRejectedValueOnce(new Error('offline'));
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'Close' }));
  expect(await screen.findByText(/Nothing is shared yet/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Share with friends' }));
  expect(api.saveActivitySharing).toHaveBeenLastCalledWith('me', true);
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

it('does not ask someone who has no friends yet', async () => {
  api.fetchActivitySharing.mockResolvedValue(null);
  api.fetchFriends.mockResolvedValue([friend({ status: 'pending' })]);
  api.fetchDiscoverFeed.mockResolvedValue([]);
  open();
  expect(await screen.findByText(/Add friends to see what they post/)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('the switch stays as it was when the change can’t be saved', async () => {
  api.saveActivitySharing.mockRejectedValue(new Error('offline'));
  open();
  await openSharing();
  const toggle = screen.getByRole('switch', { name: 'Share my activity' });
  await waitFor(() => expect(toggle).toBeEnabled());
  await userEvent.click(toggle);
  expect(await screen.findByText(/could not be saved/)).toBeInTheDocument();
  expect(toggle).toBeChecked();
});

it('hides a single place from friends', async () => {
  const mine = { id: 'v1', name: 'Tide Pool', visited: false, created_at: '2026-02-01T00:00:00Z', activity_hidden: false };
  api.fetchSavedVenues.mockResolvedValue([mine]);
  api.updateSavedVenue.mockResolvedValue({ ...mine, activity_hidden: true });
  open();
  await openSharing();
  await userEvent.click(await screen.findByRole('button', { name: 'See what friends see' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Hide Tide Pool' }));
  expect(api.updateSavedVenue).toHaveBeenCalledWith('v1', { activity_hidden: true });
  expect(await screen.findByRole('button', { name: 'Show Tide Pool' })).toBeInTheDocument();
});

it('loads the next page after the last one shown', async () => {
  const page = Array.from({ length: 30 }, (_, i) => item({ item_id: `i${i}`, name: `Place ${i}`, kind: 'visited' }));
  api.fetchDiscoverFeed.mockResolvedValueOnce(page).mockResolvedValue([item({ item_id: 'last', name: 'Last place' })]);
  resetCacheForTests();
  api.fetchFriends.mockReturnValue(new Promise(() => {}));
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'Show more' }));
  expect(api.fetchDiscoverFeed).toHaveBeenLastCalledWith(page[29]);
  expect(await screen.findByText('Last place')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
});

it('accepts a request, and asks before removing a friend', async () => {
  api.fetchFriends.mockResolvedValue([friend(), friend({ friendship_id: 'fs2', user_id: 'jo', display_name: 'Jordan Lee', status: 'pending' })]);
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'Friends, 1 waiting for an answer' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Accept Jordan Lee' }));
  expect(api.acceptFriendRequest).toHaveBeenCalledWith('fs2');
  await userEvent.click(screen.getByRole('button', { name: 'Remove Mia Chen' }));
  expect(api.removeFriend).not.toHaveBeenCalled();
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'Remove Mia Chen?' })).getByRole('button', { name: 'Remove friend' }));
  expect(api.removeFriend).toHaveBeenCalledWith('fs1');
});

it('shows posts, plans and a long run of saves; a plan is only its name and day (founder, 17 Dec)', async () => {
  const saves = Array.from({ length: 5 }, (_, i) => item({ item_id: `s${i}`, name: `Save ${i}`, kind: 'saved' }));
  api.fetchDiscoverFeed.mockResolvedValue([item({ item_id: 'p', kind: 'post', body: 'Get the ramen.' }),
    item({ item_id: 'e', kind: 'event', name: 'Rooftop drinks', address: '', event_date: '2099-12-31', rating: null }), ...saves]);
  open();
  expect(await screen.findByText('Get the ramen.')).toBeInTheDocument();
  const plan = screen.getByText('Rooftop drinks').closest('li')!;
  expect(within(plan).getByText('Day to be decided')).toBeInTheDocument();
  expect(within(plan).queryByRole('button')).toBeNull();
  expect(screen.getByText('saved 5 places')).toBeInTheDocument();
  expect(screen.queryByText('Save 4')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Show all 5' }));
  expect(screen.getByText('Save 4')).toBeInTheDocument();
});

it('posts about a saved place, visited ones first', async () => {
  const mine = (id: string, name: string, visited: boolean) => ({ id, name, address: '1 King St, Newtown NSW', visited, rating: visited ? 4 : null, created_at: '2026-02-01T00:00:00Z' });
  api.fetchSavedVenues.mockResolvedValue([mine('v1', 'Not yet', false), mine('v2', 'Tide Pool', true)]);
  api.createFriendPost.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  open();
  await userEvent.click(await screen.findByRole('button', { name: /^Post about/ }));
  const box = await screen.findByRole('dialog', { name: 'Post to friends' });
  const places = await within(box).findAllByRole('listitem');
  expect(places[0]).toHaveTextContent('Tide Pool');
  await userEvent.click(within(places[0]).getByRole('button'));
  expect(within(box).getByRole('button', { name: '4 out of 5' })).toHaveAttribute('aria-pressed', 'true');
  expect(within(box).getByRole('button', { name: 'Post' })).toBeDisabled();
  await userEvent.type(within(box).getByLabelText('What did you think?'), 'Go at sunset');
  await userEvent.click(within(box).getByRole('button', { name: 'Post' }));
  // Nothing typed is lost when it fails.
  expect(await within(box).findByRole('alert')).toHaveTextContent('Could not post');
  expect(within(box).getByLabelText('What did you think?')).toHaveValue('Go at sunset');
  const loads = api.fetchDiscoverFeed.mock.calls.length;
  await userEvent.click(within(box).getByRole('button', { name: 'Post' }));
  expect(api.createFriendPost).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'v2' }), 'Go at sunset', 4);
  expect(await screen.findByText('Posted.')).toBeInTheDocument();
  await waitFor(() => expect(api.fetchDiscoverFeed.mock.calls.length).toBeGreaterThan(loads));
});

it('deletes my own post, and reports a friend’s, after asking', async () => {
  api.fetchDiscoverFeed.mockResolvedValue([item({ item_id: 'mine', name: 'My Cafe', kind: 'post', body: 'a', is_own: true, user_id: 'me' }), item({ item_id: 'theirs', kind: 'post', body: 'b' })]);
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'Delete your post about My Cafe' }));
  expect(api.deleteFriendPost).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Delete post' }));
  await waitFor(() => expect(api.deleteFriendPost).toHaveBeenCalledWith('mine'));
  await userEvent.click(await screen.findByRole('button', { name: "Report Mia Chen's post about Harbour Noodle House" }));
  await userEvent.click(screen.getByRole('button', { name: 'Report post' }));
  expect(api.reportFriendPost).toHaveBeenCalledWith('theirs');
  expect(await screen.findByText(/We'll take a look/)).toBeInTheDocument();
  expect(screen.queryByText('b')).toBeNull();
});

it('says what a shared collection is for, and opens it from Discover (founder, 17 Dec)', async () => {
  open();
  await userEvent.click(await screen.findByRole('button', { name: /^Collab on a collection with friends/ }));
  expect(await screen.findByRole('tab', { name: 'Groups' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('heading', { name: 'Collab on a collection with friends' })).toBeInTheDocument();
});
