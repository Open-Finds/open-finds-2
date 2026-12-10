import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { SavedVenue } from '../lib/supabase';

const mocks = vi.hoisted(() => ({ suggest: vi.fn(), quiet: vi.fn(), locate: vi.fn() }));
vi.mock('../lib/supabase', () => ({ fetchSuggestedVenues: mocks.suggest }));
vi.mock('../lib/geolocation', () => ({ quietLocation: mocks.quiet, locateUser: mocks.locate }));
vi.mock('../lib/aiSave', () => ({ shareRecommendationOrigin: () => null }));
import { AlsoLike } from './AlsoLike';

const make = (id: string, name: string, lat: number | null, category = 'cafe') => ({
  id, name, address: `${id} St, Ashfield NSW 2131`, type: 'food', lat, lon: lat === null ? null : 151, tags: [`category:${category}`], photo_url: null, link: null,
}) as unknown as SavedVenue;
const here = make('here', 'This Cafe', -33);
const names = () => screen.queryAllByRole('listitem').map((li) => li.querySelector('.font-bold')!.textContent);

beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); mocks.quiet.mockResolvedValue(null); mocks.suggest.mockResolvedValue([]); });

it('shows the same category only, nearest to the person first', async () => {
  mocks.quiet.mockResolvedValue({ lat: -33.05, lon: 151 });
  mocks.suggest.mockResolvedValue([make('a', 'By the venue', -33.01), make('b', 'By me', -33.051), here]);
  render(<AlsoLike venue={here} saved={[make('c', 'My save', -33.04), make('d', 'My bar', -33.05, 'bar'), make('e', 'Too far', -35), make('f', 'No position', null)]} onOpen={() => {}} />);
  expect(await screen.findByText('Closest to you')).toBeInTheDocument();
  expect(names()).toEqual(['By me', 'My save', 'By the venue']);
  expect(mocks.suggest).toHaveBeenCalledWith({ lat: -33.05, lon: 151 }, 'cafe');
  expect(screen.queryByRole('button', { name: 'Use my location' })).not.toBeInTheDocument();
});

it('uses the venue’s area until the person shares their location, and never asks by itself', async () => {
  mocks.suggest.mockResolvedValue([make('a', 'By the venue', -33.01), make('b', 'By me', -33.051)]);
  mocks.locate.mockResolvedValue({ lat: -33.0512, lon: 151.0004 });
  render(<AlsoLike venue={here} saved={[]} onOpen={() => {}} />);
  expect(await screen.findByText('Near this place')).toBeInTheDocument();
  expect(names()).toEqual(['By the venue', 'By me']);
  expect(mocks.locate).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Use my location' }));
  await waitFor(() => expect(names()).toEqual(['By me', 'By the venue']));
  // Rounded to about 1 km before it leaves the phone.
  expect(mocks.suggest).toHaveBeenLastCalledWith({ lat: -33.05, lon: 151 }, 'cafe');
});

it('is hidden with nothing nearby, and still shows own saves when suggestions fail', async () => {
  const { container, unmount } = render(<AlsoLike venue={here} saved={[]} onOpen={() => {}} />);
  await waitFor(() => expect(mocks.suggest).toHaveBeenCalled());
  expect(container).toBeEmptyDOMElement();
  unmount();
  mocks.suggest.mockRejectedValue(new Error('offline'));
  const onOpen = vi.fn(); const mine = make('m', 'My save', -33.01);
  render(<AlsoLike venue={here} saved={[mine]} onOpen={onOpen} />);
  await userEvent.click(await screen.findByRole('button', { name: /My save/ }));
  expect(onOpen).toHaveBeenCalledWith(mine);
});

it('offers the location button when the venue has no position', async () => {
  mocks.locate.mockRejectedValue(new Error('denied'));
  render(<AlsoLike venue={make('x', 'Shared', null)} saved={[]} onOpen={() => {}} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Use my location' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not get your location');
});

// Founder, 11 Dec: no 10 km limit, but the same venues must not show every time.
it('always shows the closest two, and takes turns with the rest', async () => {
  mocks.suggest.mockResolvedValue(Array.from({ length: 14 }, (_, i) => make(`v${i}`, `Cafe ${i + 1}`, -33.1 - i / 100)));
  const open = async () => {
    const { unmount } = render(<AlsoLike venue={here} saved={[]} onOpen={() => {}} />);
    await screen.findByText('Cafe 1');
    const shown = names(); unmount(); return shown;
  };
  expect(await open()).toEqual(['Cafe 1', 'Cafe 2', 'Cafe 3', 'Cafe 4', 'Cafe 5', 'Cafe 6']);
  expect(await open()).toEqual(['Cafe 1', 'Cafe 2', 'Cafe 7', 'Cafe 8', 'Cafe 9', 'Cafe 10']);
  // Only the 12 closest take part: then round again, longest ago first.
  expect(await open()).toEqual(['Cafe 1', 'Cafe 2', 'Cafe 3', 'Cafe 4', 'Cafe 11', 'Cafe 12']);
});
