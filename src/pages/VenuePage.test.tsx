import { render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { VenuePage } from './VenuePage';
import { pendingVenueAction, rememberVenueAction } from '../lib/pendingVenue';

const mocks = vi.hoisted(() => ({ read: vi.fn(), place: vi.fn(), details: vi.fn() }));
vi.mock('../lib/aiSave', () => ({ readPublicVenue: mocks.read, shareRecommendationOrigin: () => 'https://share.example' }));
vi.mock('../lib/supabase', () => ({ fetchPublicVenue: mocks.place, fetchSavedVenue: vi.fn() }));
vi.mock('./Login', () => ({ LoginPage: () => null }));
vi.mock('../components/VenueDetails', () => ({
  VenueDetails: (props: { venue: { name: string } }) => { mocks.details(props); return <h1>{props.venue.name}</h1>; },
}));

const id = '497dfa0b-29bf-446d-a272-f8a9211d53bd';
beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); });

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

it('warns on a shared venue page when the address was never matched on Google', async () => {
  mocks.place.mockResolvedValue({ id, name: 'Wildflower track', address: 'Fitzroy Falls, New South Wales', type: 'outdoors', link: null, lat: null, lon: null, tags: [], photo_url: null, is_mine: false });
  render(<VenuePage id={id} signedIn={false} onClose={() => {}} />);
  expect(await screen.findByRole('heading', { name: 'Wildflower track' })).toBeInTheDocument();
  expect(mocks.details.mock.lastCall![0].notice).toBe('Address not checked yet. Confirm it before you go.');
});

it('shows no warning when the address was matched on Google', async () => {
  mocks.place.mockResolvedValue({ id, name: 'Visitor Centre', address: '1301 Nowra Rd, Fitzroy Falls NSW 2577', type: 'outdoors', link: null, lat: -34.6, lon: 150.5, tags: [], photo_url: null, is_mine: false });
  render(<VenuePage id={id} signedIn={false} onClose={() => {}} />);
  expect(await screen.findByRole('heading', { name: 'Visitor Centre' })).toBeInTheDocument();
  expect(mocks.details.mock.lastCall![0].notice).toBeUndefined();
});
