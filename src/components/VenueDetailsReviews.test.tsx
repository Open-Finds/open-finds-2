import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { SavedVenue } from '../lib/supabase';

const social = vi.hoisted(() => ({ fetchPlaceSocial: vi.fn(), fetchPlaceReviews: vi.fn(), saveReview: vi.fn() }));
vi.mock('../lib/supabase', async (real) => ({ ...await real<object>(), fetchVenueBranches: async () => [], fetchSuggestedVenues: async () => [], fetchFriendsRatings: async () => [], updateSavedVenue: vi.fn() }));
vi.mock('../lib/placeSocial', async (real) => ({ ...await real<object>(), ...social }));
vi.mock('../lib/usePostPhotos', () => ({ usePostPhotos: () => ({ links: [] }) }));
import { VenueDetails } from './VenueDetails';

it('a place from Discover has its reviews once, also after one is posted', async () => {
  // Not saved by me: its id is the shared place's own, which "You might also like" uses as well.
  const venue = { id: 'p', venue_id: 'p', name: 'Brazico', address: '1 Kent St, Sydney NSW 2000', type: 'food', tags: [], visited: false, link: null } as unknown as SavedVenue;
  social.fetchPlaceSocial.mockResolvedValue({ place_id: 'p', likes: 0, liked: false, reviews: 0, stars: null });
  social.fetchPlaceReviews.mockResolvedValue([]); social.saveReview.mockResolvedValue(undefined);
  render(<VenueDetails venue={venue} owned={false} onOpenVenue={vi.fn()} onClose={vi.fn()} onPlan={vi.fn()} onSaved={vi.fn()} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Write a review' }));
  await userEvent.click(screen.getByRole('radio', { name: '4 out of 5' }));
  social.fetchPlaceReviews.mockResolvedValue([{ id: 'r', by_name: 'Robin', is_own: true, stars: 4, body: 'Lively', photos: [], waiting: 0, created_at: '2026-12-28T00:00:00Z', edited: false }]);
  await userEvent.click(screen.getByRole('button', { name: 'Post review' }));
  expect(await screen.findByText('Thanks, your review is up')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByText('Lively')).toBeInTheDocument());
  expect(screen.getAllByRole('heading', { name: 'Reviews' })).toHaveLength(1);
  expect(screen.queryByText('Posting…')).toBeNull();
});

it('marking a place visited asks how it was, and not again once it is reviewed (founder, 30 Dec 2026)', async () => {
  const update = vi.mocked((await import('../lib/supabase')).updateSavedVenue);
  const venue = { id: 's', venue_id: 'p', name: 'Brazico', address: '1 Kent St, Sydney NSW 2000', type: 'food', tags: [], visited: false, link: null, rating: null } as unknown as SavedVenue;
  update.mockImplementation(async (_id, to) => ({ ...venue, ...to }) as SavedVenue);
  social.fetchPlaceSocial.mockResolvedValue({ place_id: 'p', likes: 0, liked: false, reviews: 0, stars: null }); social.fetchPlaceReviews.mockResolvedValue([]);
  const page = () => render(<VenueDetails venue={venue} owned onClose={vi.fn()} onPlan={vi.fn()} onSaved={vi.fn()} />);
  const first = page();
  await screen.findByRole('button', { name: 'Write a review' });
  await userEvent.click(screen.getAllByRole('button', { name: 'Mark visited' })[0]);
  const ask = within(await screen.findByRole('dialog', { name: 'How was Brazico?' }));
  expect(ask.getByRole('button', { name: 'Post review' })).toBeInTheDocument();
  await userEvent.click(ask.getByRole('button', { name: 'Not now' }));
  expect(screen.queryByRole('dialog', { name: 'How was Brazico?' })).toBeNull();
  first.unmount();
  social.fetchPlaceReviews.mockResolvedValue([{ id: 'r', by_name: 'Robin', is_own: true, stars: 4, body: 'Lively', photos: [], waiting: 0, created_at: '2026-12-28T00:00:00Z', edited: false }]);
  page(); await screen.findByText('Lively');
  await userEvent.click(screen.getAllByRole('button', { name: 'Mark visited' })[0]);
  await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole('dialog', { name: 'How was Brazico?' })).toBeNull();
});
