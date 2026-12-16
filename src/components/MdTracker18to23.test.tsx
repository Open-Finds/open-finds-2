import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Plan, Stop } from '../lib/supabase';

const mocks = vi.hoisted(() => ({ extras: vi.fn(), saveDays: vi.fn(), saveList: vi.fn(), geocode: vi.fn(), locate: vi.fn(), updateStop: vi.fn(), updatePlan: vi.fn(), stops: vi.fn(),
  confirm: vi.fn(), saved: vi.fn(), settings: {} as Record<string, unknown>, update: vi.fn() }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'host' } }, displayName: 'Sam', subscriptionTier: 'free', premiumUnlocked: true }) }));
vi.mock('../lib/mdPlanExtras', async original => ({ ...(await original<object>()), fetchPlanExtras: mocks.extras, saveStopDays: mocks.saveDays, saveChecklist: mocks.saveList }));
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
  fetchStops: mocks.stops, fetchRsvps: async () => [], fetchSponsoredVenues: async () => [], fetchPlanCohosts: async () => [], fetchSavedVenues: mocks.saved,
  fetchPlannerSixStopSupport: async () => true, fetchPlannerTimingSupport: async () => true, fetchEventInfoSupport: async () => true,
  updateStop: mocks.updateStop, updatePlan: mocks.updatePlan, reorderStops: async () => undefined }));

import { DashboardPage } from '../pages/Dashboard';
import { SimplePlanner } from '../pages/SimplePlanner';
import { cleanChecklist, cleanDays, endFor, shiftDays, withDays, type ChecklistItem } from '../lib/mdPlanExtras';
import { cleanSettings, EMPTY_SETTINGS } from '../lib/mdSettings';
import { MD_UPDATES, unseenUpdates } from '../lib/mdUpdates';
import { matchesMulti, NO_FILTER } from '../lib/mdVenueFilter';
import { scheduleStops, type DraftStop, type PlannerDraft } from '../lib/planner';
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
  mocks.extras.mockResolvedValue({ days: {}, checklist: null });
  mocks.saveDays.mockResolvedValue(undefined); mocks.saveList.mockResolvedValue(undefined);
  mocks.stops.mockResolvedValue([stop('1', '19:00:00'), stop('2', '20:30:00', 1)]);
  mocks.updateStop.mockImplementation(async (id, patch) => ({ ...stop(id, '20:30:00', 1), ...patch }));
  mocks.updatePlan.mockImplementation(async (_id, patch) => ({ id: 'p1', owner_id: 'host', title: 'Trip', date: '2099-01-02', guests_can_invite: true, ...patch }));
  mocks.confirm.mockResolvedValue('p1'); mocks.saved.mockResolvedValue(saves);
});

describe('tracker 19: dates and optional times', () => {
  it('orders by day, then time, with no-time stops last that day', () => {
    const days = { b: { date: '2099-01-03' }, c: { noTime: true } };
    expect(withDays([stop('b', '09:00'), stop('c', '08:00'), stop('a', '19:00')], days, '2099-01-02').map(s => s.id)).toEqual(['a', 'c', 'b']);
  });
  it('drops damaged data, stretches the finish, and moves days with the event (across a clock change)', () => {
    expect(cleanDays({ a: { date: '2099-02-31' }, b: null, c: { date: '2099-01-03', noTime: 'yes' } })).toEqual({ c: { date: '2099-01-03' } });
    expect(endFor('2099-01-02', null, null, ['2099-01-04'])).toEqual({ end_date: '2099-01-04', end_time: '23:59' });
    expect(endFor('2099-01-02', '2099-01-05', '17:00:00', ['2099-01-04'])).toBeNull();
    expect(shiftDays({ a: { date: '2026-10-03' }, b: { noTime: true } }, '2026-10-02', '2026-10-05')).toEqual({ a: { date: '2026-10-06' }, b: { noTime: true } });
  });
  it('works out blank times per day', () => {
    const draft = (name: string, when: object) => ({ name, address: name, time: '00:00', ...when }) as DraftStop;
    const list = scheduleStops([draft('c', { mdDate: '2099-01-03' }), draft('a', {}), draft('b', {}), draft('d', { mdDate: '2099-01-03', mdNoTime: true })], '2099-01-02', '10:00', false);
    expect(list.map(s => [s.name, s.time, s.mdDate, !!s.mdNoTime])).toEqual([['a', '10:00', '2099-01-02', false], ['b', '11:30', '2099-01-02', false], ['c', '10:00', '2099-01-03', false], ['d', '11:30', '2099-01-03', true]]);
  });
  it('a new plan saves each stop on its own day and finishes on the last one', async () => {
    const done = vi.fn(); const user = userEvent.setup();
    mocks.stops.mockResolvedValue([stop('s1', '09:00', 0), stop('s2', '10:00', 1)]);
    render(<SimplePlanner stopDates onDone={done} onCancel={vi.fn()} onDirty={vi.fn()} />);
    await user.click(await screen.findByRole('radio', { name: 'Saved venues' }));
    await user.click(await screen.findByRole('button', { name: 'Add Near Cafe' }));
    await user.click(screen.getByRole('button', { name: 'Add Far Bar' }));
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.change(await screen.findByLabelText('Date for Far Bar'), { target: { value: '2099-01-09' } });
    await user.click(screen.getByLabelText('No set time for Far Bar'));
    await user.click(screen.getByRole('button', { name: 'Create plan' })); await user.click(screen.getByRole('button', { name: 'Today, all day' }));
    await waitFor(() => expect(done).toHaveBeenCalledWith('p1'));
    const sent = mocks.confirm.mock.calls[0][0] as PlannerDraft;
    expect(sent.stops.map(s => s.name)).toEqual(['Near Cafe', 'Far Bar']);
    expect(sent).toMatchObject({ endDate: '2099-01-09', endTime: '23:59' });
    expect(mocks.saveDays.mock.calls[0][1].s2).toEqual({ date: '2099-01-09', noTime: true });
  });
  it('Decide later: a date already given to a stop is dropped, not refused (founder, 17 Dec)', async () => {
    const user = userEvent.setup();
    render(<SimplePlanner mode="saved" stopDates onDone={vi.fn()} onCancel={vi.fn()} onDirty={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Add Near Cafe' }));
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.change(await screen.findByLabelText('Date for Near Cafe'), { target: { value: '2099-01-03' } });
    await user.click(screen.getByRole('button', { name: 'Create plan' }));
    await user.click(screen.getByRole('button', { name: 'Decide later' }));
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalled());
    const sent = mocks.confirm.mock.calls[0][0] as PlannerDraft;
    expect(sent.date).toBe('2099-12-31');
    expect(sent.stops.map(s => s.mdDate)).toEqual(['2099-12-31']);
  });
  it('without its toggle, or when the table cannot be read, the planner is unchanged', async () => {
    mocks.extras.mockRejectedValue(new Error('missing'));
    const user = userEvent.setup();
    render(<SimplePlanner stopDates onDone={vi.fn()} onCancel={vi.fn()} onDirty={vi.fn()} />);
    await user.click(await screen.findByRole('radio', { name: 'Saved venues' }));
    await user.click(await screen.findByRole('button', { name: 'Add Near Cafe' }));
    expect(screen.queryByLabelText('Date for Near Cafe')).not.toBeInTheDocument();
    expect(screen.getByText(/Dates for stops aren't available/)).toBeInTheDocument();
  });
  it('the event page groups by day, and the pencil moves a stop to another day', async () => {
    const user = userEvent.setup(); const { fireEvent } = await import('@testing-library/react');
    render(<DashboardPage id="p1" stopDates />);
    await screen.findByText('Stop 2');
    await waitFor(() => expect(mocks.extras).toHaveBeenCalled());
    await user.click(screen.getAllByRole('button', { name: 'Edit stop' })[1]);
    fireEvent.change(await screen.findByLabelText('Date'), { target: { value: '2099-01-04' } });
    await user.click(screen.getByRole('button', { name: /^Save$/ }));
    expect(await screen.findByRole('heading', { name: /4 Jan/ })).toBeInTheDocument();
    expect(mocks.saveDays).toHaveBeenCalledWith('p1', { 2: { date: '2099-01-04', noTime: false } });
    expect(mocks.updatePlan).toHaveBeenCalledWith('p1', { end_date: '2099-01-04', end_time: '23:59' });
  });
  it('is not on the event page while the toggle is off', async () => {
    render(<DashboardPage id="p1" />);
    await userEvent.click((await screen.findAllByRole('button', { name: 'Edit stop' }))[0]);
    expect(screen.queryByLabelText('Date')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /checklist/i })).not.toBeInTheDocument();
    expect(mocks.extras).not.toHaveBeenCalled();
  });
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
    return <MdChecklist items={items} view={view} canEdit={canEdit} onSave={async next => { mocks.saveList(next); setItems(next); }} />;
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
    mocks.extras.mockResolvedValue({ days: {}, checklist: two });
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
  await user.click(await screen.findByRole('radio', { name: 'Saved venues' }));
  await screen.findByRole('button', { name: 'Add Near Cafe' });
  await user.type(screen.getByLabelText('Show distance from'), 'Bankstown{Enter}');
  expect(await screen.findByText('10 m away')).toBeInTheDocument();
  expect(mocks.geocode).not.toHaveBeenCalled();
  mocks.geocode.mockResolvedValue({ lat: -33.8, lon: 151.28 });
  await user.clear(screen.getByLabelText('Show distance from')); await user.type(screen.getByLabelText('Show distance from'), '2095{Enter}');
  await waitFor(() => expect(within(screen.getByRole('button', { name: 'Add Far Bar' })).getByText('10 m away')).toBeInTheDocument());
  await user.click(screen.getByRole('button', { name: 'Add Near Cafe' }));
  await user.click(screen.getByRole('radio', { name: 'Previous stop' }));
  expect(within(screen.getByRole('button', { name: 'Add Far Bar' })).getByText('28 km away')).toBeInTheDocument();
});

it('tracker 23: finds a setting on the page or in MD\'s Settings, and goes to it', async () => {
  const user = userEvent.setup(); const onMd = vi.fn();
  const Page = () => { const page = useRef<HTMLDivElement>(null); return <div ref={page}><MdSettingsSearch page={page} onMd={onMd} />
    <details data-testid="account"><summary>Profile</summary><h2>Change Password</h2></details></div>; };
  render(<Page />);
  await user.click(screen.getByRole('button', { name: 'Search settings' }));
  const window = within(screen.getByRole('dialog'));
  expect(window.queryByText('Subscription')).not.toBeInTheDocument();
  await user.type(window.getByLabelText('Search settings'), 'security');
  await user.click(window.getByRole('button', { name: /Change password/ }));
  await waitFor(() => expect(screen.getByTestId('account')).toHaveAttribute('open'));
  await waitFor(() => expect(screen.getByText('Change Password')).toHaveFocus());
  await user.click(screen.getByRole('button', { name: 'Search settings' }));
  await user.type(within(screen.getByRole('dialog')).getByLabelText('Search settings'), 'event checklist');
  await user.click(screen.getByRole('button', { name: /Event checklist/ }));
  await waitFor(() => expect(onMd).toHaveBeenCalledWith('md-eventChecklist'));
});

describe('tracker 18: new updates in notifications', () => {
  it('shows only with its toggle, and not once seen or paused', () => {
    expect(unseenUpdates(EMPTY_SETTINGS)).toEqual([]);
    const on = cleanSettings({ features: { updateNotices: true }, seenUpdates: ['19-stop-dates', 5] });
    expect(unseenUpdates(on)).toHaveLength(MD_UPDATES.length - 1);
    expect(unseenUpdates({ ...on, paused: true })).toEqual([]);
  });
  it('tapping one turns the feature on and starts its steps', async () => {
    mocks.settings = cleanSettings({ features: { updateNotices: true } }); const onTry = vi.fn(); const user = userEvent.setup();
    render(<MdUpdateNotices owner="host" onTry={onTry} />);
    await user.click(screen.getByRole('button', { name: /^Filter by several/ }));
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ features: { updateNotices: true, multiFilter: true }, seenUpdates: ['20-multi-filter'] }));
    expect(onTry).toHaveBeenCalledWith(MD_UPDATES[1]);
    const close = vi.fn(); render(<MdUpdateGuide update={MD_UPDATES[1]} onClose={close} />);
    expect(screen.getByText(/Step 1 of 3/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next step' })); await user.click(screen.getByRole('button', { name: 'Next step' }));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(close).toHaveBeenCalled();
  });
});
