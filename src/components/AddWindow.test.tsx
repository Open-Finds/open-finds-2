import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { AddWindow } from './AddWindow';
import { photosFor, photosTaken, sendPhotosTo } from '../lib/waitingPhotos';

const allAlbums = vi.hoisted(() => vi.fn());
vi.mock('../lib/allAlbums', () => ({ allAlbums }));
vi.mock('../lib/supabase', () => ({ MEMORY_PHOTOS_MAX: 2 }));
vi.mock('../lib/usePostPhotos', () => ({ usePostPhotos: () => ({ links: null }) }));
const does = () => ({ onClose: vi.fn(), onNewAlbum: vi.fn(), onPhotos: vi.fn() });
const album = (id: string, title: string | null, photos: number) => ({ item_id: id, title, album: Array.from({ length: photos }, (_, i) => ({ id: `${id}${i}`, photo: 'x.jpg' })) });
beforeEach(() => { allAlbums.mockReset().mockResolvedValue([album('a', 'Beach', 1), album('b', 'Full one', 2), album('c', null, 1)]); });

it('photos ask which album, and one with no room cannot be chosen', async () => {
  const on = does(), photo = new File(['x'], 'x.jpg', { type: 'image/jpeg' });
  render(<AddWindow {...on} />);
  const beach = await screen.findByLabelText('Add photos to Beach');
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(screen.getByLabelText('Add photos to Full one')).toBeDisabled();
  // Posts from before albums have no name.
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  await userEvent.upload(beach, photo);
  expect(on.onPhotos).toHaveBeenCalledWith('a', [photo]);
  await userEvent.click(screen.getByRole('button', { name: 'New album' }));
  expect(on.onNewAlbum).toHaveBeenCalledOnce();
  // Nothing was asked before it, so there is nothing to go back to.
  expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
});

it('can try again when the albums do not load; a new one can still be started', async () => {
  allAlbums.mockRejectedValueOnce(new Error('offline'));
  render(<AddWindow {...does()} />);
  await userEvent.click(await screen.findByRole('button', { name: /Try again/ }));
  expect(await screen.findByText('Beach')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'New album' })).toBeInTheDocument();
});

it('keeps chosen photos only for their own album', () => {
  const files = [new File(['x'], 'x.jpg')];
  sendPhotosTo('a', files);
  expect(photosFor('b')).toBeNull();
  expect(photosFor('a')).toBe(files);
  photosTaken();
  expect(photosFor('a')).toBeNull();
});
