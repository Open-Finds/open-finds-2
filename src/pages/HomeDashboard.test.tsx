import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
  fetchRsvpsForPlans: vi.fn(), fetchMyMemories: vi.fn(),
}));
vi.mock('../lib/supabase', () => api);
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ displayName: 'QA', session: { user: { id: 'qa' } } }) }));
vi.mock('../components/VenueDetails', () => ({ VenueDetails: () => null }));
vi.mock('../components/VenueThumb', () => ({ VenueThumb: () => null }));

const venue = { id: 'venue-1', name: 'Supper Club', address: '11 Test Street', type: 'food', user_id: 'qa', visited: true, tags: ['casual'] };
const dinner = { id: 'event-1', title: 'Dinner', date: '2099-10-17', location: 'Bankstown' };
const album = { item_id: 'album-1', title: 'Newtown night', name: 'x', user_id: 'qa', display_name: 'QA', is_own: true, happened_at: '2026-12-20T00:00:00Z', people: [{ id: 'mia', name: 'Mia' }], album: [], stops: [] };
const props = () => ({
  onPlan: vi.fn(), onFind: vi.fn(), onAlbum: vi.fn(), onEvent: vi.fn(), onEvents: vi.fn(),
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
  api.fetchRsvpsForPlans.mockResolvedValue(new Map());
  api.fetchRsvps.mockResolvedValue([]);
  api.fetchMyMemories.mockResolvedValue([]);
});

it('someone new gets one thing to do, and a way to look around', async () => {
  const actions = props();
  render(<HomeDashboard {...actions} />);
  await screen.findByText('Save your first place');
  await userEvent.click(screen.getByRole('button', { name: 'Save a place' }));
  await userEvent.click(screen.getByRole('button', { name: 'Look around near you' }));
  expect(actions.onSave).toHaveBeenCalledOnce();
  expect(actions.onFind).toHaveBeenCalledOnce();
  expect(screen.queryByText('Can you make it?')).toBeNull();
});

it('leads with the next plan and who is coming, with a place still to try and the latest memory under it', async () => {
  api.fetchSavedVenues.mockResolvedValue([venue, { ...venue, id: 'venue-2', name: 'Cafe Sopra', visited: false }]);
  api.fetchAllPlans.mockResolvedValue([dinner]);
  api.fetchStops.mockResolvedValue([{ time: '19:30' }]);
  api.fetchRsvps.mockResolvedValue([{ id: 'a', status: 'in', name: 'Jacky' }, { id: 'b', status: 'declined', name: 'Rory' }]);
  api.fetchMyMemories.mockResolvedValue([{ ...album, item_id: 'solo', title: 'Just me', people: [] }, album]);
  const actions = props();
  render(<HomeDashboard {...actions} />);
  const next = await screen.findByRole('button', { name: /Next up: Dinner.*7:30 PM, 1 going/ });
  expect(next).toHaveTextContent('Bankstown · 1 going');
  await userEvent.click(next);
  expect(actions.onEvent).toHaveBeenCalledWith('event-1');
  // The one already visited is not offered.
  expect(screen.getByRole('button', { name: 'Open Cafe Sopra' })).toBeInTheDocument();
  expect(screen.queryByText('Supper Club')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: /Open Newtown night/ }));
  expect(actions.onAlbum).toHaveBeenCalledWith('album-1');
  // The picture and the bell stand in the app's corner, not in the page (founder, 16 Dec).
  expect(screen.queryByRole('button', { name: /Your profile|Notifications|Settings/ })).not.toBeInTheDocument();
});

it('with nothing planned, offers a saved place to plan, and another', async () => {
  const places = ['One', 'Two'].map((name) => ({ ...venue, id: name, name, visited: false }));
  api.fetchSavedVenues.mockResolvedValue(places);
  const actions = props();
  render(<HomeDashboard {...actions} />);
  await screen.findByText('Nothing planned yet. This one?');
  const first = screen.getByRole('button', { name: /Plan it at/ }).getAttribute('aria-label')!;
  await userEvent.click(screen.getByRole('button', { name: 'Another' }));
  const plan = screen.getByRole('button', { name: /Plan it at/ });
  expect(plan).not.toHaveAccessibleName(first);
  await userEvent.click(plan);
  expect(actions.onPlan).toHaveBeenCalledWith('saved', places.find((p) => plan.getAttribute('aria-label')!.endsWith(p.name)));
});

it('says so when every saved place has been visited', async () => {
  api.fetchSavedVenues.mockResolvedValue([venue]);
  const actions = props();
  render(<HomeDashboard {...actions} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Find somewhere new' }));
  await userEvent.click(screen.getByRole('button', { name: 'Make a plan' }));
  expect(actions.onFind).toHaveBeenCalledOnce();
  expect(actions.onPlan).toHaveBeenCalledWith();
});

it('asks only about invitations not answered yet, and a yes becomes a plan', async () => {
  const from = (id: string, title: string) => ({ id, title, date: '2099-10-18', location: null, host_name: 'Mia' });
  const all = [from('i1', 'Beach day'), from('i2', 'Trivia'), from('i3', 'Karaoke'), from('i4', 'Picnic'), from('i5', 'Mystery')];
  api.fetchInvitedPlanIds.mockResolvedValue(all.map((p) => p.id));
  api.fetchPlansByIds.mockResolvedValue(all);
  api.fetchRsvpsForPlans.mockResolvedValue(new Map([
    ['i2', [{ id: '2', name: 'someone else', status: 'declined', auth_uid: 'qa' }]], ['i3', [{ id: '3', name: 'qa', status: 'in', auth_uid: null }]], ['i4', [{ id: '4', name: 'QA', status: 'in', auth_uid: 'other' }]],
  ]));
  // Could not be read: it does not ask, in case the answer was given.
  api.fetchRsvps.mockImplementation(async (id: string) => { if (id === 'i5') throw new Error('no'); return []; });
  api.fetchStops.mockResolvedValue([]);
  const actions = props();
  render(<HomeDashboard {...actions} />);
  const asked = within(await screen.findByRole('region', { name: 'Can you make it?' }));
  expect(asked.getAllByRole('button').map((b) => b.querySelector('strong')?.textContent)).toEqual(['Beach day', 'Picnic']);
  expect(screen.getByRole('button', { name: /Next up: Karaoke/ })).toBeInTheDocument();
  expect(screen.queryByText('Trivia')).toBeNull();
  await userEvent.click(asked.getByRole('button', { name: /Beach day/ }));
  expect(actions.onEvent).toHaveBeenCalledWith('i1');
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
  expect(await screen.findByRole('button', { name: /Next up: Dinner/ })).toBeInTheDocument();
  first.unmount(); resetCacheForTests(); localStorage.clear();
  api.fetchAllPlans.mockResolvedValue([someday]);
  render(<HomeDashboard {...props()} />);
  const card = await screen.findByRole('button', { name: /Some day trip/ });
  expect(card).toHaveTextContent('Date to be decided');
  expect(card).not.toHaveTextContent(/2099|All day/);
});
