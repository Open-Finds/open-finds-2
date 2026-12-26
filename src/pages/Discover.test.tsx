import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FriendActivity } from '../lib/supabase';
import { resetCacheForTests } from '../lib/cache';
import { friendPlaces } from '../lib/discover';
import { stagingSupabase } from '../lib/publicRecommendation.js';

const api = vi.hoisted(() => ({ fetchFriends: vi.fn(), fetchDiscoverFeed: vi.fn(), fetchSavedVenues: vi.fn(), fetchSuggestedVenues: vi.fn(), fetchSponsoredVenues: vi.fn(), fetchFriendEvent: vi.fn(), fetchFriendEventPhotos: vi.fn(), fetchCollections: vi.fn(), copyVenueToLibrary: vi.fn() }));
vi.mock('../lib/supabase', async (real) => ({ ...await real<object>(), ...api }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'me', user_metadata: {} } }, displayName: 'Robin' }) }));
import { DiscoverPage } from './Discover';

const item = (over: Partial<FriendActivity> = {}): FriendActivity => ({ item_id: 'i1', user_id: 'mia', display_name: 'Mia Chen', kind: 'saved', happened_at: new Date().toISOString(), dated: true, place_id: null,
  name: 'Harbour Noodle House', address: '1 Dixon St, Haymarket NSW 2000', type: 'food', lat: -33.8, lon: 151.2, tags: [], photo_url: null, rating: null, is_mine: false, body: null, event_date: null, is_own: false, ...over } as FriendActivity);
const does = { onTab: vi.fn(), onFind: vi.fn(), onPlan: vi.fn(), onPlanOn: vi.fn() };
const open = () => render(<DiscoverPage {...does} />);

beforeEach(() => {
  vi.unstubAllEnvs(); localStorage.clear(); resetCacheForTests(); Object.values(api).forEach((f) => f.mockReset()); Object.values(does).forEach((f) => f.mockReset());
  api.fetchFriends.mockResolvedValue([{ friendship_id: 'f1', user_id: 'mia', display_name: 'Mia Chen', username: 'mia', status: 'accepted', direction: 'incoming', created_at: '2026-01-01' }]);
  api.fetchDiscoverFeed.mockResolvedValue([]); api.fetchSavedVenues.mockResolvedValue([]); api.fetchSuggestedVenues.mockResolvedValue([]); api.fetchSponsoredVenues.mockResolvedValue([]); api.fetchCollections.mockResolvedValue([]); api.fetchFriendEventPhotos.mockResolvedValue({});
});

it('shows a place once, with everyone who saved it, and folds a long run from one friend', () => {
  const run = Array.from({ length: 6 }, (_, i) => item({ item_id: `r${i}`, name: `Run ${i}` }));
  const { shown, more } = friendPlaces([item(), item({ item_id: 'i2', user_id: 'jo', display_name: 'Jo Park', rating: 4 }), ...run]);
  expect(shown.map((p) => p.item.name)).toEqual(['Harbour Noodle House', 'Run 0', 'Run 1', 'Run 2']);
  expect(shown[0]).toMatchObject({ people: ['Mia Chen', 'Jo Park'], rating: 4 });
  expect(more).toEqual([{ id: 'mia', name: 'Mia Chen', count: 3 }]);
  expect(friendPlaces(run, ['mia']).shown).toHaveLength(6);
});

it('shows friends’ places and open events, and filters them', async () => {
  api.fetchDiscoverFeed.mockResolvedValue([item(), item({ item_id: 'e1', kind: 'event', name: 'Rooftop drinks', address: '', event_date: '2099-01-01', can_open: true })]);
  open();
  expect(await screen.findByRole('button', { name: /^Harbour Noodle House, Haymarket, saved by Mia/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^Rooftop drinks/ })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Events' }));
  expect(screen.queryByText('Harbour Noodle House')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Friends' }));
  expect(screen.queryByText('Rooftop drinks')).toBeNull();
  expect(screen.getByText('Harbour Noodle House')).toBeInTheDocument();
});

it('says how many friends saved a place, when it is more than one (founder, 26 Dec)', async () => {
  api.fetchDiscoverFeed.mockResolvedValue([item(), item({ item_id: 'i2', user_id: 'jo', display_name: 'Jo Park' }), item({ item_id: 'i3', name: 'Quiet Bar' })]);
  open();
  expect(await screen.findByRole('button', { name: 'Harbour Noodle House, Haymarket, saved by Mia and Jo' })).toHaveTextContent('2 friends saved this');
  expect(screen.getByRole('button', { name: /^Quiet Bar/ })).toHaveTextContent('Mia');
  expect(screen.getAllByText(/friends saved this/)).toHaveLength(1);
});

it('an open event wears its photo, or a calendar when there is none (founder, 26 Dec)', async () => {
  const event = (item_id: string, name: string, event_date: string) => item({ item_id, kind: 'event', name, address: '', event_date, can_open: true });
  api.fetchDiscoverFeed.mockResolvedValue([event('e1', 'Rooftop drinks', '2099-01-01'), event('e2', 'Picnic', '2099-01-02')]);
  api.fetchFriendEventPhotos.mockResolvedValue({ e1: 'https://lh3.googleusercontent.com/roof' });
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'Events' }));
  await waitFor(() => expect(screen.getByRole('button', { name: /^Rooftop drinks/ }).querySelector('img')).toHaveAttribute('src', 'https://lh3.googleusercontent.com/roof'));
  expect(screen.getByRole('button', { name: /^Picnic/ }).querySelector('img')).toBeNull();
  expect(api.fetchFriendEventPhotos).toHaveBeenCalledWith(['e1', 'e2']);
});

it('is never empty: with no friends, places other people saved and a way to add a friend', async () => {
  api.fetchFriends.mockResolvedValue([]);
  api.fetchSuggestedVenues.mockImplementation(async (_: unknown, kind: string) => kind === 'food' ? [{ id: 'v1', name: 'New Wok', address: '2 King St, Newtown NSW 2042', type: 'food', link: null, lat: -33.9, lon: 151.1, tags: [], photo_url: 'https://lh3.googleusercontent.com/a' }] : []);
  open();
  expect(await screen.findByRole('button', { name: 'New Wok, Newtown' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Somewhere new in Sydney' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add a friend' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Find more with Quick Find' })); expect(does.onFind).toHaveBeenCalled();
});

it('the live app has no pop-ups, no picks and nothing made up', async () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://live.example.co');
  open();
  await waitFor(() => expect(api.fetchDiscoverFeed).toHaveBeenCalled());
  await screen.findByRole('button', { name: 'Find more with Quick Find' });
  expect(screen.queryByText(/Pop-ups|Our picks|Sample/)).toBeNull();
  expect(api.fetchSponsoredVenues).not.toHaveBeenCalled();
});

it('staging has made-up pop-ups and picks that open, say what they are, and can be planned (founder, 26 Dec)', async () => {
  vi.stubEnv('VITE_SUPABASE_URL', stagingSupabase);
  open(); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Pop-ups' }));
  expect(within(screen.getByRole('region', { name: 'Pop-ups' })).getAllByRole('button')).toHaveLength(4);
  await user.click(screen.getByRole('button', { name: /^Second Spin Record Fair/ }));
  let page = within(await screen.findByRole('dialog', { name: 'Second Spin Record Fair' }));
  expect(page.getByText('Pop-up · Sample')).toBeInTheDocument();
  await user.click(page.getByRole('button', { name: 'Plan it' }));
  // On its first day, which is tomorrow.
  expect(does.onPlanOn).toHaveBeenCalledWith(expect.objectContaining({ name: 'Second Spin Record Fair' }), expect.stringMatching(/^\d{4}-\d\d-\d\d$/));
  await user.click(page.getByRole('button', { name: 'Back' }));
  await user.click(screen.getByRole('button', { name: 'Our picks' }));
  await user.click(screen.getByRole('button', { name: /^The Tin Lantern, Sponsored/ }));
  page = within(await screen.findByRole('dialog', { name: 'The Tin Lantern' }));
  expect(page.getByText('Sponsored · Sample')).toBeInTheDocument();
  expect(page.getByText('This venue pays to be in Our picks.')).toBeInTheDocument();
  await user.click(page.getByRole('button', { name: 'Plan it' })); expect(does.onPlan).toHaveBeenCalled();
});
