import { beforeEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const mocks = vi.hoisted(() => ({ saved: vi.fn(), confirm: vi.fn(), edits: vi.fn(), plan: vi.fn(), stops: vi.fn(), timing: vi.fn(), support: vi.fn(), geocode: vi.fn(), info: vi.fn() }));
vi.mock('../lib/apiKeys', () => ({ geocodeAddress: mocks.geocode }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'qa' } }, displayName: 'QA', subscriptionTier: 'free', premiumUnlocked: true }) }));
vi.mock('../lib/supabase', () => ({ fetchSavedVenues: mocks.saved, fetchCollectionVenueIds: async () => ['f0', 'd0'],
  fetchPlan: mocks.plan, fetchStops: mocks.stops, canEditPlan: async (p: { owner_id?: string } | null, u: string) => p?.owner_id === u, sortStopsForNight: <T,>(rows: T[]) => rows,
  fetchPlannerSixStopSupport: mocks.support, fetchPlannerTimingSupport: mocks.timing, hasPremium: () => true, fetchEventInfoSupport: mocks.info }));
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
  mocks.timing.mockReset().mockResolvedValue(true);
  mocks.info.mockReset().mockResolvedValue(true); sessionStorage.clear();
  mocks.support.mockReset().mockResolvedValue(true);
  mocks.geocode.mockReset().mockResolvedValue({ lat: -33.8, lon: 151.2 });
});
const renderPlanner = (props: Partial<Parameters<typeof SimplePlanner>[0]> = {}) =>
  render(<SimplePlanner onDone={done} onCancel={vi.fn()} onDirty={vi.fn()} {...props} />);
const itinerary = () => within(screen.getByRole('list', { name: 'Itinerary stops' }));
const sent = () => mocks.confirm.mock.calls[0][0] as PlannerDraft;
type User = ReturnType<typeof userEvent.setup>;
/** "Start your plan", the first step of a new plan, on the page itself (founder, 16 Dec). */
const begin = async (user: User, way: 'Randomise' | 'Saved venues' | 'No venues needed' = 'Randomise') => {
  const dialog = within(await screen.findByRole('region', { name: 'Start your plan' }));
  await user.click(dialog.getByRole('button', { name: way }));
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
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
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

it('saved venues: set the details in the pop-up, tap venues, and create', async () => {
  renderPlanner(); const user = userEvent.setup();
  const dialog = within(await screen.findByRole('region', { name: 'Start your plan' }));
  await user.type(dialog.getByLabelText(/Event name/), 'Saturday');
  await user.click(dialog.getByRole('button', { name: /Date and time/ }));
  await user.type(dialog.getByLabelText('Start time'), '18:00');
  await user.type(dialog.getByLabelText('Finish time'), '01:00');
  await begin(user, 'Saved venues');
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  await user.click(screen.getByRole('button', { name: 'Add Food Two' }));
  expect(screen.getByRole('button', { name: 'Remove Cafe One' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('Drag to reorder')).toBeInTheDocument();
  screen.getByRole('button', { name: /^Reorder Food Two, stop 2 of 2/ }).focus();
  await user.keyboard('{ArrowUp}');
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  await waitFor(() => expect(done).toHaveBeenCalled());
  const plan = sent();
  expect(plan.name).toBe('Saturday');
  expect(plan.stops.map((s) => [s.name, s.time])).toEqual([['Food Two', '18:00'], ['Cafe One', '19:30']]);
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
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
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
  await user.type(screen.getByLabelText(/Starting from/), 'Bankstown');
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
  await user.type(screen.getByLabelText(/Starting from/), 'Nowhereville');
  await user.click(screen.getByRole('button', { name: 'More Food stops' }));
  await user.click(screen.getByRole('button', { name: /Randomise/ }));
  expect(await screen.findByText(/Couldn't find “Nowhereville”/)).toBeInTheDocument();
});

it('finds the starting suburb from your own saves, with no lookup', async () => {
  mocks.saved.mockResolvedValue([{ ...venue('f0', 'Food One', 'food'), address: '9 Restwell St, Bankstown NSW 2200' }, { ...venue('f1', 'Food Two', 'food'), lat: -34.07 }]);
  renderPlanner(); const user = userEvent.setup();
  await begin(user);
  await waitFor(() => expect(screen.getByRole('button', { name: 'More Food stops' })).toBeEnabled());
  await user.type(screen.getByLabelText(/Starting from/), 'bankstown');
  await user.click(screen.getByRole('button', { name: 'More Food stops' }));
  await user.click(screen.getByRole('button', { name: /Randomise/ }));
  expect(await itinerary().findByText('Food One')).toBeInTheDocument();
  expect(mocks.geocode).not.toHaveBeenCalled();
  expect(screen.getByLabelText(/Starting from/)).toHaveAttribute('placeholder', 'Search location…');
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
  expect(plan.stops.map((s) => [s.name, s.existingStopId, s.time])).toEqual([['Food One', 's1', '18:00'], ['Cafe One', undefined, '19:30']]);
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

it('starts on the page, not in a pop-up, and does not open the keyboard until a box is tapped (founder, 16 Dec)', async () => {
  renderPlanner();
  await screen.findByRole('region', { name: 'Start your plan' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('heading', { level: 1, name: 'Start your plan' })).toBeInTheDocument();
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

it('a new plan starts with the pop-up: details first, then Randomise or Saved venues (founder, 8 Dec)', async () => {
  renderPlanner(); const user = userEvent.setup();
  const dialog = within(await screen.findByRole('region', { name: 'Start your plan' }));
  await user.type(dialog.getByLabelText(/Event name/), 'Birthday weekend');
  await user.click(dialog.getByRole('button', { name: /Date and time/ }));
  fireEvent.change(dialog.getByLabelText('Start date'), { target: { value: '2099-12-11' } });
  await user.type(dialog.getByLabelText('Start time'), '18:00');
  await user.type(dialog.getByLabelText('Finish date'), '2099-12-13');
  await user.type(dialog.getByLabelText('Finish time'), '11:00');
  await user.click(dialog.getByRole('button', { name: 'Saved venues' }));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Start your plan' })).not.toBeInTheDocument());
  expect(screen.getByRole('radio', { name: /Saved venues/ })).toBeChecked();
  // The switch stays, in case they change their mind.
  await user.click(screen.getByRole('radio', { name: /Randomise/ }));
  await user.click(screen.getByRole('radio', { name: /Saved venues/ }));
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  expect(screen.queryByRole('heading', { name: 'Finalise plan' })).not.toBeInTheDocument();
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ name: 'Birthday weekend', date: '2099-12-11', startTime: '18:00', endTime: '11:00', endDate: '2099-12-13' });
});

it('everything in the pop-up is optional: odd combinations still go on (founder phone test, 8 Dec)', async () => {
  renderPlanner(); const user = userEvent.setup();
  const dialog = within(await screen.findByRole('region', { name: 'Start your plan' }));
  // A finish date on the start day with no time (the phone showed one by itself) is dropped.
  await user.click(dialog.getByRole('button', { name: /Date and time/ }));
  fireEvent.change(dialog.getByLabelText('Start date'), { target: { value: '2099-12-11' } });
  await user.type(dialog.getByLabelText('Finish date'), '2099-12-11');
  await user.click(dialog.getByRole('button', { name: 'Saved venues' }));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Start your plan' })).not.toBeInTheDocument());
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ date: '2099-12-11', startTime: '00:00', endTime: '23:59', endDate: '' });
});

it('with no end times on the server, a plan with no times starts at 7 pm instead of failing', async () => {
  mocks.timing.mockResolvedValue(false);
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Saved venues');
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ startTime: '19:00', endTime: '', endDate: '' });
});

it('nothing filled in at all goes straight on', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user);
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Start your plan' })).not.toBeInTheDocument());
});

it('the X on the first step leaves Create plan', async () => {
  const cancel = vi.fn();
  renderPlanner({ onCancel: cancel }); const user = userEvent.setup();
  await screen.findByRole('region', { name: 'Start your plan' });
  await user.click(screen.getByRole('button', { name: 'Close planner' }));
  expect(cancel).toHaveBeenCalled();
});

it('the next step slides in, and Back slides back with the name and the stops kept (founder, 16 Dec)', async () => {
  const cancel = vi.fn();
  const { container } = renderPlanner({ onCancel: cancel }); const user = userEvent.setup();
  expect(container.querySelector('[class*=animate-slide]')).toBeNull(); // the menu's own slide brings the page in
  await user.type(await screen.findByLabelText(/Event name/), 'Saturday');
  await user.click(screen.getByRole('button', { name: 'Saved venues' }));
  expect(container.querySelector('.animate-slide-right')).not.toBeNull();
  const title = screen.getByRole('heading', { level: 1, name: 'Create plan' });
  expect(title).toHaveFocus();
  await user.click(await screen.findByRole('button', { name: 'Add Food One' }));
  // The bar at the bottom of the screen must not sit inside the moving part.
  expect(screen.getByRole('region', { name: 'Create this plan' }).closest('[class*=animate-slide]')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Back' }));
  expect(container.querySelector('.animate-slide-left')).not.toBeNull();
  expect(screen.getByLabelText(/Event name/)).toHaveValue('Saturday');
  expect(screen.queryByRole('region', { name: 'Create this plan' })).toBeNull();
  expect(cancel).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Saved venues' }));
  expect(itinerary().getByText('Food One')).toBeInTheDocument();
});

it("the phone's Back returns to the first step instead of leaving", async () => {
  const cancel = vi.fn();
  renderPlanner({ onCancel: cancel }); const user = userEvent.setup();
  await begin(user);
  const top = (window.history.state as { overlayDepth: number }).overlayDepth;
  act(() => { window.dispatchEvent(new PopStateEvent('popstate', { state: { overlayDepth: top - 1 } })); });
  expect(screen.getByRole('region', { name: 'Start your plan' })).toBeInTheDocument();
  expect(cancel).not.toHaveBeenCalled();
});

it('a plan started from a venue skips the first step, so it has no Back to it', async () => {
  renderPlanner({ seed: [{ id: 's', name: 'Shared Spot', address: '1 Share St', category: 'food', link: null, source: 'external', entityKind: 'venue', lat: null, lon: null, tags: [] }] });
  await screen.findByRole('button', { name: 'Add Food One' });
  expect(screen.queryByRole('region', { name: 'Start your plan' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
});

it('the first step offers Randomise, Saved venues or No venues needed (founder, 11 Dec)', async () => {
  renderPlanner();
  const dialog = within(await screen.findByRole('region', { name: 'Start your plan' }));
  expect(dialog.getByRole('button', { name: 'Saved venues' })).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'No venues needed' })).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'Randomise' })).toBeInTheDocument();
});

it('no venues needed: own place, event info and extra stops, starting private', async () => {
  renderPlanner(); const user = userEvent.setup();
  const dialog = within(await screen.findByRole('region', { name: 'Start your plan' }));
  await user.type(dialog.getByLabelText(/Event name/), 'Birthday');
  await user.click(dialog.getByRole('button', { name: /Date and time/ }));
  await user.type(dialog.getByLabelText('Start time'), '12:00');
  await user.click(dialog.getByRole('button', { name: 'No venues needed' }));
  expect(await screen.findByLabelText(/Event name/)).toHaveValue('Birthday');
  await user.type(screen.getByLabelText(/^Place/), "Sister's house");
  await user.type(screen.getByLabelText(/^Address/), '1 Home St');
  await user.click(screen.getByRole('button', { name: 'Add stop' }));
  await user.type(await screen.findByLabelText(/Event info/), 'Bring a plate');
  // Typed but not added still counts.
  await user.type(screen.getByLabelText(/^Place/), 'The beach');
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  await waitFor(() => expect(done).toHaveBeenCalledWith('new-plan'));
  expect(sent()).toMatchObject({ name: 'Birthday', isPublic: false, eventInfo: 'Bring a plate' });
  expect(sent().stops.map((s) => [s.name, s.address, s.time])).toEqual([["Sister's house", '1 Home St', '12:00'], ['The beach', '', '13:30']]);
  expect(sessionStorage.getItem('unsaved:ask-password')).toBe('new-plan');
});

it('no venues needed works with nothing filled in, and can be made public', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'No venues needed');
  await user.click(screen.getByRole('switch', { name: /Private event/ }));
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ name: 'My plan', isPublic: true });
  expect(sent().stops.map((s) => s.name)).toEqual(['Place to be confirmed']);
  expect(sessionStorage.getItem('unsaved:ask-password')).toBeNull();
});

it('hides event info until the database can store it', async () => {
  mocks.info.mockResolvedValue(false);
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'No venues needed');
  expect(screen.queryByLabelText(/Event info/)).not.toBeInTheDocument();
  expect(screen.getByLabelText(/^Place/)).toBeInTheDocument();
});

it('a plan made only from saved venues keeps the usual privacy', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Saved venues');
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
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
