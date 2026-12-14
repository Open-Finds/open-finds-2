import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({ saved: vi.fn(), collections: vi.fn(), memberships: vi.fn(), added: vi.fn(), create: vi.fn(), geocode: vi.fn(), locate: vi.fn() }));
vi.mock('../lib/apiKeys', () => ({ geocodeAddress: mocks.geocode }));
vi.mock('../lib/geolocation', async (real) => ({ ...(await real<typeof import('../lib/geolocation')>()), locateUser: mocks.locate }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'me' } }, subscriptionTier: 'free', premiumUnlocked: false }) }));
vi.mock('../lib/supabase', () => ({
  fetchSavedVenues: mocks.saved, fetchCollections: mocks.collections, fetchAllCollectionMemberships: mocks.memberships, fetchCollectionLastAdded: mocks.added,
  createCollection: mocks.create, renameCollection: vi.fn(), deleteCollection: vi.fn(),
  addVenueToCollection: vi.fn(), removeVenueFromCollection: vi.fn(),
  fetchCollectionVenues: async () => [], fetchCollectionMembers: async () => [], removeCollectionMember: vi.fn(),
  insertSavedVenue: vi.fn(), updateSavedVenueCoords: vi.fn(), updateSavedVenue: vi.fn(), deleteSavedVenue: vi.fn(), hasPremium: () => false,
}));
vi.mock('../components/VenueThumb', () => ({ VenueThumb: () => null }));
vi.mock('../components/ScreenshotPicker', () => ({ ScreenshotPicker: () => null }));
vi.mock('../components/ShareCollectionModal', () => ({ ShareCollectionModal: () => null }));
vi.mock('../components/VenueDetails', () => ({ VenueDetails: () => null }));
import { VenuesPage } from './Venues';
import { resetCacheForTests } from '../lib/cache';
import { GeolocationFailure } from '../lib/geolocation';

const venue = (id: string, name: string, created: string, lat: number | null, lon: number | null, tags: string[] = [], type = 'food') => ({
  id, name, address: `1 Main St, ${name} NSW 2000, Australia`, type, tags, link: null, lat, lon, user_id: 'me', visited: false,
  personal_note: null, rating: null, collection: null, created_at: created, photo_url: null, photo_checked_at: null });
const saves = [
  venue('a', 'Parramatta Grill', '2026-12-01T00:00:00Z', -33.815, 151.0),
  venue('b', 'City Pho', '2026-12-03T00:00:00Z', -33.868, 151.209, ['vegan']),
  venue('c', 'Mystery Bar', '2026-12-04T00:00:00Z', null, null, [], 'bar'),
  venue('d', 'Newcastle Cafe', '2026-12-02T00:00:00Z', -32.93, 151.78, ['halal']),
];

beforeEach(() => {
  localStorage.clear();
  resetCacheForTests();
  mocks.saved.mockReset().mockResolvedValue(saves);
  mocks.collections.mockReset().mockResolvedValue([{ id: 'col1', name: 'Date nights', user_id: 'me', created_at: '' }]);
  mocks.added.mockReset().mockResolvedValue({});
  mocks.memberships.mockReset().mockResolvedValue({ b: ['col1'] });
  mocks.create.mockReset().mockResolvedValue({ id: 'col2', name: 'Brunch', user_id: 'me', created_at: '' });
  mocks.geocode.mockReset().mockResolvedValue({ lat: -33.87, lon: 151.21 });
  mocks.locate.mockReset().mockResolvedValue({ lat: -33.87, lon: 151.21 });
});

const page = () => render(<VenuesPage onSaveLink={vi.fn()} saveVersion={0} />);
const names = () => within(screen.getAllByRole('list')[0]).getAllByRole('button').map((b) => b.textContent ?? '');
const order = () => names().map((t) => saves.find((s) => t.startsWith(s.name))?.id);

it('lists newest first, and remembers the view picked', async () => {
  page();
  await waitFor(() => expect(order()).toEqual(['c', 'b', 'd', 'a']));
  await userEvent.click(screen.getByRole('button', { name: 'Grid view' }));
  expect(screen.getByRole('button', { name: 'Grid view' })).toHaveAttribute('aria-pressed', 'true');
  expect(JSON.parse(localStorage.getItem('unsaved:saved-venues-view')!)).toEqual({ sort: 'newest', view: 'grid' });
});

it('sorts closest from the phone, shows the distance, and puts venues with no location at the bottom', async () => {
  localStorage.setItem('unsaved:saved-venues-view', JSON.stringify({ sort: 'closest', view: 'list' }));
  page();
  await waitFor(() => expect(order()).toEqual(['b', 'a', 'd']));
  expect(screen.getByText(/Distances from your location/)).toBeInTheDocument();
  expect(screen.getAllByRole('list')[0]).toHaveTextContent('City Pho');
  expect(screen.getAllByRole('list')[0]).toHaveTextContent(/\d+ m|\d km/);
  const noLocation = screen.getByRole('region', { name: 'No location' });
  expect(noLocation).toHaveTextContent('Mystery Bar');
});

it('asks for a suburb when location is refused', async () => {
  mocks.locate.mockRejectedValue(new GeolocationFailure('denied', 'Location permission denied. Enter a suburb or postcode instead.'));
  localStorage.setItem('unsaved:saved-venues-view', JSON.stringify({ sort: 'furthest', view: 'list' }));
  page();
  const box = await screen.findByLabelText('Suburb or postcode');
  await userEvent.type(box, 'Newtown');
  await userEvent.click(screen.getByRole('button', { name: 'Use' }));
  await waitFor(() => expect(mocks.geocode).toHaveBeenCalledWith('Newtown'));
  await waitFor(() => expect(order()).toEqual(['d', 'a', 'b']));
  expect(screen.getByText(/Distances from Newtown/)).toBeInTheDocument();
});

it('filters by dietary need in the filter window, offering only tags in use', async () => {
  page();
  await waitFor(() => expect(order()).toHaveLength(4));
  await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Filter venues' }));
  const dietary = within(dialog.getByRole('group', { name: 'Dietary' }));
  expect(dietary.getAllByRole('button').map((b) => b.textContent)).toEqual(['Vegan', 'Halal']);
  await userEvent.click(dietary.getByRole('button', { name: 'Vegan' }));
  await userEvent.click(dialog.getByRole('button', { name: 'Show 1 venue' }));
  expect(order()).toEqual(['b']);
  expect(screen.getByRole('button', { name: 'Filters, 1 on' })).toBeInTheDocument();
});

it('shows collections as tabs and makes a new one from the All collections window', async () => {
  page();
  await waitFor(() => expect(order()).toHaveLength(4));
  const tabs = within(screen.getByRole('group', { name: 'Collections' }));
  await userEvent.click(tabs.getByRole('button', { name: /Date nights/ }));
  expect(order()).toEqual(['b']);
  await userEvent.click(tabs.getByRole('button', { name: /^All \d/ }));
  expect(order()).toHaveLength(4);
  await userEvent.click(tabs.getByRole('button', { name: /All collections/ }));
  const all = within(await screen.findByRole('dialog', { name: 'Collections' }));
  await userEvent.click(all.getByRole('button', { name: 'New collection' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'New collection' }));
  await userEvent.type(dialog.getByLabelText('Name'), 'Brunch');
  await userEvent.click(dialog.getByRole('button', { name: 'Create collection' }));
  await waitFor(() => expect(mocks.create).toHaveBeenCalledWith('Brunch'));
  expect(await tabs.findByRole('button', { name: /^Brunch\s*\d/ })).toHaveAttribute('aria-pressed', 'true');
});

it('shows the five collections most recently added to; the rest are in the window', async () => {
  const col = (n: number) => ({ id: `c${n}`, name: `Col ${n}`, user_id: 'me', created_at: `2026-0${n}-01T00:00:00Z` });
  mocks.collections.mockResolvedValue([1, 2, 3, 4, 5, 6, 7].map(col));
  mocks.added.mockResolvedValue({ c1: '2026-12-13T00:00:00Z' });
  page();
  const tabs = within(screen.getByRole('group', { name: 'Collections' }));
  await waitFor(() => expect(tabs.getAllByRole('button').map((b) => b.textContent)).toEqual(
    ['All 4', 'Col 1 0', 'Col 7 0', 'Col 6 0', 'Col 5 0', 'Col 4 0', 'All collections 7']));
  await userEvent.click(tabs.getByRole('button', { name: /All collections/ }));
  const all = within(await screen.findByRole('dialog', { name: 'Collections' }));
  await userEvent.click(all.getByRole('button', { name: /^Col 2/ }));
  // Picked from the window: it takes the fifth place so it shows as chosen.
  expect(tabs.getByRole('button', { name: /^Col 2/ })).toHaveAttribute('aria-pressed', 'true');
  expect(tabs.queryByRole('button', { name: /^Col 4/ })).not.toBeInTheDocument();
});

it('opens Save Venues as a window instead of a form above the list', async () => {
  page();
  await waitFor(() => expect(order()).toHaveLength(4));
  expect(screen.queryByText('Or enter the venue manually')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /Save Venues/ }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Save a venue' }));
  expect(dialog.getByText('Or enter the venue manually')).toBeInTheDocument();
});
