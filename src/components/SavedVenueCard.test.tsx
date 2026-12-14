import { expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SavedVenue } from '../lib/supabase';
const update = vi.hoisted(() => vi.fn());
const del = vi.hoisted(() => vi.fn());
vi.mock('../lib/supabase', () => ({ updateSavedVenue: update, updateSavedVenueCoords: vi.fn(), deleteSavedVenue: del }));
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

it('removing a venue asks in a window first (no more tap twice)', async () => {
  const venue = { id: 'r', name: 'Remove fixture', address: '1 Test St', type: 'food', tags: [], collection: null } as unknown as SavedVenue;
  del.mockReset().mockResolvedValue(undefined);
  const onDeleted = vi.fn();
  render(<SavedVenueCard venue={venue} isEditing onEditStart={vi.fn()} onEditEnd={vi.fn()} onSaved={vi.fn()} onDeleted={onDeleted} />);
  await userEvent.click(screen.getByRole('button', { name: 'Remove venue' }));
  let sure = within(await screen.findByRole('dialog', { name: 'Remove “Remove fixture”?' }));
  await userEvent.click(sure.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(del).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Remove venue' }));
  sure = within(await screen.findByRole('dialog', { name: 'Remove “Remove fixture”?' }));
  await userEvent.click(sure.getByRole('button', { name: 'Remove venue' }));
  await waitFor(() => expect(onDeleted).toHaveBeenCalledWith('r'));
  expect(del).toHaveBeenCalledWith('r');
});

it('a failed remove says so and keeps the window open', async () => {
  const venue = { id: 'f', name: 'Fail fixture', address: '1 Test St', type: 'food', tags: [], collection: null } as unknown as SavedVenue;
  del.mockReset().mockRejectedValue(new Error('offline'));
  const onDeleted = vi.fn();
  render(<SavedVenueCard venue={venue} isEditing onEditStart={vi.fn()} onEditEnd={vi.fn()} onSaved={vi.fn()} onDeleted={onDeleted} />);
  await userEvent.click(screen.getByRole('button', { name: 'Remove venue' }));
  const sure = within(await screen.findByRole('dialog', { name: 'Remove “Fail fixture”?' }));
  await userEvent.click(sure.getByRole('button', { name: 'Remove venue' }));
  expect(await sure.findByRole('alert')).toHaveTextContent("didn't work");
  expect(onDeleted).not.toHaveBeenCalled();
});
