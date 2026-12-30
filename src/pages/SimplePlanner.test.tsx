import { beforeEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const mocks = vi.hoisted(() => ({ saved: vi.fn(), confirm: vi.fn(), edits: vi.fn(), plan: vi.fn(), stops: vi.fn(), timing: vi.fn(), support: vi.fn(), geocode: vi.fn(), info: vi.fn(), quiet: vi.fn(), locate: vi.fn(), days: vi.fn(), search: vi.fn(), suggest: vi.fn(), picked: vi.fn(), update: vi.fn() }));
vi.mock('../lib/geolocation', () => ({ quietLocation: mocks.quiet, locateUser: mocks.locate }));
vi.mock('../lib/apiKeys', () => ({ geocodeAddress: mocks.geocode, searchGooglePlaces: mocks.search, suggestAddresses: mocks.suggest, fetchPickedPlace: mocks.picked }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'qa' } }, displayName: 'QA', subscriptionTier: 'free', premiumUnlocked: true }) }));
vi.mock('../lib/supabase', () => ({ fetchSavedVenues: mocks.saved, updatePlan: mocks.update, fetchAllCollectionMemberships: async () => ({ f0: ['c1'], d0: ['c1'] }),
  fetchPlan: mocks.plan, fetchStops: mocks.stops, canEditPlan: async (p: { owner_id?: string } | null, u: string) => p?.owner_id === u, sortStopsForNight: <T,>(rows: T[]) => rows, nightKey: (t: string) => (t < '05:00' ? '1' : '0') + t,
  fetchPlannerSixStopSupport: mocks.support, fetchPlannerTimingSupport: mocks.timing, hasPremium: () => true, fetchEventInfoSupport: mocks.info, fetchPlannerDaysSupport: mocks.days, fetchCollections: async () => [{ id: 'c1', name: 'Japan', created_at: '2026-01-01' }] }));
vi.mock('../lib/plannerApi', () => ({ confirmPlannerEvent: mocks.confirm, savePlannerEdits: mocks.edits }));
vi.mock('../components/VenueThumb', () => ({ VenueThumb: () => null }));
import { SimplePlanner } from './SimplePlanner';
import { handleBack } from '../lib/back';
import { resetCacheForTests, setCacheOwner, writeCached } from '../lib/cache';
import { readDrafts } from '../lib/planDrafts';
import { localDate, type PlannerDraft } from '../lib/planner';

const venue = (id: string, name: string, type: string) => ({ id, name, address: `${id} Test St`, type, tags: [], link: null, lat: -33.8, lon: 151.2,
  user_id: 'qa', visited: false, personal_note: null, rating: null, collection: null, created_at: '', photo_url: null, photo_checked_at: null });
const saves = [{ ...venue('f0', 'Food One', 'food'), address: '9 Restwell St, Bankstown NSW 2200' }, venue('f1', 'Food Two', 'food'), venue('d0', 'Sweet One', 'dessert'), venue('c0', 'Cafe One', 'cafe')];
const done = vi.fn();
beforeEach(() => {
  localStorage.clear(); resetCacheForTests(); done.mockReset(); mocks.update.mockReset().mockResolvedValue({});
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
  render(<SimplePlanner onDone={done} onCancel={vi.fn()} {...props} />);
const itinerary = () => within(screen.getByRole('list', { name: 'Itinerary stops' }));
const names = () => itinerary().getAllByRole('listitem').map((li) => within(li).getAllByRole('button')[0].firstChild!.textContent);
const sent = () => mocks.confirm.mock.calls[0][0] as PlannerDraft;
type User = ReturnType<typeof userEvent.setup>;
type Way = 'Surprise me' | 'My saved places' | 'Search on Maps';
const pickDate = (value: string) => fireEvent.change(screen.getByLabelText('Pick a date'), { target: { value } });
const openWay = async (user: User, way: Way) => user.click(await screen.findByRole('button', { name: new RegExp(`^${way}`) }));
/** One day, on the date given (today when none), then a way of picking. */
const begin = async (user: User, way: Way = 'Surprise me', on = localDate()) => {
  await user.click(await screen.findByRole('button', { name: /^Just one day/ }));
  pickDate(on);
  await openWay(user, way);
};
const place = (name: string) => screen.findAllByRole('checkbox', { name: new RegExp(`^${name}`) }).then((all) => all[0]);
/** Ticks saved places and adds them. */
const add = async (user: User, ...list: string[]) => {
  for (const name of list) await user.click(await place(name));
  await user.click(screen.getByRole('button', { name: list.length === 1 ? 'Add 1 place' : `Add ${list.length} places` }));
};
const create = async (user: User) => {
  await user.click(await screen.findByRole('button', { name: 'Continue' }));
  await user.click(await screen.findByRole('button', { name: 'Create plan' }));
};
const dayButtons = () => within(screen.getByRole('group', { name: 'Days' })).getAllByRole('button');
const labels = () => dayButtons().map((b) => b.getAttribute('aria-label'));
const trip = async (user: User, days: number) => {
  await user.click(await screen.findByRole('button', { name: /^A few days/ }));
  for (let n = 3; n > days; n--) await user.click(screen.getByRole('button', { name: 'One day fewer' }));
  await user.click(screen.getByRole('button', { name: `Plan ${days} days` }));
};
const more = async (user: User, stop: string, action: string | RegExp) => {
  await user.click(itinerary().getByRole('button', { name: new RegExp(`^${stop}`) }));
  await user.click(screen.getByRole('button', { name: action }));
};
const setTime = async (user: User, stop: string, value: string) => {
  await user.click(itinerary().getByRole('button', { name: new RegExp(`^${stop}`) }));
  fireEvent.change(screen.getByLabelText(`Time for ${stop}`), { target: { value } });
  await user.click(screen.getByRole('button', { name: 'Save time' }));
};

it('asks a day or a few, then when, then shows the three ways to fill the day', async () => {
  renderPlanner(); const user = userEvent.setup();
  expect(screen.getByRole('heading', { level: 1, name: 'Create plan' })).toBeInTheDocument();
  expect(screen.queryByLabelText('Pick a date')).toBeNull();
  await user.click(screen.getByRole('button', { name: /^Just one day/ }));
  expect(screen.getByRole('heading', { name: 'When are you heading out?' })).toBeInTheDocument();
  // One question at a time; the answer can be changed, and Back goes to the question before.
  await user.click(screen.getByRole('button', { name: /How long.*Just one day.*Change/ }));
  expect(screen.queryByLabelText('Pick a date')).toBeNull(); expect(screen.getByRole('button', { name: /^Just one day/ })).toHaveAttribute('aria-pressed', 'true');
  await user.click(screen.getByRole('button', { name: /^Just one day/ })); await user.click(screen.getByRole('button', { name: 'Back' }));
  await user.click(screen.getByRole('button', { name: /^Just one day/ }));
  pickDate('2099-12-11');
  expect(screen.getByRole('button', { name: /Fri 11 Dec, 1 day/ })).toBeInTheDocument();
  for (const way of [/^Surprise me/, /^My saved places/, /^Search on Maps/]) expect(screen.getByRole('button', { name: way })).toBeInTheDocument();
  // Nothing to go on to yet.
  expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
});

it('surprise me: pick the kinds, look at the picks, add them, then create with no times', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user);
  await waitFor(() => expect(screen.getByRole('button', { name: 'More Food' })).toBeEnabled());
  expect(screen.getByRole('button', { name: 'Choose at least one' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'More Food' }));
  await user.click(screen.getByRole('button', { name: 'More Dessert' }));
  await user.click(screen.getByRole('button', { name: 'Pick 2 places for me' }));
  const picks = () => within(screen.getByRole('list', { name: 'Your surprise' })).getAllByRole('listitem').map((x) => x.textContent!);
  expect(picks()).toHaveLength(2);
  // The shuffle beside a place swaps only that one, for another of its kind.
  const food = picks()[0].startsWith('Food One') ? ['Food One', 'Food Two'] : ['Food Two', 'Food One'];
  await user.click(screen.getByRole('button', { name: `Shuffle ${food[0]}` }));
  expect(picks()[0]).toContain(food[1]);
  expect(picks()[1]).toContain('Sweet One');
  await user.click(screen.getByRole('button', { name: 'Shuffle Sweet One' }));
  expect(screen.getByText(/No other dessert place/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Add these 2 places' }));
  expect(names()).toEqual([food[1], 'Sweet One']);
  expect(itinerary().getAllByText('Add time')).toHaveLength(2);
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalledWith('new-plan'));
  const plan = sent();
  expect(plan.name).toMatch(/^Out with /);
  expect(plan.date).toBe(localDate());
  expect(plan.stops.map((s) => [s.time, s.timeSet])).toEqual([['00:00', false], ['00:00', false]]);
  expect(plan).toMatchObject({ startTime: '00:00', endTime: '23:59', endNextDay: false });
});

it('surprise me starts from a suburb in your saves with no lookup, and can look anywhere when short', async () => {
  mocks.saved.mockResolvedValue([saves[0], { ...venue('f1', 'Food Two', 'food'), lat: -34.07 }]);
  renderPlanner(); const user = userEvent.setup();
  await begin(user);
  await waitFor(() => expect(screen.getByRole('button', { name: 'More Food' })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: /^Starting from/ }));
  await user.type(screen.getByLabelText('Search a suburb'), 'bank');
  await user.click(screen.getByRole('button', { name: 'Bankstown' }));
  expect(screen.getByRole('slider', { name: /^Up to 30 min/ })).toBeInTheDocument();
  expect(screen.getByText('1 saved in reach')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'More Food' })); await user.click(screen.getByRole('button', { name: 'More Food' }));
  await user.click(screen.getByRole('button', { name: 'Pick 2 places for me' }));
  expect(screen.getByText(/Found 1 of 2. Not enough food within reach/)).toBeInTheDocument();
  expect(mocks.geocode).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Look anywhere' }));
  expect(await screen.findByRole('button', { name: 'Add these 2 places' })).toBeInTheDocument();
});

it("looks up a place that isn't in your saves only when chosen, and says when it can't be found", async () => {
  mocks.geocode.mockResolvedValue(null);
  renderPlanner(); const user = userEvent.setup();
  await begin(user);
  await user.click(screen.getByRole('button', { name: /^Starting from/ }));
  await user.type(screen.getByLabelText('Search a suburb'), 'Nowhereville');
  expect(mocks.geocode).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Search for “Nowhereville”' }));
  expect(mocks.geocode).toHaveBeenCalledWith('Nowhereville');
  expect(await screen.findByText(/Couldn't find “Nowhereville”/)).toBeInTheDocument();
});

it('uses your location when allowed, and only asks for it when My location is tapped', async () => {
  mocks.locate.mockRejectedValueOnce(new Error('denied')).mockResolvedValue({ lat: -33.8, lon: 151.2 });
  renderPlanner(); const user = userEvent.setup();
  await begin(user);
  // Never quietly "Anywhere": with no location it starts in Sydney, with a distance (founder, 30 Dec 2026).
  expect(screen.getByRole('button', { name: /^Starting from.*Sydney/ })).toBeInTheDocument();
  expect(screen.getByRole('slider', { name: /^Up to 30 min/ })).toBeInTheDocument();
  expect(mocks.locate).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: /^Starting from/ }));
  await user.click(screen.getByRole('button', { name: 'My location' }));
  expect(await screen.findByText(/Couldn't get your location/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'My location' }));
  expect(await screen.findByRole('slider', { name: /^Up to 30 min/ })).toBeInTheDocument();
});

it('saved places: starts with collections, what is new and suburbs, not one long list', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  expect(await screen.findByRole('region', { name: 'Recently saved' })).toBeInTheDocument();
  await user.click(await screen.findByRole('button', { name: /^Bankstown/ }));
  const list = () => within(screen.getByRole('group', { name: 'Saved places' })).getAllByRole('checkbox').map((x) => x.textContent);
  expect(list()).toHaveLength(1);
  await user.click(screen.getByRole('button', { name: 'All places' }));
  await user.click(await screen.findByRole('button', { name: /^Japan/ }));
  expect(list()).toHaveLength(2);
  await user.click(screen.getByRole('button', { name: 'Dessert' }));
  expect(list()).toHaveLength(1);
  await user.type(screen.getByLabelText('Name, category, suburb, tag'), 'liverpool');
  expect(screen.getByText(/No saved places match/)).toBeInTheDocument();
});

it('saved places: sort flips when tapped again, and twenty show at a time', async () => {
  mocks.saved.mockResolvedValue(Array.from({ length: 25 }, (_, i) => venue(`m${i}`, `Many ${String(i).padStart(2, '0')}`, 'bar')));
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  await screen.findByRole('region', { name: 'Recently saved' });
  const list = () => within(screen.getByRole('group', { name: 'Saved places', hidden: true })).getAllByRole('checkbox', { hidden: true });
  await user.click(screen.getByRole('button', { name: /^Sort by/ }));
  await user.click(screen.getByRole('button', { name: /^Name/ }));
  expect(list()).toHaveLength(20);
  expect(list()[0]).toHaveTextContent('Many 00');
  await user.click(screen.getByRole('button', { name: /^Name/ }));
  expect(list()[0]).toHaveTextContent('Many 24');
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await user.click(screen.getByRole('button', { name: 'Show 5 more' }));
  expect(list()).toHaveLength(25);
});

it('saved places: filters by dietary need, visited and rating, each removable', async () => {
  mocks.saved.mockResolvedValue([{ ...saves[0], tags: ['nut-allergy', 'egg-free'], visited: true, rating: 4 }, { ...saves[1], tags: ['nut-allergy'] }, saves[2]]);
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  await user.click(await screen.findByRole('button', { name: 'Filter' }));
  await user.click(screen.getByRole('button', { name: /^Dietary/ }));
  await user.click(screen.getByRole('checkbox', { name: 'Nut free' }));
  expect(screen.getByRole('button', { name: 'Show 2 places' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '4+' }));
  expect(screen.getByRole('button', { name: 'Show 1 place' })).toBeInTheDocument();
  // Not visited and rated by you can't both be true, so one clears the other.
  await user.click(screen.getByRole('button', { name: 'Not yet' }));
  expect(screen.getByRole('button', { name: '4+' })).toHaveAttribute('aria-pressed', 'false');
  await user.click(screen.getByRole('button', { name: 'Show 1 place' }));
  expect(await place('Food Two')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Filter (2)' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Remove filter Not been yet' }));
  expect(within(screen.getByRole('group', { name: 'Saved places' })).getAllByRole('checkbox')).toHaveLength(2);
});

it('times stay in order down the day, and moving a stop leaves the times where they are', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  await add(user, 'Cafe One', 'Food Two');
  await setTime(user, 'Cafe One', '19:30');
  expect(itinerary().getByText('7:30 PM')).toBeInTheDocument();
  await setTime(user, 'Food Two', '18:00');
  expect(screen.getByRole('alert')).toHaveTextContent('Food Two comes after Cafe One (7:30 PM)');
  fireEvent.change(screen.getByLabelText('Time for Food Two'), { target: { value: '21:00' } });
  await user.click(screen.getByRole('button', { name: 'Save time' }));
  await user.click(itinerary().getByRole('button', { name: 'Move Food Two, number 2 of 2' }));
  await user.click(screen.getByRole('button', { name: 'Move up' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Number 1 of 2');
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.type(screen.getByLabelText(/Name your plan/), 'Saturday');
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent().name).toBe('Saturday');
  expect(sent().stops.map((s) => [s.name, s.time, s.timeSet])).toEqual([['Food Two', '19:30', true], ['Cafe One', '21:00', true]]);
});

it('adding and removing can be undone', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  await add(user, 'Cafe One', 'Food Two');
  await more(user, 'Cafe One', 'Remove');
  expect(names()).toEqual(['Food Two']);
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  expect(names()).toEqual(['Cafe One', 'Food Two']);
});

it('a day holds six places', async () => {
  mocks.saved.mockResolvedValue(Array.from({ length: 7 }, (_, i) => ({ ...venue(`m${i}`, `Many ${i}`, 'bar'), address: `${i} King St, Newtown NSW 2042` })));
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  await user.click(await screen.findByRole('button', { name: /^Newtown/ }));
  for (let i = 0; i < 7; i++) await user.click(await place(`Many ${i}`));
  expect(screen.getByText('A day holds six places.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Add 6 places' }));
  expect(screen.getByText('This day is full.')).toBeInTheDocument();
});

it('the back arrow and the phone\'s Back return to the plan and keep the stops', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  await add(user, 'Cafe One');
  await user.click(screen.getByRole('button', { name: 'Saved' }));
  await user.click(screen.getByRole('button', { name: 'Back' }));
  expect(names()).toEqual(['Cafe One']);
  await user.click(screen.getByRole('button', { name: 'Search' }));
  act(() => { expect(handleBack(false)).toBe(true); });
  expect(names()).toEqual(['Cafe One']);
});

it('a plan from a collection opens that collection', async () => {
  renderPlanner({ collectionId: 'c1' }); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^Just one day/ }));
  pickDate(localDate());
  expect(await place('Food One')).toBeInTheDocument();
  expect(await place('Sweet One')).toBeInTheDocument();
  expect(screen.queryByRole('checkbox', { name: /^Cafe One/ })).toBeNull();
});

it('keeps the venues and shows the problem when creating fails', async () => {
  mocks.confirm.mockRejectedValue(new Error('Network down'));
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  await add(user, 'Cafe One');
  await create(user);
  expect(await screen.findByRole('alert')).toHaveTextContent('Network down');
  await user.click(screen.getByRole('button', { name: 'Back' }));
  expect(names()).toEqual(['Cafe One']);
  expect(done).not.toHaveBeenCalled();
});

it('a double tap makes one plan, not two', async () => {
  mocks.confirm.mockReturnValue(new Promise(() => {}));
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  await add(user, 'Cafe One');
  await user.click(await screen.findByRole('button', { name: 'Continue' }));
  await user.dblClick(await screen.findByRole('button', { name: 'Create plan' }));
  expect(mocks.confirm).toHaveBeenCalledTimes(1);
});

it('six places need a server that allows six: otherwise nothing is made and they are all kept', async () => {
  mocks.support.mockResolvedValue(false);
  mocks.saved.mockResolvedValue(Array.from({ length: 6 }, (_, i) => ({ ...venue(`m${i}`, `Many ${i}`, 'bar'), address: `${i} King St, Newtown NSW 2042` })));
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  await user.click(await screen.findByRole('button', { name: /^Newtown/ }));
  await add(user, ...Array.from({ length: 6 }, (_, i) => `Many ${i}`));
  await create(user);
  expect(await screen.findByRole('alert')).toHaveTextContent('This server still allows 5 stops');
  expect(mocks.confirm).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Back' }));
  expect(names()).toHaveLength(6);
});

it('with no end times on the server, a plan with no times starts at 7 pm instead of failing', async () => {
  mocks.timing.mockResolvedValue(false);
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  await add(user, 'Cafe One');
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ startTime: '19:00', endTime: '', endDate: '' });
});

const maps = 'Place name or address';
it('search on maps: a place name and an address, event info, starting private', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Search on Maps');
  await user.type(screen.getByLabelText(maps), "Sister's house");
  await user.click(await place("Sister's house"));
  await user.click(screen.getByRole('button', { name: 'Clear search' }));
  await user.type(screen.getByLabelText(maps), '1 Home St, Newtown');
  await user.click(await place('1 Home St, Newtown'));
  await user.click(screen.getByRole('button', { name: 'Add 2 places' }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.type(await screen.findByLabelText(/Event info/), 'Bring a plate');
  expect(screen.getByRole('switch', { name: /Private event/ })).toBeChecked();
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  await waitFor(() => expect(done).toHaveBeenCalledWith('new-plan'));
  expect(sent()).toMatchObject({ name: "Plan at Sister's house", isPublic: false, eventInfo: 'Bring a plate' });
  expect(sent().stops.map((s) => [s.name, s.address])).toEqual([["Sister's house", ''], ['1 Home St, Newtown', '1 Home St, Newtown']]);
  expect(sessionStorage.getItem('unsaved:ask-password')).toBe('new-plan');
});

it('places from maps are offered again for the next plan', async () => {
  const user = userEvent.setup();
  const first = renderPlanner();
  await begin(user, 'Search on Maps');
  await user.type(screen.getByLabelText(maps), 'The park');
  await user.click(await place('The park'));
  await user.click(screen.getByRole('button', { name: 'Add 1 place' }));
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  first.unmount();
  renderPlanner();
  await begin(user, 'Search on Maps');
  expect(within(screen.getByRole('region', { name: 'Used in earlier plans' })).getByRole('checkbox', { name: /^The park/ })).toBeInTheDocument();
});

it('the place can be decided later, and the plan made public', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Search on Maps');
  await user.click(screen.getByRole('button', { name: 'Decide the place later' }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.click(screen.getByRole('switch', { name: /Private event/ }));
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ name: 'My plan', isPublic: true });
  expect(sent().stops.map((s) => s.name)).toEqual(['Place to be confirmed']);
});

it('hides event info until the database can store it', async () => {
  mocks.info.mockResolvedValue(false);
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  await add(user, 'Cafe One');
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  expect(screen.queryByLabelText(/Event info/)).not.toBeInTheDocument();
});

it('a plan made only from saved venues keeps the usual privacy, unless it is changed', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  await add(user, 'Cafe One');
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent().isPublic).toBeUndefined();
});

it('a plan started from a calendar day is on that day, with no question (regression: it was made for today)', async () => {
  renderPlanner({ date: '2099-12-19' }); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^Just one day/ }));
  expect(screen.queryByLabelText('Pick a date')).toBeNull();
  await openWay(user, 'My saved places');
  await add(user, 'Cafe One');
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ date: '2099-12-19', startTime: '00:00', endTime: '23:59' });
});

it('Decide later makes a plan with no date yet', async () => {
  renderPlanner(); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^Just one day/ }));
  await user.click(screen.getByRole('button', { name: /^Decide later/ }));
  await openWay(user, 'My saved places');
  await add(user, 'Cafe One');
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

it('an unfinished plan is kept as a draft on its date, and opens where it was (founder, 30 Dec 2026)', async () => {
  const user = userEvent.setup(), kept = vi.fn();
  const first = renderPlanner({ onKept: kept });
  expect(kept).toHaveBeenLastCalledWith(null);
  await begin(user, 'My saved places', '2099-12-11');
  const { id, date } = kept.mock.lastCall![0]; expect(date).toBe('2099-12-11');
  await add(user, 'Cafe One');
  first.unmount();
  // A new plan starts empty, and leaves the draft alone.
  const second = renderPlanner({ onKept: kept });
  expect(await screen.findByRole('button', { name: /^Just one day/ })).toBeInTheDocument();
  second.unmount();
  expect(readDrafts('qa')).toHaveLength(1);
  renderPlanner({ draftId: id, onKept: kept });
  expect(names()).toEqual(['Cafe One']);
  expect(screen.getByRole('button', { name: /11 Dec.*, 1 day/ })).toBeInTheDocument();
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(readDrafts('qa')).toEqual([]); expect(kept).toHaveBeenLastCalledWith(null);
});

it('a plan started from a calendar day is kept on that day after one answer, and Back does not ask', async () => {
  const user = userEvent.setup(), kept = vi.fn(), cancel = vi.fn();
  renderPlanner({ date: '2099-12-11', onKept: kept, onCancel: cancel });
  expect(kept).toHaveBeenLastCalledWith(null);
  await user.click(await screen.findByRole('button', { name: /^Just one day/ }));
  expect(kept).toHaveBeenLastCalledWith(expect.objectContaining({ date: '2099-12-11' }));
  await user.click(screen.getByRole('button', { name: 'Back' }));
  expect(cancel).toHaveBeenCalled(); expect(screen.queryByRole('dialog')).toBeNull();
});

it('Back on the first question leaves Create plan', async () => {
  const cancel = vi.fn();
  renderPlanner({ onCancel: cancel }); const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Back' }));
  expect(cancel).toHaveBeenCalled();
});

it('plans several days, saved in order with the finish date; a day may stay empty', async () => {
  renderPlanner({ date: '2027-01-04' }); const user = userEvent.setup();
  await trip(user, 3);
  expect(labels()).toEqual(['Day 1, Mon 4 Jan, empty', 'Day 2, Tue 5 Jan, empty', 'Day 3, Wed 6 Jan, empty']);
  await openWay(user, 'My saved places');
  await add(user, 'Food One');
  await user.click(dayButtons()[2]);
  await openWay(user, 'My saved places');
  await user.click(await screen.findByRole('button', { name: 'Food' }));
  expect(await place('Food One')).toHaveTextContent('On Mon 4 Jan');
  await user.click(screen.getByRole('button', { name: 'All' }));
  await add(user, 'Sweet One', 'Cafe One');
  await more(user, 'Cafe One', 'Move to Tue 5 Jan');
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent().stops.map((s) => [s.name, s.day])).toEqual([['Food One', 1], ['Cafe One', 2], ['Sweet One', 3]]);
  expect(sent()).toMatchObject({ name: '3-day trip', date: '2027-01-04', endDate: '2027-01-06', startTime: '00:00', endTime: '23:59' });
});

it("a moved stop loses its time when it would be out of order on the new day", async () => {
  renderPlanner({ date: '2027-01-04' }); const user = userEvent.setup();
  await trip(user, 2);
  await openWay(user, 'My saved places'); await add(user, 'Food One');
  await setTime(user, 'Food One', '10:00');
  await user.click(dayButtons()[1]);
  await openWay(user, 'My saved places'); await add(user, 'Cafe One');
  await setTime(user, 'Cafe One', '18:00');
  await user.click(dayButtons()[0]);
  await more(user, 'Food One', 'Move to Tue 5 Jan');
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent().stops.map((s) => [s.name, s.day, s.timeSet])).toEqual([['Cafe One', 2, true], ['Food One', 2, false]]);
});

it('surprise me can fill the empty days too, with no place twice', async () => {
  renderPlanner({ date: '2027-01-04' }); const user = userEvent.setup();
  await trip(user, 2);
  await openWay(user, 'Surprise me');
  await waitFor(() => expect(screen.getByRole('button', { name: 'More Food' })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: 'More Food' }));
  await user.click(screen.getByRole('button', { name: 'Pick 1 place for me' }));
  await user.click(screen.getByRole('checkbox', { name: 'Surprise me on Tue 5 Jan too' }));
  await user.click(screen.getByRole('button', { name: 'Add this place' }));
  expect(labels()).toEqual(['Day 1, Mon 4 Jan, 1 place', 'Day 2, Tue 5 Jan, 1 place']);
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  const got = sent().stops.map((s) => s.name);
  expect(new Set(got).size).toBe(2);
  expect(got.every((n) => n.startsWith('Food'))).toBe(true);
});

it('the days and date can be changed; fewer days asks before taking places away', async () => {
  renderPlanner({ date: '2027-01-04' }); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^Just one day/ }));
  await user.click(screen.getByRole('button', { name: 'Add a day' }));
  expect(labels()).toHaveLength(2);
  expect(dayButtons()[1]).toHaveAttribute('aria-pressed', 'true');
  await openWay(user, 'My saved places'); await add(user, 'Cafe One');
  await user.click(screen.getByRole('button', { name: /2 days$/ }));
  await user.click(screen.getByRole('button', { name: 'One day fewer' }));
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2027-02-01' } });
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await user.click(within(screen.getByRole('dialog', { name: 'Remove days?' })).getByRole('button', { name: 'Change to 1 day' }));
  await waitFor(() => expect(screen.queryByRole('group', { name: 'Days' })).toBeNull());
  expect(await screen.findByRole('button', { name: /Mon 1 Feb, 1 day/ })).toBeInTheDocument();
});

it('a plan can be up to 28 days', async () => {
  renderPlanner({ date: '2027-01-04' }); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^Just one day/ }));
  await user.click(screen.getByRole('button', { name: /1 day$/ }));
  for (let i = 0; i < 30; i++) fireEvent.click(screen.getByRole('button', { name: 'One more day' }));
  expect(screen.getByLabelText('Days')).toHaveTextContent('28');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(labels()).toHaveLength(28);
  expect(screen.queryByRole('button', { name: 'Add a day' })).toBeNull();
});

it('the pencil on a plan opens it here with its stops in, and saves changes to that plan (founder, 7 Dec)', async () => {
  renderPlanner({ editPlanId: 'plan-1' }); const user = userEvent.setup();
  expect(screen.getByRole('heading', { name: 'Edit stops' })).toBeInTheDocument();
  await waitFor(() => expect(itinerary().getAllByRole('listitem')).toHaveLength(2));
  expect(itinerary().getByText('6:00 PM')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Saved' }));
  await add(user, 'Cafe One');
  await more(user, 'Sweet One', 'Remove');
  await user.click(screen.getByRole('button', { name: 'Save stops' }));
  await waitFor(() => expect(done).toHaveBeenCalledWith('plan-1'));
  expect(mocks.confirm).not.toHaveBeenCalled();
  const plan = mocks.edits.mock.calls[0][0] as PlannerDraft;
  expect(plan).toMatchObject({ editPlanId: 'plan-1', name: 'Friday out', date: '2026-12-11' });
  expect(plan.stops.map((s) => [s.name, s.existingStopId, s.time, s.timeSet])).toEqual([['Food One', 's1', '18:00', true], ['Cafe One', undefined, '18:00', false]]);
  expect(readDrafts('qa')).toEqual([]);
});

it('editing: a real place replaces the to-be-confirmed stand-in', async () => {
  mocks.stops.mockResolvedValue([{ id: 's1', plan_id: 'plan-1', name: 'Place to be confirmed', address: '', time: '18:00:00', time_set: false, vibe_link: null, sort_order: 0, venue_partner_id: null }]);
  renderPlanner({ editPlanId: 'plan-1' }); const user = userEvent.setup();
  await screen.findByText('Place to be confirmed');
  await user.click(screen.getByRole('button', { name: 'Search' }));
  await user.type(screen.getByLabelText(maps), 'The park');
  await user.click(await place('The park'));
  await user.click(screen.getByRole('button', { name: 'Add 1 place' }));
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
  await openWay(user, 'My saved places');
  await add(user, 'Food One');
  await user.click(screen.getByRole('button', { name: 'Save stops' }));
  await waitFor(() => expect(mocks.edits).toHaveBeenCalled());
  const saved = mocks.edits.mock.calls[0][0] as PlannerDraft;
  expect(saved.stops.map((s) => [s.name, s.day, s.existingStopId])).toEqual([['Temple', 1, 'a'], ['Food One', 2, undefined], ['Ramen', 3, 'b']]);
  expect(saved).toMatchObject({ date: '2027-01-04', endDate: '2027-01-06', endTime: '23:59' });
});

it('searches Google more widely only when asked, and adds what is chosen (founder, 17 Dec)', async () => {
  mocks.search.mockResolvedValue([{ name: 'Ichiran', address: '1 Shibuya', lat: 35.6, lon: 139.7, type: 'food' }]);
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  await user.type(screen.getByLabelText('Name, category, suburb, tag'), 'ramen in Shibuya');
  await user.click(screen.getByRole('button', { name: 'Look for “ramen in Shibuya” on Maps' }));
  expect(screen.getByLabelText(maps)).toHaveValue('ramen in Shibuya');
  expect(mocks.search).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'More places for “ramen in Shibuya”' }));
  await user.click(await place('Ichiran'));
  expect(mocks.search).toHaveBeenCalledOnce();
  await user.click(screen.getByRole('button', { name: 'Add 1 place' }));
  expect(names()).toEqual(['Ichiran']);
});

it('more venues than fit on one day are spread over as many as they need', async () => {
  const seed = Array.from({ length: 8 }, (_, i) => ({ id: `x${i}`, name: `Pick ${i}`, address: `${i} St`, category: 'food' as const, link: null, source: 'saved' as const, lat: null, lon: null, tags: [], entityKind: 'venue' as const }));
  renderPlanner({ seed });
  pickDate(localDate());
  await waitFor(() => expect(labels()).toEqual([expect.stringMatching(/^Day 1.*6 places$/), expect.stringMatching(/^Day 2.*2 places$/)]));
});

it('a database without days skips "a day, or a few?"', async () => {
  mocks.days.mockResolvedValue(false);
  renderPlanner();
  expect(await screen.findByLabelText('Pick a date')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^A few days/ })).toBeNull();
  pickDate(localDate());
  expect(screen.queryByRole('button', { name: 'Add a day' })).toBeNull();
});

it("Search on Maps saves Google's full address for a place (regression, 22 Dec: Wentworth Park had none)", async () => {
  mocks.suggest.mockResolvedValue([{ text: 'Wentworth Park, Glebe NSW, Australia', main: 'Wentworth Park', secondary: 'Glebe NSW, Australia', place_id: 'ChIJwentworth' }]);
  let answer: (p: unknown) => void = () => {};
  mocks.picked.mockReturnValue(new Promise((done) => { answer = done; }));
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'Search on Maps');
  await user.type(screen.getByLabelText(maps), 'Wentworth park');
  await user.click(await screen.findByRole('checkbox', { name: /^Wentworth Park Wentworth Park, Glebe/ }));
  // One lookup for the pause, not one a letter; the full address only for a place that is added.
  expect(mocks.suggest).toHaveBeenCalledOnce();
  expect(mocks.picked).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Add 1 place' }));
  expect(names()).toEqual(['Wentworth Park']);
  answer({ address: 'Wentworth Park Rd, Glebe NSW 2037', name: 'Wentworth Park', lat: -33.87, lon: 151.19 });
  expect(await itinerary().findByText(/· Glebe$/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Directions' })).toHaveAttribute('href', expect.stringContaining('Wentworth+Park+Rd'));
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent().stops[0]).toMatchObject({ name: 'Wentworth Park', address: 'Wentworth Park Rd, Glebe NSW 2037', lat: -33.87, lon: 151.19 });
  expect(sent().isPublic).toBe(false);
});

it("MD's Settings tracker 26: new plans start private when chosen, and Ask me asks", async () => {
  const { unmount } = renderPlanner({ startPrivacy: 'private' }); const user = userEvent.setup();
  await begin(user, 'My saved places');
  await add(user, 'Cafe One');
  await user.click(await screen.findByRole('button', { name: 'Continue' }));
  expect(screen.getByRole('switch', { name: /Private event/ })).toBeChecked();
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent().isPublic).toBe(false);
  unmount(); mocks.confirm.mockClear(); done.mockReset(); localStorage.clear();

  renderPlanner({ startPrivacy: 'ask' });
  await begin(user, 'My saved places');
  await add(user, 'Cafe One');
  await user.click(await screen.findByRole('button', { name: 'Continue' }));
  expect(screen.queryByRole('switch', { name: /Private event/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  expect(mocks.confirm).not.toHaveBeenCalled();
  await user.click(within(screen.getByRole('dialog', { name: 'Public or private?' })).getByRole('button', { name: /^Public/ }));
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent().isPublic).toBe(true);
});

it('an open event is shown to mates once it is made, and says when it could not be (founder, 26 Dec)', async () => {
  const { unmount } = renderPlanner({ forMates: true }); const user = userEvent.setup();
  await begin(user, 'My saved places'); await add(user, 'Cafe One');
  await user.click(await screen.findByRole('button', { name: 'Continue' }));
  expect(await screen.findByText('Your friends see this plan in Discover and can ask to join.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  await waitFor(() => expect(done).toHaveBeenCalledWith('new-plan'));
  expect(sent().isPublic).toBe(true);
  expect(mocks.update).toHaveBeenCalledWith('new-plan', { show_to_friends: true, open_to_friends: true });
  unmount(); mocks.update.mockRejectedValue(new Error('offline')); done.mockReset();
  renderPlanner({ forMates: true }); await begin(user, 'My saved places'); await add(user, 'Cafe One'); await create(user);
  await waitFor(() => expect(done).toHaveBeenCalledWith('new-plan', true));
});

it('an open event with a typed-in address starts private, and mates are not shown it', async () => {
  renderPlanner({ forMates: true }); const user = userEvent.setup();
  await begin(user, 'Search on Maps');
  await user.type(screen.getByLabelText(maps), '1 Home St, Newtown'); await user.click(await place('1 Home St, Newtown'));
  await user.click(screen.getByRole('button', { name: 'Add 1 place' })); await user.click(screen.getByRole('button', { name: 'Continue' }));
  expect(await screen.findByText('Private, so your friends will not see this plan in Discover.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  await waitFor(() => expect(done).toHaveBeenCalledWith('new-plan'));
  expect(sent().isPublic).toBe(false); expect(mocks.update).not.toHaveBeenCalled();
});

it("MD's Settings tracker 26: an open event answered Private is not shown to friends", async () => {
  renderPlanner({ forMates: true, startPrivacy: 'ask' }); const user = userEvent.setup();
  await begin(user, 'My saved places'); await add(user, 'Cafe One');
  await user.click(await screen.findByRole('button', { name: 'Continue' }));
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  await user.click(within(screen.getByRole('dialog', { name: 'Public or private?' })).getByRole('button', { name: /^Private/ }));
  await waitFor(() => expect(done).toHaveBeenCalledWith('new-plan'));
  expect(sent().isPublic).toBe(false); expect(mocks.update).not.toHaveBeenCalled();
});

// Founder, 29 Dec 2026: Create plan opens with the places the phone already has.
it('shows the saved places kept on the phone before the fresh list arrives, even with no signal', async () => {
  setCacheOwner('qa'); writeCached('venues', saves); mocks.saved.mockRejectedValue(new Error('offline'));
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  expect(await place('Food One')).toBeInTheDocument();
  expect(screen.queryByText(/could not be loaded/)).toBeNull();
});

it('editing a plan still waits for the fresh plan', async () => {
  setCacheOwner('qa'); writeCached('venues', saves); mocks.plan.mockReturnValue(new Promise(() => {}));
  renderPlanner({ editPlanId: 'plan-1' });
  expect(await screen.findByText('Loading your plan…')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save stops' })).toBeDisabled();
});

/** jsdom has no layout: rows are 68px high, one under the other. */
const laidOut = () => {
  const top = vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) { return this.tagName === 'LI' ? [...this.parentElement!.children].indexOf(this) * 68 : 0; });
  const high = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(68);
  return () => { top.mockRestore(); high.mockRestore(); };
};
const at = (y: number) => ({ clientX: 100, clientY: y, button: 0 });

it('a held stop can be dragged to another place, and undone (regression, 29 Dec: dragging was gone)', async () => {
  const restore = laidOut();
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  await add(user, 'Cafe One', 'Food Two', 'Sweet One');
  const row = itinerary().getAllByRole('listitem')[0];
  // A finger that moves first is scrolling: nothing moves.
  fireEvent.pointerDown(row, at(300)); fireEvent.pointerMove(window, at(400)); fireEvent.pointerUp(window, at(400));
  expect(names()).toEqual(['Cafe One', 'Food Two', 'Sweet One']);
  fireEvent.pointerDown(row, at(300));
  await act(async () => { await new Promise((r) => setTimeout(r, 450)); });
  fireEvent.pointerMove(window, at(380)); fireEvent.pointerUp(window, at(380));
  expect(names()).toEqual(['Food Two', 'Cafe One', 'Sweet One']);
  expect(screen.getByText('Cafe One is number 2')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  expect(names()).toEqual(['Cafe One', 'Food Two', 'Sweet One']);
  restore();
});

it('hold and let go opens the same window as a tap', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  await add(user, 'Cafe One', 'Food Two');
  const row = itinerary().getAllByRole('listitem')[0];
  fireEvent.pointerDown(row, at(300));
  await act(async () => { await new Promise((r) => setTimeout(r, 450)); });
  fireEvent.pointerUp(window, at(300));
  const win = within(await screen.findByRole('dialog'));
  expect(win.getByLabelText('Time for Cafe One')).toBeInTheDocument();
  expect(win.getByRole('button', { name: 'Remove' })).toBeInTheDocument();
  // The order is on the card, not here (founder, 29 Dec).
  expect(win.queryByRole('button', { name: /^Move/ })).toBeNull();
});

it('the dots drag straight away, with no hold, and work with the arrow keys', async () => {
  const restore = laidOut();
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  await add(user, 'Cafe One', 'Food Two', 'Sweet One');
  const dots = itinerary().getByRole('button', { name: 'Move Cafe One, number 1 of 3' });
  fireEvent.pointerDown(dots, { ...at(300), pointerType: 'touch' }); fireEvent.pointerMove(window, at(380)); fireEvent.pointerUp(window, at(380));
  expect(names()).toEqual(['Food Two', 'Cafe One', 'Sweet One']);
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.keyDown(itinerary().getByRole('button', { name: 'Move Cafe One, number 2 of 3' }), { key: 'ArrowDown' });
  expect(names()).toEqual(['Food Two', 'Sweet One', 'Cafe One']);
  restore();
});

it('swiping a stop left shows Remove, which can be undone; a short swipe or a tap closes it (founder, 29 Dec)', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places');
  await add(user, 'Cafe One', 'Food Two');
  const swipe = (name: string, by: number) => {
    const el = itinerary().getByRole('button', { name: new RegExp(`^${name}`) }), to = (x: number) => ({ clientX: 300 + x, clientY: 300, button: 0 });
    fireEvent.pointerDown(el, to(0)); fireEvent.pointerMove(el, to(by / 2)); fireEvent.pointerMove(el, to(by)); fireEvent.pointerUp(el, to(by)); fireEvent.click(el);
  };
  const removes = () => itinerary().queryAllByRole('button', { name: /^Remove/ });
  swipe('Cafe One', -30); expect(removes()).toHaveLength(0);
  swipe('Cafe One', -90); expect(removes()).toHaveLength(1);
  // One at a time.
  swipe('Food Two', -90); expect(removes().map((b) => b.getAttribute('aria-label'))).toEqual(['Remove Food Two']);
  await user.click(itinerary().getByRole('button', { name: /^Food Two/ }));
  expect(removes()).toHaveLength(0); expect(screen.queryByRole('dialog')).toBeNull();
  swipe('Cafe One', -90); await user.click(removes()[0]);
  expect(names()).toEqual(['Food Two']);
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  expect(names()).toEqual(['Cafe One', 'Food Two']); expect(removes()).toHaveLength(0);
});

it('somewhere to meet first is optional, comes before the first place, and is when the plan starts (founder, 30 Dec 2026)', async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places', '2099-12-11'); await add(user, 'Food One');
  await setTime(user, 'Food One', '18:00');
  await user.click(screen.getByRole('button', { name: 'Meet somewhere first?' }));
  const ask = within(screen.getByRole('dialog', { name: 'Meet first' }));
  await user.click(ask.getByRole('button', { name: 'Save' })); expect(ask.getByRole('alert')).toHaveTextContent('Add where to meet.');
  await user.type(ask.getByLabelText('Where'), 'Town Hall steps');
  fireEvent.change(ask.getByLabelText(/^Time/), { target: { value: '19:00' } });
  await user.click(ask.getByRole('button', { name: 'Save' })); expect(ask.getByRole('alert')).toHaveTextContent('Food One is at 6:00 PM. Meet before then.');
  fireEvent.change(ask.getByLabelText(/^Time/), { target: { value: '17:30' } });
  await user.click(ask.getByRole('button', { name: 'Save' }));
  expect(screen.getByRole('button', { name: /^Town Hall steps.*5:30 PM/ })).toBeInTheDocument();
  await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ location: 'Town Hall steps', startTime: '17:30', endTime: '' });
});

it("without it, a plan starts at its first place's time; with no times it is all day", async () => {
  renderPlanner(); const user = userEvent.setup();
  await begin(user, 'My saved places', '2099-12-11'); await add(user, 'Food One');
  await setTime(user, 'Food One', '18:00'); await create(user);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(sent()).toMatchObject({ startTime: '18:00', endTime: '' });
});
