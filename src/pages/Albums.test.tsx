import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AlbumPhoto, FriendActivity } from '../lib/supabase';

const api = vi.hoisted(() => Object.fromEntries(['fetchFriends', 'fetchDiscoverFeed', 'fetchMyMemories', 'fetchMemory', 'fetchAlbumPhotos', 'fetchAlbumFacts', 'fetchReadyPlans', 'setAlbumPlan', 'describeAlbumPhotos', 'moveAlbumPhoto', 'tagAlbumPhoto', 'setAlbumOrder', 'fetchAlbumRanking', 'setAlbumRanking', 'changeMemoryPlace', 'editPostComment',
  'setPhotoLiked', 'createMemory', 'addMemoryPhotos', 'addMemoryPlace', 'removeMemoryItem', 'setMemoryPeople', 'updateMemory', 'leaveMemory', 'deleteFriendPost', 'reportFriendPost', 'setPostLiked', 'fetchPostComments', 'addPostComment',
  'copyVenueToLibrary', 'fetchSavedVenues', 'insertSavedVenue', 'updateSavedVenue', 'fetchFriendsRatings', 'fetchSuggestedVenues', 'fetchCollections', 'fetchActivitySharing'].map((n) => [n, vi.fn()])));
const photos = vi.hoisted(() => ({ readyMedia: vi.fn(), smallerPhoto: vi.fn(), uploadPostPhotos: vi.fn(), removePostPhotos: vi.fn(), postPhotoLinks: vi.fn() }));
const share = vi.hoisted(() => ({ sharePhoto: vi.fn(), sharePicture: vi.fn(), drawRecap: vi.fn() }));
vi.mock('../lib/postPhotos', () => ({ PHOTOS_AT_ONCE: 20, isVideo: (name: string) => /\.mp4$/.test(name), ...photos }));
vi.mock('../lib/sharePicture', () => ({ sharePhoto: share.sharePhoto, sharePicture: share.sharePicture }));
vi.mock('../lib/recapPicture', () => ({ drawRecap: share.drawRecap }));
vi.mock('../lib/photoTime', () => ({ takenAt: async () => '2026-12-20T08:10:00.000Z' }));
vi.mock('../lib/supabase', () => ({ ACTIVITY_PAGE: 30, ALBUM_PHOTOS_PAGE: 200, POST_MAX: 1000, MEMORY_TITLE_MAX: 80, MEMORY_PLACES_MAX: 12, ALBUM_PLACES_MAX: 50, MEMORY_PHOTOS_MAX: 50, COMMENT_MAX: 300, ...api }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'me', user_metadata: {} } }, displayName: 'Robin' }) }));
import { AlbumsPage } from './Albums';
import { resetCacheForTests, writeCached } from '../lib/cache';

const stop = (id: string, name: string, is_mine = false) => ({ id, can_remove: true, place_id: null, name, address: '1 King St, Newtown NSW 2042', type: 'food' as const, lat: null, lon: null, tags: [], photo_url: null, note: null, is_mine });
const album = (over: Partial<FriendActivity> = {}): FriendActivity => ({
  item_id: 'o1', user_id: 'mia', display_name: 'Mia Chen', kind: 'post', happened_at: '2026-12-21T09:00:00Z', dated: true, place_id: null, name: 'x', address: '', type: 'food', lat: null, lon: null, tags: [], photo_url: null, rating: null,
  is_mine: false, body: null, event_date: null, is_own: false, is_member: true, title: 'Late night Newtown', shared: false, people: [{ id: 'me', name: 'Robin' }], stops: [stop('s1', 'Ramen Lane'), stop('s2', 'The Back Room', true)],
  photos: ['mia/a.jpg', 'me/b.jpg'], album: [{ id: 'a', photo: 'mia/a.jpg', by: 'Mia Chen', can_remove: false }, { id: 'b', photo: 'me/b.jpg', by: 'You', can_remove: true }], ...over });
const photo = (id: string, over: Partial<AlbumPhoto> = {}): AlbumPhoto => ({ id, post_id: 'o1', title: 'Late night Newtown', photo: id === 'a' ? 'mia/a.jpg' : `me/${id}.jpg`, user_id: id === 'a' ? 'mia' : 'me', by_name: id === 'a' ? 'Mia Chen' : 'Robin', is_own: id !== 'a',
  taken_at: '2026-12-20T08:10:00Z', added_at: '2026-12-21T00:00:00Z', place_id: null, place_name: null, place_address: null, likes: 0, liked: false, comments: 0, said_by: null, said: null, can_remove: id !== 'a', shared: false, maker: 'Mia Chen', ...over });
const open = () => { const onPlan = vi.fn(); render(<AlbumsPage onPlan={onPlan} />); return onPlan; };
/** One of the album's own pages: Photos, Places, Comments or The ranking. */
const go = async (page: HTMLElement, tile: RegExp, name: string) => { await userEvent.click(await within(page).findByRole('button', { name: tile })); return screen.findByRole('dialog', { name }); };
const many = (ids: string[], over: Partial<FriendActivity> = {}) => album({ photos: ids.map((id) => `me/${id}.jpg`), album: ids.map((id) => ({ id, photo: `me/${id}.jpg`, by: 'You', can_remove: true })), ...over });
const matcha = { id: 'v1', name: 'Matcha Kobo', address: '5 Ash St, Sydney NSW 2000', type: 'food', lat: null, lon: null, tags: [], photo_url: null, visited: true };
const use = (it: FriendActivity) => { api.fetchMyMemories.mockResolvedValue([it]); api.fetchMemory.mockResolvedValue(it); };
const openAlbum = async () => { await userEvent.click(await screen.findByRole('button', { name: /^Open Late night Newtown/ })); return screen.findByRole('dialog', { name: 'Late night Newtown' }); };

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  URL.createObjectURL = vi.fn(() => 'blob:x'); URL.revokeObjectURL = vi.fn();
  localStorage.clear(); resetCacheForTests();
  Object.values(api).forEach((f) => f.mockReset().mockResolvedValue([])); [...Object.values(photos), ...Object.values(share)].forEach((f) => f.mockReset().mockResolvedValue(undefined));
  photos.postPhotoLinks.mockImplementation(async (names: string[]) => names.map((n) => `https://x.example/${n}`)); photos.readyMedia.mockResolvedValue(new Blob(['x'])); photos.uploadPostPhotos.mockResolvedValue([]);
  api.fetchFriends.mockResolvedValue([{ friendship_id: 'f', user_id: 'mia', display_name: 'Mia Chen', username: 'mia', status: 'accepted', direction: 'incoming', created_at: '2026-01-01' }]);
  api.fetchMyMemories.mockResolvedValue([album()]); api.fetchMemory.mockResolvedValue(album()); api.fetchAlbumRanking.mockResolvedValue(null);
  api.fetchAlbumPhotos.mockResolvedValue([photo('a', { place_id: 's1', place_name: 'Ramen Lane', comments: 1, said_by: 'You', said: 'That broth' }), photo('b')]);
});

it('shows albums newest first, without the feed’s buttons, and friends’ own ones under them', async () => {
  api.fetchMyMemories.mockResolvedValue([album(), album({ item_id: 'o2', title: 'Beach day' })]);
  api.fetchDiscoverFeed.mockResolvedValue([album({ item_id: 'f1', title: 'Mia’s trip', is_member: false }), album(), { ...album(), item_id: 's', kind: 'saved', title: null, name: 'A cafe' }]);
  open();
  expect(await screen.findByRole('list', { name: 'More albums' })).toHaveTextContent('Beach day');
  const theirs = await screen.findByRole('list', { name: 'From your friends' });
  expect(within(theirs).getAllByRole('listitem').filter((li) => li.parentElement === theirs)).toHaveLength(1);
  expect(theirs).toHaveTextContent('Mia’s trip');
  expect(screen.queryByRole('button', { name: 'Free days' })).toBeNull();
});

it('opens like a home screen: photos first, then a tile for each part (founder, 25 Dec)', async () => {
  use(many(['a', 'b', 'c', 'd', 'e', 'f', 'g'], { comment_count: 2 }));
  api.fetchAlbumPhotos.mockResolvedValue(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => photo(id, { is_own: true, by_name: 'Robin', user_id: 'me', photo: `me/${id}.jpg`, can_remove: true, ...(id === 'a' ? { place_id: 's1', comments: 1, said_by: 'Mia Chen', said: 'That broth' } : {}) })));
  const onPlan = open(), page = await openAlbum();
  expect(within(page).getAllByRole('button', { name: /^Open photo/ })).toHaveLength(5);
  expect(await within(page).findByRole('button', { name: /^Places.*2 shops.*6 photos to tag/ })).toBeInTheDocument();
  expect(within(page).getByRole('button', { name: /^Comments.*That broth/ })).toBeInTheDocument();
  const every = await go(page, /^All 7 photos/, 'Photos');
  expect(within(every).getAllByRole('button', { name: /^Open photo/ })).toHaveLength(7);
  await userEvent.click(within(every).getByRole('button', { name: 'No shop' }));
  expect(within(every).getAllByRole('button', { name: /^Open photo.*no shop$/ })).toHaveLength(6);
  await userEvent.click(within(every).getByRole('button', { name: 'Ramen Lane' }));
  expect(within(every).getAllByRole('button', { name: /^Open photo/ })).toHaveLength(1);
  await userEvent.click(within(every).getByRole('button', { name: 'Photos by Mia Chen' }));
  expect(within(every).getByText('No photos from Mia Chen yet.')).toBeInTheDocument();
  // Back goes to the album, not out of it.
  await userEvent.click(within(every).getByRole('button', { name: 'Back' }));
  await userEvent.click(within(page).getByRole('button', { name: /^Go again/ }));
  expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ name: 'Ramen Lane' }), [expect.objectContaining({ name: 'The Back Room' })]);
});

it('a shop added by accident is removed in one tap, and can be put back (founder, 25 Dec)', async () => {
  use(album({ is_own: true, is_member: false, user_id: 'me' })); api.fetchAlbumRanking.mockResolvedValue([]);
  open();
  const page = await openAlbum(), places = await go(page, /^Places/, 'Places');
  const extra = await within(places).findByRole('region', { name: 'No photos here yet' });
  expect(within(extra).getAllByRole('button', { name: /^Remove/ })).toHaveLength(1);
  let done = () => {};
  api.removeMemoryItem.mockImplementationOnce(() => new Promise<void>((ok) => { done = ok; }));
  await userEvent.click(within(extra).getByRole('button', { name: 'Remove The Back Room' }));
  // Gone at once, before it is saved.
  expect(within(places).queryByText('The Back Room')).toBeNull();
  expect(api.removeMemoryItem).toHaveBeenCalledWith('s2');
  await userEvent.click(within(places).getByRole('button', { name: 'Undo' })); expect(api.addMemoryPlace).not.toHaveBeenCalled();
  done();
  await waitFor(() => expect(api.addMemoryPlace).toHaveBeenCalledWith('o1', expect.objectContaining({ name: 'The Back Room' })));
  // One with photos asks first, and one that can't be removed says so.
  await userEvent.click(within(places).getByRole('button', { name: 'More for Ramen Lane' }));
  api.removeMemoryItem.mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(await screen.findByRole('button', { name: 'Remove from this album' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Remove shop' }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Remove shop' }));
  await waitFor(() => expect(within(places).queryByText('Ramen Lane')).toBeNull());
});

it('asks where new photos were taken, and sends when and where with them', async () => {
  photos.uploadPostPhotos.mockResolvedValue(['me/c.jpg']);
  open();
  const page = await openAlbum();
  await userEvent.upload(within(page).getByLabelText('Add photos and videos to this memory'), [new File(['x'], 'c.jpg', { type: 'image/jpeg' })]);
  expect(api.addMemoryPhotos).not.toHaveBeenCalled();
  const look = await screen.findByRole('dialog', { name: 'Add photos' });
  await userEvent.click(within(look).getByRole('button', { name: 'The Back Room' }));
  await userEvent.click(await within(look).findByRole('button', { name: 'Add it to the album' }));
  await waitFor(() => expect(api.describeAlbumPhotos).toHaveBeenCalledWith(['me/c.jpg'], ['2026-12-20T08:10:00.000Z'], 's2'));
  expect(await within(page).findByText('Added.')).toBeInTheDocument();
});

it('a photo can be cropped or left out before it goes in (founder, 25 Dec)', async () => {
  photos.uploadPostPhotos.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(['me/c.jpg']);
  const small = new Blob(['cropped']); photos.smallerPhoto.mockResolvedValue(small);
  open();
  const page = await openAlbum();
  await userEvent.upload(within(page).getByLabelText('Add photos and videos to this memory'), ['c.jpg', 'd.jpg'].map((n) => new File(['x'], n, { type: 'image/jpeg' })));
  const look = await screen.findByRole('dialog', { name: 'Add photos' });
  await userEvent.click(await within(look).findByRole('button', { name: 'Remove photo 2' }));
  await userEvent.click(within(look).getByRole('button', { name: 'Crop photo 1' }));
  const crop = await screen.findByRole('dialog', { name: 'Crop photo' }), img = crop.querySelector('img')!;
  Object.defineProperty(img, 'naturalWidth', { value: 400 }); Object.defineProperty(img, 'naturalHeight', { value: 200 }); fireEvent.load(img);
  await userEvent.click(within(crop).getByRole('button', { name: 'Square' }));
  await userEvent.click(within(crop).getByRole('button', { name: 'Use this' }));
  // The middle square of a wide photo, from the original.
  expect(photos.smallerPhoto).toHaveBeenCalledWith(expect.objectContaining({ name: 'c.jpg' }), expect.objectContaining({ x: .25, y: 0, w: .5, h: 1 }));
  await waitFor(() => expect(within(look).getByText('Cropped')).toBeInTheDocument());
  await userEvent.click(within(look).getByRole('button', { name: 'Add it to the album' }));
  // Not sent: nothing chosen is lost.
  expect(await within(look).findByRole('alert')).toBeInTheDocument();
  await userEvent.click(within(look).getByRole('button', { name: 'Add it to the album' }));
  await waitFor(() => expect(api.addMemoryPhotos).toHaveBeenCalledWith('o1', ['me/c.jpg']));
  expect(photos.uploadPostPhotos).toHaveBeenLastCalledWith('me', [small]);
});

it('loves a photo, takes it back when it can’t be saved, and moves mine to its place', async () => {
  open();
  const page = await openAlbum();
  await userEvent.click(await within(page).findByRole('button', { name: /added by you/ }));
  api.setPhotoLiked.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(await screen.findByRole('button', { name: 'Love this photo, 0' }));
  expect(api.setPhotoLiked).toHaveBeenCalledWith('b', true);
  await userEvent.click(await screen.findByRole('button', { name: 'Love this photo, 1' }));
  expect(await screen.findByText(/could not be saved/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Love this photo, 1' })).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(screen.getByRole('button', { name: 'Add the shop' }));
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'Which shop is this?' })).getByRole('button', { name: 'Ramen Lane' }));
  expect(api.moveAlbumPhoto).toHaveBeenCalledWith('b', 's1');
  expect(await screen.findByRole('button', { name: 'Ramen Lane. Change the shop' })).toBeInTheDocument();
  share.sharePhoto.mockResolvedValue('saved');
  await userEvent.click(screen.getByRole('button', { name: 'Share this photo' }));
  expect(await screen.findByText('Saved to your downloads.')).toBeInTheDocument();
});

it('tags one photo after another without waiting, and says so when one is not saved (founder: laggy, 25 Dec)', async () => {
  use(many(['b', 'c', 'd'])); api.fetchAlbumPhotos.mockResolvedValue([photo('b'), photo('c'), photo('d')]); api.fetchSavedVenues.mockResolvedValue([matcha]);
  const saves: { ok: (id: string) => void; no: () => void }[] = [];
  api.tagAlbumPhoto.mockImplementation(() => new Promise((ok, no) => saves.push({ ok, no: () => no(new Error('offline')) })));
  open();
  const page = await openAlbum(), places = await go(page, /^Places.*3 photos to tag/, 'Places');
  await userEvent.click(within(places).getByRole('button', { name: '3 photos have no shop yet. Add them' }));
  const tags = await screen.findByRole('dialog', { name: 'Which shop?' });
  await userEvent.click(await within(tags).findByRole('button', { name: /Matcha Kobo/ }));
  // Nothing is saved yet, and the next photo is already there, with the new shop to tap.
  expect(within(tags).getByRole('img', { name: 'Photo 2 of 3' })).toBeInTheDocument(); expect(within(tags).getByText('2 left')).toBeInTheDocument();
  await userEvent.click(within(within(tags).getByRole('group', { name: 'In this album' })).getByRole('button', { name: 'Matcha Kobo' }));
  await userEvent.click(within(tags).getByRole('button', { name: 'Skip this photo' }));
  // One after the other, so the same shop is never added twice.
  expect(api.tagAlbumPhoto).toHaveBeenCalledTimes(1);
  saves[0].ok('s3'); await waitFor(() => expect(saves).toHaveLength(2)); saves[1].no();
  expect(await within(tags).findByRole('alert')).toHaveTextContent('Matcha Kobo could not be saved');
  expect(within(tags).getByRole('heading', { name: '2 photos left' })).toBeInTheDocument();
  await userEvent.click(within(tags).getByRole('button', { name: 'Go through them again' }));
  api.moveAlbumPhoto.mockResolvedValue(undefined);
  await userEvent.click(within(tags).getByRole('button', { name: 'Ramen Lane' }));
  await waitFor(() => expect(api.moveAlbumPhoto).toHaveBeenCalledWith('c', 's1'));
  await userEvent.click(within(tags).getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(api.moveAlbumPhoto).toHaveBeenLastCalledWith('c', null));
  expect(within(tags).getByRole('img', { name: 'Photo 1 of 2' })).toBeInTheDocument();
});

it('whoever made the album holds a photo, and drags it to the big space (founder, 25 Dec)', async () => {
  const mine = album({ is_own: true, is_member: false, user_id: 'me', stops: [] });
  api.fetchMyMemories.mockResolvedValue([mine]); api.fetchMemory.mockResolvedValue(mine); api.fetchAlbumPhotos.mockResolvedValue([photo('a'), photo('b')]);
  // Two photos side by side, each 100 wide.
  const nth = (el: HTMLElement) => Array.from(el.parentElement?.children ?? []).indexOf(el);
  const spies = [vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) { return 100 * nth(this); }),
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100), vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100)];
  open();
  const page = await go(await openAlbum(), /^See all photos/, 'Photos');
  const second = await within(page).findByRole('button', { name: /^Open photo 2 of 2/ });
  fireEvent.pointerDown(second, { button: 0, clientX: 150, clientY: 50, pointerType: 'touch' });
  // Held long enough: they come loose, and letting go does not open the photo.
  const done = await within(page).findByRole('button', { name: 'Done' });
  fireEvent.pointerMove(window, { clientX: 50, clientY: 50, pointerType: 'touch' });
  await waitFor(() => expect(within(page).getAllByRole('button', { name: /^Move photo/ })[0].closest('li')).toHaveAttribute('data-photo', 'b'));
  expect(page.querySelectorAll('.photo-wiggle')).toHaveLength(1);
  fireEvent.pointerUp(window, { clientX: 50, clientY: 50, pointerType: 'touch' }); fireEvent.click(second);
  // They only wiggle while one is in hand.
  expect(page.querySelectorAll('.photo-wiggle')).toHaveLength(0);
  expect(screen.queryByRole('button', { name: /^Love this/ })).toBeNull();
  api.setAlbumOrder.mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(done);
  // Not saved: the new order is still there to try again.
  expect(await within(page).findAllByRole('alert')).not.toHaveLength(0);
  await userEvent.click(within(page).getByRole('button', { name: 'Done' }));
  expect(api.setAlbumOrder).toHaveBeenLastCalledWith('o1', ['b', 'a']);
  expect(await within(page).findByText('Saved.')).toBeInTheDocument();
  spies.forEach((s) => s.mockRestore());
});

it('ranks one at a time: a letter, then which was better (founder, 25 Dec)', async () => {
  const shops = [stop('s1', 'Ramen Lane'), stop('s2', 'The Back Room'), stop('s3', 'Matcha Kobo'), stop('s4', 'Added by mistake')];
  use(many(['a', 'b', 'c'], { is_own: true, is_member: false, user_id: 'me', stops: shops }));
  api.fetchAlbumPhotos.mockResolvedValue(['a', 'b', 'c'].map((id, i) => photo(id, { is_own: true, can_remove: true, place_id: shops[i].id })));
  open();
  const page = await openAlbum();
  await userEvent.click(await within(page).findByRole('button', { name: 'Rank the shops' }));
  expect(api.setAlbumRanking).toHaveBeenCalledWith('o1', true);
  const rank = await screen.findByRole('dialog', { name: 'The ranking' });
  // A shop nobody took a photo at stays out of it.
  expect(within(rank).getByText('3 to rank')).toBeInTheDocument(); expect(within(rank).queryByRole('button', { name: 'Rank Added by mistake' })).toBeNull();
  await userEvent.click(within(rank).getByRole('button', { name: 'Rank now' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Put Ramen Lane in A' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Put The Back Room in A' }));
  const duel = await screen.findByRole('dialog', { name: 'Which was better?' });
  await userEvent.click(within(duel).getByRole('button', { name: 'The Back Room' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Put Matcha Kobo in S' }));
  await waitFor(() => expect(api.setAlbumRanking).toHaveBeenLastCalledWith('o1', true, [{ id: 's3', tier: 'S' }, { id: 's2', tier: 'A' }, { id: 's1', tier: 'A' }]));
  expect(within(rank).queryByRole('button', { name: 'Rank now' })).toBeNull();
  // The window moves one too, with Undo; one that isn't saved goes back.
  await userEvent.click(within(rank).getByRole('radio', { name: '1 2 3' }));
  await userEvent.click(within(rank).getByRole('button', { name: /^Rank Ramen Lane, number 3/ }));
  await userEvent.click(await screen.findByRole('button', { name: /^More for / })); await userEvent.click(await screen.findByRole('button', { name: 'Move up one' }));
  // It stays open, so a comment half written is not lost.
  expect(await screen.findByText(/^Number 2 of 3/)).toBeInTheDocument(); await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(await within(rank).findByText('Ramen Lane is number 2, in A')).toBeInTheDocument();
  await userEvent.click(within(rank).getByRole('button', { name: 'Undo' }));
  expect(within(rank).getByRole('button', { name: /^Rank Ramen Lane, number 3/ })).toBeInTheDocument();
  api.setAlbumRanking.mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(within(rank).getByRole('button', { name: /^Rank Ramen Lane/ })); await userEvent.click(await screen.findByRole('button', { name: /^More for / })); await userEvent.click(await screen.findByRole('button', { name: 'Take off the ranking' }));
  expect(await within(rank).findByRole('alert')).toBeInTheDocument(); expect(within(rank).getByRole('button', { name: /^Rank Ramen Lane, number 3/ })).toBeInTheDocument();
  await userEvent.click(within(rank).getByRole('button', { name: "Don't rank this album" }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'The ranking' })).toBeNull());
  expect(api.setAlbumRanking).toHaveBeenLastCalledWith('o1', false); expect(within(page).getByRole('button', { name: 'Rank the shops' })).toBeInTheDocument();
});

it('whoever made the album holds a shop and drags it where it goes (founder, 25 Dec)', async () => {
  use(many(['a', 'b', 'c'], { is_own: true, is_member: false, user_id: 'me', stops: [stop('s1', 'Ramen Lane'), stop('s2', 'The Back Room'), stop('s3', 'Matcha Kobo')] }));
  api.fetchAlbumPhotos.mockResolvedValue(['a', 'b', 'c'].map((id, i) => photo(id, { is_own: true, can_remove: true, place_id: `s${i + 1}` })));
  api.fetchAlbumRanking.mockResolvedValue([{ id: 's1', tier: 'S' }, { id: 's2', tier: 'S' }]);
  // Rows 100 high, one for each letter; shops 60 wide, side by side.
  const at = (el: Element) => Array.from(el.parentElement!.children).indexOf(el), box = (x: number, y: number, w: number, h: number) => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, x, y, toJSON: () => ({}) }) as DOMRect;
  const rects = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this instanceof HTMLElement && this.dataset.tier) return box(0, 100 * at(this), 300, 100);
    if (this instanceof HTMLElement && this.dataset.shop && !this.closest('[data-tier]')) return box(0, 100 * at(this), 300, 100);
    if (this instanceof HTMLElement && this.dataset.shop) return box(60 * at(this), 100 * at(this.closest('[data-tier]')!), 60, 90);
    return box(0, 0, 300, 600);
  });
  open();
  const rank = await go(await openAlbum(), /The ranking/, 'The ranking');
  const drag = async (name: string, x: number, y: number) => {
    const shop = await within(rank).findByRole('button', { name });
    fireEvent.pointerDown(shop, { button: 0, clientX: 10, clientY: 10, pointerType: 'touch' });
    await waitFor(() => expect(shop.closest('li')?.className ?? shop.className).toMatch(/opacity-40/));
    fireEvent.pointerMove(window, { clientX: x, clientY: y }); fireEvent.pointerUp(window, { clientX: x, clientY: y }); fireEvent.click(shop);
  };
  await drag('Rank The Back Room', 5, 50);
  expect(api.setAlbumRanking).toHaveBeenLastCalledWith('o1', true, [{ id: 's2', tier: 'S' }, { id: 's1', tier: 'S' }]);
  // From the bar at the bottom straight into a row.
  await drag('Rank Matcha Kobo', 100, 250);
  await waitFor(() => expect(api.setAlbumRanking).toHaveBeenLastCalledWith('o1', true, [{ id: 's2', tier: 'S' }, { id: 's1', tier: 'S' }, { id: 's3', tier: 'B' }]));
  // Letting go never opens the shop, and a finger that moves first is only scrolling.
  expect(screen.queryByText('Take off the ranking')).toBeNull();
  const calls = api.setAlbumRanking.mock.calls.length, first = within(rank).getByRole('button', { name: 'Rank Ramen Lane' });
  fireEvent.pointerDown(first, { button: 0, clientX: 10, clientY: 10, pointerType: 'touch' }); fireEvent.pointerMove(window, { clientX: 10, clientY: 60 }); fireEvent.pointerMove(window, { clientX: 10, clientY: 450 }); fireEvent.pointerUp(window, { clientX: 10, clientY: 450 });
  expect(api.setAlbumRanking).toHaveBeenCalledTimes(calls);
  // In the 1, 2, 3 list the whole row is in hand, with its number and letter, and the others wiggle (founder, 25 Dec).
  await userEvent.click(within(rank).getByRole('radio', { name: '1 2 3' }));
  const row = within(rank).getByRole('button', { name: /^Rank Matcha Kobo/ });
  fireEvent.pointerDown(row, { button: 0, clientX: 10, clientY: 290, pointerType: 'touch' });
  await waitFor(() => expect(document.querySelector('.photo-lifted-card')).toHaveTextContent(/^3Matcha Kobo.*B$/));
  expect(rank.querySelectorAll('[data-shop] .photo-wiggle')).toHaveLength(2);
  fireEvent.pointerCancel(window); expect(document.querySelector('.photo-lifted-card')).toBeNull(); expect(rank.querySelector('.photo-wiggle')).toBeNull();
  rects.mockRestore();
});

it('a shop with only a video shows a still of it in the ranking (founder, 25 Dec)', async () => {
  writeCached('video-stills', { 'me/v.mp4': 'data:image/jpeg;base64,STILL' });
  use(album({ is_own: true, is_member: false, user_id: 'me', photos: ['me/v.mp4'], album: [{ id: 'v', photo: 'me/v.mp4', by: 'You', can_remove: true }] }));
  api.fetchAlbumPhotos.mockResolvedValue([photo('v', { photo: 'me/v.mp4', place_id: 's1' })]); api.fetchAlbumRanking.mockResolvedValue([{ id: 's1', tier: 'S' }]);
  open();
  const rank = await go(await openAlbum(), /The ranking/, 'The ranking');
  expect(within(rank).getByRole('button', { name: 'Rank Ramen Lane' }).querySelector('img')).toHaveAttribute('src', 'data:image/jpeg;base64,STILL');
});

it('a ranked album shows its three best shops at the top, not every photo (founder, 25 Dec)', async () => {
  use(album({ is_own: true, is_member: false, user_id: 'me', stops: [stop('s1', 'Ramen Lane'), stop('s2', 'The Back Room'), stop('s3', 'Tide Pool'), stop('s4', 'Matcha Kobo')] }));
  api.fetchAlbumRanking.mockResolvedValue([{ id: 's2', tier: 'S' }, { id: 's1', tier: 'S' }, { id: 's4', tier: 'A' }, { id: 's3', tier: 'C' }]);
  api.fetchAlbumPhotos.mockResolvedValue([photo('a', { place_id: 's1' }), photo('b', { place_id: 's2' })]);
  open();
  const page = await openAlbum(), top = await within(page).findByRole('group', { name: 'The best shops' });
  expect(within(top).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['1st: The Back Room', '2nd: Ramen Lane', '3rd: Matcha Kobo']);
  expect(within(page).queryByRole('button', { name: /^Open photo/ })).toBeNull();
  // The winner's own photo, not the album's first. A tap opens it.
  await userEvent.click(within(top).getByRole('button', { name: '1st: The Back Room' }));
  expect(await screen.findByAltText(/^Photo of Late night/)).toHaveAttribute('src', 'https://x.example/me/b.jpg');
});

it('tapping a shop on the ranking opens its photos large, with comments on the one on show (founder, 25 Dec)', async () => {
  use(album({ is_own: true, is_member: false, user_id: 'me' })); api.fetchAlbumRanking.mockResolvedValue([{ id: 's1', tier: 'S' }, { id: 's2', tier: 'B' }]);
  api.fetchAlbumPhotos.mockResolvedValue([photo('a', { place_id: 's1' }), photo('b', { place_id: 's1' })]);
  open();
  const rank = await go(await openAlbum(), /The ranking/, 'The ranking');
  await userEvent.click(within(rank).getByRole('button', { name: 'Rank Ramen Lane' }));
  const win = await screen.findByRole('dialog', { name: 'Ramen Lane' });
  expect(within(win).getByAltText('Photo 1 of 2 from Ramen Lane')).toHaveAttribute('src', 'https://x.example/mia/a.jpg');
  await userEvent.type(within(win).getByRole('textbox', { name: 'Add a comment' }), 'Go early'); await userEvent.click(within(win).getByRole('button', { name: 'Send' }));
  expect(api.addPostComment).toHaveBeenCalledWith('o1', 'Go early', 'a');
  // The next photo has its own comments.
  fireEvent.keyDown(within(win).getByRole('region', { name: /^Photos and videos from/ }), { key: 'ArrowRight' });
  await waitFor(() => expect(api.fetchPostComments).toHaveBeenLastCalledWith('o1', 'b'));
  // A new letter shows at once, and one that isn't saved says so here.
  api.setAlbumRanking.mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(within(win).getByRole('button', { name: 'Put Ramen Lane in A' }));
  expect(await within(win).findByRole('alert')).toBeInTheDocument();
  await userEvent.click(within(win).getByRole('button', { name: 'Close' }));
  // Ranked, though its photos are gone.
  await userEvent.click(within(rank).getByRole('button', { name: 'Rank The Back Room' }));
  expect(await screen.findByText(/No photo in this album is from here yet/)).toBeInTheDocument();
});

it('a shop on the ranking that was the wrong one is changed there (founder, 25 Dec)', async () => {
  use(album({ is_own: true, is_member: false, user_id: 'me', stops: [stop('s1', 'Wrong Cafe')] })); api.fetchAlbumRanking.mockResolvedValue([{ id: 's1', tier: 'S' }]); api.fetchSavedVenues.mockResolvedValue([matcha]);
  open();
  const rank = await go(await openAlbum(), /The ranking/, 'The ranking');
  await userEvent.click(within(rank).getByRole('button', { name: 'Rank Wrong Cafe' }));
  await userEvent.click(await screen.findByRole('button', { name: /^More for / })); await userEvent.click(await screen.findByRole('button', { name: 'Wrong shop? Change it' }));
  api.changeMemoryPlace.mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(await screen.findByRole('button', { name: /Matcha Kobo/ }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  await userEvent.click(await screen.findByRole('button', { name: /Matcha Kobo/ }));
  expect(api.changeMemoryPlace).toHaveBeenLastCalledWith('s1', expect.objectContaining({ name: 'Matcha Kobo' }));
  await waitFor(() => expect(screen.queryByText('Which shop should it be?')).toBeNull());
});

it('I can edit my own past comment, and it says so (founder, 25 Dec)', async () => {
  const said = (id: string, is_own: boolean, body: string) => ({ id, user_id: is_own ? 'me' : 'mia', display_name: is_own ? 'Robin' : 'Mia Chen', body, created_at: '2026-12-21T00:00:00Z', is_own, can_delete: is_own, edited: false });
  api.fetchPostComments.mockResolvedValue([said('c1', false, 'So good'), said('c2', true, 'Best machta')]);
  open();
  const page = await openAlbum();
  await userEvent.click(await within(page).findByRole('button', { name: /^Open photo 2 of 2, added by you/ }));
  // Three dots, not a row of icons (founder, 25 Dec).
  await userEvent.click(await screen.findByRole('button', { name: 'More for your comment' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Edit comment' }));
  const box = await screen.findByRole('textbox', { name: 'Edit your comment' });
  await waitFor(() => expect(box).toHaveFocus());
  await userEvent.clear(box); await userEvent.type(box, 'Best matcha');
  api.editPostComment.mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  // Not saved: my words are still there to try again.
  expect(await screen.findByRole('alert')).toBeInTheDocument(); expect(box).toHaveValue('Best matcha');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(api.editPostComment).toHaveBeenLastCalledWith('c2', 'Best matcha');
  expect(await screen.findByText('Best matcha')).toBeInTheDocument(); expect(screen.getByText(/· edited/)).toBeInTheDocument();
});

it('mates see the ranking, and can change neither it nor the order', async () => {
  api.fetchAlbumRanking.mockResolvedValue([{ id: 's1', tier: 'S' }]);
  open();
  const page = await openAlbum();
  await go(page, /The ranking/, 'The ranking');
  expect(await screen.findByText('Ranked by Mia Chen.')).toBeInTheDocument();
  for (const name of [/^Rank /, /^Move /, /^Put /, /Don't rank/]) expect(screen.queryByRole('button', { name })).toBeNull();
  // They can still look at a shop's photos and comment on them.
  await userEvent.click(screen.getByRole('button', { name: 'Open Ramen Lane' }));
  expect(await screen.findByRole('dialog', { name: 'Ramen Lane' })).toBeInTheDocument();
  for (const name of [/^Put /, /^More for Ramen/]) expect(screen.queryByRole('button', { name })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  await userEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(within(page).queryByRole('button', { name: 'Rank the shops' })).toBeNull();
});

it('opens on the photo that was tapped, not the first one', async () => {
  const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300), moved: number[] = [];
  Element.prototype.scrollTo = function (this: Element, to?: unknown) { if (this.getAttribute('aria-roledescription') === 'carousel') moved.push((to as { left: number }).left); } as never;
  open();
  const page = await openAlbum();
  await userEvent.click(await within(page).findByRole('button', { name: /added by you/ }));
  await waitFor(() => expect(moved).toContain(300));
  width.mockRestore(); delete (Element.prototype as Partial<Element>).scrollTo;
});

it('a plan that just ended is ready as an album, and can be waved away for good', async () => {
  const plan = (id: string, title: string) => ({ plan_id: id, title, day: '2026-12-24', people: ['mia'], places: [{ name: 'Ramen Lane', address: '1 King St', type: 'food', lat: null, lon: null, tags: [], photo_url: null, mine: { id: 'v', visited: true } }] });
  api.fetchReadyPlans.mockResolvedValue([plan('p1', 'Dinner with the crew'), plan('p2', 'Lunch')]); api.createMemory.mockResolvedValue('o9');
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'No album for Lunch' }));
  expect(screen.queryByText('Lunch')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Add photos from Dinner with the crew' }));
  const form = await screen.findByRole('dialog', { name: 'New album' });
  expect(within(form).getByLabelText('Name of the album')).toHaveValue('Dinner with the crew');
  await userEvent.click(within(form).getByRole('button', { name: 'Save album' }));
  await waitFor(() => expect(api.setAlbumPlan).toHaveBeenCalledWith('o9', 'p1'));
  expect(api.createMemory).toHaveBeenCalledWith(expect.objectContaining({ title: 'Dinner with the crew', people: ['mia'] }));
});

it('My photos: by day, only loved ones when asked, and on to the album', async () => {
  api.fetchAlbumPhotos.mockResolvedValue([photo('b', { place_address: '1 King St, Newtown NSW 2042' }), photo('c', { taken_at: '2026-11-02T03:00:00Z', likes: 2 })]);
  open();
  await userEvent.click(screen.getByRole('radio', { name: 'My photos' }));
  expect(await screen.findByRole('region', { name: '20 December' })).toHaveTextContent('Newtown');
  await userEvent.click(screen.getByRole('button', { name: 'Loved' }));
  expect(screen.queryByRole('region', { name: '20 December' })).toBeNull();
  await userEvent.click(within(screen.getByRole('region', { name: '2 November' })).getByRole('button'));
  await userEvent.click(await screen.findByRole('button', { name: 'Open Late night Newtown' }));
  expect(await screen.findByRole('dialog', { name: 'Late night Newtown' })).toHaveTextContent('Made by Mia Chen');
});

it('the month with mates can be shared, and still works without the new database parts', async () => {
  ['fetchAlbumPhotos', 'fetchAlbumFacts', 'fetchReadyPlans'].forEach((n) => api[n].mockRejectedValue(new Error('no such function')));
  share.drawRecap.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(new Blob(['x']));
  open();
  await userEvent.click(await screen.findByRole('button', { name: /with mates/ }));
  await userEvent.click(await screen.findByRole('button', { name: /try again/i }));
  expect(await screen.findByRole('img', { name: /1 day out, 2 places, 1 mate$/ })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Share recap' }));
  expect(share.sharePicture).toHaveBeenCalled();
});

it('with nothing yet, says how to start', async () => {
  api.fetchMyMemories.mockResolvedValue([]);
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'Start an album' }));
  expect(await screen.findByRole('dialog', { name: 'New album' })).toBeInTheDocument();
});
