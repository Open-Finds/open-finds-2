import { useState } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Ranked } from '../lib/ranking';
import type { AlbumPhoto, FriendActivity } from '../lib/supabase';

const api = vi.hoisted(() => Object.fromEntries(['fetchFriends', 'fetchDiscoverFeed', 'fetchMyMemories', 'fetchMemory', 'fetchAlbumPhotos', 'fetchAlbumFacts', 'fetchReadyPlans', 'fetchAlbumPeople', 'tagPhotoMate', 'fetchPhotosOfMe', 'fetchAlbumHighlights', 'setAlbumPlan', 'describeAlbumPhotos', 'moveAlbumPhotos', 'copyAlbumPhotos', 'moveAlbumPhoto', 'tagAlbumPhoto', 'setAlbumOrder', 'fetchPhotoSizes', 'savePhotoSizes', 'fetchAlbumRankings', 'saveAlbumRanks', 'setAlbumLists', 'changeMemoryPlace', 'editPostComment',
  'setPhotoLiked', 'createMemory', 'addMemoryPhotos', 'addMemoryPlace', 'removeMemoryItem', 'setMemoryPeople', 'updateMemory', 'leaveMemory', 'deleteFriendPost', 'reportFriendPost', 'setPostLiked', 'fetchPostComments', 'addPostComment',
  'copyVenueToLibrary', 'fetchSavedVenues', 'insertSavedVenue', 'updateSavedVenue', 'fetchFriendsRatings', 'fetchSuggestedVenues', 'fetchCollections', 'fetchActivitySharing'].map((n) => [n, vi.fn()])));
const photos = vi.hoisted(() => ({ readyMedia: vi.fn(), smallerPhoto: vi.fn(), uploadPostPhotos: vi.fn(), removePostPhotos: vi.fn(), copyPostPhotos: vi.fn(), postPhotoLinks: vi.fn() }));
const share = vi.hoisted(() => ({ sharePhoto: vi.fn(), sharePicture: vi.fn(), drawRecap: vi.fn() }));
vi.mock('../lib/postPhotos', () => ({ PHOTOS_AT_ONCE: 20, isVideo: (name: string) => /\.mp4$/.test(name), ...photos }));
vi.mock('../lib/sharePicture', () => ({ sharePhoto: share.sharePhoto, sharePicture: share.sharePicture }));
vi.mock('../lib/recapPicture', () => ({ drawRecap: share.drawRecap }));
vi.mock('../lib/photoTime', () => ({ takenAt: async () => '2026-12-20T08:10:00.000Z' }));
vi.mock('../lib/supabase', () => ({ ACTIVITY_PAGE: 30, ALBUM_PHOTOS_PAGE: 200, POST_MAX: 1000, MEMORY_TITLE_MAX: 80, MEMORY_PLACES_MAX: 12, ALBUM_PLACES_MAX: 50, MEMORY_PHOTOS_MAX: 50, COMMENT_MAX: 300, ...api }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'me', user_metadata: {} } }, displayName: 'Robin' }) }));
import { AlbumsPage } from './Albums';
import { DiscoverFeed } from '../components/DiscoverFeed';
import { resetCacheForTests, writeCached } from '../lib/cache';

const stop = (id: string, name: string, is_mine = false) => ({ id, can_remove: true, place_id: null, name, address: '1 King St, Newtown NSW 2042', type: 'food' as const, lat: null, lon: null, tags: [], photo_url: null, note: null, is_mine });
const album = (over: Partial<FriendActivity> = {}): FriendActivity => ({
  item_id: 'o1', user_id: 'mia', display_name: 'Mia Chen', kind: 'post', happened_at: '2026-12-21T09:00:00Z', dated: true, place_id: null, name: 'x', address: '', type: 'food', lat: null, lon: null, tags: [], photo_url: null, rating: null,
  is_mine: false, body: null, event_date: null, is_own: false, is_member: true, title: 'Late night Newtown', shared: false, people: [{ id: 'me', name: 'Robin' }], stops: [stop('s1', 'Ramen Lane'), stop('s2', 'The Back Room', true)],
  photos: ['mia/a.jpg', 'me/b.jpg'], album: [{ id: 'a', photo: 'mia/a.jpg', by: 'Mia Chen', can_remove: false }, { id: 'b', photo: 'me/b.jpg', by: 'You', can_remove: true }], ...over });
const photo = (id: string, over: Partial<AlbumPhoto> = {}): AlbumPhoto => ({ id, post_id: 'o1', title: 'Late night Newtown', photo: id === 'a' ? 'mia/a.jpg' : `me/${id}.jpg`, user_id: id === 'a' ? 'mia' : 'me', by_name: id === 'a' ? 'Mia Chen' : 'Robin', is_own: id !== 'a',
  taken_at: '2026-12-20T08:10:00Z', added_at: '2026-12-21T00:00:00Z', place_id: null, place_name: null, place_address: null, likes: 0, liked: false, comments: 0, said_by: null, said: null, can_remove: id !== 'a', shared: false, maker: 'Mia Chen', ...over });
const you = { side: 'albums' as const, onSide: vi.fn() };
const open = () => { const onPlan = vi.fn(); render(<AlbumsPage you={you} onPlan={onPlan} />); return onPlan; };
/** Someone who only sees the album in their friends' feed. */
function Outside() { const [id, setId] = useState<string | null>(null); return <DiscoverFeed mine={false} userId="me" friends={[]} friendIds="mia" hasFriends refresh={0} openId={id} onOpen={setId} onFriends={vi.fn()} onPlan={vi.fn()} unreadCount={0} />; }
/** Everyone's own ranking of the album: `me: 'S s1, A s2'`. */
const ranks = (lists: Record<string, string>, tiers = true, numbers = true) => ({ tiers, numbers, lists: Object.entries(lists).map(([id, list]) => ({ id, list: list.split(', ').filter(Boolean).map((r) => ({ tier: r[0] as Ranked['tier'], id: r.slice(2) })) })) });
const rank = (tier: string, id: string) => ({ id, tier });
const own = { is_own: true, is_member: false, user_id: 'me', display_name: 'Robin' };
const tab = (page: HTMLElement, name: RegExp) => userEvent.click(within(page).getByRole('radio', { name }));
/** Taps a widget on the album's page, and gives what it opens. */
const tapFor = async (page: HTMLElement, button: RegExp, opens: string) => { await userEvent.click(await within(page).findByRole('button', { name: button })); return screen.findByRole('dialog', { name: opens }); };
const ranking = (page: HTMLElement) => tapFor(page, /^(See the whole ranking|Ranking\.)/, 'Ranking');
const places = (page: HTMLElement) => tapFor(page, /^Places/, 'Places');
const every = (page: HTMLElement) => tapFor(page, /^All photos/, 'All photos');
const shut = async (win: HTMLElement) => { await userEvent.click(within(win).getByRole('button', { name: 'Close' })); await waitFor(() => expect(win).not.toBeInTheDocument()); };
/** What the ranking widget shows, without opening it. */
const best = (page: HTMLElement) => within(page).getByRole('button', { name: /^See the whole ranking/ }).getAttribute('aria-label')!.replace('See the whole ranking. ', '').split(', ');
const shop = (page: HTMLElement, name: string | RegExp) => within(within(page).getByRole('region', { name: 'The ranking' })).getByRole('button', { name });
const many = (ids: string[], over: Partial<FriendActivity> = {}) => album({ photos: ids.map((id) => `me/${id}.jpg`), album: ids.map((id) => ({ id, photo: `me/${id}.jpg`, by: 'You', can_remove: true })), ...over });
const matcha = { id: 'v1', name: 'Matcha Kobo', address: '5 Ash St, Sydney NSW 2000', type: 'food', lat: null, lon: null, tags: [], photo_url: null, visited: true };
/** One only I am in is under My albums. */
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

it('shows albums newest first, without the feed’s buttons or friends’ own ones', async () => {
  api.fetchMyMemories.mockResolvedValue([album(), album({ item_id: 'o2', title: 'Beach day' })]);
  open();
  expect(await screen.findByRole('list', { name: 'More albums' })).toHaveTextContent('Beach day');
  expect(api.fetchDiscoverFeed).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Free days' })).toBeNull();
});

it('an album is one screen of photos and widgets, and each opens (founder, 26 Dec)', async () => {
  use(many(['a', 'b', 'c', 'd', 'e', 'f', 'g'], { comment_count: 2, body: 'Only after ten.' }));
  api.fetchAlbumPhotos.mockResolvedValue(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => photo(id, { is_own: true, by_name: 'Robin', user_id: 'me', photo: `me/${id}.jpg`, can_remove: true, ...(id === 'a' ? { place_id: 's1', comments: 1, said_by: 'Mia Chen', said: 'That broth' } : {}) })));
  const onPlan = open(), page = await openAlbum();
  // No ranking: a big photo, what was said, then two more.
  expect(within(page).getAllByRole('button', { name: /^Open cover photo/ })).toHaveLength(3); expect(within(page).queryByRole('region', { name: 'Ranking' })).toBeNull();
  const said = await within(page).findByRole('button', { name: 'Comments, 3' }); expect(said).toHaveTextContent('Mia Chen: That broth');
  await userEvent.click(said);
  const talk = await screen.findByRole('dialog', { name: 'Comments' });
  // Straight to its comments.
  await userEvent.click(within(talk).getByRole('button', { name: /That broth/ }));
  const win = await screen.findByRole('dialog', { name: 'Ramen Lane' }); expect(within(win).getByRole('region', { name: 'Comments on this photo' })).toBeInTheDocument();
  await shut(win); await shut(talk);
  const about = await tapFor(page, /^About this album/, 'Late night Newtown'); expect(about).toHaveTextContent('Only after ten.'); await shut(about);
  const all = await every(page), list = within(all).getByRole('list', { name: 'Photos' });
  expect(within(list).getAllByRole('button', { name: /^Open photo/ })).toHaveLength(7); expect(within(list).getAllByRole('button', { name: /no shop$/ })).toHaveLength(6);
  expect(within(all).getByLabelText('Add photos and videos to this album')).toBeInTheDocument();
  await userEvent.click(within(all).getByRole('button', { name: 'Back' }));
  await userEvent.click(within(await places(page)).getByRole('button', { name: /^Go again/ }));
  expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ name: 'Ramen Lane' }), [expect.objectContaining({ name: 'The Back Room' })]);
});

it('a shop added by accident is removed in one tap, and can be put back (founder, 25 Dec)', async () => {
  use(album(own)); api.fetchAlbumRankings.mockResolvedValue(ranks({}));
  open();
  const list = await places(await openAlbum());
  const extra = await within(list).findByRole('region', { name: 'No photos here yet' });
  expect(within(extra).getAllByRole('button', { name: /^Remove/ })).toHaveLength(1);
  let done = () => {};
  api.removeMemoryItem.mockImplementationOnce(() => new Promise<void>((ok) => { done = ok; }));
  await userEvent.click(within(extra).getByRole('button', { name: 'Remove The Back Room' }));
  // Gone at once, before it is saved.
  expect(within(list).queryByText('The Back Room')).toBeNull();
  expect(api.removeMemoryItem).toHaveBeenCalledWith('s2');
  await userEvent.click(within(list).getByRole('button', { name: 'Undo' })); expect(api.addMemoryPlace).not.toHaveBeenCalled();
  done();
  await waitFor(() => expect(api.addMemoryPlace).toHaveBeenCalledWith('o1', expect.objectContaining({ name: 'The Back Room' })));
  // One with photos asks first, and one that can't be removed says so.
  await userEvent.click(within(list).getByRole('button', { name: 'More for Ramen Lane' }));
  api.removeMemoryItem.mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(await screen.findByRole('button', { name: 'Remove from this album' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Remove shop' }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Remove shop' }));
  await waitFor(() => expect(within(list).queryByText('Ramen Lane')).toBeNull());
});

it('asks where new photos were taken, and sends when and where with them', async () => {
  photos.uploadPostPhotos.mockResolvedValue(['me/c.jpg']);
  open();
  const page = await every(await openAlbum());
  await userEvent.upload(within(page).getByLabelText('Add photos and videos to this album'), [new File(['x'], 'c.jpg', { type: 'image/jpeg' })]);
  expect(api.addMemoryPhotos).not.toHaveBeenCalled();
  const look = await screen.findByRole('dialog', { name: 'Add photos' });
  await userEvent.click(within(look).getByRole('button', { name: 'The Back Room' }));
  await userEvent.click(await within(look).findByRole('button', { name: 'Add it to the album' }));
  await waitFor(() => expect(api.describeAlbumPhotos).toHaveBeenCalledWith(['me/c.jpg'], ['2026-12-20T08:10:00.000Z'], 's2'));
  expect(await within(page).findByText('Photo added')).toBeInTheDocument();
});

it('a photo can be cropped or left out before it goes in (founder, 25 Dec)', async () => {
  photos.uploadPostPhotos.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(['me/c.jpg']);
  const small = new Blob(['cropped']); photos.smallerPhoto.mockResolvedValue(small);
  open();
  const page = await every(await openAlbum());
  await userEvent.upload(within(page).getByLabelText('Add photos and videos to this album'), ['c.jpg', 'd.jpg'].map((n) => new File(['x'], n, { type: 'image/jpeg' })));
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
  expect(photos.uploadPostPhotos).toHaveBeenLastCalledWith('me', [small], undefined, expect.any(Function));
});

it('loves a photo, takes it back when it can’t be saved, and moves mine to its place', async () => {
  open();
  const page = await openAlbum();
  await userEvent.click(await within(page).findByRole('button', { name: /added by you/ }));
  // The words that came with the photo are on it; a tap clears them.
  expect(await screen.findByText(/^You · Sun 20 Dec( 2026)?, /)).toBeInTheDocument();
  api.setPhotoLiked.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(await screen.findByRole('button', { name: 'Love this photo, 0' }));
  expect(api.setPhotoLiked).toHaveBeenCalledWith('b', true);
  await userEvent.click(await screen.findByRole('button', { name: 'Love this photo, 1' }));
  expect(await screen.findByText(/could not be saved/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Love this photo, 1' })).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(screen.getByRole('button', { name: 'Add the shop' }));
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'Which shop is this?' })).getByRole('button', { name: 'Ramen Lane' }));
  expect(api.moveAlbumPhoto).toHaveBeenCalledWith('b', 's1');
  expect(await screen.findByRole('button', { name: 'Ramen Lane, about this shop' })).toBeInTheDocument();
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
  // The one used last comes first on the line (founder, 26 Dec).
  expect(within(within(tags).getByRole('group', { name: 'In this album' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Matcha Kobo', 'Ramen Lane', 'The Back Room']);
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
  const page = await every(await openAlbum());
  const second = await within(page).findByRole('button', { name: /^Open photo 2 of 2/ });
  fireEvent.pointerDown(second, { button: 0, clientX: 150, clientY: 50, pointerType: 'touch' });
  // Held long enough it comes loose, and letting go somewhere else moves it: nothing opens, and there is no Done.
  await waitFor(() => expect(page.querySelectorAll('.photo-wiggle')).toHaveLength(1));
  fireEvent.pointerMove(window, { clientX: 50, clientY: 50, pointerType: 'touch' });
  await waitFor(() => expect(within(page).getAllByRole('button', { name: /^Open photo/ })[0].closest('li')).toHaveAttribute('data-photo', 'b'));
  api.setAlbumOrder.mockRejectedValueOnce(new Error('offline'));
  fireEvent.pointerUp(window, { clientX: 50, clientY: 50, pointerType: 'touch' }); fireEvent.click(second);
  expect(page.querySelectorAll('.photo-wiggle')).toHaveLength(0); expect(screen.queryByRole('button', { name: /^Love this/ })).toBeNull(); expect(screen.queryByRole('button', { name: 'Select photos' })).toBeNull();
  const first = () => within(page).getAllByRole('button', { name: /^(Open|Move|Swap with|Chosen) photo/ })[0].closest('li')!.dataset.photo;
  // Not saved: it goes back, and says so.
  expect(await within(page).findByRole('alert')).toHaveTextContent('could not be moved'); expect(first()).toBe('a');
  // Without dragging: tap two. It is saved at once, with Undo.
  await userEvent.click(within(page).getByRole('button', { name: 'More for all photos' })); await userEvent.click(await screen.findByRole('button', { name: 'Rearrange photos' }));
  await userEvent.click(await within(page).findByRole('button', { name: 'Move photo 1 of 2' })); await userEvent.click(within(page).getByRole('button', { name: 'Swap with photo 2 of 2' }));
  await waitFor(() => expect(api.setAlbumOrder).toHaveBeenLastCalledWith('o1', ['b', 'a']));
  expect(await within(page).findByText('Photo moved')).toBeInTheDocument();
  await userEvent.click(within(page).getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(api.setAlbumOrder).toHaveBeenLastCalledWith('o1', ['a', 'b']));
  await userEvent.click(within(page).getByRole('button', { name: 'Done' })); expect(within(page).getByRole('button', { name: /^Open photo 1/ })).toBeInTheDocument();
  spies.forEach((s) => s.mockRestore());
});

it('whoever made the album picks a size for a photo, and can go back to automatic (founder, 2 Jan)', async () => {
  use(many(['a', 'b', 'c', 'd'], { ...own, stops: [], people: [] })); api.fetchAlbumPhotos.mockResolvedValue(['a', 'b', 'c', 'd'].map((id) => photo(id, { is_own: true, can_remove: true })));
  let saved: Record<string, string | null> = { b: 'strip' };
  api.fetchPhotoSizes.mockImplementation(async () => Object.entries(saved).filter(([, size]) => size).map(([photo_id, size]) => ({ photo_id, size })));
  api.savePhotoSizes.mockImplementation(async (_: string, next: Record<string, string | null>) => { saved = { ...saved, ...next }; });
  open();
  const page = await every(await openAlbum()), box = (id: string) => page.querySelector<HTMLElement>(`[data-photo="${id}"]`)!.style;
  await waitFor(() => expect(box('b').gridColumn).toBe('1 / span 3'));
  fireEvent.contextMenu(within(page).getByRole('button', { name: /^Open photo 1 of 4/ })); await userEvent.click(await screen.findByRole('button', { name: 'Change the size' }));
  // It shows what it is now, and a tap changes it at once.
  const size = within(page).getByRole('group', { name: 'Size' }), pick = (name: string) => within(size).getByRole('button', { name });
  await userEvent.click(pick('Tall')); expect(pick('Tall')).toHaveAttribute('aria-pressed', 'true');
  expect(box('a').gridColumn).toBe('1 / span 2'); expect(box('a').gridRow).toBe('1 / span 3');
  await waitFor(() => expect(api.savePhotoSizes).toHaveBeenLastCalledWith('o1', { a: 'tall' }));
  // Not saved: it goes back, and says so.
  api.savePhotoSizes.mockRejectedValueOnce(new Error('offline')); await userEvent.click(pick('Full'));
  expect(await within(page).findByRole('alert')).toHaveTextContent('size could not be saved'); expect(box('a').gridColumn).toBe('1 / span 2');
  await userEvent.click(within(page).getByRole('button', { name: 'Automatic' })); await waitFor(() => expect(saved).toEqual({ a: null, b: null })); expect(box('a').gridColumn).toBe('');
  await userEvent.click(within(page).getByRole('button', { name: 'Undo' })); await waitFor(() => expect(saved).toEqual({ a: 'tall', b: 'strip' }));
  await userEvent.click(within(page).getByRole('button', { name: 'Done' })); expect(within(page).queryByRole('group', { name: 'Size' })).toBeNull(); expect(within(page).getByRole('button', { name: /^Open photo 1/ })).toBeInTheDocument();
});

it('the first size leaves the other photos alone, and a gap takes new photos or one of these (founder, 2 Jan)', async () => {
  const all = ['a', 'b', 'c', 'd', 'e', 'f'], it = many(all, { ...own, stops: [], people: [] }); use(it);
  api.fetchAlbumPhotos.mockResolvedValue(all.map((id) => photo(id, { is_own: true, can_remove: true, photo: `me/${id}.jpg` })));
  let saved: Record<string, string | null> = {};
  api.fetchPhotoSizes.mockImplementation(async () => Object.entries(saved).map(([photo_id, size]) => ({ photo_id, size })));
  api.savePhotoSizes.mockImplementation(async (_: string, next: Record<string, string | null>) => { saved = { ...saved, ...next }; });
  open();
  const page = await every(await openAlbum());
  await waitFor(() => expect(api.fetchPhotoSizes).toHaveBeenCalled());
  expect(within(page).queryByRole('button', { name: /empty space/ })).toBeNull();
  fireEvent.contextMenu(within(page).getByRole('button', { name: /^Open photo 4 of 6/ })); await userEvent.click(await screen.findByRole('button', { name: 'Change the size' }));
  await userEvent.click(within(within(page).getByRole('group', { name: 'Size' })).getByRole('button', { name: 'Wide' }));
  await waitFor(() => expect(saved).toEqual({ a: 'big', b: 'small', c: 'small', d: 'wide', e: 'small', f: 'small' }));
  await userEvent.click(within(page).getByRole('button', { name: 'Done' }));
  // One gap, after the last photo. Move the first small photo into it.
  await userEvent.click(within(page).getByRole('button', { name: 'More for all photos' })); await userEvent.click(await screen.findByRole('button', { name: 'Rearrange photos' }));
  const empty = () => within(page).getAllByRole('button', { name: 'Move it to this empty space' });
  expect(empty()[0]).toBeDisabled();
  await userEvent.click(within(page).getByRole('button', { name: 'Move photo 1 of 6' })); expect(empty()[0]).toBeDisabled();
  await userEvent.click(within(page).getByRole('button', { name: 'Chosen photo 1 of 6' })); await userEvent.click(within(page).getByRole('button', { name: 'Move photo 2 of 6' })); await userEvent.click(empty()[0]);
  await waitFor(() => expect(api.setAlbumOrder).toHaveBeenLastCalledWith('o1', ['a', 'c', 'd', 'e', 'f', 'b']));
});

it('new photos chosen in a gap go there', async () => {
  const now = (ids: string[]) => { const it = many(ids, { ...own, stops: [], people: [] }); api.fetchMyMemories.mockResolvedValue([it]); api.fetchMemory.mockResolvedValue(it); api.fetchAlbumPhotos.mockResolvedValue(ids.map((id) => photo(id, { is_own: true, can_remove: true, photo: `me/${id}.jpg` }))); };
  now(['a', 'b']); api.fetchPhotoSizes.mockResolvedValue([{ photo_id: 'a', size: 'big' }, { photo_id: 'b', size: 'wide' }]);
  photos.uploadPostPhotos.mockResolvedValue(['me/new.jpg']); api.addMemoryPhotos.mockImplementation(async () => now(['a', 'b', 'new']));
  open();
  const page = await every(await openAlbum());
  await userEvent.click(await within(page).findByRole('button', { name: 'Add photos in this empty space' }));
  await userEvent.upload(within(page).getByLabelText('Photos for the empty space'), new File(['x'], 'x.jpg', { type: 'image/jpeg' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Add it to the album' }));
  await waitFor(() => expect(api.setAlbumOrder).toHaveBeenCalledWith('o1', ['a', 'new', 'b']));
});

it('someone else in the album sees the sizes but is not offered to change them', async () => {
  api.fetchPhotoSizes.mockResolvedValue([{ photo_id: 'a', size: 'wide' }]); use(album({ stops: [] })); open();
  const page = await every(await openAlbum());
  await waitFor(() => expect(page.querySelector<HTMLElement>('[data-photo="a"]')!.style.gridRow).toBe('1 / span 2'));
  fireEvent.contextMenu(within(page).getByRole('button', { name: /^Open photo 2/ }));
  expect(await screen.findByRole('button', { name: 'Select' })).toBeInTheDocument(); expect(screen.queryByRole('button', { name: 'Change the size' })).toBeNull();
  expect(screen.queryByRole('button', { name: /empty space/ })).toBeNull();
});

it('ranks one at a time: a letter, then which was better (founder, 25 Dec)', async () => {
  const shops = [stop('s1', 'Ramen Lane'), stop('s2', 'The Back Room'), stop('s3', 'Matcha Kobo'), stop('s4', 'Added by mistake')];
  use(many(['a', 'b', 'c'], { ...own, stops: shops, people: [] })); api.fetchAlbumRankings.mockResolvedValue(ranks({}));
  api.fetchAlbumPhotos.mockResolvedValue(['a', 'b', 'c'].map((id, i) => photo(id, { is_own: true, can_remove: true, place_id: shops[i].id })));
  open();
  const page = await ranking(await openAlbum()), bar = await within(page).findByRole('group', { name: "You haven't ranked these yet" });
  // A shop nobody took a photo at stays out of it. On my own there are no names to choose from.
  expect(within(bar).getAllByRole('button', { name: /^Rank (?!now)/ })).toHaveLength(3); expect(within(page).queryByRole('group', { name: 'Whose ranking' })).toBeNull();
  await userEvent.click(within(bar).getByRole('button', { name: 'Rank now' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Put Ramen Lane in A' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Put The Back Room in A' }));
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'Which was better?' })).getByRole('button', { name: 'The Back Room' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Put Matcha Kobo in S' }));
  await waitFor(() => expect(api.saveAlbumRanks).toHaveBeenLastCalledWith('o1', [rank('S', 's3'), rank('A', 's2'), rank('A', 's1')]));
  expect(within(page).queryByRole('button', { name: 'Rank now' })).toBeNull();
  // Off my ranking, from its photo; not saved, it goes back.
  api.saveAlbumRanks.mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(shop(page, 'Ramen Lane, in A'));
  const win = await screen.findByRole('dialog', { name: 'Ramen Lane' }), takeOff = async () => { await userEvent.click(within(win).getByRole('button', { name: 'More for this photo' })); await userEvent.click(within(win).getByRole('button', { name: 'Take off my ranking' })); };
  await takeOff();
  expect(await within(win).findByRole('alert')).toBeInTheDocument(); expect(within(win).getByRole('list', { name: 'Ranking' })).toHaveTextContent('You: A');
  // The letter is only shown there: it is changed in the ranking (founder, 26 Dec).
  expect(within(win).queryByRole('button', { name: /^Put / })).toBeNull();
  await takeOff();
  await waitFor(() => expect(api.saveAlbumRanks).toHaveBeenLastCalledWith('o1', [rank('S', 's3'), rank('A', 's2')]));
});

it('a list with only numbers asks which was better, and never for a letter (founder, 25 Dec)', async () => {
  use(many(['a', 'b', 'c'], { ...own, stops: [stop('s1', 'Ramen Lane'), stop('s2', 'The Back Room'), stop('s3', 'Matcha Kobo')], people: [] })); api.fetchAlbumRankings.mockResolvedValue(ranks({}, false));
  api.fetchAlbumPhotos.mockResolvedValue(['a', 'b', 'c'].map((id, i) => photo(id, { is_own: true, can_remove: true, place_id: `s${i + 1}` })));
  open();
  const page = await ranking(await openAlbum());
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
  const home = await openAlbum(); await within(home).findByRole('button', { name: /^See the whole/ });
  // Letters: each shop once in a row, with everyone who put it there. The widget says the same as the window.
  expect(best(home)).toEqual(['In S for you: The Back Room', 'In S for Mia Chen: Ramen Lane', 'In A for you: Ramen Lane', 'In B for Mia Chen: The Back Room']);
  await tab(home, /^1 2 3$/); expect(best(home)).toEqual(['1st for you: The Back Room', '1st for Mia Chen: Ramen Lane']); await tab(home, /^S A B/);
  const page = await ranking(home);
  expect(shop(page, 'Ramen Lane, in S for Mia Chen')).toBeInTheDocument(); expect(shop(page, 'Ramen Lane, in A for you')).toBeInTheDocument();
  await tab(page, /^1 2 3$/);
  const rows = within(within(page).getByRole('list', { name: "Everyone's ranking" })).getAllByRole('listitem');
  // Me first, whoever hasn't ranked anything last.
  expect(within(rows[0]).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['You, number 1: The Back Room', 'Mia Chen, number 1: Ramen Lane']); expect(within(rows[0]).getByText('Not yet')).toBeInTheDocument();
  // One person's list. Theirs is not mine to move.
  await userEvent.click(within(page).getByRole('button', { name: 'Mia Chen' }));
  expect(within(within(page).getByRole('list', { name: 'Ranking' })).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Ramen Lane, number 1', 'The Back Room, number 2']);
  expect(page.querySelector('[data-shop]')).toBeNull(); expect(within(page).queryByText(/^Hold/)).toBeNull();
  await userEvent.click(within(page).getByRole('button', { name: 'Ari Lee' })); expect(within(page).getByText("Ari hasn't ranked anything yet.")).toBeInTheDocument();
  // On its photo: where everyone who ranked it has it.
  await userEvent.click(within(page).getByRole('button', { name: 'Everyone' })); await userEvent.click(shop(page, 'Mia Chen, number 1: Ramen Lane'));
  const win = await screen.findByRole('dialog', { name: 'Ramen Lane' });
  expect(within(within(win).getByRole('list', { name: 'Ranking' })).getAllByRole('listitem').map((li) => li.querySelector('.sr-only')?.textContent)).toEqual(['You: 2nd', 'Mia Chen: 1st']);
});

it('a long list stops at five until all of it is asked for, and a swipe changes the list', async () => {
  vi.stubGlobal('innerHeight', 900);
  const shops = Array.from({ length: 7 }, (_, i) => stop(`s${i + 1}`, `Shop ${i + 1}`));
  use(album({ stops: shops })); api.fetchAlbumRankings.mockResolvedValue(ranks({ mia: shops.map((s) => `A ${s.id}`).join(', ') }));
  open();
  const page = await ranking(await openAlbum()), row = await within(page).findByRole('list', { name: 'Ranking' });
  fireEvent.touchStart(row, { touches: [{ clientX: 250, clientY: 100 }], changedTouches: [{ clientX: 250, clientY: 100 }] }); fireEvent.touchEnd(row, { changedTouches: [{ clientX: 240, clientY: 300 }] });
  expect(within(page).getByRole('radio', { name: 'S A B C D' })).toBeChecked();
  fireEvent.touchStart(row, { touches: [{ clientX: 250, clientY: 100 }], changedTouches: [{ clientX: 250, clientY: 100 }] }); fireEvent.touchEnd(row, { changedTouches: [{ clientX: 90, clientY: 110 }] });
  const all = within(page).getByRole('list', { name: "Everyone's ranking" });
  expect(within(all).getAllByRole('listitem')).toHaveLength(5);
  await userEvent.click(within(page).getByRole('button', { name: 'See all 7' })); expect(within(all).getAllByRole('listitem')).toHaveLength(7);
});

it('the three dots turn either list on or off, and ask before deleting (founder, 25 Dec)', async () => {
  use(album(own)); api.fetchAlbumRankings.mockResolvedValue(ranks({ me: 'S s1' }, true, false));
  open();
  const page = await openAlbum();
  // Only one list: nothing to swipe to.
  expect(await within(page).findByRole('region', { name: 'Ranking' })).toBeInTheDocument(); expect(within(page).queryByRole('radio', { name: '1 2 3' })).toBeNull();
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
  for (const name of ['Number list', 'Tier list']) await userEvent.click(within(box).getByRole('button', { name }));
  api.fetchAlbumRankings.mockResolvedValue(null); await userEvent.click(within(box).getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(within(page).queryByRole('region', { name: 'Ranking' })).toBeNull()); expect(api.setAlbumLists).toHaveBeenLastCalledWith('o1', false, false);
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
  const page = await ranking(await openAlbum()), board = await within(page).findByRole('region', { name: 'The ranking' });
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
  const page = await ranking(await openAlbum());
  expect(shop(page, 'Ramen Lane, in S').querySelector('img')).toHaveAttribute('src', 'data:image/jpeg;base64,STILL');
});

it('the ranking widget shows the first three letters with a shop, or the best three (founder, 26 Dec)', async () => {
  use(album({ ...own, people: [], stops: [stop('s1', 'Ramen Lane'), stop('s2', 'The Back Room'), stop('s3', 'Tide Pool'), stop('s4', 'Matcha Kobo')] }));
  api.fetchAlbumRankings.mockResolvedValue(ranks({ me: 'S s2, S s1, A s4, C s3' }));
  api.fetchAlbumPhotos.mockResolvedValue([photo('a', { place_id: 's1' }), photo('b', { place_id: 's2' })]);
  open();
  const page = await openAlbum(), widget = await within(page).findByRole('button', { name: /^See the whole/ });
  expect(best(page)).toEqual(['In S: The Back Room', 'In S: Ramen Lane', 'In A: Matcha Kobo', 'In C: Tide Pool']);
  await tab(page, /^1 2 3$/); expect(best(page)).toEqual(['1st: The Back Room', '2nd: Ramen Lane', '3rd: Matcha Kobo']);
  // The winner's own photo, not the album's first.
  expect(widget.querySelector('img')).toHaveAttribute('src', 'https://x.example/me/b.jpg');
});

it('tapping a shop on the ranking opens its photos large, with comments on the one on show (founder, 25 Dec)', async () => {
  use(album({ ...own, people: [] })); api.fetchAlbumRankings.mockResolvedValue(ranks({ me: 'S s1, B s2' }));
  api.fetchAlbumPhotos.mockResolvedValue([photo('a', { place_id: 's1' }), photo('b', { place_id: 's1' })]);
  open();
  const page = await ranking(await openAlbum());
  await userEvent.click(shop(page, 'Ramen Lane, in S'));
  const win = await screen.findByRole('dialog', { name: 'Ramen Lane' });
  expect(within(win).getByAltText('Photo 1 of 2 of Late night Newtown')).toHaveAttribute('src', 'https://x.example/mia/a.jpg');
  // Comments unfold under the photo when asked for.
  expect(within(win).queryByRole('textbox')).toBeNull(); await userEvent.click(within(win).getByRole('button', { name: 'Comments, 0' }));
  await userEvent.type(within(win).getByRole('textbox', { name: 'Add a comment' }), 'Go early'); await userEvent.click(within(win).getByRole('button', { name: 'Send' }));
  expect(api.addPostComment).toHaveBeenCalledWith('o1', 'Go early', 'a');
  // The next photo has its own comments.
  fireEvent.keyDown(within(win).getByRole('region', { name: /^Photos and videos/ }), { key: 'ArrowRight' });
  await waitFor(() => expect(api.fetchPostComments).toHaveBeenLastCalledWith('o1', 'b'));
  // The phone's Back closes them first, then the window.
  await userEvent.keyboard('{Escape}'); expect(within(win).queryByRole('textbox')).toBeNull(); expect(win).toBeInTheDocument();
  // A tap on the photo takes everything off it, and shows all of it.
  const img = within(win).getByAltText('Photo 2 of 2 of Late night Newtown'); expect(img).toHaveClass('object-cover');
  await userEvent.click(img); expect(img).toHaveClass('object-contain');
  await shut(win);
  // Ranked, though its photos are gone.
  await userEvent.click(shop(page, 'The Back Room, in B'));
  expect(await screen.findByText(/No photo in this album is from here yet/)).toBeInTheDocument();
});

it('a shop on the ranking that was the wrong one is changed there (founder, 25 Dec)', async () => {
  use(album({ ...own, stops: [stop('s1', 'Wrong Cafe')] })); api.fetchAlbumRankings.mockResolvedValue(ranks({ me: 'S s1' }));
  api.fetchAlbumPhotos.mockResolvedValue([photo('a', { place_id: 's1' })]); api.fetchSavedVenues.mockResolvedValue([matcha]);
  open();
  const page = await ranking(await openAlbum());
  await userEvent.click(shop(page, /^Wrong Cafe/));
  await userEvent.click(await screen.findByRole('button', { name: 'More for this photo' })); await userEvent.click(await screen.findByRole('button', { name: 'Wrong shop on all its photos' }));
  api.changeMemoryPlace.mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(await screen.findByRole('button', { name: /Matcha Kobo/ }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  await userEvent.click(await screen.findByRole('button', { name: /Matcha Kobo/ }));
  expect(api.changeMemoryPlace).toHaveBeenLastCalledWith('s1', expect.objectContaining({ name: 'Matcha Kobo' }));
  await waitFor(() => expect(screen.queryByText('Which shop should it be?')).toBeNull());
});

it('comments on the whole album are there at once, and a tap on one of my album can delete it (founder, 2 Jan 2027)', async () => {
  api.fetchPostComments.mockResolvedValue([{ id: 'c1', user_id: 'mia', display_name: 'Mia Chen', body: 'So good', created_at: '2026-12-21T00:00:00Z', is_own: false, can_delete: true, edited: false }]);
  open();
  const page = await openAlbum();
  await userEvent.click(within(page).getByRole('button', { name: /^Comments, / }));
  await userEvent.click(await within(await screen.findByRole('dialog', { name: 'Comments' })).findByText('So good'));
  await userEvent.click(await screen.findByRole('button', { name: 'Delete comment' }));
  expect(await screen.findByRole('dialog', { name: 'Delete this comment?' })).toBeInTheDocument();
});

it('I can edit my own past comment, and it says so (founder, 25 Dec)', async () => {
  const said = (id: string, is_own: boolean, body: string) => ({ id, user_id: is_own ? 'me' : 'mia', display_name: is_own ? 'Robin' : 'Mia Chen', body, created_at: '2026-12-21T00:00:00Z', is_own, can_delete: is_own, edited: false });
  api.fetchPostComments.mockResolvedValue([said('c1', false, 'So good'), said('c2', true, 'Best machta')]);
  open();
  const page = await openAlbum();
  await userEvent.click(await within(page).findByRole('button', { name: /^Open cover photo 2, added by you/ }));
  // Three dots, not a row of icons (founder, 25 Dec).
  await userEvent.click(await screen.findByRole('button', { name: /^Comments, / }));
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
  const home = await openAlbum(), page = await ranking(home);
  // Theirs is not mine to drag; mine is.
  expect(page.querySelector('[data-tier] [data-shop]')).toBeNull();
  await userEvent.click(within(page).getByRole('button', { name: 'Rank Ramen Lane' })); await userEvent.click(await screen.findByRole('button', { name: 'Put Ramen Lane in B' }));
  expect(api.saveAlbumRanks).toHaveBeenLastCalledWith('o1', [rank('B', 's1')]);
  await waitFor(() => expect(page.querySelectorAll('[data-tier] [data-shop]')).toHaveLength(1));
  await shut(page);
  const all = await every(home); expect(within(all).queryByRole('button', { name: 'More for all photos' })).toBeNull(); expect(all).not.toHaveTextContent('drag'); await userEvent.click(within(all).getByRole('button', { name: 'Back' }));
  await userEvent.click(within(home).getByRole('button', { name: 'Album options' })); const box = await screen.findByRole('dialog', { name: 'Album options' });
  expect(within(box).queryByRole('button', { name: /list|Delete/ })).toBeNull(); expect(within(box).getByRole('button', { name: 'Leave album' })).toBeInTheDocument();
});

it('a friend outside the album sees the ranking, with nothing to change', async () => {
  const theirs = album({ is_member: false, shared: true, people: [{ id: 'ari', name: 'Ari Lee' }], album: [{ id: 'a', photo: 'mia/a.jpg', by: 'Mia Chen', can_remove: false }], photos: ['mia/a.jpg'] });
  api.fetchMyMemories.mockResolvedValue([]); api.fetchDiscoverFeed.mockResolvedValue([theirs]); api.fetchMemory.mockResolvedValue(theirs);
  api.fetchAlbumPhotos.mockResolvedValue([photo('a', { place_id: 's1', can_remove: false })]); api.fetchAlbumRankings.mockResolvedValue(ranks({ mia: 'S s1' }));
  render(<Outside />);
  const page = await ranking(await openAlbum());
  await userEvent.click(shop(page, 'Ramen Lane, in S'));
  expect(within(await screen.findByRole('dialog', { name: 'Ramen Lane' })).getByRole('list', { name: 'Ranking' })).toHaveTextContent('Mia Chen: S');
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

it('mine alone and with friends are in one list, and each says who can see it (founder, 26 Dec)', async () => {
  api.fetchMyMemories.mockResolvedValue([album(), album({ ...own, item_id: 'o2', title: 'Matcha diary', people: [] }), album({ ...own, item_id: 'o3', title: 'Solo dinners', people: [], shared: true })]);
  open();
  expect(await screen.findByRole('button', { name: /^Open Late night/ })).not.toHaveTextContent('Only you');
  expect(screen.getByRole('button', { name: /^Open Matcha.*only you/ })).toHaveTextContent('Only you');
  expect(screen.getByRole('button', { name: /^Open Solo.*friends can see/ })).toHaveTextContent('Friends can see');
});

it('a card shows the best of its album: the ranking, or what was said last', async () => {
  const best = (name: string, tier: 'S' | 'A') => ({ name, tier, photo: null, photo_url: null });
  api.fetchMyMemories.mockResolvedValue(['o1', 'o2', 'o3', 'o4', 'o5'].map((item_id, i) => album({ item_id, title: `Album ${i + 1}`, ...(i === 4 ? { stops: [] } : {}) })));
  api.fetchAlbumHighlights.mockResolvedValue([{ post_id: 'o1', said_by: 'Mia Chen', said: 'My voice is gone', tiers: true, best: null }, { post_id: 'o2', said_by: null, said: null, tiers: true, best: [best('Kobo', 'A')] },
    { post_id: 'o3', said_by: 'You', said: 'Hidden by the ranking', tiers: false, best: [best('Leaf', 'S'), best('Kobo', 'S')] }, { post_id: 'o4', said_by: 'Mia Chen', said: 'Too many of these', tiers: true, best: null }]);
  open();
  await waitFor(() => expect(screen.getByRole('button', { name: /^Open Album 1/ })).toHaveTextContent('My voice is gone'));
  const card = (n: number) => screen.getByRole('button', { name: new RegExp(`^Open Album ${n}`) });
  expect(within(card(2)).getByText('A')).toBeInTheDocument(); expect(card(3)).toHaveTextContent('Leaf'); expect(card(3)).not.toHaveTextContent('Hidden'); expect(card(4)).toHaveTextContent('Too many of these'); expect(card(5)).toHaveTextContent('No comments yet');
});

it('mates are tagged on a photo, and All photos shows only theirs (founder, 26 Dec)', async () => {
  const people = [{ id: 'me', name: 'Robin' }, { id: 'ari', name: 'Ari Lee' }]; use(album({ people })); let now = [{ photo_id: 'a', people: ['me'] }];
  api.fetchAlbumPeople.mockImplementation(async () => now);
  open();
  const page = await openAlbum();
  await userEvent.click(await within(page).findByRole('button', { name: /^Open cover photo 1/ }));
  const win = await screen.findByRole('dialog', { name: 'Ramen Lane' });
  expect(within(win).getByRole('list', { name: 'In this photo' })).toHaveTextContent('You');
  await userEvent.click(within(win).getByRole('button', { name: 'Tag friends' }));
  const panel = within(win).getByRole('group', { name: 'People in this album' });
  expect(within(panel).getByRole('button', { name: 'You' })).toHaveAttribute('aria-pressed', 'true');
  now = [{ photo_id: 'a', people: ['me', 'ari'] }];
  await userEvent.click(within(panel).getByRole('button', { name: 'Ari' }));
  expect(api.tagPhotoMate).toHaveBeenCalledWith('a', 'ari', true); expect(within(panel).getByRole('button', { name: 'Ari' })).toHaveAttribute('aria-pressed', 'true');
  // One that can't be saved goes back, and says so.
  api.tagPhotoMate.mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(within(panel).getByRole('button', { name: 'Mia' }));
  expect((await within(win).findAllByRole('alert'))[0]).toHaveTextContent('could not be saved'); expect(within(panel).getByRole('button', { name: 'Mia' })).toHaveAttribute('aria-pressed', 'false');
  await shut(win);
  const who = await tapFor(page, /^Who is in it/, 'Who is in it');
  expect(within(who).getAllByRole('listitem').map((li) => li.textContent)).toEqual([expect.stringMatching(/Mia Chen.*No tags yet/), expect.stringMatching(/Ari Lee.*1 photo/), expect.stringMatching(/You.*1 photo/)]);
  await shut(who);
  const all = await every(page); expect(within(all).getAllByRole('button', { name: /^Open photo/ })).toHaveLength(2);
  await userEvent.click(within(all).getByRole('button', { name: 'Ari' })); expect(within(all).getAllByRole('button', { name: /^Open photo/ })).toHaveLength(1);
});

it('someone outside the album sees who is tagged and changes nothing; an older database has no tags at all', async () => {
  const theirs = album({ is_member: false, people: [{ id: 'ari', name: 'Ari Lee' }] }); api.fetchMyMemories.mockResolvedValue([]); api.fetchDiscoverFeed.mockResolvedValue([theirs]); api.fetchMemory.mockResolvedValue(theirs); api.fetchAlbumPeople.mockResolvedValue([{ photo_id: 'a', people: ['ari'] }]);
  const { unmount } = render(<Outside />);
  await userEvent.click(await screen.findByRole('button', { name: /^Open Late night Newtown/ }));
  let page = await screen.findByRole('dialog', { name: 'Late night Newtown' });
  await userEvent.click(await within(page).findByRole('button', { name: /^Open cover photo 1/ }));
  const win = await screen.findByRole('dialog', { name: 'Ramen Lane' }); expect(within(win).getByRole('list', { name: 'In this photo' })).toHaveTextContent('Ari'); expect(within(win).queryByRole('button', { name: 'Tag friends' })).toBeNull();
  unmount(); resetCacheForTests(); localStorage.clear();
  api.fetchDiscoverFeed.mockResolvedValue([]); use(album()); api.fetchAlbumPeople.mockRejectedValue(new Error('no such function')); api.fetchAlbumHighlights.mockRejectedValue(new Error('no such function'));
  open(); page = await openAlbum();
  expect(within(page).queryByRole('button', { name: /^Who is in it/ })).toBeNull(); expect(within(page).getByRole('button', { name: /^Comments, 1/ })).toBeInTheDocument();
});

it('photos of me: my own tag comes off, and back when that is not saved', async () => {
  api.fetchPhotosOfMe.mockResolvedValue([photo('a', { place_name: 'Ramen Lane' })]); api.tagPhotoMate.mockRejectedValueOnce(new Error('offline'));
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'Photos of you' }));
  const page = await screen.findByRole('dialog', { name: 'Photos of you' }), off = async () => {
    await userEvent.click(await within(page).findByRole('button', { name: /^Open photo 1/ })); const win = await screen.findByRole('dialog', { name: 'Ramen Lane' });
    await userEvent.click(within(win).getByRole('button', { name: 'More for this photo' })); await userEvent.click(within(win).getByRole('button', { name: 'Take my tag off' })); };
  await off(); expect(await within(page).findByRole('alert')).toHaveTextContent('could not be taken off');
  api.fetchPhotosOfMe.mockResolvedValue([]); await off();
  expect(api.tagPhotoMate).toHaveBeenLastCalledWith('a', 'me', false); expect(await within(page).findByText('When you are tagged in a photo, it shows here.')).toBeInTheDocument();
});

it('a long comment on a photo is cut off outside its padding, so no third line peeks out (founder, 26 Dec)', async () => {
  api.fetchAlbumPhotos.mockResolvedValue([photo('b', { comments: 1, said_by: 'Mia Chen', said: 'Words that go on and on' })]);
  open(); await userEvent.click(await screen.findByRole('button', { name: 'See all my photos' }));
  const words = await screen.findByText('Words that go on and on');
  expect(words).toHaveClass('line-clamp-2'); expect(words.className).not.toMatch(/\bp[ytb]?-/); expect(words.parentElement).toHaveClass('py-1.5');
});

it('All my photos: by day, only loved ones when asked, and on to the album', async () => {
  api.fetchAlbumPhotos.mockResolvedValue([photo('b', { place_address: '1 King St, Newtown NSW 2042' }), photo('c', { taken_at: '2026-11-02T03:00:00Z', likes: 2 })]);
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'See all my photos' }));
  expect(await screen.findByRole('region', { name: '20 December' })).toHaveTextContent('Newtown');
  await userEvent.click(screen.getByRole('button', { name: 'Loved' }));
  expect(screen.queryByRole('region', { name: '20 December' })).toBeNull();
  await userEvent.click(within(screen.getByRole('region', { name: '2 November' })).getByRole('button'));
  await userEvent.click(await screen.findByRole('button', { name: 'More for this photo' })); await userEvent.click(screen.getByRole('button', { name: 'Open Late night Newtown' }));
  expect(await screen.findByRole('dialog', { name: 'Late night Newtown' })).toBeInTheDocument();
});

it('the month with friends can be shared, and still works without the new database parts', async () => {
  ['fetchAlbumPhotos', 'fetchAlbumFacts', 'fetchReadyPlans'].forEach((n) => api[n].mockRejectedValue(new Error('no such function')));
  share.drawRecap.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(new Blob(['x']));
  open();
  await userEvent.click(await screen.findByRole('button', { name: /with friends/ }));
  await userEvent.click(await screen.findByRole('button', { name: /try again/i }));
  expect(await screen.findByRole('img', { name: /1 day out, 2 places, 1 friend$/ })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Share recap' }));
  expect(share.sharePicture).toHaveBeenCalled();
});

it('with nothing yet, says how to start', async () => {
  api.fetchMyMemories.mockResolvedValue([]);
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'New album' }));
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

it('a video plays with one tap, and its details come back (founder, 26 Dec)', async () => {
  use(album({ ...own, people: [], photos: ['me/v.mp4'], album: [{ id: 'v', photo: 'me/v.mp4', by: 'You', can_remove: true }] })); api.fetchAlbumPhotos.mockResolvedValue([photo('v', { photo: 'me/v.mp4', place_id: 's1' })]);
  open();
  await userEvent.click(await within(await openAlbum()).findByRole('button', { name: 'Open cover video 1, added by you' }));
  const win = await screen.findByRole('dialog', { name: 'Ramen Lane' });
  await userEvent.click(within(win).getByText(/Tap to play/));
  await userEvent.click(within(win).getByRole('button', { name: 'Details' }));
  expect(within(win).queryByRole('button', { name: 'Details' })).toBeNull(); expect(within(win).getByText(/Tap to play/)).toBeInTheDocument();
});

it('the name and note slide up in Album options, and are kept with the rest (founder, 26 Dec)', async () => {
  use(album(own)); open();
  await userEvent.click(within(await openAlbum()).getByRole('button', { name: 'Album options' })); const box = await screen.findByRole('dialog', { name: 'Album options' });
  await userEvent.click(within(box).getByRole('button', { name: /^Change the name and note/ }));
  const name = within(box).getByRole('textbox', { name: 'Name' }); await userEvent.clear(name); await userEvent.type(name, 'Ramen nights'); await userEvent.click(within(box).getByRole('button', { name: 'Save' }));
  expect(within(box).queryByRole('textbox')).toBeNull(); expect(api.updateMemory).not.toHaveBeenCalled();
  await userEvent.click(within(box).getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(api.updateMemory).toHaveBeenCalledWith('o1', { title: 'Ramen nights', body: '', shared: false }));
});

it('a place added to an album is not put on its photos; each photo gets its own (founder, 26 Dec: a rave)', async () => {
  use(many(['a', 'b'], { ...own, people: [], stops: [stop('s1', 'Epik')] })); api.fetchAlbumPhotos.mockResolvedValue([photo('a', { can_remove: true }), photo('b')]); api.moveAlbumPhoto.mockResolvedValue(undefined);
  open();
  const page = await openAlbum();
  expect(await within(page).findByRole('button', { name: /^Places, 1/ })).toBeInTheDocument();
  await userEvent.click(await within(page).findByRole('button', { name: '2 photos have no shop yet. Add them' }));
  const tags = await screen.findByRole('dialog', { name: 'Which shop?' });
  await userEvent.click(within(within(tags).getByRole('group', { name: 'In this album' })).getByRole('button', { name: 'Epik' }));
  await waitFor(() => expect(api.moveAlbumPhoto).toHaveBeenCalledWith('a', 's1')); expect(api.moveAlbumPhoto).toHaveBeenCalledTimes(1);
  await userEvent.click(within(tags).getByRole('button', { name: 'Skip this photo' }));
  expect(within(tags).getByRole('heading', { name: '1 photo left' })).toBeInTheDocument();
});

it('the host adds mates from Who is in it, and a mate is told who can (founder, 26 Dec)', async () => {
  const mates = { ...own, people: [{ id: 'ari', name: 'Ari Lee' }] };
  use(album(mates));
  open();
  let page = await openAlbum(), who = await tapFor(page, /^Who is in it/, 'Who is in it');
  await userEvent.click(within(who).getByRole('button', { name: 'Add friends' }));
  let add = await screen.findByRole('dialog', { name: 'Add friends' });
  expect(within(add).getByRole('button', { name: 'Add to album' })).toBeDisabled();
  await userEvent.click(within(add).getByRole('button', { name: 'Mia Chen' }));
  api.setMemoryPeople.mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(within(add).getByRole('button', { name: 'Add to album' }));
  expect(await within(add).findByRole('alert')).toHaveTextContent('could not be added');
  api.fetchMemory.mockResolvedValue(album({ ...own, people: [...mates.people, { id: 'mia', name: 'Mia Chen' }] }));
  await userEvent.click(within(add).getByRole('button', { name: 'Add to album' }));
  // The ones already in it stay.
  expect(api.setMemoryPeople).toHaveBeenLastCalledWith('o1', ['ari', 'mia']);
  who = await screen.findByRole('dialog', { name: 'Who is in it' });
  await waitFor(() => expect(within(who).getAllByRole('listitem')).toHaveLength(3));
  await userEvent.click(within(who).getByRole('button', { name: 'Add friends' }));
  add = await screen.findByRole('dialog', { name: 'Add friends' }); expect(add).toHaveTextContent('All your friends are already in it.');
  cleanup(); resetCacheForTests(); localStorage.clear();
  use(album()); open(); page = await openAlbum(); who = await tapFor(page, /^Who is in it/, 'Who is in it');
  expect(within(who).queryByRole('button', { name: 'Add friends' })).toBeNull(); expect(who).toHaveTextContent('Only Mia Chen, the host, can add more friends.');
});

it('several of my photos are moved, added to another album or deleted together (founder, 26 Dec)', async () => {
  const mine = ['b', 'c', 'd'].map((id) => photo(id, id === 'b' ? { likes: 1 } : {}));
  api.fetchAlbumPhotos.mockResolvedValue(mine);
  api.fetchMyMemories.mockResolvedValue([album({ ...own, people: [] }), album({ ...own, item_id: 'o2', title: 'Best of', people: [] }), album({ ...own, item_id: 'o3', title: 'Full one', people: [], album: Array.from({ length: 49 }, (_, i) => ({ id: `f${i}`, photo: `me/f${i}.jpg`, by: 'You', can_remove: true })) })]);
  open(); await userEvent.click(await screen.findByRole('button', { name: 'See all my photos' }));
  const page = await screen.findByRole('dialog', { name: 'All my photos' }), choose = (n: number) => userEvent.click(within(page).getByRole('button', { name: `Choose photo ${n} of 3` }));
  await userEvent.click(await within(page).findByRole('button', { name: 'Select' }));
  expect(within(page).getByRole('button', { name: 'Move to album' })).toBeDisabled();
  await choose(1); await choose(2); await choose(3); await choose(3);
  expect(page).toHaveTextContent('2 chosen'); expect(within(page).getByRole('button', { name: 'Choose photo 1 of 3' })).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(within(page).getByRole('button', { name: 'Move to album' }));
  let win = await screen.findByRole('dialog', { name: 'Move to album' });
  // Not the album they are in, and not one without room.
  expect((await within(win).findAllByRole('radio')).map((r) => r.textContent)).toEqual([expect.stringMatching(/^Best of/), expect.stringMatching(/^Full one.*No room/)]); expect(within(win).getByRole('radio', { name: /Full one/ })).toBeDisabled();
  await userEvent.click(within(win).getByRole('radio', { name: /Best of/ })); expect(win).toHaveTextContent('Comments and loves from people who aren\'t in that album will be removed.');
  api.moveAlbumPhotos.mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(within(win).getByRole('button', { name: 'Move 2 photos' })); expect(await within(win).findByRole('alert')).toHaveTextContent('could not be moved');
  await userEvent.click(within(win).getByRole('button', { name: 'Move 2 photos' }));
  expect(api.moveAlbumPhotos).toHaveBeenLastCalledWith(['b', 'c'], 'o2'); expect(await screen.findByText('2 photos moved to Best of.')).toBeInTheDocument();
  // A copy gets files of its own; when it can't be added they go again.
  await userEvent.click(within(page).getByRole('button', { name: 'Select' })); await choose(1); await userEvent.click(within(page).getByRole('button', { name: 'Add to album' }));
  win = await screen.findByRole('dialog', { name: 'Add to album' }); await userEvent.click(await within(win).findByRole('radio', { name: /Best of/ }));
  photos.copyPostPhotos.mockResolvedValue(['me/new.jpg']); api.copyAlbumPhotos.mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(within(win).getByRole('button', { name: 'Add 1 photo' })); expect(await within(win).findByRole('alert')).toHaveTextContent('could not be added'); expect(photos.removePostPhotos).toHaveBeenLastCalledWith(['me/new.jpg']);
  await userEvent.click(within(win).getByRole('button', { name: 'Add 1 photo' })); expect(api.copyAlbumPhotos).toHaveBeenLastCalledWith(['b'], ['me/new.jpg'], 'o2'); expect(await screen.findByText('1 photo added to Best of.')).toBeInTheDocument();
  // Deleting asks first; one that fails stays chosen, to try again.
  await userEvent.click(within(page).getByRole('button', { name: 'Select' })); await choose(1); await choose(2); await userEvent.click(within(page).getByRole('button', { name: 'Delete' }));
  const ask = await screen.findByRole('dialog', { name: 'Delete 2 photos?' }); expect(api.removeMemoryItem).not.toHaveBeenCalled();
  api.removeMemoryItem.mockImplementation(async (id: string) => { if (id === 'c') throw new Error('offline'); });
  api.fetchAlbumPhotos.mockResolvedValue(mine.slice(1));
  await userEvent.click(within(ask).getByRole('button', { name: 'Delete 2 photos' })); expect(await screen.findByRole('alert')).toBeInTheDocument(); expect(screen.getByRole('dialog', { name: 'Delete 1 photo?' })).toBeInTheDocument(); expect(photos.removePostPhotos).toHaveBeenLastCalledWith(['me/b.jpg']);
  api.removeMemoryItem.mockResolvedValue(undefined); await userEvent.click(within(screen.getByRole('dialog', { name: 'Delete 1 photo?' })).getByRole('button', { name: 'Delete 1 photo' }));
  expect(await screen.findByText('1 photo deleted.')).toBeInTheDocument(); expect(within(page).getByRole('button', { name: 'Select' })).toBeInTheDocument();
});

it('holding a photo opens its options, and lifting the finger presses none of them (regression: it pressed Delete, 26 Dec)', async () => {
  api.fetchAlbumPhotos.mockResolvedValue([photo('b'), photo('c')]);
  open(); await userEvent.click(await screen.findByRole('button', { name: 'See all my photos' }));
  const page = await screen.findByRole('dialog', { name: 'All my photos' }), first = await within(page).findByRole('button', { name: /^Open photo 1/ });
  fireEvent.pointerDown(first, { button: 0, pointerType: 'touch' });
  const remove = await screen.findByRole('button', { name: 'Delete' });
  // The finger is still down, over what has just opened. The tap that comes with lifting it does nothing.
  fireEvent.pointerUp(remove, { pointerType: 'touch' }); fireEvent.click(remove);
  expect(screen.queryByRole('dialog', { name: 'Delete 1 photo?' })).toBeNull(); expect(remove).toBeInTheDocument();
  // A new touch works.
  await userEvent.click(remove); expect(await screen.findByRole('dialog', { name: 'Delete 1 photo?' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  // The menu key does the same as a hold. Select starts with that photo, and the X stops it.
  first.focus(); fireEvent.keyDown(first, { key: 'F10', shiftKey: true });
  await userEvent.click(await screen.findByRole('button', { name: 'Select' })); expect(page).toHaveTextContent('1 chosen');
  await userEvent.click(within(page).getByRole('button', { name: 'Choose photo 2 of 2' })); expect(page).toHaveTextContent('2 chosen');
  await userEvent.click(within(page).getByRole('button', { name: 'Clear' })); expect(page).toHaveTextContent('Tap photos');
  await userEvent.click(within(page).getByRole('button', { name: 'Select all' })); expect(page).toHaveTextContent('2 chosen');
  await userEvent.click(within(page).getByRole('button', { name: 'Stop choosing' })); expect(within(page).getByRole('button', { name: /^Open photo 1/ })).toBeInTheDocument();
});

it('in an album, only photos I added can go to another album (founder, 26 Dec)', async () => {
  const mine = album({ is_own: true, is_member: false, user_id: 'me', stops: [] });
  api.fetchMyMemories.mockResolvedValue([mine]); api.fetchMemory.mockResolvedValue(mine);
  api.fetchAlbumPhotos.mockResolvedValue([photo('a', { is_own: true, can_remove: true }), photo('b', { is_own: false, by_name: 'Mia Chen', can_remove: true })]);
  open(); const page = await every(await openAlbum());
  await userEvent.click(within(page).getByRole('button', { name: 'Select' }));
  await userEvent.click(await within(page).findByRole('button', { name: /^Choose photo 1/ })); expect(within(page).getByRole('button', { name: 'Move to album' })).toBeEnabled();
  await userEvent.click(within(page).getByRole('button', { name: /^Choose photo 2/ }));
  expect(within(page).getByRole('button', { name: 'Move to album' })).toBeDisabled(); expect(within(page).getByRole('button', { name: 'Delete' })).toBeEnabled();
  expect(page).toHaveTextContent('Only photos you added can go to another album.');
});

it('is a profile: my name, Edit, and my friends with any request (founder, 2 Jan 2027)', async () => {
  const friend = { friendship_id: 'f', user_id: 'mia', display_name: 'Mia Chen', username: 'mia', status: 'accepted', direction: 'incoming', created_at: '2026-01-01' };
  api.fetchFriends.mockResolvedValue([friend, { ...friend, friendship_id: 'g', user_id: 'tom', display_name: 'Tom', status: 'pending' }]);
  open();
  expect(screen.getByRole('heading', { level: 1, name: 'Robin' })).toBeInTheDocument(); expect(screen.getByRole('button', { name: 'Edit profile' })).toHaveTextContent('Add a line about you');
  expect(screen.getByRole('button', { name: 'Add friends' })).toBeInTheDocument();
  await userEvent.click(await screen.findByRole('button', { name: '1 friend, 1 request' }));
  expect(await screen.findByRole('dialog', { name: /friends/i })).toBeInTheDocument();
});
