import { expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SavedVenue } from '../lib/supabase';
const update = vi.hoisted(() => vi.fn());
vi.mock('../lib/supabase', () => ({ updateSavedVenue: update, updateSavedVenueCoords: vi.fn(), deleteSavedVenue: vi.fn() }));
vi.mock('../lib/apiKeys', () => ({ geocodeAddress: vi.fn() }));
import { SavedVenueCard } from './SavedVenueCard';

it('saving an edit keeps the old note, rating and visited mark untouched', async () => {
  const venue = { id: 'n', name: 'Note fixture', address: '1 Test St', type: 'food', tags: [], collection: null,
    personal_note: 'old note', rating: 3, visited: true } as unknown as SavedVenue;
  update.mockResolvedValue(venue);
  const onSaved = vi.fn();
  render(<SavedVenueCard venue={venue} isEditing onEditStart={vi.fn()} onEditEnd={vi.fn()} onSaved={onSaved} />);
  expect(screen.queryByText('Personal note')).not.toBeInTheDocument();
  expect(screen.queryByText('Been here')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /Save/ }));
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  const sent = update.mock.calls[0][1];
  expect(sent).not.toHaveProperty('personal_note');
  expect(sent).not.toHaveProperty('rating');
  expect(sent).not.toHaveProperty('visited');
});
