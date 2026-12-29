import { act, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { VenuePage } from './VenuePage';
import { resetCacheForTests, setCacheOwner } from '../lib/cache';
import { keepPage } from '../lib/keptPages';
import { pendingVenueAction, rememberVenueAction } from '../lib/pendingVenue';

const mocks = vi.hoisted(() => ({ read: vi.fn(), place: vi.fn(), details: vi.fn(), mine: vi.fn() }));
vi.mock('../lib/aiSave', () => ({ readPublicVenue: mocks.read, shareRecommendationOrigin: () => 'https://share.example' }));
vi.mock('../lib/shareOrigin', () => ({ shareRecommendationOrigin: () => 'https://share.example' }));
vi.mock('../lib/supabase', () => ({ fetchPublicVenue: mocks.place, fetchSavedVenue: vi.fn(), fetchMySaveOf: mocks.mine, fetchSavedVenues: vi.fn().mockResolvedValue([]) }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'me' } } }) }));
vi.mock('./Login', () => ({ LoginPage: () => null }));
vi.mock('../components/VenueDetails', () => ({
  VenueDetails: (props: { venue: { name: string } }) => { mocks.details(props); return <h1>{props.venue.name}</h1>; },
}));

const id = '497dfa0b-29bf-446d-a272-f8a9211d53bd';
beforeEach(() => { localStorage.clear(); resetCacheForTests(); vi.clearAllMocks(); mocks.mine.mockResolvedValue(null); });

// Regression: Quick Share links opened an older, basic page.
it('opens a Quick Share link as the venue page, which shares the same link on', async () => {
  mocks.read.mockResolvedValue({ name: 'Cafe', address: '1 Main St', type: 'food', link: 'javascript:alert(1)' });
  render(<VenuePage id={id} quickShare unverified signedIn={false} onClose={() => {}} />);
  expect(await screen.findByRole('heading', { name: 'Cafe' })).toBeInTheDocument();
  expect(mocks.place).not.toHaveBeenCalled();
  const props = mocks.details.mock.lastCall![0];
  expect(props.owned).toBe(false);
  expect(props.venue.link).toBeNull();
  expect(props.notice).toBe('Address not checked yet. Confirm it before you go.');
  expect(props.shareUrl).toMatch(new RegExp(`^https://share\\.example/v(enue)?/${id}\\?u=1$`));
  // Logging in from here comes back to this link, not to a saved venue's page.
  props.onLoginRequired('save');
  expect(pendingVenueAction()).toEqual({ id, action: 'save', path: `/venue/${id}?u=1` });
});

it('says so when the Quick Share link no longer exists', async () => {
  mocks.read.mockResolvedValue(null);
  render(<VenuePage id={id} quickShare signedIn={false} onClose={() => {}} />);
  expect(await screen.findByText('This venue isn’t available')).toBeInTheDocument();
});

it('only returns to a Quick Share path, never another address', () => {
  rememberVenueAction(id, 'plan', 'https://evil.example');
  expect(pendingVenueAction()).toEqual({ id, action: 'plan' });
});

// A saved venue's page asks "Is this address correct?" (AddressCheck); a Quick Share link keeps its own warning.
it('asks whether the address is correct on a saved venue page, not on a Quick Share link', async () => {
  mocks.place.mockResolvedValue({ id, name: 'Wildflower track', address: 'Fitzroy Falls, New South Wales', type: 'outdoors', link: null, lat: null, lon: null, tags: [], photo_url: null, is_mine: false });
  render(<VenuePage id={id} signedIn={false} onClose={() => {}} />);
  expect(await screen.findByRole('heading', { name: 'Wildflower track' })).toBeInTheDocument();
  const props = mocks.details.mock.lastCall![0];
  expect(props.checkAddress).toBe(true);
  expect(props.notice).toBeUndefined();
});

it('opens a suggestion as its own page, and Back returns to the one before', async () => {
  mocks.place.mockResolvedValue({ id, name: 'Cafe', address: '1 Main St', type: 'food', link: null, lat: 1, lon: 1, tags: [], photo_url: null, is_mine: false });
  const onClose = vi.fn();
  const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
  render(<VenuePage id={id} signedIn={false} onClose={onClose} />);
  await screen.findByRole('heading', { name: 'Cafe' });
  mocks.details.mock.lastCall![0].onOpenVenue({ id });
  expect(window.location.hash).toBe(`#/place/${id}`);
  mocks.details.mock.lastCall![0].onClose();
  expect(back).toHaveBeenCalledOnce();
  mocks.details.mock.lastCall![0].onClose();
  expect(onClose).toHaveBeenCalledOnce();
  back.mockRestore();
});

const shared = { id, name: 'Cafe', address: '1 Main St', type: 'food', link: null, lat: 1, lon: 1, tags: [], photo_url: null, is_mine: false };
const post = 'https://www.instagram.com/reel/abc';

it('a shared page shows the post its link carries, saves onto the shared venue, and keeps the post through logging in', async () => {
  mocks.place.mockResolvedValue(shared);
  render(<VenuePage id={id} post={post} signedIn={false} onClose={() => {}} />);
  await screen.findByRole('heading', { name: 'Cafe' });
  const props = mocks.details.mock.lastCall![0];
  expect(props.venue).toMatchObject({ link: post, venue_id: id });
  props.onLoginRequired('save');
  expect(pendingVenueAction()).toEqual({ id, action: 'save', path: `/place/${id}?post=www.instagram.com/reel/abc` });
});

it('a shared venue I already saved opens as mine, and still opens when that check fails', async () => {
  mocks.place.mockResolvedValue(shared);
  mocks.mine.mockResolvedValueOnce({ ...shared, id: 'my-save', name: 'My cafe' });
  const { unmount } = render(<VenuePage id={id} signedIn onClose={() => {}} />);
  await screen.findByRole('heading', { name: 'My cafe' });
  expect(mocks.details.mock.lastCall![0].owned).toBe(true);
  unmount();
  mocks.mine.mockRejectedValueOnce(new Error('offline'));
  render(<VenuePage id={id} signedIn onClose={() => {}} />);
  await screen.findByRole('heading', { name: 'Cafe' });
  expect(mocks.details.mock.lastCall![0].owned).toBe(false);
});

// Founder, 29 Dec 2026: a venue opened before shows straight away.
it('shows a venue opened before straight away, then the fresh copy, and keeps it when there is no signal', async () => {
  setCacheOwner('me'); keepPage('venue', id, 'me', { venue: { ...shared, name: 'Last copy' }, owned: false });
  mocks.place.mockResolvedValue(shared);
  const { unmount } = render(<VenuePage id={id} signedIn onClose={() => {}} />);
  expect(screen.getByRole('heading', { name: 'Last copy' })).toBeInTheDocument();
  expect(await screen.findByRole('heading', { name: 'Cafe' })).toBeInTheDocument();
  unmount(); mocks.place.mockRejectedValue(new Error('offline'));
  render(<VenuePage id={id} signedIn onClose={() => {}} />);
  await act(async () => {});
  expect(screen.getByRole('heading', { name: 'Cafe' })).toBeInTheDocument();
});

it('a change made while the fresh copy is loading is not undone by it', async () => {
  setCacheOwner('me'); keepPage('venue', id, 'me', { venue: shared, owned: true });
  let answer!: (v: unknown) => void; mocks.place.mockReturnValue(new Promise((r) => { answer = r; }));
  render(<VenuePage id={id} signedIn onClose={() => {}} />);
  act(() => mocks.details.mock.lastCall![0].onSaved({ ...shared, name: 'My new name' }));
  await act(async () => { answer(shared); });
  expect(screen.getByRole('heading', { name: 'My new name' })).toBeInTheDocument();
});

it('a signed-out visitor is never shown a kept copy', () => {
  setCacheOwner('me'); keepPage('venue', id, 'me', { venue: { ...shared, name: 'Last copy' }, owned: true });
  mocks.place.mockReturnValue(new Promise(() => {}));
  render(<VenuePage id={id} signedIn={false} onClose={() => {}} />);
  expect(screen.queryByText('Last copy')).toBeNull();
});
