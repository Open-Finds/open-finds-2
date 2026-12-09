import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { EventsPage } from './Events';
import { resetCacheForTests } from '../lib/cache';

const api = vi.hoisted(() => ({
  fetchAllPlans: vi.fn(), fetchCanceledPlans: vi.fn(), fetchRsvps: vi.fn(), fetchStops: vi.fn(),
  markPlanCanceled: vi.fn(), getGuestName: vi.fn(() => ''), fetchConfirmedPlanIds: vi.fn(),
  fetchPlansByIds: vi.fn(), fetchInvitedPlanIds: vi.fn(), fetchAllTrips: vi.fn(), fetchTripDays: vi.fn(),
  fetchStopCounts: vi.fn(), fetchRsvpsForPlans: vi.fn(),
  deletePlanAndNotify: vi.fn(), fetchHiddenPlanIds: vi.fn(), hidePlan: vi.fn(),
  supabase: { auth: { getSession: vi.fn() } },
}));
vi.mock('../lib/supabase', () => api);
vi.mock('../components/EventCalendar', () => ({ EventCalendar: () => null }));

const plan = (id: string, title: string) => ({ id, title, date: '2099-10-17', canceled: false, owner_id: 'me' });

beforeEach(() => {
  vi.clearAllMocks();
  resetCacheForTests();
  localStorage.clear();
  api.supabase.auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'me' } } } });
  api.fetchAllPlans.mockResolvedValue([plan('h1', 'Hosted dinner'), plan('h2', 'Hosted drinks')]);
  api.fetchCanceledPlans.mockResolvedValue([]);
  api.fetchHiddenPlanIds.mockResolvedValue(new Set());
  api.deletePlanAndNotify.mockResolvedValue(undefined);
  api.hidePlan.mockResolvedValue(undefined);
  api.fetchInvitedPlanIds.mockResolvedValue(['g1']);
  api.fetchPlansByIds.mockImplementation(async (ids: string[]) => ids.map((id) => ({ ...plan(id, 'Invited lunch'), owner_id: 'friend' })));
  api.fetchAllTrips.mockResolvedValue([]);
  api.fetchStopCounts.mockResolvedValue(new Map([['h1', 3]]));
  api.fetchRsvpsForPlans.mockResolvedValue(new Map([['h1', [{ status: 'in' }, { status: 'pending' }]]]));
  api.fetchStops.mockResolvedValue([{}, {}]);
  api.fetchRsvps.mockResolvedValue([{ status: 'in' }]);
});

it('gets every event’s counts in one go, reading only hidden invited events one by one (founder, 8 Dec)', async () => {
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await screen.findByText('Hosted dinner');
  expect(api.fetchStopCounts).toHaveBeenCalledTimes(1);
  expect(api.fetchStopCounts).toHaveBeenCalledWith(['h1', 'h2', 'g1']);
  expect(api.fetchRsvpsForPlans).toHaveBeenCalledTimes(1);
  // A hosted event with no rows has none; only the invited one is looked up on its own.
  expect(api.fetchStops).toHaveBeenCalledTimes(1);
  expect(api.fetchStops).toHaveBeenCalledWith('g1');
  expect(api.fetchRsvps).toHaveBeenCalledWith('g1');
});

it('private events show a blue lock in the list (founder, 8 Dec)', async () => {
  api.fetchAllPlans.mockResolvedValue([{ ...plan('h1', 'Secret dinner'), guests_can_invite: false }, plan('h2', 'Open drinks')]);
  api.fetchInvitedPlanIds.mockResolvedValue([]);
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await screen.findByText('Secret dinner');
  expect(screen.getAllByRole('img', { name: 'Private event' })).toHaveLength(1);
});

it('the lock sits after the event name, and long names are cut short (founder, 9 Dec)', async () => {
  api.fetchAllPlans.mockResolvedValue([{ ...plan('h1', 'Secret dinner'), guests_can_invite: false }]);
  api.fetchInvitedPlanIds.mockResolvedValue([]);
  render(<EventsPage onOpenPlan={vi.fn()} />);
  const name = await screen.findByText('Secret dinner');
  expect(name).toHaveClass('truncate', 'min-w-0');
  expect(name.compareDocumentPosition(screen.getByRole('img', { name: 'Private event' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('a host can delete an upcoming event; it leaves the list (founder, 9 Dec)', async () => {
  api.fetchInvitedPlanIds.mockResolvedValue([]);
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await screen.findByText('Hosted dinner');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel or delete Hosted dinner' }));
  expect(screen.getByText(/Guests with an account get a notification/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Delete event' }));
  await waitFor(() => expect(screen.queryByText('Hosted dinner')).not.toBeInTheDocument());
  expect(api.deletePlanAndNotify).toHaveBeenCalledWith('h1');
});

it('a guest takes someone else’s event off their calendar only (founder, 9 Dec)', async () => {
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await screen.findByText('Invited lunch');
  fireEvent.click(screen.getByRole('button', { name: 'Remove Invited lunch from my calendar' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
  await waitFor(() => expect(screen.queryByText('Invited lunch')).not.toBeInTheDocument());
  expect(api.hidePlan).toHaveBeenCalledWith('g1');
  expect(api.deletePlanAndNotify).not.toHaveBeenCalled();
});

it('hidden events stay off the calendar (founder, 9 Dec)', async () => {
  api.fetchHiddenPlanIds.mockResolvedValue(new Set(['h2', 'g1']));
  render(<EventsPage onOpenPlan={vi.fn()} />);
  await screen.findByText('Hosted dinner');
  expect(screen.queryByText('Hosted drinks')).not.toBeInTheDocument();
  expect(screen.queryByText('Invited lunch')).not.toBeInTheDocument();
});

it('past and cancelled events are folded away at full strength, with a count (founder, 9 Dec)', async () => {
  api.fetchInvitedPlanIds.mockResolvedValue([]);
  api.fetchCanceledPlans.mockResolvedValue([{ ...plan('c1', 'Old picnic'), canceled: true }]);
  render(<EventsPage onOpenPlan={vi.fn()} />);
  const toggle = await screen.findByRole('button', { name: /Past & cancelled \(1\)/ });
  expect(screen.queryByText('Old picnic')).not.toBeInTheDocument();
  fireEvent.click(toggle);
  expect(screen.getByText('Old picnic')).toBeInTheDocument();
  expect(screen.getByText('Cancelled')).toBeInTheDocument();
});

it('New event is always on the page (founder, 9 Dec)', async () => {
  const onPlan = vi.fn();
  render(<EventsPage onOpenPlan={vi.fn()} onPlan={onPlan} />);
  fireEvent.click(await screen.findByRole('button', { name: 'New event' }));
  expect(onPlan).toHaveBeenCalledWith(undefined);
});
