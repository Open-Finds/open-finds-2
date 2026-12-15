import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FriendActivity } from '../lib/supabase';

const api = vi.hoisted(() => ({
  fetchFriends: vi.fn(), sendFriendRequest: vi.fn(), acceptFriendRequest: vi.fn(), declineFriendRequest: vi.fn(), removeFriend: vi.fn(),
  searchUsers: vi.fn(), fetchCollections: vi.fn(), fetchCollectionMembers: vi.fn(), createCollection: vi.fn(), removeCollectionMember: vi.fn(),
  fetchFriendsActivity: vi.fn(), fetchActivitySharing: vi.fn(), saveActivitySharing: vi.fn(),
  fetchSavedVenues: vi.fn(), updateSavedVenue: vi.fn(), copyVenueToLibrary: vi.fn(), fetchFriendsRatings: vi.fn(), fetchSuggestedVenues: vi.fn(),
}));
vi.mock('../lib/supabase', () => ({ ACTIVITY_PAGE: 30, ...api }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'me' } } }) }));
import { FriendsPage } from './Friends';
import { ActivityNotice } from '../components/ActivityNotice';
import { resetActivitySharing } from '../lib/activitySharing';
import { resetCacheForTests } from '../lib/cache';

const friend = (over = {}) => ({ friendship_id: 'fs1', user_id: 'mia', display_name: 'Mia Chen', username: 'mia', status: 'accepted', direction: 'incoming', created_at: '2026-01-01', ...over });
const item = (over: Partial<FriendActivity> = {}): FriendActivity => ({
  item_id: 'i1', user_id: 'mia', display_name: 'Mia Chen', kind: 'visited', happened_at: new Date().toISOString(), dated: true, place_id: null,
  name: 'Harbour Noodle House', address: '1 Dixon St, Haymarket NSW 2000', type: 'food', lat: -33.8, lon: 151.2, tags: ['specialty:ramen'], photo_url: null, rating: 5, is_mine: false, ...over,
});
const open = (onPlan = vi.fn()) => { render(<><ActivityNotice userId="me" /><FriendsPage onPlan={onPlan} /></>); return onPlan; };

beforeEach(() => {
  localStorage.clear(); resetCacheForTests(); resetActivitySharing();
  Object.values(api).forEach((f) => f.mockReset());
  api.fetchFriends.mockResolvedValue([friend()]);
  api.fetchFriendsActivity.mockResolvedValue([item()]);
  api.fetchActivitySharing.mockResolvedValue(true);
  api.saveActivitySharing.mockResolvedValue(undefined);
  api.fetchCollections.mockResolvedValue([]); api.fetchFriendsRatings.mockResolvedValue([]); api.fetchSuggestedVenues.mockResolvedValue([]);
});

it('shows friends’ visits first, and plans or saves from them', async () => {
  api.copyVenueToLibrary.mockResolvedValue({ venue: { id: 'mine' }, existed: false });
  const onPlan = open();
  expect(await screen.findByRole('button', { name: 'Harbour Noodle House' })).toBeInTheDocument();
  expect(screen.getByText('Today')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Plan it at Harbour Noodle House' }));
  expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ name: 'Harbour Noodle House', link: null }));
  await userEvent.click(screen.getByRole('button', { name: 'Save Harbour Noodle House' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Save venue' }));
  expect(await screen.findByText('In your venues')).toBeInTheDocument();
});

it('an old visit says when it was saved, not when they went', async () => {
  api.fetchFriendsActivity.mockResolvedValue([item({ happened_at: '2026-01-03T02:00:00Z', dated: false })]);
  open();
  expect(await screen.findByText(/^Saved 3 January/)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Older saves and visits' })).toBeInTheDocument();
});

it('tells someone with a friend once, before anything is shared, and can stay private', async () => {
  api.fetchActivitySharing.mockResolvedValue(null);
  open();
  const notice = await screen.findByRole('dialog', { name: 'Friends can now see your saves' });
  expect(api.saveActivitySharing).not.toHaveBeenCalled();
  await userEvent.click(within(notice).getByRole('button', { name: 'Keep mine private' }));
  expect(api.saveActivitySharing).toHaveBeenCalledWith('me', false);
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(await screen.findByText('Private. Only you can see your saves and visits.')).toBeInTheDocument();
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
  api.fetchFriendsActivity.mockResolvedValue([]);
  open();
  expect(await screen.findByText(/Add friends to see the places/)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('the switch stays as it was when the change can’t be saved', async () => {
  api.saveActivitySharing.mockRejectedValue(new Error('offline'));
  open();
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
  await userEvent.click(await screen.findByRole('button', { name: 'See what friends see' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Hide Tide Pool' }));
  expect(api.updateSavedVenue).toHaveBeenCalledWith('v1', { activity_hidden: true });
  expect(await screen.findByRole('button', { name: 'Show Tide Pool' })).toBeInTheDocument();
});

it('loads the next page after the last one shown', async () => {
  const page = Array.from({ length: 30 }, (_, i) => item({ item_id: `i${i}`, name: `Place ${i}` }));
  api.fetchFriendsActivity.mockResolvedValueOnce(page).mockResolvedValue([item({ item_id: 'last', name: 'Last place' })]);
  resetCacheForTests();
  api.fetchFriends.mockReturnValue(new Promise(() => {}));
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'Show more' }));
  expect(api.fetchFriendsActivity).toHaveBeenLastCalledWith(page[29]);
  expect(await screen.findByText('Last place')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
});

it('accepts a request, and asks before removing a friend', async () => {
  api.fetchFriends.mockResolvedValue([friend(), friend({ friendship_id: 'fs2', user_id: 'jo', display_name: 'Jordan Lee', status: 'pending' })]);
  open();
  await userEvent.click(await screen.findByRole('tab', { name: /^Friends/ }));
  await userEvent.click(await screen.findByRole('button', { name: 'Accept Jordan Lee' }));
  expect(api.acceptFriendRequest).toHaveBeenCalledWith('fs2');
  await userEvent.click(screen.getByRole('button', { name: 'Remove Mia Chen' }));
  expect(api.removeFriend).not.toHaveBeenCalled();
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'Remove Mia Chen?' })).getByRole('button', { name: 'Remove friend' }));
  expect(api.removeFriend).toHaveBeenCalledWith('fs1');
});
