import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { EventsPage } from './Events';
import { resetCacheForTests } from '../lib/cache';
import { localDate } from '../lib/planner';

const api = vi.hoisted(() => ({
  fetchAllPlans: vi.fn(), fetchCanceledPlans: vi.fn(), fetchRsvps: vi.fn(), fetchStops: vi.fn(),
  markPlanCanceled: vi.fn(), getGuestName: vi.fn(() => ''), fetchConfirmedPlanIds: vi.fn(),
  fetchPlansByIds: vi.fn(), fetchInvitedPlanIds: vi.fn(), fetchSavedPlanIds: vi.fn(async (): Promise<string[]> => []), fetchAllTrips: vi.fn(), fetchTripDays: vi.fn(),
  fetchStopCounts: vi.fn(), fetchFirstStopTimes: vi.fn(), sortStops: vi.fn((stops) => stops), fetchRsvpsForPlans: vi.fn(),
  supabase: { auth: { getSession: vi.fn() } },
}));
vi.mock('../lib/supabase', () => api);
vi.mock('../components/EventCalendar', () => ({ EventCalendar: ({ dates, onSelect }: { dates: string[]; onSelect: (d: string) => void }) => <><p>dots: {dates.join(' ')}</p>{['2099-12-19', '2020-01-01'].map((d) => <button key={d} onClick={() => onSelect(d)}>{d}</button>)}</> }));

const plan = (id: string, title: string) => ({ id, title, date: '2099-10-17', canceled: false, owner_id: 'me' });

beforeEach(() => {
  vi.clearAllMocks();
  resetCacheForTests();
  localStorage.clear();
  api.supabase.auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'me' } } } });
  api.fetchAllPlans.mockResolvedValue([plan('h1', 'Hosted dinner'), plan('h2', 'Hosted drinks')]);
  api.fetchCanceledPlans.mockResolvedValue([]);
  api.fetchInvitedPlanIds.mockResolvedValue(['g1']);
  api.fetchPlansByIds.mockImplementation(async (ids: string[]) => ids.map((id) => ({ ...plan(id, 'Invited lunch'), owner_id: 'friend' })));
  api.fetchAllTrips.mockResolvedValue([]);
  api.fetchFirstStopTimes.mockResolvedValue(new Map([['h1', '12:30']]));
  api.fetchRsvpsForPlans.mockResolvedValue(new Map([['h1', [{ status: 'in', name: 'Robert' }, { status: 'pending', name: 'Jacky' }]]]));
  api.fetchStops.mockResolvedValue([{ time: '18:00' }]);
  api.fetchRsvps.mockResolvedValue([{ status: 'in', name: 'Mia' }]);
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
  api.fetchAllPlans.mockResolvedValue([{ ...plan('h1', 'Secret dinner'), guests_can_invite: false }]);
  api.fetchInvitedPlanIds.mockResolvedValue([]);
  render(<EventsPage onOpenPlan={vi.fn()} />);
  const name = await screen.findByText('Secret dinner');
  expect(name).toHaveClass('truncate', 'min-w-0');
  expect(name.compareDocumentPosition(screen.getByRole('img', { name: 'Private event' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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
  const card = (name: string) => screen.getByText(name).closest('button')!;
  await screen.findByText('Out with Pho Vien');
  expect(screen.getAllByText(/Next up/)).toHaveLength(1);
  expect(within(card('Invited lunch')).getByText(/Next up/)).toBeInTheDocument();
  expect(card('Out with Pho Vien')).toHaveTextContent('12:30 PM · Rob house');
  expect(card('Out with Pho Vien')).toHaveTextContent('1 going');
  expect(card('Out with Pho Vien').querySelector('img')).toBeNull();
  expect(card('Later drinks').querySelector('img')).toHaveAttribute('src', cover);
});

it('opens a copy kept on the phone before this layout existed', async () => {
  localStorage.setItem('unsaved-cache:v1:events:upcoming', JSON.stringify([{ ...plan('h1', 'Old copy'), stopCount: 2, confirmedCount: 1, rsvpTotal: 1, isGuest: false }]));
  api.fetchAllPlans.mockRejectedValue(new Error('offline'));
  render(<EventsPage onOpenPlan={vi.fn()} />);
  expect(await screen.findByText('Old copy')).toBeInTheDocument();
});

it('past and canceled events are folded away until tapped (founder, 10 Dec)', async () => {
  api.fetchCanceledPlans.mockResolvedValue([{ ...plan('c1', 'Called off'), date: localDate(), canceled: true }]);
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await screen.findByText('Hosted dinner');
  expect(within(screen.getByRole('region', { name: 'Later' })).getByText('Hosted dinner')).toBeInTheDocument();
  expect(screen.queryByText('Called off')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: /Past & canceled \(1\)/ }));
  expect(screen.getByText('Called off')).toBeInTheDocument();
  // Only upcoming hosted events have a bin: on a past one it did nothing.
  expect(within(screen.getByRole('region', { name: 'Past and canceled' })).queryByRole('button', { name: 'Cancel event' })).toBeNull();
  expect(screen.getAllByRole('button', { name: 'Cancel event' })).toHaveLength(2);
});

it('New starts a plan', async () => {
  const onPlan = vi.fn();
  render(<EventsPage onOpenPlan={vi.fn()} onPlan={onPlan} />);
  await userEvent.click(await screen.findByRole('button', { name: 'New' }));
  expect(onPlan).toHaveBeenCalledWith(undefined);
});

it('a plan started with a calendar day selected gets that day, unless it has passed (regression: the day was dropped)', async () => {
  const onPlan = vi.fn(); const user = userEvent.setup();
  render(<EventsPage onOpenPlan={vi.fn()} onPlan={onPlan} />);
  await user.click(await screen.findByRole('button', { name: '2099-12-19' }));
  await user.click(screen.getByRole('button', { name: 'Start planning' }));
  expect(onPlan).toHaveBeenLastCalledWith('2099-12-19');
  await user.click(screen.getByRole('button', { name: 'New' }));
  expect(onPlan).toHaveBeenLastCalledWith('2099-12-19');
  await user.click(screen.getByRole('button', { name: '2020-01-01' }));
  await user.click(screen.getByRole('button', { name: 'New' }));
  expect(onPlan).toHaveBeenLastCalledWith(undefined);
});

it('an event with no time says All day, not 12:00 AM (founder, 10 Dec)', async () => {
  api.fetchAllPlans.mockResolvedValue([{ ...plan('h1', 'Beach day'), end_time: '23:59:00', location: 'Bondi' }]);
  api.fetchFirstStopTimes.mockResolvedValue(new Map([['h1', '00:00:00']]));
  render(<EventsPage onOpenPlan={vi.fn()} />);
  expect((await screen.findByText('Beach day')).closest('button')).toHaveTextContent('All day · Bondi');
  expect(screen.queryByText(/12:00 AM/)).toBeNull();
});

it("MD's Settings, tracker 14: what's on now is at the top and only ended events are past", async () => {
  const day = (by: number) => { const d = new Date(); d.setDate(d.getDate() + by); return localDate(d); };
  const on = { ...plan('h1', 'Long weekend'), date: day(-1), end_date: day(1), end_time: '12:00' };
  const over = { ...plan('h3', 'Old dinner'), date: day(-2) };
  api.fetchAllPlans.mockResolvedValue([over, on, plan('h2', 'Next year')]);
  api.fetchInvitedPlanIds.mockResolvedValue([]);
  const { unmount } = render(<EventsPage onOpenPlan={vi.fn()} currentFirst />);
  const now = within(await screen.findByRole('region', { name: 'Happening now' }));
  expect(now.getByText('Long weekend')).toBeInTheDocument();
  expect(now.queryByText('Next year')).toBeNull();
  expect(screen.getByRole('button', { name: /Past & canceled \(1\)/ })).toBeInTheDocument();
  unmount();
  // Switched off, the page is as it is for everyone else: an event over several days is past only after its last day.
  render(<EventsPage onOpenPlan={vi.fn()} />);
  expect(await screen.findByRole('button', { name: /Past & canceled \(1\)/ })).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Happening now' })).toBeNull();
});

it('an event with no date yet has its own group at the top, no calendar dot, and is never next up (founder, 17 Dec)', async () => {
  api.fetchAllPlans.mockResolvedValue([plan('h1', 'Hosted dinner'), { ...plan('h2', 'Some day trip'), date: '2099-12-31', end_time: '23:59:00' }]);
  api.fetchInvitedPlanIds.mockResolvedValue([]);
  api.fetchFirstStopTimes.mockResolvedValue(new Map([['h1', '12:30'], ['h2', '00:00:00']]));
  render(<EventsPage onOpenPlan={vi.fn()} />);
  const group = within(await screen.findByRole('region', { name: 'Date to be decided' }));
  expect(group.getByText('Some day trip').closest('button')).not.toHaveTextContent(/2099|Next up|All day/);
  expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label')).slice(0, 2)).toEqual(['Date to be decided', 'Later']);
  expect(screen.getByText('dots: 2099-10-17')).toBeInTheDocument();
  expect(screen.getByText('Hosted dinner').closest('button')).toHaveTextContent('Next up');
});

it('one canceled before a date was decided leaves the list 30 days after it was made', async () => {
  const made = (id: string, title: string, days: number) => ({ ...plan(id, title), date: '2099-12-31', canceled: true, created_at: new Date(Date.now() - days * 86400000).toISOString() });
  api.fetchCanceledPlans.mockResolvedValue([made('c1', 'Old idea', 40), made('c2', 'New idea', 2)]);
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await userEvent.click(await screen.findByRole('button', { name: /Past & canceled \(1\)/ }));
  expect(screen.getByText('New idea')).toBeInTheDocument();
  expect(screen.queryByText('Old idea')).toBeNull();
});

it('the chosen day’s events move up under the calendar on bigger cards, and leave the list below (founder, 20 Dec)', async () => {
  api.fetchAllPlans.mockResolvedValue([plan('h1', 'Hosted dinner'), { ...plan('h2', 'Snow trip'), date: '2099-12-18', end_date: '2099-12-21' }]);
  api.fetchInvitedPlanIds.mockResolvedValue([]);
  const user = userEvent.setup();
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await screen.findByText('Snow trip');
  expect(screen.queryByRole('region', { name: 'Events on the chosen day' })).toBeNull();
  await user.click(screen.getByRole('button', { name: '2099-12-19' }));
  const chosen = screen.getByRole('region', { name: 'Events on the chosen day' });
  expect(chosen).toHaveClass('event-chosen-in');
  // The Home card, not the compact one.
  expect(within(chosen).getByText('Snow trip').closest('button')).not.toHaveClass('reference-next-compact');
  expect(screen.getAllByText('Snow trip')).toHaveLength(1);
  expect(screen.getByText('Hosted dinner').closest('button')).toHaveClass('reference-next-compact');
  // Chosen again, it goes back to its place.
  await user.click(screen.getByRole('button', { name: '2020-01-01' }));
  expect(screen.queryByRole('region', { name: 'Events on the chosen day' })).toBeNull();
  expect(screen.getByText('Snow trip')).toBeInTheDocument();
});
