import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { PostReportsPanel } from './PostReportsPanel';

const api = vi.hoisted(() => ({ fetchReviewsToCheck: vi.fn(), fetchPlacePictures: vi.fn(), settleReviewPhoto: vi.fn(), settleReviewReport: vi.fn(), usePicture: vi.fn(), clearPicture: vi.fn() }));
vi.mock('../lib/placeSocial', () => api);
vi.mock('../lib/supabase', () => ({ fetchPostReports: async () => [], fetchCommentReports: async () => [], resolvePostReport: vi.fn(), resolveCommentReport: vi.fn() }));
vi.mock('./PostPhotos', () => ({ PostPhotos: ({ photos }: { photos: string[] }) => <span>{photos.join()}</span> }));

const review = { id: 'r1', place: 'Kobo', place_id: 'p1', by_name: 'Mia', stars: 4, body: 'Nice', photos: ['a.jpg', 'b.jpg'], waiting: ['a.jpg', 'b.jpg'], shared: ['a.jpg'], reports: 0, created_at: new Date().toISOString() };
const picture = (photo: string, used: boolean) => ({ place_id: 'p1', place: 'Kobo', review_id: 'r1', photo, by_name: 'Mia', used });
beforeEach(() => { vi.clearAllMocks(); api.fetchReviewsToCheck.mockResolvedValue([review]); api.fetchPlacePictures.mockResolvedValue([]); });

it('a waiting photo becomes the place’s picture in one tap, but only when its owner was told', async () => {
  api.usePicture.mockResolvedValue(undefined);
  render(<PostReportsPanel />);
  const user = userEvent.setup(), use = await screen.findByRole('button', { name: 'Use photo 1 as the picture of Kobo' });
  // The second came from an app without the notice: it can only show in the review.
  expect(screen.queryByRole('button', { name: 'Use photo 2 as the picture of Kobo' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Allow photo 2' })).toBeInTheDocument();
  api.fetchPlacePictures.mockResolvedValue([picture('a.jpg', true)]);
  await user.click(use);
  expect(api.usePicture).toHaveBeenCalledWith({ place_id: 'p1', review_id: 'r1', photo: 'a.jpg' });
  expect(api.settleReviewPhoto).not.toHaveBeenCalled();
  expect(await within(await screen.findByRole('article', { name: 'Pictures of Kobo' })).findByText('In use · Mia')).toBeInTheDocument();
  // Only the other one still waits.
  expect(screen.getAllByRole('button', { name: /^Allow photo/ })).toHaveLength(1);
});

it('goes back to Google’s photo, or on to another one', async () => {
  api.fetchReviewsToCheck.mockResolvedValue([]); api.fetchPlacePictures.mockResolvedValue([picture('a.jpg', true), picture('b.jpg', false)]);
  api.clearPicture.mockResolvedValue(undefined); api.usePicture.mockResolvedValue(undefined);
  render(<PostReportsPanel />); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Use photo 2 as the picture of Kobo' }));
  expect(api.usePicture).toHaveBeenCalledWith(picture('b.jpg', false));
  api.fetchPlacePictures.mockResolvedValue([picture('a.jpg', false), picture('b.jpg', false)]);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Use Google’s photo for Kobo' })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: 'Use Google’s photo for Kobo' }));
  expect(api.clearPicture).toHaveBeenCalledWith('p1');
  expect(await screen.findByText('Shows Google’s photo now.')).toBeInTheDocument();
});

it('says so when it could not be saved, and keeps the photo waiting', async () => {
  api.usePicture.mockRejectedValue(new Error('offline'));
  render(<PostReportsPanel />);
  await userEvent.click(await screen.findByRole('button', { name: 'Use photo 1 as the picture of Kobo' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved');
  expect(screen.getByRole('button', { name: 'Use photo 1 as the picture of Kobo' })).toBeEnabled();
});
