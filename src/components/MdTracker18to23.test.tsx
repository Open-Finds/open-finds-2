import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Plan, Stop } from '../lib/supabase';

const mocks = vi.hoisted(() => ({ extras: vi.fn(), saveList: vi.fn(), geocode: vi.fn(), locate: vi.fn(), updateStop: vi.fn(), updatePlan: vi.fn(), stops: vi.fn(),
  confirm: vi.fn(), saved: vi.fn(), settings: {} as Record<string, unknown>, update: vi.fn() }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'host' } }, displayName: 'Sam', subscriptionTier: 'free', premiumUnlocked: true }) }));
vi.mock('../lib/mdPlanExtras', async original => ({ ...(await original<object>()), fetchPlanExtras: mocks.extras, saveChecklist: mocks.saveList }));
vi.mock('../lib/apiKeys', async original => ({ ...(await original<object>()), geocodeAddress: mocks.geocode }));
vi.mock('../lib/geolocation', async original => ({ ...(await original<object>()), locateUser: mocks.locate }));
vi.mock('../lib/plannerApi', () => ({ confirmPlannerEvent: mocks.confirm, savePlannerEdits: vi.fn() }));
vi.mock('../lib/mdSettings', async original => ({ ...(await original<object>()), useMdSettings: () => ({ settings: mocks.settings, update: mocks.update, error: '' }) }));
vi.mock('./VenueThumb', () => ({ VenueThumb: () => null }));
vi.mock('./InviteFriendsModal', () => ({ InviteFriendsModal: () => null }));
vi.mock('./EventShareSheet', () => ({ EventShareSheet: () => null }));
vi.mock('./AddToCalendar', () => ({ AddToCalendar: () => null }));
vi.mock('./CheckItOut', () => ({ CheckItOut: () => null }));
vi.mock('../lib/supabase', async original => ({ ...(await original<object>()),
  fetchPlan: async () => ({ id: 'p1', owner_id: 'host', title: 'Trip', date: '2099-01-02', end_time: null, end_date: null, location: null, guests_can_invite: true }) as Plan,
  fetchStops: mocks.stops, fetchRsvps: async () => [], fetchSponsoredVenues: async () => [], fetchPlanCohosts: async () => [], fetchSavedVenues: mocks.saved, fetchCollections: async () => [], fetchAllCollectionMemberships: async () => ({}),
  fetchPlannerSixStopSupport: async () => true, fetchPlannerTimingSupport: async () => true, fetchEventInfoSupport: async () => true,
  updateStop: mocks.updateStop, updatePlan: mocks.updatePlan, reorderStops: async () => undefined }));

import { DashboardPage } from '../pages/Dashboard';
import { SimplePlanner } from '../pages/SimplePlanner';
import { cleanChecklist, type ChecklistItem } from '../lib/mdPlanExtras';
import { cleanSharedItems } from '../lib/eventChecklist';
import { cleanSettings, EMPTY_SETTINGS } from '../lib/mdSettings';
import { MD_UPDATES, unseenUpdates } from '../lib/mdUpdates';
import { matchesMulti, NO_FILTER } from '../lib/mdVenueFilter';
import { MdChecklist } from './MdChecklist';
import { MdSettingsSearch } from './MdSettingsSearch';
import { MdUpdateGuide, MdUpdateNotices } from './MdUpdates';

const stop = (id: string, time: string, sort_order = 0) => ({ id, plan_id: 'p1', name: `Stop ${id}`, address: `${id} St`, time, sort_order, vibe_link: null, user_id: 'host' }) as Stop;
const saves = [{ id: 'a', name: 'Near Cafe', address: '1 A St, Bankstown NSW 2200', lat: -33.9, lon: 151.0 }, { id: 'b', name: 'Far Bar', address: '2 B St, Manly NSW 2095', lat: -33.8, lon: 151.28 }]
  .map(v => ({ ...v, type: 'food', tags: [], link: null, user_id: 'host', created_at: '', photo_url: null, photo_checked_at: null }));

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  Object.values(mocks).forEach(mock => { if (typeof mock === 'function') mock.mockReset(); });
  mocks.settings = EMPTY_SETTINGS;
  mocks.extras.mockResolvedValue({ checklist: null });
  mocks.saveList.mockResolvedValue(undefined);
  mocks.stops.mockResolvedValue([stop('1', '19:00:00'), stop('2', '20:30:00', 1)]);
  mocks.updateStop.mockImplementation(async (id, patch) => ({ ...stop(id, '20:30:00', 1), ...patch }));
  mocks.updatePlan.mockImplementation(async (_id, patch) => ({ id: 'p1', owner_id: 'host', title: 'Trip', date: '2099-01-02', guests_can_invite: true, ...patch }));
  mocks.confirm.mockResolvedValue('p1'); mocks.saved.mockResolvedValue(saves);
});

it('the event page has no checklist while its toggle is off', async () => {
  render(<DashboardPage id="p1" />);
  await screen.findAllByRole('button', { name: 'Edit stop' });
  expect(screen.queryByRole('button', { name: /checklist/i })).not.toBeInTheDocument();
  expect(mocks.extras).not.toHaveBeenCalled();
});

it('tracker 20: any or all of several types, collections and needs', () => {
  const venue = { id: 'v', name: 'X', type: 'food', tags: ['vegan'] };
  const inside = { v: ['c1'] };
  const picks = { ...NO_FILTER, types: ['food' as const, 'bar' as const], collections: ['c1'] };
  expect(matchesMulti(venue, picks, inside)).toBe(true);
  expect(matchesMulti(venue, { ...picks, match: 'all' }, inside)).toBe(false);
  expect(matchesMulti(venue, { match: 'all', types: ['food'], collections: ['c1'], dietary: ['vegan'] }, inside)).toBe(true);
  expect(matchesMulti(venue, { ...NO_FILTER, collections: ['c2'] }, inside)).toBe(false);
  expect(matchesMulti(venue, NO_FILTER, {})).toBe(true);
});

describe('tracker 21: checklist', () => {
  const Host = ({ view = 'page', first = null, canEdit = true }: { view?: 'page' | 'popup'; first?: ChecklistItem[] | null; canEdit?: boolean }) => {
    const [items, setItems] = useState(first);
    // Tracker 41: guests see the shared items (from md_guest_checklist), not the host's list.
    return <MdChecklist items={items} shared={canEdit ? null : cleanSharedItems(items)} view={view} canEdit={canEdit} onSave={async next => { mocks.saveList(next); setItems(next); }} />;
  };
  const two = [{ id: 'a', text: 'Tickets', done: false }, { id: 'b', text: 'Water', done: false }];
  it('is only a button until added, then adds, edits, ticks and sorts', async () => {
    const user = userEvent.setup(); render(<Host />);
    expect(screen.queryByText('Checklist')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add a checklist' }));
    await user.type(screen.getByLabelText('New checklist item'), 'Tickets{Enter}');
    await user.type(screen.getByLabelText('New checklist item'), 'Water{Enter}');
    await user.click(screen.getByRole('button', { name: 'Edit Water' })); const edit = screen.getByRole('textbox', { name: 'Edit Water' }); await user.clear(edit); await user.type(edit, 'Snacks{Enter}');
    await user.click(screen.getByLabelText('Snacks, done'));
    screen.getByRole('button', { name: /^Reorder Snacks/ }).focus(); await user.keyboard('{ArrowUp}');
    expect(mocks.saveList.mock.lastCall![0].map((item: ChecklistItem) => [item.text, item.done])).toEqual([['Snacks', true], ['Tickets', false]]);
  });
  it('opens in a window when set to pop-up, and guests can only read it', async () => {
    const user = userEvent.setup(); render(<Host view="popup" first={two} canEdit={false} />);
    expect(screen.queryByText('Tickets')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /View checklist/ }));
    const window = within(screen.getByRole('dialog'));
    expect(window.getByText('Tickets')).toBeInTheDocument();
    expect(window.getByLabelText('Tickets, done')).toBeDisabled();
    expect(window.queryByLabelText('New checklist item')).not.toBeInTheDocument();
  });
  it('a guest sees nothing when there is no checklist, and damaged items are dropped', () => {
    const { container } = render(<Host canEdit={false} />);
    expect(container).toBeEmptyDOMElement();
    expect(cleanChecklist([{ id: 1 }, null, { id: 'a', text: 'Ok' }])).toEqual([{ id: 'a', text: 'Ok', done: false }]);
  });
  it('quick taps on the event page are all kept', async () => {
    mocks.extras.mockResolvedValue({ checklist: two });
    const user = userEvent.setup(); render(<DashboardPage id="p1" checklistView="page" />);
    await user.click(await screen.findByLabelText('Tickets, done'));
    await user.click(screen.getByLabelText('Water, done'));
    await waitFor(() => expect(mocks.saveList).toHaveBeenCalledTimes(2));
    expect(mocks.saveList.mock.lastCall![1].every((item: ChecklistItem) => item.done)).toBe(true);
  });
});

it('tracker 22: distances from the place entered, then from the previous stop', async () => {
  const user = userEvent.setup();
  render(<SimplePlanner distances onDone={vi.fn()} onCancel={vi.fn()} onDirty={vi.fn()} />);
  await user.click(await screen.findByRole('button', { name: /^Just one day/ }));
  await user.click(screen.getByRole('button', { name: /^Decide later/ }));
  await user.click(screen.getByRole('button', { name: /^My saved places/ }));
  const row = (name: string) => screen.getByRole('checkbox', { name: new RegExp(`^${name}`) });
  await screen.findByRole('checkbox', { name: /^Near Cafe/ });
  await user.type(screen.getByLabelText('Show distance from'), 'Bankstown{Enter}');
  await waitFor(() => expect(row('Near Cafe')).toHaveTextContent('close by'));
  expect(mocks.geocode).not.toHaveBeenCalled();
  mocks.geocode.mockResolvedValue({ lat: -33.8, lon: 151.28 });
  await user.clear(screen.getByLabelText('Show distance from')); await user.type(screen.getByLabelText('Show distance from'), '2095{Enter}');
  await waitFor(() => expect(row('Far Bar')).toHaveTextContent('close by'));
  await user.click(row('Near Cafe'));
  await user.click(screen.getByRole('button', { name: 'Add 1 place' }));
  await user.click(screen.getByRole('button', { name: 'Saved' }));
  await user.click(await screen.findByRole('radio', { name: 'Previous stop' }));
  expect(row('Far Bar')).toHaveTextContent('28 km');
});

it('tracker 23: finds a setting on the page or in MD\'s Settings, and goes to it', async () => {
  const user = userEvent.setup(); const onMd = vi.fn();
  const Page = () => { const page = useRef<HTMLDivElement>(null); return <div ref={page}><MdSettingsSearch page={page} onMd={onMd} />
    <details data-testid="account"><summary>Profile</summary><h2>Login and security</h2></details></div>; };
  render(<Page />);
  await user.click(screen.getByRole('button', { name: 'Search settings' }));
  const window = within(screen.getByRole('dialog'));
  expect(window.queryByText('Subscription')).not.toBeInTheDocument();
  await user.type(window.getByLabelText('Search settings'), 'security');
  await user.click(window.getByRole('button', { name: /Email and password/ }));
  await waitFor(() => expect(screen.getByTestId('account')).toHaveAttribute('open'));
  await waitFor(() => expect(screen.getByText('Login and security')).toHaveFocus());
  await user.click(screen.getByRole('button', { name: 'Search settings' }));
  await user.type(within(screen.getByRole('dialog')).getByLabelText('Search settings'), 'event checklist');
  await user.click(screen.getByRole('button', { name: /Event checklist/ }));
  await waitFor(() => expect(onMd).toHaveBeenCalledWith('md-eventChecklist'));
});

describe('tracker 18: new updates in notifications', () => {
  it('shows only with its toggle, and not once seen or paused', () => {
    expect(unseenUpdates(EMPTY_SETTINGS)).toEqual([]);
    const on = cleanSettings({ features: { updateNotices: true }, seenUpdates: ['20-multi-filter', 5] });
    expect(unseenUpdates(on)).toHaveLength(MD_UPDATES.length - 1);
    expect(unseenUpdates({ ...on, paused: true })).toEqual([]);
  });
  it('tapping one turns the feature on and starts its steps', async () => {
    mocks.settings = cleanSettings({ features: { updateNotices: true } }); const onTry = vi.fn(); const user = userEvent.setup();
    render(<MdUpdateNotices owner="host" onTry={onTry} />);
    await user.click(screen.getByRole('button', { name: /^Filter by several/ }));
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ features: { updateNotices: true, multiFilter: true }, seenUpdates: ['20-multi-filter'] }));
    const filter = MD_UPDATES.find(update => update.id === '20-multi-filter')!;
    expect(onTry).toHaveBeenCalledWith(filter);
    const close = vi.fn(); render(<MdUpdateGuide update={filter} onClose={close} />);
    expect(screen.getByText(/Step 1 of 3/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next step' })); await user.click(screen.getByRole('button', { name: 'Next step' }));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(close).toHaveBeenCalled();
  });
});
