import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { PlaceReview } from '../lib/placeSocial';

const api = vi.hoisted(() => ({ fetchPlaceReviews: vi.fn(), saveReview: vi.fn(), deleteReview: vi.fn(), reportReview: vi.fn(), setReviewerBlocked: vi.fn() }));
vi.mock('../lib/placeSocial', async (real) => ({ ...await real<object>(), ...api }));
vi.mock('../lib/usePostPhotos', () => ({ usePostPhotos: (names: string[]) => ({ links: names.map((n) => `https://example.com/${n}`) }) }));
import { PlaceReviews as Reviews } from './PlaceReviews';
import { useUndoNote } from '../lib/undoNote';

/** As on a page: what just happened is a bubble over it. */
function PlaceReviews(props: ComponentProps<typeof Reviews>) { const note = useUndoNote(); return <><Reviews onSay={note.say} {...props} />{note.floating()}</>; }
const review = (over: Partial<PlaceReview> = {}): PlaceReview => ({ id: 'r1', by_name: 'Mia', is_own: false, stars: 4, body: 'Get the noodles', photos: [], waiting: 0, created_at: '2026-12-20T00:00:00Z', edited: false, ...over });
beforeEach(() => { Object.values(api).forEach((f) => f.mockReset().mockResolvedValue(undefined)); api.fetchPlaceReviews.mockResolvedValue([review()]); });

it('posts stars and words where they are, and passes on the new average', async () => {
  const onChange = vi.fn();
  render(<PlaceReviews placeId="p" name="Tenjo" onChange={onChange} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Write a review' }));
  await userEvent.click(screen.getByRole('button', { name: 'Post review' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Tap the stars');
  expect(api.saveReview).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('radio', { name: '5 out of 5' }));
  await userEvent.type(screen.getByLabelText(/What should people know/), 'Lovely');
  api.fetchPlaceReviews.mockResolvedValue([review(), review({ id: 'r2', is_own: true, stars: 5, body: 'Lovely' })]);
  await userEvent.click(screen.getByRole('button', { name: 'Post review' }));
  expect(await screen.findByText('Lovely')).toBeInTheDocument();
  const thanks = screen.getByText('Thanks, your review is up.');
  expect(screen.getByRole('region', { name: 'Reviews of Tenjo' })).not.toContainElement(thanks);
  expect(api.saveReview).toHaveBeenCalledWith('p', { stars: 5, body: 'Lovely', kept: [], fresh: [], was: [] });
  expect(onChange).toHaveBeenCalledWith(2, 4.5);
  expect(screen.queryByRole('button', { name: 'Write a review' })).toBeNull();
});

it('words are kept when posting fails', async () => {
  api.saveReview.mockRejectedValue(new Error('offline'));
  render(<PlaceReviews placeId="p" name="Tenjo" />);
  await userEvent.click(await screen.findByRole('button', { name: 'Write a review' }));
  await userEvent.click(screen.getByRole('radio', { name: '3 out of 5' })); await userEvent.type(screen.getByLabelText(/What should people know/), 'Fine');
  await userEvent.click(screen.getByRole('button', { name: 'Post review' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not post your review');
  expect(screen.getByLabelText(/What should people know/)).toHaveValue('Fine');
});

it('does not talk about checking photos under a review', async () => {
  api.fetchPlaceReviews.mockResolvedValue([review({ is_own: true, photos: ['a.jpg'], waiting: 1 })]);
  render(<PlaceReviews placeId="p" name="Tenjo" page />);
  expect(await screen.findByText('Get the noodles')).toBeInTheDocument();
  expect(screen.queryByText(/checked/)).toBeNull();
});

it('somebody can be reported or blocked, and a block undone', async () => {
  render(<PlaceReviews placeId="p" name="Tenjo" />);
  await userEvent.click(await screen.findByRole('button', { name: 'More for Mia’s review' }));
  await userEvent.click(await screen.findByRole('button', { name: /^Block Mia/ }));
  api.fetchPlaceReviews.mockResolvedValue([]);
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'Block Mia?' })).getByRole('button', { name: 'Block' }));
  await waitFor(() => expect(api.setReviewerBlocked).toHaveBeenCalledWith('r1', true));
  await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  expect(api.setReviewerBlocked).toHaveBeenLastCalledWith('r1', false);
});

it('signed out, people can read but are sent to sign in to write', async () => {
  const onLogin = vi.fn();
  render(<PlaceReviews placeId="p" name="Tenjo" page signedIn={false} onLogin={onLogin} />);
  await screen.findByText('Get the noodles');
  expect(screen.queryByRole('button', { name: /^More for/ })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Write a review' }));
  expect(onLogin).toHaveBeenCalledOnce();
});
