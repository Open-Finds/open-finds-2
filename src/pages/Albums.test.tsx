import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AlbumPhoto, FriendActivity } from '../lib/supabase';

const api = vi.hoisted(() => Object.fromEntries(['fetchFriends', 'fetchDiscoverFeed', 'fetchMyMemories', 'fetchMemory', 'fetchAlbumPhotos', 'fetchAlbumFacts', 'fetchReadyPlans', 'setAlbumPlan', 'describeAlbumPhotos', 'moveAlbumPhoto', 'tagAlbumPhoto', 'setAlbumOrder', 'fetchAlbumRanking', 'setAlbumRanking', 'changeMemoryPlace', 'editPostComment',
  'setPhotoLiked', 'createMemory', 'addMemoryPhotos', 'addMemoryPlace', 'removeMemoryItem', 'setMemoryPeople', 'updateMemory', 'leaveMemory', 'deleteFriendPost', 'reportFriendPost', 'setPostLiked', 'fetchPostComments', 'addPostComment',
  'copyVenueToLibrary', 'fetchSavedVenues', 'insertSavedVenue', 'updateSavedVenue', 'fetchFriendsRatings', 'fetchSuggestedVenues', 'fetchCollections', 'fetchActivitySharing'].map((n) => [n, vi.fn()])));
const photos = vi.hoisted(() => ({ readyMedia: vi.fn(), uploadPostPhotos: vi.fn(), removePostPhotos: vi.fn(), postPhotoLinks: vi.fn() }));
const share = vi.hoisted(() => ({ sharePhoto: vi.fn(), sharePicture: vi.fn(), drawRecap: vi.fn() }));
vi.mock('../lib/postPhotos', () => ({ PHOTOS_AT_ONCE: 20, isVideo: (name: string) => /\.mp4$/.test(name), ...photos }));
vi.mock('../lib/sharePicture', () => ({ sharePhoto: share.sharePhoto, sharePicture: share.sharePicture }));
vi.mock('../lib/recapPicture', () => ({ drawRecap: share.drawRecap }));
vi.mock('../lib/photoTime', () => ({ takenAt: async () => '2026-12-20T08:10:00.000Z' }));
vi.mock('../lib/supabase', () => ({ ACTIVITY_PAGE: 30, ALBUM_PHOTOS_PAGE: 200, POST_MAX: 1000, MEMORY_TITLE_MAX: 80, MEMORY_PLACES_MAX: 12, ALBUM_PLACES_MAX: 50, MEMORY_PHOTOS_MAX: 50, COMMENT_MAX: 300, ...api }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'me', user_metadata: {} } }, displayName: 'Robin' }) }));
import { AlbumsPage } from './Albums';
import { resetCacheForTests } from '../lib/cache';

const stop = (id: string, name: string, is_mine = false) => ({ id, can_remove: true, place_id: null, name, address: '1 King St, Newtown NSW 2042', type: 'food' as const, lat: null, lon: null, tags: [], photo_url: null, note: null, is_mine });
const album = (over: Partial<FriendActivity> = {}): FriendActivity => ({
  item_id: 'o1', user_id: 'mia', display_name: 'Mia Chen', kind: 'post', happened_at: '2026-12-21T09:00:00Z', dated: true, place_id: null, name: 'x', address: '', type: 'food', lat: null, lon: null, tags: [], photo_url: null, rating: null,
  is_mine: false, body: null, event_date: null, is_own: false, is_member: true, title: 'Late night Newtown', shared: false, people: [{ id: 'me', name: 'Robin' }], stops: [stop('s1', 'Ramen Lane'), stop('s2', 'The Back Room', true)],
  photos: ['mia/a.jpg', 'me/b.jpg'], album: [{ id: 'a', photo: 'mia/a.jpg', by: 'Mia Chen', can_remove: false }, { id: 'b', photo: 'me/b.jpg', by: 'You', can_remove: true }], ...over });
const photo = (id: string, over: Partial<AlbumPhoto> = {}): AlbumPhoto => ({ id, post_id: 'o1', title: 'Late night Newtown', photo: id === 'a' ? 'mia/a.jpg' : `me/${id}.jpg`, user_id: id === 'a' ? 'mia' : 'me', by_name: id === 'a' ? 'Mia Chen' : 'Robin', is_own: id !== 'a',
  taken_at: '2026-12-20T08:10:00Z', added_at: '2026-12-21T00:00:00Z', place_id: null, place_name: null, place_address: null, likes: 0, liked: false, comments: 0, said_by: null, said: null, can_remove: id !== 'a', shared: false, maker: 'Mia Chen', ...over });
const open = () => { const onPlan = vi.fn(); render(<AlbumsPage onPlan={onPlan} />); return onPlan; };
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

it('puts photos under the place they are from, and shows one person’s', async () => {
  const onPlan = open(), page = await openAlbum();
  const ramen = await within(page).findByRole('region', { name: 'Ramen Lane' });
  await waitFor(() => expect(within(ramen).getByRole('button', { name: 'Open photo 1 of 1, added by Mia Chen, 1 comment' })).toBeInTheDocument());
  expect(within(within(page).getByRole('region', { name: 'More photos' })).getAllByRole('button', { name: /^Open/ })).toHaveLength(1);
  await userEvent.click(within(page).getByRole('button', { name: 'Photos by you' }));
  expect(within(page).queryByRole('region', { name: 'Ramen Lane' })).toBeNull();
  await userEvent.click(within(page).getByRole('button', { name: /^Go again/ }));
  expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ name: 'Ramen Lane' }), [expect.objectContaining({ name: 'The Back Room' })]);
});

it('asks where new photos were taken, and sends when and where with them', async () => {
  photos.uploadPostPhotos.mockResolvedValue(['me/c.jpg']);
  open();
  const page = await openAlbum();
  await userEvent.upload(within(page).getByLabelText('Add photos and videos to this memory'), [new File(['x'], 'c.jpg', { type: 'image/jpeg' })]);
  expect(api.addMemoryPhotos).not.toHaveBeenCalled();
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'Where was this?' })).getByRole('button', { name: 'The Back Room' }));
  await waitFor(() => expect(api.describeAlbumPhotos).toHaveBeenCalledWith(['me/c.jpg'], ['2026-12-20T08:10:00.000Z'], 's2'));
  expect(await within(page).findByText('Added.')).toBeInTheDocument();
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

it('gives each photo its own shop, one after the other, saved or not (founder, 25 Dec)', async () => {
  api.fetchAlbumPhotos.mockResolvedValue([photo('a', { place_id: 's1', place_name: 'Ramen Lane' }), photo('b'), photo('c')]);
  const three = album({ photos: ['mia/a.jpg', 'me/b.jpg', 'me/c.jpg'], album: [...album().album!, { id: 'c', photo: 'me/c.jpg', by: 'You', can_remove: true }] });
  api.fetchMyMemories.mockResolvedValue([three]); api.fetchMemory.mockResolvedValue(three);
  api.fetchSavedVenues.mockResolvedValue([{ id: 'v1', name: 'Matcha Kobo', address: '5 Ash St, Sydney NSW 2000', type: 'food', lat: null, lon: null, tags: [], photo_url: null, visited: true }]);
  api.tagAlbumPhoto.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('s3');
  open();
  const page = await openAlbum();
  await userEvent.click(await within(page).findByRole('button', { name: 'Add shops to 2 photos' }));
  const ask = await screen.findByRole('dialog', { name: 'Which shop is this?' });
  await userEvent.click(await within(ask).findByRole('button', { name: /Matcha Kobo/ }));
  // Not saved: it says so, and stays on this photo.
  expect(await within(ask).findByRole('alert')).toBeInTheDocument();
  await userEvent.click(within(ask).getByRole('button', { name: /Matcha Kobo/ }));
  expect(api.tagAlbumPhoto).toHaveBeenLastCalledWith('b', expect.objectContaining({ name: 'Matcha Kobo' }));
  // Straight on to the next one without a shop; after the last, the window is gone.
  await waitFor(() => expect(within(ask).getByText(/^Photo 2 of 2/)).toBeInTheDocument());
  await userEvent.click(within(ask).getByRole('button', { name: 'Skip this one' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Which shop is this?' })).toBeNull());
  expect(api.tagAlbumPhoto).toHaveBeenCalledTimes(2);
});

it('whoever made the album holds a photo, and drags it to the big space (founder, 25 Dec)', async () => {
  const mine = album({ is_own: true, is_member: false, user_id: 'me', stops: [] });
  api.fetchMyMemories.mockResolvedValue([mine]); api.fetchMemory.mockResolvedValue(mine); api.fetchAlbumPhotos.mockResolvedValue([photo('a'), photo('b')]);
  // Two photos side by side, each 100 wide.
  const nth = (el: HTMLElement) => Array.from(el.parentElement?.children ?? []).indexOf(el);
  const spies = [vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) { return 100 * nth(this); }),
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100), vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100)];
  open();
  const page = await openAlbum();
  expect(within(page).queryByRole('button', { name: 'Move photos' })).toBeNull();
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

it('ranking starts from a photo when the album has no shops yet: its shop, then where it goes (founder could not find it, 25 Dec)', async () => {
  const mine = album({ is_own: true, is_member: false, user_id: 'me', stops: [] });
  api.fetchMyMemories.mockResolvedValue([mine]); api.fetchMemory.mockImplementation(async () => api.tagAlbumPhoto.mock.calls.length ? { ...mine, stops: [stop('s9', 'Matcha Kobo')] } : mine); api.fetchAlbumPhotos.mockResolvedValue([photo('a'), photo('b')]);
  api.fetchSavedVenues.mockResolvedValue([{ id: 'v1', name: 'Matcha Kobo', address: '5 Ash St, Sydney NSW 2000', type: 'food', lat: null, lon: null, tags: [], photo_url: null, visited: true }]);
  api.tagAlbumPhoto.mockResolvedValue('s9');
  open();
  const page = await openAlbum();
  await userEvent.click(within(page).getByRole('button', { name: 'Rank the shops' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Add the shop for photo 1 of 1' }));
  await userEvent.click(await screen.findByRole('button', { name: /Matcha Kobo/ }));
  await userEvent.click(await screen.findByRole('button', { name: 'Put Matcha Kobo in S' }));
  expect(api.tagAlbumPhoto).toHaveBeenCalledWith('b', expect.objectContaining({ name: 'Matcha Kobo' }));
  await waitFor(() => expect(api.setAlbumRanking).toHaveBeenLastCalledWith('o1', true, [{ id: 's9', tier: 'S' }]));
});

it('ranks the shops only when whoever made the album wants to, as letters or numbers', async () => {
  const mine = album({ is_own: true, is_member: false, user_id: 'me' });
  api.fetchMyMemories.mockResolvedValue([mine]); api.fetchMemory.mockResolvedValue(mine);
  open();
  const page = await openAlbum();
  expect(within(page).queryByText('The ranking')).toBeNull();
  await userEvent.click(within(page).getByRole('button', { name: 'Rank the shops' }));
  expect(api.setAlbumRanking).toHaveBeenCalledWith('o1', true);
  const put = async (shop: string, tier: string) => { await userEvent.click(await screen.findByRole('button', { name: `Rank ${shop}` })); await userEvent.click(await screen.findByRole('button', { name: `Put ${shop} in ${tier}` })); };
  await put('Ramen Lane', 'A'); await put('The Back Room', 'S');
  await waitFor(() => expect(api.setAlbumRanking).toHaveBeenLastCalledWith('o1', true, [{ id: 's2', tier: 'S' }, { id: 's1', tier: 'A' }]));
  await userEvent.click(screen.getByRole('radio', { name: '1 2 3' }));
  // Not saved: it goes back to what is saved, and says so.
  api.setAlbumRanking.mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(screen.getByRole('button', { name: 'Move The Back Room down' }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(within(screen.getByRole('list', { name: 'Ranking' })).getAllByRole('listitem')[0]).toHaveTextContent('The Back Room');
  await userEvent.click(screen.getByRole('button', { name: "Don't rank this album" }));
  await waitFor(() => expect(screen.queryByText('The ranking')).toBeNull());
  expect(api.setAlbumRanking).toHaveBeenLastCalledWith('o1', false);
});

it('in a ranking every photo has its own shop, and a wrong one can be changed (founder, 25 Dec)', async () => {
  const mine = album({ is_own: true, is_member: false, user_id: 'me', stops: [stop('s1', 'Wrong Cafe')] });
  api.fetchMyMemories.mockResolvedValue([mine]); api.fetchMemory.mockResolvedValue(mine); api.fetchAlbumRanking.mockResolvedValue([{ id: 's1', tier: 'S' }]);
  api.fetchAlbumPhotos.mockResolvedValue([photo('a', { can_remove: true }), photo('b', { place_id: null })]);
  api.fetchSavedVenues.mockResolvedValue([{ id: 'v1', name: 'Matcha Kobo', address: '5 Ash St, Sydney NSW 2000', type: 'food', lat: null, lon: null, tags: [], photo_url: null, visited: true }]);
  open();
  const page = await openAlbum();
  await userEvent.click(await within(page).findByRole('button', { name: /The ranking/ }));
  // One shop in the album does not put it on every photo.
  await userEvent.click(await screen.findByRole('button', { name: 'Add the shop for photo 2 of 2' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Wrong Cafe' }));
  expect(api.moveAlbumPhoto).toHaveBeenCalledWith('b', 's1');
  await userEvent.click(await screen.findByRole('button', { name: 'Photo 2, Wrong Cafe. Change the shop' }));
  await userEvent.click(await screen.findByRole('button', { name: 'No shop' }));
  expect(api.moveAlbumPhoto).toHaveBeenLastCalledWith('b', null);
  // The shop itself was wrong.
  await userEvent.click(await screen.findByRole('button', { name: 'Rank Wrong Cafe' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Wrong shop? Change it' }));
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
  await userEvent.click(await within(page).findByRole('button', { name: /^Open photo 1 of 1, added by you/ }));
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
  await userEvent.click(await within(page).findByRole('button', { name: /The ranking/ }));
  expect(await screen.findByText('Ranked by Mia Chen.')).toBeInTheDocument();
  for (const name of [/^Rank /, /^Move /, /^Put /, /Don't rank/]) expect(screen.queryByRole('button', { name })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(within(page).queryByText('Hold a photo to move it.')).toBeNull();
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
  expect(await screen.findByRole('group', { name: 'Whose photos' })).toBeInTheDocument();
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
