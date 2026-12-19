import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { SavedVenue } from '../lib/supabase';

const mocks = vi.hoisted(() => ({ del: vi.fn(), update: vi.fn(), add: vi.fn(), collections: vi.fn(), send: vi.fn() }));
vi.mock('../lib/supabase', async original => ({ ...(await original<object>()), deleteSavedVenue: mocks.del, updateSavedVenue: mocks.update,
  addVenueToCollection: mocks.add, fetchCollections: mocks.collections }));
vi.mock('../lib/aiSave', async original => ({ ...(await original<object>()), sendRecommendationMessage: mocks.send }));

import { MdManyVenues } from './MdManyVenues';
import { MdVenueShare } from './MdVenueShare';
import { manyVenuesMessage, withTag } from '../lib/mdManyVenues';
import { passwordIdeas } from '../lib/mdPassword';
import { cleanSettings, EMPTY_SETTINGS, renderLayout } from '../lib/mdSettings';

const venue = (id: string, user_id = 'me'): SavedVenue => ({ id, name: `Place ${id}`, address: `${id} King St`, type: 'food', tags: ['brunch'], link: null, lat: null, lon: null,
  user_id, visited: false, personal_note: null, rating: null, collection: null, created_at: '' }) as SavedVenue;

beforeEach(() => {
  Object.values(mocks).forEach(mock => mock.mockReset());
  mocks.del.mockResolvedValue(undefined); mocks.add.mockResolvedValue(undefined); mocks.send.mockResolvedValue('shared');
  mocks.update.mockImplementation(async (id: string, patch: Partial<SavedVenue>) => ({ ...venue(id), ...patch }));
  mocks.collections.mockResolvedValue([{ id: 'c1', name: 'Date night' }]);
});

it('tracker 26: password ideas are at least 6 letters, from the event, and the same each time', () => {
  const plan = { id: 'p1', title: 'Sushi with the gang', date: '2026-12-19' };
  const ideas = passwordIdeas(plan);
  expect(ideas[0]).toBe('sushi1912');
  expect(ideas.every(idea => idea.length >= 6 && idea.length <= 64)).toBe(true);
  expect(passwordIdeas(plan)).toEqual(ideas);
  expect(passwordIdeas({ title: 'A', date: '2099-12-31' }).every(idea => idea.length >= 6)).toBe(true);
});

it('tracker 26/31: settings keep the privacy choice, and layouts fill {page}', () => {
  expect(cleanSettings({}).planPrivacy).toBe('public');
  expect(cleanSettings({ planPrivacy: 'ask' }).planPrivacy).toBe('ask');
  expect(cleanSettings({ planPrivacy: 'bogus' }).planPrivacy).toBe('public');
  expect(renderLayout('{message}\n{name}\n{page}', { message: 'Go?', name: 'Cafe', page: 'https://x/place/1' })).toBe('Go?\nCafe\nhttps://x/place/1');
  expect(renderLayout('{name}\n{page}', { name: 'Cafe' })).toBe('Cafe');
});

it('tracker 30: several places in one message, and tags never doubled', () => {
  expect(manyVenuesMessage('Where to?', [venue('1'), venue('2')], id => `https://x/place/${id}`)).toBe(
    'Where to?\n\n• Place 1\n  1 King St\n  https://x/place/1\n\n• Place 2\n  2 King St\n  https://x/place/2\n\nQuick Shared using The Unsaved');
  expect(withTag(['Brunch'], 'brunch')).toEqual(['Brunch']);
  expect(withTag(null, 'Date')).toEqual(['Date']);
});

it('tracker 30: deletes only your own after asking, and tags them', async () => {
  const deleted = vi.fn(); const changed = vi.fn(); const done = vi.fn(); const user = userEvent.setup();
  render(<MdManyVenues venues={[venue('1'), venue('2', 'friend')]} myId="me" onClose={vi.fn()} onChanged={changed} onDeleted={deleted} onDone={done} />);
  await user.click(screen.getByRole('button', { name: 'Add a tag' }));
  await user.type(screen.getByLabelText('Tag'), 'date night');
  await user.click(screen.getByRole('button', { name: 'Add tag' }));
  await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('1', { tags: ['brunch', 'date night'] }));
  expect(mocks.update).toHaveBeenCalledTimes(1);
  expect(await screen.findByText(/isn't yours/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  expect(mocks.del).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Delete 1' }));
  await waitFor(() => expect(deleted).toHaveBeenCalledWith(['1']));
  expect(mocks.del).toHaveBeenCalledTimes(1);
});

it('tracker 30: adds them to a collection and shares them as one message', async () => {
  const user = userEvent.setup();
  render(<MdManyVenues venues={[venue('1'), venue('2')]} myId="me" onClose={vi.fn()} onChanged={vi.fn()} onDeleted={vi.fn()} onDone={vi.fn()} />);
  await user.click(screen.getByRole('button', { name: 'Add to a collection' }));
  await user.click(await screen.findByRole('button', { name: 'Date night' }));
  await waitFor(() => expect(mocks.add).toHaveBeenCalledTimes(2));
  await user.click(await screen.findByRole('button', { name: 'Quick Share as one message' }));
  await user.click(screen.getByRole('button', { name: 'Share' }));
  expect(mocks.send.mock.calls[0][0]).toMatch(/• Place 1[\s\S]*• Place 2[\s\S]*Quick Shared using The Unsaved$/);
});

it('tracker 31: a venue shares the usual link or a layout with {page}', async () => {
  const link = vi.fn(); const user = userEvent.setup();
  const settings = { ...EMPTY_SETTINGS, layouts: [{ id: 'm', name: 'Mine', template: '{message}\n{name}\n{page}' }] };
  render(<MdVenueShare venue={{ name: 'Cafe', address: '1 King St', link: null }} page="https://x/place/1" settings={settings} onShareLink={link} onClose={vi.fn()} />);
  await user.click(screen.getByRole('radio', { name: 'Mine' }));
  await user.click(screen.getByRole('button', { name: 'Send message' }));
  expect(mocks.send).toHaveBeenCalledWith('Cafe\nhttps://x/place/1');
  await user.click(screen.getByRole('button', { name: 'Share the usual link' }));
  expect(link).toHaveBeenCalled();
});

it('tracker 24: after a one-tap save, plan it with a new plan or one you have', async () => {
  const { MdAskCollection } = await import('./MdAskCollection');
  const { announceSaved, askCollection } = await import('../lib/askCollection');
  const { act } = await import('@testing-library/react');
  const plan = vi.fn();
  const { rerender } = render(<MdAskCollection enabled={false} plan={false} onPlan={plan} />);
  act(() => announceSaved(venue('1')));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  rerender(<MdAskCollection enabled={false} plan onPlan={plan} />);
  act(() => askCollection(venue('2')));
  expect(await screen.findByRole('dialog', { name: 'Saved to My Venues' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Quick Share' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Create Plan|Add to plan/ })).toBeInTheDocument();
});
