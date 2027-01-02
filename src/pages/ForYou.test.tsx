import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ForYouPlace } from '../lib/supabase';
import { resetCacheForTests } from '../lib/cache';

const api = vi.hoisted(() => ({ fetchForYou: vi.fn(), countForYou: vi.fn(), fetchSavedVenues: vi.fn(), copyVenueToLibrary: vi.fn(), deleteSavedVenue: vi.fn(), fetchDiscoverFeed: vi.fn(), fetchAlbumNews: vi.fn(), fetchFriendsRatings: vi.fn(), fetchSuggestedVenues: vi.fn(), fetchVenueBranches: vi.fn() }));
const social = vi.hoisted(() => ({ fetchAvoid: vi.fn(), saveAvoid: vi.fn(), setPlaceHidden: vi.fn(), setPlaceLiked: vi.fn(), reportPlace: vi.fn(), fetchPlaceReviews: vi.fn() }));
const me = vi.hoisted(() => ({ needs: [] as string[] }));
const google = vi.hoisted(() => vi.fn());
const photo = vi.hoisted(() => vi.fn());
const renew = vi.hoisted(() => vi.fn());
const feed = vi.hoisted(() => ({ discoverPlaces: vi.fn(), fetchFeedPlaces: vi.fn(), fetchQuickFindPhoto: vi.fn() }));
const saveGoogle = vi.hoisted(() => vi.fn());
vi.mock('../lib/aiSave', async (real) => ({ ...await real<object>(), saveSharedVenue: saveGoogle }));
const picks = vi.hoisted(() => ({ popUps: [], picks: [] as unknown[] }));
vi.mock('../lib/supabase', async (real) => ({ ...await real<object>(), ...api }));
vi.mock('../lib/placeSocial', async (real) => ({ ...await real<object>(), ...social }));
vi.mock('../lib/apiKeys', async (real) => ({ ...await real<object>(), searchGooglePlaces: google, fetchSharedPhoto: photo, renewPhoto: renew, ...feed }));
vi.mock('../lib/attemptId', () => ({ attemptIdFor: async () => 'a', forgetAttempt: vi.fn() }));
vi.mock('../lib/geolocation', () => ({ locateUser: vi.fn(), quietLocation: async () => null }));
vi.mock('../lib/picks', async (real) => ({ ...await real<object>(), usePicks: () => picks }));
vi.mock('../components/VenueDetails', () => ({ VenueDetails: ({ venue, owned, onClose }: { venue: { name: string }; owned: boolean; onClose: () => void }) => <div role="dialog" aria-label={`Venue page ${venue.name}`} data-owned={owned}><button onClick={onClose}>Close page</button></div> }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'me', user_metadata: {} } }, displayName: 'Robin', dietaryPreferences: me.needs }) }));
import { ForYouPage } from './ForYou';
import { resetTopUpsForTests } from '../lib/feedTopUp';

const place = (n: number, over: Partial<ForYouPlace> = {}): ForYouPlace => ({ place_id: `p${n}`, name: `Place ${n}`, address: `${n} King St, Newtown NSW 2042`, type: 'food', category: 'food', lat: -33.9, lon: 151.18, tags: ['category:food'], photo_url: null, diets: [], savers: 3, likes: 0, liked: false, reviews: 0, stars: null, because: null, is_mine: false, total: 1, ...over });
const does = { onSide: vi.fn(), onPlan: vi.fn() };
let visit = 0;
const open = () => render(<ForYouPage visit={visit} {...does} />);
const asked = () => api.fetchForYou.mock.calls.slice(-1)[0][1];
const card = (name: string) => screen.findByRole('article', { name });

beforeEach(() => {
  visit++; localStorage.clear(); resetCacheForTests(); google.mockReset().mockResolvedValue([]); photo.mockReset().mockResolvedValue(null); picks.picks = [];
  Object.values(api).forEach((f) => f.mockReset().mockResolvedValue([])); Object.values(does).forEach((f) => f.mockReset());
  Object.values(social).forEach((f) => f.mockReset().mockResolvedValue([])); me.needs = [];
  api.fetchForYou.mockResolvedValue([place(1)]); api.countForYou.mockResolvedValue(23); resetTopUpsForTests(); saveGoogle.mockReset();
  feed.discoverPlaces.mockReset().mockResolvedValue({ places: [], next: null, left: 9 }); feed.fetchFeedPlaces.mockReset().mockResolvedValue([]); feed.fetchQuickFindPhoto.mockReset().mockResolvedValue(null);
});

it('says something over a place only when there is something to say, and never who saved it', async () => {
  api.fetchForYou.mockResolvedValue([place(1, { because: 'cuisine:japanese', savers: 5 }), place(2, { savers: 0 })]);
  open();
  expect(await card('Place 1')).toHaveTextContent('5 people saved this'); expect(await card('Place 1')).not.toHaveTextContent(/Because|The Unsaved/);
  expect((await card('Place 2')).querySelector('.venue-label')).toBeNull(); expect(await card('Place 2')).toHaveTextContent('Food · Newtown');
  expect(google).not.toHaveBeenCalled();
});

it('says a place suits my diet only because someone marked it', async () => {
  me.needs = ['vegan'];
  api.fetchForYou.mockResolvedValue([place(1, { diets: ['vegan', 'halal'] }), place(2, { diets: ['halal'], savers: 0 })]);
  open(); expect(await card('Place 1')).toHaveTextContent('Marked vegan'); expect((await card('Place 2')).querySelector('.venue-label')).toBeNull();
});

it('a photo that no longer loads is replaced by a new one, with its own photographer (29 Dec)', async () => {
  renew.mockResolvedValue({ url: 'https://lh3.googleusercontent.com/new', credit: { name: 'Sam Lee', uri: null } });
  api.fetchForYou.mockResolvedValue([place(1, { photo_url: 'https://lh3.googleusercontent.com/old', photo_by: 'Old Name', photo_checked: true })]);
  open(); const one = await card('Place 1');
  expect(one).toHaveTextContent('Old Name');
  await act(async () => { fireEvent.error(one.querySelector('img')!); });
  expect(renew).toHaveBeenCalledWith('p1', false);
  expect(one.querySelector('img')).toHaveAttribute('src', 'https://lh3.googleusercontent.com/new');
  expect(one).toHaveTextContent('Sam Lee'); expect(one).not.toHaveTextContent('Old Name');
});

describe('something new each time', () => {
  type Seen = { cb: IntersectionObserverCallback; el?: Element; margin?: string };
  let watched: Seen[] = [];
  const see = (el: Element, margin?: string) => act(() => watched.filter((w) => w.el === el && w.margin === margin).forEach((w) => w.cb([{ isIntersecting: true, target: el } as unknown as IntersectionObserverEntry], {} as IntersectionObserver)));
  /** On a slow computer a card can be found a moment before it is being watched. */
  const watching = (el: Element, margin?: string) => waitFor(() => expect(watched.some((w) => w.el === el && w.margin === margin)).toBe(true));
  beforeEach(() => {
    watched = [];
    vi.stubGlobal('IntersectionObserver', class { me: Seen; constructor(cb: IntersectionObserverCallback, o?: { rootMargin?: string }) { this.me = { cb, margin: o?.rootMargin }; watched.push(this.me); } observe(el: Element) { this.me.el = el; } disconnect() { this.me.el = undefined; } });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('what I looked at goes to the end next time, not while I scroll', async () => {
    api.fetchForYou.mockResolvedValue([place(1), place(2)]);
    const first = open(), one = await card('Place 1');
    await watching(one.firstElementChild!); vi.useFakeTimers(); see(one.firstElementChild!); act(() => { vi.advanceTimersByTime(1000); }); vi.useRealTimers();
    expect(asked().seen).toEqual([]);
    // To Friends and back: the same list, not asked for again.
    first.unmount(); const again = open(); await card('Place 1'); expect(api.fetchForYou).toHaveBeenCalledTimes(1);
    again.unmount(); visit++; open(); await waitFor(() => expect(asked().seen).toEqual(['p1']));
  });

  describe('never runs dry', () => {
    const found = (n: number, over = {}) => ({ name: `Google ${n}`, address: `${n} Crown St, Surry Hills NSW 2010`, lat: -33.88, lon: 151.21, category: 'cafe', venueToken: `t${n}`, ...over });
    const mine = (id: string, over = {}) => ({ id, user_id: 'me', name: `Mine ${id}`, address: `${id} High St, Newtown NSW 2042`, type: 'food', lat: -33.9, lon: 151.18, tags: [], visited: false, photo_url: null, created_at: '2026-01-01', ...over });
    const nearEnd = async () => { await waitFor(() => expect(watched.some((w) => w.margin === '1200px' && w.el)).toBe(true)); await act(async () => { watched.filter((w) => w.el && w.margin === '1200px').forEach((w) => w.cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver)); }); };
    const names = () => screen.getAllByRole('article').map((a) => a.getAttribute('aria-label'));

    it('asks Google once, only near the end of what is new, then shows my own places, then seen ones', async () => {
      api.fetchForYou.mockResolvedValue([place(1), place(2, { seen: true })]); feed.fetchFeedPlaces.mockResolvedValue([found(1), found(2)]);
      api.fetchSavedVenues.mockResolvedValue([mine('a'), mine('b', { visited: true }), mine('c', { lat: -37.8, lon: 144.9 })]);
      const first = open(); await card('Place 1'); expect(feed.fetchFeedPlaces).not.toHaveBeenCalled();
      await nearEnd(); await card('Google 1');
      expect(names()).toEqual(['Place 1', 'Google 1', 'Google 2', 'Mine a', 'Place 2']);
      expect(screen.getByRole('heading', { name: 'More near Sydney' })).toBeInTheDocument(); expect(screen.getByRole('heading', { name: 'Saved, not visited yet' })).toBeInTheDocument();
      first.unmount(); visit++; open(); await card('Google 1'); expect(feed.fetchFeedPlaces).toHaveBeenCalledTimes(1);
    });

    it('says Google Maps on a Google place even without a photo, with Plan and Save only, and pays for a photo once', async () => {
      api.fetchForYou.mockResolvedValue([]); feed.fetchFeedPlaces.mockResolvedValue([found(1)]);
      const first = open(); await nearEnd(); const one = await card('Google 1');
      expect(screen.getByRole('heading', { name: 'Popular near Sydney' })).toBeInTheDocument();
      expect(within(one).getByText('Google Maps')).toHaveAttribute('translate', 'no');
      expect(within(one).queryByRole('button', { name: /Like|Reviews/ })).toBeNull(); expect(within(one).getByRole('button', { name: 'Plan Google 1' })).toBeInTheDocument();
      feed.fetchQuickFindPhoto.mockResolvedValue({ url: 'https://lh3.googleusercontent.com/x', credit: { name: 'Sam Lee', uri: null } });
      see(one.firstElementChild!, '400px'); await waitFor(() => expect(one).toHaveTextContent('Google Maps · Photo: Sam Lee'));
      first.unmount(); open(); see((await card('Google 1')).firstElementChild!, '400px'); await waitFor(() => expect(screen.getByText(/Sam Lee/)).toBeInTheDocument());
      expect(feed.fetchQuickFindPhoto).toHaveBeenCalledTimes(1);
    });

    it('saves a Google place where it is, and it stays there', async () => {
      feed.fetchFeedPlaces.mockResolvedValue([found(1)]); saveGoogle.mockResolvedValue(mine('new', { name: 'Google 1', address: '1 Crown St, Surry Hills NSW 2010', created_at: new Date().toISOString() }));
      open(); await nearEnd(); await userEvent.click(await screen.findByRole('button', { name: 'Save Google 1' }));
      await waitFor(() => expect(within(screen.getByRole('article', { name: 'Google 1' })).getByText('Saved')).toBeInTheDocument());
      expect(saveGoogle.mock.calls[0][0]).toMatchObject({ venueToken: 't1' }); expect(names()).toEqual(['Place 1', 'Google 1']);
    });

    it('goes on without Google when there is no more today, and leaves out what I never want', async () => {
      social.fetchAvoid.mockResolvedValue(['category:bar']); feed.fetchFeedPlaces.mockResolvedValue([found(1, { category: 'bar' })]);
      api.fetchForYou.mockResolvedValue([]);
      open(); await nearEnd(); expect(await screen.findByText('Nothing saved near Sydney yet')).toBeInTheDocument(); expect(screen.getByRole('button', { name: 'Look somewhere else' })).toBeInTheDocument();
    });

    it('does not ask when something was searched for', async () => {
      open(); await card('Place 1'); await userEvent.type(screen.getByRole('textbox'), 'pho{Enter}'); await card('Place 1');
      await waitFor(() => expect(watched.some((w) => w.margin === '1200px' && w.el)).toBe(false)); expect(feed.fetchFeedPlaces).not.toHaveBeenCalled();
    });
  });

  it('asks for a missing photo once it is near, and names who took it', async () => {
    photo.mockResolvedValue({ url: 'https://lh3.googleusercontent.com/x', credit: { name: 'Sam Lee', uri: null } });
    api.fetchForYou.mockResolvedValue([place(1, { photo_checked: false }), place(2, { photo_checked: false }), place(3, { photo_checked: true })]);
    open(); const one = await card('Place 1');
    expect(photo).not.toHaveBeenCalled();
    await watching(one.firstElementChild!, '400px');
    see(one.firstElementChild!, '400px'); see((await card('Place 3')).firstElementChild!, '400px');
    expect(await within(one).findByText(/Sam Lee/)).toBeInTheDocument();
    expect(photo.mock.calls).toEqual([['p1']]);
  });
});

it('says when everything new was seen, and goes on with the rest', async () => {
  api.fetchForYou.mockResolvedValue([place(1), place(2, { seen: true }), place(3, { seen: true })]);
  open(); await card('Place 1');
  const items = [...screen.getByRole('list', { name: 'Places for you' }).children].map((li) => li.textContent);
  expect(items).toHaveLength(4); expect(items[1]).toContain('You’ve seen everything near Sydney');
});

it('a wrong place can be reported, and leaves the feed at once', async () => {
  api.fetchForYou.mockResolvedValue([place(1), place(2)]);
  open(); await userEvent.click(within(await card('Place 1')).getByRole('button', { name: 'More for Place 1' }));
  await userEvent.click(await screen.findByRole('button', { name: /^Something’s wrong here/ }));
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'What’s wrong here?' })).getByRole('button', { name: /^Wrong kind of place/ }));
  await waitFor(() => expect(social.reportPlace).toHaveBeenCalledWith('p1', 'kind'));
  expect(screen.queryByRole('article', { name: 'Place 1' })).toBeNull();
  social.reportPlace.mockRejectedValue(new Error('offline'));
  await userEvent.click(within(await card('Place 2')).getByRole('button', { name: 'More for Place 2' }));
  await userEvent.click(await screen.findByRole('button', { name: /^Something’s wrong here/ })); await userEvent.click(await screen.findByRole('button', { name: /^It has closed/ }));
  expect(await screen.findByText(/That didn’t work/)).toBeInTheDocument(); expect(await card('Place 2')).toBeInTheDocument();
});

it('Plan is one tap, the search stays at the top, and there is no Quick Find any more (founder, 30 Dec 2026)', async () => {
  open(); await userEvent.click(within(await card('Place 1')).getByRole('button', { name: 'Plan Place 1' }));
  expect(does.onPlan).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('search').parentElement).toHaveClass('sticky');
  expect(screen.getByRole('button', { name: 'Filter' }).closest('.sticky')).toBeNull();
  expect(screen.queryByRole('button', { name: /Quick Find/ })).toBeNull();
});

it('a like shows at once, and goes back if it could not be saved', async () => {
  open(); const one = within(await card('Place 1'));
  await userEvent.click(one.getByRole('button', { name: 'Like Place 1' }));
  expect(await one.findByRole('button', { name: 'Like Place 1, 1 like' })).toHaveAttribute('aria-pressed', 'true');
  expect(social.setPlaceLiked).toHaveBeenCalledWith('p1', true);
  social.setPlaceLiked.mockRejectedValue(new Error('offline'));
  await userEvent.click(one.getByRole('button', { name: 'Like Place 1, 1 like' }));
  expect(await screen.findByText(/Couldn’t take back your like/)).toBeInTheDocument();
  expect(one.getByRole('button', { name: 'Like Place 1, 1 like' })).toHaveAttribute('aria-pressed', 'true');
});

it('reviews open under the place, not in a window', async () => {
  social.fetchPlaceReviews.mockResolvedValue([{ id: 'r', by_name: 'Mia', is_own: false, stars: 4, body: 'Get the noodles', photos: [], waiting: 0, created_at: '2026-12-20', edited: false }]);
  api.fetchForYou.mockResolvedValue([place(1, { reviews: 1, stars: 4 })]);
  open(); const one = within(await card('Place 1'));
  await userEvent.click(one.getByRole('button', { name: 'Reviews of Place 1, 4 stars from 1' }));
  expect(await one.findByText('Get the noodles')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('the review button stays the same after reviews, opens and closes them, and keeps what was half written', async () => {
  const mia = { id: 'r', by_name: 'Mia', is_own: false, stars: 4, body: 'Get the noodles', photos: [], waiting: 0, created_at: '2026-12-20', edited: false };
  social.fetchPlaceReviews.mockResolvedValue([mia]);
  api.fetchForYou.mockResolvedValue([place(1, { reviews: 1, stars: 4 }), place(2)]);
  open(); const one = within(await card('Place 1')), button = one.getByRole('button', { name: 'Reviews of Place 1, 4 stars from 1' });
  expect(button).toHaveTextContent('Review (1)');
  expect(within(await card('Place 2')).getByRole('button', { name: 'Reviews of Place 2, none yet' })).toHaveTextContent('Review');
  expect(one.getByRole('button', { name: /^Open Place 1, 3 people saved this, 4 stars/ })).toHaveTextContent('★ 4 ·');
  await userEvent.click(button); await one.findByText('Get the noodles');
  await userEvent.click(one.getByRole('button', { name: 'Write a review' }));
  await userEvent.type(one.getByLabelText(/What should people know/), 'Half a thou');
  await userEvent.click(button);
  expect(button).toHaveAttribute('aria-expanded', 'false'); expect(one.getByText('Get the noodles')).not.toBeVisible();
  await userEvent.click(button); expect(one.getByLabelText(/What should people know/)).toHaveValue('Half a thou');
  await userEvent.click(one.getByRole('button', { name: 'Cancel' }));
  await userEvent.click(one.getByRole('button', { name: 'Hide reviews' }));
  expect(one.getByText('Get the noodles')).not.toBeVisible(); expect(button).toHaveFocus();
});

it('Not for me takes it away for good, and Undo brings it back where it was', async () => {
  api.fetchForYou.mockResolvedValue([place(1), place(2)]);
  open(); const one = within(await card('Place 1'));
  await userEvent.click(one.getByRole('button', { name: 'More for Place 1' }));
  await userEvent.click(await screen.findByRole('button', { name: /^Not for me/ }));
  await waitFor(() => expect(screen.queryByRole('article', { name: 'Place 1' })).toBeNull());
  expect(social.setPlaceHidden).toHaveBeenCalledWith('p1', true);
  await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  expect((await screen.findAllByRole('article')).map((a) => a.getAttribute('aria-label'))).toEqual(['Place 1', 'Place 2']);
  expect(social.setPlaceHidden).toHaveBeenLastCalledWith('p1', false);
});

it('what I never want is saved before the list is asked for again', async () => {
  social.fetchAvoid.mockResolvedValue(['cuisine:thai']);
  open(); await card('Place 1');
  await userEvent.click(screen.getByRole('button', { name: 'Filter' }));
  const box = within(await screen.findByRole('dialog', { name: 'Filter' }));
  await userEvent.click(box.getByRole('button', { name: /^Never show me/ })); await userEvent.click(box.getByRole('checkbox', { name: 'Seafood' })); await userEvent.click(box.getByRole('button', { name: 'Done' }));
  await userEvent.click(box.getByRole('button', { name: /^Dietary needs/ })); await userEvent.click(box.getByRole('checkbox', { name: 'Vegan' })); await userEvent.click(box.getByRole('button', { name: 'Back to the filter' }));
  expect(box.getByRole('button', { name: /^Dietary needs/ })).toHaveTextContent('Vegan'); expect(box.getByRole('button', { name: /^Never show me/ })).toHaveTextContent('Seafood');
  await userEvent.click(box.getByRole('button', { name: 'Show places' }));
  await waitFor(() => expect(asked().diets).toEqual(['vegan']));
  expect(social.saveAvoid).toHaveBeenCalledWith('me', ['cuisine:thai', 'specialty:seafood']);
  expect(social.saveAvoid.mock.invocationCallOrder[0]).toBeLessThan(api.fetchForYou.mock.invocationCallOrder.slice(-1)[0]);
});

it('keeps going: the next page starts where the last one ended, and nothing is shown twice', async () => {
  const page = Array.from({ length: 20 }, (_, i) => place(i));
  api.fetchForYou.mockImplementation(async (_: unknown, { shown }: { shown: string[] }) => shown.length ? [place(19), place(20)] : page);
  open(); await card('Place 0');
  await userEvent.click(screen.getByRole('button', { name: 'Show more' }));
  await card('Place 20');
  expect(asked().shown).toHaveLength(20);
  expect(screen.getAllByRole('article', { name: 'Place 19' })).toHaveLength(1);
  expect(screen.getByText('That’s every place near Sydney')).toBeInTheDocument();
});

it('matcha is looked for as a food, and taken off again with one tap', async () => {
  open(); await card('Place 1');
  await userEvent.type(screen.getByRole('textbox'), 'mat');
  await userEvent.click(screen.getByRole('button', { name: /^Matcha/ }));
  await waitFor(() => expect(asked()).toMatchObject({ tags: ['specialty:matcha'], words: 'matcha', mine: false }));
  await card('Place 1');
  expect(screen.getByText('1 place near Sydney')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Take off Matcha' }));
  await waitFor(() => expect(asked()).toMatchObject({ tags: null, words: null, mine: false }));
});

it('one Filter button: kinds and distance, all at once', async () => {
  open(); await card('Place 1');
  await userEvent.click(screen.getByRole('button', { name: 'Filter' }));
  const box = within(await screen.findByRole('dialog', { name: 'Filter' }));
  await userEvent.click(box.getByRole('button', { name: 'Cafe' })); await userEvent.click(box.getByRole('button', { name: 'Bar' })); await userEvent.click(box.getByRole('radio', { name: '5 km' }));
  expect(api.fetchForYou).toHaveBeenCalledTimes(1);
  // Counted as they choose, and an earlier answer never replaces a later one.
  await userEvent.click(await box.findByRole('button', { name: 'Show 23 places' }));
  expect(api.countForYou.mock.calls.slice(-1)[0][1]).toMatchObject({ categories: ['cafe', 'bar'], km: 5 });
  await waitFor(() => expect(asked()).toMatchObject({ categories: ['cafe', 'bar'], km: 5 }));
  expect(screen.getByRole('button', { name: 'Filter, 3 on' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Take off Cafe' }));
  await waitFor(() => expect(asked().categories).toEqual(['bar']));
});

it('a suburb is found once, then remembered; one that does not exist says so', async () => {
  google.mockResolvedValue([{ name: 'Marrickville', address: 'Marrickville NSW 2204', lat: -33.91, lon: 151.155 }]);
  open(); await card('Place 1');
  await userEvent.click(screen.getByRole('button', { name: 'Where: Sydney. Change' }));
  await userEvent.type(await screen.findByLabelText('Suburb or postcode'), 'Marrickville{Enter}');
  expect(await screen.findByRole('heading', { name: 'Places near Marrickville' })).toBeInTheDocument();
  await waitFor(() => expect(api.fetchForYou.mock.calls.slice(-1)[0][0]).toEqual({ lat: -33.91, lon: 151.16 }));
  google.mockResolvedValue([]);
  await userEvent.click(screen.getByRole('button', { name: 'Where: Marrickville. Change' }));
  await userEvent.type(await screen.findByLabelText('Suburb or postcode'), 'Nowhereville{Enter}');
  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t find “Nowhereville”');
  expect(google).toHaveBeenCalledTimes(2);
});

it('saves in one tap, and Undo takes it back', async () => {
  api.copyVenueToLibrary.mockResolvedValue({ venue: { id: 'mine1', venue_id: 'p1', user_id: 'me', name: 'Place 1', address: '1 King St, Newtown NSW 2042', type: 'food', tags: [] }, existed: false });
  api.deleteSavedVenue.mockResolvedValue(undefined);
  open(); const one = within(await card('Place 1'));
  await userEvent.click(one.getByRole('button', { name: 'Save Place 1' }));
  expect(await one.findByText('Saved')).toBeInTheDocument();
  expect(api.copyVenueToLibrary.mock.calls[0][0]).toMatchObject({ venue_id: 'p1' });
  await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(await one.findByRole('button', { name: 'Save Place 1' })).toBeInTheDocument();
  expect(api.deleteSavedVenue).toHaveBeenCalledWith('mine1');
});

it('a venue that pays is the eighth place, says Sponsored, and is never in a search', async () => {
  picks.picks = [{ about: '', sample: true, venue: { ...place(99), id: 'sample:s1', name: 'Paid Bar', user_id: '' } }];
  api.fetchForYou.mockResolvedValue(Array.from({ length: 9 }, (_, i) => place(i)));
  open(); expect(await card('Paid Bar')).toHaveTextContent('Sponsored');
  expect(screen.getAllByRole('article').findIndex((a) => a.getAttribute('aria-label') === 'Paid Bar')).toBe(7);
  await userEvent.type(screen.getByRole('textbox'), 'place{Enter}');
  await waitFor(() => expect(asked().words).toBe('place')); await card('Place 1');
  expect(screen.queryByRole('article', { name: 'Paid Bar' })).toBeNull();
});

it('with nothing like that, it has asked Google by itself for the same thing', async () => {
  open(); await card('Place 1');
  api.fetchForYou.mockResolvedValue([]);
  await userEvent.type(screen.getByRole('textbox'), 'pho{Enter}');
  await screen.findByText('Nothing like that yet');
  expect(feed.discoverPlaces).toHaveBeenCalledWith('pho', 'a', expect.anything(), {});
});

it('a failed load can be tried again, and is not shown as nothing saved', async () => {
  api.fetchForYou.mockRejectedValueOnce(new Error('offline'));
  open(); await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(await card('Place 1')).toBeInTheDocument();
});

it('to Friends and back keeps the search; opening a place shows its page', async () => {
  const first = open(); await card('Place 1');
  await userEvent.type(screen.getByRole('textbox'), 'ramen{Enter}');
  await waitFor(() => expect(asked().tags).toEqual(['specialty:ramen'])); first.unmount();
  open(); expect(await screen.findByRole('button', { name: 'Take off Ramen' })).toBeInTheDocument();
  await userEvent.click(await screen.findByRole('button', { name: /^Open Place 1/ }));
  expect(screen.getByRole('dialog', { name: 'Venue page Place 1' })).toHaveAttribute('data-owned', 'false');
});

describe('a search that finds little (founder, 30 Dec 2026)', () => {
  const own = { id: 'mine', user_id: 'me', name: 'Pour Matcha', address: '1 Help St, Chatswood NSW 2067', type: 'cafe', lat: -33.8, lon: 151.18, tags: ['specialty:matcha'], visited: false, link: null, created_at: '2026-12-01', photo_url: null, photo_checked_at: 'x' };
  const fromGoogle = { name: 'Green Whisk', address: '2 King St, Newtown NSW 2042', lat: -33.9, lon: 151.18, type: 'cafe', venueToken: 't' };
  const look = async () => { open(); await userEvent.type(await screen.findByRole('textbox'), 'matcha'); api.fetchForYou.mockResolvedValue([]); await userEvent.click(await screen.findByRole('button', { name: /^Matcha/ })); };

  it('shows my own place that fits, then new ones from Google', async () => {
    api.fetchSavedVenues.mockResolvedValue([{ ...own, id: 'nospot', name: 'Tiny Matcha', lat: null, lon: null }, own]); feed.discoverPlaces.mockResolvedValue({ places: [fromGoogle], next: null, left: 9 });
    await look();
    // Also one that has no spot on the map.
    expect(await card('Tiny Matcha')).toBeInTheDocument(); expect(await card('Pour Matcha')).toBeInTheDocument(); expect(await card('Green Whisk')).toBeInTheDocument();
    expect(screen.queryByText('Nothing like that yet')).toBeNull(); expect(feed.discoverPlaces).toHaveBeenCalledTimes(1);
  });
  it('asks Google only when there are few, and goes on without it when the searches are used up', async () => {
    feed.discoverPlaces.mockRejectedValue(new Error('used up'));
    await look();
    expect(await screen.findByText('Nothing like that yet')).toBeInTheDocument(); expect(feed.discoverPlaces).toHaveBeenCalledTimes(1);
  });
  it('asks only for places to go out to when words were typed, and says so when there are none', async () => {
    google.mockResolvedValue([]); open(); await userEvent.type(await screen.findByRole('textbox'), 'share value'); api.fetchForYou.mockResolvedValue([]);
    await userEvent.click(await screen.findByRole('button', { name: /Places called/ }));
    expect(await screen.findByText('Nothing like that yet')).toBeInTheDocument();
    expect(google).toHaveBeenCalledWith('share value', undefined, expect.anything(), 5, true);
  });
  it('does not ask Google when there is enough', async () => {
    open(); await userEvent.type(await screen.findByRole('textbox'), 'matcha'); api.fetchForYou.mockResolvedValue([1, 2, 3, 4, 5].map((n) => place(n, { total: 20 })));
    await userEvent.click(await screen.findByRole('button', { name: /^Matcha/ }));
    expect(await card('Place 5')).toBeInTheDocument(); expect(feed.discoverPlaces).not.toHaveBeenCalled();
  });
  it('five of my own are not enough, and Google’s count too (founder, 30 Dec 2026: “it said 4 places but I manage to find more”)', async () => {
    api.fetchSavedVenues.mockResolvedValue([1, 2, 3, 4, 5].map((n) => ({ ...own, id: `m${n}`, name: `Mine ${n}`, address: `${n} Help St, Chatswood NSW 2067` })));
    feed.discoverPlaces.mockResolvedValue({ places: [fromGoogle, { ...fromGoogle, name: 'Darling Harbour', address: 'Darling Harbour, Sydney NSW 2000' }], next: null, left: 9 });
    await look();
    expect(await card('Green Whisk')).toBeInTheDocument(); expect(screen.getByRole('status')).toHaveTextContent('6 places near Sydney');
    // A part of town is not somewhere to go.
    expect(screen.queryByRole('article', { name: 'Darling Harbour' })).toBeNull();
  });
  it('the filter’s number is the page’s own (founder, 30 Dec 2026: 6 on the button, 47 on the page)', async () => {
    api.fetchSavedVenues.mockResolvedValue([1, 2, 3].map((n) => ({ ...own, id: `m${n}`, name: `Mine ${n}`, address: `${n} Help St, Chatswood NSW 2067`, tags: ['category:cafe'] })));
    api.countForYou.mockResolvedValue(2);
    api.fetchForYou.mockImplementation(async (_: unknown, a: { categories: string[] }) => a.categories.length ? [1, 2].map((n) => place(n, { category: 'cafe', total: 2 })) : [place(1)]);
    open(); await card('Place 1'); await userEvent.click(screen.getByRole('button', { name: 'Filter' }));
    const box = within(await screen.findByRole('dialog', { name: 'Filter' })); await userEvent.click(box.getByRole('button', { name: 'Cafe' }));
    await userEvent.click(await box.findByRole('button', { name: 'Show 5+ places' }));
    expect(await screen.findByText('5 places near Sydney')).toBeInTheDocument();
  });
});

describe('search in normal sentences (founder, 30 Dec 2026)', () => {
  const type = async (text: string) => { await userEvent.clear(await screen.findByRole('textbox')); await userEvent.type(screen.getByRole('textbox'), text); };
  const near = () => api.fetchForYou.mock.calls.slice(-1)[0][0];
  const newtown = () => google.mockResolvedValue([{ name: 'Newtown', address: 'Newtown NSW 2042', lat: -33.9, lon: 151.18 }]);

  it('“food in sydney” finds food, not a venue with that name (regression), and asks nobody where Sydney is', async () => {
    api.fetchForYou.mockResolvedValue(Array.from({ length: 6 }, (_, i) => place(i, { total: 96 })));
    open(); await card('Place 1'); await type('food in sydney{Enter}');
    await waitFor(() => expect(asked()).toMatchObject({ categories: ['food', 'cafe', 'dessert'], tags: null, words: null, km: 30, mine: false }));
    expect(await screen.findByText('96 places near Sydney')).toBeInTheDocument(); expect(screen.getByRole('button', { name: 'Take off Food' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Quick Find' })).toBeNull(); expect(google).not.toHaveBeenCalled(); expect(feed.discoverPlaces).not.toHaveBeenCalled();
  });

  it('a suburb counts for this search only, and is looked up once', async () => {
    newtown(); api.fetchForYou.mockResolvedValue([1, 2, 3, 4, 5].map((n) => place(n)));
    open(); await card('Place 1'); await type('best ramen newtown{Enter}');
    await waitFor(() => expect(asked()).toMatchObject({ tags: ['specialty:ramen'], km: 3 })); expect(near()).toEqual({ lat: -33.9, lon: 151.18 });
    expect(await screen.findByRole('button', { name: 'Where: Newtown. Change' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    await waitFor(() => expect(asked()).toMatchObject({ tags: null, km: null, mine: false })); expect(screen.getByRole('button', { name: 'Where: Sydney. Change' })).toBeInTheDocument();
    await type('ramen in newtown{Enter}'); await waitFor(() => expect(asked().tags).toEqual(['specialty:ramen'])); expect(google).toHaveBeenCalledTimes(1);
  });

  it('taking off the food keeps the suburb, with no Quick Find for somewhere else', async () => {
    newtown(); open(); await card('Place 1'); await type('ramen in newtown{Enter}');
    await userEvent.click(await screen.findByRole('button', { name: 'Take off Ramen' }));
    await waitFor(() => expect(asked()).toMatchObject({ tags: null, words: null, km: 3 })); expect(screen.getByRole('textbox')).toHaveValue('Newtown');
    expect(screen.getByRole('button', { name: 'Take off Newtown' })).toBeInTheDocument(); expect(screen.queryByRole('button', { name: 'Quick Find' })).toBeNull();
  });

  it('“hike blue mountain” looks for hikes across the Blue Mountains, and asks nobody where they are (founder, 30 Dec 2026)', async () => {
    api.fetchForYou.mockResolvedValue([]); open(); await screen.findByRole('textbox'); await type('hike blue mountain{Enter}');
    await waitFor(() => expect(asked()).toMatchObject({ tags: ['attribute:hike'], km: 35 })); expect(near()).toEqual({ lat: -33.7, lon: 150.36 });
    expect(google).not.toHaveBeenCalled(); await waitFor(() => expect(feed.discoverPlaces).toHaveBeenCalledWith('hiking trails', 'a', { lat: -33.7, lon: 150.36 }, {}));
  });

  it('a place that does not exist means it was a name', async () => {
    google.mockResolvedValue([]); open(); await card('Place 1'); await type('breakfast at tiffany{Enter}');
    await waitFor(() => expect(asked()).toMatchObject({ tags: null, words: 'breakfast at tiffany', km: null }));
  });

  it('says so when the suburb could not be looked up, and still finds the food', async () => {
    google.mockRejectedValue(new Error('offline')); open(); await card('Place 1'); await type('ramen in newtown{Enter}');
    expect(await screen.findByText('Couldn’t look up Newtown just now. Showing Sydney')).toBeInTheDocument(); await waitFor(() => expect(asked()).toMatchObject({ tags: ['specialty:ramen'], km: null }));
  });

  it('a suburb we know is never read as a name, also when the lookup finds nothing', async () => {
    google.mockResolvedValue([]); open(); await card('Place 1'); await type('ramen in newtown{Enter}');
    await waitFor(() => expect(asked()).toMatchObject({ tags: ['specialty:ramen'], km: null })); expect(screen.getByRole('button', { name: 'Where: Sydney. Change' })).toBeInTheDocument();
  });

  it('offers the sentence while they type, and the same words as a name', async () => {
    newtown(); open(); await card('Place 1'); await type('ramen in newt');
    expect(screen.getByRole('button', { name: /^Everything in Newtown/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Ramen in Newtown/ })); await waitFor(() => expect(asked().tags).toEqual(['specialty:ramen']));
    await type('thai'); await userEvent.click(await screen.findByRole('button', { name: /^Places called “thai”/ })); await waitFor(() => expect(asked()).toMatchObject({ tags: null, words: 'thai' }));
  });

  it('at the end it looks further first, then on TikTok with the same words', async () => {
    newtown(); open(); await card('Place 1'); await type('ramen in newtown{Enter}');
    expect(await screen.findByRole('link', { name: 'Search TikTok instead' })).toHaveAttribute('href', 'https://www.tiktok.com/search?q=ramen%20in%20newtown');
    await userEvent.click(screen.getByRole('button', { name: 'Look within 10 km' })); await waitFor(() => expect(asked().km).toBe(10));
    await userEvent.click(await screen.findByRole('button', { name: 'Look within 25 km' })); await waitFor(() => expect(asked().km).toBe(25));
    await card('Place 1'); expect(screen.queryByRole('button', { name: /Look within/ })).toBeNull();
  });

  it('says what it can’t check, and says plainly when there is nothing', async () => {
    api.fetchForYou.mockResolvedValue([]); open(); await screen.findByText('Nothing saved near Sydney yet'); await type('raves in sydney tonight{Enter}');
    expect(await screen.findByText('We can’t check “tonight” yet.')).toBeInTheDocument(); expect(await screen.findByText('No nightlife near Sydney yet')).toBeInTheDocument();
  });

  it('a filter counts inside what was typed', async () => {
    open(); await card('Place 1'); await type('food in sydney{Enter}'); await screen.findByRole('button', { name: 'Take off Food' });
    await userEvent.click(screen.getByRole('button', { name: 'Filter' })); const box = within(await screen.findByRole('dialog', { name: 'Filter' }));
    await userEvent.click(box.getByRole('button', { name: 'Cafe' })); await userEvent.click(await box.findByRole('button', { name: 'Show 23 places' }));
    await waitFor(() => expect(asked().categories).toEqual(['cafe']));
  });

  it('shows ideas and what was searched lately, which can be cleared', async () => {
    open(); await card('Place 1'); await userEvent.click(screen.getByRole('textbox')); expect(screen.queryByText('Lately')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Cheap eats' })); await waitFor(() => expect(asked().tags).toEqual(['attribute:budget_friendly']));
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' })); await userEvent.click(screen.getByRole('textbox'));
    expect(screen.getByRole('heading', { name: 'Lately' })).toBeInTheDocument(); expect(screen.getAllByRole('button', { name: 'Cheap eats' })).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Clear' })); expect(screen.queryByText('Lately')).toBeNull();
  });
});
