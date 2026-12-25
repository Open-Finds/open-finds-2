import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Ranked } from '../lib/ranking';
import type { AlbumPhoto, FriendActivity } from '../lib/supabase';

const api = vi.hoisted(() => Object.fromEntries(['fetchFriends', 'fetchDiscoverFeed', 'fetchMyMemories', 'fetchMemory', 'fetchAlbumPhotos', 'fetchAlbumFacts', 'fetchReadyPlans', 'setAlbumPlan', 'describeAlbumPhotos', 'moveAlbumPhoto', 'tagAlbumPhoto', 'setAlbumOrder', 'fetchAlbumRankings', 'saveAlbumRanks', 'setAlbumLists', 'changeMemoryPlace', 'editPostComment',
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
/** Everyone's own ranking of the album: `me: 'S s1, A s2'`. */
const ranks = (lists: Record<string, string>, tiers = true, numbers = true) => ({ tiers, numbers, lists: Object.entries(lists).map(([id, list]) => ({ id, list: list.split(', ').filter(Boolean).map((r) => ({ tier: r[0] as Ranked['tier'], id: r.slice(2) })) })) });
const rank = (tier: string, id: string) => ({ id, tier });
const own = { is_own: true, is_member: false, user_id: 'me', display_name: 'Robin' };
const tab = (page: HTMLElement, name: RegExp) => userEvent.click(within(page).getByRole('radio', { name }));
const shop = (page: HTMLElement, name: string | RegExp) => within(within(page).getByRole('region', { name: 'The ranking' })).getByRole('button', { name });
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
  api.fetchMyMemories.mockResolvedValue([album()]); api.fetchMemory.mockResolvedValue(album()); api.fetchAlbumRankings.mockResolvedValue(null);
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

it('one page: cover, name, comments, then Places and All photos (founder, 25 Dec)', async () => {
  use(many(['a', 'b', 'c', 'd', 'e', 'f', 'g'], { comment_count: 2 }));
  api.fetchAlbumPhotos.mockResolvedValue(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => photo(id, { is_own: true, by_name: 'Robin', user_id: 'me', photo: `me/${id}.jpg`, can_remove: true, ...(id === 'a' ? { place_id: 's1', comments: 1, said_by: 'Mia Chen', said: 'That broth' } : {}) })));
  const onPlan = open(), page = await openAlbum();
  expect(within(within(page).getByRole('group', { name: 'Cover' })).getAllByRole('button')).toHaveLength(3);
  expect(await within(page).findByRole('button', { name: /^Ramen Lane.*1 photo, 1 comment/ })).toBeInTheDocument();
  await userEvent.click(await within(page).findByRole('button', { name: 'Comments, 3' }));
  const talk = await screen.findByRole('dialog', { name: 'Comments' });
  await userEvent.click(within(talk).getByRole('button', { name: /That broth/ }));
  expect(await screen.findByRole('dialog', { name: 'Ramen Lane' })).toBeInTheDocument();
  await userEvent.click(within(screen.getByRole('dialog', { name: 'Ramen Lane' })).getByRole('button', { name: 'Close' }));
  await userEvent.click(within(talk).getByRole('button', { name: 'Close' }));
  await tab(page, /^All photos 7/);
  const every = within(page).getByRole('list', { name: 'Photos' });
  expect(within(every).getAllByRole('button', { name: /^Open photo/ })).toHaveLength(7); expect(within(every).getAllByRole('button', { name: /no shop$/ })).toHaveLength(6);
  expect(within(every).getByLabelText('Add photos and videos to this memory')).toBeInTheDocument();
  await tab(page, /^Places 2/);
  await userEvent.click(within(page).getByRole('button', { name: /^Go again/ }));
  expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ name: 'Ramen Lane' }), [expect.objectContaining({ name: 'The Back Room' })]);
});

it('a shop added by accident is removed in one tap, and can be put back (founder, 25 Dec)', async () => {
  use(album(own)); api.fetchAlbumRankings.mockResolvedValue(ranks({}));
  open();
  const places = await openAlbum();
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
  const page = await openAlbum(); await tab(page, /^All photos/);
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
  const page = await openAlbum(); await tab(page, /^All photos/);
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
  await userEvent.click(screen.getByRole('button', { name: 'More for this photo' })); await userEvent.click(await screen.findByRole('button', { name: 'Share this photo' }));
  expect(await screen.findByText('Saved to your downloads.')).toBeInTheDocument();
});

it('tags one photo after another without waiting, and says so when one is not saved (founder: laggy, 25 Dec)', async () => {
  use(many(['b', 'c', 'd'])); api.fetchAlbumPhotos.mockResolvedValue([photo('b'), photo('c'), photo('d')]); api.fetchSavedVenues.mockResolvedValue([matcha]);
  const saves: { ok: (id: string) => void; no: () => void }[] = [];
  api.tagAlbumPhoto.mockImplementation(() => new Promise((ok, no) => saves.push({ ok, no: () => no(new Error('offline')) })));
  open();
  const page = await openAlbum();
  await userEvent.click(await within(page).findByRole('button', { name: '3 photos have no shop yet. Add them' }));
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
  const nth = (el: HTMLElement) => Array.from(el.parentElement?.children ?? []).filter((x) => (x as HTMLElement).dataset.photo).indexOf(el);
  const spies = [vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) { return 100 * nth(this); }),
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100), vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100)];
  open();
  const page = await openAlbum(); await tab(page, /^All photos/);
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
  use(many(['a', 'b', 'c'], { ...own, stops: shops, people: [] })); api.fetchAlbumRankings.mockResolvedValue(ranks({}));
  api.fetchAlbumPhotos.mockResolvedValue(['a', 'b', 'c'].map((id, i) => photo(id, { is_own: true, can_remove: true, place_id: shops[i].id })));
  open();
  const page = await openAlbum(), bar = await within(page).findByRole('group', { name: "You haven't ranked these yet" });
  // A shop nobody took a photo at stays out of it. On my own there are no names to choose from.
  expect(within(bar).getAllByRole('button', { name: /^Rank (?!now)/ })).toHaveLength(3); expect(within(page).queryByRole('group', { name: 'Whose ranking' })).toBeNull();
  await userEvent.click(within(bar).getByRole('button', { name: 'Rank now' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Put Ramen Lane in A' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Put The Back Room in A' }));
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'Which was better?' })).getByRole('button', { name: 'The Back Room' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Put Matcha Kobo in S' }));
  await waitFor(() => expect(api.saveAlbumRanks).toHaveBeenLastCalledWith('o1', [rank('S', 's3'), rank('A', 's2'), rank('A', 's1')]));
  expect(within(page).queryByRole('button', { name: 'Rank now' })).toBeNull();
  // The window moves one too; one that isn't saved goes back.
  await tab(page, /^1 2 3$/);
  await userEvent.click(shop(page, 'Ramen Lane, number 3'));
  await userEvent.click(await screen.findByRole('button', { name: 'Move up one' }));
  // It stays open, so a comment half written is not lost.
  expect(await screen.findByText('Your number 2 of 3')).toBeInTheDocument();
  api.saveAlbumRanks.mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(screen.getByRole('button', { name: 'Move down one' }));
  expect(await within(screen.getByRole('dialog', { name: 'Ramen Lane' })).findByRole('alert')).toBeInTheDocument(); expect(screen.getByText('Your number 2 of 3')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'More for this photo' })); await userEvent.click(await screen.findByRole('button', { name: 'Take off my ranking' }));
  await waitFor(() => expect(api.saveAlbumRanks).toHaveBeenLastCalledWith('o1', [rank('S', 's3'), rank('A', 's2')]));
});

it('a list with only numbers asks which was better, and never for a letter (founder, 25 Dec)', async () => {
  use(many(['a', 'b', 'c'], { ...own, stops: [stop('s1', 'Ramen Lane'), stop('s2', 'The Back Room'), stop('s3', 'Matcha Kobo')], people: [] })); api.fetchAlbumRankings.mockResolvedValue(ranks({}, false));
  api.fetchAlbumPhotos.mockResolvedValue(['a', 'b', 'c'].map((id, i) => photo(id, { is_own: true, can_remove: true, place_id: `s${i + 1}` })));
  open();
  const page = await openAlbum();
  await userEvent.click(await within(page).findByRole('button', { name: 'Rank now' }));
  for (const better of ['The Back Room', 'Ramen Lane']) await userEvent.click(within(await screen.findByRole('dialog', { name: 'Which was better?' })).getByRole('button', { name: better }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Which was better?' })).toBeNull());
  expect(within(within(page).getByRole('list', { name: 'Ranking' })).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['The Back Room, number 1', 'Ramen Lane, number 2', 'Matcha Kobo, number 3']);
  expect(screen.queryByRole('button', { name: /^Put / })).toBeNull();
});

it('everyone has their own ranking on the same list, side by side (founder, 25 Dec)', async () => {
  use(album({ stops: [stop('s1', 'Ramen Lane'), stop('s2', 'The Back Room'), stop('s3', 'Matcha Kobo')], people: [{ id: 'me', name: 'Robin' }, { id: 'ari', name: 'Ari Lee' }] }));
  api.fetchAlbumRankings.mockResolvedValue(ranks({ mia: 'S s1, B s2', me: 'S s2, A s1', gone: 'S s3' }));
  api.fetchAlbumPhotos.mockResolvedValue([photo('a', { place_id: 's1' }), photo('b', { place_id: 's2' })]);
  open();
  const page = await openAlbum(), cover = await within(page).findByRole('group', { name: 'The best shops' }), covers = () => within(cover.isConnected ? cover : within(page).getByRole('group', { name: 'The best shops' })).getAllByRole('button').map((b) => b.getAttribute('aria-label'));
  // Letters: each shop once in a row, with everyone who put it there. No numbers on the cover.
  expect(covers()).toEqual(['In S for you: The Back Room', 'In S for Mia Chen: Ramen Lane']);
  expect(shop(page, 'Ramen Lane, in S for Mia Chen')).toBeInTheDocument(); expect(shop(page, 'Ramen Lane, in A for you')).toBeInTheDocument();
  await tab(page, /^1 2 3$/);
  expect(covers()).toEqual(['1st for you: The Back Room', '1st for Mia Chen: Ramen Lane']);
  const rows = within(within(page).getByRole('list', { name: "Everyone's ranking" })).getAllByRole('listitem');
  // Me first, whoever hasn't ranked anything last.
  expect(within(rows[0]).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['You, number 1: The Back Room', 'Mia Chen, number 1: Ramen Lane']); expect(within(rows[0]).getByText('Not yet')).toBeInTheDocument();
  // One person's list. Theirs is not mine to move.
  await userEvent.click(within(page).getByRole('button', { name: 'Mia Chen' }));
  expect(covers()).toEqual(['1st: Ramen Lane', '2nd: The Back Room']);
  expect(page.querySelector('[data-shop]')).toBeNull(); expect(within(page).queryByText(/^Hold/)).toBeNull();
  await userEvent.click(within(page).getByRole('button', { name: 'Ari Lee' })); expect(within(page).getByText("Ari hasn't ranked anything yet.")).toBeInTheDocument();
  // In the window: where everyone has it, and my own to change.
  await userEvent.click(within(page).getByRole('button', { name: 'Everyone' })); await userEvent.click(shop(page, 'Mia Chen, number 1: Ramen Lane'));
  const win = await screen.findByRole('dialog', { name: 'Ramen Lane' });
  expect(within(within(win).getByRole('region', { name: 'Ranking' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['2ndYou', '1stMia', '?Ari, not ranked yet']);
  await userEvent.click(within(win).getByRole('button', { name: 'Move up one' }));
  expect(api.saveAlbumRanks).toHaveBeenLastCalledWith('o1', [rank('S', 's1'), rank('S', 's2')]);
});

it('a long list stops at five until all of it is asked for, and a swipe changes the list', async () => {
  const shops = Array.from({ length: 7 }, (_, i) => stop(`s${i + 1}`, `Shop ${i + 1}`));
  use(album({ stops: shops })); api.fetchAlbumRankings.mockResolvedValue(ranks({ mia: shops.map((s) => `A ${s.id}`).join(', ') }));
  open();
  const page = await openAlbum(), row = await within(page).findByRole('list', { name: 'Ranking' });
  fireEvent.touchStart(row, { touches: [{ clientX: 250, clientY: 100 }] }); fireEvent.touchEnd(row, { changedTouches: [{ clientX: 240, clientY: 300 }] });
  expect(within(page).getByRole('radio', { name: 'S A B C D' })).toBeChecked();
  fireEvent.touchStart(row, { touches: [{ clientX: 250, clientY: 100 }] }); fireEvent.touchEnd(row, { changedTouches: [{ clientX: 90, clientY: 110 }] });
  const all = within(page).getByRole('list', { name: "Everyone's ranking" });
  expect(within(all).getAllByRole('listitem')).toHaveLength(5);
  await userEvent.click(within(page).getByRole('button', { name: 'See all 7' })); expect(within(all).getAllByRole('listitem')).toHaveLength(7);
});

it('the three dots turn either list on or off, and ask before deleting (founder, 25 Dec)', async () => {
  use(album(own)); api.fetchAlbumRankings.mockResolvedValue(ranks({ me: 'S s1' }, true, false));
  open();
  const page = await openAlbum();
  // Only one list: nothing to swipe to.
  expect(await within(page).findByRole('region', { name: 'The ranking' })).toBeInTheDocument(); expect(within(page).queryByRole('radio', { name: '1 2 3' })).toBeNull();
  await userEvent.click(within(page).getByRole('button', { name: 'Album options' }));
  let box = await screen.findByRole('dialog', { name: 'Album options' });
  await userEvent.click(within(box).getByRole('button', { name: 'Number list' }));
  api.setAlbumLists.mockRejectedValueOnce(new Error('offline')); await userEvent.click(within(box).getByRole('button', { name: 'Done' }));
  // Not saved: what I chose is still there.
  expect(await within(box).findByRole('alert')).toBeInTheDocument(); expect(within(box).getByRole('button', { name: 'Number list' })).toHaveAttribute('aria-pressed', 'true');
  api.fetchAlbumRankings.mockResolvedValue(ranks({ me: 'S s1' }));
  await userEvent.click(within(box).getByRole('button', { name: 'Done' }));
  expect(api.setAlbumLists).toHaveBeenLastCalledWith('o1', true, true); expect(api.updateMemory).not.toHaveBeenCalled(); expect(api.setMemoryPeople).not.toHaveBeenCalled();
  expect(await within(page).findByRole('radio', { name: '1 2 3' })).toBeInTheDocument();
  // Both off, and closed with the cross: kept too.
  await userEvent.click(within(page).getByRole('button', { name: 'Album options' })); box = await screen.findByRole('dialog', { name: 'Album options' });
  for (const name of ['Number list', 'S tier list']) await userEvent.click(within(box).getByRole('button', { name }));
  api.fetchAlbumRankings.mockResolvedValue(null); await userEvent.click(within(box).getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(within(page).queryByRole('region', { name: 'The ranking' })).toBeNull()); expect(api.setAlbumLists).toHaveBeenLastCalledWith('o1', false, false);
  await userEvent.click(within(page).getByRole('button', { name: 'Album options' })); await userEvent.click(await screen.findByRole('button', { name: 'Delete album' }));
  expect(await screen.findByText('Delete this album for everyone?')).toBeInTheDocument(); expect(api.deleteFriendPost).not.toHaveBeenCalled();
});

it('anyone in the album holds their own shop and drags it where it goes (founder, 25 Dec)', async () => {
  use(many(['a', 'b', 'c'], { stops: [stop('s1', 'Ramen Lane'), stop('s2', 'The Back Room'), stop('s3', 'Matcha Kobo')] }));
  api.fetchAlbumPhotos.mockResolvedValue(['a', 'b', 'c'].map((id, i) => photo(id, { is_own: true, can_remove: true, place_id: `s${i + 1}` })));
  api.fetchAlbumRankings.mockResolvedValue(ranks({ me: 'S s1, S s2', mia: 'S s1' }));
  // Rows 100 high, one for each letter; shops 60 wide, side by side.
  const at = (el: Element) => Array.from(el.parentElement!.children).indexOf(el), box = (x: number, y: number, w: number, h: number) => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, x, y, toJSON: () => ({}) }) as DOMRect;
  const rects = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this instanceof HTMLElement && this.dataset.tier) return box(0, 100 * at(this), 300, 100);
    if (this instanceof HTMLElement && this.dataset.shop && !this.closest('[data-tier]')) return box(0, 100 * at(this), 300, 100);
    if (this instanceof HTMLElement && this.dataset.shop) return box(60 * at(this), 100 * at(this.closest('[data-tier]')!), 60, 90);
    return box(0, 0, 300, 600);
  });
  open();
  const page = await openAlbum(), board = await within(page).findByRole('region', { name: 'The ranking' });
  const drag = async (name: string, x: number, y: number) => {
    const shop = await within(board).findByRole('button', { name });
    fireEvent.pointerDown(shop, { button: 0, clientX: 10, clientY: 10, pointerType: 'touch' });
    await waitFor(() => expect(shop.closest('li')?.className ?? shop.className).toMatch(/opacity-40/));
    fireEvent.pointerMove(window, { clientX: x, clientY: y }); fireEvent.pointerUp(window, { clientX: x, clientY: y }); fireEvent.click(shop);
  };
  await drag('The Back Room, in S for you', 5, 50);
  expect(api.saveAlbumRanks).toHaveBeenLastCalledWith('o1', [rank('S', 's2'), rank('S', 's1')]);
  // From the bar at the bottom straight into a row.
  await drag('Rank Matcha Kobo', 100, 250);
  await waitFor(() => expect(api.saveAlbumRanks).toHaveBeenLastCalledWith('o1', [rank('S', 's2'), rank('S', 's1'), rank('B', 's3')]));
  // Letting go never opens the shop, and a finger that moves first is only scrolling.
  expect(screen.queryByRole('dialog', { name: 'Matcha Kobo' })).toBeNull();
  const calls = api.saveAlbumRanks.mock.calls.length, first = within(board).getByRole('button', { name: 'Ramen Lane, in S for you and Mia Chen' });
  fireEvent.pointerDown(first, { button: 0, clientX: 10, clientY: 10, pointerType: 'touch' }); fireEvent.pointerMove(window, { clientX: 10, clientY: 60 }); fireEvent.pointerMove(window, { clientX: 10, clientY: 450 }); fireEvent.pointerUp(window, { clientX: 10, clientY: 450 });
  expect(api.saveAlbumRanks).toHaveBeenCalledTimes(calls);
  // In the 1, 2, 3 list the whole row is in hand, with its number and letter, and the others wiggle (founder, 25 Dec).
  await tab(page, /^1 2 3$/); await userEvent.click(within(page).getByRole('button', { name: 'You' }));
  const row = within(board).getByRole('button', { name: 'Matcha Kobo, number 3' });
  fireEvent.pointerDown(row, { button: 0, clientX: 10, clientY: 290, pointerType: 'touch' });
  await waitFor(() => expect(document.querySelector('.photo-lifted-card')).toHaveTextContent(/^3Matcha Kobo.*B$/));
  expect(board.querySelectorAll('[data-shop] .photo-wiggle')).toHaveLength(2);
  fireEvent.pointerCancel(window); expect(document.querySelector('.photo-lifted-card')).toBeNull(); expect(board.querySelector('.photo-wiggle')).toBeNull();
  rects.mockRestore();
});

it('a shop with only a video shows a still of it in the ranking (founder, 25 Dec)', async () => {
  writeCached('video-stills', { 'me/v.mp4': 'data:image/jpeg;base64,STILL' });
  use(album({ ...own, people: [], photos: ['me/v.mp4'], album: [{ id: 'v', photo: 'me/v.mp4', by: 'You', can_remove: true }] }));
  api.fetchAlbumPhotos.mockResolvedValue([photo('v', { photo: 'me/v.mp4', place_id: 's1' })]); api.fetchAlbumRankings.mockResolvedValue(ranks({ me: 'S s1' }));
  open();
  const page = await openAlbum(); await within(page).findByRole('region', { name: 'The ranking' });
  expect(shop(page, 'Ramen Lane, in S').querySelector('img')).toHaveAttribute('src', 'data:image/jpeg;base64,STILL');
});

it('a ranked album shows its three best shops at the top: letters, or 1st to 3rd (founder, 25 Dec)', async () => {
  use(album({ ...own, people: [], stops: [stop('s1', 'Ramen Lane'), stop('s2', 'The Back Room'), stop('s3', 'Tide Pool'), stop('s4', 'Matcha Kobo')] }));
  api.fetchAlbumRankings.mockResolvedValue(ranks({ me: 'S s2, S s1, A s4, C s3' }));
  api.fetchAlbumPhotos.mockResolvedValue([photo('a', { place_id: 's1' }), photo('b', { place_id: 's2' })]);
  open();
  const page = await openAlbum(), top = await within(page).findByRole('group', { name: 'The best shops' }), names = () => within(top).getAllByRole('button').map((b) => b.getAttribute('aria-label'));
  expect(names()).toEqual(['In S: The Back Room', 'In S: Ramen Lane', 'In A: Matcha Kobo']);
  await tab(page, /^1 2 3$/); expect(names()).toEqual(['1st: The Back Room', '2nd: Ramen Lane', '3rd: Matcha Kobo']);
  // The winner's own photo, not the album's first. A tap opens it.
  await userEvent.click(within(top).getByRole('button', { name: '1st: The Back Room' }));
  expect(await screen.findByAltText(/^Photo of Late night/)).toHaveAttribute('src', 'https://x.example/me/b.jpg');
});

it('tapping a shop on the ranking opens its photos large, with comments on the one on show (founder, 25 Dec)', async () => {
  use(album({ ...own, people: [] })); api.fetchAlbumRankings.mockResolvedValue(ranks({ me: 'S s1, B s2' }));
  api.fetchAlbumPhotos.mockResolvedValue([photo('a', { place_id: 's1' }), photo('b', { place_id: 's1' })]);
  open();
  const page = await openAlbum(); await within(page).findByRole('region', { name: 'The ranking' });
  await userEvent.click(shop(page, 'Ramen Lane, in S'));
  const win = await screen.findByRole('dialog', { name: 'Ramen Lane' });
  expect(within(win).getByAltText('Photo 1 of 2 of Late night Newtown')).toHaveAttribute('src', 'https://x.example/mia/a.jpg');
  await userEvent.type(within(win).getByRole('textbox', { name: 'Add a comment' }), 'Go early'); await userEvent.click(within(win).getByRole('button', { name: 'Send' }));
  expect(api.addPostComment).toHaveBeenCalledWith('o1', 'Go early', 'a');
  // The next photo has its own comments.
  fireEvent.keyDown(within(win).getByRole('region', { name: /^Photos and videos/ }), { key: 'ArrowRight' });
  await waitFor(() => expect(api.fetchPostComments).toHaveBeenLastCalledWith('o1', 'b'));
  // A new letter shows at once, and one that isn't saved says so here.
  api.saveAlbumRanks.mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(within(win).getByRole('button', { name: 'Put Ramen Lane in A' }));
  expect(await within(win).findByRole('alert')).toBeInTheDocument();
  await userEvent.click(within(win).getByRole('button', { name: 'Close' }));
  // Ranked, though its photos are gone.
  await userEvent.click(shop(page, 'The Back Room, in B'));
  expect(await screen.findByText(/No photo in this album is from here yet/)).toBeInTheDocument();
});

it('a shop on the ranking that was the wrong one is changed there (founder, 25 Dec)', async () => {
  use(album({ ...own, stops: [stop('s1', 'Wrong Cafe')] })); api.fetchAlbumRankings.mockResolvedValue(ranks({ me: 'S s1' }));
  api.fetchAlbumPhotos.mockResolvedValue([photo('a', { place_id: 's1' })]); api.fetchSavedVenues.mockResolvedValue([matcha]);
  open();
  const page = await openAlbum(); await within(page).findByRole('region', { name: 'The ranking' });
  await userEvent.click(shop(page, /^Wrong Cafe/));
  await userEvent.click(await screen.findByRole('button', { name: 'More for this photo' })); await userEvent.click(await screen.findByRole('button', { name: 'Wrong shop on all its photos' }));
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
  await userEvent.click(await within(page).findByRole('button', { name: /^Open cover photo 2, added by you/ }));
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

it('mates change only their own ranking; a friend outside the album only looks (founder, 25 Dec)', async () => {
  api.fetchAlbumRankings.mockResolvedValue(ranks({ mia: 'S s1' }));
  open();
  const page = await openAlbum(); await within(page).findByRole('region', { name: 'The ranking' });
  await userEvent.click(shop(page, 'Ramen Lane, in S for Mia Chen'));
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'Ramen Lane' })).getByRole('button', { name: 'Put Ramen Lane in B' }));
  expect(api.saveAlbumRanks).toHaveBeenLastCalledWith('o1', [rank('B', 's1')]);
  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  await tab(page, /^All photos/); expect(within(page).queryByText('Hold a photo to move it.')).toBeNull();
  await userEvent.click(within(page).getByRole('button', { name: 'Album options' })); const box = await screen.findByRole('dialog', { name: 'Album options' });
  expect(within(box).queryByRole('button', { name: /list|Delete/ })).toBeNull(); expect(within(box).getByRole('button', { name: 'Leave album' })).toBeInTheDocument();
});

it('a friend outside the album sees the ranking, with nothing to change', async () => {
  const theirs = album({ is_member: false, shared: true, people: [{ id: 'ari', name: 'Ari Lee' }], album: [{ id: 'a', photo: 'mia/a.jpg', by: 'Mia Chen', can_remove: false }], photos: ['mia/a.jpg'] });
  api.fetchMyMemories.mockResolvedValue([]); api.fetchDiscoverFeed.mockResolvedValue([theirs]); api.fetchMemory.mockResolvedValue(theirs);
  api.fetchAlbumPhotos.mockResolvedValue([photo('a', { place_id: 's1', can_remove: false })]); api.fetchAlbumRankings.mockResolvedValue(ranks({ mia: 'S s1' }));
  open();
  const page = await openAlbum(); await within(page).findByRole('region', { name: 'The ranking' });
  await userEvent.click(shop(page, 'Ramen Lane, in S'));
  expect(within(await screen.findByRole('dialog', { name: 'Ramen Lane' })).getByRole('region', { name: 'Ranking' })).toHaveTextContent('SMia');
  for (const name of [/^Put /, /^Move /, /^Rank /, /Change the shop/, 'Album options']) expect(screen.queryByRole('button', { name })).toBeNull();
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
  expect(within(form).getByRole('textbox', { name: /^Name/ })).toHaveValue('Dinner with the crew');
  expect(within(form).getByRole('button', { name: 'Mia Chen' })).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(within(form).getByRole('button', { name: 'Add photos later' }));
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

it('a new album: one window, a shop and a letter for each photo, then it is there (founder, 25 Dec)', async () => {
  photos.uploadPostPhotos.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(['me/1.jpg', 'me/2.jpg', 'me/3.jpg']); api.createMemory.mockResolvedValue('o1'); api.fetchSavedVenues.mockResolvedValue([matcha]);
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'New album' }));
  const box = await screen.findByRole('dialog', { name: 'New album' });
  await userEvent.click(within(box).getByRole('button', { name: 'Mia Chen' })); expect(within(box).getByText('Only Mia Chen and you can see it.')).toBeInTheDocument();
  await userEvent.click(within(box).getByRole('switch', { name: 'Share with all your friends' }));
  const files = ['1.jpg', '2.jpg', '3.jpg'].map((n) => new File(['x'], n, { type: 'image/jpeg' }));
  await userEvent.upload(within(box).getByLabelText('Choose photos and videos'), files);
  const step = await screen.findByRole('dialog', { name: 'Which shop?' });
  await userEvent.click(await within(step).findByRole('button', { name: /Matcha Kobo/ }));
  await userEvent.click(await within(step).findByRole('button', { name: 'Put Matcha Kobo in A' }));
  // The next photo: the same shop is one tap, and is not asked for a letter twice.
  expect(within(step).getByText('2 of 3')).toBeInTheDocument();
  await userEvent.click(within(step).getByRole('button', { name: /^Same as last/ }));
  expect(within(step).getByText('3 of 3')).toBeInTheDocument(); expect(api.createMemory).not.toHaveBeenCalled();
  api.fetchMyMemories.mockResolvedValue([album({ ...own, stops: [stop('s9', 'x')].map((x) => ({ ...x, name: 'Matcha Kobo', address: '5 Ash St, Sydney NSW 2000' })) })]);
  await userEvent.click(within(step).getByRole('button', { name: 'Skip this photo' }));
  // Not sent: nothing chosen is lost, and trying again makes one album.
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  api.setAlbumLists.mockRejectedValueOnce(new Error('offline')); await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText(/album is made, but its shops/)).toBeInTheDocument(); await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(api.saveAlbumRanks).toHaveBeenCalledWith('o1', [rank('A', 's9')]));
  expect(api.createMemory).toHaveBeenCalledTimes(1);
  // No name: the app gives it one.
  expect(api.createMemory).toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringMatching(/day (in|out)/), shared: true, people: ['mia'], places: [expect.objectContaining({ name: 'Matcha Kobo' })] }));
  expect(api.setAlbumLists).toHaveBeenLastCalledWith('o1', true, false);
  const taken = '2026-12-20T08:10:00.000Z';
  expect(api.describeAlbumPhotos.mock.calls).toEqual([[['me/1.jpg', 'me/2.jpg'], [taken, taken], 's9'], [['me/3.jpg'], [taken], null]]);
  expect(await screen.findByRole('dialog', { name: 'Late night Newtown' })).toBeInTheDocument();
});

it('a new photo collection asks for no shops, and a number list for the best first', async () => {
  photos.uploadPostPhotos.mockResolvedValue(['me/1.jpg', 'me/2.jpg']); api.createMemory.mockResolvedValue('o1'); api.fetchSavedVenues.mockResolvedValue([matcha, { ...matcha, id: 'v2', name: 'Tide Pool', address: '9 Sea St' }]);
  const files = ['1.jpg', '2.jpg'].map((n) => new File(['x'], n, { type: 'image/jpeg' }));
  open();
  const begin = async (kind: string) => { await userEvent.click(await screen.findByRole('button', { name: 'New album' })); const box = await screen.findByRole('dialog', { name: 'New album' }); await userEvent.click(within(box).getByRole('button', { name: kind })); await userEvent.upload(within(box).getByLabelText('Choose photos and videos'), files); };
  await begin('Photos');
  await userEvent.click(await screen.findByRole('button', { name: 'Make the album' }));
  await waitFor(() => expect(api.describeAlbumPhotos).toHaveBeenCalledWith(['me/1.jpg', 'me/2.jpg'], expect.anything(), null)); expect(api.setAlbumLists).not.toHaveBeenCalled();
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'Late night Newtown' })).getByRole('button', { name: 'Back' }));
  await begin('1 2 3 list');
  const step = await screen.findByRole('dialog', { name: 'Which shop?' });
  await userEvent.click(await within(step).findByRole('button', { name: /Matcha Kobo/ })); await userEvent.click(await within(step).findByRole('button', { name: /Tide Pool/ }));
  // The last photo's shop was a new one: it is in the list too.
  const best = await screen.findByRole('dialog', { name: 'Best first' });
  expect(within(within(best).getByRole('list', { name: 'Ranking' })).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Matcha Kobo, number 1', 'Tide Pool, number 2']);
  await userEvent.click(within(best).getByRole('button', { name: 'Make the album' }));
  await waitFor(() => expect(api.setAlbumLists).toHaveBeenCalledWith('o1', false, true));
});

it('Album options can take out a mate who is no longer a friend', async () => {
  use(album({ ...own, people: [{ id: 'mia', name: 'Mia Chen' }, { id: 'ari', name: 'Ari Lee' }] }));
  open();
  await userEvent.click(within(await openAlbum()).getByRole('button', { name: 'Album options' })); const box = await screen.findByRole('dialog', { name: 'Album options' });
  await userEvent.click(within(box).getByRole('button', { name: 'Ari Lee' })); await userEvent.click(within(box).getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(api.setMemoryPeople).toHaveBeenCalledWith('o1', ['mia']));
});
