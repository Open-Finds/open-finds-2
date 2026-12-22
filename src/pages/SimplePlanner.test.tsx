import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const mocks = vi.hoisted(() => ({ saved: vi.fn(), confirm: vi.fn(), edits: vi.fn(), plan: vi.fn(), stops: vi.fn(), timing: vi.fn(), support: vi.fn(), geocode: vi.fn(), info: vi.fn(), quiet: vi.fn(), locate: vi.fn(), days: vi.fn(), search: vi.fn(), suggest: vi.fn(), picked: vi.fn() }));
vi.mock('../lib/geolocation', () => ({ quietLocation: mocks.quiet, locateUser: mocks.locate }));
vi.mock('../lib/apiKeys', () => ({ geocodeAddress: mocks.geocode, searchGooglePlaces: mocks.search, suggestAddresses: mocks.suggest, fetchPickedPlace: mocks.picked }));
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
  mocks.suggest.mockReset().mockResolvedValue([]); mocks.picked.mockReset().mockResolvedValue(null);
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
type Way = 'Surprise me' | "I know where I'm going" | 'Search on Maps';
const pickDate = (value: string) => fireEvent.change(screen.getByLabelText('Pick a date'), { target: { value } });
/** One day, on the date given (today when none), then a way of picking. */
const begin = async (user: User, way: Way = 'Surprise me', on = localDate()) => {
  await user.click(await screen.findByRole('button', { name: /^Just one day/ }));
  pickDate(on);
  await user.click(await screen.findByRole('button', { name: new RegExp(`^${way}`) }));
};
const pick = async (user: User, name: string) => user.click(await screen.findByRole('checkbox', { name }));
const create = async (user: User) => user.click(await screen.findByRole('button', { name: 'Create plan' }));
const dayButtons = () => within(screen.getByRole('group', { name: 'Days' })).getAllByRole('button');

it('grows one card at a time: a day or a few, when, then how to pick (founder, 20 Dec)', async () => {
  renderPlanner(); const user = userEvent.setup();
  expect(screen.getByRole('heading', { level: 1, name: 'Create plan' })).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Out for a day, or a few?');
  expect(screen.queryByLabelText('Pick a date')).toBeNull();
  expect(screen.queryByRole('button', { name: /^Surprise me/ })).toBeNull();
  await user.click(screen.getByRole('button', { name: /^Just one day/ }));
  // Answered: folded into one line with an arrow to open it again.
  expect(screen.getByRole('button', { name: /How long.*Just one day/ })).toHaveAttribute('aria-expanded', 'false');
  // No "Today": the phone's own calendar, or decide later (founder, 20 Dec).
  expect(screen.queryByRole('button', { name: /^Today/ })).toBeNull();
  pickDate('2099-12-11');
  expect(screen.getByRole('button', { name: /When.*Fri 11 Dec/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^Surprise me/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^I know where I'm going/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^Search on Maps/ })).toBeInTheDocument();
  // Opening an answered card shows an arrow that closes it.
  await user.click(screen.getByRole('button', { name: /How long/ }));
  await user.click(screen.getByRole('button', { name: 'Close How long' }));
  expect(screen.getByRole('button', { name: /How long/ })).toHaveAttribute('aria-expanded', 'false');
});

it('surprise me: pick the kinds, plan the stops, reshuffle, then create with no times', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user);
  await waitFor(() => expect(screen.getByRole('button', { name: 'More Food stops' })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: 'More Food stops' }));
  await user.click(screen.getByRole('button', { name: 'More Dessert stops' }));
  await user.click(screen.getByRole('button', { name: 'Plan my 2 stops' }));
  expect(itinerary().getAllByRole('listitem')).toHaveLength(2);
  expect(itinerary().getByText('Sweet One')).toBeInTheDocument();
  // Each stop says it has no time yet, over its photo.
  expect(itinerary().getAllByText('Edit time')).toHaveLength(2);
  // The settings fold away, with Back to choose another way.
  expect(screen.queryByRole('button', { name: 'More Food stops' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Back: pick another way' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /Reshuffle/ }));
  expect(itinerary().getAllByRole('listitem')).toHaveLength(2);
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalledWith('new-plan'));
  const plan = sent();
  expect(plan.name).toMatch(/^Out with /);
  expect(plan.date).toBe(localDate());
  expect(plan.stops.map((s) => [s.time, s.timeSet])).toEqual([['00:00', false], ['00:00', false]]);
  expect(plan).toMatchObject({ startTime: '00:00', endTime: '23:59', endNextDay: false });
});

it('shows how many saves fit each kind of place, and caps the count there', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user);
  // Food 2, Cafe 1, Dessert 1.
  await waitFor(() => expect(screen.getAllByLabelText('1 saved')).toHaveLength(2));
  expect(screen.getByLabelText('2 saved')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'More Dessert stops' }));
  expect(screen.getByRole('button', { name: 'More Dessert stops' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'More Nightlife stops' })).toBeDisabled();
});

it('the location box offers suburbs from your saves as you type, with no lookup', async () => {
  mocks.saved.mockResolvedValue([{ ...venue('f0', 'Food One', 'food'), address: '9 Restwell St, Bankstown NSW 2200' }, { ...venue('f1', 'Food Two', 'food'), lat: -34.07 }]);
  renderPlanner(); const user = userEvent.setup();
  await begin(user);
  await waitFor(() => expect(screen.getByRole('button', { name: 'More Food stops' })).toBeEnabled());
  await user.type(screen.getByRole('combobox', { name: /From where/ }), 'bank');
  await user.click(screen.getByRole('button', { name: /^Bankstown/ }));
  expect(screen.getByText('Bankstown ✓')).toBeInTheDocument();
  // Only Food One is within 30 minutes, and the count says so.
  expect(screen.getByRole('slider', { name: /How far\? 30 min/ })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'More Food stops' }));
  expect(screen.getByRole('button', { name: 'More Food stops' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Plan my 1 stop' }));
  expect(await itinerary().findByText('Food One')).toBeInTheDocument();
  expect(mocks.geocode).not.toHaveBeenCalled();
});

it("looks up a place that isn't in your saves only when chosen, and says when it can't be found", async () => {
  mocks.geocode.mockResolvedValue(null);
  renderPlanner(); const user = userEvent.setup();
  await begin(user);
  await user.type(screen.getByRole('combobox', { name: /From where/ }), 'Nowhereville');
  expect(mocks.geocode).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: /Search for “Nowhereville”/ }));
  expect(mocks.geocode).toHaveBeenCalledWith('Nowhereville');
  expect(await screen.findByText(/Couldn't find “Nowhereville”/)).toBeInTheDocument();
});

it('keeps to 30 minutes from you when location is allowed, and can search anywhere instead', async () => {
  mocks.quiet.mockResolvedValue({ lat: -33.8, lon: 151.2 });
  mocks.saved.mockResolvedValue([venue('f0', 'Food One', 'food'), { ...venue('f1', 'Food Two', 'food'), lat: -34.07 }]);
  renderPlanner(); const user = userEvent.setup();
  await begin(user);
  expect(await screen.findByText('Your location ✓')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: 'More Food stops' })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: 'More Food stops' }));
  await user.click(screen.getByRole('button', { name: 'Plan my 1 stop' }));
  expect(await itinerary().findByText('Food One')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /Surprise me/ }));
  await user.click(screen.getByRole('button', { name: 'More Food stops' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'More Food stops' })).toBeDisabled());
  await user.click(screen.getByRole('button', { name: 'Anywhere' }));
  expect(screen.getByText('Anywhere: all your saves')).toBeInTheDocument();
  expect(screen.queryByRole('slider')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'More Food stops' }));
  await user.click(screen.getByRole('button', { name: 'Plan again 2 stops' }));
  expect(await itinerary().findByText('Food Two')).toBeInTheDocument();
  expect(mocks.locate).not.toHaveBeenCalled();
});

it('without location allowed there is no limit until Use my location is tapped', async () => {
  mocks.locate.mockRejectedValueOnce(new Error('denied')).mockResolvedValue({ lat: -33.8, lon: 151.2 });
  renderPlanner(); const user = userEvent.setup();
  await begin(user);
  await waitFor(() => expect(mocks.quiet).toHaveBeenCalled());
  expect(screen.queryByRole('slider')).toBeNull();
  expect(mocks.locate).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Use my location' }));
  expect(await screen.findByText(/Couldn't get your location/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Use my location' }));
  expect(await screen.findByRole('slider', { name: /How far\? 30 min/ })).toBeInTheDocument();
});

it('saved venues: search, collections and categories with counts, the same views, twelve at a time', async () => {
  mocks.saved.mockResolvedValue([...saves, ...Array.from({ length: 12 }, (_, i) => venue(`m${i}`, `Many ${i}`, 'bar'))]);
  renderPlanner(); const user = userEvent.setup();
  await begin(user, "I know where I'm going");
  const list = () => within(screen.getByRole('list', { name: 'Saved venues' })).getAllByRole('listitem');
  await waitFor(() => expect(list()).toHaveLength(12));
  expect(screen.getByRole('button', { name: /^Bar \(12\)/ })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Show more (4 left)' }));
  expect(list()).toHaveLength(16);
  await user.click(screen.getByRole('button', { name: /^Dessert \(1\)/ }));
  expect(list()).toHaveLength(1);
  await user.click(screen.getByRole('button', { name: /^All \(16\)/ }));
  await user.type(screen.getByLabelText('Search your saved venues'), 'bankstown');
  expect(list()).toHaveLength(1);
  await user.clear(screen.getByLabelText('Search your saved venues'));
  // A collection: only its venues (Food One and Sweet One).
  await user.click(screen.getByRole('button', { name: 'Japan' }));
  await waitFor(() => expect(list()).toHaveLength(2));
  // The views from Saved venues.
  await user.click(screen.getByRole('button', { name: 'Photos view' }));
  expect(screen.getByRole('button', { name: 'Photos view' })).toHaveAttribute('aria-pressed', 'true');
  await user.type(screen.getByLabelText('Search your saved venues'), 'liverpool');
  expect(screen.getByText(/No saved venues match/)).toBeInTheDocument();
});

it('saved venues: picked ones show below to reorder; the times stay in order while the places swap', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, "I know where I'm going");
  await pick(user, 'Cafe One');
  await pick(user, 'Food Two');
  expect(screen.getByRole('checkbox', { name: 'Cafe One' })).toBeChecked();
  fireEvent.change(itinerary().getByLabelText('Time for Cafe One'), { target: { value: '19:30' } });
  expect(itinerary().getByText('7:30 PM')).toBeInTheDocument();
  // A later stop can't be earlier than the one above it.
  fireEvent.change(itinerary().getByLabelText('Time for Food Two'), { target: { value: '18:00' } });
  expect(screen.getByText(/Food Two comes after Cafe One \(7:30 PM\)/)).toBeInTheDocument();
  fireEvent.change(itinerary().getByLabelText('Time for Food Two'), { target: { value: '21:00' } });
  // The times stay where they are and the places swap (founder, 20 Dec).
  screen.getByRole('button', { name: /^Reorder Food Two, stop 2 of 2/ }).focus();
  await user.keyboard('{ArrowUp}');
  await user.type(screen.getByLabelText(/Name your plan/), 'Saturday');
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent().name).toBe('Saturday');
  expect(sent().stops.map((s) => [s.name, s.time, s.timeSet])).toEqual([['Food Two', '19:30', true], ['Cafe One', '21:00', true]]);
});

it('Back returns to the ways of picking and keeps the stops', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, "I know where I'm going");
  await pick(user, 'Cafe One');
  await user.click(screen.getByRole('button', { name: 'Back: pick another way' }));
  expect(screen.getByRole('button', { name: /^Surprise me/ })).toBeInTheDocument();
  expect(itinerary().getByText('Cafe One')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Create plan' })).toBeNull();
});

it('a collection plan only offers that collection', async () => {
  renderPlanner({ collectionId: 'col' }); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^Just one day/ }));
  pickDate(localDate());
  await screen.findByRole('checkbox', { name: 'Food One' });
  await waitFor(() => expect(screen.queryByRole('checkbox', { name: 'Cafe One' })).not.toBeInTheDocument());
  expect(screen.getByRole('checkbox', { name: 'Sweet One' })).toBeInTheDocument();
});

it('keeps the venues and shows the problem when creating fails', async () => {
  mocks.confirm.mockRejectedValue(new Error('Network down'));
  renderPlanner(); const user = userEvent.setup();
  await begin(user, "I know where I'm going");
  await pick(user, 'Cafe One');
  await create(user);
  expect(await screen.findByRole('alert')).toHaveTextContent('Network down');
  expect(itinerary().getByText('Cafe One')).toBeInTheDocument();
  expect(done).not.toHaveBeenCalled();
});

it('with no end times on the server, a plan with no times starts at 7 pm instead of failing', async () => {
  mocks.timing.mockResolvedValue(false);
  renderPlanner(); const user = userEvent.setup();
  await begin(user, "I know where I'm going");
  await pick(user, 'Cafe One');
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ startTime: '19:00', endTime: '', endDate: '' });
});

it('search on maps: a place name or an address, event info, starting private', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Search on Maps');
  await user.type(screen.getByRole('combobox', { name: /Where are you meeting/ }), "Sister's house");
  await user.click(screen.getByRole('button', { name: /Use “Sister's house”.*place name/ }));
  await user.type(screen.getByRole('combobox', { name: /Where are you meeting/ }), '1 Home St, Newtown');
  await user.click(screen.getByRole('button', { name: /Use “1 Home St, Newtown”.*address/ }));
  await user.type(await screen.findByLabelText(/Event info/), 'Bring a plate');
  // With a place in, there is nothing to press before creating.
  expect(screen.queryByRole('button', { name: 'Decide the place later' })).toBeNull();
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalledWith('new-plan'));
  expect(sent()).toMatchObject({ name: "Plan at Sister's house", isPublic: false, eventInfo: 'Bring a plate' });
  expect(sent().stops.map((s) => [s.name, s.address])).toEqual([["Sister's house", ''], ['1 Home St, Newtown', '1 Home St, Newtown']]);
  expect(sessionStorage.getItem('unsaved:ask-password')).toBe('new-plan');
});

it('search on maps works with nothing filled in, and can be made public', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Search on Maps');
  await user.click(screen.getByRole('switch', { name: /Private event/ }));
  await user.click(screen.getByRole('button', { name: 'Decide the place later' }));
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ name: 'My plan', isPublic: true });
  expect(sent().stops.map((s) => s.name)).toEqual(['Place to be confirmed']);
});

it('hides event info until the database can store it', async () => {
  mocks.info.mockResolvedValue(false);
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Search on Maps');
  expect(screen.queryByLabelText(/Event info/)).not.toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: /Where are you meeting/ })).toBeInTheDocument();
});

it('a plan made only from saved venues keeps the usual privacy', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, "I know where I'm going");
  await pick(user, 'Cafe One');
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent().isPublic).toBeUndefined();
});

it('a plan started from a calendar day is on that day, with no question (regression: it was made for today)', async () => {
  renderPlanner({ date: '2099-12-19' }); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^Just one day/ }));
  expect(screen.queryByLabelText('Pick a date')).toBeNull();
  await user.click(screen.getByRole('button', { name: /^I know where I'm going/ }));
  await pick(user, 'Cafe One');
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ date: '2099-12-19', startTime: '00:00', endTime: '23:59' });
});

it('Decide later makes a plan with no date yet', async () => {
  renderPlanner(); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^Just one day/ }));
  await user.click(screen.getByRole('button', { name: /^Decide later/ }));
  await user.click(screen.getByRole('button', { name: /^I know where I'm going/ }));
  await pick(user, 'Cafe One');
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ date: '2099-12-31', startTime: '00:00', endTime: '23:59' });
});

it('a fresh plan does not carry over answers from an earlier one that has no stops', async () => {
  const user = userEvent.setup();
  const first = renderPlanner();
  await begin(user, 'Surprise me', '2099-12-11');
  first.unmount();
  renderPlanner();
  expect(await screen.findByRole('button', { name: /^Just one day/ })).toBeInTheDocument();
  expect(screen.queryByLabelText('Pick a date')).toBeNull();
});

it('a plan in progress reopens where it was', async () => {
  const user = userEvent.setup();
  const first = renderPlanner();
  await begin(user, "I know where I'm going", '2099-12-11');
  await pick(user, 'Cafe One');
  first.unmount();
  renderPlanner();
  expect(await screen.findByRole('checkbox', { name: 'Cafe One' })).toBeChecked();
  expect(screen.getByRole('button', { name: /When.*Fri 11 Dec/ })).toBeInTheDocument();
});

it('the X leaves Create plan', async () => {
  const cancel = vi.fn();
  renderPlanner({ onCancel: cancel }); const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Close planner' }));
  expect(cancel).toHaveBeenCalled();
});

it('tapping Create plans in the menu goes back to the first card and keeps the stops', async () => {
  const props = { onDone: done, onCancel: vi.fn(), onDirty: vi.fn() };
  const user = userEvent.setup();
  const { rerender } = render(<SimplePlanner {...props} startOver={3} />);
  await begin(user, "I know where I'm going");
  await pick(user, 'Sweet One');
  rerender(<SimplePlanner {...props} startOver={4} />);
  expect(await screen.findByRole('button', { name: /^Just one day/ })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /^Just one day/ }));
  pickDate(localDate());
  expect(await screen.findByRole('checkbox', { name: 'Sweet One' })).toBeChecked();
});

it('plans several days, one at a time, saved in order with the finish date', async () => {
  renderPlanner({ date: '2027-01-04' }); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^A few days/ }));
  await user.click(screen.getByRole('button', { name: 'Plan 3 days' }));
  expect(dayButtons().map((b) => b.getAttribute('aria-label'))).toEqual(['Day 1, Mon 4 Jan, 0 stops', 'Day 2, Tue 5 Jan, 0 stops', 'Day 3, Wed 6 Jan, 0 stops']);
  expect(screen.getByText('Day 1 of 3')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /^I know where I'm going/ }));
  await pick(user, 'Food One');
  await user.click(screen.getByRole('button', { name: 'Plan day 2 →' }));
  expect(screen.getByRole('heading', { name: 'Day 2 · Tue 5 Jan' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Leave this day free' }));
  await user.click(screen.getByRole('button', { name: 'Plan day 3 →' }));
  await user.click(screen.getByRole('button', { name: /^I know where I'm going/ }));
  expect(screen.getByText('On day 1')).toBeInTheDocument();
  await pick(user, 'Sweet One');
  await pick(user, 'Cafe One');
  await user.click(screen.getByRole('button', { name: 'Move Cafe One to another day' }));
  await user.click(screen.getByRole('button', { name: /^Day 2/ }));
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent().stops.map((s) => [s.name, s.day])).toEqual([['Food One', 1], ['Cafe One', 2], ['Sweet One', 3]]);
  expect(sent()).toMatchObject({ name: '3-day trip', date: '2027-01-04', endDate: '2027-01-06', startTime: '00:00', endTime: '23:59' });
});

it('surprise me for the other days too fills every day left, with no place twice', async () => {
  renderPlanner({ date: '2027-01-04' }); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^A few days/ }));
  await user.click(screen.getByRole('button', { name: 'One day fewer' }));
  await user.click(screen.getByRole('button', { name: 'Plan 2 days' }));
  await user.click(screen.getByRole('button', { name: /^Surprise me/ }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'More Food stops' })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: 'More Food stops' }));
  await user.click(screen.getByRole('button', { name: 'Plan my 1 stop' }));
  await user.click(screen.getByRole('button', { name: 'Surprise me for the other days too' }));
  await waitFor(() => expect(dayButtons().map((b) => b.getAttribute('aria-label'))).toEqual(['Day 1, Mon 4 Jan, 1 stop', 'Day 2, Tue 5 Jan, 1 stop']));
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  const names = sent().stops.map((s) => s.name);
  expect(new Set(names).size).toBe(2);
  expect(names.every((n) => n.startsWith('Food'))).toBe(true);
});

it('fewer days asks before taking away days that have stops', async () => {
  renderPlanner({ date: '2027-01-04' }); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^A few days/ }));
  await user.click(screen.getByRole('button', { name: 'Plan 3 days' }));
  await user.click(dayButtons()[2]);
  await user.click(screen.getByRole('button', { name: /^I know where I'm going/ }));
  await pick(user, 'Cafe One');
  await user.click(screen.getByRole('button', { name: /How long/ }));
  await user.click(screen.getByRole('button', { name: /^Just one day/ }));
  const ask = screen.getByRole('dialog', { name: 'Remove days?' });
  await user.click(within(ask).getByRole('button', { name: 'Change to 1 day' }));
  await waitFor(() => expect(screen.queryByRole('group', { name: 'Days' })).toBeNull());
});

it('one day can become a trip from the last card', async () => {
  renderPlanner({ date: '2027-01-04' }); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^Just one day/ }));
  await user.click(screen.getByRole('button', { name: /^I know where I'm going/ }));
  await pick(user, 'Cafe One');
  await user.click(screen.getByRole('button', { name: /Make it a trip/ }));
  await user.click(screen.getByRole('button', { name: 'Make it 2 days' }));
  expect(screen.getByRole('heading', { name: 'Day 2 · Tue 5 Jan' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^Surprise me/ })).toBeInTheDocument();
});

it('the pencil on a plan opens it here with its stops in, and saves changes to that plan (founder, 7 Dec)', async () => {
  renderPlanner({ editPlanId: 'plan-1' }); const user = userEvent.setup();
  expect(screen.getByRole('heading', { name: 'Edit stops' })).toBeInTheDocument();
  await waitFor(() => expect(itinerary().getAllByRole('listitem')).toHaveLength(2));
  // The times set before show on the photos.
  expect(itinerary().getByText('6:00 PM')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /From your saved venues/ }));
  await pick(user, 'Cafe One');
  await user.click(screen.getByRole('button', { name: 'Remove Sweet One from the itinerary' }));
  await user.click(screen.getByRole('button', { name: 'Save stops' }));
  await waitFor(() => expect(done).toHaveBeenCalledWith('plan-1'));
  expect(mocks.confirm).not.toHaveBeenCalled();
  const plan = mocks.edits.mock.calls[0][0] as PlannerDraft;
  expect(plan).toMatchObject({ editPlanId: 'plan-1', name: 'Friday out', date: '2026-12-11' });
  expect(plan.stops.map((s) => [s.name, s.existingStopId, s.time, s.timeSet])).toEqual([['Food One', 's1', '18:00', true], ['Cafe One', undefined, '18:00', false]]);
  expect(localStorage.getItem('unsaved:planner:qa')).toBeNull();
});

it('editing: a real place replaces the to-be-confirmed stand-in', async () => {
  mocks.stops.mockResolvedValue([{ id: 's1', plan_id: 'plan-1', name: 'Place to be confirmed', address: '', time: '18:00:00', time_set: false, vibe_link: null, sort_order: 0, venue_partner_id: null }]);
  renderPlanner({ editPlanId: 'plan-1' }); const user = userEvent.setup();
  await screen.findByText('Place to be confirmed');
  await user.click(screen.getByRole('button', { name: 'Back: pick another way' }));
  await user.click(screen.getByRole('button', { name: /^Search on Maps/ }));
  await user.type(screen.getByRole('combobox', { name: /Where are you meeting/ }), 'The park');
  await user.click(screen.getByRole('button', { name: /Use “The park”/ }));
  await user.click(screen.getByRole('button', { name: 'Save stops' }));
  await waitFor(() => expect(mocks.edits).toHaveBeenCalled());
  expect((mocks.edits.mock.calls[0][0] as PlannerDraft).stops.map((s) => s.name)).toEqual(['The park']);
});

it('editing a trip opens every day and keeps the stops on theirs', async () => {
  mocks.plan.mockResolvedValue({ id: 'plan-1', owner_id: 'qa', title: 'Japan', date: '2027-01-04', start_time: '00:00:00', end_time: '23:59:00', end_date: '2027-01-06', location: null, type: 'food' });
  const row = (id: string, name: string, day: number) => ({ id, plan_id: 'plan-1', name, address: name, time: '00:00:00', time_set: false, day, vibe_link: null, sort_order: day, venue_partner_id: null });
  mocks.stops.mockResolvedValue([row('a', 'Temple', 1), row('b', 'Ramen', 3)]);
  renderPlanner({ editPlanId: 'plan-1' }); const user = userEvent.setup();
  await waitFor(() => expect(dayButtons()).toHaveLength(3));
  await user.click(dayButtons()[1]);
  await user.click(screen.getByRole('button', { name: /From your saved venues/ }));
  await pick(user, 'Food One');
  await user.click(screen.getByRole('button', { name: 'Save stops' }));
  await waitFor(() => expect(mocks.edits).toHaveBeenCalled());
  const saved = mocks.edits.mock.calls[0][0] as PlannerDraft;
  expect(saved.stops.map((s) => [s.name, s.day, s.existingStopId])).toEqual([['Temple', 1, 'a'], ['Food One', 2, undefined], ['Ramen', 3, 'b']]);
  expect(saved).toMatchObject({ date: '2027-01-04', endDate: '2027-01-06', endTime: '23:59' });
});

it('searches Google only when asked, and adds what is chosen (founder, 17 Dec)', async () => {
  mocks.search.mockResolvedValue([{ name: 'Ichiran', address: '1 Shibuya', lat: 35.6, lon: 139.7, type: 'food' }]);
  renderPlanner(); const user = userEvent.setup();
  await begin(user, "I know where I'm going");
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
  pickDate(localDate());
  await waitFor(() => expect(dayButtons().map((b) => b.textContent)).toEqual([expect.stringMatching(/^Day 1.*6\/6$/), expect.stringMatching(/^Day 2.*2\/6$/)]));
});

it('a database without days skips "a day, or a few?"', async () => {
  mocks.days.mockResolvedValue(false);
  renderPlanner();
  expect(await screen.findByLabelText('Pick a date')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^A few days/ })).toBeNull();
});

it('Make it a trip picks up to 28 days, and + Add a day adds more (founder, 20 Dec: it stopped at 2)', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, "I know where I'm going");
  await pick(user, 'Cafe One');
  await user.click(screen.getByRole('button', { name: /Make it a trip/ }));
  const more = screen.getByRole('button', { name: 'One more day' });
  await user.click(more); await user.click(more);
  expect(screen.getByRole('button', { name: 'Make it 4 days' })).toBeInTheDocument();
  for (let i = 0; i < 30; i++) fireEvent.click(more);
  expect(screen.getByLabelText('Days')).toHaveTextContent('28');
  for (let i = 0; i < 24; i++) fireEvent.click(screen.getByRole('button', { name: 'One day fewer' }));
  await user.click(screen.getByRole('button', { name: 'Make it 4 days' }));
  expect(within(screen.getByRole('group', { name: 'Days' })).getAllByRole('button')).toHaveLength(4);
  await user.click(screen.getByRole('button', { name: '+ Add a day' }));
  expect(within(screen.getByRole('group', { name: 'Days' })).getAllByRole('button')).toHaveLength(5);
  expect(screen.getByRole('heading', { name: /^Day 5/ })).toBeInTheDocument();
});

it('choosing saved venues has no Done button: one place is enough to go on, none is not (founder, 22 Dec)', async () => {
  renderPlanner({ date: '2027-01-04' }); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^A few days/ }));
  await user.click(screen.getByRole('button', { name: 'Plan 3 days' }));
  await user.click(screen.getByRole('button', { name: /^I know where I'm going/ }));
  await screen.findByRole('checkbox', { name: 'Cafe One' });
  expect(screen.queryByRole('button', { name: /Done/ })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Plan day 2 →' })).toBeNull();
  await pick(user, 'Cafe One');
  expect(screen.getByRole('button', { name: 'Plan day 2 →' })).toBeInTheDocument();
  // The list stays open to pick more.
  await pick(user, 'Cafe One');
  expect(screen.queryByRole('button', { name: 'Plan day 2 →' })).toBeNull();
});

it("Search on Maps saves Google's full address for a place (regression, 22 Dec: Wentworth Park had none)", async () => {
  mocks.suggest.mockResolvedValue([{ text: 'Wentworth Park, Glebe NSW, Australia', main: 'Wentworth Park', secondary: 'Glebe NSW, Australia', place_id: 'ChIJwentworth' }]);
  let answer: (p: unknown) => void = () => {};
  mocks.picked.mockReturnValue(new Promise((done) => { answer = done; }));
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Search on Maps');
  await user.type(screen.getByRole('combobox', { name: /Where are you meeting/ }), 'Wentworth park');
  await user.click(await screen.findByRole('button', { name: /^Wentworth Park.*Glebe/ }));
  // One lookup for the pause, not one a letter.
  expect(mocks.suggest).toHaveBeenCalledOnce();
  // In at once, then the full address when it arrives.
  expect(itinerary().getByText('Wentworth Park')).toBeInTheDocument();
  answer({ address: 'Wentworth Park Rd, Glebe NSW 2037', name: 'Wentworth Park', lat: -33.87, lon: 151.19 });
  expect(await itinerary().findByText('Wentworth Park Rd, Glebe NSW 2037')).toBeInTheDocument();
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent().stops[0]).toMatchObject({ name: 'Wentworth Park', address: 'Wentworth Park Rd, Glebe NSW 2037', lat: -33.87, lon: 151.19 });
  expect(sent().isPublic).toBe(false);
});

it('Enter keeps the words typed unless a match starts with them', async () => {
  mocks.suggest.mockResolvedValue([{ text: 'The Sister House Cafe, Perth', main: 'The Sister House Cafe', secondary: 'Perth' }]);
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Search on Maps');
  await user.type(screen.getByRole('combobox', { name: /Where are you meeting/ }), "Sister's house");
  await screen.findByRole('button', { name: /^The Sister House Cafe/ });
  await user.keyboard('{Enter}');
  expect(itinerary().getByText("Sister's house")).toBeInTheDocument();
});
