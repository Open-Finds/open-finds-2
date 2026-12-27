import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DiscoverPlace } from '../lib/supabase';
import { resetCacheForTests } from '../lib/cache';

const api = vi.hoisted(() => ({ fetchDiscoverPlaces: vi.fn(), fetchSavedVenues: vi.fn(), fetchFriends: vi.fn(), copyVenueToLibrary: vi.fn(), deleteSavedVenue: vi.fn(), fetchDiscoverFeed: vi.fn(), fetchAlbumNews: vi.fn(), fetchFriendsRatings: vi.fn(), fetchSuggestedVenues: vi.fn(), fetchVenueBranches: vi.fn() }));
const google = vi.hoisted(() => vi.fn());
const picks = vi.hoisted(() => ({ popUps: [], picks: [] as unknown[] }));
vi.mock('../lib/supabase', async (real) => ({ ...await real<object>(), ...api }));
vi.mock('../lib/apiKeys', async (real) => ({ ...await real<object>(), searchGooglePlaces: google }));
vi.mock('../lib/attemptId', () => ({ attemptIdFor: async () => 'a', forgetAttempt: vi.fn() }));
vi.mock('../lib/geolocation', () => ({ locateUser: vi.fn(), quietLocation: async () => null }));
vi.mock('../lib/picks', async (real) => ({ ...await real<object>(), usePicks: () => picks }));
vi.mock('../components/VenueDetails', () => ({ VenueDetails: ({ venue, owned, onClose }: { venue: { name: string }; owned: boolean; onClose: () => void }) => <div role="dialog" aria-label={`Venue page ${venue.name}`} data-owned={owned}><button onClick={onClose}>Close page</button></div> }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'me', user_metadata: {} } }, displayName: 'Robin' }) }));
import { ForYouPage } from './ForYou';

const place = (n: number, over: Partial<DiscoverPlace> = {}): DiscoverPlace => ({ key: `k${n}`, place_id: `p${n}`, name: `Place ${n}`, address: `${n} King St, Newtown NSW 2042`, type: 'food', category: 'food', lat: -33.9, lon: 151.18, tags: ['category:food'], photo_url: null, savers: 3, friends: [], is_mine: false, total: 1, ...over });
const does = { onSide: vi.fn(), onPlan: vi.fn(), onQuickFind: vi.fn() };
let visit = 0;
const open = () => render(<ForYouPage visit={visit} {...does} />);
const asked = () => api.fetchDiscoverPlaces.mock.calls.slice(-1)[0][1];
const card = (name: string) => screen.findByRole('article', { name });

beforeEach(() => {
  visit++; localStorage.clear(); resetCacheForTests(); google.mockReset(); picks.picks = [];
  Object.values(api).forEach((f) => f.mockReset().mockResolvedValue([])); Object.values(does).forEach((f) => f.mockReset());
  api.fetchFriends.mockResolvedValue([{ friendship_id: 'f', user_id: 'mia', display_name: 'Mia Chen', status: 'accepted', direction: 'incoming', created_at: '2026-01-01' }]);
  api.fetchDiscoverPlaces.mockResolvedValue([place(1)]);
});

it('says why each place is there: friends by name, everyone else only a number', async () => {
  api.fetchDiscoverPlaces.mockResolvedValue([place(1, { friends: [{ id: 'mia', name: 'Mia Chen', visited: true }, { id: 'tom', name: 'Tom Lee', visited: false }] }), place(2, { savers: 1 })]);
  open();
  expect(await card('Place 1')).toHaveTextContent('Mia and Tom saved thisMia went here');
  expect(await card('Place 2')).toHaveTextContent('From The Unsaved1 person saved this');
  expect(google).not.toHaveBeenCalled();
});

it('keeps going: the next page starts where the last one ended, and nothing is shown twice', async () => {
  const page = Array.from({ length: 20 }, (_, i) => place(i));
  api.fetchDiscoverPlaces.mockImplementation(async (_: unknown, { skip }: { skip: number }) => skip ? [place(19), place(20)] : page);
  open(); await card('Place 0');
  await userEvent.click(screen.getByRole('button', { name: 'Show more' }));
  await card('Place 20');
  expect(asked().skip).toBe(20);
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

it('one Filter button: friends, kinds and distance, all at once', async () => {
  open(); await card('Place 1');
  await userEvent.click(screen.getByRole('button', { name: 'Filter' }));
  const box = within(await screen.findByRole('dialog', { name: 'Filter' }));
  await userEvent.click(box.getByRole('button', { name: 'Cafe' })); await userEvent.click(box.getByRole('button', { name: 'Bar' })); await userEvent.click(box.getByRole('button', { name: '5 km' }));
  expect(api.fetchDiscoverPlaces).toHaveBeenCalledTimes(1);
  await userEvent.click(box.getByRole('button', { name: 'Show places' }));
  await waitFor(() => expect(asked()).toMatchObject({ categories: ['cafe', 'bar'], km: 5, friends: false }));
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
  await waitFor(() => expect(api.fetchDiscoverPlaces.mock.calls.slice(-1)[0][0]).toEqual({ lat: -33.91, lon: 151.16 }));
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
  api.fetchDiscoverPlaces.mockResolvedValue(Array.from({ length: 9 }, (_, i) => place(i)));
  open(); expect(await card('Paid Bar')).toHaveTextContent('Sponsored');
  expect(screen.getAllByRole('article').findIndex((a) => a.getAttribute('aria-label') === 'Paid Bar')).toBe(7);
  await userEvent.type(screen.getByRole('textbox'), 'place{Enter}');
  await waitFor(() => expect(asked().words).toBe('place')); await card('Place 1');
  expect(screen.queryByRole('article', { name: 'Paid Bar' })).toBeNull();
});

it('with nothing like that, it leads to Quick Find for the same thing', async () => {
  open(); await card('Place 1');
  api.fetchDiscoverPlaces.mockResolvedValue([]);
  await userEvent.type(screen.getByRole('textbox'), 'pho{Enter}');
  await userEvent.click(await screen.findByRole('button', { name: 'Find new places in Quick Find' }));
  expect(does.onQuickFind).toHaveBeenCalledWith({ kind: 'tag', tag: 'specialty:pho' });
});

it('a failed load can be tried again, and is not shown as nothing saved', async () => {
  api.fetchDiscoverPlaces.mockRejectedValueOnce(new Error('offline'));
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
