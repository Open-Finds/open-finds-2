import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({ saved: vi.fn(), collections: vi.fn(), memberships: vi.fn(), added: vi.fn(), positions: vi.fn(), savePositions: vi.fn(), rename: vi.fn(), del: vi.fn(), leave: vi.fn(), members: vi.fn(), deleteVenue: vi.fn(), create: vi.fn(), add: vi.fn(), geocode: vi.fn(), locate: vi.fn() }));
vi.mock('../lib/apiKeys', () => ({ geocodeAddress: mocks.geocode }));
vi.mock('../lib/geolocation', async (real) => ({ ...(await real<typeof import('../lib/geolocation')>()), locateUser: mocks.locate }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'me' } }, subscriptionTier: 'free', premiumUnlocked: false }) }));
vi.mock('../lib/supabase', () => ({
  fetchSavedVenues: mocks.saved, fetchCollections: mocks.collections, fetchAllCollectionMemberships: mocks.memberships, fetchCollectionLastAdded: mocks.added, fetchCollectionPositions: mocks.positions, saveCollectionPositions: mocks.savePositions,
  createCollection: mocks.create, renameCollection: mocks.rename, deleteCollection: mocks.del,
  addVenueToCollection: mocks.add, removeVenueFromCollection: vi.fn(),
  fetchCollectionVenues: async () => [], fetchCollectionMembers: mocks.members, removeCollectionMember: mocks.leave,
  insertSavedVenue: vi.fn(), updateSavedVenueCoords: vi.fn(), updateSavedVenue: vi.fn(), deleteSavedVenue: mocks.deleteVenue, hasPremium: () => false,
}));
vi.mock('../components/VenueThumb', () => ({ VenueThumb: () => null }));
vi.mock('../components/ScreenshotPicker', () => ({ ScreenshotPicker: () => null }));
vi.mock('../components/ShareCollectionModal', () => ({ ShareCollectionModal: () => null }));
vi.mock('../components/VenueDetails', () => ({ VenueDetails: () => null }));
vi.mock('../components/AddToPlanDialog', () => ({ AddToPlanDialog: ({ venues, onNewPlan }: { venues: { name: string }[]; onNewPlan: () => void }) => <button type="button" onClick={onNewPlan}>New plan with {venues.map((v) => v.name).join(' and ')}</button> }));
// Downloaded when it is opened; here already, so the tests don't wait for it.
import '../components/AllCollectionsDialog';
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
  mocks.positions.mockReset().mockResolvedValue({});
  mocks.savePositions.mockReset().mockResolvedValue(undefined);
  mocks.rename.mockReset().mockResolvedValue(undefined);
  mocks.del.mockReset().mockResolvedValue(undefined);
  mocks.leave.mockReset().mockResolvedValue(undefined);
  mocks.members.mockReset().mockResolvedValue([]);
  mocks.deleteVenue.mockReset().mockResolvedValue(undefined);
  mocks.memberships.mockReset().mockResolvedValue({ b: ['col1'] });
  mocks.create.mockReset().mockResolvedValue({ id: 'col2', name: 'Brunch', user_id: 'me', created_at: '' });
  mocks.geocode.mockReset().mockResolvedValue({ lat: -33.87, lon: 151.21 });
  mocks.locate.mockReset().mockResolvedValue({ lat: -33.87, lon: 151.21 });
});

const page = () => render(<VenuesPage onSaveLink={vi.fn()} onPlanSaved={vi.fn()} saveVersion={0} />);
// The venue buttons only, not each row's "⋯".
const names = () => within(screen.getAllByRole('list')[0]).getAllByRole('button')
  .filter((b) => !/^More for /.test(b.getAttribute('aria-label') ?? '')).map((b) => b.textContent ?? '');
const order = () => names().map((t) => saves.find((s) => t.startsWith(s.name))?.id);

it('lists newest first, and remembers the view picked', async () => {
  page();
  await waitFor(() => expect(order()).toEqual(['c', 'b', 'd', 'a']));
  // Sort and view are in the filter window (founder, 26 Dec 2026).
  await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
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
  const dialog = within(await screen.findByRole('dialog', { name: 'Filter' }));
  await userEvent.click(dialog.getByRole('button', { name: /^Dietary needs/ }));
  expect(dialog.getAllByRole('checkbox').map((b) => b.textContent)).toEqual(['Vegan', 'Halal']);
  await userEvent.click(dialog.getByRole('checkbox', { name: 'Vegan' }));
  await userEvent.click(dialog.getByRole('button', { name: 'Done' }));
  expect(dialog.getByRole('button', { name: /^Dietary needs/ })).toHaveTextContent('Vegan');
  await userEvent.click(dialog.getByRole('button', { name: 'Show 1 place' }));
  expect(order()).toEqual(['b']);
  expect(screen.getByRole('button', { name: 'Filters, 1 on' })).toBeInTheDocument();
});

it('filters by several kinds at once, and Clear takes them off', async () => {
  page();
  await waitFor(() => expect(order()).toHaveLength(4));
  await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Filter' }));
  expect(dialog.getByRole('button', { name: 'Clear' })).toBeDisabled();
  await userEvent.click(dialog.getByRole('button', { name: 'Food' }));
  const food = dialog.getByRole('button', { name: /^Show \d/ }).textContent;
  await userEvent.click(dialog.getByRole('button', { name: 'Bar' }));
  expect(dialog.getByRole('button', { name: /^Show \d/ }).textContent).not.toBe(food);
  await userEvent.click(dialog.getByRole('button', { name: 'Clear' }));
  expect(dialog.getByRole('button', { name: 'Show 4 places' })).toBeInTheDocument();
});

it('shows collections as tabs and makes a new one from the All collections window', async () => {
  page();
  await waitFor(() => expect(order()).toHaveLength(4));
  const tabs = within(screen.getByRole('group', { name: 'Collections' }));
  await userEvent.click(tabs.getByRole('button', { name: /Date nights/ }));
  expect(order()).toEqual(['b']);
  await userEvent.click(tabs.getByRole('button', { name: /^All \d/ }));
  expect(order()).toHaveLength(4);
  await userEvent.click(screen.getByRole('button', { name: /All collections/ }));
  const all = within(await screen.findByRole('dialog', { name: 'Collections' }, { timeout: 5000 }));
  await userEvent.click(all.getByRole('button', { name: 'New collection' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'New collection' }));
  await userEvent.type(dialog.getByLabelText('Name'), 'Brunch');
  await userEvent.click(dialog.getByRole('button', { name: 'Create collection' }));
  await waitFor(() => expect(mocks.create).toHaveBeenCalledWith('Brunch'));
  expect(await tabs.findByRole('button', { name: /^Brunch\s*\d/ })).toHaveAttribute('aria-pressed', 'true');
});

const openWindow = async () => {
  await userEvent.click(await screen.findByRole('button', { name: /All collections/ }));
  return within(await screen.findByRole('dialog', { name: 'Collections' }));
};
const rowNames = (all: ReturnType<typeof within>) =>
  within(all.getByRole('list', { name: 'All collections' })).getAllByRole('button', { pressed: false }).map((b) => b.textContent?.replace(/\d+$/, '').trim());
const cols = [
  { id: 'cz', name: 'Zoo', user_id: 'me', created_at: '2026-12-01T00:00:00Z' },
  { id: 'ca', name: 'Apple', user_id: 'me', created_at: '2026-11-01T00:00:00Z' },
  { id: 'cf', name: 'Friend list', user_id: 'sam', created_at: '2026-10-01T00:00:00Z' },
];

it('sorts the window A to Z, by most saved, and in a custom order saved to the account', async () => {
  mocks.collections.mockResolvedValue(cols);
  mocks.memberships.mockResolvedValue({ a: ['ca'], b: ['ca', 'cf'], c: ['ca'] });
  page();
  await waitFor(() => expect(order()).toHaveLength(4));
  const all = await openWindow();
  expect(rowNames(all)).toEqual(['Zoo', 'Apple', expect.stringContaining('Friend list')]);
  await userEvent.click(all.getByRole('radio', { name: 'A–Z' }));
  expect(rowNames(all)).toEqual(['Apple', expect.stringContaining('Friend list'), 'Zoo']);
  await userEvent.click(all.getByRole('radio', { name: 'Most saved' }));
  expect(rowNames(all)[0]).toBe('Apple');
  await userEvent.click(all.getByRole('radio', { name: 'Custom' }));
  // Keyboard stands in for dragging: Zoo moves below Apple, and the order is saved.
  all.getByRole('button', { name: /Move Zoo/ }).focus();
  await userEvent.keyboard('{ArrowDown}');
  await waitFor(() => expect(mocks.savePositions).toHaveBeenCalledWith(['ca', 'cz', 'cf']));
  expect(localStorage.getItem('unsaved:collections-sort')).toBe('custom');
});

it('renames in place, and deletes or leaves only after a confirmation window', async () => {
  mocks.collections.mockResolvedValue(cols);
  mocks.members.mockImplementation(async (id: string) => (id === 'cz' ? [{ user_id: 'mia', display_name: 'Mia', username: null, added_at: '' }] : []));
  page();
  await waitFor(() => expect(order()).toHaveLength(4));
  const all = await openWindow();
  expect(await all.findByText('with Mia')).toBeInTheDocument();
  // One "…" on each row, never a row of small icons (founder, 25 and 30 Dec 2026).
  expect(all.queryByRole('button', { name: /^(Add friends|Rename|Delete|Leave)/ })).not.toBeInTheDocument();
  const pick = async (collection: string, action: string) => {
    await userEvent.click(all.getByRole('button', { name: `More for ${collection}` }));
    await userEvent.click(within(await screen.findByRole('dialog', { name: collection })).getByRole('button', { name: action }));
  };
  await userEvent.click(all.getByRole('button', { name: 'More for Friend list' }));
  const theirs = within(await screen.findByRole('dialog', { name: 'Friend list' }));
  expect(theirs.queryByRole('button', { name: 'Delete collection' })).not.toBeInTheDocument();
  await userEvent.keyboard('{Escape}');
  expect(screen.getByRole('dialog', { name: 'Collections' })).toBeInTheDocument();
  // Holding a row (or a right-click) opens the same options, and does not open the collection.
  fireEvent.contextMenu(all.getByRole('button', { name: /^Zoo/ }));
  expect(within(await screen.findByRole('dialog', { name: 'Zoo' })).getByRole('button', { name: 'Add friends' })).toBeInTheDocument();
  await userEvent.keyboard('{Escape}');

  // Escape cancels a rename and keeps the window open.
  await pick('Zoo', 'Rename');
  expect(all.getByLabelText('Collection name')).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  expect(screen.getByRole('dialog', { name: 'Collections' })).toBeInTheDocument();
  expect(all.queryByLabelText('Collection name')).not.toBeInTheDocument();
  await pick('Zoo', 'Rename');
  const box = all.getByLabelText('Collection name');
  await userEvent.clear(box);
  await userEvent.type(box, 'Zoo trips{Enter}');
  await waitFor(() => expect(mocks.rename).toHaveBeenCalledWith('cz', 'Zoo trips'));

  await pick('Apple', 'Delete collection');
  const sure = within(await screen.findByRole('dialog', { name: 'Delete “Apple”?' }));
  expect(mocks.del).not.toHaveBeenCalled();
  await userEvent.click(sure.getByRole('button', { name: 'Delete collection' }));
  await waitFor(() => expect(mocks.del).toHaveBeenCalledWith('ca'));

  await pick('Friend list', 'Leave collection');
  const leave = within(await screen.findByRole('dialog', { name: 'Leave “Friend list”?' }));
  await userEvent.click(leave.getByRole('button', { name: 'Leave collection' }));
  await waitFor(() => expect(mocks.leave).toHaveBeenCalledWith('cf', 'me'));
});

it('opens Save a place as a window instead of a form above the list', async () => {
  // From Add in the menu, which opens this page with it (founder, 26 Dec 2026).
  render(<VenuesPage onSaveLink={vi.fn()} onPlanSaved={vi.fn()} saveVersion={0} initialAdd />);
  const dialog = within(await screen.findByRole('dialog', { name: 'Save a place' }));
  // The link is the main way in; typing it in is one tap away (founder, 30 Dec 2026).
  expect(dialog.getByRole('button', { name: 'Save from this link' })).toHaveClass('btn-primary');
  expect(dialog.queryByRole('button', { name: 'Save manually' })).toBeNull();
  await userEvent.click(dialog.getByRole('button', { name: 'Type it in myself' }));
  expect(dialog.getByText('Or enter the venue manually')).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'Save manually' })).toHaveClass('btn-primary');
  expect(dialog.getByRole('button', { name: 'Save from this link' })).not.toHaveClass('btn-primary');
});

it('the "⋯" on your venues opens Edit and Remove, in list view (founder, 24 Dec)', async () => {
  page();
  await waitFor(() => expect(order()).toHaveLength(4));
  expect(screen.queryByRole('button', { name: /^(Edit|Remove) / })).not.toBeInTheDocument();
  const menu = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'More for City Pho' }));
    return within(await screen.findByRole('dialog', { name: 'City Pho' }));
  };
  await userEvent.click((await menu()).getByRole('button', { name: 'Edit venue' }));
  const edit = within(await screen.findByRole('dialog', { name: 'Edit venue' }));
  expect(edit.getByDisplayValue('City Pho')).toBeInTheDocument();
  await userEvent.click(edit.getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit venue' })).not.toBeInTheDocument());

  await userEvent.click((await menu()).getByRole('button', { name: 'Remove venue' }));
  expect(mocks.deleteVenue).not.toHaveBeenCalled();
  const sure = within(await screen.findByRole('dialog', { name: 'Remove “City Pho”?' }));
  await userEvent.click(sure.getByRole('button', { name: 'Remove venue' }));
  await waitFor(() => expect(mocks.deleteVenue).toHaveBeenCalledWith('b'));
  await waitFor(() => expect(order()).toEqual(['c', 'd', 'a']));
});

it.each(['grid', 'large'])('%s view has the "⋯" too; photos view does not', async (view) => {
  localStorage.setItem('unsaved:saved-venues-view', JSON.stringify({ sort: 'newest', view }));
  const first = page();
  expect(await screen.findByRole('button', { name: 'More for City Pho' })).toBeInTheDocument();
  first.unmount();
  resetCacheForTests();
  localStorage.setItem('unsaved:saved-venues-view', JSON.stringify({ sort: 'newest', view: 'photo' }));
  page();
  expect(await screen.findByRole('button', { name: 'City Pho' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'More for City Pho' })).not.toBeInTheDocument();
});

it('chooses several venues in the view they were in, keeps them while searching, and plans them together (founder, 17 Dec)', async () => {
  const many = vi.fn(); const user = userEvent.setup();
  render(<VenuesPage onSaveLink={vi.fn()} saveVersion={0} onPlanSaved={vi.fn()} onPlanMany={many} />);
  await user.click(await screen.findByRole('button', { name: 'Filters' }));
  await user.click(screen.getByRole('button', { name: 'Photos view' }));
  await user.click(screen.getByRole('button', { name: /^Choose several for a plan/ }));
  expect(screen.getByRole('button', { name: 'Add to plan' })).toBeDisabled();
  await user.click(screen.getByRole('checkbox', { name: 'City Pho' }));
  await user.type(screen.getByLabelText('Search saved venues'), 'Parramatta');
  await user.click(await screen.findByRole('checkbox', { name: 'Parramatta Grill' }));
  expect(screen.getByText('2 selected')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Add to plan' }));
  await user.click(screen.getByRole('button', { name: 'New plan with City Pho and Parramatta Grill' }));
  expect(many.mock.calls[0][0].map((v: { id: string }) => v.id)).toEqual(['b', 'a']);
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
});

it('with nothing saved there is no search or filter, only what to do first (founder, 27 Dec)', async () => {
  mocks.saved.mockResolvedValue([]); mocks.collections.mockResolvedValue([]);
  const onFind = vi.fn();
  render(<VenuesPage onFind={onFind} onSaveLink={vi.fn()} onPlanSaved={vi.fn()} saveVersion={0} />);
  expect(await screen.findByRole('heading', { name: 'Nothing saved yet' })).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Search saved venues' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Look in Discover' }));
  expect(onFind).toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Save a place' }));
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
});

it('an empty collection offers my places to tick, several at once, and then a plan from them (founder, 30 Dec 2026)', async () => {
  mocks.memberships.mockResolvedValue({}); mocks.add.mockReset().mockResolvedValue(undefined);
  const plan = vi.fn();
  render(<VenuesPage onSaveLink={vi.fn()} onPlanSaved={vi.fn()} onPlanCollection={plan} saveVersion={0} />);
  await userEvent.click(await screen.findByRole('button', { name: /^Date nights/ }));
  expect(await screen.findByText('Nothing in this collection yet')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Create plan/ })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Add places' }));
  for (const name of [/City Pho/, /Mystery Bar/]) await userEvent.click(screen.getByRole('checkbox', { name }));
  // One of them fails: it stays ticked, and the other is in.
  mocks.add.mockImplementation(async (_: string, id: string) => { if (id === 'c') throw new Error('offline'); });
  await userEvent.click(screen.getByRole('button', { name: 'Add 2 places' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('1 could not be added');
  mocks.add.mockResolvedValue(undefined);
  await userEvent.click(screen.getByRole('button', { name: 'Add 1 place' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Create plan from this collection' }));
  expect(plan).toHaveBeenCalledWith('col1');
});
