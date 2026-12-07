import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const mocks = vi.hoisted(() => ({ cohosts: [] as { user_id: string; display_name: string }[], user: 'host', updatePlan: vi.fn(), updateStop: vi.fn(), reorder: vi.fn() }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: mocks.user } } }) }));
vi.mock('../components/InviteFriendsModal', () => ({ InviteFriendsModal: () => null }));
vi.mock('../components/EventShareSheet', () => ({ EventShareSheet: () => null }));
vi.mock('../components/AddToCalendar', () => ({ AddToCalendar: () => null }));
vi.mock('../components/CheckItOut', () => ({ CheckItOut: () => null }));
vi.mock('../lib/supabase', async (original) => ({ ...(await original<typeof import('../lib/supabase')>()),
  fetchPlan: async () => ({ id: 'p1', owner_id: 'host', title: 'Out with Pho Vien', date: '2026-12-07', location: 'Melbourne', end_time: null, end_date: null }),
  fetchStops: async () => [
    { id: 'pho', name: 'Pho Vien', address: 'Ashfield', time: '19:00:00', sort_order: 0, vibe_link: null },
    { id: 'pork', name: 'Pork Roll', address: 'Dulwich Hill', time: '20:30:00', sort_order: 1, vibe_link: null },
    { id: 'abra', name: 'Abra Grillz', address: 'Ingleburn', time: '18:00:00', sort_order: 2, vibe_link: null }],
  fetchRsvps: async () => [], fetchSponsoredVenues: async () => [], fetchPlanCohosts: async () => mocks.cohosts,
  updatePlan: mocks.updatePlan, updateStop: mocks.updateStop, reorderStops: mocks.reorder, deleteStop: vi.fn() }));
import { DashboardPage } from './Dashboard';

const editPlan = vi.fn();
beforeEach(() => {
  mocks.user = 'host'; mocks.cohosts = []; editPlan.mockReset();
  mocks.updatePlan.mockReset().mockImplementation(async (_id, u) => ({ id: 'p1', owner_id: 'host', date: '2026-12-07', location: null, end_time: null, end_date: null, ...u }));
  mocks.updateStop.mockReset().mockImplementation(async (id, u) => ({ id, name: id, address: '', sort_order: 0, vibe_link: null, ...u }));
  mocks.reorder.mockReset().mockResolvedValue(undefined);
});

it('shows stops in time order (founder, 7 Dec)', async () => {
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />);
  const names = (await screen.findAllByRole('heading', { level: 3 })).map((h) => h.textContent);
  expect(names).toEqual(['Abra Grillz', 'Pho Vien', 'Pork Roll']);
});

it('the host edits the name and meet-up place on the Event summary itself', async () => {
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Edit name, date and time' }));
  const name = screen.getByLabelText('Event name');
  await user.clear(name); await user.type(name, 'Friday feast');
  await user.click(screen.getByRole('button', { name: /^Save$/ }));
  await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Friday feast' })).toBeInTheDocument());
  expect(mocks.updatePlan).toHaveBeenCalledWith('p1', expect.objectContaining({ title: 'Friday feast', location: 'Melbourne' }));
  expect(screen.queryByRole('button', { name: 'Edit event' })).not.toBeInTheDocument();
});

it('Add or change stops opens the stop picker for this plan', async () => {
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /Add or change stops/ }));
  expect(editPlan).toHaveBeenCalledWith('p1');
});

it('guests see no edit controls', async () => {
  mocks.user = 'guest';
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />);
  await screen.findByRole('heading', { level: 1, name: 'Out with Pho Vien' });
  expect(screen.queryByRole('button', { name: 'Edit name, date and time' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Add or change stops/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Edit stop' })).not.toBeInTheDocument();
});

it('a co-host gets the edit controls but cannot manage co-hosts (founder, 7 Dec)', async () => {
  mocks.user = 'friend'; mocks.cohosts = [{ user_id: 'friend', display_name: 'Sam' }];
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />);
  expect(await screen.findByRole('button', { name: 'Edit name, date and time' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Add or change stops/ })).toBeInTheDocument();
  expect(screen.getByText('Sam (you)')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Stop co-hosting this event' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Add co-host/ })).not.toBeInTheDocument();
});

it('the host can add co-hosts', async () => {
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />);
  expect(await screen.findByRole('button', { name: /Add co-host/ })).toBeInTheDocument();
});

it('the RSVP line holds the confirmed count and the invite envelope; no separate card or bottom button (founder, 7 Dec)', async () => {
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />);
  expect(await screen.findByRole('heading', { level: 2, name: 'RSVP' })).toBeInTheDocument();
  expect(screen.getByText('0/0 confirmed')).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: /invite friends/i })).toHaveLength(1);
  expect(screen.queryByText('Confirmed')).not.toBeInTheDocument();
});

it('shows the default photo with Event summary, and the host can add their own', async () => {
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />);
  expect(await screen.findByRole('img', { name: 'Friends getting together' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Event summary' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add event photo' })).toBeInTheDocument();
});

it('guests cannot change the photo', async () => {
  mocks.user = 'guest';
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />);
  await screen.findByRole('img', { name: 'Friends getting together' });
  expect(screen.queryByRole('button', { name: /event photo/ })).not.toBeInTheDocument();
});
