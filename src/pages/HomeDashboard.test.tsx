import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { HomeDashboard } from './HomeDashboard';
import { shortDay } from '../lib/albums';
import { flushCache, resetCacheForTests } from '../lib/cache';
import { homeFind } from '../lib/quickFind';

const api = vi.hoisted(() => ({
  fetchSavedVenues: vi.fn(), saveSeenTips: vi.fn(async () => {}),
  fetchAllPlans: vi.fn(),
  fetchInvitedPlanIds: vi.fn(), fetchSavedPlanIds: vi.fn(async (): Promise<string[]> => []),
  fetchPlansByIds: vi.fn(),
  fetchStops: vi.fn(), fetchStopsForPlans: vi.fn(async () => new Map()),
  fetchRsvps: vi.fn(),
  sortStops: vi.fn(stops => stops),
  fetchRsvpsForPlans: vi.fn(), fetchMyMemories: vi.fn(), fetchFriends: vi.fn(), fetchForYou: vi.fn(), fetchEventColors: vi.fn(async () => ({})),
  fetchAlbumHighlights: vi.fn(), saveHomeLayout: vi.fn(async () => {}),
}));
vi.mock('../lib/supabase', () => api);
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ displayName: 'QA', session: { user: { id: 'qa', user_metadata: { profile_photo: 'https://example.com/me.jpg' } } } }) }));
vi.mock('../components/VenueDetails', () => ({ VenueDetails: ({ venue, owned }: { venue: { name: string }; owned: boolean }) => <div role="dialog" aria-label={`Venue page ${venue.name}`} data-owned={owned} /> }));
vi.mock('../components/VenueThumb', () => ({ VenueThumb: () => null }));

const venue = { id: 'venue-1', name: 'Supper Club', address: '11 Test Street', type: 'food', user_id: 'qa', visited: true, tags: ['casual'] };
const dinner = { id: 'event-1', title: 'Dinner', date: '2099-10-17', location: 'Bankstown' };
const album = { item_id: 'album-1', title: 'Newtown night', name: 'x', user_id: 'qa', display_name: 'QA', is_own: true, happened_at: '2026-12-20T00:00:00Z', people: [{ id: 'mia', name: 'Mia' }], album: [], stops: [] };
const props = () => ({
  onPlan: vi.fn(), onDiscover: vi.fn(), onAlbum: vi.fn(), onEvent: vi.fn(), onEvents: vi.fn(),
  onSave: vi.fn(), onAlbums: vi.fn(), onNotifications: vi.fn(), unreadCount: 2,
});

beforeEach(() => {
  vi.clearAllMocks();
  resetCacheForTests();
  homeFind.now = null;
  localStorage.clear();
  api.fetchSavedVenues.mockResolvedValue([]);
  api.fetchAllPlans.mockResolvedValue([]);
  api.fetchInvitedPlanIds.mockResolvedValue([]);
  api.fetchPlansByIds.mockResolvedValue([]);
  api.fetchRsvpsForPlans.mockResolvedValue(new Map());
  api.fetchRsvps.mockResolvedValue([]);
  api.fetchMyMemories.mockResolvedValue([]);
  api.fetchFriends.mockResolvedValue([]);
  api.fetchForYou.mockResolvedValue([]);
  api.fetchAlbumHighlights.mockResolvedValue([]);
});

it('someone new gets one thing to do, and a way to look around', async () => {
  const actions = props();
  render(<HomeDashboard {...actions} />);
  await screen.findByText('Save your first place');
  await userEvent.click(screen.getByRole('button', { name: 'Paste a link' }));
  await userEvent.click(screen.getByRole('button', { name: /The Unsaved/ }));
  expect(actions.onSave).toHaveBeenCalledOnce();
  expect(actions.onDiscover).toHaveBeenCalledOnce();
  expect(screen.queryByText('Can you make it?')).toBeNull();
});

it('leads with the next plan and who is coming, with a place still to try and the latest memory under it', async () => {
  api.fetchSavedVenues.mockResolvedValue([venue, { ...venue, id: 'venue-2', name: 'Cafe Sopra', visited: false }]);
  api.fetchAllPlans.mockResolvedValue([dinner]);
  api.fetchStopsForPlans.mockResolvedValueOnce(new Map([['event-1', [{ time: '19:30' }]]]));
  api.fetchRsvpsForPlans.mockResolvedValue(new Map([['event-1', [{ id: 'a', status: 'in', name: 'Jacky' }, { id: 'b', status: 'declined', name: 'Rory' }]]]));
  api.fetchMyMemories.mockResolvedValue([{ ...album, item_id: 'solo', title: 'Just me', people: [] }, album]);
  const actions = props();
  render(<HomeDashboard {...actions} />);
  const next = await screen.findByRole('button', { name: /Next up: Dinner.*7:30 PM, 1 going/ });
  expect(next).toHaveTextContent('Coming up next · Sat 17 Oct 2099Dinner7:30 PM · 1 going · Bankstown');
  await userEvent.click(next);
  expect(actions.onEvent).toHaveBeenCalledWith('event-1');
  // The one already visited is not offered.
  expect(screen.getByRole('button', { name: 'Saved places, 2. Open Cafe Sopra' })).toBeInTheDocument();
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
  const first = screen.getAllByRole('button', { name: /Plan it at/ })[0].getAttribute('aria-label')!;
  await userEvent.click(screen.getByRole('button', { name: 'Another' }));
  const plan = screen.getAllByRole('button', { name: /Plan it at/ })[0];
  expect(plan).not.toHaveAccessibleName(first);
  await userEvent.click(plan);
  expect(actions.onPlan).toHaveBeenCalledWith('saved', places.find((p) => plan.getAttribute('aria-label')!.endsWith(p.name)));
});

it('says so when every saved place has been visited', async () => {
  api.fetchSavedVenues.mockResolvedValue([venue]);
  const actions = props();
  render(<HomeDashboard {...actions} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Find somewhere new' }));
  expect(actions.onDiscover).toHaveBeenCalledOnce();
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
  const asked = await screen.findByRole('button', { name: /Can you make it\?/ });
  expect(asked).toHaveTextContent('2 invites are waiting');
  expect(screen.getByRole('button', { name: /Next up: Karaoke/ })).toBeInTheDocument();
  expect(screen.queryByText('Trivia')).toBeNull();
  await userEvent.click(asked);
  expect(actions.onEvents).toHaveBeenCalledOnce();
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

it('one invitation says what it is and opens it', async () => {
  const beach = { id: 'i1', title: 'Beach day', date: '2099-10-18', location: null, host_name: 'Mia' };
  api.fetchInvitedPlanIds.mockResolvedValue(['i1']);
  api.fetchPlansByIds.mockResolvedValue([beach]);
  api.fetchRsvpsForPlans.mockResolvedValue(new Map([['i1', []]]));
  const actions = props();
  render(<HomeDashboard {...actions} />);
  const asked = await screen.findByRole('button', { name: /Can you make it\?/ });
  expect(asked).toHaveTextContent('Beach day');
  await userEvent.click(asked);
  expect(actions.onEvent).toHaveBeenCalledWith('i1');
});

const shared = { place_id: 's1', name: 'Tenjo', address: '5 Other Street, Redfern NSW 2016', type: 'food', tags: [], lat: -33.9, lon: 151.2, photo_url: 'https://example.com/t.jpg' };

it('The Unsaved tile shows somewhere new, never one I have, with its page or the whole feed one tap away (founder, 27 Dec)', async () => {
  const near = { ...venue, lat: -33.89, lon: 151.2 };
  api.fetchSavedVenues.mockResolvedValue([near]);
  api.fetchForYou.mockResolvedValue([{ ...shared, place_id: 's0', name: near.name, address: near.address }, { ...shared, place_id: 's2', name: 'No photo', photo_url: null }, shared]);
  const actions = props();
  render(<HomeDashboard {...actions} />);
  expect(await screen.findByRole('button', { name: 'The Unsaved. Open Tenjo' })).toHaveTextContent('Redfern');
  await userEvent.click(screen.getByRole('button', { name: 'Discover more' }));
  expect(actions.onDiscover).toHaveBeenCalledOnce();
  expect(screen.queryByRole('dialog')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'The Unsaved. Open Tenjo' }));
  expect(screen.getByRole('dialog', { name: 'Venue page Tenjo' })).toHaveAttribute('data-owned', 'false');
});

it('The Unsaved tile shows another place each time the app is opened or refreshed, not on every visit to Home', async () => {
  api.fetchSavedVenues.mockResolvedValue([{ ...venue, lat: -33.89, lon: 151.2 }]);
  api.fetchForYou.mockResolvedValue(['Tenjo', 'Kobo', 'Modu'].map((name) => ({ ...shared, place_id: name, name })));
  const shown = async () => (await screen.findByRole('button', { name: /^The Unsaved\. Open / })).getAttribute('aria-label');
  const page = render(<HomeDashboard {...props()} />), first = await shown();
  page.unmount();
  render(<HomeDashboard {...props()} />);
  expect(await shown()).toBe(first);
  const seen = new Set([first]);
  for (let i = 0; i < 2; i++) { act(() => { window.dispatchEvent(new Event('online')); }); await waitFor(async () => expect(seen).not.toContain(await shown())); seen.add(await shown()); }
  expect(seen.size).toBe(3);
});

it('The Unsaved tile moves on to another place when a photo is gone for good (founder, 29 Dec)', async () => {
  api.fetchSavedVenues.mockResolvedValue([{ ...venue, lat: -33.89, lon: 151.2 }]);
  api.fetchForYou.mockResolvedValue(['Tenjo', 'Kobo'].map((name) => ({ ...shared, place_id: name, name })));
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('no photo'); }));
  try {
    render(<HomeDashboard {...props()} />);
    const tile = await screen.findByRole('button', { name: 'The Unsaved. Open Tenjo' });
    fireEvent.error(tile.querySelector('img')!);
    expect(await screen.findByRole('button', { name: 'The Unsaved. Open Kobo' })).toBeInTheDocument();
  } finally { vi.unstubAllGlobals(); }
});

it('with nothing from other people, The Unsaved tile shows a place of mine instead of going blank', async () => {
  const mine = Array.from({ length: 8 }, (_, i) => ({ ...venue, id: `m${i}`, name: `Mine ${i}`, address: `${i} Road, Enmore NSW 2042`, lat: -33.9, lon: 151.1, user_id: 'qa', visited: false, photo_url: `https://example.com/${i}.jpg`, created_at: `2026-12-0${i + 1}T00:00:00Z` }));
  api.fetchSavedVenues.mockResolvedValue(mine);
  api.fetchForYou.mockResolvedValue([]);
  const actions = props();
  render(<HomeDashboard {...actions} />);
  const tile = await screen.findByRole('button', { name: /^The Unsaved\. Open Mine/ });
  expect(tile).toHaveTextContent('From your saves');
  await userEvent.click(tile);
  expect(screen.getByRole('dialog', { name: /^Venue page Mine/ })).toHaveAttribute('data-owned', 'true');
});

it('The Unsaved tile does not go blank after looking somewhere with nothing saved (founder, 26 Dec)', async () => {
  localStorage.setItem('unsaved:quick-find:place:qa', JSON.stringify({ source: 'device', coord: { lat: -30, lon: 150 } }));
  api.fetchSavedVenues.mockResolvedValue([{ ...venue, lat: -33.89, lon: 151.2 }]);
  // Nobody saved anything there, only near my own saves.
  api.fetchForYou.mockImplementation(async (at: { lat: number }) => at.lat < -33 ? [shared] : []);
  const first = render(<HomeDashboard {...props()} />);
  expect(await screen.findByRole('button', { name: /Open Tenjo/ })).toHaveTextContent('km away');
  expect(api.fetchForYou).toHaveBeenCalledTimes(2);
  // Nothing at all next time: the last one stays.
  first.unmount();
  api.fetchForYou.mockResolvedValue([]);
  render(<HomeDashboard {...props()} />);
  await waitFor(() => expect(api.fetchForYou.mock.calls.length).toBe(4));
  expect(screen.getByRole('button', { name: /Open Tenjo/ })).toBeInTheDocument();
});

it('swipes the next five plans, then offers all of them, and goes back to the first', async () => {
  api.fetchAllPlans.mockResolvedValue(Array.from({ length: 7 }, (_, i) => ({ ...dinner, id: `p${i + 1}`, title: `Plan ${i + 1}`, date: `2099-10-1${i}` })));
  api.fetchRsvpsForPlans.mockResolvedValue(new Map([['p2', [{ id: 'a', name: 'QA', status: 'in', auth_uid: 'qa' }, { id: 'b', name: 'Mia', status: 'in', auth_uid: 'm' }]]]));
  api.fetchStops.mockResolvedValue([{ time: '19:30' }]);
  const actions = props();
  render(<HomeDashboard {...actions} />);
  await screen.findByRole('button', { name: /Next up: Plan 1/ });
  const next = () => userEvent.click(screen.getByRole('button', { name: 'Next plan' }));
  await next();
  const second = await screen.findByRole('button', { name: /Then: Plan 2.*2 going/ });
  // Me, with my own picture (founder, 26 Dec).
  expect(second.querySelector('img[src="https://example.com/me.jpg"]')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Plan 1/ })).toBeNull();
  await userEvent.click(second);
  expect(actions.onEvent).toHaveBeenCalledWith('p2');
  await next(); await next(); await next(); await next();
  const all = screen.getByRole('button', { name: /See all plans/ });
  expect(all).toHaveTextContent('2 more after these');
  await userEvent.click(all);
  expect(actions.onEvents).toHaveBeenCalledOnce();
  await userEvent.click(screen.getByRole('button', { name: 'Back to the first' }));
  expect(screen.getByRole('button', { name: /Next up: Plan 1/ })).toBeInTheDocument();
});

it('Places swipes the five saved last and not visited, newest first, and plans the one on show', async () => {
  const saves = [1, 2, 3, 4, 5, 6].map((n) => ({ ...venue, id: `v${n}`, name: `Save ${n}`, visited: false, created_at: `2020-01-0${n}T00:00:00Z` }));
  api.fetchSavedVenues.mockResolvedValue([...saves, { ...venue, id: 'been', name: 'Been there', created_at: '2020-02-01T00:00:00Z' }]);
  api.fetchAllPlans.mockResolvedValue([dinner]);
  api.fetchStops.mockResolvedValue([]);
  const actions = props();
  render(<HomeDashboard {...actions} />);
  expect(await screen.findByRole('button', { name: 'Saved places, 7. Open Save 6' })).toHaveTextContent('Saved Jan 2020');
  // One plan: nothing to swipe there.
  expect(screen.queryByRole('button', { name: 'Next plan' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Next saved place' }));
  await userEvent.click(screen.getByRole('button', { name: 'Plan it at Save 5' }));
  expect(actions.onPlan).toHaveBeenCalledWith('saved', saves[4]);
  for (let i = 0; i < 3; i++) await userEvent.click(screen.getByRole('button', { name: 'Next saved place' }));
  expect(screen.getByRole('button', { name: /Open Save 2/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Next saved place' })).toBeNull();
});

it('shows friends, with a request first, and how many saved places were visited, with a tip on a tap anywhere on it (founder, 26 Dec 2026)', async () => {
  const person = (id: string, status: string) => ({ friendship_id: id, user_id: id, display_name: id, username: null, status, direction: 'incoming', created_at: '' });
  api.fetchFriends.mockResolvedValue([person('Mia', 'accepted'), person('Jacky', 'pending')]);
  api.fetchSavedVenues.mockResolvedValue([venue, { ...venue, id: 'venue-2', name: 'Cafe Sopra', visited: false }]);
  render(<HomeDashboard {...props()} />);
  expect(await screen.findByRole('button', { name: 'Friends, 1 request' })).toBeInTheDocument();
  const tile = screen.getByText('Visited').parentElement!;
  expect(tile).toHaveTextContent('Visited1 of 2 saved places');
  const whole = within(tile).getByRole('button', { name: 'Show a tip' });
  expect(whole).toHaveClass('absolute', 'inset-0');
  fireEvent.click(whole);
  expect(within(tile).getByRole('status')).toHaveTextContent(/^Did you know/);
});

it('the week names its plans, and the saved place is not the photo the next plan shows', async () => {
  const today = new Date().toLocaleDateString('en-CA'), cover = 'https://example.com/a.jpg';
  api.fetchAllPlans.mockResolvedValue([{ ...dinner, date: today, cover_url: cover }]);
  api.fetchStops.mockResolvedValue([]);
  api.fetchSavedVenues.mockResolvedValue([{ ...venue, visited: false, photo_url: cover }, { ...venue, id: 'v2', name: 'Cafe Sopra', visited: false, photo_url: 'https://example.com/b.jpg' }]);
  arranged('places:tall', 'next:wide', 'week:small');
  const actions = props();
  render(<HomeDashboard {...actions} />);
  await userEvent.click(await screen.findByRole('button', { name: /^Plans, 1 coming up\. This week: .*Dinner$/ }));
  expect(actions.onEvents).toHaveBeenCalledOnce();
  await waitFor(() => expect(screen.getByRole('button', { name: /^Saved places, 2/ })).toHaveAccessibleName(/Cafe Sopra/));
});

it('has one purple label, on the event, with its dates (founder, 26 Dec)', async () => {
  const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d; }, iso = (n: number) => day(n).toLocaleDateString('en-CA');
  const says = (n: number) => shortDay(day(n));
  api.fetchAllPlans.mockResolvedValue([{ ...dinner, date: iso(-1), end_date: iso(3) }, { ...dinner, id: 'later', title: 'Trivia', date: iso(5) }]);
  api.fetchStops.mockResolvedValue([]);
  api.fetchSavedVenues.mockResolvedValue([{ ...venue, visited: false }]);
  api.fetchMyMemories.mockResolvedValue([album]);
  const { container } = render(<HomeDashboard {...props()} />);
  const tags = async (n: number) => { await waitFor(() => expect(container.querySelectorAll('.venue-label')).toHaveLength(n)); return [...container.querySelectorAll('.venue-label')].map((e) => e.textContent); };
  expect(await tags(2)).toEqual([`On now · until ${says(3)}`, `Coming up · ${says(5)}`]);
  expect(screen.getByRole('button', { name: /^Saved places/ })).toHaveTextContent('Saved placesSupper Club');
  expect(screen.getByRole('button', { name: /^Albums/ })).toHaveTextContent('AlbumsNewtown night');
});

/** Home as someone arranged it on this phone. */
const arranged = (...tiles: string[]) => localStorage.setItem('home-layout:qa', JSON.stringify({ at: 1, tiles }));
const onHome = () => within(screen.getByRole('list', { name: 'On your Home' })).getAllByRole('button', { name: /Change it$/ }).map((b) => b.getAttribute('aria-label')!.replace('. Change it', ''));

it('Edit Home: sizes, moving and taking off are saved at once, on the phone and with the account, and can be undone', async () => {
  api.fetchSavedVenues.mockResolvedValue([venue]);
  render(<HomeDashboard {...props()} editing />);
  await screen.findByRole('list', { name: 'On your Home' });
  const original = ['Next plan, wide', 'Friends, wide', 'Saved places, wide', 'Albums, small', 'The Unsaved, tall', 'Visited, small', 'Rankings, wide'];
  expect(onHome()).toEqual(original);
  // Nothing to go back to yet.
  expect(screen.queryByRole('button', { name: 'Original' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Take Friends off Home' }));
  expect(onHome()).not.toContain('Friends, wide');
  await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(onHome()).toEqual(original);
  // Round through its three sizes, back to wide.
  for (const [size, next] of [['wide', 'small'], ['small', 'tall'], ['tall', 'wide']]) await userEvent.click(screen.getByRole('button', { name: `Saved places is ${size}. Make it ${next}` }));
  await userEvent.click(screen.getByRole('button', { name: 'Saved places, wide. Change it' }));
  await userEvent.click(screen.getByRole('button', { name: 'Move up' }));
  expect(onHome().slice(0, 3)).toEqual(['Next plan, wide', 'Saved places, wide', 'Friends, wide']);
  expect(JSON.parse(localStorage.getItem('home-layout:qa')!).tiles.slice(0, 3)).toEqual(['next:wide', 'places:wide', 'friends:wide']);
  await waitFor(() => expect(api.saveHomeLayout).toHaveBeenCalledWith(expect.objectContaining({ tiles: expect.arrayContaining(['places:wide']) })), { timeout: 2000 });
  await userEvent.click(screen.getByRole('button', { name: 'Original' }));
  expect(onHome()).toEqual(original);
  await userEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(screen.queryByRole('list', { name: 'On your Home' })).toBeNull();
});

it('adds Rankings in the size they choose, with the best three of the newest ranked album', async () => {
  arranged('next:wide', 'places:tall');
  api.fetchSavedVenues.mockResolvedValue([venue]);
  api.fetchMyMemories.mockResolvedValue([{ ...album, item_id: 'ranked', title: 'Best dinners' }]);
  const spot = (name: string) => ({ name, tier: 'S', photo: null, photo_url: null });
  api.fetchAlbumHighlights.mockResolvedValue([{ post_id: 'plain', tiers: true, best: null }, { post_id: 'ranked', tiers: false, best: [spot('Tenjo'), spot('Modu'), spot('Brekkie')] }]);
  const actions = props();
  render(<HomeDashboard {...actions} />);
  const held = await screen.findByRole('button', { name: /^Saved places/ });
  expect(api.fetchAlbumHighlights).not.toHaveBeenCalled();
  fireEvent.contextMenu(held);
  await userEvent.click(screen.getByRole('button', { name: 'Add a widget' }));
  await userEvent.click(screen.getByRole('button', { name: /^Rankings/ }));
  await userEvent.click(screen.getByRole('radio', { name: 'Tall' }));
  await userEvent.click(screen.getByRole('button', { name: 'Add to Home' }));
  expect(onHome()).toContain('Rankings, tall');
  await userEvent.click(screen.getByRole('button', { name: 'Done' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Rankings. Open Best dinners: 1, Tenjo; 2, Modu; 3, Brekkie' }));
  expect(actions.onAlbum).toHaveBeenCalledWith('ranked');
});

it('holding a tile opens Edit Home; its button is in Settings, not here (founder, 26 Dec)', async () => {
  api.fetchSavedVenues.mockResolvedValue([venue]);
  render(<HomeDashboard {...props()} />);
  const tile = await screen.findByRole('button', { name: /^Albums/ });
  expect(screen.queryByRole('button', { name: 'Edit Home' })).toBeNull();
  fireEvent.contextMenu(tile);
  expect(await screen.findByRole('list', { name: 'On your Home' })).toBeInTheDocument();
});

it('our own Home has symbols, not worded buttons, and no week (founder, 26 Dec)', async () => {
  api.fetchSavedVenues.mockResolvedValue([{ ...venue, visited: false, lat: -33.9, lon: 151 }]);
  api.fetchAllPlans.mockResolvedValue([dinner]);
  api.fetchForYou.mockResolvedValue([shared]);
  render(<HomeDashboard {...props()} />);
  for (const name of ['Plan it at Supper Club', 'Add friend']) expect(await screen.findByRole('button', { name })).toHaveTextContent('');
  expect(screen.getByRole('button', { name: /^The Unsaved\. Open / })).toHaveTextContent('The Unsaved');
  expect(screen.queryByRole('button', { name: /^Plans,/ })).toBeNull();
});

it('an empty Home says so, and offers a widget', async () => {
  arranged();
  api.fetchSavedVenues.mockResolvedValue([venue]);
  render(<HomeDashboard {...props()} />);
  await screen.findByText('Your Home is empty');
  await userEvent.click(screen.getByRole('button', { name: 'Add a widget' }));
  expect(await screen.findByRole('dialog', { name: 'Add a widget' })).toBeInTheDocument();
});

it('in Edit Home a tile held still opens its options, and one that is dragged does not', async () => {
  api.fetchSavedVenues.mockResolvedValue([venue]);
  render(<HomeDashboard {...props()} editing />);
  await screen.findByRole('list', { name: 'On your Home' });
  const tile = screen.getByRole('button', { name: 'Albums, small. Change it' });
  fireEvent.pointerDown(tile, { button: 0, clientX: 5, clientY: 5 });
  await waitFor(() => expect(document.querySelector('.home-ghost')).not.toBeNull());
  fireEvent.pointerUp(window);
  expect(document.querySelector('.home-ghost')).toBeNull();
  expect(await screen.findByRole('dialog', { name: 'Albums' })).toBeInTheDocument();
});

it('offers Paste a link until they have saved three places (founder, 2 Jan 2027)', async () => {
  const some = (n: number) => Array.from({ length: n }, (_, i) => ({ ...venue, id: `v${i}`, name: `Place ${i}`, visited: false }));
  api.fetchSavedVenues.mockResolvedValue(some(2));
  const actions = props(), { unmount } = render(<HomeDashboard {...actions} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Paste a link' }));
  expect(actions.onSave).toHaveBeenCalledOnce();
  unmount(); resetCacheForTests();
  api.fetchSavedVenues.mockResolvedValue(some(3));
  render(<HomeDashboard {...props()} />);
  await screen.findByRole('button', { name: /^Saved places, 3/ });
  expect(screen.queryByRole('button', { name: 'Paste a link' })).toBeNull();
});
