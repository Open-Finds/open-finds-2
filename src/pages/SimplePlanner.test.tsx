import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const mocks = vi.hoisted(() => ({ saved: vi.fn(), confirm: vi.fn(), edits: vi.fn(), plan: vi.fn(), stops: vi.fn(), timing: vi.fn(), support: vi.fn(), geocode: vi.fn(), info: vi.fn(), quiet: vi.fn(), locate: vi.fn(), days: vi.fn(), search: vi.fn() }));
vi.mock('../lib/geolocation', () => ({ quietLocation: mocks.quiet, locateUser: mocks.locate }));
vi.mock('../lib/apiKeys', () => ({ geocodeAddress: mocks.geocode, searchGooglePlaces: mocks.search }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'qa' } }, displayName: 'QA', subscriptionTier: 'free', premiumUnlocked: true }) }));
vi.mock('../lib/supabase', () => ({ fetchSavedVenues: mocks.saved, fetchCollectionVenueIds: async () => ['f0', 'd0'],
  fetchPlan: mocks.plan, fetchStops: mocks.stops, canEditPlan: async (p: { owner_id?: string } | null, u: string) => p?.owner_id === u, sortStopsForNight: <T,>(rows: T[]) => rows, nightKey: (t: string) => (t < '05:00' ? '1' : '0') + t,
  fetchPlannerSixStopSupport: mocks.support, fetchPlannerTimingSupport: mocks.timing, hasPremium: () => true, fetchEventInfoSupport: mocks.info, fetchPlannerDaysSupport: mocks.days, fetchCollections: async () => [{ id: 'c1', name: 'Japan' }] }));
vi.mock('../lib/plannerApi', () => ({ confirmPlannerEvent: mocks.confirm, savePlannerEdits: mocks.edits }));
vi.mock('../components/VenueThumb', () => ({ VenueThumb: () => null }));
import { SimplePlanner } from './SimplePlanner';
import { localDate, type PlannerDraft } from '../lib/planner';

const venue = (id: string, name: string, type: string) => ({ id, name, address: `${id} Test St`, type, tags: [], link: null, lat: -33.8, lon: 151.2,
  user_id: 'qa', visited: false, personal_note: null, rating: null, collection: null, created_at: '', photo_url: null, photo_checked_at: null });
const saves = [{ ...venue('f0', 'Food One', 'food'), address: '9 Restwell St, Bankstown NSW 2200' }, venue('f1', 'Food Two', 'food'), venue('d0', 'Sweet One', 'dessert'), venue('c0', 'Cafe One', 'cafe')];
const done = vi.fn();
beforeEach(() => {
  localStorage.clear(); done.mockReset();
  mocks.saved.mockReset().mockResolvedValue(saves);
  mocks.confirm.mockReset().mockResolvedValue('new-plan');
  mocks.edits.mockReset().mockResolvedValue('plan-1');
  mocks.plan.mockReset().mockResolvedValue({ id: 'plan-1', owner_id: 'qa', title: 'Friday out', date: '2026-12-11', end_time: null, end_date: null, location: null, type: 'food' });
  mocks.stops.mockReset().mockResolvedValue([
    { id: 's1', plan_id: 'plan-1', name: 'Food One', address: '9 Restwell St, Bankstown NSW 2200', time: '18:00:00', vibe_link: null, sort_order: 0, venue_partner_id: null },
    { id: 's2', plan_id: 'plan-1', name: 'Sweet One', address: 'd0 Test St', time: '20:15:00', vibe_link: null, sort_order: 1, venue_partner_id: null }]);
  mocks.days.mockReset().mockResolvedValue(true); mocks.search.mockReset();
  mocks.timing.mockReset().mockResolvedValue(true);
  mocks.info.mockReset().mockResolvedValue(true); sessionStorage.clear();
  mocks.quiet.mockReset().mockResolvedValue(null); mocks.locate.mockReset();
  mocks.support.mockReset().mockResolvedValue(true);
  mocks.geocode.mockReset().mockResolvedValue({ lat: -33.8, lon: 151.2 });
});
const renderPlanner = (props: Partial<Parameters<typeof SimplePlanner>[0]> = {}) =>
  render(<SimplePlanner onDone={done} onCancel={vi.fn()} onDirty={vi.fn()} {...props} />);
const itinerary = () => within(screen.getByRole('list', { name: 'Itinerary stops' }));
const sent = () => mocks.confirm.mock.calls[0][0] as PlannerDraft;
type User = ReturnType<typeof userEvent.setup>;
/** A new plan opens on Randomise; the switch at the top changes how to pick. */
const begin = async (user: User, way: 'Randomise' | 'Saved venues' | 'Own place' = 'Randomise') => {
  await user.click(await screen.findByRole('radio', { name: way }));
};
/** Create plan, answering "When is it?" with today when it asks. */
const create = async (user: User) => {
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  const today = screen.queryByRole('button', { name: 'Today, all day' });
  if (today) await user.click(today);
};

it('random night: pick a mix, randomise, reshuffle, then finalise with every detail left blank', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user);
  await waitFor(() => expect(mocks.saved).toHaveBeenCalled());
  expect(screen.getByRole('button', { name: /Randomise/ })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'More Food stops' }));
  await user.click(screen.getByRole('button', { name: 'More Dessert stops' }));
  await user.click(screen.getByRole('button', { name: /Randomise/ }));
  expect(itinerary().getAllByRole('listitem')).toHaveLength(2);
  expect(itinerary().getByText('Sweet One')).toBeInTheDocument();
  expect(itinerary().getByText('d0 Test St')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /Reshuffle/ }));
  expect(itinerary().getAllByRole('listitem')).toHaveLength(2);
  // Create plan saves straight away: no separate Finalise page (founder, 8 Dec).
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalledWith('new-plan'));
  const plan = sent();
  expect(plan.name).toMatch(/^Out with /);
  expect(plan.date).toBe(localDate());
  expect(plan.stops.map((s) => s.time)).toEqual(['00:00', '00:00']);
  expect(plan).toMatchObject({ startTime: '00:00', endTime: '23:59', endNextDay: false });
});

it('caps each category at how many saves it has, and shows that number', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user);
  await waitFor(() => expect(screen.getByLabelText('Dessert desired stops').closest('.rounded-lg')).toHaveTextContent('1 saved'));
  await user.click(screen.getByRole('button', { name: 'More Dessert stops' }));
  expect(screen.getByRole('button', { name: 'More Dessert stops' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'More Nightlife stops' })).toBeDisabled();
});

it('adding a category and randomising again adds a venue for it (founder phone test, 6 Dec)', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user);
  await waitFor(() => expect(screen.getByRole('button', { name: 'More Cafe stops' })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: 'More Food stops' }));
  await user.click(screen.getByRole('button', { name: 'More Dessert stops' }));
  await user.click(screen.getByRole('button', { name: /Randomise/ }));
  expect(itinerary().getAllByRole('listitem')).toHaveLength(2);
  await user.click(screen.getByRole('button', { name: 'More Cafe stops' }));
  await user.click(screen.getByRole('button', { name: 'More Food stops' }));
  await user.click(screen.getByRole('button', { name: /Reshuffle/ }));
  expect(itinerary().getAllByRole('listitem')).toHaveLength(4);
  expect(itinerary().getByText('Cafe One')).toBeInTheDocument();
});

it('saved venues: details typed under Own place are kept, tap venues, and create', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Own place');
  await user.type(screen.getByLabelText(/Event name/), 'Saturday');
  await user.click(screen.getByRole('button', { name: /Date and time/ }));
  await user.type(screen.getByLabelText('Start time'), '18:00');
  await user.type(screen.getByLabelText('Finish time'), '01:00');
  await begin(user, 'Saved venues');
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  await user.click(screen.getByRole('button', { name: 'Add Food Two' }));
  expect(screen.getByRole('button', { name: 'Remove Cafe One' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('Drag to reorder')).toBeInTheDocument();
  screen.getByRole('button', { name: /^Reorder Food Two, stop 2 of 2/ }).focus();
  await user.keyboard('{ArrowUp}');
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  const plan = sent();
  expect(plan.name).toBe('Saturday');
  // Nobody chose a time for either stop (founder, 17 Dec).
  expect(plan.stops.map((s) => [s.name, s.time, s.timeSet])).toEqual([['Food Two', '18:00', false], ['Cafe One', '18:00', false]]);
  expect(plan).toMatchObject({ startTime: '18:00', endTime: '01:00', endNextDay: true });
});

it('shows ten saves at a time, filters by category, and starts with a shared venue picked', async () => {
  mocks.saved.mockResolvedValue(Array.from({ length: 13 }, (_, i) => venue(`m${i}`, `Many ${i}`, i < 12 ? 'bar' : 'food')));
  renderPlanner({ seed: [{ id: 's', name: 'Shared Spot', address: '1 Share St', category: 'food', link: null, source: 'external', entityKind: 'venue', lat: null, lon: null, tags: [] }] });
  const user = userEvent.setup();
  await screen.findByRole('button', { name: 'Add Many 0' });
  expect(itinerary().getByText('Shared Spot')).toBeInTheDocument();
  expect(within(screen.getByRole('list', { name: 'Saved venues' })).getAllByRole('listitem')).toHaveLength(10);
  await user.click(screen.getByRole('button', { name: 'Show more (3 left)' }));
  expect(within(screen.getByRole('list', { name: 'Saved venues' })).getAllByRole('listitem')).toHaveLength(13);
  await user.click(screen.getByRole('button', { name: /Food$/ }));
  expect(within(screen.getByRole('list', { name: 'Saved venues' })).getAllByRole('listitem')).toHaveLength(1);
});

it('a collection plan only offers that collection', async () => {
  renderPlanner({ collectionId: 'col' });
  await begin(userEvent.setup(), 'Saved venues');
  await screen.findByRole('button', { name: 'Add Food One' });
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Add Cafe One' })).not.toBeInTheDocument());
  expect(screen.getByRole('button', { name: 'Add Sweet One' })).toBeInTheDocument();
});

it('keeps the venues and shows the problem when finalising fails', async () => {
  mocks.confirm.mockRejectedValue(new Error('Network down'));
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Saved venues');
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  await create(user);
  expect(await screen.findByRole('alert')).toHaveTextContent('Network down');
  expect(screen.getByRole('button', { name: 'Remove Cafe One' })).toBeInTheDocument();
  expect(done).not.toHaveBeenCalled();
});

it('saved venues: search by suburb, category or tag', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Saved venues');
  await screen.findByRole('button', { name: 'Add Food One' });
  const list = () => within(screen.getByRole('list', { name: 'Saved venues' })).getAllByRole('listitem');
  await user.type(screen.getByLabelText('Search your saved venues'), 'bankstown');
  expect(list()).toHaveLength(1);
  await user.clear(screen.getByLabelText('Search your saved venues'));
  await user.type(screen.getByLabelText('Search your saved venues'), 'dessert');
  expect(screen.getByRole('button', { name: 'Add Sweet One' })).toBeInTheDocument();
  expect(list()).toHaveLength(1);
  await user.type(screen.getByLabelText('Search your saved venues'), ' liverpool');
  expect(screen.getByText(/No saved venues match/)).toBeInTheDocument();
});

it('random night only uses saves within the travel limit of the starting place, looked up on Randomise', async () => {
  // Food One is next door; Food Two is about 30 km away (an hour's drive, estimated).
  mocks.saved.mockResolvedValue([venue('f0', 'Food One', 'food'), { ...venue('f1', 'Food Two', 'food'), lat: -34.07 }]);
  renderPlanner(); const user = userEvent.setup();
  await begin(user);
  await waitFor(() => expect(screen.getByRole('button', { name: 'More Food stops' })).toBeEnabled());
  await user.type(screen.getByLabelText(/From where/), 'Bankstown');
  expect(mocks.geocode).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'More Food stops' }));
  await user.click(screen.getByRole('button', { name: 'More Food stops' }));
  await user.click(screen.getByRole('button', { name: /Randomise/ }));
  await waitFor(() => expect(mocks.geocode).toHaveBeenCalledWith('Bankstown'));
  expect(await itinerary().findByText('Food One')).toBeInTheDocument();
  expect(itinerary().queryByText('Food Two')).not.toBeInTheDocument();
  expect(screen.getByText(/within 30 min of Bankstown/)).toBeInTheDocument();
});

it("says when the starting place can't be found", async () => {
  mocks.geocode.mockResolvedValue(null);
  renderPlanner(); const user = userEvent.setup();
  await begin(user);
  await waitFor(() => expect(screen.getByRole('button', { name: 'More Food stops' })).toBeEnabled());
  await user.type(screen.getByLabelText(/From where/), 'Nowhereville');
  await user.click(screen.getByRole('button', { name: 'More Food stops' }));
  await user.click(screen.getByRole('button', { name: /Randomise/ }));
  expect(await screen.findByText(/Couldn't find “Nowhereville”/)).toBeInTheDocument();
});

it('finds the starting suburb from your own saves, with no lookup', async () => {
  mocks.saved.mockResolvedValue([{ ...venue('f0', 'Food One', 'food'), address: '9 Restwell St, Bankstown NSW 2200' }, { ...venue('f1', 'Food Two', 'food'), lat: -34.07 }]);
  renderPlanner(); const user = userEvent.setup();
  await begin(user);
  await waitFor(() => expect(screen.getByRole('button', { name: 'More Food stops' })).toBeEnabled());
  await user.type(screen.getByLabelText(/From where/), 'bankstown');
  await user.click(screen.getByRole('button', { name: 'More Food stops' }));
  await user.click(screen.getByRole('button', { name: /Randomise/ }));
  expect(await itinerary().findByText('Food One')).toBeInTheDocument();
  expect(mocks.geocode).not.toHaveBeenCalled();
  expect(screen.getByLabelText(/From where/)).toHaveAttribute('placeholder', 'Any suburb');
});

it("the pencil on a plan opens it here with its stops in, and saves changes to that plan (founder, 7 Dec)", async () => {
  renderPlanner({ editPlanId: 'plan-1' }); const user = userEvent.setup();
  expect(screen.getByRole('heading', { name: 'Edit stops' })).toBeInTheDocument();
  await waitFor(() => expect(itinerary().getAllByRole('listitem')).toHaveLength(2));
  expect(itinerary().getByText('Food One')).toBeInTheDocument();
  // Saved venues is open, so adding a stop is one tap.
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  await user.click(screen.getByRole('button', { name: 'Remove Sweet One from the itinerary' }));
  // Saves straight away: name, date and times are edited on the Event summary.
  await user.click(screen.getByRole('button', { name: 'Save stops' }));
  await waitFor(() => expect(done).toHaveBeenCalledWith('plan-1'));
  expect(mocks.confirm).not.toHaveBeenCalled();
  const plan = mocks.edits.mock.calls[0][0] as PlannerDraft;
  expect(plan.editPlanId).toBe('plan-1');
  expect(plan.name).toBe('Friday out');
  expect(plan.date).toBe('2026-12-11');
  expect(plan.stops.map((s) => [s.name, s.existingStopId, s.time, s.timeSet])).toEqual([['Food One', 's1', '18:00', true], ['Cafe One', undefined, '18:00', false]]);
  // An edit never touches the new-plan draft kept on the phone.
  expect(localStorage.getItem('unsaved:planner:qa')).toBeNull();
});

it('editing keeps the times set on the itinerary page when the start time is unchanged', async () => {
  renderPlanner({ editPlanId: 'plan-1' }); const user = userEvent.setup();
  await waitFor(() => expect(itinerary().getAllByRole('listitem')).toHaveLength(2));
  await user.click(screen.getByRole('button', { name: 'Save stops' }));
  await waitFor(() => expect(mocks.edits).toHaveBeenCalled());
  expect((mocks.edits.mock.calls[0][0] as PlannerDraft).stops.map((s) => s.time)).toEqual(['18:00', '20:15']);
});

it('moving a stop before an earlier one clears its time, so the new order is kept', async () => {
  renderPlanner({ editPlanId: 'plan-1' }); const user = userEvent.setup();
  await waitFor(() => expect(itinerary().getAllByRole('listitem')).toHaveLength(2));
  itinerary().getByRole('button', { name: /^Reorder Sweet One/ }).focus();
  await user.keyboard('{ArrowUp}');
  await user.click(screen.getByRole('button', { name: 'Save stops' }));
  await waitFor(() => expect(mocks.edits).toHaveBeenCalled());
  expect((mocks.edits.mock.calls[0][0] as PlannerDraft).stops.map((s) => [s.name, s.timeSet])).toEqual([['Sweet One', true], ['Food One', false]]);
});

it('opens straight on picking venues: no page or pop-up first, and no keyboard (founder, 17 Dec)', async () => {
  renderPlanner();
  expect(screen.getByRole('heading', { level: 1, name: 'Create plan' })).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText('Do you want to pick venues?')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Randomise', 'Saved venues', 'Own place']);
  expect(screen.getByRole('radio', { name: 'Randomise' })).toBeChecked();
  await begin(userEvent.setup(), 'Own place');
  expect(document.activeElement).not.toBeInstanceOf(HTMLInputElement);
  // Date and time start folded, showing the defaults; tapping opens them (founder, 8 Dec).
  const when = screen.getByRole('button', { name: /Date and time/ });
  expect(when).toHaveAttribute('aria-expanded', 'false');
  expect(when).toHaveTextContent('Today, all day');
  expect(screen.queryByLabelText('Start date')).not.toBeInTheDocument();
  await userEvent.click(when);
  // Today is already filled in (founder, 10 Dec).
  expect(screen.getByLabelText('Start date')).toHaveValue(localDate());
  // Date (Start, Finish) then Time (Start, Finish), side by side.
  const date = within(screen.getByRole('group', { name: /^Date/ }));
  const time = within(screen.getByRole('group', { name: /^Time/ }));
  expect(date.getByLabelText('Start date')).toBeInTheDocument();
  expect(date.getByLabelText('Finish date')).toBeInTheDocument();
  expect(time.getByLabelText('Start time')).toBeInTheDocument();
  expect(time.getByLabelText('Finish time')).toBeInTheDocument();
});

it('odd combinations of optional details still go on (founder phone test, 8 Dec)', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Own place');
  // A finish date on the start day with no time (the phone showed one by itself) is dropped.
  await user.click(screen.getByRole('button', { name: /Date and time/ }));
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2099-12-11' } });
  await user.type(screen.getByLabelText('Finish date'), '2099-12-11');
  await begin(user, 'Saved venues');
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ date: '2099-12-11', startTime: '00:00', endTime: '23:59', endDate: '' });
});

it('a fresh plan does not carry over a name and date typed for an earlier one that has no stops', async () => {
  const user = userEvent.setup();
  const first = renderPlanner();
  await begin(user, 'Own place');
  await user.type(screen.getByLabelText(/Event name/), 'Old name');
  await user.click(screen.getByRole('button', { name: /Date and time/ }));
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2099-12-11' } });
  first.unmount();
  renderPlanner();
  await begin(user, 'Saved venues');
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ name: 'Out with Cafe One', date: localDate() });
});

it('a plan kept with only event info reopens on Own place, with its name', async () => {
  const user = userEvent.setup();
  const first = renderPlanner();
  await begin(user, 'Own place');
  await user.type(screen.getByLabelText(/Event name/), 'Birthday');
  await user.type(await screen.findByLabelText(/Event info/), 'Bring a plate');
  first.unmount();
  renderPlanner();
  expect(screen.getByRole('radio', { name: 'Own place' })).toBeChecked();
  expect(screen.getByLabelText(/Event name/)).toHaveValue('Birthday');
});

it('with no end times on the server, a plan with no times starts at 7 pm instead of failing', async () => {
  mocks.timing.mockResolvedValue(false);
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Saved venues');
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ startTime: '19:00', endTime: '', endDate: '' });
});

it('the X leaves Create plan', async () => {
  const cancel = vi.fn();
  renderPlanner({ onCancel: cancel }); const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Close planner' }));
  expect(cancel).toHaveBeenCalled();
});

it('no venues needed: own place, event info and extra stops, starting private', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Own place');
  await user.type(screen.getByLabelText(/Event name/), 'Birthday');
  await user.click(screen.getByRole('button', { name: /Date and time/ }));
  await user.type(screen.getByLabelText('Start time'), '12:00');
  await user.type(screen.getByLabelText(/^Place/), "Sister's house");
  await user.type(screen.getByLabelText(/^Address/), '1 Home St');
  await user.click(screen.getByRole('button', { name: 'Add stop' }));
  await user.type(await screen.findByLabelText(/Event info/), 'Bring a plate');
  // Typed but not added still counts.
  await user.type(screen.getByLabelText(/^Place/), 'The beach');
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalledWith('new-plan'));
  expect(sent()).toMatchObject({ name: 'Birthday', isPublic: false, eventInfo: 'Bring a plate' });
  expect(sent().stops.map((s) => [s.name, s.address, s.time])).toEqual([["Sister's house", '1 Home St', '12:00'], ['The beach', '', '12:00']]);
  expect(sessionStorage.getItem('unsaved:ask-password')).toBe('new-plan');
});

it('no venues needed works with nothing filled in, and can be made public', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Own place');
  await user.click(screen.getByRole('switch', { name: /Private event/ }));
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ name: 'My plan', isPublic: true });
  expect(sent().stops.map((s) => s.name)).toEqual(['Place to be confirmed']);
  expect(sessionStorage.getItem('unsaved:ask-password')).toBeNull();
});

it('hides event info until the database can store it', async () => {
  mocks.info.mockResolvedValue(false);
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Own place');
  expect(screen.queryByLabelText(/Event info/)).not.toBeInTheDocument();
  expect(screen.getByLabelText(/^Place/)).toBeInTheDocument();
});

it('a plan made only from saved venues keeps the usual privacy', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Saved venues');
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent().isPublic).toBeUndefined();
});

it('adding a real place to a plan replaces the to-be-confirmed stand-in', async () => {
  mocks.stops.mockResolvedValue([{ id: 's1', plan_id: 'plan-1', name: 'Place to be confirmed', address: '', time: '18:00:00', vibe_link: null, sort_order: 0, venue_partner_id: null }]);
  renderPlanner({ editPlanId: 'plan-1' }); const user = userEvent.setup();
  await screen.findByText('Place to be confirmed');
  await user.click(screen.getByRole('radio', { name: 'Own place' }));
  await user.type(screen.getByLabelText(/^Place/), 'The park');
  await user.click(screen.getByRole('button', { name: 'Save stops' }));
  await waitFor(() => expect(mocks.edits).toHaveBeenCalled());
  expect((mocks.edits.mock.calls[0][0] as PlannerDraft).stops.map((s) => [s.name, s.time])).toEqual([['The park', '18:00']]);
});

it('asks when it is, once, and only when no date was chosen (founder, 17 Dec)', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Saved venues');
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  const ask = () => within(screen.getByRole('dialog', { name: 'When is it?' }));
  // Closing it creates nothing.
  await user.click(ask().getByRole('button', { name: 'Close' }));
  expect(mocks.confirm).not.toHaveBeenCalled();
  mocks.confirm.mockRejectedValueOnce(new Error('Network down'));
  await user.click(screen.getByRole('button', { name: 'Create plan' }));

  await user.click(ask().getByRole('button', { name: 'Pick a date' }));
  await user.click(ask().getByRole('button', { name: 'Create plan' }));
  expect(ask().getByRole('alert')).toHaveTextContent('Choose a date first.');
  fireEvent.change(ask().getByLabelText('Date'), { target: { value: '2020-01-01' } });
  await user.click(ask().getByRole('button', { name: 'Create plan' }));
  expect(ask().getByRole('alert')).toHaveTextContent('Choose today or a later date.');
  fireEvent.change(ask().getByLabelText('Date'), { target: { value: '2099-12-12' } });
  await user.type(ask().getByLabelText(/Start time/), '18:00');
  await user.click(ask().getByRole('button', { name: 'Create plan' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Network down');
  // Trying again keeps the answer.
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  await waitFor(() => expect(done).toHaveBeenCalledWith('new-plan'));
  expect(sent()).toMatchObject({ date: '2099-12-12', startTime: '18:00' });
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('a plan started from a calendar day is on that day, with no question (regression: it was made for today)', async () => {
  renderPlanner({ date: '2099-12-19' }); const user = userEvent.setup();
  expect(screen.getByText(/19 Dec, all day/)).toBeInTheDocument();
  await begin(user, 'Saved venues');
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ date: '2099-12-19', startTime: '00:00', endTime: '23:59' });
});

it('Randomise asks what, then from where, then randomises (founder, 17 Dec)', async () => {
  renderPlanner();
  const what = screen.getByRole('group', { name: /How many of each/ });
  const from = screen.getByLabelText(/From where/);
  const go = screen.getByRole('button', { name: 'Randomise' });
  expect(what.compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(from.compareDocumentPosition(go) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('keeps to 30 minutes from you when location is already allowed, and can search anywhere instead', async () => {
  mocks.quiet.mockResolvedValue({ lat: -33.8, lon: 151.2 });
  mocks.saved.mockResolvedValue([venue('f0', 'Food One', 'food'), { ...venue('f1', 'Food Two', 'food'), lat: -34.07 }]);
  renderPlanner(); const user = userEvent.setup();
  expect(await screen.findByRole('slider', { name: 'About 30 min drive' })).toBeInTheDocument();
  expect(screen.getByLabelText(/From where/)).toHaveAttribute('placeholder', 'Your location');
  await waitFor(() => expect(screen.getByRole('button', { name: 'More Food stops' })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: 'More Food stops' }));
  await user.click(screen.getByRole('button', { name: 'More Food stops' }));
  await user.click(screen.getByRole('button', { name: 'Randomise' }));
  expect(await itinerary().findByText('Food One')).toBeInTheDocument();
  expect(itinerary().queryByText('Food Two')).toBeNull();
  expect(screen.getByText(/Found 1 of 2.*within 30 min of you/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Search anywhere' }));
  expect(await itinerary().findByText('Food Two')).toBeInTheDocument();
  expect(screen.queryByRole('slider')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Search anywhere' })).toBeNull();
  expect(mocks.locate).not.toHaveBeenCalled();
});

it('without location allowed there is no limit and no permission request until Use my location is tapped', async () => {
  mocks.locate.mockRejectedValueOnce(new Error('denied')).mockResolvedValue({ lat: -33.8, lon: 151.2 });
  const first = renderPlanner(); const user = userEvent.setup();
  await waitFor(() => expect(mocks.quiet).toHaveBeenCalled());
  expect(screen.queryByRole('slider')).toBeNull();
  expect(mocks.locate).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Use my location' }));
  expect(await screen.findByText(/Couldn't get your location/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Use my location' }));
  expect(await screen.findByRole('slider', { name: 'About 30 min drive' })).toBeInTheDocument();
  // Next time it starts from there, even on a phone that can't say location is allowed.
  first.unmount(); renderPlanner();
  expect(await screen.findByRole('slider', { name: 'About 30 min drive' })).toBeInTheDocument();
});

it('does not ask about Discover while making a plan: the event page does (founder, 17 Dec)', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Saved venues');
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  expect(screen.queryByRole('switch', { name: 'Show friends in Discover' })).not.toBeInTheDocument();
});

it('Decide later makes a plan with no date yet (founder, 17 Dec)', async () => {
  mocks.confirm.mockRejectedValueOnce(new Error('Network down'));
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Saved venues');
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  await user.click(screen.getByRole('button', { name: 'Decide later' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Network down');
  expect(screen.getByText('Date to be decided')).toBeInTheDocument();
  await begin(user, 'Own place');
  expect(screen.getByLabelText('Start date')).toHaveValue('');
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ date: '2099-12-31', startTime: '00:00', endTime: '23:59' });
});

it('tapping Create plans in the menu goes back to the first screen and keeps the stops', async () => {
  const props = { onDone: done, onCancel: vi.fn(), onDirty: vi.fn() };
  const user = userEvent.setup();
  const { rerender } = render(<SimplePlanner {...props} startOver={3} />);
  await begin(user, 'Saved venues');
  await user.click(await screen.findByRole('button', { name: 'Add Sweet One' }));
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  rerender(<SimplePlanner {...props} startOver={4} />);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByRole('radio', { name: 'Randomise' })).toBeChecked();
  expect(itinerary().getByText('Sweet One')).toBeInTheDocument();
});

const setDayTotal = async (user: User, n: number) => user.selectOptions(await screen.findByLabelText('How many days?'), String(n));
const dayButtons = () => within(screen.getByRole('group', { name: 'Days' })).getAllByRole('button');

it('plans several days: each with its own stops, saved in order with the finish date (founder, 17 Dec)', async () => {
  renderPlanner({ date: '2027-01-04' }); const user = userEvent.setup();
  await begin(user, 'Saved venues');
  await user.click(await screen.findByRole('button', { name: 'Add Food One' }));
  await setDayTotal(user, 3);
  expect(dayButtons().map((b) => b.getAttribute('aria-label'))).toEqual(['Day 1, Mon 4 Jan, 1 stop', 'Day 2, Tue 5 Jan, 0 stops', 'Day 3, Wed 6 Jan, 0 stops']);
  await user.click(dayButtons()[2]);
  expect(screen.getByRole('heading', { name: 'Day 3 · Wed 6 Jan' })).toBeInTheDocument();
  expect(screen.getByText('On day 1')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Add Sweet One' }));
  await user.click(screen.getByRole('button', { name: 'Add Cafe One' }));
  await user.click(screen.getByRole('button', { name: 'Move Cafe One to another day' }));
  await user.click(screen.getByRole('button', { name: /^Day 2/ }));
  expect(screen.getByText('3 stops · 3 days')).toBeInTheDocument();
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent().stops.map((s) => [s.name, s.day])).toEqual([['Food One', 1], ['Cafe One', 2], ['Sweet One', 3]]);
  expect(sent()).toMatchObject({ date: '2027-01-04', endDate: '2027-01-06', startTime: '00:00', endTime: '23:59' });
});

it('randomises all days, with no place twice, and asks before removing days that have stops', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user); await setDayTotal(user, 2);
  // No question of how far from home on a trip.
  expect(screen.queryByLabelText(/From where/)).toBeNull();
  await user.click(screen.getByRole('button', { name: 'All 2 days' }));
  expect(screen.getByText(/There weren't enough saved venues for Day 2/)).toBeInTheDocument();
  expect(dayButtons().map((b) => b.textContent)).toEqual(['Day 13/6', 'Day 21/6']);
  await setDayTotal(user, 1);
  const ask = screen.getByRole('dialog', { name: 'Remove days?' });
  // Nothing has changed yet.
  expect(screen.getByRole('group', { name: 'Days', hidden: true }).children).toHaveLength(2);
  await user.click(within(ask).getByRole('button', { name: 'Change to 1 day' }));
  await waitFor(() => expect(screen.queryByRole('group', { name: 'Days' })).toBeNull());
  expect(itinerary().getAllByRole('listitem')).toHaveLength(3);
});

it('editing a trip opens every day and keeps the stops on theirs', async () => {
  mocks.plan.mockResolvedValue({ id: 'plan-1', owner_id: 'qa', title: 'Japan', date: '2027-01-04', start_time: '00:00:00', end_time: '23:59:00', end_date: '2027-01-06', location: null, type: 'food' });
  const row = (id: string, name: string, day: number) => ({ id, plan_id: 'plan-1', name, address: name, time: '00:00:00', time_set: false, day, vibe_link: null, sort_order: day, venue_partner_id: null });
  mocks.stops.mockResolvedValue([row('a', 'Temple', 1), row('b', 'Ramen', 3)]);
  renderPlanner({ editPlanId: 'plan-1' }); const user = userEvent.setup();
  await waitFor(() => expect(dayButtons()).toHaveLength(3));
  await user.click(dayButtons()[1]);
  await user.click(await screen.findByRole('button', { name: 'Add Food One' }));
  await user.click(screen.getByRole('button', { name: 'Save stops' }));
  await waitFor(() => expect(mocks.edits).toHaveBeenCalled());
  const saved = mocks.edits.mock.calls[0][0] as PlannerDraft;
  expect(saved.stops.map((s) => [s.name, s.day, s.existingStopId])).toEqual([['Temple', 1, 'a'], ['Food One', 2, undefined], ['Ramen', 3, 'b']]);
  expect(saved).toMatchObject({ date: '2027-01-04', endDate: '2027-01-06', endTime: '23:59' });
});

it('searches Google only when asked, and adds what is chosen (founder, 17 Dec)', async () => {
  mocks.search.mockResolvedValue([{ name: 'Ichiran', address: '1 Shibuya', lat: 35.6, lon: 139.7, type: 'food' }]);
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Saved venues');
  await user.click(await screen.findByRole('button', { name: 'Find more places' }));
  await user.type(screen.getByLabelText('What are you looking for?'), 'ramen in Shibuya');
  expect(mocks.search).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Search' }));
  await user.click(await screen.findByRole('button', { name: 'Add Ichiran' }));
  expect(mocks.search).toHaveBeenCalledOnce();
  await user.click(screen.getByRole('button', { name: 'Close' }));
  expect(itinerary().getByText('Ichiran')).toBeInTheDocument();
});

it('more venues than fit on one day are spread over as many as they need', async () => {
  const seed = Array.from({ length: 8 }, (_, i) => ({ id: `x${i}`, name: `Pick ${i}`, address: `${i} St`, category: 'food' as const, link: null, source: 'saved' as const, lat: null, lon: null, tags: [], entityKind: 'venue' as const }));
  renderPlanner({ seed });
  await waitFor(() => expect(dayButtons().map((b) => b.textContent)).toEqual(['Day 16/6', 'Day 22/6']));
});

it('a database without days offers one day only', async () => {
  mocks.days.mockResolvedValue(false);
  renderPlanner();
  await waitFor(() => expect(mocks.days).toHaveBeenCalled());
  expect(screen.queryByLabelText('How many days?')).toBeNull();
});

it("MD's Settings tracker 27: a time typed for your own place is kept, out of order too, and shown on the stop", async () => {
  renderPlanner({ ownStopTime: true }); const user = userEvent.setup();
  await begin(user, 'Own place');
  await user.type(screen.getByLabelText(/Event name/), 'Day out');
  await user.click(screen.getByRole('button', { name: /Date and time/ }));
  await user.type(screen.getByLabelText('Start time'), '12:00');
  await user.type(screen.getByLabelText(/^Place/), "Sister's house");
  await user.type(screen.getByLabelText(/^Time/), '18:30');
  await user.click(screen.getByRole('button', { name: 'Add stop' }));
  expect(itinerary().getByText('6:30 PM')).toBeInTheDocument();
  expect(screen.getByLabelText(/^Time/)).toHaveValue('');
  await user.type(screen.getByLabelText(/^Place/), 'The park');
  await user.type(screen.getByLabelText(/^Time/), '09:00');
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent().stops.map((s) => [s.name, s.time, s.timeSet])).toEqual([["Sister's house", '18:30', true], ['The park', '09:00', true]]);
});

it('without tracker 27 there is no time box on Own place', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Own place');
  expect(screen.queryByLabelText(/^Time/)).not.toBeInTheDocument();
});

it("MD's Settings tracker 26: new plans start private when chosen, and Ask me asks", async () => {
  const { unmount } = renderPlanner({ startPrivacy: 'private' }); const user = userEvent.setup();
  await begin(user, 'Saved venues');
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  expect(screen.getByRole('switch', { name: /Private event/ })).toBeChecked();
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent().isPublic).toBe(false);
  unmount(); mocks.confirm.mockClear(); done.mockReset(); localStorage.clear();

  renderPlanner({ startPrivacy: 'ask' });
  await begin(user, 'Saved venues');
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  expect(screen.queryByRole('switch', { name: /Private event/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  await user.click(within(screen.getByRole('dialog', { name: 'Public or private?' })).getByRole('button', { name: /^Public/ }));
  const today = await screen.findByRole('button', { name: 'Today, all day' });
  await user.click(today);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent().isPublic).toBe(true);
});
