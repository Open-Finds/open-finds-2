import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ForYouPlace } from '../lib/supabase';
import { resetCacheForTests } from '../lib/cache';

const api = vi.hoisted(() => ({ fetchForYou: vi.fn(), fetchSavedVenues: vi.fn(), copyVenueToLibrary: vi.fn(), deleteSavedVenue: vi.fn(), fetchDiscoverFeed: vi.fn(), fetchAlbumNews: vi.fn(), fetchFriendsRatings: vi.fn(), fetchSuggestedVenues: vi.fn(), fetchVenueBranches: vi.fn() }));
const social = vi.hoisted(() => ({ fetchAvoid: vi.fn(), saveAvoid: vi.fn(), setPlaceHidden: vi.fn(), setPlaceLiked: vi.fn(), fetchPlaceReviews: vi.fn() }));
const me = vi.hoisted(() => ({ needs: [] as string[] }));
const google = vi.hoisted(() => vi.fn());
const picks = vi.hoisted(() => ({ popUps: [], picks: [] as unknown[] }));
vi.mock('../lib/supabase', async (real) => ({ ...await real<object>(), ...api }));
vi.mock('../lib/placeSocial', async (real) => ({ ...await real<object>(), ...social }));
vi.mock('../lib/apiKeys', async (real) => ({ ...await real<object>(), searchGooglePlaces: google }));
vi.mock('../lib/attemptId', () => ({ attemptIdFor: async () => 'a', forgetAttempt: vi.fn() }));
vi.mock('../lib/geolocation', () => ({ locateUser: vi.fn(), quietLocation: async () => null }));
vi.mock('../lib/picks', async (real) => ({ ...await real<object>(), usePicks: () => picks }));
vi.mock('../components/VenueDetails', () => ({ VenueDetails: ({ venue, owned, onClose }: { venue: { name: string }; owned: boolean; onClose: () => void }) => <div role="dialog" aria-label={`Venue page ${venue.name}`} data-owned={owned}><button onClick={onClose}>Close page</button></div> }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'me', user_metadata: {} } }, displayName: 'Robin', dietaryPreferences: me.needs }) }));
import { ForYouPage } from './ForYou';

const place = (n: number, over: Partial<ForYouPlace> = {}): ForYouPlace => ({ place_id: `p${n}`, name: `Place ${n}`, address: `${n} King St, Newtown NSW 2042`, type: 'food', category: 'food', lat: -33.9, lon: 151.18, tags: ['category:food'], photo_url: null, diets: [], savers: 3, likes: 0, liked: false, reviews: 0, stars: null, because: null, is_mine: false, total: 1, ...over });
const does = { onSide: vi.fn(), onPlan: vi.fn(), onQuickFind: vi.fn() };
let visit = 0;
const open = () => render(<ForYouPage visit={visit} {...does} />);
const asked = () => api.fetchForYou.mock.calls.slice(-1)[0][1];
const card = (name: string) => screen.findByRole('article', { name });

beforeEach(() => {
  visit++; localStorage.clear(); resetCacheForTests(); google.mockReset(); picks.picks = [];
  Object.values(api).forEach((f) => f.mockReset().mockResolvedValue([])); Object.values(does).forEach((f) => f.mockReset());
  Object.values(social).forEach((f) => f.mockReset().mockResolvedValue([])); me.needs = [];
  api.fetchForYou.mockResolvedValue([place(1)]);
});

it('says what each place was chosen for, and never who saved it', async () => {
  api.fetchForYou.mockResolvedValue([place(1, { because: 'cuisine:japanese' }), place(2, { savers: 0 }), place(3)]);
  open();
  expect(await card('Place 1')).toHaveTextContent('Because you like Japanese food3 people saved this');
  expect(await card('Place 2')).toHaveTextContent('From The UnsavedSomewhere new for you');
  expect(await card('Place 3')).toHaveTextContent('Popular on The Unsaved');
  expect(google).not.toHaveBeenCalled();
});

it('says a place suits my diet only because someone marked it', async () => {
  me.needs = ['vegan'];
  api.fetchForYou.mockResolvedValue([place(1, { diets: ['vegan', 'halal'] })]);
  open(); expect(await card('Place 1')).toHaveTextContent('Marked vegan by someone who saved it');
});

it('a like shows at once, and goes back if it could not be saved', async () => {
  open(); const one = within(await card('Place 1'));
  await userEvent.click(one.getByRole('button', { name: 'Like Place 1' }));
  expect(await one.findByRole('button', { name: 'Like Place 1, 1 like' })).toHaveAttribute('aria-pressed', 'true');
  expect(social.setPlaceLiked).toHaveBeenCalledWith('p1', true);
  social.setPlaceLiked.mockRejectedValue(new Error('offline'));
  await userEvent.click(one.getByRole('button', { name: 'Like Place 1, 1 like' }));
  expect(await screen.findByText(/Couldn’t take back your like/)).toBeInTheDocument();
  expect(one.getByRole('button', { name: 'Like Place 1, 1 like' })).toHaveAttribute('aria-pressed', 'true');
});

it('reviews open under the place, not in a window', async () => {
  social.fetchPlaceReviews.mockResolvedValue([{ id: 'r', by_name: 'Mia', is_own: false, stars: 4, body: 'Get the noodles', photos: [], waiting: 0, created_at: '2026-12-20', edited: false }]);
  api.fetchForYou.mockResolvedValue([place(1, { reviews: 1, stars: 4 })]);
  open(); const one = within(await card('Place 1'));
  await userEvent.click(one.getByRole('button', { name: 'Reviews of Place 1, 4 stars from 1' }));
  expect(await one.findByText('Get the noodles')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('the review button stays the same after reviews, opens and closes them, and keeps what was half written', async () => {
  const mia = { id: 'r', by_name: 'Mia', is_own: false, stars: 4, body: 'Get the noodles', photos: [], waiting: 0, created_at: '2026-12-20', edited: false };
  social.fetchPlaceReviews.mockResolvedValue([mia]);
  api.fetchForYou.mockResolvedValue([place(1, { reviews: 1, stars: 4 }), place(2)]);
  open(); const one = within(await card('Place 1')), button = one.getByRole('button', { name: 'Reviews of Place 1, 4 stars from 1' });
  expect(button).toHaveTextContent('Review (1)');
  expect(within(await card('Place 2')).getByRole('button', { name: 'Reviews of Place 2, none yet' })).toHaveTextContent('Review');
  expect(one.getByRole('button', { name: /^Open Place 1, 4 stars/ })).toHaveTextContent('★ 4 ·');
  await userEvent.click(button); await one.findByText('Get the noodles');
  await userEvent.click(one.getByRole('button', { name: 'Write a review' }));
  await userEvent.type(one.getByLabelText(/What should people know/), 'Half a thou');
  await userEvent.click(button);
  expect(button).toHaveAttribute('aria-expanded', 'false'); expect(one.getByText('Get the noodles')).not.toBeVisible();
  await userEvent.click(button); expect(one.getByLabelText(/What should people know/)).toHaveValue('Half a thou');
  await userEvent.click(one.getByRole('button', { name: 'Cancel' }));
  await userEvent.click(one.getByRole('button', { name: 'Hide reviews' }));
  expect(one.getByText('Get the noodles')).not.toBeVisible(); expect(button).toHaveFocus();
});

it('Not for me takes it away for good, and Undo brings it back where it was', async () => {
  api.fetchForYou.mockResolvedValue([place(1), place(2)]);
  open(); const one = within(await card('Place 1'));
  await userEvent.click(one.getByRole('button', { name: 'More for Place 1' }));
  await userEvent.click(await screen.findByRole('button', { name: /^Not for me/ }));
  await waitFor(() => expect(screen.queryByRole('article', { name: 'Place 1' })).toBeNull());
  expect(social.setPlaceHidden).toHaveBeenCalledWith('p1', true);
  await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  expect((await screen.findAllByRole('article')).map((a) => a.getAttribute('aria-label'))).toEqual(['Place 1', 'Place 2']);
  expect(social.setPlaceHidden).toHaveBeenLastCalledWith('p1', false);
});

it('what I never want is saved before the list is asked for again', async () => {
  social.fetchAvoid.mockResolvedValue(['cuisine:thai']);
  open(); await card('Place 1');
  await userEvent.click(screen.getByRole('button', { name: 'Filter' }));
  const box = within(await screen.findByRole('dialog', { name: 'Filter' }));
  await userEvent.click(box.getByRole('button', { name: /^Never show me/ })); await userEvent.click(box.getByRole('button', { name: 'Seafood' }));
  await userEvent.click(box.getByRole('button', { name: 'Vegan' }));
  await userEvent.click(box.getByRole('button', { name: 'Show places' }));
  await waitFor(() => expect(asked().diets).toEqual(['vegan']));
  expect(social.saveAvoid).toHaveBeenCalledWith('me', ['cuisine:thai', 'specialty:seafood']);
  expect(social.saveAvoid.mock.invocationCallOrder[0]).toBeLessThan(api.fetchForYou.mock.invocationCallOrder.slice(-1)[0]);
});

it('keeps going: the next page starts where the last one ended, and nothing is shown twice', async () => {
  const page = Array.from({ length: 20 }, (_, i) => place(i));
  api.fetchForYou.mockImplementation(async (_: unknown, { shown }: { shown: string[] }) => shown.length ? [place(19), place(20)] : page);
  open(); await card('Place 0');
  await userEvent.click(screen.getByRole('button', { name: 'Show more' }));
  await card('Place 20');
  expect(asked().shown).toHaveLength(20);
  expect(screen.getAllByRole('article', { name: 'Place 19' })).toHaveLength(1);
  expect(screen.getByText('That’s every place near Sydney')).toBeInTheDocument();
});

it('matcha is looked for as a food, and taken off again with one tap', async () => {
  open(); await card('Place 1');
  await userEvent.type(screen.getByRole('textbox'), 'mat');
  await userEvent.click(screen.getByRole('button', { name: /^Matcha/ }));
  await waitFor(() => expect(asked()).toMatchObject({ tags: ['specialty:matcha'], words: 'Matcha', mine: true }));
  await card('Place 1');
  expect(screen.getByText('1 place near Sydney')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Take off Matcha' }));
  await waitFor(() => expect(asked()).toMatchObject({ tags: null, words: null, mine: false }));
});

it('one Filter button: kinds and distance, all at once', async () => {
  open(); await card('Place 1');
  await userEvent.click(screen.getByRole('button', { name: 'Filter' }));
  const box = within(await screen.findByRole('dialog', { name: 'Filter' }));
  await userEvent.click(box.getByRole('button', { name: 'Cafe' })); await userEvent.click(box.getByRole('button', { name: 'Bar' })); await userEvent.click(box.getByRole('button', { name: '5 km' }));
  expect(api.fetchForYou).toHaveBeenCalledTimes(1);
  await userEvent.click(box.getByRole('button', { name: 'Show places' }));
  await waitFor(() => expect(asked()).toMatchObject({ categories: ['cafe', 'bar'], km: 5 }));
  expect(screen.getByRole('button', { name: 'Filter, 3 on' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Take off Cafe' }));
  await waitFor(() => expect(asked().categories).toEqual(['bar']));
});

it('a suburb is found once, then remembered; one that does not exist says so', async () => {
  google.mockResolvedValue([{ name: 'Marrickville', address: 'Marrickville NSW 2204', lat: -33.91, lon: 151.155 }]);
  open(); await card('Place 1');
  await userEvent.click(screen.getByRole('button', { name: 'Where: Sydney. Change' }));
  await userEvent.type(await screen.findByLabelText('Suburb or postcode'), 'Marrickville{Enter}');
  expect(await screen.findByRole('heading', { name: 'Places near Marrickville' })).toBeInTheDocument();
  await waitFor(() => expect(api.fetchForYou.mock.calls.slice(-1)[0][0]).toEqual({ lat: -33.91, lon: 151.16 }));
  google.mockResolvedValue([]);
  await userEvent.click(screen.getByRole('button', { name: 'Where: Marrickville. Change' }));
  await userEvent.type(await screen.findByLabelText('Suburb or postcode'), 'Nowhereville{Enter}');
  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t find “Nowhereville”');
  expect(google).toHaveBeenCalledTimes(2);
});

it('saves in one tap, and Undo takes it back', async () => {
  api.copyVenueToLibrary.mockResolvedValue({ venue: { id: 'mine1', venue_id: 'p1', user_id: 'me', name: 'Place 1', address: '1 King St, Newtown NSW 2042', type: 'food', tags: [] }, existed: false });
  api.deleteSavedVenue.mockResolvedValue(undefined);
  open(); const one = within(await card('Place 1'));
  await userEvent.click(one.getByRole('button', { name: 'Save Place 1' }));
  expect(await one.findByText('Saved')).toBeInTheDocument();
  expect(api.copyVenueToLibrary.mock.calls[0][0]).toMatchObject({ venue_id: 'p1' });
  await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(await one.findByRole('button', { name: 'Save Place 1' })).toBeInTheDocument();
  expect(api.deleteSavedVenue).toHaveBeenCalledWith('mine1');
});

it('a venue that pays is the eighth place, says Sponsored, and is never in a search', async () => {
  picks.picks = [{ about: '', sample: true, venue: { ...place(99), id: 'sample:s1', name: 'Paid Bar', user_id: '' } }];
  api.fetchForYou.mockResolvedValue(Array.from({ length: 9 }, (_, i) => place(i)));
  open(); expect(await card('Paid Bar')).toHaveTextContent('Sponsored');
  expect(screen.getAllByRole('article').findIndex((a) => a.getAttribute('aria-label') === 'Paid Bar')).toBe(7);
  await userEvent.type(screen.getByRole('textbox'), 'place{Enter}');
  await waitFor(() => expect(asked().words).toBe('place')); await card('Place 1');
  expect(screen.queryByRole('article', { name: 'Paid Bar' })).toBeNull();
});

it('with nothing like that, it leads to Quick Find for the same thing', async () => {
  open(); await card('Place 1');
  api.fetchForYou.mockResolvedValue([]);
  await userEvent.type(screen.getByRole('textbox'), 'pho{Enter}');
  await userEvent.click(await screen.findByRole('button', { name: 'Find new places in Quick Find' }));
  expect(does.onQuickFind).toHaveBeenCalledWith({ kind: 'tag', tag: 'specialty:pho' });
});

it('a failed load can be tried again, and is not shown as nothing saved', async () => {
  api.fetchForYou.mockRejectedValueOnce(new Error('offline'));
  open(); await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(await card('Place 1')).toBeInTheDocument();
});

it('to Friends and back keeps the search; opening a place shows its page', async () => {
  const first = open(); await card('Place 1');
  await userEvent.type(screen.getByRole('textbox'), 'ramen{Enter}');
  await waitFor(() => expect(asked().tags).toEqual(['specialty:ramen'])); first.unmount();
  open(); expect(await screen.findByRole('button', { name: 'Take off Ramen' })).toBeInTheDocument();
  await userEvent.click(await screen.findByRole('button', { name: /^Open Place 1/ }));
  expect(screen.getByRole('dialog', { name: 'Venue page Place 1' })).toHaveAttribute('data-owned', 'false');
});
