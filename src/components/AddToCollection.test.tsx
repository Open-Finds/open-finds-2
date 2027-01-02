import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { AddToCollection } from './AddToCollection';

const mocks = vi.hoisted(() => ({
  fetchCollections: vi.fn(), fetchVenueCollectionIds: vi.fn(), addVenueToCollection: vi.fn(),
  removeVenueFromCollection: vi.fn(), createCollection: vi.fn(),
}));
vi.mock('../lib/supabase', () => mocks);

beforeEach(() => { vi.resetAllMocks(); mocks.fetchVenueCollectionIds.mockResolvedValue([]); });

const lists = [{ id: 'c1', name: 'Date nights' }, { id: 'c2', name: 'Pasta' }];
const click = (name: string | RegExp) => act(async () => fireEvent.click(screen.getByRole('button', { name })));
const open = async (collections = lists) => {
  mocks.fetchCollections.mockResolvedValue(collections);
  render(<AddToCollection venueId="v1" />);
  await click('Add to collection');
};
const box = () => screen.getByLabelText('Add to which collections?');
const type = (value: string) => fireEvent.change(box(), { target: { value } });
const enter = () => act(async () => { fireEvent.keyDown(box(), { key: 'Enter' }); });

it('ticks several collections, stays open, and unticks again', async () => {
  await open();
  await click('Date nights');
  await click('Pasta');
  expect(mocks.addVenueToCollection.mock.calls).toEqual([['c1', 'v1'], ['c2', 'v1']]);
  expect(screen.getByRole('button', { name: 'Pasta' })).toHaveAttribute('aria-pressed', 'true');
  await click('Done');
  expect(screen.getByRole('button', { name: 'In 2 collections' })).toBeInTheDocument();
  await act(async () => { mocks.fetchVenueCollectionIds.mockResolvedValue(['c1', 'c2']); });
  await click('In 2 collections');
  await click('Pasta');
  expect(mocks.removeVenueFromCollection.mock.calls).toEqual([['c2', 'v1']]);
  expect(screen.getByRole('button', { name: 'Pasta' })).toHaveAttribute('aria-pressed', 'false');
});

it('shows which collections already hold the venue', async () => {
  mocks.fetchVenueCollectionIds.mockResolvedValue(['c2']);
  await open();
  expect(screen.getByRole('button', { name: 'Pasta' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Date nights' })).toHaveAttribute('aria-pressed', 'false');
  await click('Done');
  expect(screen.getByRole('button', { name: 'In Pasta' })).toBeInTheDocument();
});

it('narrows the list as I type', async () => {
  await open();
  type('pas');
  expect(screen.getByRole('button', { name: 'Pasta' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Date nights' })).not.toBeInTheDocument();
});

it('never makes a second collection with the same name', async () => {
  await open();
  type('  PASTA ');
  expect(screen.queryByRole('button', { name: /^Create/ })).not.toBeInTheDocument();
  await enter();
  expect(mocks.createCollection).not.toHaveBeenCalled();
  expect(mocks.addVenueToCollection.mock.calls).toEqual([['c2', 'v1']]);
});

it('creates a new collection with Enter and adds the venue to it', async () => {
  mocks.createCollection.mockResolvedValue({ id: 'c9', name: 'Trips' });
  await open();
  type('Trips');
  await enter();
  expect(mocks.createCollection.mock.calls).toEqual([['Trips']]);
  expect(mocks.addVenueToCollection.mock.calls).toEqual([['c9', 'v1']]);
  expect(screen.getByRole('button', { name: 'Trips' })).toHaveAttribute('aria-pressed', 'true');
});

it('keeps a new collection listed when adding to it fails, so a retry does not make another', async () => {
  mocks.createCollection.mockResolvedValue({ id: 'c9', name: 'Trips' });
  mocks.addVenueToCollection.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  await open([]);
  type('Trips');
  await click('Create “Trips”');
  expect(screen.getByRole('alert')).toHaveTextContent('Could not create or add it');
  await click('Trips');
  expect(mocks.createCollection).toHaveBeenCalledOnce();
  expect(screen.getByRole('button', { name: 'Trips' })).toHaveAttribute('aria-pressed', 'true');
});

it('says so when the venue cannot be added, and leaves it unticked', async () => {
  mocks.addVenueToCollection.mockRejectedValue(new Error('offline'));
  await open();
  await click('Pasta');
  expect(screen.getByRole('alert')).toHaveTextContent('Could not add it');
  expect(screen.getByRole('button', { name: 'Pasta' })).toHaveAttribute('aria-pressed', 'false');
});

it('does not create anything when the collections could not be loaded', async () => {
  mocks.fetchCollections.mockRejectedValue(new Error('offline'));
  render(<AddToCollection venueId="v1" />);
  await click('Add to collection');
  expect(screen.getByRole('alert')).toHaveTextContent('Could not load your collections');
  type('Pasta');
  await enter();
  expect(mocks.createCollection).not.toHaveBeenCalled();
});

it('closes from the top of the list, keeping what was ticked', async () => {
  await open();
  await click('Pasta');
  await click('Close collections');
  expect(screen.queryByLabelText('Add to which collections?')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'In Pasta' })).toBeInTheDocument();
});
