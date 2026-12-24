import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { HomeDashboard } from './HomeDashboard';
import { flushCache, resetCacheForTests } from '../lib/cache';

const api = vi.hoisted(() => ({
  fetchSavedVenues: vi.fn(),
  fetchAllPlans: vi.fn(),
  fetchInvitedPlanIds: vi.fn(), fetchSavedPlanIds: vi.fn(async (): Promise<string[]> => []),
  fetchPlansByIds: vi.fn(),
  fetchStops: vi.fn(),
  fetchRsvps: vi.fn(),
  sortStops: vi.fn(stops => stops),
  updateSavedVenue: vi.fn(),
}));
vi.mock('../lib/supabase', () => api);
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ displayName: 'QA', session: { user: { id: 'qa' } } }) }));
vi.mock('../lib/useFriends', () => ({ useFriends: () => ({ friends: [], loading: false, failed: false, reload: () => {} }) }));
// The feed has its own tests (Friends.test.tsx); my own places are handed to it.
vi.mock('../components/DiscoverSection', () => ({ DiscoverSection: ({ aside }: { aside: ReactNode }) => <>{aside}</> }));
vi.mock('../components/VenueDetails', () => ({ VenueDetails: () => null }));
vi.mock('../components/SavedVenueCard', () => ({ SavedVenueCard: () => null }));
vi.mock('../components/VenueThumb', () => ({ VenueThumb: () => null }));

const venue = { id: 'venue-1', name: 'Supper Club', address: '11 Test Street', type: 'food', user_id: 'qa', visited: true, tags: ['casual'] };
const props = () => ({
  onPlan: vi.fn(), onVenues: vi.fn(), onEvent: vi.fn(), onPlanDay: vi.fn(), onPlanVenues: vi.fn(), onMemory: vi.fn(),
  onSave: vi.fn(), onNotifications: vi.fn(), unreadCount: 2,
});

beforeEach(() => {
  vi.clearAllMocks();
  resetCacheForTests();
  localStorage.clear();
  api.fetchSavedVenues.mockResolvedValue([]);
  api.fetchAllPlans.mockResolvedValue([]);
  api.fetchInvitedPlanIds.mockResolvedValue([]);
  api.fetchPlansByIds.mockResolvedValue([]);
});

it('offers one primary planning action when there are no upcoming events', async () => {
  const actions = props();
  render(<HomeDashboard {...actions} />);
  await screen.findByText('No upcoming events yet.');
  await userEvent.click(screen.getByRole('button', { name: /Make a plan/ }));
  expect(actions.onPlan).toHaveBeenCalledTimes(1);
  await userEvent.click(screen.getByRole('button', { name: 'Save Venues' }));
  expect(actions.onSave).toHaveBeenCalledOnce();
});

it('connects dashboard actions to the selected event, venue and navigation', async () => {
  api.fetchSavedVenues.mockResolvedValue([venue]);
  api.fetchAllPlans.mockResolvedValue([{ id: 'event-1', title: 'Dinner', date: '2099-10-17', location: 'Bankstown' }]);
  api.fetchStops.mockResolvedValue([{ time: '19:30' }]);
  api.fetchRsvps.mockResolvedValue([{ id: 'a', status: 'in', name: 'Jacky' }, { id: 'b', status: 'declined', name: 'Rory' }]);
  api.updateSavedVenue.mockResolvedValue({ ...venue, tags: ['casual', 'Favourite'] });
  const actions = props();
  render(<HomeDashboard {...actions} />);
  expect(await screen.findByText('1 going')).toBeInTheDocument();
  expect(screen.getByText(/7:30 PM · Bankstown/)).toBeInTheDocument();
  expect(document.querySelector('progress')).toHaveAttribute('value', '1');
  // Turned real opens Create plan (founder, 8 Dec).
  await userEvent.click(screen.getByRole('button', { name: /Turned real: 1 of 1/ }));
  expect(actions.onPlan).toHaveBeenCalledWith();
  await userEvent.click(screen.getByRole('button', { name: /Dinner/ }));
  await userEvent.click(screen.getByRole('button', { name: /All venues/ }));
  // The picture and the bell stand in the app's corner, not in the page (founder, 16 Dec).
  expect(screen.queryByRole('button', { name: /Your profile|Notifications|Settings/ })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Plan it at Supper Club' }));
  await userEvent.click(screen.getByRole('button', { name: 'Favourite Supper Club' }));
  expect(actions.onEvent).toHaveBeenCalledWith('event-1');
  expect(actions.onVenues).toHaveBeenCalledOnce();
  expect(actions.onPlan).toHaveBeenCalledWith('saved', venue);
  expect(api.updateSavedVenue).toHaveBeenCalledWith('venue-1', { tags: ['casual', 'Favourite'] });
  expect(screen.getByRole('button', { name: 'Favourite Supper Club' })).toHaveAttribute('aria-pressed', 'true');
});

it('shows the copy kept on the phone straight away when it cannot refresh (founder, 8 Dec)', async () => {
  api.fetchSavedVenues.mockResolvedValue([venue]);
  api.fetchAllPlans.mockResolvedValue([{ id: 'event-1', title: 'Dinner', date: '2099-10-17', location: 'Bankstown' }]);
  api.fetchStops.mockResolvedValue([]);
  api.fetchRsvps.mockResolvedValue([]);
  const first = render(<HomeDashboard {...props()} />);
  await screen.findByRole('button', { name: /Dinner/ });
  flushCache();
  first.unmount();
  // The app is closed and opened again with no signal.
  resetCacheForTests();
  api.fetchSavedVenues.mockRejectedValue(new Error('offline'));
  api.fetchAllPlans.mockRejectedValue(new Error('offline'));
  render(<HomeDashboard {...props()} />);
  expect(screen.getByRole('button', { name: /Dinner/ })).toBeInTheDocument();
  expect(screen.queryByText(/Getting your next good plan ready/)).not.toBeInTheDocument();
  expect(await screen.findByText(/Showing your last copy/)).toBeInTheDocument();
});

it('an event with no date yet never hides one that has a date, and says so when it is the only one (founder, 17 Dec)', async () => {
  const someday = { id: 'e2', title: 'Some day trip', date: '2099-12-31', end_time: '23:59:00', location: null };
  api.fetchStops.mockResolvedValue([{ time: '00:00:00' }]); api.fetchRsvps.mockResolvedValue([]);
  api.fetchAllPlans.mockResolvedValue([someday, { id: 'e1', title: 'Dinner', date: '2099-10-17', location: null }]);
  const first = render(<HomeDashboard {...props()} />);
  expect(await screen.findByRole('button', { name: /Next up.*Dinner/ })).toBeInTheDocument();
  first.unmount(); resetCacheForTests(); localStorage.clear();
  api.fetchAllPlans.mockResolvedValue([someday]);
  render(<HomeDashboard {...props()} />);
  const card = await screen.findByRole('button', { name: /Some day trip/ });
  expect(card).toHaveTextContent('Date to be decided');
  expect(card).not.toHaveTextContent(/2099|Next up|All day/);
});
