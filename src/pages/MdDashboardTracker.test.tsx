import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Plan, Stop } from '../lib/supabase';
import { dropPage } from '../lib/keptPages';

const mocks = vi.hoisted(() => ({ plan: vi.fn(), stops: vi.fn(), password: vi.fn() }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'host' } }, displayName: 'Sam' }) }));
vi.mock('../components/InviteFriendsModal', () => ({ InviteFriendsModal: () => null }));
vi.mock('../components/EventShareSheet', () => ({ EventShareSheet: () => null }));
vi.mock('../components/AddToCalendar', () => ({ AddToCalendar: () => null }));
vi.mock('../components/CheckItOut', () => ({ CheckItOut: () => null }));
vi.mock('../lib/supabase', async original => ({ ...(await original<object>()),
  fetchPlan: mocks.plan, fetchStops: mocks.stops, fetchRsvps: async () => [], fetchSponsoredVenues: async () => [], fetchPlanCohosts: async () => [],
  getPlanPassword: mocks.password }));

import { DashboardPage } from './Dashboard';
import { clearCache, flushCache, setCacheOwner } from '../lib/cache';

const plan = (patch: Partial<Plan> = {}) => ({ id: 'p1', owner_id: 'host', title: 'Sushi night', date: '2099-01-02', end_time: null, end_date: null, location: null, guests_can_invite: true, ...patch }) as Plan;
const stop = { id: 's1', plan_id: 'p1', name: 'Sushi Bar', address: '1 King St', time: '19:00:00', sort_order: 0, vibe_link: null } as Stop;

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); clearCache(); setCacheOwner('host');
  Object.values(mocks).forEach(mock => mock.mockReset());
  mocks.plan.mockResolvedValue(plan()); mocks.stops.mockResolvedValue([stop]);
});

it("MD's Settings tracker 29: a plan opened before opens from the phone with no internet, with a note", async () => {
  const { unmount } = render(<DashboardPage id="p1" offlineCopy />);
  expect(await screen.findByText('Sushi Bar')).toBeInTheDocument();
  unmount(); flushCache();
  mocks.plan.mockRejectedValue(new Error('Failed to fetch'));
  render(<DashboardPage id="p1" offlineCopy />);
  // The app's own last copy (29 Dec) comes first, and says it is one.
  expect(await screen.findByText(/This is your last copy/)).toBeInTheDocument();
  expect(screen.getByText('Sushi Bar')).toBeInTheDocument();
});

it("tracker 29: when the app's own last copy is gone, the plan still opens from Michael's", async () => {
  const { unmount } = render(<DashboardPage id="p1" offlineCopy />);
  expect(await screen.findByText('Sushi Bar')).toBeInTheDocument();
  unmount(); dropPage('event', 'p1'); flushCache();
  mocks.plan.mockRejectedValue(new Error('Failed to fetch'));
  render(<DashboardPage id="p1" offlineCopy />);
  expect(await screen.findByText(/Couldn't refresh/)).toBeInTheDocument();
  expect(screen.getByText('Sushi Bar')).toBeInTheDocument();
});

it('without a copy, a plan that cannot load says so', async () => {
  mocks.plan.mockRejectedValue(new Error('Failed to fetch'));
  render(<DashboardPage id="p1" />);
  expect(await screen.findByText('Could not load this event.')).toBeInTheDocument();
});

it("MD's Settings tracker 26: the host of a private plan can show its password", async () => {
  mocks.plan.mockResolvedValue(plan({ guests_can_invite: false }));
  mocks.password.mockResolvedValue('sushi0201');
  render(<DashboardPage id="p1" passwordHelp />); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Show password' }));
  expect(await screen.findByLabelText('Event password')).toHaveTextContent('sushi0201');
  await user.click(screen.getByRole('button', { name: 'Hide password' }));
  await waitFor(() => expect(screen.queryByLabelText('Event password')).not.toBeInTheDocument());
});

it('a public plan, or without tracker 26, has no Show password', async () => {
  render(<DashboardPage id="p1" passwordHelp />);
  await screen.findByText('Sushi Bar');
  expect(screen.queryByRole('button', { name: 'Show password' })).not.toBeInTheDocument();
});
