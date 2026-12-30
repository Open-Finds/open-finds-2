import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FriendActivity } from '../lib/supabase';

const api = vi.hoisted(() => ({
  fetchFriends: vi.fn(), sendFriendRequest: vi.fn(), acceptFriendRequest: vi.fn(), declineFriendRequest: vi.fn(), removeFriend: vi.fn(),
  searchUsers: vi.fn(), fetchCollections: vi.fn(), fetchCollectionMembers: vi.fn(), createCollection: vi.fn(), removeCollectionMember: vi.fn(),
  fetchDiscoverFeed: vi.fn(), fetchActivitySharing: vi.fn(), saveActivitySharing: vi.fn(),
  fetchSavedVenues: vi.fn(), updateSavedVenue: vi.fn(), copyVenueToLibrary: vi.fn(), fetchFriendsRatings: vi.fn(), fetchSuggestedVenues: vi.fn(),
  createMemory: vi.fn(), fetchMyMemories: vi.fn(), fetchMemory: vi.fn(), addMemoryPhotos: vi.fn(), addMemoryPlace: vi.fn(), removeMemoryItem: vi.fn(), setMemoryPeople: vi.fn(), updateMemory: vi.fn(), leaveMemory: vi.fn(), saveBio: vi.fn(),
  fetchFreeDays: vi.fn(), saveFreeDay: vi.fn(), removeFreeDay: vi.fn(), setFreeDayKeen: vi.fn(), createReview: vi.fn(),
  fetchFriendEvent: vi.fn(), askToJoin: vi.fn(), insertSavedVenue: vi.fn(), deleteFriendPost: vi.fn(), reportFriendPost: vi.fn(),
  setPostLiked: vi.fn(), fetchPostComments: vi.fn(), addPostComment: vi.fn(), editPostComment: vi.fn(), deletePostComment: vi.fn(), reportPostComment: vi.fn(),
  fetchAlbumPeople: vi.fn(async () => []), tagPhotoMate: vi.fn(), fetchAlbumPhotos: vi.fn(), describeAlbumPhotos: vi.fn(), moveAlbumPhoto: vi.fn(), setPhotoLiked: vi.fn(),
}));
const photos = vi.hoisted(() => ({ smallerPhoto: vi.fn(), readyMedia: vi.fn(), uploadPostPhotos: vi.fn(), removePostPhotos: vi.fn(), postPhotoLinks: vi.fn() }));
vi.mock('../lib/postPhotos', () => ({ PHOTOS_AT_ONCE: 20, isVideo: (name: string) => /\.mp4$/.test(name), ...photos }));
vi.mock('../lib/supabase', () => ({ ACTIVITY_PAGE: 30, POST_MAX: 1000, ALBUM_PLACES_MAX: 50, fetchAlbumRankings: async () => null, MEMORY_TITLE_MAX: 80, MEMORY_PLACES_MAX: 12, MEMORY_PHOTOS_MAX: 50, BIO_MAX: 160, FREE_NOTE_MAX: 100, REVIEW_PHOTOS_MAX: 8, COMMENT_MAX: 300, ...api }));
const lookup = vi.hoisted(() => ({ searchGooglePlaces: vi.fn(), venuesForNames: vi.fn() }));
vi.mock('../lib/apiKeys', async (real) => ({ ...await real<object>(), searchGooglePlaces: lookup.searchGooglePlaces }));
vi.mock('../lib/knownVenues', async (real) => ({ ...await real<object>(), venuesForNames: lookup.venuesForNames }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'me', user_metadata: { bio: 'Always up for noodles' } } }, displayName: 'Robin' }) }));
import { FriendsPage } from './Friends';
import { dayFromToday } from '../lib/freeDays';
import { ActivityNotice } from '../components/ActivityNotice';
import { ActivitySharing } from '../components/ActivitySharing';
import { resetActivitySharing } from '../lib/activitySharing';
import { resetCacheForTests } from '../lib/cache';

const friend = (over = {}) => ({ friendship_id: 'fs1', user_id: 'mia', display_name: 'Mia Chen', username: 'mia', status: 'accepted', direction: 'incoming', created_at: '2026-01-01', ...over });
const item = (over: Partial<FriendActivity> = {}): FriendActivity => ({
  item_id: 'i1', user_id: 'mia', display_name: 'Mia Chen', kind: 'visited', happened_at: new Date().toISOString(), dated: true, place_id: null,
  name: 'Harbour Noodle House', address: '1 Dixon St, Haymarket NSW 2000', type: 'food', lat: -33.8, lon: 151.2, tags: ['specialty:ramen'], photo_url: null, rating: 5, is_mine: false, body: null, event_date: null, is_own: false, ...over,
});
const go = { onPlanDay: vi.fn(), onNewPlan: vi.fn() };
const open = (onPlan = vi.fn(), friendsFirst = false) => { render(<><ActivityNotice userId="me" /><FriendsPage onPlan={onPlan} friendsFirst={friendsFirst} {...go} /></>); return onPlan; };
/** My albums: my own albums. */
const openMine = () => { open(); fireEvent.click(screen.getByRole('radio', { name: 'My albums' })); };

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  localStorage.clear(); resetCacheForTests(); resetActivitySharing();
  [...Object.values(api), ...Object.values(photos), ...Object.values(lookup)].forEach((f) => f.mockReset());
  photos.removePostPhotos.mockResolvedValue(undefined); photos.uploadPostPhotos.mockResolvedValue([]);
  Object.values(go).forEach((f) => f.mockReset()); api.fetchFreeDays.mockResolvedValue([]);
  api.fetchFriends.mockResolvedValue([friend()]);
  // As on a database without the albums page yet: everything still works.
  api.fetchAlbumPhotos.mockRejectedValue(new Error('no such function')); api.describeAlbumPhotos.mockRejectedValue(new Error('no such function'));
  api.fetchDiscoverFeed.mockResolvedValue([item()]); api.fetchMyMemories.mockResolvedValue([]); photos.postPhotoLinks.mockImplementation(async (names: string[]) => names.map((n) => `https://x.example/${n}`));
  api.fetchActivitySharing.mockResolvedValue(true);
  api.saveActivitySharing.mockResolvedValue(undefined);
  api.fetchCollections.mockResolvedValue([]); api.fetchFriendsRatings.mockResolvedValue([]); api.fetchSuggestedVenues.mockResolvedValue([]);
  api.fetchSavedVenues.mockResolvedValue([]);
});

it('shows friends’ visits first, and plans or saves from them', async () => {
  api.copyVenueToLibrary.mockResolvedValue({ venue: { id: 'mine' }, existed: false });
  const onPlan = open();
  expect(await screen.findByRole('heading', { name: 'What friends are up to' })).toBeInTheDocument();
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
  await userEvent.click(await screen.findByRole('button', { name: 'Add friends, 1 waiting for an answer' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Accept Jordan Lee' }));
  expect(api.acceptFriendRequest).toHaveBeenCalledWith('fs2');
  await userEvent.click(screen.getByRole('button', { name: 'More for Mia Chen' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Remove friend' }));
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

it('the friends page is only friends; shared collections stay on Saved (founder, 17 Dec)', async () => {
  openMine();
  const friends = await screen.findByRole('button', { name: 'Add friends' });
  // The bell is fixed in the top right corner: the row with Friends leaves it room.
  expect(friends.parentElement).toHaveClass('pr-14');
  await userEvent.click(friends);
  const page = await screen.findByRole('dialog', { name: 'Your friends' });
  expect(within(page).queryByRole('tab')).toBeNull();
  expect(api.fetchCollections).not.toHaveBeenCalled();
  await userEvent.click(within(page).getByRole('button', { name: 'Back' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

const myPost = (over: Partial<FriendActivity> = {}) => item({ item_id: 'p1', kind: 'post', body: 'Get the ramen.', photos: [], like_count: 2, liked: false, comment_count: 1, ...over });

const saved = (over = {}) => ({ id: 'v1', name: 'Tide Pool', address: '1 King St, Newtown NSW 2042', type: 'bar', lat: -33.9, lon: 151.1, visited: true, rating: null, tags: [], photo_url: null, created_at: '2026-02-01', ...over });
const file = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

const form = async () => {
  await userEvent.click(await screen.findByRole('button', { name: /^Save a memory/ }));
  return screen.findByRole('dialog', { name: 'New album' });
};

it('makes a memory: photos and videos, who was there, places, and a name of its own when left empty (founder, 17 Dec)', async () => {
  api.fetchSavedVenues.mockResolvedValue([saved({ id: 'v2', name: 'Not yet', visited: false }), saved()]);
  photos.readyMedia.mockImplementation(async (f: File) => { if (f.name === 'long.mp4') throw new Error('Videos can be up to 30 seconds. Trim it first, then add it.'); return new Blob(['x'], { type: f.type }); });
  photos.uploadPostPhotos.mockResolvedValue(['me/a.jpg', 'me/b.mp4']);
  URL.createObjectURL = vi.fn(() => `blob:${Math.random()}`); URL.revokeObjectURL = vi.fn();
  openMine();
  const box = await form();
  const save = within(box).getByRole('button', { name: 'Save album' });
  expect(save).toBeDisabled();
  await userEvent.upload(within(box).getByLabelText('Add photos and videos'), [file('a.jpg'), new File(['x'], 'long.mp4', { type: 'video/mp4' }), new File(['x'], 'b.mp4', { type: 'video/mp4' })]);
  expect(await within(box).findByText(/up to 30 seconds. Trim/)).toBeInTheDocument();
  expect(within(box).getByRole('button', { name: 'Remove photo 1' })).toBeInTheDocument();
  expect(within(box).getByRole('button', { name: 'Remove video 2' })).toBeInTheDocument();
  await userEvent.click(within(box).getByRole('button', { name: 'Add friends' }));
  await userEvent.click(within(box).getByRole('checkbox', { name: /Mia Chen/ }));
  await userEvent.click(within(box).getByRole('button', { name: 'Add a place' }));
  // Visited places are offered first.
  const mine = within(await within(box).findByRole('list', { name: 'Your places' })).getAllByRole('button');
  expect(mine[0]).toHaveTextContent('Tide Pool');
  await userEvent.click(mine[0]);
  await userEvent.click(within(box).getByRole('button', { name: /Not yet/ }));
  api.createMemory.mockRejectedValueOnce(new Error('offline')).mockResolvedValue('new');
  await userEvent.click(save);
  // It failed: nothing is lost, its photos don't stay behind, and no place was touched.
  expect(await within(box).findByText(/Could not save/)).toBeInTheDocument();
  expect(photos.removePostPhotos).toHaveBeenCalledWith(['me/a.jpg', 'me/b.mp4']);
  expect(api.updateSavedVenue).not.toHaveBeenCalled();
  api.fetchMyMemories.mockResolvedValue([outing({ item_id: 'new', is_own: true, user_id: 'me', title: 'Brand new' })]);
  await userEvent.click(save);
  // It opens on My albums.
  expect(await screen.findByRole('dialog', { name: 'Brand new' })).toBeInTheDocument();
  const sent = api.createMemory.mock.lastCall![0];
  expect(sent).toMatchObject({ body: '', photos: ['me/a.jpg', 'me/b.mp4'], people: ['mia'], shared: false, places: [{ name: 'Tide Pool' }, { name: 'Not yet' }] });
  expect(sent.title).toMatch(/^\w+day in Newtown$/);
  // Only the place that wasn't visited yet changes.
  expect(api.updateSavedVenue.mock.calls).toEqual([['v2', { visited: true }]]);
});

it('tags a place I haven’t saved: places we know first, Google only when asked', async () => {
  api.fetchSavedVenues.mockResolvedValue([]);
  lookup.venuesForNames.mockResolvedValue([{ id: 'known', name: 'Salt Cafe', address: '2 Sea Rd, Bronte NSW 2024', suburb: 'Bronte', lat: -33.9, lon: 151.2, category: 'cafe', sure: true }]);
  lookup.searchGooglePlaces.mockResolvedValue([{ name: 'Salt Cafe Manly', address: '9 Wharf Rd, Manly NSW 2095', lat: -33.8, lon: 151.3, type: 'food' }]);
  api.insertSavedVenue.mockRejectedValueOnce(new Error('offline')); api.createMemory.mockResolvedValue('new');
  openMine();
  const box = await form();
  await userEvent.click(within(box).getByRole('button', { name: 'Add a place' }));
  await userEvent.type(screen.getByLabelText('Search for a place'), 'salt cafe');
  expect(lookup.venuesForNames).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: /Look it up/ }));
  expect(await screen.findByRole('button', { name: /Bronte/ })).toBeInTheDocument();
  expect(lookup.searchGooglePlaces).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: /Look further/ }));
  await userEvent.click(await screen.findByRole('button', { name: /Salt Cafe Manly/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Save album' }));
  // Saved, and honest about the place that didn't reach my venues.
  expect(await screen.findByText(/Some places could not be added/)).toBeInTheDocument();
  expect(api.insertSavedVenue).toHaveBeenCalledWith(expect.objectContaining({ name: 'Salt Cafe Manly', visited: true, link: null }));
});

it('asks before leaving a memory that was started', async () => {
  openMine();
  await form();
  await userEvent.type(screen.getByLabelText(/Caption/), 'A long story');
  await userEvent.click(screen.getByRole('button', { name: 'Back' }));
  const ask = await screen.findByRole('dialog', { name: 'Leave without saving?' });
  await userEvent.click(within(ask).getByRole('button', { name: 'Keep editing' }));
  expect(screen.getByLabelText(/Caption/)).toHaveValue('A long story');
  await userEvent.click(screen.getByRole('button', { name: 'Back' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Leave' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

const shot = (id: string, over = {}) => ({ id, photo: `mia/${id}.jpg`, by: 'Mia Chen', can_remove: false, ...over });

it('adds to a memory a friend made: the new photos show even when it is too old for the list (founder, 17 Dec)', async () => {
  const theirs = outing({ is_member: true, shared: false, people: [{ id: 'me', name: 'Robin' }], album: [shot('a')], photos: ['mia/a.jpg'] });
  api.fetchMyMemories.mockResolvedValue([theirs]);
  photos.readyMedia.mockResolvedValue(new Blob(['x'])); photos.uploadPostPhotos.mockResolvedValue(['me/b.jpg']);
  api.fetchMemory.mockResolvedValue({ ...theirs, album: [shot('a'), shot('b', { photo: 'me/b.jpg', by: 'You', can_remove: true })], photos: ['mia/a.jpg', 'me/b.jpg'] });
  openMine();
  // From Save a memory, straight to one I have.
  const box = await form();
  await userEvent.click(await within(box).findByRole('button', { name: 'Saturday in Newtown' }));
  const page = await screen.findByRole('dialog', { name: 'Saturday in Newtown' });
  await userEvent.click(within(page).getByRole('button', { name: /^About this album. Private/ }));
  const about = (await screen.findByText('Mia Chen', { selector: 'strong' })).closest<HTMLElement>('[role=dialog]')!; expect(about).toHaveTextContent('Made by Mia Chen with you');
  await userEvent.click(within(about).getByRole('button', { name: 'Close' }));
  // Only its maker changes who is in it, its name, and who sees it.
  await userEvent.click(within(page).getByRole('button', { name: 'Album options' }));
  const options = await screen.findByRole('dialog', { name: 'Album options' });
  expect(within(options).getByText(/Mia Chen is the host/)).toBeInTheDocument(); expect(within(options).queryByRole('textbox')).toBeNull();
  await userEvent.click(within(options).getByRole('button', { name: 'Close' }));
  // Back from choosing photos the list loads again, without it: the page stays.
  api.fetchMyMemories.mockResolvedValue([]);
  document.dispatchEvent(new Event('visibilitychange'));
  await userEvent.click(within(page).getByRole('button', { name: /^All photos/ }));
  const all = await screen.findByRole('dialog', { name: 'All photos' });
  await userEvent.upload(within(all).getByLabelText('Add photos and videos to this album'), [file('b.jpg')]);
  await userEvent.click(await screen.findByRole('button', { name: 'Add it to the album' }));
  expect(await within(all).findByRole('button', { name: /^Open photo 2 of 2, added by you/ })).toBeInTheDocument();
  expect(api.addMemoryPhotos).toHaveBeenCalledWith('o1', ['me/b.jpg']);
  // Mine can come out again; Mia's can't.
  await userEvent.click(within(all).getByRole('button', { name: /^Open photo 1/ }));
  await userEvent.click(await screen.findByRole('button', { name: 'More for this photo' }));
  expect(screen.queryByRole('button', { name: 'Delete this photo' })).toBeNull(); await userEvent.click(screen.getByRole('button', { name: 'Close more for this photo' }));
  // No Next button: swipe, or the arrow keys; the small pictures show there are more (founder, 18 Dec).
  expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
  // Each photo has its own comments.
  await userEvent.click(screen.getByRole('button', { name: /^Comments, / }));
  expect(screen.getByRole('region', { name: 'Comments on this photo' })).toBeInTheDocument();
  expect(api.fetchPostComments).toHaveBeenLastCalledWith('o1', 'a');
  screen.getByRole('region', { name: /Swipe or use the arrow keys/ }).focus();
  await userEvent.keyboard('{ArrowRight}');
  expect(screen.getByText('2 of 2')).toBeInTheDocument();
  await waitFor(() => expect(api.fetchPostComments).toHaveBeenLastCalledWith('o1', 'b'));
  await userEvent.click(screen.getByRole('button', { name: 'More for this photo' })); await userEvent.click(await screen.findByRole('button', { name: 'Delete this photo' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Delete photo' }));
  await waitFor(() => expect(api.removeMemoryItem).toHaveBeenCalledWith('b'));
});

it('photos that can’t be added to a memory don’t stay behind, and it says why', async () => {
  api.fetchMyMemories.mockResolvedValue([outing({ is_own: true, user_id: 'me', album: [], people: [] })]);
  photos.readyMedia.mockResolvedValue(new Blob(['x'])); photos.uploadPostPhotos.mockResolvedValue(['me/b.jpg']);
  api.addMemoryPhotos.mockRejectedValue({ message: 'A memory holds up to 50 photos and videos.' });
  openMine();
  await userEvent.click(await screen.findByRole('button', { name: 'Open Saturday in Newtown' }));
  await userEvent.upload(await screen.findByLabelText('Add photos and videos to this album'), [file('b.jpg')]);
  await userEvent.click(await screen.findByRole('button', { name: 'Add it to the album' }));
  expect(await screen.findByText('A memory holds up to 50 photos and videos.')).toBeInTheDocument();
  expect(photos.removePostPhotos).toHaveBeenCalledWith(['me/b.jpg']);
});

it('its maker adds friends and shows it to everyone; a member can leave', async () => {
  const own = outing({ is_own: true, user_id: 'me', shared: false, album: [], people: [] });
  api.fetchMyMemories.mockResolvedValue([own]); api.fetchMemory.mockResolvedValue({ ...own, people: [{ id: 'mia', name: 'Mia Chen' }] });
  openMine();
  expect(screen.getByText('Always up for noodles')).toBeInTheDocument();
  expect(await screen.findByText('Only you')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Open Saturday in Newtown' }));
  const page = await screen.findByRole('dialog', { name: 'Saturday in Newtown' });
  // Everything its maker changes is in one small window (founder, 18 Dec).
  await userEvent.click(within(page).getByRole('button', { name: 'Album options' }));
  const edit = await screen.findByRole('dialog', { name: 'Album options' });
  await userEvent.click(within(edit).getByRole('button', { name: 'Mia Chen' }));
  expect(within(edit).getByRole('button', { name: 'Mia Chen' })).toHaveAttribute('aria-pressed', 'true');
  expect(api.setMemoryPeople).not.toHaveBeenCalled();
  await userEvent.click(within(edit).getByRole('switch', { name: 'Share with all your friends' }));
  expect(within(edit).getByText(/Check with them first/)).toBeInTheDocument();
  await userEvent.click(within(edit).getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(api.updateMemory).toHaveBeenCalledWith('o1', { title: 'Saturday in Newtown', body: 'We only meant to get dinner.', shared: true }));
  expect(api.setMemoryPeople).toHaveBeenCalledWith('o1', ['mia']);
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Album options' })).toBeNull());
});

it('leaving a memory takes it off my list, and my files with it', async () => {
  api.fetchMyMemories.mockResolvedValue([outing({ is_member: true })]); api.leaveMemory.mockResolvedValue(['me/b.jpg']);
  openMine();
  await userEvent.click(await screen.findByRole('button', { name: 'Open Saturday in Newtown' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Album options' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Leave album' }));
  expect(api.leaveMemory).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(photos.removePostPhotos).toHaveBeenCalledWith(['me/b.jpg']);
  expect(screen.queryByRole('button', { name: 'Open Saturday in Newtown' })).toBeNull();
});

it('opens a friend’s public event and asks to join; one that only shows its name stays closed (founder, 17 Dec)', async () => {
  api.fetchDiscoverFeed.mockResolvedValue([item({ item_id: 'e', kind: 'event', name: 'Rooftop drinks', address: '', event_date: '2099-01-01', rating: null, can_open: true }),
    item({ item_id: 'f', kind: 'event', name: 'Quiet dinner', address: '', event_date: '2099-01-01', rating: null })]);
  api.fetchFriendEvent.mockResolvedValue({ title: 'Rooftop drinks', date: '2099-01-01', host_name: 'Mia', start_time: '18:00', end_time: null, going: 2, asked: false, plan_id: null, stops: [{ name: 'Roof Bar', address: '1 King St, Newtown NSW 2042', time: null, day: 1 }] });
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'See Rooftop drinks' }));
  expect(screen.queryByRole('button', { name: 'See Quiet dinner' })).toBeNull();
  const page = await screen.findByRole('dialog', { name: 'Rooftop drinks' });
  expect(await within(page).findByText('Roof Bar')).toBeInTheDocument();
  expect(within(page).getByText('2 going')).toBeInTheDocument();
  api.askToJoin.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  await userEvent.click(within(page).getByRole('button', { name: 'Ask to join' }));
  expect(await within(page).findByText(/could not be sent/)).toBeInTheDocument();
  await userEvent.click(within(page).getByRole('button', { name: 'Ask to join' }));
  expect(await within(page).findByText(/You asked to join/)).toBeInTheDocument();
  expect(api.askToJoin).toHaveBeenLastCalledWith('e');
});

const stop = (name: string, over = {}) => ({ id: name, can_remove: false, place_id: null, name, address: `${name} St, Newtown NSW 2042`, type: 'food' as const, lat: null, lon: null, tags: [], photo_url: null, note: null, is_mine: false, ...over });
const outing = (over: Partial<FriendActivity> = {}) => item({ item_id: 'o1', kind: 'post', name: 'Ramen', address: 'Ramen St, Newtown NSW 2042', title: 'Saturday in Newtown', body: 'We only meant to get dinner.', photos: [], like_count: 0, liked: false, comment_count: 0,
  stops: [stop('Ramen', { note: 'Get the spicy one' }), stop('Books'), stop('Bar', { is_mine: true })], ...over });

it('opens a memory, saves the places I don’t have, and plans all of them', async () => {
  // The visit that came with sharing it is not told twice.
  api.fetchDiscoverFeed.mockResolvedValue([outing(), item({ name: 'Books', address: 'Books St, Newtown NSW 2042' })]);
  api.copyVenueToLibrary.mockResolvedValueOnce({ venue: {}, existed: false }).mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ venue: {}, existed: false });
  const onPlan = open();
  await userEvent.click(await screen.findByRole('button', { name: 'Open Saturday in Newtown' }));
  expect(screen.queryByRole('button', { name: 'Plan it at Books' })).toBeNull();
  const page = await screen.findByRole('dialog', { name: 'Saturday in Newtown' });
  await userEvent.click(within(page).getByRole('button', { name: 'Places, 3' })); const list = await screen.findByRole('dialog', { name: 'Places' });
  expect(within(list).getByText('Get the spicy one')).toBeInTheDocument();
  expect(within(list).getByRole('img', { name: 'in your venues' })).toBeInTheDocument();
  const save = within(list).getByRole('button', { name: 'Save the places in Saturday in Newtown' });
  expect(save).toHaveTextContent('Save 2 more');
  await userEvent.click(save);
  expect(await within(list).findByText(/Some places could not be saved/)).toBeInTheDocument();
  await userEvent.click(save);
  expect(await within(list).findByText('In your venues')).toBeInTheDocument();
  expect(api.copyVenueToLibrary.mock.calls.map(([v]) => v.name)).toEqual(['Ramen', 'Books', 'Books']);
  await userEvent.click(within(list).getByRole('button', { name: 'Plan Saturday in Newtown' }));
  expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ name: 'Ramen' }), [expect.objectContaining({ name: 'Books' }), expect.objectContaining({ name: 'Bar' })]);
});

it('a place opened from a memory says which friend went, with their tip', async () => {
  api.fetchDiscoverFeed.mockResolvedValue([outing()]);
  open();
  await userEvent.click(within(await screen.findByRole('list', { name: 'Places in Saturday in Newtown' })).getByRole('button', { name: 'Ramen' }));
  const said = await screen.findByRole('region', { name: 'From your friends' });
  expect(said).toHaveTextContent('Mia Chen went here');
  expect(said).toHaveTextContent('Get the spicy one');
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
  await userEvent.click(await screen.findByRole('button', { name: 'More for your comment' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Delete comment' }));
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'Delete this comment?' })).getByRole('button', { name: 'Delete comment' }));
  await waitFor(() => expect(api.deletePostComment).toHaveBeenCalledWith('c2'));
  await userEvent.click(await screen.findByRole('button', { name: "More for Mia Chen's comment" }));
  // Someone else's: no editing it.
  expect(screen.queryByRole('button', { name: 'Edit comment' })).toBeNull();
  await userEvent.click(await screen.findByRole('button', { name: 'Report comment' }));
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'Report this comment?' })).getByRole('button', { name: 'Report comment' }));
  expect(api.reportPostComment).toHaveBeenCalledWith('c1');
  expect(await screen.findByText(/No comments yet/)).toBeInTheDocument();
  // Opens and closes in place, not in a window.
  const comments = screen.getByRole('button', { name: /^Comments on the post/ });
  expect(comments).toHaveAccessibleName(/, 0$/);
  await userEvent.click(comments);
  expect(screen.queryByLabelText('Add a comment')).toBeNull();
});

it('shows my own plan while friends can see it (founder, 17 Dec)', async () => {
  api.fetchDiscoverFeed.mockResolvedValue([item({ item_id: 'e', kind: 'event', name: 'Rooftop drinks', address: '', event_date: '2099-01-01', rating: null, is_own: true, user_id: 'me' })]);
  open();
  expect((await screen.findByText('Rooftop drinks')).closest('li')).toHaveTextContent('You made a plan');
});

it('an album with several photos shows a collage, and opens with all of them (founder, 18 Dec)', async () => {
  const album = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, photo: `mia/${id}.jpg`, by: 'Mia Chen', can_remove: false }));
  const memory = outing({ album, photos: album.map((p) => p.photo), people: [{ id: 'me', name: 'Me' }] });
  api.fetchDiscoverFeed.mockResolvedValue([memory]); api.fetchMemory.mockResolvedValue(memory);
  open();
  // Three pictures, and how many more there are.
  expect(await screen.findByText('+2')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Open Saturday in Newtown' }));
  const page = await screen.findByRole('dialog', { name: 'Saturday in Newtown' });
  await userEvent.click(within(page).getByRole('button', { name: 'All photos, 5' }));
  expect(within(await screen.findByRole('dialog', { name: 'All photos' })).getAllByRole('button', { name: /^Open photo/ })).toHaveLength(5);
});

it('pressing and holding an album hides it from friends, or deletes it (founder, 18 Dec)', async () => {
  const own = outing({ is_own: true, user_id: 'me', shared: true, album: [{ id: 'a', photo: 'me/a.jpg', by: 'You', can_remove: true }], photos: ['me/a.jpg'], people: [] });
  api.fetchMyMemories.mockResolvedValue([own]);
  openMine();
  const tile = await screen.findByRole('button', { name: 'Open Saturday in Newtown' });
  // A phone's long press arrives as a context menu.
  fireEvent.contextMenu(tile);
  const menu = await screen.findByRole('dialog', { name: 'Saturday in Newtown' });
  expect(screen.queryByRole('dialog', { name: /Saturday in Newtown/, hidden: false })).toBe(menu);
  await userEvent.click(within(menu).getByRole('button', { name: 'Hide from friends' }));
  await waitFor(() => expect(api.updateMemory).toHaveBeenCalledWith('o1', { title: 'Saturday in Newtown', body: 'We only meant to get dinner.', shared: false }));
  expect(await screen.findByText('Only you')).toBeInTheDocument();
  fireEvent.contextMenu(screen.getByRole('button', { name: 'Open Saturday in Newtown' }));
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'Saturday in Newtown' })).getByRole('button', { name: 'Delete album' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Delete album' }));
  await waitFor(() => expect(api.deleteFriendPost).toHaveBeenCalledWith('o1'));
  expect(photos.removePostPhotos).toHaveBeenCalledWith(['me/a.jpg']);
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Open Saturday in Newtown' })).toBeNull());
});

it('every shared memory shows its photo first, then its name and caption under it (founder, 18 Dec)', async () => {
  api.fetchDiscoverFeed.mockResolvedValue([outing({ album: [{ id: 'a', photo: 'mia/a.jpg', by: 'Mia Chen', can_remove: false }], photos: ['mia/a.jpg'] })]);
  open();
  const card = await screen.findByRole('button', { name: 'Open Saturday in Newtown' });
  expect(card.querySelector('.photo-words')).toBeNull();
  expect(card).toHaveTextContent('Saturday in Newtown');
  expect(card.nextElementSibling?.textContent ?? '').not.toBe('');
  expect(screen.getByText('We only meant to get dinner.')).toBeInTheDocument();
});

const free = (over = {}) => ({ id: 'd1', user_id: 'mia', display_name: 'Mia Chen', day: dayFromToday(1), part: 'evening', note: 'Dumplings?', created_at: new Date().toISOString(), is_own: false, is_keen: false, keen_count: 0, keen: [], ...over });

it('says I am free on a day, and stays open when it could not be shared (founder, 25 Dec)', async () => {
  api.saveFreeDay.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  open();
  await userEvent.click(await screen.findByRole('button', { name: "I'm free" }));
  const box = await screen.findByRole('dialog', { name: 'When are you free?' });
  await userEvent.click(within(box).getByRole('button', { name: 'Tell my friends' }));
  expect(within(box).getByText('Pick a day first.')).toBeInTheDocument();
  expect(api.saveFreeDay).not.toHaveBeenCalled();
  await userEvent.click(within(box).getByRole('button', { name: 'Tomorrow' }));
  await userEvent.click(within(box).getByRole('button', { name: 'Evening' }));
  await userEvent.type(within(box).getByLabelText(/Say something/), 'Want to catch up?');
  await userEvent.click(within(box).getByRole('button', { name: 'Tell my friends' }));
  expect(await within(box).findByText(/could not be shared/)).toBeInTheDocument();
  await userEvent.click(within(box).getByRole('button', { name: 'Tell my friends' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(api.saveFreeDay).toHaveBeenLastCalledWith(dayFromToday(1), 'evening', 'Want to catch up?');
  expect(api.fetchFreeDays.mock.calls.length).toBeGreaterThan(1);
});

it('a friend who is free: say I am keen, taken back when it could not be saved, or plan that day', async () => {
  api.fetchFreeDays.mockResolvedValue([free()]);
  api.setFreeDayKeen.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  open();
  expect(await screen.findByText('Dumplings?')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Mia Chen is free tomorrow evening' }));
  const box = await screen.findByRole('dialog', { name: 'Mia is free' });
  const keen = within(box).getByRole('button', { name: /^I'm keen/ });
  await userEvent.click(keen);
  expect(await within(box).findByText(/could not be saved/)).toBeInTheDocument();
  expect(keen).toHaveAttribute('aria-pressed', 'false');
  await userEvent.click(keen);
  expect(api.setFreeDayKeen).toHaveBeenLastCalledWith('d1', true);
  await userEvent.click(within(box).getByRole('button', { name: /^Create plan/ }));
  expect(go.onPlanDay).toHaveBeenCalledWith(dayFromToday(1));
});

it('my own free day says who is keen, and closes its window when I take it back', async () => {
  api.fetchFreeDays.mockResolvedValue([free({ is_own: true, user_id: 'me', keen_count: 1, keen: [{ id: 'mia', name: 'Mia Chen' }] }), free({ id: 'old', day: dayFromToday(-1) })]);
  open();
  await userEvent.click(await screen.findByRole('button', { name: "You're free tomorrow evening" }));
  const box = await screen.findByRole('dialog', { name: "When you're free" });
  expect(within(box).getByText('Mia Chen')).toBeInTheDocument();
  await userEvent.click(within(box).getByRole('button', { name: /^Not free any more/ }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(api.removeFreeDay).toHaveBeenCalledWith('d1');
  // Yesterday is over.
  expect(screen.queryByRole('button', { name: /Mia Chen is free/ })).toBeNull();
});

it('shares a photo review; its photos do not stay behind when it fails', async () => {
  api.fetchSavedVenues.mockResolvedValue([saved()]);
  photos.smallerPhoto.mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' })); photos.uploadPostPhotos.mockResolvedValue(['me/a.jpg']);
  URL.createObjectURL = vi.fn(() => 'blob:1'); URL.revokeObjectURL = vi.fn();
  api.createReview.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'Photo review' }));
  const page = await screen.findByRole('dialog', { name: 'Photo review' });
  const share = within(page).getByRole('button', { name: 'Share with friends' });
  await userEvent.upload(within(page).getByLabelText('Add photos'), [file('a.jpg')]);
  await userEvent.click(share);
  expect(within(page).getByText('Pick the place first.')).toBeInTheDocument();
  await userEvent.click(within(await within(page).findByRole('list', { name: 'Your places' })).getByRole('button'));
  await userEvent.click(share);
  expect(within(page).getByText('Tap the stars to rate it.')).toBeInTheDocument();
  await userEvent.click(within(page).getByRole('radio', { name: '4 out of 5' }));
  await userEvent.click(share);
  expect(await within(page).findByText(/Could not share/)).toBeInTheDocument();
  expect(photos.removePostPhotos).toHaveBeenCalledWith(['me/a.jpg']);
  await userEvent.click(share);
  expect(await screen.findByText('Shared with your friends.')).toBeInTheDocument();
  expect(api.createReview).toHaveBeenLastCalledWith(expect.objectContaining({ rating: 4, photos: ['me/a.jpg'], place: expect.objectContaining({ name: 'Tide Pool' }) }));
});

it('an album from the feed is shown to friends; a private one opens on My albums', async () => {
  api.createMemory.mockResolvedValue('new');
  open();
  for (const isShared of [true, false]) {
    await userEvent.click(await screen.findByRole('button', { name: 'Album' }));
    const box = await screen.findByRole('dialog', { name: 'New album' });
    await userEvent.type(within(box).getByLabelText(/Caption/), 'Hi');
    if (!isShared) await userEvent.click(within(box).getByRole('switch', { name: 'Show to all my friends' }));
    await userEvent.click(within(box).getByRole('button', { name: 'Save album' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.createMemory).toHaveBeenLastCalledWith(expect.objectContaining({ shared: isShared }));
    expect(screen.getByRole('radio', { name: isShared ? 'Discover' : 'My albums' })).toBeChecked();
    if (!isShared) break;
    expect(await screen.findByText('Shared with your friends.')).toBeInTheDocument();
  }
});

it('the buttons over the feed show one kind; plans whose day has gone are left out', async () => {
  api.fetchFreeDays.mockResolvedValue([free()]);
  api.fetchDiscoverFeed.mockResolvedValue([outing({ item_id: 'r', name: 'Ramen', title: 'Ramen', rating: 4, body: 'Best broth', stops: [stop('Ramen')] }), outing({ rating: null }), item({ item_id: 's', name: 'Just saved', kind: 'saved' }),
    item({ item_id: 'e', kind: 'event', name: 'Rooftop drinks', event_date: '2099-01-01' }), item({ item_id: 'x', kind: 'event', name: 'Last year', event_date: '2020-01-01' })]);
  open();
  expect(await screen.findByRole('img', { name: 'Rated 4 out of 5' })).toBeInTheDocument();
  expect(screen.queryByText('Last year')).toBeNull();
  const shown = { 'Free days': 'Dumplings?', Reviews: 'Best broth', Albums: 'We only meant to get dinner.', Saves: 'Just saved', 'Open events': 'Rooftop drinks' };
  for (const [button, text] of Object.entries(shown)) {
    await userEvent.click(within(screen.getByRole('group', { name: 'What to show' })).getByRole('button', { name: button }));
    for (const other of Object.values(shown)) expect(!!screen.queryByText(other)).toBe(other === text);
  }
});

it('a button with little to show looks further back by itself, and stops', async () => {
  let n = 0;
  api.fetchDiscoverFeed.mockImplementation(async () => Array.from({ length: 30 }, () => item({ item_id: `i${n++}`, name: `Place ${n}`, address: `${n} St` })));
  open();
  await screen.findByRole('button', { name: 'Show more' });
  const before = api.fetchDiscoverFeed.mock.calls.length;
  await userEvent.click(screen.getByRole('button', { name: 'Reviews' }));
  expect(await screen.findByText(/No reviews yet/)).toBeInTheDocument();
  expect(api.fetchDiscoverFeed.mock.calls.length - before).toBe(5);
  await userEvent.click(screen.getByRole('button', { name: 'Show more' }));
  await waitFor(() => expect(api.fetchDiscoverFeed.mock.calls.length - before).toBe(6));
});

it('news that comes while reading further down waits for a tap, so the list does not jump', async () => {
  open();
  await screen.findByRole('button', { name: 'Harbour Noodle House' });
  api.fetchDiscoverFeed.mockResolvedValue([item({ item_id: 'n', name: 'Brand new' }), item()]);
  vi.stubGlobal('scrollY', 900); window.scrollTo = vi.fn() as never;
  window.dispatchEvent(new Event('online'));
  const news = await screen.findByRole('button', { name: 'New from friends' });
  expect(screen.queryByRole('button', { name: 'Brand new' })).toBeNull();
  await userEvent.click(news);
  expect(screen.getByRole('button', { name: 'Brand new' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'New from friends' })).toBeNull();
  vi.stubGlobal('scrollY', 0);
});

it('a friend request opens the list of friends', async () => {
  open(vi.fn(), true);
  expect(await screen.findByRole('dialog', { name: 'Your friends' })).toBeInTheDocument();
});
