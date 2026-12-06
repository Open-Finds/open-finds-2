import { expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SavedVenue } from '../lib/supabase';
const update = vi.hoisted(() => vi.fn());
vi.mock('../lib/supabase', () => ({ updateSavedVenue: update, updateSavedVenueCoords: vi.fn(), deleteSavedVenue: vi.fn() }));
vi.mock('../lib/apiKeys', () => ({ geocodeAddress: vi.fn() }));
vi.mock('./VenueThumb', () => ({ VenueThumb: () => null }));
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

it('holding a card down starts choosing it, and that release does not open the venue', () => {
  vi.useFakeTimers();
  const venue = { id: 'h', name: 'Hold fixture', address: '1 Test St', type: 'food', tags: [], collection: null } as unknown as SavedVenue;
  const onLongPress = vi.fn(), onOpen = vi.fn();
  render(<SavedVenueCard venue={venue} isEditing={false} onEditStart={vi.fn()} onEditEnd={vi.fn()} onSaved={vi.fn()} onOpen={onOpen} onLongPress={onLongPress} />);
  const card = screen.getByText('1 Test St').closest('.adventure-card')!;
  fireEvent.pointerDown(card, { pointerType: 'touch', clientX: 5, clientY: 5 });
  act(() => { vi.advanceTimersByTime(600); });
  fireEvent.pointerUp(card); fireEvent.click(card);
  expect(onLongPress).toHaveBeenCalledTimes(1);
  expect(onOpen).not.toHaveBeenCalled();
  vi.useRealTimers();
});
it('while choosing, a tap anywhere picks the venue and its own controls are off', async () => {
  const venue = { id: 's', name: 'Pick fixture', address: '1 Test St', type: 'food', tags: [], collection: null } as unknown as SavedVenue;
  const onSelect = vi.fn(), onOpen = vi.fn();
  render(<SavedVenueCard venue={venue} isEditing={false} onEditStart={vi.fn()} onEditEnd={vi.fn()} onSaved={vi.fn()} onOpen={onOpen} selectOnly onSelect={onSelect} onLongPress={vi.fn()} />);
  expect(screen.queryByRole('button', { name: 'Edit venue' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Pick fixture' }));
  expect(onSelect).toHaveBeenCalledTimes(1);
  expect(onOpen).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Select Pick fixture' })).toHaveAttribute('aria-pressed', 'false');
});
