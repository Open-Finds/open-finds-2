import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { describeItem, DONE_MS, putInInbox, readInbox, removeFromInbox, SEARCH_LIMIT_MS, storedResult } from './aiSaveInbox';
import { NotificationsPage } from '../pages/Notifications';
import { AiSaveDialog } from '../components/AiSaveDialog';
import { UserFacingError } from './openai';

const mocks = vi.hoisted(() => ({ identify: vi.fn(), save: vi.fn() }));
vi.mock('./supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: 'me' } } } }) } },
  fetchNotifications: async () => [], markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn(), updateSavedVenue: vi.fn(), fetchPublicVenue: async () => null,
}));
vi.mock('./apiKeys', async original => ({ ...(await original<typeof import('./apiKeys')>()), fetchPlacePhoto: async () => null, fetchVenuePhoto: async () => null }));
vi.mock('./aiSave', () => ({ identifySharedVenue: mocks.identify, saveSharedVenue: mocks.save, shareRecommendationOrigin: () => null }));
vi.mock('./aiSaveResults', async original => ({ ...(await original<typeof import('./aiSaveResults')>()), recordAiSaveResult: async () => true }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'me' } }, refreshProfile: vi.fn() }) }));

const link = 'https://www.tiktok.com/@a/video/1';
const venue = { name: 'Test Cafe', address: '1 Test St', type: 'food' as const, link, lat: 1, lon: 2 };
const result = { venue, candidates: [{ ...venue, order: 1, tags: [] }] };

beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); });

it('keeps a finished result for this account with no time limit, until it is removed', async () => {
  await putInInbox({ link, at: Date.now() - 400 * 24 * 60 * 60 * 1000, finished: true, result });
  expect(readInbox('me')).toHaveLength(1);
  expect(readInbox('someone-else')).toEqual([]);
  expect(describeItem(readInbox('me')[0])).toMatchObject({ title: 'Test Cafe', ready: true });
  await removeFromInbox(link);
  expect(readInbox('me')).toEqual([]);
});

it('says a search is running, then that it did not finish, and keeps a readable problem', async () => {
  const at = Date.now();
  expect(describeItem({ link, at, finished: false }, at + 1000).ready).toBe(false);
  expect(describeItem({ link, at, finished: false }, at + SEARCH_LIMIT_MS + 1).title).toBe("AI Save didn't finish");
  await putInInbox({ link, at, finished: true, result: { candidates: [], issue: { stage: 'identify', retryable: true, cause: new UserFacingError('Could not read it.') } } });
  const [item] = readInbox('me');
  expect(describeItem(item).title).toBe('No venue found');
  expect(storedResult(item)?.issue?.cause).toEqual(new UserFacingError('Could not read it.'));
});

it('lists the result in Notifications, to open or remove', async () => {
  await putInInbox({ link, at: Date.now(), finished: true, result });
  const open = vi.fn();
  await act(async () => { render(<NotificationsPage onBack={vi.fn()} onOpenFriends={vi.fn()} onOpenAiSave={open} />); });
  expect(screen.queryByText('No notifications yet.')).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('Test Cafe'));
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ link }));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Remove Test Cafe' })); });
  expect(screen.getByText('No notifications yet.')).toBeInTheDocument();
});

it('reopens a stored result without searching again, and clears it only once saved', async () => {
  await putInInbox({ link, at: Date.now(), finished: true, result });
  mocks.save.mockResolvedValue({ ...venue, id: 'saved' });
  await act(async () => { render(<AiSaveDialog link={link} stored={readInbox('me')[0]} onClose={vi.fn()} onPlan={vi.fn()} />); });
  expect(mocks.identify).not.toHaveBeenCalled();
  expect(mocks.save).not.toHaveBeenCalled();
  expect(readInbox('me')).toHaveLength(1);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save Venue' })); });
  expect(readInbox('me')).toEqual([]);
});

// Closing to check Google Maps lost the unsaved venues once any one of them had been saved (phone report, 1 Dec).
const rows = ['Alpha', 'Beta'].map(name => ({ venue: { ...venue, name }, verified: true }));
const open = async (stored?: Parameters<typeof AiSaveDialog>[0]['stored']) => {
  let view!: ReturnType<typeof render>;
  await act(async () => { view = render(<AiSaveDialog link={link} stored={stored} onClose={vi.fn()} onPlan={vi.fn()} />); });
  return view;
};
const box = (name: string) => screen.getByRole('checkbox', { name: `Save ${name}` });
const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
const saveOnlyAlpha = async () => {
  mocks.identify.mockResolvedValue({ rows, candidates: [] });
  mocks.save.mockImplementation(async (details: { name: string }) => ({ ...details, id: `id-${details.name}` }));
  const view = await open();
  fireEvent.click(box('Beta'));
  await press('Save selected (1)');
  view.unmount();
};

it('keeps a list under Notifications while venues are left to save, and reopens it with what was saved', async () => {
  await saveOnlyAlpha();
  const [item] = readInbox('me');
  expect(describeItem(item)).toMatchObject({ title: '1 of 2 venues still to save', ready: true });
  mocks.identify.mockClear();
  await open(item);
  expect(mocks.identify).not.toHaveBeenCalled();
  expect(box('Alpha')).toBeDisabled();
  expect(screen.getByText('Saved to My Venues')).toBeInTheDocument();
  expect(screen.getByText('Not finished? You can close this. It waits under Notifications.')).toBeInTheDocument();
  await press('Save selected (1)');
  expect(mocks.save).toHaveBeenCalledTimes(2);
  expect(screen.queryByText(/It waits under Notifications/)).not.toBeInTheDocument();
});

// Sharing one venue and leaving lost the list, so the other could not be shared (founder, 23 Dec 2026).
it('keeps a list for a day after every venue is saved, so each can still be shared', async () => {
  mocks.identify.mockResolvedValue({ rows, candidates: [] });
  mocks.save.mockImplementation(async (details: { name: string }) => ({ ...details, id: `id-${details.name}` }));
  const view = await open();
  await press('Save selected (2)');
  expect(screen.getByText('All saved. This list stays under Notifications for a day.')).toBeInTheDocument();
  view.unmount();
  const [item] = readInbox('me');
  expect(describeItem(item)).toMatchObject({ title: '2 venues saved', ready: true });
  mocks.identify.mockClear();
  const again = await open(item);
  expect(mocks.identify).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Quick Share Beta' })).toBeInTheDocument();
  // Opening it again does not start the day again.
  await press('Close');
  again.unmount();
  expect(readInbox('me')[0].doneAt).toBe(item.doneAt);
  const now = vi.spyOn(Date, 'now').mockReturnValue(item.doneAt! + DONE_MS);
  expect(readInbox('me')).toEqual([]);
  now.mockRestore();
});

it('opens the same list when the link is shared again, without searching again', async () => {
  await saveOnlyAlpha();
  mocks.identify.mockClear();
  await open();
  expect(mocks.identify).not.toHaveBeenCalled();
  expect(screen.getByText('Saved to My Venues')).toBeInTheDocument();
});

it('remembers an accepted suggestion and a rating when closed', async () => {
  const unsure = { venue: { ...venue, name: 'Gamma', address: 'Sydney', lat: null, lon: null }, verified: false,
    suggestion: { name: 'Gamma Cafe', address: '3 Test St', lat: 3, lon: 4, type: 'food' } };
  mocks.identify.mockResolvedValue({ rows: [unsure, rows[1]], candidates: [] });
  const view = await open();
  await press('Yes, use this: Gamma Cafe');
  await press('Wrong venue? Beta');
  view.unmount();
  await open(readInbox('me')[0]);
  expect(box('Gamma Cafe')).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByRole('button', { name: 'Undo: Beta is not wrong' })).toBeInTheDocument();
});

it('puts a new search in Notifications as soon as it starts, then its result', async () => {
  let finish!: (value: typeof result) => void;
  mocks.identify.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  await act(async () => { render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} />); });
  expect(readInbox('me')).toMatchObject([{ link, finished: false }]);
  await act(async () => finish(result));
  expect(readInbox('me')).toMatchObject([{ link, finished: true, result: { venue: { name: 'Test Cafe' } } }]);
});

it('names a venue the post mentions that still needs checking, instead of saying none was found', () => {
  const item = { link, at: Date.now(), finished: true, result: {
    candidates: [{ name: 'SEAR by Tungthit', address: '', type: 'food', order: 1, tags: [] }],
    issue: { stage: 'verify', retryable: false, reason: 'needs_review' },
  } } as unknown as Parameters<typeof describeItem>[0];
  expect(describeItem(item)).toMatchObject({ title: 'SEAR by Tungthit', ready: true });
});
