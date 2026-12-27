import { ProviderUnavailableError } from '../lib/providerErrors';
import { readFileSync } from 'node:fs';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QuickFind } from './QuickFind';
import { resetCacheForTests } from '../lib/cache';
import type { SavedVenue } from '../lib/supabase';

const mocks = vi.hoisted(() => ({
  search: vi.fn(), locate: vi.fn(), photo: vi.fn(), attempt: vi.fn(), forget: vi.fn(), save: vi.fn(), quiet: vi.fn(), shared: vi.fn(), remove: vi.fn(), saves: vi.fn(),
  discover: vi.fn(), suggested: vi.fn(), copy: vi.fn(),
}));
vi.mock('../lib/aiSave', () => ({ saveSharedVenue: mocks.save, sharedPageLink: mocks.shared, shareRecommendationOrigin: () => null }));
vi.mock('../lib/apiKeys', () => ({
  searchGooglePlaces: mocks.search, fetchQuickFindPhoto: mocks.photo, PhotoLimitError: class PhotoLimitError extends Error {},
  // Every search, whichever way it is asked, is in `search`; what a daily-limited one adds is in `discover`.
  discoverPlaces: async (query: string, attempt: string, near: unknown, extra: unknown) => {
    const answer = await mocks.discover(extra);
    return answer ?? { places: await mocks.search(query, attempt, near, 20), next: null, left: 9 };
  },
  SearchLimitError: class SearchLimitError extends Error { retryAfterSeconds = 3600; },
}));
vi.mock('../lib/geolocation', () => ({ locateUser: mocks.locate, quietLocation: mocks.quiet }));
// The real venue page has its own tests; here only what Quick Find hands it and does with its buttons.
vi.mock('./VenueDetails', () => ({
  VenueDetails: ({ venue, owned, photoCredit, shareLink, saveVenue, onClose, onPlan, onCopied, onSaved }: {
    venue: SavedVenue; owned: boolean; photoCredit?: { name: string } | null; shareLink?: () => Promise<string>;
    saveVenue?: () => Promise<{ venue: SavedVenue; existed: boolean }>; onClose: () => void; onPlan: () => void; onCopied: (v: SavedVenue) => void; onSaved: (v: SavedVenue) => void;
  }) => (
    <div role="dialog" aria-label={`Venue page ${venue.name}`} data-owned={String(owned)} data-photo={venue.photo_url ?? ''} data-credit={photoCredit?.name ?? ''}>
      <button type="button" onClick={onClose}>Back</button>
      <button type="button" onClick={onPlan}>Add to plan</button>
      <button type="button" onClick={() => onSaved({ ...venue, rating: 5 })}>Rate</button>
      <button type="button" onClick={async (e) => { const at = e.currentTarget; at.dataset.link = await shareLink!(); }}>Share</button>
      <button type="button" onClick={async () => onCopied((await saveVenue!()).venue)}>Save on page</button>
    </div>
  ),
}));
vi.mock('../lib/supabase', () => ({ fetchSavedVenues: mocks.saves, deleteSavedVenue: mocks.remove, fetchSuggestedVenues: mocks.suggested, copyVenueToLibrary: mocks.copy }));
vi.mock('../lib/attemptId', () => ({ attemptIdFor: mocks.attempt, forgetAttempt: mocks.forget }));

const venue = (id: string, name: string, type = 'food', created_at = new Date().toISOString()): SavedVenue => ({
  id, name, address: `${id} Street`, type: type as SavedVenue['type'], link: null, user_id: 'me', created_at,
  lat: -33.871, lon: 151.21, tags: [], collection: null, visited: false, personal_note: null, rating: null,
});
const NOODLE = { name: 'New Noodle Bar', address: '9 New St', lat: -33.872, lon: 151.21, venueToken: 'noodle' };
const ANOTHER = { name: 'Another New One', address: '10 New St', lat: -33.9, lon: 151.21, venueToken: 'another' };
const NEWTOWN = { name: 'Newtown', address: 'Newtown NSW 2042', lat: -33.8978, lon: 151.1793 };
const PLACE = 'unsaved:quick-find:place:me';
const HERE = { source: 'suburb', query: 'Sydney', label: 'Sydney NSW 2000', coord: { lat: -33.8701, lon: 151.2101 } };
const known = (value: unknown = HERE) => localStorage.setItem(PLACE, JSON.stringify(value));

const props = { userId: 'me', onPlan: () => {} };
const show = (over: Partial<Parameters<typeof QuickFind>[0]> = {}) => render(<QuickFind open {...props} {...over} />);
const cardNamed = (name: string) => screen.findByRole('article', { name });
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const type = (text: string) => userEvent.type(screen.getByLabelText('Search a suburb, tag or venue'), text);
const queries = () => mocks.search.mock.calls.map((call) => call[0]);

/** The test browser has no pointer events of its own. */
class TestPointer extends MouseEvent {
  pointerId = 1; isPrimary = true;
}
/** A drag, slow unless `ms` (how long each half takes) says otherwise. */
function drag(card: HTMLElement, x: number, y = 0, ms = 400) {
  let at = 1000;
  const fire = (name: string, clientX: number, clientY: number, wait: number) => {
    const event = new TestPointer(name, { bubbles: true, cancelable: true, button: 0, clientX, clientY });
    Object.defineProperty(event, 'timeStamp', { value: at += wait });
    fireEvent(card, event);
  };
  fire('pointerdown', 200, 200, 0);
  fire('pointermove', 200 + x / 2, 200 + y / 2, ms);
  fire('pointermove', 200 + x, 200 + y, ms);
  fire('pointerup', 200 + x, 200 + y, 0);
}

describe('Quick Find', () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) mock.mockReset();
    localStorage.clear();
    resetCacheForTests();
    mocks.quiet.mockResolvedValue(null);
    mocks.suggested.mockResolvedValue([]);
    let attempt = 0;
    mocks.attempt.mockImplementation(async () => `attempt-${attempt}`);
    mocks.forget.mockImplementation(async () => { attempt++; });
    mocks.photo.mockImplementation(async (token: string) => ({ url: `https://lh3.example/${token}.jpg`, credit: { name: `By ${token}`, uri: null } }));
    mocks.locate.mockResolvedValue({ lat: -33.8701, lon: 151.2101 });
    mocks.saves.mockResolvedValue([venue('b', 'Closer Diner')]);
    mocks.save.mockImplementation(async (place: { name: string }) => venue(`saved-${place.name}`, place.name));
    mocks.remove.mockResolvedValue(undefined);
    mocks.shared.mockResolvedValue('https://theunsaved.app/place/shared-1');
    mocks.search.mockResolvedValue([{ name: 'Closer Diner', address: 'already saved', lat: -33.871, lon: 151.21 }, ANOTHER, NOODLE]);
  });
  afterEach(() => { vi.useRealTimers(); });

  describe('opening', () => {
    it('opens straight on the nearest new cafe by the last place used, leaving out what is already saved', async () => {
      known();
      show();
      expect(await cardNamed('New Noodle Bar')).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 2, name: 'Cafe near Sydney' })).toBeInTheDocument();
      expect(mocks.search).toHaveBeenCalledTimes(1);
      expect(mocks.search).toHaveBeenCalledWith('cafe', 'attempt-0', { lat: -33.87, lon: 151.21 }, 20);
      expect(mocks.locate).not.toHaveBeenCalled();
      expect(screen.queryByText('Closer Diner')).toBeNull();
    });

    it('asks where to look when it has no place yet, and searches only once told', async () => {
      show();
      expect(await screen.findByRole('heading', { name: 'Where should we look?' })).toBeInTheDocument();
      expect(mocks.search).not.toHaveBeenCalled();
      expect(mocks.locate).not.toHaveBeenCalled();
      await press('Use my location');
      expect(await cardNamed('New Noodle Bar')).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 2, name: 'Cafe near you' })).toBeInTheDocument();
    });

    it('says so when location is refused, and still offers a suburb', async () => {
      mocks.locate.mockRejectedValue(new Error('Location permission denied. Enter a suburb or postcode instead.'));
      show();
      await press('Use my location');
      expect(await screen.findByRole('alert')).toHaveTextContent('Location permission denied. Search a suburb instead.');
      expect(screen.getByRole('heading', { name: 'Where should we look?' })).toBeInTheDocument();
    });

    it('opens on the last category used', async () => {
      known();
      const { unmount } = show();
      await cardNamed('New Noodle Bar');
      await press('Bar');
      unmount();
      show();
      expect(await screen.findByRole('heading', { level: 2, name: 'Bar near Sydney' })).toBeInTheDocument();
    });

    it("opens on a different place than last time's", async () => {
      known();
      const { unmount } = show();
      await cardNamed('New Noodle Bar');
      unmount();
      show();
      expect(await cardNamed('Another New One')).toBeInTheDocument();
    });

    it('opening it again in the same session is free, and still moves on to another place', async () => {
      known();
      const { rerender } = show();
      await cardNamed('New Noodle Bar');
      rerender(<QuickFind {...props} open={false} />);
      rerender(<QuickFind {...props} open />);
      expect(await cardNamed('Another New One')).toBeInTheDocument();
      expect(mocks.search).toHaveBeenCalledTimes(1);
    });

    it('with current location remembered, a slow phone only delays it a moment', async () => {
      known({ source: 'device', coord: { lat: -33.87, lon: 151.21 } });
      mocks.locate.mockImplementation(() => new Promise(() => {}));
      show();
      expect(await screen.findByRole('article', { name: 'New Noodle Bar' }, { timeout: 4000 })).toBeInTheDocument();
      expect(mocks.search).toHaveBeenCalledWith('cafe', 'attempt-0', { lat: -33.87, lon: 151.21 }, 20);
    });

    it('with current location remembered, pays for one search where the phone is now, not where it was', async () => {
      known({ source: 'device', coord: { lat: -33.5, lon: 151 } });
      show();
      await cardNamed('New Noodle Bar');
      expect(mocks.search.mock.calls.map((call) => call[2])).toEqual([{ lat: -33.87, lon: 151.21 }]);
    });

    it('does not open the keyboard (regression)', async () => {
      known();
      show();
      await cardNamed('New Noodle Bar');
      expect(screen.getByLabelText('Search a suburb, tag or venue')).not.toHaveFocus();
    });

    it('is not a pop-up, so the menu works over it', async () => {
      known();
      show();
      await cardNamed('New Noodle Bar');
      expect(screen.getByRole('region', { name: 'Quick Find' }).closest('[role=dialog]')).toBeNull();
      expect(document.body.style.pointerEvents).not.toBe('none');
    });

    it('the Android app declares location, so the phone can ask for it (regression: Quick Find had no way to get location)', () => {
      const manifest = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
      expect(manifest).toContain('android.permission.ACCESS_COARSE_LOCATION');
      expect(manifest).toContain('android.permission.ACCESS_FINE_LOCATION');
    });
  });

  describe('swiping', () => {
    beforeEach(() => known());

    it('right saves and left skips', async () => {
      show();
      drag(await cardNamed('New Noodle Bar'), 120);
      const next = await cardNamed('Another New One');
      expect(screen.getByRole('status')).toHaveTextContent('Saved New Noodle Bar');
      expect(mocks.save).toHaveBeenCalledTimes(1);
      const [place, link] = mocks.save.mock.calls[0];
      expect(place).toMatchObject({ name: 'New Noodle Bar', address: '9 New St', type: 'food', tags: ['category:cafe'], venueToken: 'noodle' });
      expect(link).toMatch(/^https:\/\/www\.google\.com\/maps\/search\//);
      drag(next, -120);
      expect(await screen.findByRole('heading', { name: 'That’s everything here' })).toBeInTheDocument();
      expect(mocks.save).toHaveBeenCalledTimes(1);
      expect(mocks.search).toHaveBeenCalledTimes(1);
    });

    it('a small drag, or an up-and-down one, does nothing: no save, no skip, no page opened', async () => {
      show();
      const card = await cardNamed('New Noodle Bar');
      drag(card, 60);
      fireEvent.click(card); // the click a browser sends after a drag
      drag(card, 30, 200);
      expect(screen.getByRole('article', { name: 'New Noodle Bar' })).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(mocks.save).not.toHaveBeenCalled();
    });

    it('a quick short flick counts, with a light vibration (regression: only a long drag did, so it felt slow)', async () => {
      const vibrate = vi.fn();
      Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vibrate });
      show();
      const card = await cardNamed('New Noodle Bar');
      drag(card, 40);
      expect(vibrate).not.toHaveBeenCalled();
      drag(card, -40, 0, 30);
      expect(await cardNamed('Another New One')).toBeInTheDocument();
      expect(vibrate).toHaveBeenCalledTimes(1);
      expect(mocks.save).not.toHaveBeenCalled();
      delete (navigator as { vibrate?: unknown }).vibrate;
    });

    it('the next card waits behind, drawn but out of reach, and comes forward as the same element', async () => {
      show();
      await cardNamed('New Noodle Bar');
      const waiting = document.querySelector('article[aria-label="Another New One"]')!;
      expect(waiting).toHaveAttribute('aria-hidden', 'true');
      expect(waiting).toHaveAttribute('inert');
      await press('Skip');
      expect(await cardNamed('Another New One')).toBe(waiting);
      expect(waiting).not.toHaveAttribute('inert');
    });

    it('the buttons do the same, and work from the keyboard', async () => {
      show();
      await cardNamed('New Noodle Bar');
      screen.getByRole('button', { name: 'Save' }).focus();
      await userEvent.keyboard('{Enter}');
      await cardNamed('Another New One');
      expect(mocks.save).toHaveBeenCalledTimes(1);
      await press('Skip');
      expect(await screen.findByRole('heading', { name: 'That’s everything here' })).toBeInTheDocument();
    });

    it('sends no moving picture of the card when the phone asks for less motion', async () => {
      const animate = vi.fn(() => ({}));
      Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animate });
      const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: query.includes('reduce'), addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList);
      show();
      await cardNamed('New Noodle Bar');
      await press('Skip');
      await cardNamed('Another New One');
      expect(animate).not.toHaveBeenCalled();
      media.mockImplementation(() => ({ matches: false, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList);
      await press('Skip');
      expect(animate).toHaveBeenCalledTimes(1);
      media.mockRestore();
      delete (HTMLElement.prototype as { animate?: unknown }).animate;
    });

    it('a failed save brings the card back with a message, and can be tried again', async () => {
      mocks.save.mockRejectedValueOnce(new Error('down'));
      show();
      await cardNamed('New Noodle Bar');
      await press('Save');
      expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save New Noodle Bar, so it's back. Try again.");
      expect(await cardNamed('New Noodle Bar')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Saved/ })).toBeNull();
      await press('Save');
      expect(await screen.findByRole('button', { name: 'Saved 1' })).toBeInTheDocument();
    });

    it('lists what was saved this visit, and opens it', async () => {
      show();
      await cardNamed('New Noodle Bar');
      await press('Save');
      await userEvent.click(await screen.findByRole('button', { name: 'Saved 1' }));
      await userEvent.click(within(screen.getByRole('dialog', { name: 'Saved this visit' })).getByRole('button', { name: /New Noodle Bar/ }));
      expect(await screen.findByRole('dialog', { name: 'Venue page New Noodle Bar' })).toHaveAttribute('data-owned', 'true');
    });

    it('the end offers another category and the skipped places again', async () => {
      show();
      await cardNamed('New Noodle Bar');
      await press('Skip');
      await press('Save');
      await userEvent.click(await screen.findByRole('button', { name: 'See 1 skipped again' }));
      expect(await cardNamed('New Noodle Bar')).toBeInTheDocument();
      expect(mocks.search).toHaveBeenCalledTimes(1);
      await press('Skip');
      await press('Try Bar');
      expect(await screen.findByRole('heading', { level: 2, name: 'Bar near Sydney' })).toBeInTheDocument();
    });

    it('says so when there is nothing new', async () => {
      mocks.search.mockResolvedValue([]);
      show();
      expect(await screen.findByRole('heading', { name: 'Nothing new found here' })).toBeInTheDocument();
    });
  });

  describe('distance', () => {
    beforeEach(() => known());
    const open = async () => { await userEvent.click(await screen.findByRole('button', { name: /^Distance:/ })); return screen.findByRole('dialog', { name: 'How far?' }); };

    it('starts on a 10 km drive, and shows a rough time on each card', async () => {
      show();
      const card = await cardNamed('New Noodle Bar');
      expect(screen.getByRole('button', { name: 'Distance: 10 km, Drive' })).toBeInTheDocument();
      expect(card).toHaveTextContent(/~\d+ min drive/);
    });

    it('walk, public transport or drive, in 1 km steps; nothing changes or costs until Show is tapped', async () => {
      show();
      await cardNamed('New Noodle Bar');
      await press('Skip');
      await cardNamed('Another New One');
      const paid = mocks.photo.mock.calls.length;
      const box = await open();
      expect(within(box).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Walk', 'Public transport', 'Drive']);
      await userEvent.click(within(box).getByRole('radio', { name: 'Walk' }));
      const slider = within(box).getByRole('slider', { name: 'Distance' });
      expect(slider).toHaveAttribute('step', '1');
      expect(slider).toHaveValue('2');
      expect(within(box).getByRole('button', { name: 'Nothing left this close' })).toBeInTheDocument();
      await userEvent.click(within(box).getByRole('button', { name: '1 km more' }));
      expect(slider).toHaveValue('3');
      fireEvent.change(slider, { target: { value: '4' } });
      expect(slider).toHaveAttribute('aria-valuetext', 'Within 4 kilometres');
      await userEvent.click(within(box).getByRole('button', { name: 'Show 1 place' }));
      expect(await cardNamed('Another New One')).toHaveTextContent(/min walk/);
      expect(screen.getByRole('button', { name: 'Distance: 4 km, Walk' })).toBeInTheDocument();
      expect(mocks.search).toHaveBeenCalledTimes(1);
      expect(mocks.photo).toHaveBeenCalledTimes(paid);
    });

    it('closing the window changes nothing', async () => {
      show();
      await cardNamed('New Noodle Bar');
      const box = await open();
      await userEvent.click(within(box).getByRole('radio', { name: 'Walk' }));
      await userEvent.click(within(box).getByRole('button', { name: 'Close' }));
      expect(screen.getByRole('button', { name: 'Distance: 10 km, Drive' })).toBeInTheDocument();
    });

    it('when it runs out, offers to look further for free, and remembers the choice', async () => {
      localStorage.setItem('unsaved:quick-find:reach:other:me', JSON.stringify({ mode: 'walking', km: { walking: 1, transit: 10, driving: 10 } }));
      const { unmount } = show();
      await cardNamed('New Noodle Bar');
      await press('Skip');
      expect(await screen.findByRole('heading', { name: 'Nothing else within 1 km' })).toBeInTheDocument();
      expect(screen.getByText('There is 1 more place further away.')).toBeInTheDocument();
      await press('Look within 4 km');
      expect(await cardNamed('Another New One')).toBeInTheDocument();
      expect(mocks.search).toHaveBeenCalledTimes(1);
      unmount();
      show();
      expect(await screen.findByRole('button', { name: 'Distance: 4 km, Walk' })).toBeInTheDocument();
      // Nature keeps its own, and starts further out.
      await press('Nature');
      expect(screen.getByRole('button', { name: 'Distance: 25 km, Drive' })).toBeInTheDocument();
    });
  });

  describe('From Saved', () => {
    const mine = { ...venue('mine', 'My Old Cafe', 'food'), tags: ['category:cafe'], photo_url: 'https://lh3.example/kept.jpg' };
    const theirs = { ...mine, id: 'theirs', name: 'Friend Cafe', user_id: 'friend' };
    beforeEach(() => { known(); mocks.saves.mockResolvedValue([mine, theirs]); mocks.search.mockResolvedValue([NOODLE]); });

    it('shows one of your saves, clearly labelled, with its kept photo and no paid lookup', async () => {
      show();
      const first = await cardNamed('New Noodle Bar');
      expect(within(first).queryByText('From Saved')).toBeNull();
      await press('Skip');
      const card = await cardNamed('My Old Cafe');
      expect(within(card).getByText('From Saved')).toBeInTheDocument();
      expect(card.querySelector('img')).toHaveAttribute('src', 'https://lh3.example/kept.jpg');
      expect(mocks.photo.mock.calls).toEqual([['noodle']]);
      expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
      expect(screen.queryByText('Friend Cafe')).toBeNull();
    });

    it('right opens your venue page and saves nothing; Undo brings the card back and deletes nothing', async () => {
      show();
      await cardNamed('New Noodle Bar');
      await press('Skip');
      drag(await cardNamed('My Old Cafe'), 120);
      expect(await screen.findByRole('dialog', { name: 'Venue page My Old Cafe' })).toHaveAttribute('data-owned', 'true');
      await press('Rate');
      await press('Back');
      await press('Undo');
      expect(await cardNamed('My Old Cafe')).toBeInTheDocument();
      expect(mocks.save).not.toHaveBeenCalled();
      expect(mocks.remove).not.toHaveBeenCalled();
      // Opened again, it is the edited venue, not the old copy.
      await press('Open');
      expect(await screen.findByRole('dialog', { name: 'Venue page My Old Cafe' })).toBeInTheDocument();
    });
  });

  describe('On The Unsaved', () => {
    const member = { id: 'shared-1', name: 'Member Cafe', address: '5 Old St', type: 'food', link: null, lat: -33.8715, lon: 151.21, tags: ['category:cafe'], photo_url: 'https://lh3.example/member.jpg', is_mine: false };
    beforeEach(() => { known(); mocks.saves.mockResolvedValue([]); mocks.search.mockResolvedValue([NOODLE]); mocks.suggested.mockResolvedValue([member]); });

    it('mixes in a place other people saved, labelled, with its free photo; saving it links to the shared venue', async () => {
      mocks.copy.mockResolvedValue({ venue: venue('copied', 'Member Cafe'), existed: false });
      show();
      // The free card is first; Google is asked once it is swiped, and Undo goes back to it.
      await cardNamed('Member Cafe');
      expect(mocks.search).not.toHaveBeenCalled();
      expect(mocks.suggested).toHaveBeenCalledWith({ lat: -33.87, lon: 151.21 }, 'cafe');
      await press('Skip');
      await cardNamed('New Noodle Bar');
      await press('Undo');
      const card = await cardNamed('Member Cafe');
      expect(within(card).getByText('On The Unsaved')).toBeInTheDocument();
      expect(card.querySelector('img')).toHaveAttribute('src', 'https://lh3.example/member.jpg');
      expect(mocks.photo.mock.calls).toEqual([['noodle']]);
      await press('Save');
      await screen.findByRole('button', { name: 'Saved 1' });
      expect(mocks.copy).toHaveBeenCalledWith(expect.objectContaining({ venue_id: 'shared-1' }), null);
      expect(mocks.save).not.toHaveBeenCalled();
      await press('Undo');
      await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith('copied'));
    });

    it('opens its page as a venue not yet saved, and a save there finishes the card', async () => {
      mocks.search.mockResolvedValue([]);
      mocks.copy.mockResolvedValue({ venue: venue('copied', 'Member Cafe'), existed: false });
      show();
      await cardNamed('Member Cafe');
      await press('Open Member Cafe');
      expect(await screen.findByRole('dialog', { name: 'Venue page Member Cafe' })).toHaveAttribute('data-owned', 'false');
      await press('Save on page');
      await press('Back');
      expect(await screen.findByRole('heading', { name: 'That’s everything here' })).toBeInTheDocument();
    });

    it('goes on without them when they cannot be fetched', async () => {
      mocks.suggested.mockRejectedValue(new Error('missing'));
      show();
      expect(await cardNamed('New Noodle Bar')).toBeInTheDocument();
    });
  });

  describe('ten searches a day', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ ...NOODLE, name: `Cafe ${i + 1}`, address: `${i + 1} New St`, lat: -33.871 - i / 1000, venueToken: `t${i + 1}` }));
    const mine = { ...venue('mine', 'My Old Bar', 'bar'), tags: ['category:bar'] };
    const usedUp = async () => { throw new (await import('../lib/apiKeys')).SearchLimitError(3600); };
    beforeEach(() => { known(); mocks.saves.mockResolvedValue([mine]); });

    it('swiping is unlimited: only a search is ever counted', async () => {
      mocks.search.mockResolvedValue(many.slice(0, 20));
      show();
      for (let i = 1; i <= 20; i++) { await cardNamed(`Cafe ${i}`); await press('Skip'); }
      expect(await screen.findByRole('heading', { name: 'That’s everything here' })).toBeInTheDocument();
      expect(mocks.discover).toHaveBeenCalledTimes(1);
    // Twenty cards in a row take a while on a busy computer.
    }, 20_000);

    it('finds 20 more on request, saying what it uses; Undo still goes back in order', async () => {
      mocks.discover.mockResolvedValueOnce({ places: [many[0]], next: 'page-2', left: 7 }).mockResolvedValueOnce({ places: [many[0], many[1]], next: null, left: 6 });
      show();
      await cardNamed('Cafe 1');
      await press('Skip');
      expect(await screen.findByText('This uses 1 of your 7 searches left today.')).toBeInTheDocument();
      await press('Find 20 more');
      expect(await cardNamed('Cafe 2')).toBeInTheDocument();
      expect(mocks.discover).toHaveBeenLastCalledWith({ page: 'page-2' });
      await press('Skip');
      expect(await screen.findByRole('heading', { name: 'That’s everything here' })).toBeInTheDocument();
      await press('Undo');
      expect(await cardNamed('Cafe 2')).toBeInTheDocument();
    });

    it('a failed "20 more" says so and can be tried again', async () => {
      mocks.discover.mockResolvedValueOnce({ places: [many[0]], next: 'page-2', left: 7 }).mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce({ places: [many[1]], next: null, left: 6 });
      show();
      await cardNamed('Cafe 1');
      await press('Skip');
      await userEvent.click(await screen.findByRole('button', { name: 'Find 20 more' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Google search is busy');
      await press('Find 20 more');
      expect(await cardNamed('Cafe 2')).toBeInTheDocument();
    });

    it('with none left, shows what is already on The Unsaved and your saves, then says so', async () => {
      mocks.discover.mockImplementation(usedUp);
      show();
      expect(await screen.findByRole('heading', { name: 'You’ve used today’s searches' })).toBeInTheDocument();
      await press('Bar');
      expect(within(await cardNamed('My Old Bar')).getByText('From Saved')).toBeInTheDocument();
      expect(mocks.search).not.toHaveBeenCalled();
    });

    it('tells the server when there are few saves in a category, so its first search always works', async () => {
      mocks.saves.mockResolvedValue(Array.from({ length: 5 }, (_, i) => ({ ...venue(`c${i}`, `Kept ${i}`), tags: ['category:bar'] })));
      mocks.search.mockResolvedValue([NOODLE]);
      const { unmount } = show();
      await cardNamed('New Noodle Bar');
      expect(mocks.discover).toHaveBeenLastCalledWith({ first: 'cafe' });
      unmount();
      show();
      await press('Bar');
      await cardNamed('New Noodle Bar');
      expect(mocks.discover).toHaveBeenLastCalledWith({});
    });

    it('an admin is never shown a count', async () => {
      mocks.discover.mockResolvedValue({ places: [many[0]], next: 'page-2', left: 0 });
      show({ unlimited: true });
      await cardNamed('Cafe 1');
      await press('Skip');
      expect(await screen.findByRole('button', { name: 'Find 20 more' })).toBeInTheDocument();
      expect(screen.queryByText(/left today/)).toBeNull();
    });

    it('a place looked up by name still works, and is not counted', async () => {
      mocks.discover.mockImplementation(usedUp);
      show();
      await screen.findByRole('heading', { name: 'You’ve used today’s searches' });
      mocks.search.mockResolvedValue([many[11]]);
      await type('Cafe 12');
      await userEvent.click(screen.getByRole('button', { name: /Find a place called/ }));
      expect(await cardNamed('Cafe 12')).toBeInTheDocument();
    });
  });

  describe('undo', () => {
    beforeEach(() => known());

    it('waits for something to undo, then brings a skipped card back', async () => {
      show();
      await cardNamed('New Noodle Bar');
      expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
      await press('Skip');
      await cardNamed('Another New One');
      await press('Undo');
      expect(await cardNamed('New Noodle Bar')).toBeInTheDocument();
      expect(mocks.remove).not.toHaveBeenCalled();
    });

    it('removes the save that swipe made', async () => {
      show();
      await cardNamed('New Noodle Bar');
      await press('Save');
      await screen.findByRole('button', { name: 'Saved 1' });
      await press('Undo');
      await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith('saved-New Noodle Bar'));
      expect(await cardNamed('New Noodle Bar')).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Saved 1' })).toBeNull());
    });

    it('never deletes a venue that was saved before', async () => {
      mocks.save.mockResolvedValue(venue('old', 'New Noodle Bar', 'food', '2026-01-01T00:00:00Z'));
      show();
      await cardNamed('New Noodle Bar');
      await press('Save');
      await screen.findByRole('button', { name: 'Saved 1' });
      await press('Undo');
      expect(await screen.findByText('New Noodle Bar stays in your saved venues')).toBeInTheDocument();
      expect(mocks.remove).not.toHaveBeenCalled();
    });

    it('never deletes when the saved list could not be checked', async () => {
      mocks.saves.mockRejectedValue(new Error('offline'));
      mocks.search.mockResolvedValue([ANOTHER, NOODLE]);
      show();
      await cardNamed('New Noodle Bar');
      await press('Save');
      await screen.findByRole('button', { name: 'Saved 1' });
      await press('Undo');
      expect(await screen.findByText('New Noodle Bar stays in your saved venues')).toBeInTheDocument();
      expect(mocks.remove).not.toHaveBeenCalled();
    });

    it('never deletes a save that has been rated or changed since', async () => {
      show();
      await cardNamed('New Noodle Bar');
      await press('Save');
      await userEvent.click(await screen.findByRole('button', { name: 'Saved 1' }));
      await userEvent.click(within(screen.getByRole('dialog', { name: 'Saved this visit' })).getByRole('button', { name: /New Noodle Bar/ }));
      await press('Rate');
      await press('Back');
      await press('Undo');
      expect(await screen.findByText('New Noodle Bar stays in your saved venues')).toBeInTheDocument();
      expect(mocks.remove).not.toHaveBeenCalled();
    });

    it('waits for a save still in progress, then removes it', async () => {
      let finish: (row: SavedVenue) => void = () => {};
      mocks.save.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
      show();
      await cardNamed('New Noodle Bar');
      await press('Save');
      await press('Undo');
      expect(mocks.remove).not.toHaveBeenCalled();
      await act(async () => finish(venue('late', 'New Noodle Bar')));
      await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith('late'));
      expect(screen.queryByRole('button', { name: /^Saved/ })).toBeNull();
    });

    it('save, undo, save again ends saved', async () => {
      const order: string[] = [];
      mocks.save.mockImplementation(async (place: { name: string }) => { order.push('save'); return venue(`row-${order.length}`, place.name); });
      mocks.remove.mockImplementation(async () => { order.push('remove'); });
      show();
      await cardNamed('New Noodle Bar');
      await press('Save');
      await press('Undo');
      await press('Save');
      expect(await screen.findByRole('button', { name: 'Saved 1' })).toBeInTheDocument();
      expect(order).toEqual(['save', 'remove', 'save']);
    });

    it('says so when the save could not be removed', async () => {
      mocks.remove.mockRejectedValue(new Error('down'));
      show();
      await cardNamed('New Noodle Bar');
      await press('Save');
      await screen.findByRole('button', { name: 'Saved 1' });
      await press('Undo');
      expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't undo the save. New Noodle Bar is still in your saved venues.");
    });
  });

  describe('categories', () => {
    beforeEach(() => known());

    it('all seven stay on screen while swiping, searching and at the end', async () => {
      const seven = () => { for (const name of ['Food', 'Dessert', 'Cafe', 'Bar', 'Nightlife', 'Activity', 'Nature']) expect(screen.getByRole('button', { name })).toBeInTheDocument(); };
      show();
      await cardNamed('New Noodle Bar');
      seven();
      await type('glebe');
      seven();
      await press('Clear search');
      await press('Skip');
      await press('Skip');
      await screen.findByRole('heading', { name: 'That’s everything here' });
      seven();
    });

    it('each keeps its place, so going back to one costs nothing', async () => {
      show();
      await cardNamed('New Noodle Bar');
      await press('Skip');
      await cardNamed('Another New One');
      await press('Food');
      await cardNamed('New Noodle Bar');
      await press('Cafe');
      expect(await cardNamed('Another New One')).toBeInTheDocument();
      expect(queries()).toEqual(['cafe', 'restaurant']);
    });

    it('Nature opens on walks, with a switch to parks; back again is free', async () => {
      mocks.search.mockImplementation(async (query: string) => /hiking/.test(query)
        ? [{ name: 'New Falls Track', address: '1 Bush Rd', lat: -33.9, lon: 151.21 }]
        : [{ name: 'New Playground', address: '2 Park Rd', lat: -33.88, lon: 151.21 }]);
      show();
      await press('Nature');
      expect(await cardNamed('New Falls Track')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('radio', { name: 'Parks and picnics' }));
      expect(await cardNamed('New Playground')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('radio', { name: 'Walks and lookouts' }));
      expect(await cardNamed('New Falls Track')).toBeInTheDocument();
      expect(queries().filter((q) => /hiking/.test(q))).toHaveLength(1);
      await press('Food');
      expect(screen.queryByRole('radiogroup', { name: 'Kind of nature' })).toBeNull();
    });

    it('a slow answer for one category never shows under another', async () => {
      let answer: (places: unknown[]) => void = () => {};
      mocks.search.mockImplementation((query: string) => query === 'cafe' ? new Promise((resolve) => { answer = resolve; }) : Promise.resolve([ANOTHER]));
      show();
      await press('Food');
      await cardNamed('Another New One');
      await act(async () => answer([NOODLE]));
      expect(screen.getByRole('article', { name: 'Another New One' })).toBeInTheDocument();
      await press('Cafe');
      expect(await cardNamed('New Noodle Bar')).toBeInTheDocument();
    });

    it('tapping Quick Find in the menu returns to the cards, even mid-search', async () => {
      const { rerender } = show();
      await cardNamed('New Noodle Bar');
      await type('gle');
      rerender(<QuickFind open {...props} startOver={1} />);
      expect(await cardNamed('New Noodle Bar')).toBeInTheDocument();
      expect(screen.getByLabelText('Search a suburb, tag or venue')).toHaveValue('');
    });
  });

  describe('free until someone uses it (founder, 27 Dec 2026: Discover opens on it)', () => {
    const member = (id: string, name: string) => ({ id, name, address: `${id} Old St`, type: 'food', link: null, lat: -33.8715, lon: 151.21, tags: ['category:cafe'], photo_url: `https://lh3.example/${id}.jpg`, is_mine: false });
    beforeEach(() => { known(); mocks.saves.mockResolvedValue([]); mocks.search.mockResolvedValue([NOODLE]); mocks.suggested.mockResolvedValue([member('m1', 'First Cafe'), member('m2', 'Second Cafe'), member('m3', 'Third Cafe')]); });

    it('opening it twice asks Google for nothing; the first swipe asks once, and the card on top stays', async () => {
      const { rerender } = show();
      await cardNamed('First Cafe');
      // Opening it again starts on another.
      rerender(<QuickFind {...props} open={false} />); rerender(<QuickFind {...props} open />);
      await cardNamed('Second Cafe');
      expect(mocks.search).not.toHaveBeenCalled();
      await press('Skip');
      await waitFor(() => expect(mocks.search).toHaveBeenCalledTimes(1));
      await act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
      expect(await cardNamed('Third Cafe')).toBeInTheDocument();
      await press('Undo');
      expect(await cardNamed('Second Cafe')).toBeInTheDocument();
      await press('Skip'); await press('Skip');
      await waitFor(() => expect(screen.queryByRole('article', { name: 'Third Cafe' })).toBeNull());
      expect(mocks.search).toHaveBeenCalledTimes(1);
    });

    it('choosing a kind of place asks at once', async () => {
      show();
      await cardNamed('First Cafe');
      await press('Food');
      await waitFor(() => expect(queries()).toEqual(['restaurant']));
    });

    it('when Google fails, the free cards go on, and the end offers another try', async () => {
      mocks.suggested.mockResolvedValue([member('m1', 'First Cafe')]);
      mocks.search.mockRejectedValueOnce(new Error('busy'));
      show();
      await cardNamed('First Cafe');
      await press('Skip');
      await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
      expect(await cardNamed('New Noodle Bar')).toBeInTheDocument();
    });
  });

  describe('opened from the tile on Home (founder, 26 Dec 2026)', () => {
    const tenjo: SavedVenue = { ...venue('s1', 'Tenjo'), user_id: '', venue_id: 's1', photo_url: 'https://example.com/t.jpg' };

    it('shows that place first, then the usual cards, and Undo brings it back', async () => {
      known();
      show({ first: tenjo });
      expect(await cardNamed('Tenjo')).toBeInTheDocument();
      await press('Skip');
      expect(await cardNamed('New Noodle Bar')).toBeInTheDocument();
      expect(screen.queryByRole('article', { name: 'Tenjo' })).toBeNull();
      await press('Undo');
      expect(await cardNamed('Tenjo')).toBeInTheDocument();
    });

    it('shows it at once, with no location and before any search has answered', async () => {
      mocks.search.mockReturnValue(new Promise(() => {}));
      show({ first: tenjo });
      expect(await cardNamed('Tenjo')).toBeInTheDocument();
      mocks.copy.mockResolvedValue({ venue: { ...tenjo, id: 'mine', user_id: 'me' }, existed: false });
      await press('Save');
      await waitFor(() => expect(mocks.copy).toHaveBeenCalledWith(tenjo, null));
    });

    it('a place of mine opens instead of saving, and another category puts it away', async () => {
      known();
      show({ first: venue('m1', 'My Diner') });
      expect(await cardNamed('My Diner')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Open' })).toBeInTheDocument();
      await press('Dessert');
      await waitFor(() => expect(screen.queryByRole('article', { name: 'My Diner' })).toBeNull());
    });
  });

  describe('search', () => {
    beforeEach(() => known());

    it('asks Google for nothing while typing, only when a choice is tapped', async () => {
      show();
      await cardNamed('New Noodle Bar');
      mocks.search.mockClear();
      await type('Newtown{Enter}');
      await new Promise((resolve) => { setTimeout(resolve, 900); });
      expect(mocks.search).not.toHaveBeenCalled();
      mocks.search.mockImplementation(async (query: string) => query === 'Newtown' ? [NEWTOWN] : [NOODLE]);
      await press(/^Near “Newtown”/);
      expect(await screen.findByRole('heading', { level: 2, name: 'Cafe near Newtown' })).toBeInTheDocument();
      await cardNamed('New Noodle Bar');
      expect(queries()).toEqual(['Newtown', 'cafe']);
      expect(mocks.search).toHaveBeenLastCalledWith('cafe', 'attempt-0', { lat: -33.9, lon: 151.18 }, 20);
      expect(mocks.locate).not.toHaveBeenCalled();
    });

    // An iPhone leaves the search box selected when a button is tapped, which kept its keyboard over the cards.
    it('puts the phone keyboard away once a choice is tapped', async () => {
      mocks.search.mockImplementation(async (query: string) => query === 'Newtown' ? [NEWTOWN] : [NOODLE]);
      show();
      await cardNamed('New Noodle Bar');
      await type('Newtown');
      expect(screen.getByRole('textbox')).toHaveFocus();
      fireEvent.click(screen.getByRole('button', { name: /^Near “Newtown”/ }));
      await screen.findByRole('heading', { level: 2, name: 'Cafe near Newtown' });
      expect(screen.getByRole('textbox')).not.toHaveFocus();
    });

    it('remembers a suburb it has found, so the next time costs no lookup', async () => {
      mocks.search.mockImplementation(async (query: string) => query === 'Newtown' ? [NEWTOWN] : [NOODLE]);
      const { unmount } = show();
      await cardNamed('New Noodle Bar');
      await type('Newtown');
      await press(/^Near “Newtown”/);
      await screen.findByRole('heading', { level: 2, name: 'Cafe near Newtown' });
      unmount();
      known();
      mocks.search.mockClear();
      show();
      await type('newtown');
      await press(/^Near “newtown”/);
      await screen.findByRole('heading', { level: 2, name: 'Cafe near Newtown' });
      await cardNamed('New Noodle Bar');
      expect(queries()).not.toContain('newtown');
    });

    it('a known tag is one search near the chosen place, in Google’s order', async () => {
      show();
      await cardNamed('New Noodle Bar');
      await type('matcha');
      await press(/^Matcha/);
      expect(await screen.findByRole('heading', { level: 2, name: 'Matcha near Sydney' })).toBeInTheDocument();
      expect(await cardNamed('Another New One')).toBeInTheDocument();
      expect(mocks.search).toHaveBeenLastCalledWith('matcha', 'attempt-0', { lat: -33.87, lon: 151.21 }, 20);
    });

    it('one of your saved venues opens its page for free', async () => {
      show();
      await cardNamed('New Noodle Bar');
      await type('closer');
      await press(/^Closer Diner/);
      expect(await screen.findByRole('dialog', { name: 'Venue page Closer Diner' })).toHaveAttribute('data-owned', 'true');
      expect(mocks.search).toHaveBeenCalledTimes(1);
    });

    it('finds a place by name, even one already saved', async () => {
      show();
      await cardNamed('New Noodle Bar');
      await type('Closer Diner');
      await press(/^Find a place called/);
      expect(await cardNamed('Closer Diner')).toBeInTheDocument();
      expect(mocks.search).toHaveBeenLastCalledWith('Closer Diner', 'attempt-0', { lat: -33.87, lon: 151.21 }, 5);
    });

    it('says so when a suburb cannot be found, and keeps the cards', async () => {
      show();
      await cardNamed('New Noodle Bar');
      mocks.search.mockResolvedValueOnce([]);
      await type('Nowhereville');
      await press(/^Near/);
      expect(await screen.findByRole('alert')).toHaveTextContent('Couldn\'t find "Nowhereville"');
      expect(screen.getByRole('article', { name: 'New Noodle Bar' })).toBeInTheDocument();
    });

    it('finds the suburb nearest you, not a famous one far away (regression: Liverpool went to the UK)', async () => {
      show();
      await cardNamed('New Noodle Bar');
      mocks.search.mockResolvedValueOnce([
        { name: 'Liverpool', address: 'Liverpool, UK', lat: 53.41, lon: -2.98 },
        { name: 'Liverpool', address: 'Liverpool NSW 2170, Australia', lat: -33.92, lon: 150.92 },
      ]);
      await type('Liverpool');
      await press(/^Near/);
      await screen.findByRole('heading', { level: 2, name: 'Cafe near Liverpool' });
      expect(mocks.search).toHaveBeenCalledWith('Liverpool', 'attempt-0', { lat: -33.87, lon: 151.21 });
      expect(JSON.parse(localStorage.getItem(PLACE)!).label).toBe('Liverpool NSW 2170, Australia');
    });

    it('sends a staging attempt id with every Google search, and replaces a spent one once (regression: staging refused searches without one)', async () => {
      mocks.search.mockRejectedValueOnce(new ProviderUnavailableError('limit', 429, 'attempt_request_limit'));
      show();
      await cardNamed('New Noodle Bar');
      expect(mocks.search.mock.calls.map((call) => call[1])).toEqual(['attempt-0', 'attempt-1']);
      expect(mocks.forget).toHaveBeenCalledWith('quick-find');
    });

    it('explains the staging testing limit, and tries again when asked, not by itself', async () => {
      mocks.search.mockRejectedValueOnce(new ProviderUnavailableError('testing_limit', 429, 'testing_limit', undefined, 600));
      show();
      expect(await screen.findByText(/testing limit for Google searches. Try again in 10 min/)).toBeInTheDocument();
      expect(mocks.search).toHaveBeenCalledTimes(1);
      await press('Try again');
      expect(await cardNamed('New Noodle Bar')).toBeInTheDocument();
    });

    it('fetches an old set again so its stamps still work, keeping the same card', async () => {
      const now = vi.spyOn(Date, 'now');
      show();
      await cardNamed('New Noodle Bar');
      const later = Date.parse(new Date().toISOString()) + 51 * 60 * 1000;
      now.mockReturnValue(later);
      mocks.search.mockResolvedValue([{ ...NOODLE, venueToken: 'noodle-2' }, { ...ANOTHER, venueToken: 'another-2' }]);
      await press('Skip');
      await waitFor(() => expect(mocks.search).toHaveBeenCalledTimes(2));
      await cardNamed('Another New One');
      await press('Save');
      expect(mocks.save.mock.calls[0][0]).toMatchObject({ venueToken: 'another-2' });
      expect(mocks.search).toHaveBeenCalledTimes(2);
      now.mockRestore();
    });
  });

  describe('photos and the venue page', () => {
    beforeEach(() => known());

    it('loads only this card’s photo and the next two, once each, with the photographer’s name', async () => {
      mocks.search.mockResolvedValue([NOODLE, ANOTHER, { ...ANOTHER, name: 'Third Place', lat: -33.91, venueToken: 'third' }, { ...ANOTHER, name: 'Fourth Place', lat: -33.92, venueToken: 'fourth' }]);
      show();
      const card = await cardNamed('New Noodle Bar');
      await waitFor(() => expect(card.querySelector('img')).toHaveAttribute('src', 'https://lh3.example/noodle.jpg'));
      expect(within(card).getByText(/By noodle/)).toBeInTheDocument();
      expect(mocks.photo.mock.calls.map(([token]) => token).sort()).toEqual(['another', 'noodle', 'third']);
      await press('Skip');
      await press('Undo');
      await cardNamed('New Noodle Bar');
      expect(mocks.photo.mock.calls.filter(([token]) => token === 'noodle')).toHaveLength(1);
    });

    it('past the photo limit the card still works, with its category icon', async () => {
      const { PhotoLimitError } = await import('../lib/apiKeys');
      mocks.photo.mockRejectedValue(new PhotoLimitError());
      show();
      const card = await cardNamed('New Noodle Bar');
      expect(card.querySelector('img')).toBeNull();
      expect(await within(card).findByText('Photo limit reached for now')).toBeInTheDocument();
      await press('Save');
      expect(mocks.save).toHaveBeenCalledTimes(1);
    });

    it('a photo that failed to load is asked for once more', async () => {
      mocks.photo.mockRejectedValueOnce(new Error('weak signal'));
      show();
      const card = await cardNamed('New Noodle Bar');
      await waitFor(() => expect(card.querySelector('img')).toHaveAttribute('src', 'https://lh3.example/noodle.jpg'), { timeout: 3000 });
      expect(within(card).queryByText(/Photo limit/)).toBeNull();
    });

    it('a tap opens the venue page with the photo and credit, storing nothing; Back returns to the same card', async () => {
      show();
      const card = await cardNamed('New Noodle Bar');
      await waitFor(() => expect(card.querySelector('img')).not.toBeNull());
      await press('Open New Noodle Bar');
      const page = await screen.findByRole('dialog', { name: 'Venue page New Noodle Bar' });
      expect(page).toHaveAttribute('data-owned', 'false');
      expect(page).toHaveAttribute('data-photo', 'https://lh3.example/noodle.jpg');
      expect(page).toHaveAttribute('data-credit', 'By noodle');
      expect(mocks.save).not.toHaveBeenCalled();
      expect(mocks.shared).not.toHaveBeenCalled();
      await press('Back');
      expect(await cardNamed('New Noodle Bar')).toBeInTheDocument();
      expect(mocks.search).toHaveBeenCalledTimes(1);
    });

    it('Share sends the shared page, made once; or the Maps link when it cannot be made', async () => {
      show();
      await cardNamed('New Noodle Bar');
      await press('Open New Noodle Bar');
      const share = await screen.findByRole('button', { name: 'Share' });
      mocks.shared.mockRejectedValueOnce(new Error('down'));
      await userEvent.click(share);
      await waitFor(() => expect(share.dataset.link).toMatch(/^https:\/\/www\.google\.com\/maps\/search\//));
      await userEvent.click(share);
      await waitFor(() => expect(share.dataset.link).toBe('https://theunsaved.app/place/shared-1'));
      await userEvent.click(share);
      expect(mocks.shared).toHaveBeenCalledTimes(2);
      expect(mocks.shared).toHaveBeenCalledWith(expect.objectContaining({ venueToken: 'noodle' }));
    });

    it('saving on the page links it like a swipe, moves to the next card, and Undo keeps it', async () => {
      show();
      await cardNamed('New Noodle Bar');
      await press('Open New Noodle Bar');
      await userEvent.click(await screen.findByRole('button', { name: 'Save on page' }));
      expect(mocks.save.mock.calls[0][0]).toMatchObject({ name: 'New Noodle Bar', venueToken: 'noodle' });
      await press('Back');
      expect(await cardNamed('Another New One')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Saved 1' })).toBeInTheDocument();
      await press('Undo');
      expect(await screen.findByText('New Noodle Bar stays in your saved venues')).toBeInTheDocument();
      expect(mocks.remove).not.toHaveBeenCalled();
    });

    it('Add to plan is on the venue page', async () => {
      const onPlan = vi.fn();
      show({ onPlan });
      await cardNamed('New Noodle Bar');
      await press('Open New Noodle Bar');
      await userEvent.click(await screen.findByRole('button', { name: 'Add to plan' }));
      expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ name: 'New Noodle Bar', source: 'external', category: 'cafe' }));
    });

    it("the phone's Back closes the venue page and leaves the cards (regression: Back left the app)", async () => {
      show();
      await cardNamed('New Noodle Bar');
      await press('Open New Noodle Bar');
      await screen.findByRole('dialog', { name: 'Venue page New Noodle Bar' });
      const top = (window.history.state as { overlayDepth: number }).overlayDepth;
      act(() => { window.dispatchEvent(new PopStateEvent('popstate', { state: { overlayDepth: top - 1 } })); });
      expect(screen.queryByRole('dialog', { name: /Venue page/ })).toBeNull();
      expect(await cardNamed('New Noodle Bar')).toBeInTheDocument();
    });

    it('opened from Discover for matcha, it asks Google for that at once, and the phone goes back to Discover', async () => {
      const onBack = vi.fn();
      show({ start: { kind: 'tag', tag: 'specialty:matcha' }, onBack });
      await waitFor(() => expect(queries()).toEqual(['matcha']));
      act(() => { window.dispatchEvent(new PopStateEvent('popstate', { state: { overlayDepth: 0 } })); });
      expect(onBack).toHaveBeenCalled();
    });

    it('the X closes the search list, and its title stands at the top', async () => {
      show({ head: <h1>Quick Find</h1> });
      await cardNamed('New Noodle Bar');
      await type('gle');
      await press('Clear search');
      expect(await cardNamed('New Noodle Bar')).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 1, name: 'Quick Find' })).toBeInTheDocument();
    });
  });
});
