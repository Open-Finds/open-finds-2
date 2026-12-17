import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FriendActivity } from '../lib/supabase';

const api = vi.hoisted(() => ({
  fetchFriends: vi.fn(), sendFriendRequest: vi.fn(), acceptFriendRequest: vi.fn(), declineFriendRequest: vi.fn(), removeFriend: vi.fn(),
  searchUsers: vi.fn(), fetchCollections: vi.fn(), fetchCollectionMembers: vi.fn(), createCollection: vi.fn(), removeCollectionMember: vi.fn(),
  fetchDiscoverFeed: vi.fn(), fetchActivitySharing: vi.fn(), saveActivitySharing: vi.fn(),
  fetchSavedVenues: vi.fn(), updateSavedVenue: vi.fn(), copyVenueToLibrary: vi.fn(), fetchFriendsRatings: vi.fn(), fetchSuggestedVenues: vi.fn(),
  createOuting: vi.fn(), insertSavedVenue: vi.fn(), deleteFriendPost: vi.fn(), reportFriendPost: vi.fn(),
  setPostLiked: vi.fn(), fetchPostComments: vi.fn(), addPostComment: vi.fn(), deletePostComment: vi.fn(), reportPostComment: vi.fn(), saveSeenTips: vi.fn(),
}));
const photos = vi.hoisted(() => ({ smallerPhoto: vi.fn(), uploadPostPhotos: vi.fn(), removePostPhotos: vi.fn(), postPhotoLinks: vi.fn() }));
vi.mock('../lib/postPhotos', () => ({ MAX_POST_PHOTOS: 8, ...photos }));
vi.mock('../lib/supabase', () => ({ ACTIVITY_PAGE: 30, POST_MAX: 1000, OUTING_TITLE_MAX: 80, OUTING_TIP_MAX: 140, OUTING_PLACES_MAX: 6, COMMENT_MAX: 300, ...api }));
const lookup = vi.hoisted(() => ({ searchGooglePlaces: vi.fn(), venuesForNames: vi.fn() }));
vi.mock('../lib/apiKeys', async (real) => ({ ...await real<object>(), searchGooglePlaces: lookup.searchGooglePlaces }));
vi.mock('../lib/knownVenues', async (real) => ({ ...await real<object>(), venuesForNames: lookup.venuesForNames }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'me' } } }) }));
import { FriendsPage } from './Friends';
import { ActivityNotice } from '../components/ActivityNotice';
import { ActivitySharing } from '../components/ActivitySharing';
import { resetActivitySharing } from '../lib/activitySharing';
import { resetCacheForTests } from '../lib/cache';

const friend = (over = {}) => ({ friendship_id: 'fs1', user_id: 'mia', display_name: 'Mia Chen', username: 'mia', status: 'accepted', direction: 'incoming', created_at: '2026-01-01', ...over });
const item = (over: Partial<FriendActivity> = {}): FriendActivity => ({
  item_id: 'i1', user_id: 'mia', display_name: 'Mia Chen', kind: 'visited', happened_at: new Date().toISOString(), dated: true, place_id: null,
  name: 'Harbour Noodle House', address: '1 Dixon St, Haymarket NSW 2000', type: 'food', lat: -33.8, lon: 151.2, tags: ['specialty:ramen'], photo_url: null, rating: 5, is_mine: false, body: null, event_date: null, is_own: false, ...over,
});
const open = (onPlan = vi.fn()) => { render(<><ActivityNotice userId="me" /><FriendsPage onPlan={onPlan} /></>); return onPlan; };

beforeEach(() => {
  localStorage.clear(); resetCacheForTests(); resetActivitySharing();
  [...Object.values(api), ...Object.values(photos), ...Object.values(lookup)].forEach((f) => f.mockReset());
  api.saveSeenTips.mockResolvedValue(undefined); photos.removePostPhotos.mockResolvedValue(undefined); photos.uploadPostPhotos.mockResolvedValue([]);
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
  expect(await screen.findByText(/Add friends to see where they go/)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('the switch, in Settings, stays as it was when the change can’t be saved', async () => {
  api.saveActivitySharing.mockRejectedValue(new Error('offline'));
  render(<ActivitySharing userId="me" />);
  const toggle = screen.getByRole('switch', { name: 'Show friends the places I save and visit' });
  await waitFor(() => expect(toggle).toBeEnabled());
  await userEvent.click(toggle);
  expect(await screen.findByText(/could not be saved/)).toBeInTheDocument();
  expect(toggle).toBeChecked();
});

it('hides a single place from friends', async () => {
  const mine = { id: 'v1', name: 'Tide Pool', visited: false, created_at: '2026-02-01T00:00:00Z', activity_hidden: false };
  api.fetchSavedVenues.mockResolvedValue([mine]);
  api.updateSavedVenue.mockResolvedValue({ ...mine, activity_hidden: true });
  render(<ActivitySharing userId="me" />);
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

it('keeps shared collections under Friends, not on the main page (founder, 17 Dec)', async () => {
  open();
  const friends = await screen.findByRole('button', { name: 'Friends' });
  expect(screen.queryByText(/Collab on a collection/)).toBeNull();
  // The bell is fixed in the top right corner: the row with Friends leaves it room.
  expect(friends.parentElement).toHaveClass('pr-14');
  await userEvent.click(friends);
  await userEvent.click(await screen.findByRole('tab', { name: 'Groups' }));
  expect(await screen.findByRole('heading', { name: 'Collab on a collection with friends' })).toBeInTheDocument();
});

const myPost = (over: Partial<FriendActivity> = {}) => item({ item_id: 'p1', kind: 'post', body: 'Get the ramen.', photos: [], like_count: 2, liked: false, comment_count: 1, ...over });

const saved = (over = {}) => ({ id: 'v1', name: 'Tide Pool', address: '1 King St, Newtown NSW 2042', type: 'bar', lat: -33.9, lon: 151.1, visited: true, rating: null, tags: [], photo_url: null, created_at: '2026-02-01', ...over });
const file = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

it('shares an outing: photos, places with a tip, and a name of its own when left empty (founder, 17 Dec)', async () => {
  api.fetchActivitySharing.mockResolvedValue(false);
  api.fetchSavedVenues.mockResolvedValue([saved({ id: 'v2', name: 'Not yet', visited: false }), saved()]);
  photos.smallerPhoto.mockImplementation(async (f: File) => { if (f.name === 'bad.jpg') throw new Error('That photo could not be opened. Try a different one.'); return new Blob(['x']); });
  photos.uploadPostPhotos.mockResolvedValue(['me/a.jpg']);
  URL.createObjectURL = vi.fn(() => `blob:${Math.random()}`); URL.revokeObjectURL = vi.fn();
  open();
  await userEvent.click(screen.getByRole('button', { name: /Share an outing/ }));
  const box = await screen.findByRole('dialog', { name: 'Share an outing' });
  const share = within(box).getByRole('button', { name: 'Share with friends' });
  expect(share).toBeDisabled();
  await userEvent.upload(within(box).getByLabelText('Add photos'), [file('a.jpg'), file('bad.jpg'), file('b.jpg')]);
  expect(await within(box).findByText(/could not be opened/)).toBeInTheDocument();
  expect(within(box).getAllByRole('img', { name: /^Your photo/ })).toHaveLength(2);
  await userEvent.click(within(box).getByRole('button', { name: 'Remove photo 2' }));
  // Visited places are offered first.
  const mine = within(await within(box).findByRole('list', { name: 'Your places' })).getAllByRole('button');
  expect(mine[0]).toHaveTextContent('Tide Pool');
  await userEvent.click(mine[0]);
  await userEvent.type(within(box).getByLabelText('A tip for Tide Pool'), 'Go at sunset');
  await userEvent.click(within(box).getByRole('button', { name: /Not yet/ }));
  api.createOuting.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  await userEvent.click(share);
  // The post failed: nothing typed is lost, its photos don't stay behind, and no place was touched.
  expect(await within(box).findByText(/Could not share/)).toBeInTheDocument();
  expect(photos.removePostPhotos).toHaveBeenCalledWith(['me/a.jpg']);
  expect(within(box).getByLabelText('A tip for Tide Pool')).toHaveValue('Go at sunset');
  expect(api.updateSavedVenue).not.toHaveBeenCalled();
  const loads = api.fetchDiscoverFeed.mock.calls.length;
  await userEvent.click(share);
  expect(await screen.findByText('Shared with your friends.')).toBeInTheDocument();
  const sent = api.createOuting.mock.lastCall![0];
  expect(sent).toMatchObject({ body: '', photos: ['me/a.jpg'], places: [{ name: 'Tide Pool', note: 'Go at sunset' }, { name: 'Not yet' }] });
  expect(sent.title).toMatch(/^\w+day in Newtown$/);
  // Only the place that wasn't visited yet changes; the sharing switch is left alone.
  expect(api.updateSavedVenue.mock.calls).toEqual([['v2', { visited: true }]]);
  expect(api.saveActivitySharing).not.toHaveBeenCalled();
  await waitFor(() => expect(api.fetchDiscoverFeed.mock.calls.length).toBeGreaterThan(loads));
});

it('tags a place I haven’t saved: places we know first, Google only when asked', async () => {
  api.fetchSavedVenues.mockResolvedValue([]);
  lookup.venuesForNames.mockResolvedValue([{ id: 'known', name: 'Salt Cafe', address: '2 Sea Rd, Bronte NSW 2024', suburb: 'Bronte', lat: -33.9, lon: 151.2, category: 'cafe', sure: true }]);
  lookup.searchGooglePlaces.mockResolvedValue([{ name: 'Salt Cafe Manly', address: '9 Wharf Rd, Manly NSW 2095', lat: -33.8, lon: 151.3, type: 'food' }]);
  api.insertSavedVenue.mockRejectedValueOnce(new Error('offline'));
  open();
  await userEvent.click(screen.getByRole('button', { name: /Share an outing/ }));
  await userEvent.type(await screen.findByLabelText('Search for a place'), 'salt cafe');
  expect(lookup.venuesForNames).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: /Look it up/ }));
  expect(await screen.findByRole('button', { name: /Bronte/ })).toBeInTheDocument();
  expect(lookup.searchGooglePlaces).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: /Look further/ }));
  await userEvent.click(await screen.findByRole('button', { name: /Salt Cafe Manly/ }));
  expect(screen.queryByRole('button', { name: /Look/ })).toBeNull();
  await userEvent.type(screen.getByLabelText(/What happened/), 'Coffee and a swim');
  await userEvent.click(screen.getByRole('button', { name: 'Share with friends' }));
  // Shared, and honest about the place that didn't reach my venues.
  expect(await screen.findByText(/Some places could not be added/)).toBeInTheDocument();
  expect(api.insertSavedVenue).toHaveBeenCalledWith(expect.objectContaining({ name: 'Salt Cafe Manly', visited: true, link: null }));
});

it('asks before leaving an outing that was started', async () => {
  api.fetchSavedVenues.mockResolvedValue([]);
  open();
  await userEvent.click(screen.getByRole('button', { name: /Share an outing/ }));
  await userEvent.type(await screen.findByLabelText(/What happened/), 'A long story');
  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  const ask = await screen.findByRole('dialog', { name: 'Leave without sharing?' });
  await userEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
  expect(screen.getByLabelText(/What happened/)).toHaveValue('A long story');
  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Leave' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

const stop = (name: string, over = {}) => ({ place_id: null, name, address: `${name} St, Newtown NSW 2042`, type: 'food' as const, lat: null, lon: null, tags: [], photo_url: null, note: null, is_mine: false, ...over });
const outing = (over: Partial<FriendActivity> = {}) => item({ item_id: 'o1', kind: 'post', name: 'Ramen', address: 'Ramen St, Newtown NSW 2042', title: 'Saturday in Newtown', body: 'We only meant to get dinner.', photos: [], like_count: 0, liked: false, comment_count: 0,
  stops: [stop('Ramen', { note: 'Get the spicy one' }), stop('Books'), stop('Bar', { is_mine: true })], ...over });

it('opens an outing, saves the places I don’t have, and plans all of them', async () => {
  // The visit that came with sharing it is not told twice.
  api.fetchDiscoverFeed.mockResolvedValue([outing(), item({ name: 'Books', address: 'Books St, Newtown NSW 2042' })]);
  api.copyVenueToLibrary.mockResolvedValueOnce({ venue: {}, existed: false }).mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ venue: {}, existed: false });
  const onPlan = open();
  await userEvent.click(await screen.findByRole('button', { name: 'Open Saturday in Newtown' }));
  expect(screen.queryByRole('button', { name: 'Plan it at Books' })).toBeNull();
  const page = await screen.findByRole('dialog', { name: 'Saturday in Newtown' });
  expect(within(page).getByText('Get the spicy one')).toBeInTheDocument();
  expect(within(page).getByRole('img', { name: 'Bar is in your venues' })).toBeInTheDocument();
  const save = within(page).getByRole('button', { name: 'Save the places in Saturday in Newtown' });
  expect(save).toHaveTextContent('Save 2 more');
  await userEvent.click(save);
  expect(await within(page).findByText(/Some places could not be saved/)).toBeInTheDocument();
  expect(within(page).getByRole('img', { name: 'Ramen is in your venues' })).toBeInTheDocument();
  await userEvent.click(save);
  expect(await within(page).findByText('In your venues')).toBeInTheDocument();
  expect(api.copyVenueToLibrary.mock.calls.map(([v]) => v.name)).toEqual(['Ramen', 'Books', 'Books']);
  await userEvent.click(within(page).getByRole('button', { name: 'Plan Saturday in Newtown' }));
  expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ name: 'Ramen' }), [expect.objectContaining({ name: 'Books' }), expect.objectContaining({ name: 'Bar' })]);
});

it('a place opened from an outing says which friend went, with their tip', async () => {
  api.fetchDiscoverFeed.mockResolvedValue([outing()]);
  open();
  await userEvent.click(within(await screen.findByRole('list', { name: 'Places in Saturday in Newtown' })).getByRole('button', { name: 'Ramen' }));
  const said = await screen.findByRole('region', { name: 'From your friends' });
  expect(said).toHaveTextContent('Mia Chen went here');
  expect(said).toHaveTextContent('Get the spicy one');
});

it('shows friends who have been out lately once there are two, never me', async () => {
  const old = new Date(Date.now() - 20 * 86_400_000).toISOString();
  api.fetchDiscoverFeed.mockResolvedValue([outing(), outing({ item_id: 'o2', title: 'Older one' }), outing({ item_id: 'o3', user_id: 'jo', display_name: 'Jo Lee', title: 'Beach day' }),
    outing({ item_id: 'o4', user_id: 'me', is_own: true, title: 'Mine' }), outing({ item_id: 'o5', user_id: 'sam', display_name: 'Sam', title: 'Long ago', happened_at: old })]);
  open();
  const strip = await screen.findByRole('list', { name: 'Friends out lately' });
  expect(within(strip).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Mia Chen: Saturday in Newtown', 'Jo Lee: Beach day']);
  await userEvent.click(within(strip).getByRole('button', { name: /^Jo Lee/ }));
  expect(await screen.findByRole('dialog', { name: 'Beach day' })).toBeInTheDocument();
});

it('shows a post’s own photos, and opens one', async () => {
  photos.postPhotoLinks.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(['https://x.example/1', 'https://x.example/2']);
  api.fetchDiscoverFeed.mockResolvedValue([myPost({ photos: ['mia/1.jpg', 'mia/2.jpg'] })]);
  open();
  await userEvent.click(await screen.findByRole('button', { name: /Photos didn't load/ }));
  await userEvent.click(await screen.findByRole('button', { name: /^Open photo 2 of 2/ }));
  expect(await screen.findByRole('img', { name: 'Photo 2 of 2 of Harbour Noodle House' })).toHaveAttribute('src', 'https://x.example/2');
});

it('likes a post, and takes it back when it can’t be saved', async () => {
  api.fetchDiscoverFeed.mockResolvedValue([myPost(), item({ item_id: 's', name: 'Just saved', kind: 'saved' })]);
  api.setPostLiked.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('offline'));
  open();
  // Only posts: not the places and plans that show by themselves.
  expect(await screen.findAllByRole('button', { name: /^Like the post/ })).toHaveLength(1);
  await userEvent.click(screen.getByRole('button', { name: /^Like the post/ }));
  expect(api.setPostLiked).toHaveBeenLastCalledWith('p1', true);
  const heart = await screen.findByRole('button', { name: 'Like the post about Harbour Noodle House, 3 likes' });
  expect(heart).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(heart);
  expect(await screen.findByText(/could not be saved/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^Like the post/ })).toHaveAccessibleName(/3 likes/);
});

it('reads, adds, deletes and reports comments', async () => {
  const comment = (over = {}) => ({ id: 'c1', user_id: 'mia', display_name: 'Mia Chen', body: 'Try the gyoza', created_at: new Date().toISOString(), is_own: false, can_delete: false, ...over });
  const mine = comment({ id: 'c2', user_id: 'me', body: 'Will do', is_own: true, can_delete: true });
  api.fetchDiscoverFeed.mockResolvedValue([myPost()]);
  api.fetchPostComments.mockResolvedValueOnce([comment()]).mockResolvedValue([comment(), mine]);
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'Comments on the post about Harbour Noodle House, 1' }));
  expect(await screen.findByText('Try the gyoza')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull();
  await userEvent.type(screen.getByLabelText('Add a comment'), 'Will do');
  api.addPostComment.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  await userEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(await screen.findByText(/Could not send/)).toBeInTheDocument();
  expect(screen.getByLabelText('Add a comment')).toHaveValue('Will do');
  await userEvent.click(screen.getByRole('button', { name: 'Send' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Delete your comment' }));
  await userEvent.click(screen.getByRole('button', { name: 'Delete comment' }));
  await waitFor(() => expect(api.deletePostComment).toHaveBeenCalledWith('c2'));
  await userEvent.click(await screen.findByRole('button', { name: "Report Mia Chen's comment" }));
  await userEvent.click(screen.getByRole('button', { name: 'Report comment' }));
  expect(api.reportPostComment).toHaveBeenCalledWith('c1');
  expect(await screen.findByText(/No comments yet/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(await screen.findByRole('button', { name: /^Comments on the post/ })).toHaveAccessibleName(/, 0$/);
});

it('the quokka points at Groups the first time Friends opens, then never again', async () => {
  open();
  const friends = await screen.findByRole('button', { name: 'Friends' });
  await userEvent.click(friends);
  expect(await screen.findByText(/Tap Groups\./)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Show me' }));
  expect(screen.getByRole('tab', { name: 'Groups' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByText(/Name your list, tap Create/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Got it' }));
  expect(screen.queryByText(/Name your list/)).toBeNull();
  expect(api.saveSeenTips).toHaveBeenCalledWith(['groups']);
  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  await userEvent.click(friends);
  expect(await screen.findByRole('tab', { name: 'Groups' })).toBeInTheDocument();
  expect(screen.queryByText(/Tap Groups\./)).toBeNull();
});

it('shows my own plan while friends can see it (founder, 17 Dec)', async () => {
  api.fetchDiscoverFeed.mockResolvedValue([item({ item_id: 'e', kind: 'event', name: 'Rooftop drinks', address: '', event_date: '2027-01-01', rating: null, is_own: true, user_id: 'me' })]);
  open();
  expect((await screen.findByText('Rooftop drinks')).closest('li')).toHaveTextContent('You made a plan');
});
