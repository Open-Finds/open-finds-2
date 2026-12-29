import { expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SavedVenue } from '../lib/supabase';
vi.mock('../lib/apiKeys', () => ({ fetchVenuePhoto: vi.fn(async () => null) }));
import { VenuePhotoCard } from './VenuePhotoCard';

const venue = { id: 'v', name: 'MiX-MEX', address: '25 Great Western Hwy, Oxley Park NSW 2760', type: 'food', tags: [], link: 'https://www.instagram.com/reel/abc/',
  lat: 1, lon: 1, visited: true, rating: 4, photo_url: 'https://lh3.googleusercontent.com/x', photo_checked_at: '2026-12-01' } as unknown as SavedVenue;

it('the large card opens the venue, and its link and menu do not', async () => {
  const open = vi.fn(); const remove = vi.fn();
  render(<VenuePhotoCard venue={venue} onOpen={open} onEdit={vi.fn()} onRemove={remove} />);
  expect(screen.getByText('Food · Oxley Park')).toBeInTheDocument();
  expect(screen.getByText('Visited')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Check it out' })).toHaveAttribute('href', venue.link);
  await userEvent.click(screen.getByRole('button', { name: 'More for MiX-MEX' }));
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'MiX-MEX' })).getByRole('button', { name: 'Remove venue' }));
  expect(remove).toHaveBeenCalledOnce();
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(open).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'MiX-MEX' }));
  expect(open).toHaveBeenCalledOnce();
});

it('the small card shows only the name, kind and suburb, or the distance when sorting by it', () => {
  const { rerender } = render(<VenuePhotoCard small venue={venue} onOpen={vi.fn()} />);
  expect(screen.getByText('Food · Oxley Park')).toBeInTheDocument();
  expect(screen.queryByText('Visited')).not.toBeInTheDocument();
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  rerender(<VenuePhotoCard small venue={venue} distance="2.1 km" onOpen={vi.fn()} />);
  expect(screen.getByText('2.1 km')).toBeInTheDocument();
  expect(screen.queryByText(/Oxley Park/)).not.toBeInTheDocument();
});

it("someone else's venue has no menu, and does not show their visit or rating", () => {
  render(<VenuePhotoCard venue={venue} canFetch={false} onOpen={vi.fn()} />);
  expect(screen.queryByRole('button', { name: /^More for/ })).not.toBeInTheDocument();
  expect(screen.queryByText('Visited')).not.toBeInTheDocument();
  expect(screen.queryByText('4/5')).not.toBeInTheDocument();
});

it('a venue with no link has no Check it out', () => {
  render(<VenuePhotoCard venue={{ ...venue, link: null }} onOpen={vi.fn()} />);
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
});
