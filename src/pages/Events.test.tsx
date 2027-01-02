import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { EventsPage } from './Events';
import { resetCacheForTests } from '../lib/cache';
import { keepDraft, readDrafts, type KeptDraft } from '../lib/planDrafts';
import { emptyDetails, emptyDraft, localDate } from '../lib/planner';

const api = vi.hoisted(() => ({
  fetchAllPlans: vi.fn(), fetchCanceledPlans: vi.fn(), fetchRsvps: vi.fn(), fetchStops: vi.fn(),
  markPlanCanceled: vi.fn(), getGuestName: vi.fn(() => ''), fetchConfirmedPlanIds: vi.fn(),
  fetchPlansByIds: vi.fn(), fetchInvitedPlanIds: vi.fn(), fetchSavedPlanIds: vi.fn(async (): Promise<string[]> => []), fetchAllTrips: vi.fn(), fetchTripDays: vi.fn(),
  fetchStopCounts: vi.fn(), fetchFirstStopTimes: vi.fn(), sortStops: vi.fn((stops) => stops), fetchRsvpsForPlans: vi.fn(),
  fetchMyMemories: vi.fn(), fetchAlbumFacts: vi.fn(), ACTIVITY_PAGE: 30,
  fetchEventColors: vi.fn(), saveEventColor: vi.fn(), fetchStopsForPlans: vi.fn(),
  supabase: { auth: { getSession: vi.fn() }, rpc: vi.fn(), from: vi.fn(() => ({ select: async () => ({ data: [], error: null }) })) },
}));
vi.mock('../lib/supabase', () => api);
vi.mock('../lib/postPhotos', () => ({ isVideo: () => false, postPhotoLinks: async (names: string[]) => names.map((n) => `https://x.example/${n}`) }));
vi.mock('../components/EventCalendar', () => ({ EventCalendar: ({ marks, onSelect }: { marks: { dates: string[]; token: string }[]; onSelect: (d: string | null) => void }) => <><p>dots: {marks.flatMap((m) => m.dates).join(' ')}</p><p>colours: {marks.map((m) => m.token).join(' ')}</p>{['2099-12-19', '2099-10-17', '2020-01-01'].map((d) => <button key={d} onClick={() => onSelect(d)}>{d}</button>)}</> }));

/** The list under the next five, which are in both. */
const later = async () => within(await screen.findByRole('region', { name: 'Later' }));
const plan = (id: string, title: string) => ({ id, title, date: '2099-10-17', canceled: false, owner_id: 'me' });

let answers: { plan_id: string; status: string }[] = [], birthdays: unknown[] = [];
beforeEach(() => {
  vi.clearAllMocks();
  resetCacheForTests();
  localStorage.clear();
  api.supabase.auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'me' } } } });
  api.supabase.rpc.mockImplementation(async (name: string) => ({ data: name === 'my_plan_answers' ? answers : birthdays, error: null }));
  answers = [{ plan_id: 'g1', status: 'in' }]; birthdays = [];
  api.fetchAllPlans.mockResolvedValue([plan('h1', 'Hosted dinner'), plan('h2', 'Hosted drinks')]);
  api.fetchCanceledPlans.mockResolvedValue([]);
  api.fetchInvitedPlanIds.mockResolvedValue(['g1']);
  api.fetchPlansByIds.mockImplementation(async (ids: string[]) => ids.map((id) => ({ ...plan(id, 'Invited lunch'), owner_id: 'friend' })));
  api.fetchAllTrips.mockResolvedValue([]);
  api.fetchFirstStopTimes.mockResolvedValue(new Map([['h1', '12:30']]));
  api.fetchRsvpsForPlans.mockResolvedValue(new Map([['h1', [{ status: 'in', name: 'Robert' }, { status: 'pending', name: 'Jacky' }]]]));
  api.fetchStops.mockResolvedValue([{ time: '18:00' }]);
  api.fetchRsvps.mockResolvedValue([{ status: 'in', name: 'Mia' }]);
  api.fetchMyMemories.mockResolvedValue([]); api.fetchAlbumFacts.mockResolvedValue([]);
  api.fetchEventColors.mockResolvedValue({});
  api.saveEventColor.mockResolvedValue(undefined);
  api.fetchStopsForPlans.mockResolvedValue(new Map());
});

it('gets every event’s counts in one go, reading only hidden invited events one by one (founder, 8 Dec)', async () => {
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await screen.findByText('Hosted dinner');
  expect(api.fetchFirstStopTimes).toHaveBeenCalledTimes(1);
  expect(api.fetchFirstStopTimes).toHaveBeenCalledWith(['h1', 'h2', 'g1']);
  expect(api.fetchRsvpsForPlans).toHaveBeenCalledTimes(1);
  // A hosted event with no rows has none; only the invited one is looked up on its own.
  expect(api.fetchStops).toHaveBeenCalledTimes(1);
  expect(api.fetchStops).toHaveBeenCalledWith('g1');
  expect(api.fetchRsvps).toHaveBeenCalledWith('g1');
});

it('private events show a blue lock and public ones a blue globe (founder, 8 and 10 Dec)', async () => {
  api.fetchAllPlans.mockResolvedValue([{ ...plan('h1', 'Secret dinner'), guests_can_invite: false }, plan('h2', 'Open drinks')]);
  api.fetchInvitedPlanIds.mockResolvedValue([]);
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await screen.findByText('Secret dinner');
  expect(screen.getAllByRole('img', { name: 'Private event' })).toHaveLength(1);
  expect(screen.getAllByRole('img', { name: 'Public event' })).toHaveLength(1);
  expect(screen.getByRole('img', { name: 'Public event' })).toHaveClass('text-info');
});

it('the lock sits after the event name, and long names are cut short (founder, 9 Dec)', async () => {
  // The soonest is a photo tile now; this is one further down.
  api.fetchAllPlans.mockResolvedValue([plan('h0', 'Sooner'), { ...plan('h1', 'Secret dinner'), date: '2099-10-18', guests_can_invite: false }]);
  api.fetchInvitedPlanIds.mockResolvedValue([]);
  render(<EventsPage onOpenPlan={vi.fn()} />);
  const name = (await later()).getByText('Secret dinner');
  expect(name).toHaveClass('truncate', 'min-w-0');
  expect(name.compareDocumentPosition((await later()).getByRole('img', { name: 'Private event' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('every event wears the Home card: only the soonest says Next up, with time, meet-up and photo (founder, 10 Dec)', async () => {
  const cover = 'https://x.supabase.co/storage/v1/object/public/event-photos/a/b.jpg';
  api.fetchAllPlans.mockResolvedValue([
    { ...plan('h1', 'Out with Pho Vien'), location: 'Rob house' },
    { ...plan('h2', 'Later drinks'), date: '2099-10-20', cover_url: cover },
  ]);
  // Comes from another list, but is sooner than both.
  api.fetchPlansByIds.mockImplementation(async (ids: string[]) => ids.map((id) => ({ ...plan(id, 'Invited lunch'), date: '2099-10-01', owner_id: 'friend' })));
  render(<EventsPage onOpenPlan={vi.fn()} />);
  const list = await later(), card = (name: string) => list.getByText(name).closest('button')!;
  expect(screen.getAllByText(/Next up/)).toHaveLength(1);
  expect(screen.getByText('Invited lunch').closest('button')).toHaveTextContent('Next up');
  expect(card('Out with Pho Vien')).toHaveTextContent('12:30 PM · Rob house');
  expect(card('Out with Pho Vien')).toHaveTextContent('1 going');
  // Without a photo, the quokka (founder, 23 Dec), not a knife and fork.
  expect(card('Out with Pho Vien').querySelector('img')).toHaveAttribute('src', '/brand/quokka/wave.webp');
  expect(card('Later drinks').querySelector('img')).toHaveAttribute('src', cover);
});

it('opens a copy kept on the phone before this layout existed', async () => {
  localStorage.setItem('unsaved-cache:v1:events:upcoming', JSON.stringify([{ ...plan('h1', 'Old copy'), stopCount: 2, confirmedCount: 1, rsvpTotal: 1, isGuest: false }]));
  api.fetchAllPlans.mockRejectedValue(new Error('offline'));
  render(<EventsPage onOpenPlan={vi.fn()} />);
  expect(await screen.findByText('Old copy')).toBeInTheDocument();
});

it('canceled events are folded away until tapped (founder, 10 Dec)', async () => {
  api.fetchCanceledPlans.mockResolvedValue([{ ...plan('c1', 'Called off'), date: localDate(), canceled: true }]);
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await screen.findByText('Hosted dinner');
  expect(within(screen.getByRole('region', { name: 'Later' })).getByText('Hosted drinks')).toBeInTheDocument();
  expect(screen.queryByText('Called off')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: /^Cancelled \(1\)/ }));
  expect(screen.getByText('Called off')).toBeInTheDocument();
  // Only upcoming hosted events can be canceled: on a past one it did nothing.
  await userEvent.click(screen.getByRole('button', { name: 'Options for Called off' }));
  expect(screen.queryByRole('button', { name: 'Cancel event' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  await userEvent.click(screen.getByRole('button', { name: 'Options for Hosted dinner' }));
  await userEvent.click(screen.getByRole('button', { name: 'Cancel event' }));
  expect(screen.getByRole('heading', { name: 'Cancel this event?' })).toBeInTheDocument();
});

it('with nothing planned there is one way to start, and no New button beside the month (founder, 27 Dec)', async () => {
  api.fetchAllPlans.mockResolvedValue([]); api.fetchInvitedPlanIds.mockResolvedValue([]); api.fetchPlansByIds.mockResolvedValue([]);
  const onPlan = vi.fn();
  render(<EventsPage onOpenPlan={vi.fn()} onPlan={onPlan} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Create plan' }));
  expect(onPlan).toHaveBeenCalledWith();
  expect(screen.queryByRole('button', { name: 'New' })).toBeNull();
});

it('the circle is the only button that starts a plan, and has words only while there is nothing yet (founder, 2 Jan 2027)', async () => {
  const onPlan = vi.fn(), user = userEvent.setup();
  const { unmount } = render(<EventsPage onOpenPlan={vi.fn()} onPlan={onPlan} />);
  await user.click(await screen.findByRole('button', { name: '2099-12-19' }));
  const circle = screen.getByRole('button', { name: 'Create plan' });
  expect(circle).toHaveTextContent('');
  await user.click(screen.getByRole('button', { name: 'Clear day' }));
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  expect(onPlan).toHaveBeenLastCalledWith();
  unmount();
  api.fetchAllPlans.mockResolvedValue([]); api.fetchInvitedPlanIds.mockResolvedValue([]); api.fetchPlansByIds.mockResolvedValue([]);
  render(<EventsPage onOpenPlan={vi.fn()} onPlan={onPlan} />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Create plan' })).toHaveTextContent('Create plan'));
});

it('a plan started with a calendar day selected gets that day, unless it has passed (regression: the day was dropped)', async () => {
  const onPlan = vi.fn(); const user = userEvent.setup();
  render(<EventsPage onOpenPlan={vi.fn()} onPlan={onPlan} />);
  await user.click(await screen.findByRole('button', { name: '2099-12-19' }));
  await user.click(screen.getByRole('button', { name: 'Create plan' }));
  expect(onPlan).toHaveBeenLastCalledWith('2099-12-19');
  await user.click(screen.getByRole('button', { name: '2020-01-01' }));
  expect(screen.queryByRole('button', { name: 'Create plan' })).toBeNull();
});

it('an event with no time says All day, not 12:00 AM (founder, 10 Dec)', async () => {
  api.fetchAllPlans.mockResolvedValue([{ ...plan('h1', 'Beach day'), end_time: '23:59:00', location: 'Bondi' }]);
  api.fetchFirstStopTimes.mockResolvedValue(new Map([['h1', '00:00:00']]));
  render(<EventsPage onOpenPlan={vi.fn()} />);
  expect((await screen.findByText('Beach day')).closest('button')).toHaveTextContent('All day · Bondi');
  expect(screen.queryByText(/12:00 AM/)).toBeNull();
});

it('an event with no date yet has its own group at the top, no calendar dot, and is never next up (founder, 17 Dec)', async () => {
  api.fetchAllPlans.mockResolvedValue([plan('h1', 'Hosted dinner'), { ...plan('h2', 'Some day trip'), date: '2099-12-31', end_time: '23:59:00' }]);
  api.fetchInvitedPlanIds.mockResolvedValue([]);
  api.fetchFirstStopTimes.mockResolvedValue(new Map([['h1', '12:30'], ['h2', '00:00:00']]));
  render(<EventsPage onOpenPlan={vi.fn()} />);
  const group = within(await screen.findByRole('region', { name: 'Date to be decided' }));
  expect(group.getByText('Some day trip').closest('button')).not.toHaveTextContent(/2099|Next up|All day/);
  expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label')).slice(0, 2)).toEqual(['Next up', 'Date to be decided']);
  expect(screen.getByText('dots: 2099-10-17')).toBeInTheDocument();
  expect(screen.getByText('Hosted dinner').closest('button')).toHaveTextContent('Next up');
});

it('one canceled before a date was decided leaves the list 30 days after it was made', async () => {
  const made = (id: string, title: string, days: number) => ({ ...plan(id, title), date: '2099-12-31', canceled: true, created_at: new Date(Date.now() - days * 86400000).toISOString() });
  api.fetchCanceledPlans.mockResolvedValue([made('c1', 'Old idea', 40), made('c2', 'New idea', 2)]);
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await userEvent.click(await screen.findByRole('button', { name: /^Cancelled \(1\)/ }));
  expect(screen.getByText('New idea')).toBeInTheDocument();
  expect(screen.queryByText('Old idea')).toBeNull();
});

it('a chosen day’s events take the big tile, and the next plans go back to the list (founder, 27 Dec)', async () => {
  api.fetchAllPlans.mockResolvedValue([plan('h1', 'Hosted dinner'), { ...plan('h2', 'Snow trip'), date: '2099-12-18', end_date: '2099-12-21' }]);
  api.fetchInvitedPlanIds.mockResolvedValue([]);
  const user = userEvent.setup();
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await later();
  expect(screen.queryByRole('region', { name: 'Events on the chosen day' })).toBeNull();
  await user.click(screen.getByRole('button', { name: '2099-12-19' }));
  const chosen = screen.getByRole('region', { name: 'Events on the chosen day' });
  expect(within(chosen).getByText('Snow trip')).toBeInTheDocument();
  expect(screen.getAllByText('Snow trip')).toHaveLength(1);
  expect(screen.queryByRole('region', { name: 'Next up' })).toBeNull();
  expect((await later()).getByText('Hosted dinner')).toBeInTheDocument();
  // Chosen again, it goes back to its place.
  await user.click(screen.getByRole('button', { name: 'Clear day' }));
  expect(screen.queryByRole('region', { name: 'Events on the chosen day' })).toBeNull();
  expect((await later()).getByText('Snow trip')).toBeInTheDocument();
});

it('a day with nothing offers to start one, above the next plans (founder, 27 Dec)', async () => {
  api.fetchAllPlans.mockResolvedValue([{ ...plan('h1', 'Same month'), date: '2099-12-05' }, plan('h2', 'Other month'), { ...plan('h3', 'Some day'), date: '2099-12-31' }]);
  api.fetchInvitedPlanIds.mockResolvedValue([]);
  const user = userEvent.setup();
  render(<EventsPage onOpenPlan={vi.fn()} onPlan={vi.fn()} />);
  await later();
  await user.click(screen.getByRole('button', { name: '2099-12-19' }));
  expect(screen.getByText('Nothing planned yet.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Create plan' })).toBeInTheDocument();
  const next = within(screen.getByRole('region', { name: 'Next up' }));
  expect(next.getByText('Other month')).toBeInTheDocument(); expect(next.getByText('Same month')).toBeInTheDocument();
  expect(next.queryByText('Some day')).toBeNull();
  // A day that has passed can't be planned.
  await user.click(screen.getByRole('button', { name: '2020-01-01' }));
  expect(screen.getByText('This day has passed. Plans start from today.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Create plan' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Clear day' }));
  expect(screen.getByText('Other month')).toBeInTheDocument();
});

it('a day that has been offers photos in place of a plan (founder, 30 Dec 2026)', async () => {
  const onPhotos = vi.fn(), user = userEvent.setup();
  api.fetchAllPlans.mockResolvedValue([plan('h1', 'Later')]);
  render(<EventsPage onOpenPlan={vi.fn()} onPlan={vi.fn()} onPhotos={onPhotos} />);
  await later();
  await user.click(screen.getByRole('button', { name: '2020-01-01' }));
  await user.click(await screen.findByRole('button', { name: 'Add photos' }));
  expect(onPhotos).toHaveBeenCalled(); expect(screen.queryByRole('button', { name: 'Create plan' })).toBeNull();
});

it('colours events by what they are, and filters by colour (founder, 23 Dec)', async () => {
  api.fetchAllPlans.mockResolvedValue([plan('h1', 'Hosted dinner'), { ...plan('h2', 'Snow trip'), date: '2099-12-18', end_date: '2099-12-21' }]);
  const user = userEvent.setup();
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await screen.findByText('Hosted dinner');
  expect(screen.getByText(/^colours:/)).toHaveTextContent('colours: --primary --ai --info');
  const filters = within(screen.getByRole('group', { name: 'Show events by colour' }));
  expect(filters.getAllByRole('button').map((b) => b.textContent)).toEqual(['All', 'Hosting', 'Invited', 'Trips']);
  await user.click(filters.getByRole('button', { name: 'Trips' }));
  expect(screen.getByText('Snow trip')).toBeInTheDocument();
  expect(screen.queryByText('Hosted dinner')).toBeNull();
  // Hidden is not the same as nothing planned.
  await user.click(screen.getByRole('button', { name: '2099-10-17' }));
  expect(screen.getByText(/another colour/)).toBeInTheDocument();
});

it('a colour the person picks is saved, and put back if saving fails', async () => {
  api.fetchInvitedPlanIds.mockResolvedValue([]);
  const user = userEvent.setup();
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await screen.findByText('Hosted dinner');
  const pick = async (name: string) => {
    await user.click(screen.getByRole('button', { name: 'Options for Hosted dinner' }));
    await user.click(screen.getByRole('button', { name: 'Change colour' }));
    await user.click(screen.getByRole('button', { name }));
  };
  await pick('Pink');
  expect(api.saveEventColor).toHaveBeenLastCalledWith('h1', 'pink');
  expect(screen.getByRole('button', { name: 'Pink' })).toBeInTheDocument();
  api.saveEventColor.mockRejectedValueOnce(new Error('offline'));
  await pick('Green');
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save the colour");
  expect(screen.getByRole('button', { name: 'Pink' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Green' })).toBeNull();
  await pick('Automatic');
  expect(api.saveEventColor).toHaveBeenLastCalledWith('h1', null);
  expect(screen.queryByRole('button', { name: 'Pink' })).toBeNull();
});

it('a guest cannot share or cancel a private event from the menu, and one with no date cannot go to a calendar', async () => {
  api.fetchAllPlans.mockResolvedValue([{ ...plan('h1', 'Some day'), date: '2099-12-31' }]);
  api.fetchPlansByIds.mockImplementation(async (ids: string[]) => ids.map((id) => ({ ...plan(id, 'Secret lunch'), owner_id: 'friend', guests_can_invite: false })));
  const user = userEvent.setup();
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await user.click(await screen.findByRole('button', { name: 'Options for Secret lunch' }));
  expect(screen.getByRole('button', { name: /^Share/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Add to calendar' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'Cancel event' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await user.click(screen.getByRole('button', { name: 'Options for Some day' }));
  expect(screen.getByRole('button', { name: /^Add to calendar/ })).toBeDisabled();
});

it('adds every event with a date to one calendar file', async () => {
  api.fetchAllPlans.mockResolvedValue([plan('h1', 'Hosted dinner'), { ...plan('h2', 'Some day'), date: '2099-12-31' }]);
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Add all events to my calendar' }));
  await waitFor(() => expect(screen.getByText('2 upcoming events with a date.')).toBeInTheDocument());
  expect(api.fetchStopsForPlans).toHaveBeenCalledWith(['h1', 'g1']);
});

it('been and done: past plans and albums without one, newest first, with a photo on their days (founder, 26 Dec)', async () => {
  const ago = (n: number) => localDate(new Date(Date.now() - n * 86400000)), user = userEvent.setup(), onAlbum = vi.fn(), onOpenPlan = vi.fn();
  api.fetchAllPlans.mockResolvedValue([plan('h1', 'Hosted dinner'), { ...plan('old', 'Old picnic'), date: ago(9) }, ...['a', 'b', 'c'].map((id, i) => ({ ...plan(id, `Long ago ${id}`), date: ago(20 + i) }))]);
  api.fetchInvitedPlanIds.mockResolvedValue([]);
  const album = (item_id: string, title: string) => ({ item_id, title, name: title, happened_at: new Date().toISOString(), album: [{ id: `${item_id}1`, photo: `me/${item_id}.jpg` }], stops: [], people: [] });
  api.fetchMyMemories.mockResolvedValue([album('m1', 'Picnic photos'), album('m2', 'Beach walk')]);
  api.fetchAlbumFacts.mockResolvedValue([{ post_id: 'm1', day: `${ago(9)}T02:00:00`, plan_id: 'old' }, { post_id: 'm2', day: `${ago(3)}T02:00:00`, plan_id: null }]);
  render(<EventsPage onOpenPlan={onOpenPlan} onAlbum={onAlbum} />);
  const done = within(await screen.findByRole('region', { name: 'Been and done' }));
  await done.findByRole('button', { name: /^Open Beach walk/ });
  // The plan's album is on the plan, not beside it.
  expect(done.queryByText('Picnic photos')).toBeNull();
  expect(done.getAllByRole('button', { name: /^Open / }).map((b) => b.getAttribute('aria-label')!.split(',')[0])).toEqual(['Open Beach walk', 'Open Old picnic', 'Open Long ago a', 'Open Long ago b']);
  await user.click(done.getByRole('button', { name: 'Show all 5' }));
  expect(done.getByRole('button', { name: /^Open Long ago c/ })).toBeInTheDocument();
  await user.click(done.getByRole('button', { name: /^Open Beach walk/ })); expect(onAlbum).toHaveBeenCalledWith('m2');
  await user.click(done.getByRole('button', { name: /^Open Old picnic/ })); expect(onOpenPlan).toHaveBeenCalledWith('old');
});

it('the next five plans are swiped at the top, and all but the first are in the list too (founder, 27 Dec)', async () => {
  const days = ['02', '03', '04', '05', '06', '07'];
  api.fetchAllPlans.mockResolvedValue([...days.map((d) => ({ ...plan(`p${d}`, `Plan ${d}`), date: `2099-10-${d}` })), { ...plan('u', 'Some day'), date: '2099-12-31' }]);
  api.fetchInvitedPlanIds.mockResolvedValue([]);
  const onOpen = vi.fn(), user = userEvent.setup();
  render(<EventsPage onOpenPlan={onOpen} />);
  const top = within(await screen.findByRole('group', { name: 'Your next plans' }));
  expect(top.getByText('1 of 5')).toBeInTheDocument();
  expect(top.getAllByText(/^Plan 0/).map((el) => el.textContent)).toEqual(['Plan 02', 'Plan 03', 'Plan 04', 'Plan 05', 'Plan 06']);
  expect(top.getAllByText(/^Next up/)).toHaveLength(1);
  await user.click(top.getByRole('button', { name: 'Next plan' }));
  await user.click(top.getByRole('button', { name: /^Plan 03/ }));
  expect(onOpen).toHaveBeenCalledWith('p03');
  // Only the first is left out of the list.
  expect(screen.getAllByText('Plan 02')).toHaveLength(1);
  for (const d of days.slice(1)) expect(screen.getAllByText(`Plan ${d}`).filter((el) => !el.closest('[aria-label="Your next plans"]'))).toHaveLength(1);
});

it('two events on one day are swiped in the big tile, with their times, and every one of them is there (founder, 27 Dec)', async () => {
  api.fetchAllPlans.mockResolvedValue([plan('h0', 'Sooner'), ...['1', '2', '3', '4', '5', '6'].map((n) => ({ ...plan(`d${n}`, `Day plan ${n}`), date: '2099-12-19' }))]);
  api.fetchInvitedPlanIds.mockResolvedValue([]); api.fetchFirstStopTimes.mockResolvedValue(new Map([['d1', '12:30']]));
  const user = userEvent.setup();
  render(<EventsPage onOpenPlan={vi.fn()} onPlan={vi.fn()} />);
  await later();
  await user.click(screen.getByRole('button', { name: '2099-12-19' }));
  const tile = within(screen.getByRole('group', { name: 'Events on this day' }));
  expect(tile.getByText('1 of 6')).toBeInTheDocument();
  expect(tile.getByText('12:30 PM')).toBeInTheDocument();
  expect(tile.queryByText('Sooner')).toBeNull();
  expect(screen.getByRole('button', { name: 'Create plan' })).toBeInTheDocument();
});

it('an invitation without an answer says so, and one I said no to leaves the calendar but can be found (founder, 28 Dec 2026)', async () => {
  api.fetchAllPlans.mockResolvedValue([]); answers = [];
  const { unmount } = render(<EventsPage onOpenPlan={vi.fn()} />);
  expect(await screen.findByRole('button', { name: /Invited lunch, waiting for your answer/ })).toBeInTheDocument();
  expect(screen.getByText('dots: 2099-10-17')).toBeInTheDocument();
  unmount(); resetCacheForTests(); localStorage.clear();
  answers = [{ plan_id: 'g1', status: 'declined' }];
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await userEvent.click(await screen.findByRole('button', { name: /Not going \(1\)/ }));
  expect(screen.getByText('Invited lunch')).toBeInTheDocument();
  expect(screen.getByText('dots:')).toBeInTheDocument();
});

it('adding a birthday starts with the day chosen on the calendar, without a year (founder, 28 Dec 2026)', async () => {
  const user = userEvent.setup();
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await screen.findByRole('region', { name: 'Birthdays' });
  // A day with nothing on it: straight to the form.
  await user.click(screen.getByRole('button', { name: '2099-12-19' }));
  await user.click(screen.getByRole('button', { name: 'Add a birthday' }));
  const filled = () => [screen.getByLabelText('Day'), screen.getByLabelText('Month'), screen.getByLabelText('Year')].map((f) => (f as HTMLInputElement).value);
  expect(filled()).toEqual(['19', '12', '']);
  await user.click(screen.getByRole('button', { name: 'Close' }));
  // And through the list of birthdays.
  await user.click(within(screen.getByRole('region', { name: 'Birthdays' })).getByRole('button', { name: 'Add' }));
  await user.click(await screen.findByRole('button', { name: 'Add a birthday' }));
  expect(filled()).toEqual(['19', '12', '']);
});

it('a birthday opens its own window, not an event, and can start a plan on the day', async () => {
  birthdays = [{ id: 'b1', friend_id: null, name: 'Mia', day: 17, month: 10, year: null, note: '', remind: ['week'] }];
  const onPlan = vi.fn(), user = userEvent.setup();
  render(<EventsPage onOpenPlan={vi.fn()} onPlan={onPlan} />);
  await user.click(within(await screen.findByRole('region', { name: 'Birthdays' })).getByRole('button', { name: /Mia/ }));
  expect(await screen.findByRole('dialog', { name: "Mia's birthday" })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Plan something' }));
  expect(onPlan).toHaveBeenCalledWith(expect.stringMatching(/-10-17$/));
});

const draft = (draftId: string, name: string, date = ''): KeptDraft => ({ ...emptyDraft(), draftId, details: { ...emptyDetails(), name, date }, flow: { span: true, when: true } });
it('an unfinished plan shows on the date picked for it, and opens to be finished (founder, 30 Dec 2026)', async () => {
  keepDraft('me', draft('a', 'Half a night out', '2099-12-19')); keepDraft('me', draft('b', 'Some day')); keepDraft('someone-else', draft('c', 'Not mine', '2099-12-19'));
  const user = userEvent.setup(), onDraft = vi.fn();
  render(<EventsPage owner="me" onDraft={onDraft} onOpenPlan={vi.fn()} onPlan={vi.fn()} />);
  expect((await later()).getByText('Half a night out')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Date to be decided' })).getByText('Some day')).toBeInTheDocument();
  expect(screen.queryByText('Not mine')).toBeNull();
  expect(screen.getByText(/^dots:/)).toHaveTextContent('2099-12-19');
  await user.click(screen.getByRole('button', { name: '2099-12-19' }));
  // One thing under the calendar; the circle starts another plan on that day.
  expect(within(screen.getByRole('region', { name: 'The chosen day' })).queryByRole('button', { name: 'Create plan' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Finish plan' }));
  expect(onDraft).toHaveBeenCalledWith('a');
});

it('discards a draft, and Undo brings it back', async () => {
  keepDraft('me', draft('a', 'Half a night out', '2099-12-19'));
  const user = userEvent.setup();
  render(<EventsPage owner="me" onOpenPlan={vi.fn()} />);
  await user.click(await screen.findByRole('button', { name: 'Options for the draft Half a night out' }));
  await user.click(screen.getByRole('button', { name: /^Discard/ }));
  expect(screen.queryByText('Half a night out')).toBeNull(); expect(readDrafts('me')).toEqual([]);
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  expect(await screen.findByText('Half a night out')).toBeInTheDocument(); expect(readDrafts('me')).toHaveLength(1);
});
