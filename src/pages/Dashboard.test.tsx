import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const mocks = vi.hoisted(() => ({ cohosts: [] as { user_id: string; display_name: string }[], user: 'host', date: '2026-12-07', isPublic: true, privateEvent: false, rsvps: [] as unknown[], stops: null as unknown[] | null, removed: [] as { id: string; name: string; removed_at: string }[], letIn: vi.fn(), removeGuest: vi.fn(), setPassword: vi.fn(), updatePlan: vi.fn(), open: undefined as boolean | undefined, shown: false, requests: [] as { user_id: string; name: string; created_at: string }[], answer: vi.fn(), updateStop: vi.fn(), reorder: vi.fn() }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: mocks.user ? { user: { id: mocks.user } } : null, displayName: 'Sam' }) }));
vi.mock('../components/InviteFriendsModal', () => ({ InviteFriendsModal: ({ open, justMade }: { open: boolean; justMade?: boolean }) => open ? <p>{justMade ? 'Who is coming?' : 'Invite'}</p> : null }));
vi.mock('../components/EventShareSheet', () => ({ EventShareSheet: () => null }));
vi.mock('../components/AddToCalendar', () => ({ AddToCalendar: () => <p>Add to Calendar</p> }));
vi.mock('../components/CheckItOut', () => ({ CheckItOut: () => null }));
vi.mock('../lib/supabase', async (original) => { const real = await original<typeof import('../lib/supabase')>(); return { ...real,
  fetchPlan: async () => { if (mocks.privateEvent) throw new real.PrivateEventError(); return { id: 'p1', owner_id: 'host', host_name: 'Robert', title: 'Out with Pho Vien', date: mocks.date, location: 'Melbourne', end_time: null, end_date: null, guests_can_invite: mocks.isPublic, show_to_friends: mocks.shown, ...(mocks.open === undefined ? {} : { open_to_friends: mocks.open }) }; },
  fetchStops: async () => mocks.stops ?? [
    { id: 'pho', name: 'Pho Vien', address: 'Ashfield', time: '19:00:00', sort_order: 0, vibe_link: null },
    { id: 'pork', name: 'Pork Roll', address: 'Dulwich Hill', time: '20:30:00', sort_order: 1, vibe_link: null },
    { id: 'abra', name: 'Abra Grillz', address: 'Ingleburn', time: '18:00:00', sort_order: 2, vibe_link: null }],
  fetchMyMemories: async () => albums.mine, fetchAlbumFacts: async () => albums.facts, fetchAlbumHighlights: async () => [], fetchFriends: async () => [], fetchReadyPlans: async () => [],
  fetchRsvps: async () => mocks.rsvps, fetchSponsoredVenues: async () => [], fetchPlanCohosts: async () => mocks.cohosts,
  fetchJoinRequests: async () => mocks.requests, answerJoinRequest: mocks.answer, removePlanGuest: mocks.removeGuest, fetchRemovedGuests: async () => mocks.removed, letGuestBackIn: mocks.letIn, getPlanPassword: async () => 'tacos', setPlanPassword: mocks.setPassword,
  updatePlan: mocks.updatePlan, updateStop: mocks.updateStop, reorderStops: mocks.reorder, deleteStop: vi.fn() }; });
import { DashboardPage } from './Dashboard';
import { resetCacheForTests, setCacheOwner } from '../lib/cache';
import { keepPage, readPage } from '../lib/keptPages';
const albums = vi.hoisted(() => ({ mine: [] as unknown[], facts: [] as unknown[] }));
vi.mock('../lib/postPhotos', async (real) => ({ ...await real<object>(), postPhotoLinks: async (names: string[]) => names.map((n) => `https://x.example/${n}`) }));

const editPlan = vi.fn();
afterEach(() => { vi.useRealTimers(); });
beforeEach(() => {
  // A few days before the plan: a plan that is over looks different.
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 1, 12)); localStorage.clear(); resetCacheForTests();
  albums.mine = []; albums.facts = [];
  mocks.date = '2026-12-07'; mocks.user = 'host'; mocks.open = undefined; mocks.shown = false; mocks.requests = []; mocks.answer.mockReset(); mocks.cohosts = []; mocks.isPublic = true; mocks.privateEvent = false; mocks.rsvps = []; mocks.removed = []; mocks.stops = null; mocks.letIn.mockReset().mockResolvedValue('password'); mocks.removeGuest.mockReset().mockResolvedValue(undefined); editPlan.mockReset(); localStorage.clear();
  mocks.updatePlan.mockReset().mockImplementation(async (_id, u) => ({ id: 'p1', owner_id: 'host', date: '2026-12-07', location: null, end_time: null, end_date: null, ...u }));
  mocks.updateStop.mockReset().mockImplementation(async (id, u) => ({ id, name: id, address: '', sort_order: 0, vibe_link: null, ...u }));
  mocks.reorder.mockReset().mockResolvedValue(undefined); mocks.setPassword.mockReset().mockResolvedValue(undefined);
});

it('shows stops in time order (founder, 7 Dec)', async () => {
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />);
  const names = (await screen.findAllByRole('heading', { level: 3 })).map((h) => h.textContent);
  expect(names).toEqual(['Abra Grillz', 'Pho Vien', 'Pork Roll']);
});

it('the event name is the page title; the host taps it to rename (founder, 8 Dec)', async () => {
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /Out with Pho Vien, rename/ }));
  const name = screen.getByLabelText('Event name');
  await user.clear(name); await user.type(name, 'Friday feast{Enter}');
  await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: /Friday feast/ })).toBeInTheDocument());
  expect(mocks.updatePlan).toHaveBeenCalledWith('p1', { title: 'Friday feast' });
  expect(screen.queryByText('Event summary')).not.toBeInTheDocument();
});

it('the date card shows the date above the time, and the host edits the meet-up place there', async () => {
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />); const user = userEvent.setup();
  const date = await screen.findByText('Monday 7 December 2026');
  expect(date.compareDocumentPosition(screen.getAllByText(/^6:00/)[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Edit date and time' }));
  expect(screen.queryByLabelText('Event name')).not.toBeInTheDocument();
  const place = screen.getByLabelText(/Meet up/);
  await user.clear(place); await user.type(place, 'Ashfield');
  await user.click(screen.getByRole('button', { name: /^Save$/ }));
  await waitFor(() => expect(mocks.updatePlan).toHaveBeenCalledWith('p1', expect.objectContaining({ location: 'Ashfield' })));
});

it('the top-right button closes the edit card, or saves and closes when something changed (founder, 9 Dec)', async () => {
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Edit date and time' }));
  await user.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('form', { name: 'Edit event details' })).not.toBeInTheDocument();
  expect(mocks.updatePlan).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Edit date and time' }));
  expect(screen.getByRole('button', { name: /^Save$/ })).toBeInTheDocument();
  const place = screen.getByLabelText(/Meet up/);
  await user.clear(place); await user.type(place, 'Ashfield');
  await user.click(screen.getByRole('button', { name: 'Save and close' }));
  await waitFor(() => expect(mocks.updatePlan).toHaveBeenCalledWith('p1', expect.objectContaining({ location: 'Ashfield' })));
  await waitFor(() => expect(screen.queryByRole('form', { name: 'Edit event details' })).not.toBeInTheDocument());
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
  expect(screen.queryByRole('button', { name: 'Edit date and time' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Add or change stops/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^More for/ })).not.toBeInTheDocument();
});

it('a co-host gets the edit controls but cannot manage co-hosts (founder, 7 Dec)', async () => {
  mocks.user = 'friend'; mocks.cohosts = [{ user_id: 'friend', display_name: 'Sam' }];
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />);
  expect(await screen.findByRole('button', { name: 'Edit date and time' })).toBeInTheDocument();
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

it('shows the default photo with the event name, and the host can add their own', async () => {
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />);
  expect(await screen.findByRole('img', { name: 'Two quokkas out together by the harbour' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: /Out with Pho Vien/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add event photo' })).toBeInTheDocument();
});

it('a plan without its own photo shows the first photo among its places, as Home does, with the credit Google asks for (founder, 30 Dec 2026)', async () => {
  const google = (n: number) => `https://lh3.googleusercontent.com/${n}`;
  mocks.stops = [{ id: 'a', name: 'Pho Vien', address: 'Ashfield', time: '18:00:00', sort_order: 0, vibe_link: null, photo_url: null },
    { id: 'b', name: 'Pork Roll', address: 'Dulwich Hill', time: '19:00:00', sort_order: 1, vibe_link: null, photo_url: google(1) },
    { id: 'c', name: 'Abra Grillz', address: 'Ingleburn', time: '20:00:00', sort_order: 2, vibe_link: null, photo_url: google(2) }];
  const { container } = render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />);
  await screen.findByRole('heading', { level: 1, name: /Out with Pho Vien/ });
  const cover = () => container.querySelector<HTMLElement>('.event-cover')!, photo = () => cover().querySelector('img')!;
  expect(photo()).toHaveAttribute('src', google(1));
  expect(within(cover()).getByText('Google Maps')).toBeInTheDocument();
  // It isn't theirs, so there is nothing to remove.
  expect(screen.queryByRole('button', { name: 'More for the event photo' })).not.toBeInTheDocument();
  // An address that stopped working: the next place's photo, and then the quokkas, without a credit.
  fireEvent.error(photo());
  expect(photo()).toHaveAttribute('src', google(2));
  fireEvent.error(photo());
  expect(screen.getByRole('img', { name: 'Two quokkas out together by the harbour' })).toBeInTheDocument();
  expect(within(cover()).queryByText('Google Maps')).not.toBeInTheDocument();
});

it('guests cannot change the photo', async () => {
  mocks.user = 'guest';
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />);
  await screen.findByRole('img', { name: 'Two quokkas out together by the harbour' });
  expect(screen.queryByRole('button', { name: /event photo/ })).not.toBeInTheDocument();
});

it('someone opening the invite link sees the same event page and can RSVP on it (founder, 7 Dec)', async () => {
  mocks.user = '';
  render(<DashboardPage id="p1" />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Out with Pho Vien' })).toBeInTheDocument();
  expect(screen.getByText('Robert')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Are you in?' })).toBeInTheDocument();
  expect(screen.getByLabelText('Your name')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Edit date and time' })).not.toBeInTheDocument();
  // Public: guests can pass the link on; in-app invites need an account.
  expect(screen.getByRole('button', { name: /Share this plan/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Invite friends' })).not.toBeInTheDocument();
});

it('a private event hides sharing and inviting from guests', async () => {
  mocks.user = 'guest'; mocks.isPublic = false;
  render(<DashboardPage id="p1" onBack={vi.fn()} />);
  await screen.findByRole('heading', { level: 1, name: 'Out with Pho Vien' });
  expect(screen.queryByRole('button', { name: /Share/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Invite friends' })).not.toBeInTheDocument();
});

it('signed-in guests of a public event can invite in-app friends', async () => {
  mocks.user = 'guest';
  render(<DashboardPage id="p1" onBack={vi.fn()} />);
  expect(await screen.findByRole('button', { name: 'Invite friends' })).toBeInTheDocument();
  expect(screen.getByText(/Answering as/)).toHaveTextContent('Sam');
  // The orange button at the end says so too, and opens the same window (founder, 30 Dec 2026).
  expect(screen.queryByRole('button', { name: /Share this plan/ })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Invite friends' })); expect(screen.getByText('Invite', { selector: 'p' })).toBeInTheDocument();
});

it('only the host chooses public or private, and it saves', async () => {
  const user = userEvent.setup();
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />);
  const toggle = await screen.findByRole('switch', { name: 'Private event' });
  expect(toggle).toHaveAttribute('aria-checked', 'false');
  expect(toggle).toHaveTextContent('Public');
  await user.click(toggle);
  await waitFor(() => expect(mocks.updatePlan).toHaveBeenCalledWith('p1', { guests_can_invite: false }));
  expect(toggle).toHaveTextContent('Private');
  expect(screen.getByText(/Now private/)).toBeInTheDocument();
  // Going private pops up the password window (founder, 8 Dec).
  expect(await screen.findByRole('dialog', { name: 'Event password' })).toBeInTheDocument();
  await user.type(screen.getByRole('textbox', { name: 'Event password' }), 'tacos2026');
  await user.click(screen.getByRole('button', { name: 'Save password' }));
  await waitFor(() => expect(mocks.setPassword).toHaveBeenCalledWith('p1', 'tacos2026'));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  // No explanation paragraphs stay on the page.
  expect(screen.queryByText(/They sign in to see it/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Co-hosts can change the details/)).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Are you in?' })).not.toBeInTheDocument();
});

it('a private event opened without an invite shows only that it is private', async () => {
  mocks.user = ''; mocks.privateEvent = true;
  render(<DashboardPage id="p1" />);
  expect(await screen.findByText('This event is private')).toBeInTheDocument();
  expect(screen.queryByText('Out with Pho Vien')).not.toBeInTheDocument();
});

it('guests never see the public or private choice', async () => {
  mocks.user = 'guest';
  render(<DashboardPage id="p1" onBack={vi.fn()} />);
  await screen.findByRole('heading', { level: 1, name: 'Out with Pho Vien' });
  expect(screen.queryByRole('switch', { name: 'Private event' })).not.toBeInTheDocument();
});

const guests = () => [
  { id: 'r0', plan_id: 'p1', name: 'Robert', status: 'in', is_host: true, created_at: '' },
  { id: 'r1', plan_id: 'p1', name: 'Kim', status: 'in', is_host: false, created_at: '' }];

it('on a private event, a co-host removes a guest after confirming (founder, 8 Dec)', async () => {
  mocks.user = 'friend'; mocks.cohosts = [{ user_id: 'friend', display_name: 'Sam' }]; mocks.isPublic = false; mocks.rsvps = guests();
  const user = userEvent.setup();
  render(<DashboardPage id="p1" onBack={vi.fn()} />);
  expect(await screen.findByText('Kim')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'More for Robert' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'More for Kim' }));
  await user.click(await screen.findByRole('button', { name: 'Remove from this event' }));
  const sure = within(await screen.findByRole('dialog', { name: 'Remove Kim?' }));
  expect(mocks.removeGuest).not.toHaveBeenCalled();
  await user.click(sure.getByRole('button', { name: 'Remove from this event' }));
  await waitFor(() => expect(mocks.removeGuest).toHaveBeenCalledWith('r1'));
  expect(screen.queryByText('Kim')).not.toBeInTheDocument();
  // Co-hosts never see the password.
  await userEvent.setup().click(screen.getByRole('button', { name: 'Edit date and time' }));
  expect(screen.queryByLabelText(/Event password/)).not.toBeInTheDocument();
});

it('lists somebody once who answered on two phones, and removes every answer they gave (founder, 30 Dec 2026)', async () => {
  mocks.user = 'friend'; mocks.cohosts = [{ user_id: 'friend', display_name: 'Sam' }]; mocks.isPublic = false;
  mocks.rsvps = [...guests(), { id: 'k1', plan_id: 'p1', name: 'Mel', status: 'maybe', auth_uid: 'mel', created_at: '2026-12-01' }, { id: 'k2', plan_id: 'p1', name: 'Mel', status: 'in', auth_uid: 'mel', created_at: '2026-12-02' }] as never;
  const user = userEvent.setup();
  render(<DashboardPage id="p1" onBack={vi.fn()} />);
  expect(await screen.findByText('3/3 confirmed')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'More for Mel' }));
  await user.click(await screen.findByRole('button', { name: 'Remove from this event' }));
  await user.click(within(await screen.findByRole('dialog', { name: 'Remove Mel?' })).getByRole('button', { name: 'Remove from this event' }));
  await waitFor(() => expect(mocks.removeGuest).toHaveBeenCalledWith('k2'));
  expect(mocks.removeGuest).toHaveBeenCalledWith('k1');
  expect(screen.queryByText('Mel')).not.toBeInTheDocument();
});

it('public events and guests have no remove buttons', async () => {
  mocks.rsvps = guests();
  const { unmount } = render(<DashboardPage id="p1" onBack={vi.fn()} />);
  await screen.findByText('Kim');
  expect(screen.queryByRole('button', { name: 'More for Kim' })).not.toBeInTheDocument();
  unmount();
  mocks.user = 'guest'; mocks.isPublic = false;
  render(<DashboardPage id="p1" onBack={vi.fn()} />);
  await screen.findByText('Kim');
  expect(screen.queryByRole('button', { name: 'More for Kim' })).not.toBeInTheDocument();
});

it("the host changes a private event's password from the date card's pencil, not on the page (founder, 8 Dec)", async () => {
  mocks.isPublic = false;
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Edit date and time' }));
  const field = screen.getByLabelText(/Event password/);
  await waitFor(() => expect(field).toHaveValue('tacos'));
  await user.clear(field); await user.type(field, 'nachos');
  await user.click(screen.getByRole('button', { name: /^Save$/ }));
  await waitFor(() => expect(mocks.setPassword).toHaveBeenCalledWith('p1', 'nachos'));
  await waitFor(() => expect(screen.queryByText('nachos')).not.toBeInTheDocument());
  expect(screen.queryByText('tacos')).not.toBeInTheDocument();
});

it('an older 5-letter password does not stop the host saving other changes (founder, 9 Dec: minimum is now 6)', async () => {
  mocks.isPublic = false;
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Edit date and time' }));
  await waitFor(() => expect(screen.getByLabelText(/Event password/)).toHaveValue('tacos'));
  await user.click(screen.getByRole('button', { name: /^Save$/ }));
  await waitFor(() => expect(mocks.updatePlan).toHaveBeenCalled());
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(mocks.setPassword).not.toHaveBeenCalled();
});

it('the host lets a removed guest back in from the Removed list (founder, 9 Dec)', async () => {
  mocks.isPublic = false; mocks.rsvps = guests();
  mocks.removed = [{ id: 'x1', name: 'Alex', removed_at: '' }, { id: 'x2', name: 'Gina', removed_at: '' }];
  mocks.letIn.mockImplementation(async (id: string) => (id === 'x2' ? 'account' : 'password'));
  const user = userEvent.setup();
  render(<DashboardPage id="p1" onBack={vi.fn()} />);
  await user.click(await screen.findByRole('button', { name: 'Let Alex back in' }));
  expect(mocks.letIn).toHaveBeenCalledWith('x1');
  expect(await screen.findByText('Alex can open the event again with the password.')).toHaveAttribute('role', 'status');
  expect(screen.queryByRole('button', { name: 'Let Alex back in' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Let Gina back in' }));
  expect(await screen.findByText('Gina is invited again.')).toBeInTheDocument();
  expect(screen.queryByText('Removed')).not.toBeInTheDocument();
});

it('public events show no Removed list', async () => {
  mocks.rsvps = guests(); mocks.removed = [{ id: 'x1', name: 'Alex', removed_at: '' }];
  render(<DashboardPage id="p1" onBack={vi.fn()} />);
  await screen.findByText('Kim');
  expect(screen.queryByRole('button', { name: /Let Alex back in/ })).not.toBeInTheDocument();
});

it('an event with no date yet says so, with no countdown or calendar, until the host picks one (founder, 17 Dec)', async () => {
  mocks.date = '2099-12-31';
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />); const user = userEvent.setup();
  expect(await screen.findByText('Date to be decided')).toBeInTheDocument();
  expect(screen.queryByText(/^In \d+ day|Add to Calendar|2099/)).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Pick a date' }));
  const { fireEvent } = await import('@testing-library/react');
  expect(screen.getByLabelText(/^Date/)).toHaveValue('');
  fireEvent.change(screen.getByLabelText(/^Date/), { target: { value: '2027-01-09' } });
  await user.click(screen.getByRole('button', { name: /^Save$/ }));
  expect(await screen.findByText('Saturday 9 January 2027')).toBeInTheDocument();
  expect(screen.getByText(/^In \d+ days$/)).toBeInTheDocument();
  expect(screen.getByText('Add to Calendar')).toBeInTheDocument();
});

it('a guest of an event with no date yet cannot pick one', async () => {
  mocks.date = '2099-12-31'; mocks.user = 'guest';
  render(<DashboardPage id="p1" onBack={vi.fn()} />);
  expect(await screen.findByText('Date to be decided')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Pick a date' })).toBeNull();
});

it('the host chooses whether friends see a public event in Discover; a private one never offers it (founder, 17 Dec)', async () => {
  const { unmount } = render(<DashboardPage id="p1" onEditPlan={editPlan} />);
  const show = await screen.findByRole('switch', { name: 'Show friends in Discover' });
  expect(show).not.toBeChecked();
  await userEvent.click(show);
  expect(mocks.updatePlan).toHaveBeenCalledWith('p1', { show_to_friends: true });
  unmount();
  mocks.isPublic = false;
  render(<DashboardPage id="p1" onEditPlan={editPlan} />);
  await screen.findAllByText('Pho Vien');
  expect(screen.queryByRole('switch', { name: 'Show friends in Discover' })).toBeNull();
});

it('an event shown before friends could open plans stays name only until its host says so (founder, 17 Dec)', async () => {
  mocks.open = false; mocks.shown = true;
  render(<DashboardPage id="p1" onEditPlan={editPlan} />);
  expect(await screen.findByText(/its name and day, nothing else/)).toBeInTheDocument();
  expect(mocks.updatePlan).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Let them open it and ask to join' }));
  expect(mocks.updatePlan).toHaveBeenCalledWith('p1', { show_to_friends: true, open_to_friends: true });
});

it('the host answers people who asked to join; guests never see them', async () => {
  mocks.requests = [{ user_id: 'mia', name: 'Mia', created_at: '2026-12-01' }, { user_id: 'jo', name: 'Jo', created_at: '2026-12-01' }];
  const { unmount } = render(<DashboardPage id="p1" onEditPlan={editPlan} />);
  mocks.answer.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  await userEvent.click(await screen.findByRole('button', { name: 'Let Mia in' }));
  expect(await screen.findByText(/could not be saved. Try again/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Let Mia in' }));
  expect(await screen.findByText(/Mia is invited/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Not this time, Jo' }));
  expect(mocks.answer.mock.calls.slice(1)).toEqual([['p1', 'mia', true], ['p1', 'jo', false]]);
  unmount();
  mocks.user = 'guest';
  render(<DashboardPage id="p1" onEditPlan={editPlan} />);
  await screen.findAllByText('Pho Vien');
  expect(screen.queryByRole('region', { name: 'Asked to join' })).toBeNull();
});

it('a plan over several days has a heading, numbers and directions for each day (founder, 17 Dec)', async () => {
  const stop = (id: string, day: number, sort_order: number) => ({ id, name: id, address: `${id} St`, time: '00:00:00', time_set: false, day, sort_order, vibe_link: null });
  mocks.date = '2027-01-04';
  mocks.stops = [stop('Temple', 1, 0), stop('Ramen', 1, 1), stop('Onsen', 3, 2)];
  render(<DashboardPage id="p1" onEditPlan={editPlan} />);
  expect(await screen.findByRole('heading', { name: 'Day 1 · Mon 4 Jan' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Day 3 · Wed 6 Jan' })).toBeInTheDocument();
  // Side by side since 22 Dec: a day with nothing on it has its place in the row too.
  expect(within(screen.getByRole('region', { name: /^Day 2/ })).getByText('A free day to explore.')).toBeInTheDocument();
  const tabs = within(screen.getByRole('group', { name: 'Days' })).getAllByRole('button');
  expect(tabs.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
  await userEvent.click(tabs[2]);
  expect(tabs[2]).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('link', { name: 'Directions for day 1' })).toHaveAttribute('href', expect.stringContaining('Ramen'));
  expect(screen.getByRole('link', { name: 'Directions for day 1' }).getAttribute('href')).not.toContain('Onsen');
});

it('a stop with a name but no address is still on the Maps route (regression, 22 Dec: Wentworth Park was left out)', async () => {
  const stop = (name: string, address: string, sort_order: number) => ({ id: name, name, address, time: '00:00:00', time_set: false, day: 1, sort_order, vibe_link: null });
  mocks.stops = [stop('Wentworth park', '', 0), stop('23 Mitchell St', '23 Mitchell St, Glebe NSW 2037', 1)];
  render(<DashboardPage id="p1" onEditPlan={editPlan} />);
  const params = new URL((await screen.findByRole('link', { name: 'Directions' })).getAttribute('href')!).searchParams;
  expect(params.get('origin')).toBeNull();
  expect(params.get('waypoints')).toBe('Wentworth park');
  expect(params.get('destination')).toBe('23 Mitchell St, Glebe NSW 2037');
});

const comes = (first: HTMLElement, second: HTMLElement) => !!(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
it('before the day: how long to go, then the plan; a guest who has not answered does that first (founder, 26 Dec)', async () => {
  const { unmount } = render(<DashboardPage id="p1" onEditPlan={editPlan} />);
  expect(await screen.findByText('In 6 days')).toBeInTheDocument();
  expect(comes(screen.getByRole('heading', { name: 'The plan' }), screen.getByRole('heading', { name: 'RSVP' }))).toBe(true);
  unmount();
  mocks.user = 'guest';
  render(<DashboardPage id="p1" />);
  expect(comes(await screen.findByRole('heading', { name: 'RSVP' }), screen.getByRole('heading', { name: 'The plan' }))).toBe(true);
});

it('after the day: start its album or go again, and see who went, with nothing left to answer (founder, 26 Dec)', async () => {
  vi.setSystemTime(new Date(2026, 11, 10, 12)); mocks.rsvps = [...guests(), { id: 'r2', plan_id: 'p1', name: 'Lee', status: 'declined', created_at: '' }];
  const again = vi.fn();
  render(<DashboardPage id="p1" onEditPlan={editPlan} onAlbum={vi.fn()} onAgain={again} />);
  expect(await screen.findByRole('button', { name: 'Start the album' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Who went' })).toBeInTheDocument();
  expect(screen.getByText('Kim')).toBeInTheDocument();
  expect(screen.queryByText('Lee')).toBeNull();
  expect(screen.queryByRole('button', { name: /Invite friends|Add or change stops/ })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: /^Go again/ }));
  expect(again).toHaveBeenCalledWith(expect.objectContaining({ name: 'Abra Grillz' }), [expect.objectContaining({ name: 'Pho Vien' }), expect.objectContaining({ name: 'Pork Roll' })]);
});

it('after the day: the album made from it comes first, and opens (founder, 26 Dec)', async () => {
  vi.setSystemTime(new Date(2026, 11, 10, 12));
  albums.mine = [{ item_id: 'a1', user_id: 'host', display_name: 'Sam', kind: 'post', title: 'Pho night', name: 'Pho Vien', happened_at: '2026-12-08T10:00:00Z', is_own: true, shared: true, people: [], stops: [], photos: [], album: [{ id: 'ph1', photo: 'host/1.jpg' }] }];
  albums.facts = [{ post_id: 'a1', day: '2026-12-07T10:00:00Z', plan_id: 'p1' }];
  const onAlbum = vi.fn();
  render(<DashboardPage id="p1" onAlbum={onAlbum} />);
  await userEvent.click(await screen.findByRole('button', { name: /^Open Pho night/ }));
  expect(onAlbum).toHaveBeenCalledWith('a1');
  expect(screen.getByLabelText('Add photos to Pho night')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Start the album' })).toBeNull();
});

const keptEvent = { plan: { id: 'p1', owner_id: 'host', host_name: 'Robert', title: 'Last copy', date: '2026-12-07', location: 'Melbourne' }, stops: [], rsvps: [], cohosts: [] };

// Founder, 29 Dec 2026: opening an event again shows what it had straight away.
it('shows the last copy of an event straight away, to read only, then the fresh one', async () => {
  setCacheOwner('host'); keepPage('event', 'p1', 'host', keptEvent);
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />);
  expect(screen.getByRole('heading', { level: 1, name: /Last copy/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Edit date and time' })).toBeNull();
  expect(await screen.findByRole('heading', { level: 1, name: /Out with Pho Vien/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Edit date and time' })).toBeInTheDocument();
  await waitFor(() => expect(readPage<typeof keptEvent>('event', 'p1', 'host')?.plan.title).toBe('Out with Pho Vien'));
});

it('an event that has since been locked is hidden, and its copy is dropped', async () => {
  mocks.user = 'guest'; setCacheOwner('guest'); keepPage('event', 'p1', 'guest', keptEvent); mocks.privateEvent = true;
  render(<DashboardPage id="p1" onBack={vi.fn()} />);
  await waitFor(() => expect(screen.queryByRole('heading', { level: 1, name: /Last copy/ })).toBeNull());
  expect(readPage('event', 'p1', 'guest')).toBeUndefined();
});

it('never shows one person the copy kept for another', () => {
  setCacheOwner('host'); keepPage('event', 'p1', 'host', keptEvent); mocks.user = 'guest';
  render(<DashboardPage id="p1" onBack={vi.fn()} />);
  expect(screen.queryByText(/Last copy/)).toBeNull();
});

it('a plan that was just made asks once who is coming (founder, 30 Dec 2026)', async () => {
  sessionStorage.setItem('unsaved:ask-who', 'p1');
  const first = render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />);
  expect(await screen.findByText('Who is coming?')).toBeInTheDocument();
  first.unmount();
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />);
  await screen.findByText('Pho Vien'); expect(screen.queryByText('Who is coming?')).toBeNull();
});

it('an answer that comes in while the page is open shows by itself', async () => {
  mocks.rsvps = [{ id: 'r1', plan_id: 'p1', name: 'Robin', status: 'in' }];
  render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />);
  expect(await screen.findByText('1/1 confirmed')).toBeInTheDocument();
  mocks.rsvps = [{ id: 'r1', plan_id: 'p1', name: 'Robin', status: 'maybe' }];
  // Coming back to the page reads it at once; while it stays open it is every 15 seconds.
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(await screen.findByText('Maybe')).toBeInTheDocument();
});

describe('people without the app only hear through the link (founder, 30 Dec 2026)', () => {
  const guest = { id: 'g', plan_id: 'p1', name: 'Mia', status: 'in', auth_uid: null }, friend = { id: 'f', plan_id: 'p1', name: 'Robin', status: 'in', auth_uid: 'robin' };
  const pickDay = async (day: string, open: string) => {
    render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />); const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: open }));
    fireEvent.change(screen.getByLabelText(/^Date/), { target: { value: day } });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.updatePlan).toHaveBeenCalled());
    return user;
  };
  beforeEach(() => { mocks.updatePlan.mockImplementation(async (_id, u) => ({ id: 'p1', owner_id: 'host', title: 'Out', date: mocks.date, location: 'Melbourne', end_time: null, end_date: null, ...u })); });

  it('the host sees who waits for a date, and picking one offers the link again', async () => {
    mocks.date = '2099-12-31'; mocks.rsvps = [guest, friend];
    const user = await pickDay('2026-12-12', 'Pick a date');
    const ask = within(await screen.findByRole('dialog', { name: 'Date set. Send the link again?' }));
    expect(ask.getByText(/Mia answered without it/)).toBeInTheDocument(); expect(ask.queryByText(/Robin/)).toBeNull();
    await user.click(ask.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('dialog', { name: /Send the link again/ })).toBeNull();
  });
  it('moving a plan asks only when somebody answered without the app', async () => {
    mocks.rsvps = [friend]; await pickDay('2026-12-12', 'Edit date and time');
    await screen.findByText('Saturday 12 December 2026'); expect(screen.queryByRole('dialog', { name: 'Send the link again?' })).toBeNull();
  });
  it('and then it names them', async () => {
    mocks.rsvps = [friend, guest]; await pickDay('2026-12-12', 'Edit date and time');
    expect(await screen.findByRole('dialog', { name: 'Send the link again?' })).toHaveTextContent('Mia answered without it');
  });
  it('says how many are waiting', async () => {
    mocks.date = '2099-12-31'; mocks.rsvps = [guest, friend]; render(<DashboardPage id="p1" onBack={vi.fn()} onEditPlan={editPlan} />);
    expect(await screen.findByText('2 people are in and waiting for a date.')).toBeInTheDocument();
  });
});
