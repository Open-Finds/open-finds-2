import { ProviderUnavailableError } from '../lib/providerErrors';
import { readFileSync } from 'node:fs';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QuickFind } from './QuickFind';
import type { SavedVenue } from '../lib/supabase';

const mocks = vi.hoisted(() => ({ search: vi.fn(), locate: vi.fn(), photo: vi.fn(), attempt: vi.fn(), forget: vi.fn(), save: vi.fn(), quiet: vi.fn() }));
vi.mock('../lib/aiSave', () => ({ saveSharedVenue: mocks.save }));
vi.mock('../lib/apiKeys', () => ({ searchGooglePlaces: mocks.search, fetchPlacePhoto: mocks.photo }));
vi.mock('../lib/geolocation', () => ({ locateUser: mocks.locate, quietLocation: mocks.quiet }));
vi.mock('./VenueThumb', () => ({ VenueThumb: () => null }));
// The real venue page has its own tests; here only what Quick Find hands it and does with its buttons.
vi.mock('./VenueDetails', () => ({
  VenueDetails: ({ venue, owned, shareUrl, onClose, onPlan }: { venue: SavedVenue; owned: boolean; shareUrl?: string; onClose: () => void; onPlan: () => void }) => (
    <div role="dialog" aria-label={`Venue page ${venue.name}`} data-owned={String(owned)} data-share={shareUrl ?? ''} data-photo={venue.photo_url ?? ''}>
      <button type="button" onClick={onClose}>Back</button>
      <button type="button" onClick={onPlan}>Add to plan</button>
    </div>
  ),
}));
vi.mock('../lib/supabase', () => ({ fetchSavedVenues: async () => saved }));
vi.mock('../lib/attemptId', () => ({ attemptIdFor: mocks.attempt, forgetAttempt: mocks.forget }));

const venue = (id: string, name: string, type: string, lat: number, lon: number): SavedVenue => ({
  id, name, address: `${id} Street`, type: type as SavedVenue['type'], link: null, user_id: 'me', created_at: '',
  lat, lon, tags: [], collection: null, visited: false, personal_note: null, rating: null,
});
const saved: SavedVenue[] = [venue('a', 'Old Faithful', 'food', -33.88, 151.21), venue('b', 'Closer Diner', 'food', -33.871, 151.21), venue('c', 'Sweet Spot', 'dessert', -33.87, 151.21)];

function show(onPlan = vi.fn()) {
  render(<QuickFind open onClose={() => {}} userId="me" onPlan={onPlan} />);
  return onPlan;
}

describe('QuickFind overlay', () => {
  beforeEach(() => {
    mocks.search.mockReset();
    mocks.locate.mockReset();
    mocks.photo.mockReset();
    localStorage.clear();
    mocks.quiet.mockReset();
    mocks.quiet.mockResolvedValue(null);
    let attempt = 0;
    mocks.attempt.mockReset();
    mocks.attempt.mockImplementation(async () => `attempt-${attempt}`);
    mocks.forget.mockReset();
    mocks.forget.mockImplementation(async () => { attempt++; });
    mocks.photo.mockImplementation(async (token: string) => `https://lh3.example/${token}.jpg`);
    mocks.locate.mockResolvedValue({ lat: -33.8701, lon: 151.2101 });
    mocks.search.mockResolvedValue([
      { name: 'Closer Diner', address: 'already saved', lat: -33.871, lon: 151.21 },
      { name: 'New Noodle Bar', address: '9 New St', lat: -33.872, lon: 151.21, venueToken: 'noodle' },
      { name: 'Another New One', address: '10 New St', lat: -33.9, lon: 151.21, venueToken: 'another' },
    ]);
  });

  it('shows one saved and one new place side by side for the chosen category', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    const mine = screen.getByRole('region', { name: 'From your saved places' });
    const fresh = screen.getByRole('region', { name: 'New from Google' });
    expect(await within(mine).findByRole('heading', { name: 'Closer Diner' })).toBeInTheDocument();
    expect(await within(fresh).findByRole('heading', { name: 'New Noodle Bar' })).toBeInTheDocument();
    expect(mocks.search).toHaveBeenCalledWith('restaurant', 'attempt-0', { lat: -33.87, lon: 151.21 }, 20);
  });

  it('tapping Quick Find in the menu goes back to the first step, even mid-search', async () => {
    const user = userEvent.setup();
    let answer: (places: unknown[]) => void = () => {};
    mocks.search.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const { rerender } = render(<QuickFind open onClose={() => {}} userId="me" onPlan={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    await waitFor(() => expect(mocks.search).toHaveBeenCalled());
    rerender(<QuickFind open startOver={1} onClose={() => {}} userId="me" onPlan={vi.fn()} />);
    await act(async () => answer([]));
    expect(await screen.findByRole('heading', { name: 'Quick Find' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'New from Google' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Close Quick Find' })).toBeInTheDocument();
  });

  it('steps to the next place on each side without another Google search', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    const fresh = screen.getByRole('region', { name: 'New from Google' });
    await within(fresh).findByRole('heading', { name: 'New Noodle Bar' });
    await user.click(within(fresh).getByRole('button', { name: 'Another' }));
    expect(within(fresh).getByRole('heading', { name: 'Another New One' })).toBeInTheDocument();
    const mine = screen.getByRole('region', { name: 'From your saved places' });
    await within(mine).findByRole('heading', { name: 'Closer Diner' });
    await user.click(within(mine).getByRole('button', { name: 'Another' }));
    expect(within(mine).getByRole('heading', { name: 'Old Faithful' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Change search' }));
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    expect(mocks.search).toHaveBeenCalledTimes(1);
  });

  it('still shows saved spots when location is refused', async () => {
    const user = userEvent.setup();
    mocks.locate.mockRejectedValue(new Error('Location permission denied. Enter a suburb or postcode instead.'));
    show();
    await user.click(screen.getByRole('button', { name: /Dessert/ }));
    expect(await within(screen.getByRole('region', { name: 'From your saved places' })).findByRole('heading', { name: 'Sweet Spot' })).toBeInTheDocument();
    expect(await screen.findByText('Choose a suburb or turn on location to find new places near you.')).toBeInTheDocument();
    expect(mocks.search).not.toHaveBeenCalled();
  });

  it('says so when there is no saved place in that category', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: /Cafe/ }));
    expect(await screen.findByText('No saved cafe spots yet.')).toBeInTheDocument();
  });

  it('Plan it hands the saved place to the planner', async () => {
    const user = userEvent.setup();
    const onPlan = show();
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    const mine = screen.getByRole('region', { name: 'From your saved places' });
    await user.click(await within(mine).findByRole('button', { name: /Plan it/ }));
    expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ id: 'b', name: 'Closer Diner', source: 'saved' }));
  });

  it('shows the Google place photo, fetched once per place', async () => {
    const user = userEvent.setup();
    const { container } = render(<QuickFind open onClose={() => {}} userId="me" onPlan={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    const fresh = screen.getByRole('region', { name: 'New from Google' });
    await within(fresh).findByRole('heading', { name: 'New Noodle Bar' });
    await waitFor(() => expect(fresh.querySelector('img')?.getAttribute('src')).toBe('https://lh3.example/noodle.jpg'));
    await user.click(within(fresh).getByRole('button', { name: 'Another' }));
    await waitFor(() => expect(fresh.querySelector('img')?.getAttribute('src')).toBe('https://lh3.example/another.jpg'));
    await user.click(within(fresh).getByRole('button', { name: 'Another' }));
    await waitFor(() => expect(fresh.querySelector('img')?.getAttribute('src')).toBe('https://lh3.example/noodle.jpg'));
    expect(mocks.photo).toHaveBeenCalledTimes(2);
    expect(container).toBeTruthy();
  });

  it('the Android app declares location, so the phone can ask for it (regression: Quick Find had no way to get location)', () => {
    const manifest = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
    expect(manifest).toContain('android.permission.ACCESS_COARSE_LOCATION');
    expect(manifest).toContain('android.permission.ACCESS_FINE_LOCATION');
  });

  it('searches near a suburb instead of the phone, without asking for location', async () => {
    const user = userEvent.setup();
    mocks.search.mockImplementation(async (query: string) => query === 'Newtown NSW'
      ? [{ name: 'Newtown', address: 'Newtown NSW 2042', lat: -33.8978, lon: 151.1793 }]
      : [{ name: 'Inner West Diner', address: '1 King St', lat: -33.898, lon: 151.18, venueToken: 'iw' }]);
    show();
    await user.type(screen.getByLabelText('Suburb or postcode'), 'Newtown NSW');
    await user.click(screen.getByRole('button', { name: 'Search suburb' }));
    expect(await screen.findByText('Near Newtown NSW 2042')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    expect(await screen.findByRole('heading', { name: 'Inner West Diner' })).toBeInTheDocument();
    expect(mocks.search).toHaveBeenLastCalledWith('restaurant', 'attempt-0', { lat: -33.9, lon: 151.18 }, 20);
    expect(mocks.locate).not.toHaveBeenCalled();
  });

  it('uses the current location when asked', async () => {
    const user = userEvent.setup();
    show();
    // Small, beside the suburb box (founder, 5 Dec), not a full-width button above it.
    expect(screen.getByRole('button', { name: 'Use my current location' }).closest('form')).toBe(screen.getByLabelText('Suburb or postcode').closest('form'));
    await user.click(screen.getByRole('button', { name: 'Use my current location' }));
    expect(await screen.findByText('Near Your current location')).toBeInTheDocument();
    expect(mocks.locate).toHaveBeenCalledTimes(1);
  });

  it('says so when a suburb cannot be found', async () => {
    const user = userEvent.setup();
    mocks.search.mockResolvedValue([]);
    show();
    await user.type(screen.getByLabelText('Suburb or postcode'), 'Nowhereville{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't find \"Nowhereville\"");
  });

  it('sends a staging attempt id with every Google search, and replaces a spent one once (regression: staging refused searches without one)', async () => {
    const user = userEvent.setup();
    mocks.search.mockRejectedValueOnce(new ProviderUnavailableError('limit', 429, 'attempt_request_limit'));
    show();
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    expect(await screen.findByRole('heading', { name: 'New Noodle Bar' })).toBeInTheDocument();
    expect(mocks.search.mock.calls.map((call) => call[1])).toEqual(['attempt-0', 'attempt-1']);
    expect(mocks.forget).toHaveBeenCalledWith('quick-find');
  });

  it('explains the staging testing limit', async () => {
    const user = userEvent.setup();
    mocks.search.mockRejectedValue(new ProviderUnavailableError('testing_limit', 429, 'testing_limit', undefined, 600));
    show();
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    expect(await screen.findByText(/testing limit for Google searches. Try again in 10 min/)).toBeInTheDocument();
  });

  it("offers the planner's seven categories", () => {
    show();
    for (const name of ['Food', 'Dessert', 'Cafe', 'Bar', 'Nightlife', 'Activity', 'Nature']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${name}$`) })).toBeInTheDocument();
    }
  });

  describe('Nature: walks or parks (regression: it only searched for "park")', () => {
    const nature = (id: string, name: string) => ({ ...venue(id, name, 'activity', -33.88, 151.21), tags: ['category:outdoors'] });
    beforeEach(() => {
      saved.push(nature('w', 'Saved Cliff Walk'), nature('p', 'Saved Corner Park'));
      mocks.search.mockImplementation(async (query: string) => /hiking/.test(query)
        ? [{ name: 'New Falls Track', address: '1 Bush Rd', lat: -33.9, lon: 151.21 }]
        : [{ name: 'New Playground', address: '2 Park Rd', lat: -33.88, lon: 151.21 }]);
    });
    afterEach(() => { saved.splice(-2); });

    it('opens straight on walks, with no page asking which kind (founder, 16 Dec); the switch shows parks, and back again is free', async () => {
      const user = userEvent.setup();
      show();
      await user.click(screen.getByRole('button', { name: /^Nature$/ }));
      expect(screen.getByRole('heading', { level: 1, name: 'Nature near you' })).toBeInTheDocument();
      expect(await screen.findByRole('heading', { name: 'New Falls Track' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Saved Cliff Walk' })).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'Walks and lookouts' })).toBeChecked();
      await user.click(screen.getByRole('radio', { name: 'Parks and picnics' }));
      expect(await screen.findByRole('heading', { name: 'New Playground' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Saved Corner Park' })).toBeInTheDocument();
      await user.click(screen.getByRole('radio', { name: 'Walks and lookouts' }));
      expect(await screen.findByRole('heading', { name: 'New Falls Track' })).toBeInTheDocument();
      expect(mocks.search).toHaveBeenCalledTimes(2);
    });

    it('the other categories have no switch', async () => {
      const user = userEvent.setup();
      show();
      await user.click(screen.getByRole('button', { name: /^Food$/ }));
      expect(await screen.findByRole('heading', { name: 'Food near you' })).toBeInTheDocument();
      expect(screen.queryByRole('radiogroup')).toBeNull();
    });
  });

  it('the arrow at the top leaves Quick Find before a category is picked', async () => {
    const onClose = vi.fn();
    render(<QuickFind open onClose={onClose} userId="me" onPlan={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Close Quick Find' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('opens without the keyboard: the suburb box waits for a tap (regression)', () => {
    show();
    expect(screen.getByRole('heading', { level: 1, name: 'Quick Find' })).toHaveFocus();
    expect(screen.getByLabelText('Suburb or postcode')).not.toHaveFocus();
  });

  it('Plan it on the Google card hands the new place to the planner (regression: only the saved card had it)', async () => {
    const user = userEvent.setup();
    const onPlan = show();
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    const fresh = screen.getByRole('region', { name: 'New from Google' });
    await within(fresh).findByRole('heading', { name: 'New Noodle Bar' });
    await user.click(within(fresh).getByRole('button', { name: /Plan it/ }));
    expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({
      name: 'New Noodle Bar', address: '9 New St', category: 'food', source: 'external', lat: -33.872, lon: 151.21,
    }));
  });

  it('uses what is typed in the suburb box when a category is tapped, without pressing search', async () => {
    const user = userEvent.setup();
    mocks.search.mockImplementation(async (query: string) => query === 'Newtown'
      ? [{ name: 'Newtown', address: 'Newtown NSW 2042', lat: -33.8978, lon: 151.1793 }]
      : [{ name: 'Inner West Diner', address: '1 King St', lat: -33.898, lon: 151.18, venueToken: 'iw' }]);
    show();
    await user.type(screen.getByLabelText('Suburb or postcode'), 'Newtown');
    expect(screen.getByText('Tap a category to search near “Newtown”.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    expect(await screen.findByRole('heading', { name: 'Inner West Diner' })).toBeInTheDocument();
    expect(screen.getByText('Near Newtown NSW 2042')).toBeInTheDocument();
    expect(mocks.search.mock.calls.map((call) => call[0])).toEqual(['Newtown', 'restaurant']);
    expect(mocks.locate).not.toHaveBeenCalled();
  });

  it('remembers the last suburb as the default next time, without searching it again', async () => {
    const user = userEvent.setup();
    mocks.search.mockResolvedValueOnce([{ name: 'Bankstown', address: 'Bankstown NSW 2200', lat: -33.917, lon: 151.035 }]);
    const { unmount } = render(<QuickFind open onClose={() => {}} userId="me" onPlan={vi.fn()} />);
    await user.type(screen.getByLabelText('Suburb or postcode'), 'Bankstown{Enter}');
    await screen.findByText('Near Bankstown NSW 2200');
    unmount();
    mocks.search.mockClear();
    render(<QuickFind open onClose={() => {}} userId="me" onPlan={vi.fn()} />);
    expect(await screen.findByText('Near Bankstown NSW 2200')).toBeInTheDocument();
    expect(screen.getByLabelText('Suburb or postcode')).toHaveValue('Bankstown');
    expect(screen.queryByText(/Tap a category to search near/)).not.toBeInTheDocument();
    expect(mocks.search).not.toHaveBeenCalled();
  });

  it('labels the cards Your saved venues and The Unsaved', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    expect(screen.getByText('Your saved venues')).toBeInTheDocument();
    expect(screen.getByText('The Unsaved')).toBeInTheDocument();
  });

  it('saves the new place with the orange + beside its name, and keeps it on the card', async () => {
    const user = userEvent.setup();
    mocks.save.mockImplementation(async (place: { name: string; address: string }) => place.name === 'New Noodle Bar'
      ? venue("n1", 'New Noodle Bar', 'food', -33.872, 151.21) : null);
    show();
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    const fresh = screen.getByRole('region', { name: 'New from Google' });
    await within(fresh).findByRole('heading', { name: 'New Noodle Bar' });
    const plus = within(fresh).getByRole('button', { name: 'Save New Noodle Bar' });
    expect(plus.closest('div')).toContainElement(within(fresh).getByRole('heading', { name: 'New Noodle Bar' }));
    await user.click(plus);
    expect(await within(fresh).findByRole('status', { name: 'New Noodle Bar saved' })).toBeInTheDocument();
    expect(within(fresh).getByRole('heading', { name: 'New Noodle Bar' })).toBeInTheDocument();
    const [saved, link] = mocks.save.mock.calls[0];
    expect(saved).toMatchObject({ name: 'New Noodle Bar', address: '9 New St', type: 'food', tags: ['category:food'], venueToken: 'noodle' });
    expect(link).toMatch(/^https:\/\/www\.google\.com\/maps\/search\//);
  });

  it('lets you try saving again when it fails', async () => {
    const user = userEvent.setup();
    mocks.save.mockRejectedValue(new Error('down'));
    show();
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    const fresh = screen.getByRole('region', { name: 'New from Google' });
    await user.click(await within(fresh).findByRole('button', { name: 'Save New Noodle Bar' }));
    expect(await within(fresh).findByRole('button', { name: "Couldn't save New Noodle Bar. Try again" })).toBeEnabled();
  });

  it('finds the suburb nearest you, not a famous one far away (regression: Liverpool went to the UK)', async () => {
    const user = userEvent.setup();
    mocks.quiet.mockResolvedValue({ lat: -33.92, lon: 151.04 });
    mocks.search.mockResolvedValueOnce([{ name: 'Liverpool', address: 'Liverpool NSW 2170', lat: -33.92, lon: 150.92 }]);
    show();
    await user.type(screen.getByLabelText('Suburb or postcode'), 'Liverpool{Enter}');
    expect(await screen.findByText('Near Liverpool NSW 2170')).toBeInTheDocument();
    expect(mocks.search).toHaveBeenCalledWith('Liverpool', 'attempt-0', { lat: -33.92, lon: 151.04 }, undefined);
  });

  it('without location, ranks the suburb near the last place used', async () => {
    const user = userEvent.setup();
    localStorage.setItem('unsaved:quick-find:place:me', JSON.stringify({ source: 'suburb', query: 'Bankstown', label: 'Bankstown NSW 2200', coord: { lat: -33.9171, lon: 151.0346 } }));
    mocks.search.mockResolvedValueOnce([{ name: 'Liverpool', address: 'Liverpool NSW 2170', lat: -33.92, lon: 150.92 }]);
    show();
    const box = await screen.findByDisplayValue('Bankstown');
    await user.clear(box);
    await user.type(box, 'Liverpool{Enter}');
    await screen.findByText('Near Liverpool NSW 2170');
    expect(mocks.search).toHaveBeenCalledWith('Liverpool', 'attempt-0', { lat: -33.92, lon: 151.03 }, undefined);
  });

  it('tapping a saved photo opens its venue page; Back returns to the same suggestions without searching again', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    const fresh = screen.getByRole('region', { name: 'New from Google' });
    await within(fresh).findByRole('heading', { name: 'New Noodle Bar' });
    await user.click(within(fresh).getByRole('button', { name: 'Another' }));
    await user.click(screen.getByRole('button', { name: 'Open Closer Diner' }));
    const page = screen.getByRole('dialog', { name: 'Venue page Closer Diner' });
    expect(page).toHaveAttribute('data-owned', 'true');
    // Quick Find steps aside so the venue page is the normal full page (regression: it was cut off and wouldn't scroll).
    expect(screen.queryByRole('region', { name: 'New from Google' })).not.toBeInTheDocument();
    await user.click(within(page).getByRole('button', { name: 'Back' }));
    expect(screen.queryByRole('dialog', { name: /Venue page/ })).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'New from Google' })).getByRole('heading', { name: 'Another New One' })).toBeInTheDocument();
    expect(mocks.search).toHaveBeenCalledTimes(1);
  });

  it('tapping a Google photo opens a venue page for it, with its photo and a Maps link to share; Add to plan plans it', async () => {
    const user = userEvent.setup();
    const onPlan = show();
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    const fresh = screen.getByRole('region', { name: 'New from Google' });
    await within(fresh).findByRole('heading', { name: 'New Noodle Bar' });
    await waitFor(() => expect(fresh.querySelector('img')).not.toBeNull());
    await user.click(within(fresh).getByRole('button', { name: 'Open New Noodle Bar' }));
    const page = await screen.findByRole('dialog', { name: 'Venue page New Noodle Bar' });
    expect(page).toHaveAttribute('data-owned', 'false');
    expect(page).toHaveAttribute('data-photo', 'https://lh3.example/noodle.jpg');
    expect(page.getAttribute('data-share')).toMatch(/^https:\/\/www\.google\.com\/maps\/search\//);
    await user.click(within(page).getByRole('button', { name: 'Add to plan' }));
    expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ name: 'New Noodle Bar', source: 'external', category: 'food' }));
  });

  it("opens on a different place than last time's first pick", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<QuickFind open onClose={() => {}} userId="me" onPlan={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    await screen.findByRole('heading', { name: 'New Noodle Bar' });
    unmount();
    render(<QuickFind open onClose={() => {}} userId="me" onPlan={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    const fresh = screen.getByRole('region', { name: 'New from Google' });
    expect(await within(fresh).findByRole('heading', { name: 'Another New One' })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'From your saved places' })).getByRole('heading', { name: 'Old Faithful' })).toBeInTheDocument();
  });

  it("the phone's Back closes the venue page first, then Quick Find (regression: Back left the app)", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<QuickFind open onClose={onClose} userId="me" onPlan={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    await user.click(await screen.findByRole('button', { name: 'Open Closer Diner' }));
    expect(screen.getByRole('dialog', { name: 'Venue page Closer Diner' })).toBeInTheDocument();
    // Two entries: Quick Find, then the venue page on top.
    const top = (window.history.state as { overlayDepth: number }).overlayDepth;
    act(() => { window.dispatchEvent(new PopStateEvent('popstate', { state: { overlayDepth: top - 1 } })); });
    expect(screen.queryByRole('dialog', { name: /Venue page/ })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    act(() => { window.dispatchEvent(new PopStateEvent('popstate', { state: { overlayDepth: top - 2 } })); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('finds Liverpool NSW even when Google lists the UK first and location is off, using the last place you were', async () => {
    const user = userEvent.setup();
    localStorage.setItem('unsaved:quick-find:place:me', JSON.stringify({ source: 'device', coord: { lat: -33.87, lon: 151.21 } }));
    mocks.search.mockResolvedValueOnce([
      { name: 'Liverpool', address: 'Liverpool, UK', lat: 53.41, lon: -2.98 },
      { name: 'Liverpool', address: 'Liverpool NSW 2170, Australia', lat: -33.92, lon: 150.92 },
    ]);
    show();
    await user.type(screen.getByLabelText('Suburb or postcode'), 'Liverpool{Enter}');
    expect(await screen.findByText('Near Liverpool NSW 2170, Australia')).toBeInTheDocument();
    expect(mocks.search).toHaveBeenCalledWith('Liverpool', 'attempt-0', { lat: -33.87, lon: 151.21 }, undefined);
  });

  it('opens on the choices with no pop-up, and slides to the result and back (founder, 16 Dec)', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { container } = render(<QuickFind open onClose={onClose} userId="me" onPlan={vi.fn()} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    const page = screen.getByRole('region', { name: 'Quick Find' });
    expect(within(page).queryByText(/Your saved venues/)).toBeNull();
    expect(container.querySelector('.animate-slide-right')).not.toBeNull();
    await user.click(within(page).getByRole('button', { name: /^Food$/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(container.querySelector('.animate-slide-right')).not.toBeNull();
    expect(within(page).queryByLabelText('Suburb or postcode')).toBeNull();
    expect(await within(page).findByRole('heading', { name: 'New Noodle Bar' })).toBeInTheDocument();
    expect(within(page).getByRole('heading', { level: 1, name: /Food near you/ })).toBeInTheDocument();
    // Change search slides back to the choices; the arrow at the top returns to the same result.
    await user.click(within(page).getByRole('button', { name: 'Change search' }));
    expect(container.querySelector('.animate-slide-left')).not.toBeNull();
    expect(within(page).getByLabelText('Suburb or postcode')).toBeInTheDocument();
    await user.click(within(page).getByRole('button', { name: 'Back to results' }));
    expect(within(page).getByRole('heading', { name: 'New Noodle Bar' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(mocks.search).toHaveBeenCalledTimes(1);
  });

  it('the slide ends for good, so coming back from a venue page does not replay it', () => {
    const { container } = render(<QuickFind open onClose={vi.fn()} userId="me" onPlan={vi.fn()} />);
    const sliding = container.querySelector('.animate-slide-right')!;
    // The test browser has no AnimationEvent, so React listens for the prefixed name here.
    for (const name of ['animationend', 'webkitAnimationEnd']) fireEvent(sliding, new Event(name, { bubbles: true }));
    expect(container.querySelector('[class*=animate-slide]')).toBeNull();
  });

  it('the page is not a pop-up, so the menu wheel works over it', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    const page = screen.getByRole('region', { name: 'Quick Find' });
    expect(page.closest('[role=dialog]')).toBeNull();
    expect(document.body.style.pointerEvents).not.toBe('none');
  });

  it('starts finding the suburb while you type, so tapping a category needs just the one search', async () => {
    const user = userEvent.setup();
    mocks.search.mockImplementation(async (query: string) => query === 'Newtown'
      ? [{ name: 'Newtown', address: 'Newtown NSW 2042', lat: -33.8978, lon: 151.1793 }]
      : [{ name: 'Inner West Diner', address: '1 King St', lat: -33.898, lon: 151.18, venueToken: 'iw' }]);
    show();
    await user.type(screen.getByLabelText('Suburb or postcode'), 'Newtown');
    await waitFor(() => expect(mocks.search).toHaveBeenCalledWith('Newtown', 'attempt-0', undefined, undefined), { timeout: 2000 });
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    expect(await screen.findByRole('heading', { name: 'Inner West Diner' })).toBeInTheDocument();
    expect(mocks.search.mock.calls.map((c) => c[0])).toEqual(['Newtown', 'restaurant']);
  });

  it('remembers suburbs it has found, so the same suburb next time costs no lookup', async () => {
    const user = userEvent.setup();
    mocks.search.mockResolvedValueOnce([{ name: 'Glebe', address: 'Glebe NSW 2037', lat: -33.88, lon: 151.18 }]);
    const { unmount } = render(<QuickFind open onClose={() => {}} userId="me" onPlan={vi.fn()} />);
    await user.type(screen.getByLabelText('Suburb or postcode'), 'Glebe{Enter}');
    await screen.findByText('Near Glebe NSW 2037');
    unmount();
    localStorage.removeItem('unsaved:quick-find:place:me');
    mocks.search.mockClear();
    show();
    await user.type(screen.getByLabelText('Suburb or postcode'), 'glebe{Enter}');
    expect(await screen.findByText('Near Glebe NSW 2037')).toBeInTheDocument();
    expect(mocks.search).not.toHaveBeenCalled();
  });

  it('shows a searching quokka and bar on each card on its own (founder, 12 and 16 Dec)', async () => {
    const user = userEvent.setup();
    let finish: (v: unknown) => void = () => {};
    mocks.search.mockImplementationOnce(() => new Promise((r) => { finish = r; }));
    show();
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    expect(await within(screen.getByRole('region', { name: 'New from Google' })).findByRole('progressbar', { name: 'Quick Find progress' })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'From your saved places' })).getByRole('progressbar', { name: 'Quick Find progress' })).toBeInTheDocument();
    expect(screen.queryByText(/One of yours, one new/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Change search' })).toHaveClass('btn-add');
    const title = screen.getByRole('heading', { level: 1 });
    expect(title.lastElementChild?.tagName.toLowerCase()).toBe('svg'); // the category icon sits after "… near you"
    // While loading: no saved venue yet and no coloured card edges (founder, 14 Dec).
    const mine = screen.getByRole('region', { name: 'From your saved places' });
    expect(within(mine).queryByRole('heading')).toBeNull();
    expect(mine).not.toHaveClass('flow-box');
    finish([{ name: 'New Noodle Bar', address: '9 New St', lat: -33.872, lon: 151.21, venueToken: 'noodle' }]);
    expect(await screen.findByRole('heading', { name: 'New Noodle Bar' }, { timeout: 5000 })).toBeInTheDocument();
    expect(within(mine).getByRole('heading')).toBeInTheDocument();
    expect(mine).toHaveClass('flow-box');
    expect(screen.getByRole('region', { name: 'New from Google' })).toHaveClass('flow-box');
  });

  it('shows the searching quokka while finding your location', async () => {
    const user = userEvent.setup();
    mocks.locate.mockImplementation(() => new Promise(() => {}));
    show();
    await user.click(screen.getByRole('button', { name: 'Use my current location' }));
    expect(await screen.findByRole('progressbar', { name: 'Quick Find progress' })).toBeInTheDocument();
  });


  it('with current location remembered, searches from it at once instead of waiting for the phone', async () => {
    const user = userEvent.setup();
    localStorage.setItem('unsaved:quick-find:place:me', JSON.stringify({ source: 'device', coord: { lat: -33.87, lon: 151.21 } }));
    mocks.locate.mockImplementation(() => new Promise(() => {}));
    show();
    await user.click(screen.getByRole('button', { name: /^Food$/ }));
    expect(await screen.findByRole('heading', { name: 'New Noodle Bar' })).toBeInTheDocument();
    expect(mocks.search).toHaveBeenCalledWith('restaurant', 'attempt-0', { lat: -33.87, lon: 151.21 }, 20);
  });
});
