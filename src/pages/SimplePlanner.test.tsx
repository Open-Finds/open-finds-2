import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const mocks = vi.hoisted(() => ({ saved: vi.fn(), confirm: vi.fn(), edits: vi.fn(), plan: vi.fn(), stops: vi.fn(), timing: vi.fn(), support: vi.fn(), geocode: vi.fn() }));
vi.mock('../lib/apiKeys', () => ({ geocodeAddress: mocks.geocode }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'qa' } }, displayName: 'QA', subscriptionTier: 'free', premiumUnlocked: true }) }));
vi.mock('../lib/supabase', () => ({ fetchSavedVenues: mocks.saved, fetchCollectionVenueIds: async () => ['f0', 'd0'],
  fetchPlan: mocks.plan, fetchStops: mocks.stops, sortStopsForNight: <T,>(rows: T[]) => rows,
  fetchPlannerSixStopSupport: mocks.support, fetchPlannerTimingSupport: mocks.timing, hasPremium: () => true }));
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
  mocks.support.mockReset().mockResolvedValue(true);
  mocks.geocode.mockReset().mockResolvedValue({ lat: -33.8, lon: 151.2 });
});
const renderPlanner = (props: Partial<Parameters<typeof SimplePlanner>[0]> = {}) =>
  render(<SimplePlanner onDone={done} onCancel={vi.fn()} onDirty={vi.fn()} {...props} />);
const itinerary = () => within(screen.getByRole('list', { name: 'Itinerary stops' }));
const sent = () => mocks.confirm.mock.calls[0][0] as PlannerDraft;

it('random night: pick a mix, randomise, reshuffle, then finalise with every detail left blank', async () => {
  renderPlanner(); const user = userEvent.setup();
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
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  expect(screen.getByRole('heading', { name: 'Finalise plan' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Finalise plan' }));
  await waitFor(() => expect(done).toHaveBeenCalledWith('new-plan'));
  const plan = sent();
  expect(plan.name).toMatch(/^Out with /);
  expect(plan.date).toBe(localDate());
  expect(plan.stops.map((s) => s.time)).toEqual(['19:00', '20:30']);
  expect(plan.endTime).toBe('');
});

it('caps each category at how many saves it has, and shows that number', async () => {
  renderPlanner(); const user = userEvent.setup();
  await waitFor(() => expect(screen.getByLabelText('Dessert desired stops').closest('.rounded-lg')).toHaveTextContent('1 saved'));
  await user.click(screen.getByRole('button', { name: 'More Dessert stops' }));
  expect(screen.getByRole('button', { name: 'More Dessert stops' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'More Nightlife stops' })).toBeDisabled();
});

it('adding a category and randomising again adds a venue for it (founder phone test, 6 Dec)', async () => {
  renderPlanner(); const user = userEvent.setup();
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

it('from your saves: tap venues, set the details, and finalise', async () => {
  renderPlanner({ mode: 'saved' }); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  await user.click(screen.getByRole('button', { name: 'Add Food Two' }));
  expect(screen.getByRole('button', { name: 'Remove Cafe One' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('Drag to reorder')).toBeInTheDocument();
  screen.getByRole('button', { name: /^Reorder Food Two, stop 2 of 2/ }).focus();
  await user.keyboard('{ArrowUp}');
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  await user.type(screen.getByLabelText(/Event name/), 'Saturday');
  await user.type(screen.getByLabelText(/Start time/), '18:00');
  await user.type(screen.getByLabelText(/End time/), '01:00');
  await user.click(screen.getByRole('button', { name: 'Finalise plan' }));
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
  await screen.findByRole('button', { name: 'Add Food One' });
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Add Cafe One' })).not.toBeInTheDocument());
  expect(screen.getByRole('button', { name: 'Add Sweet One' })).toBeInTheDocument();
});

it('keeps the venues and shows the problem when finalising fails', async () => {
  mocks.confirm.mockRejectedValue(new Error('Network down'));
  renderPlanner({ mode: 'saved' }); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  await user.click(screen.getByRole('button', { name: 'Finalise plan' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Network down');
  expect(done).not.toHaveBeenCalled();
});

it('from your saves: search by suburb, category or tag', async () => {
  renderPlanner({ mode: 'saved' }); const user = userEvent.setup();
  await screen.findByRole('button', { name: 'Add Food One' });
  const list = () => within(screen.getByRole('list', { name: 'Saved venues' })).getAllByRole('listitem');
  await user.type(screen.getByLabelText('Search your saves'), 'bankstown');
  expect(list()).toHaveLength(1);
  await user.clear(screen.getByLabelText('Search your saves'));
  await user.type(screen.getByLabelText('Search your saves'), 'dessert');
  expect(screen.getByRole('button', { name: 'Add Sweet One' })).toBeInTheDocument();
  expect(list()).toHaveLength(1);
  await user.type(screen.getByLabelText('Search your saves'), ' liverpool');
  expect(screen.getByText(/No saves match/)).toBeInTheDocument();
});

it('random night only uses saves within the travel limit of the starting place, looked up on Randomise', async () => {
  // Food One is next door; Food Two is about 30 km away (an hour's drive, estimated).
  mocks.saved.mockResolvedValue([venue('f0', 'Food One', 'food'), { ...venue('f1', 'Food Two', 'food'), lat: -34.07 }]);
  renderPlanner(); const user = userEvent.setup();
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
  await waitFor(() => expect(screen.getByRole('button', { name: 'More Food stops' })).toBeEnabled());
  await user.type(screen.getByLabelText(/Starting from/), 'Nowhereville');
  await user.click(screen.getByRole('button', { name: 'More Food stops' }));
  await user.click(screen.getByRole('button', { name: /Randomise/ }));
  expect(await screen.findByText(/Couldn't find “Nowhereville”/)).toBeInTheDocument();
});

it('finds the starting suburb from your own saves, with no lookup', async () => {
  mocks.saved.mockResolvedValue([{ ...venue('f0', 'Food One', 'food'), address: '9 Restwell St, Bankstown NSW 2200' }, { ...venue('f1', 'Food Two', 'food'), lat: -34.07 }]);
  renderPlanner(); const user = userEvent.setup();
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
  expect(screen.getByRole('heading', { name: 'Edit plan' })).toBeInTheDocument();
  await waitFor(() => expect(itinerary().getAllByRole('listitem')).toHaveLength(2));
  expect(itinerary().getByText('Food One')).toBeInTheDocument();
  // From your saves is open, so adding a stop is one tap.
  await user.click(await screen.findByRole('button', { name: 'Add Cafe One' }));
  await user.click(screen.getByRole('button', { name: 'Remove Sweet One from the itinerary' }));
  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByDisplayValue('Friday out')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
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
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(mocks.edits).toHaveBeenCalled());
  expect((mocks.edits.mock.calls[0][0] as PlannerDraft).stops.map((s) => s.time)).toEqual(['18:00', '20:15']);
});
