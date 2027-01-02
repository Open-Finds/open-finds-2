import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiSaveDialog } from './AiSaveDialog';
import type { SharedVenueResult } from '../lib/aiSave';

const mocks = vi.hoisted(() => ({
  identifySharedVenue: vi.fn(), publishVenue: vi.fn(), saveSharedVenue: vi.fn(), sendRecommendationLink: vi.fn(), sendRecommendationMessage: vi.fn(),
  shareRecommendationOrigin: () => 'https://www.theunsaved.app',
}));
vi.mock('../lib/aiSave', () => mocks);
const store = vi.hoisted(() => ({ readProgress: vi.fn(), writeProgress: vi.fn() }));
vi.mock('../lib/progressStore', () => store);
const places = vi.hoisted(() => ({ search: vi.fn(), photo: vi.fn() }));
vi.mock('../lib/apiKeys', async importOriginal => ({ ...(await importOriginal<typeof import('../lib/apiKeys')>()), searchGooglePlaces: places.search,
  fetchPlacePhoto: places.photo, fetchVenuePhoto: async () => null }));
const auth = vi.hoisted(() => ({ signOut: vi.fn() }));
vi.mock('../lib/supabase', () => ({ updateSavedVenue: vi.fn(), signOut: auth.signOut, fetchPublicVenue: async () => null }));
vi.mock('../lib/openai', () => ({
  UserFacingError: Error,
  NO_CAPTION_MESSAGE: "We couldn't read this post's caption. TikTok, Instagram and Facebook sometimes block us, so try again, or search for the venue below.",
  captionFromShare: (text?: string) => (text ?? '').replace(/https?:\/\/\S+/g, '').trim() }));
const results = vi.hoisted(() => ({
  record: vi.fn<(input: import('../lib/aiSaveResults').AiSaveResultInput) => Promise<boolean>>(async () => true),
  start: vi.fn<(input: { attemptId: string; link: string }) => Promise<boolean>>(async () => true),
  search: vi.fn<(input: Parameters<typeof import('../lib/aiSaveResults').recordAiSaveSearch>[0]) => Promise<boolean>>(async () => true),
  error: vi.fn<(input: { attemptId: string; code: string }) => Promise<boolean>>(async () => true),
}));
vi.mock('../lib/aiSaveResults', async original => ({ ...(await original<typeof import('../lib/aiSaveResults')>()),
  recordAiSaveResult: results.record, recordAiSaveStart: results.start, recordAiSaveSearch: results.search, recordAiSaveError: results.error }));
const attempts = vi.hoisted(() => ({ attemptIdFor: vi.fn<(link: string) => string | undefined>() }));
// Always a promise, even after vi.resetAllMocks(): undefined means "no attempt id", as when storage is unavailable.
vi.mock('../lib/attemptId', () => ({ attemptIdFor: async (link: string) => attempts.attemptIdFor(link) }));
const shotMocks = vi.hoisted(() => ({ shrinkImages: vi.fn() }));
vi.mock('../lib/screenshotImages', () => shotMocks);
vi.mock('./AddToCollection', () => ({ AddToCollection: ({ venueId }: { venueId: string }) => <button type="button" data-venue={venueId}>Add to collection</button> }));
vi.mock('./ScreenshotSaveDialog', () => ({ ScreenshotSaveDialog: ({ count }: { count: number }) => <p>Screenshot screen: {count} picked</p> }));

const link = 'https://www.instagram.com/reel/test/';
const venue = { name: 'Test cafe', address: '1 Test St', type: 'food' as const, link, lat: 1, lon: 2 };
const saved = { ...venue, id: 'saved' };
const candidate = { ...venue, order: 1, tags: [] };

async function start(result: SharedVenueResult = { venue, candidates: [candidate] }) {
  mocks.identifySharedVenue.mockResolvedValueOnce(result);
  const onClose = vi.fn();
  const onPlan = vi.fn();
  await act(async () => render(<AiSaveDialog link={link} onClose={onClose} onPlan={onPlan} />));
  return { onClose, onPlan };
}

describe('Shared venue actions', () => {
  beforeEach(() => vi.resetAllMocks());

  it.each([
    ['the X', () => { fireEvent.click(screen.getByRole('button', { name: 'Close' })); }],
    ['Escape', () => { fireEvent.keyDown(document.body, { key: 'Escape' }); }],
  ])('closes with %s once the search is done, without writing', async (_way, closeIt) => {
    const flow = await start();
    await act(async () => closeIt());
    expect(flow.onClose).toHaveBeenCalledOnce();
    expect(mocks.saveSharedVenue).not.toHaveBeenCalled();
    expect(mocks.publishVenue).not.toHaveBeenCalled();
  });

  async function searching(onBackground?: () => Promise<boolean>) {
    let resolve!: (result: SharedVenueResult) => void;
    mocks.identifySharedVenue.mockReturnValueOnce(new Promise<SharedVenueResult>(done => { resolve = done; }));
    const onClose = vi.fn();
    const onReady = vi.fn();
    await act(async () => { render(<AiSaveDialog link={link} onPlan={vi.fn()} onClose={onClose} onReady={onReady} onBackground={onBackground} />); });
    const finish = (result: SharedVenueResult = { venue, candidates: [candidate] }) => act(async () => { resolve(result); });
    return { onClose, onReady, finish };
  }
  const pressClose = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Close' })); });

  it('keeps searching behind the other app when closed, then says it is ready, without saving', async () => {
    const onBackground = vi.fn(async () => true);
    const flow = await searching(onBackground);
    await pressClose();
    expect(onBackground).toHaveBeenCalledOnce();
    expect(flow.onClose).not.toHaveBeenCalled();
    expect(flow.onReady).not.toHaveBeenCalled();
    await flow.finish();
    expect(flow.onReady.mock.calls).toEqual([[true]]);
    expect(screen.getByRole('button', { name: 'Save Venue' })).toBeEnabled();
    expect(mocks.saveSharedVenue).not.toHaveBeenCalled();
  });

  it('says no venue was found when a background search finds nothing', async () => {
    const flow = await searching(async () => true);
    await pressClose();
    await flow.finish({ candidates: [], issue: { stage: 'identify', retryable: true } });
    expect(flow.onReady.mock.calls).toEqual([[false]]);
  });

  it('stays open when it cannot move to the background, and cancels on a second close', async () => {
    const flow = await searching(async () => false);
    await pressClose();
    expect(screen.getByText(/could not move to the background/)).toBeInTheDocument();
    expect(flow.onClose).not.toHaveBeenCalled();
    await pressClose();
    expect(flow.onClose).toHaveBeenCalledOnce();
  });

  it('stays open on a new share until the user closes it', async () => {
    const onBackground = vi.fn(async () => true);
    await searching(onBackground);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(onBackground).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Close' })).not.toHaveFocus();
    expect(screen.queryByText(/swipe down/i)).toBeNull();
  });

  it('does not notify when the search finished with the screen open', async () => {
    const flow = await searching(async () => true);
    await flow.finish();
    expect(flow.onReady).not.toHaveBeenCalled();
  });

  it('in a browser, steps out of the way while searching and comes back with the result', async () => {
    const flow = await searching();
    await pressClose();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('still searching');
    await flow.finish();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(flow.onClose).not.toHaveBeenCalled();
  });

  it('shows the X on phones too', async () => {
    await start();
    expect(screen.getByRole('button', { name: 'Close' })).not.toHaveClass('hidden');
  });

  it('saves explicitly and retries a failed write with the same verified venue', async () => {
    mocks.saveSharedVenue.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce(saved);
    await start();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save Venue' })));
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save Venue' })));
    expect(screen.getByRole('button', { name: 'Saved' })).toBeDisabled();
    expect(mocks.saveSharedVenue.mock.calls).toEqual([[venue, link], [venue, link]]);
    expect(mocks.identifySharedVenue).toHaveBeenCalledOnce();
    expect(mocks.publishVenue).not.toHaveBeenCalled();
  });

  it('shows the address once and lays the actions out two by two', async () => {
    mocks.saveSharedVenue.mockResolvedValue(saved);
    await start({ venue, candidates: [{ ...candidate, address: '1 Test Street, Australia' }] });
    expect(screen.queryByText(/Extracted address/)).not.toBeInTheDocument();
    const plan = screen.getByRole('button', { name: 'Create plan' });
    expect(plan.parentElement).toHaveClass('grid', 'grid-cols-2');
    expect(plan).toHaveClass('col-span-2');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save Venue' })));
    expect(plan).not.toHaveClass('col-span-2');
    expect(screen.getByRole('button', { name: 'Add to collection' }).parentElement).toBe(plan.parentElement);
    expect(plan.parentElement?.children).toHaveLength(4);
  });

  it('publishes without saving and reuses the URL after a cancelled share', async () => {
    const url = 'https://www.theunsaved.app/v/id';
    mocks.publishVenue.mockResolvedValue(url);
    mocks.sendRecommendationLink.mockResolvedValue('cancelled');
    await start();
    fireEvent.click(screen.getByRole('button', { name: 'Quick Share' }));
    expect(mocks.publishVenue).not.toHaveBeenCalled();
    for (let i = 0; i < 2; i++) {
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Share venue' })));
    }
    expect(mocks.publishVenue).toHaveBeenCalledOnce();
    expect(mocks.publishVenue).toHaveBeenCalledWith(venue, undefined, { unverified: false });
    expect(mocks.sendRecommendationLink).toHaveBeenLastCalledWith(url, 'Test cafe');
    expect(mocks.sendRecommendationMessage).not.toHaveBeenCalled();
    expect(mocks.saveSharedVenue).not.toHaveBeenCalled();
  });

  it('passes the verified venue to planning without publishing or saving', async () => {
    const flow = await start();
    fireEvent.click(screen.getByRole('button', { name: 'Create plan' }));
    expect(flow.onPlan).toHaveBeenCalledOnce();
    expect(flow.onPlan).toHaveBeenCalledWith(venue);
    expect(mocks.publishVenue).not.toHaveBeenCalled();
    expect(mocks.saveSharedVenue).not.toHaveBeenCalled();
  });

  it.each([
    ['unavailable', 'temporarily unavailable'],
    ['limit', 'reached its limit'],
    ['busy', 'busy with another request'],
    ['auth', 'signed out on this phone'],
  ] as const)('words a %s provider problem as a service problem and keeps manual saving open', async (reason, text) => {
    await start({ candidates: [candidate], issue: { stage: 'verify', retryable: true, reason } });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(text);
    expect(alert).not.toHaveTextContent(/could not verify|could not match|could not identify/i);
    expect(screen.getByRole('button', { name: 'Retry verification' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Save without verification' })).toBeEnabled();
    expect(screen.getByLabelText('Address')).toHaveValue(venue.address);
  });

  it('says why a signed-out phone failed, with its code, records the code and offers Sign in again', async () => {
    attempts.attemptIdFor.mockReturnValue('attempt-1');
    auth.signOut.mockResolvedValue(undefined);
    await start({ candidates: [], issue: { stage: 'verify', retryable: true, reason: 'auth' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/signed out on this phone.*\(Code: SIGNED-OUT\)$/);
    expect(results.error).toHaveBeenCalledWith({ attemptId: 'attempt-1', code: 'SIGNED-OUT' });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in again' }));
    expect(auth.signOut).toHaveBeenCalledOnce();
  });

  it('shows a code with every error, and no Sign in again button for other problems', async () => {
    await start({ candidates: [candidate], issue: { stage: 'verify', retryable: false, reason: 'no_match' } });
    expect(screen.getByRole('alert')).toHaveTextContent('(Code: NO-MATCH)');
    expect(screen.queryByRole('button', { name: 'Sign in again' })).not.toBeInTheDocument();
  });

  it('words a provider problem during identification as a service problem, not a missing venue', async () => {
    await start({ candidates: [], issue: { stage: 'identify', retryable: true, reason: 'limit' } });
    expect(screen.getByRole('alert')).toHaveTextContent('reached its limit');
    expect(screen.getByRole('alert')).not.toHaveTextContent(/could not identify/i);
    expect(screen.getByRole('button', { name: 'Retry identification' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Save without verification' })).toBeDisabled();
  });

  it('offers no retry for an exact request the backend already saw, but still allows editing and saving', async () => {
    await start({ candidates: [candidate], issue: { stage: 'verify', retryable: false, reason: 'duplicate' } });
    expect(screen.getByRole('alert')).toHaveTextContent('already checked');
    expect(screen.queryByRole('button', { name: /^Retry/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save without verification' })).toBeEnabled();
  });

  it('says nothing was checked yet when the details need review, and lets the user verify or save', async () => {
    await start({ candidates: [candidate], issue: { stage: 'verify', retryable: false, reason: 'needs_review' } });
    expect(screen.getByRole('alert')).toHaveTextContent('could not confirm it automatically');
    expect(screen.getByRole('alert')).not.toHaveTextContent(/could not match/i);
    expect(screen.getByRole('button', { name: 'Verify details' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Save without verification' })).toBeEnabled();
  });

  it('says Google Places found no exact match only after it was actually asked', async () => {
    await start({ candidates: [candidate], issue: { stage: 'verify', retryable: false, reason: 'no_match' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Google Places could not match this exact venue');
    expect(screen.getByRole('button', { name: 'Verify details' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Save without verification' })).toBeEnabled();
  });

  it('retains the verification retry and allows manual correction', async () => {
    await start({ candidates: [candidate], issue: { stage: 'verify', retryable: true } });
    expect(screen.getByLabelText('Venue name')).toHaveValue(venue.name);
    expect(screen.queryByRole('button', { name: 'Quick Share' })).not.toBeInTheDocument();
    mocks.identifySharedVenue.mockResolvedValueOnce({ venue, candidates: [candidate] });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Retry verification' })));
    expect(mocks.identifySharedVenue.mock.calls[0][1]).toBe(mocks.identifySharedVenue.mock.calls[1][1]);
    expect(screen.getByRole('button', { name: 'Create plan' })).toBeEnabled();
    expect(mocks.saveSharedVenue).not.toHaveBeenCalled();
  });
});

describe('Confirm the venue choices', () => {
  beforeEach(() => vi.resetAllMocks());
  const place = (over: Record<string, unknown> = {}) => ({ ...venue, name: 'Kiddo Coffee', address: '84-86 Mary St, Surry Hills NSW 2010', lat: -33.88, lon: 151.21, order: 1, tags: [], ...over });
  const choices = [place(), place({ name: 'Kiddo Coffee Redfern', address: '1 Lawson St, Redfern NSW 2016', lat: -33.89, lon: 151.2, order: 2 })];
  const noMatch = { stage: 'verify' as const, retryable: false, reason: 'no_match' as const };

  it('shows the venue choices instead of an error, with the best match selected', async () => {
    await start({ candidates: choices, choices, issue: noMatch });
    expect(screen.getByText('Confirm the venue')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Kiddo Coffee\s*84-86 Mary St/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Kiddo Coffee Redfern\s*1 Lawson St/ })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Confirm & Save' })).toBeEnabled();
    expect(mocks.saveSharedVenue).not.toHaveBeenCalled();
  });

  it('selects a choice when any part of its card is tapped, not only the circle', async () => {
    await start({ candidates: choices, choices, issue: noMatch });
    fireEvent.click(screen.getByText('1 Lawson St, Redfern NSW 2016'));
    expect(screen.getByRole('checkbox', { name: /Kiddo Coffee Redfern/ })).toBeChecked();
    // A second tap unticks it.
    fireEvent.click(screen.getByText('84-86 Mary St, Surry Hills NSW 2010'));
    expect(screen.getByRole('checkbox', { name: /Kiddo Coffee\s*84-86 Mary St/ })).not.toBeChecked();
  });

  it('saves only the chosen place, with its coordinates, after an explicit Confirm & Save', async () => {
    mocks.saveSharedVenue.mockResolvedValue(saved);
    await start({ candidates: choices, choices, issue: noMatch });
    fireEvent.click(screen.getByRole('checkbox', { name: /Kiddo Coffee\s*84-86 Mary St/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Kiddo Coffee Redfern/ }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Confirm & Save' })));
    expect(mocks.saveSharedVenue).toHaveBeenCalledOnce();
    expect(mocks.saveSharedVenue.mock.calls[0][0]).toMatchObject({ name: 'Kiddo Coffee Redfern', lat: -33.89, lon: 151.2 });
    expect(screen.getByRole('button', { name: 'Quick Share' })).toBeEnabled();
  });

  // 21 Dec 2026: Makkee Dessert came up as three branches; the founder wanted two and could pick only one.
  it('saves two branches picked from the matches together', async () => {
    mocks.saveSharedVenue.mockImplementation(async (v: { name: string; address: string }) => ({ ...saved, id: v.name, name: v.name, address: v.address }));
    await start({ candidates: choices, choices, issue: noMatch });
    fireEvent.click(screen.getByRole('checkbox', { name: /Kiddo Coffee Redfern/ }));
    expect(screen.queryByRole('button', { name: 'Confirm & Save' })).not.toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save selected (2)' })));
    expect(mocks.saveSharedVenue).toHaveBeenCalledTimes(2);
    expect(mocks.saveSharedVenue.mock.calls.map(([v]) => v.name)).toEqual(['Kiddo Coffee', 'Kiddo Coffee Redfern']);
    expect(mocks.saveSharedVenue.mock.calls[1][0]).toMatchObject({ lat: -33.89, lon: 151.2 });
  });

  it('preselects nothing when the choices are only the closest results, and says so', async () => {
    await start({ candidates: choices, choices, issue: { ...noMatch, weak: true } });
    expect(screen.getByText(/closest Google results/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm & Save' })).toBeDisabled();
  });

  // 1 Dec 2026: a bushwalk post that named only the suburb Thornleigh saved the suburb as the venue.
  describe('a post that names only an area', () => {
    const areaOnly = { area: 'Thornleigh', search: 'Thornleigh walk' };
    const start_ = { name: 'Walk from Thornleigh Train Station', address: 'Station St, Thornleigh NSW 2120', type: 'activity' as const, order: 1, tags: ['walk'], lat: -33.73, lon: 151.08 };

    it('offers where the walk starts, unpicked, and says the post names only the area', async () => {
      await start({ candidates: [start_], choices: [start_], issue: { ...noMatch, weak: true, areaOnly } });
      expect(screen.getByText('Where the walk starts')).toBeInTheDocument();
      expect(screen.getByText(/doesn't name the place, only the area \(Thornleigh\)/)).toBeInTheDocument();
      expect(screen.getByRole('checkbox', { name: /Walk from Thornleigh Train Station/ })).not.toBeChecked();
      expect(screen.getByRole('button', { name: 'Confirm & Save' })).toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: 'None of these match' }));
      expect(screen.getByLabelText(/search Google Places/)).toHaveValue('Thornleigh walk');
    });

    it('with no start point, shows empty details and a search box starting with "<area> walk", never the suburb as a venue', async () => {
      await start({ candidates: [], choices: [], issue: { ...noMatch, weak: true, areaOnly } });
      expect(screen.getByRole('alert')).toHaveTextContent(/doesn't name the place, only the area \(Thornleigh\)/);
      expect(screen.getByLabelText('Venue name')).toHaveValue('');
      expect(screen.getByLabelText(/search Google Places/)).toHaveValue('Thornleigh walk');
      expect(screen.queryByRole('button', { name: 'Save Venue' })).not.toBeInTheDocument();
    });
  });

  it('None of these match opens an empty details form, with only a search box that says what to type', async () => {
    mocks.saveSharedVenue.mockResolvedValue(saved);
    await start({ candidates: choices, choices, issue: noMatch });
    fireEvent.click(screen.getByRole('button', { name: 'None of these match' }));
    // Nothing from the rejected results (or the creator's handle) is left in the boxes.
    expect(screen.getByLabelText('Venue name')).toHaveValue('');
    expect(screen.getByLabelText('Address')).toHaveValue('');
    const search = screen.getByLabelText(/search Google Places/);
    expect(search).toHaveValue('');
    expect(search).toHaveAttribute('placeholder', 'Enter venue name…');
    expect(screen.queryByRole('group', { name: 'Places found' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save without verification' })).toBeDisabled();
    // Typing the details by hand still saves, without coordinates.
    fireEvent.change(screen.getByLabelText('Venue name'), { target: { value: 'My place' } });
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: '1 Made Up St, Sydney NSW 2000' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save without verification' })));
    expect(mocks.saveSharedVenue.mock.calls[0][0]).toMatchObject({ name: 'My place', lat: null, lon: null });
  });

  it('after None of these match, the only suggestion is what the user searches for', async () => {
    mocks.saveSharedVenue.mockResolvedValue(saved);
    places.search.mockResolvedValue([{ name: 'Certified Pizza St Marys', address: '5 Crana St, St Marys NSW 2760', type: 'food', lat: -33.77, lon: 150.77 }]);
    await start({ candidates: choices, choices, issue: noMatch });
    fireEvent.click(screen.getByRole('button', { name: 'None of these match' }));
    fireEvent.change(screen.getByLabelText(/search Google Places/), { target: { value: 'Certified pizza st marys' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Search' })));
    expect(places.search.mock.calls[0][0]).toBe('Certified pizza st marys');
    const found = screen.getByRole('group', { name: 'Places found' });
    expect(found).toHaveTextContent('Certified Pizza St Marys');
    expect(found).not.toHaveTextContent('Kiddo Coffee');
    // Boxes stay empty until the user picks one.
    expect(screen.getByLabelText('Venue name')).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: /Certified Pizza St Marys/ }));
    expect(screen.getByLabelText('Venue name')).toHaveValue('Certified Pizza St Marys');
    expect(screen.getByLabelText('Address')).toHaveValue('5 Crana St, St Marys NSW 2760');
  });

  it('never keeps coordinates after the venue text is changed by hand', async () => {
    mocks.saveSharedVenue.mockResolvedValue(saved);
    places.search.mockResolvedValue([{ name: 'Kiddo Coffee Redfern', address: '1 Lawson St, Redfern NSW 2016', type: 'food', lat: -33.89, lon: 151.2 }]);
    await start({ candidates: choices, choices, issue: noMatch });
    fireEvent.click(screen.getByRole('button', { name: 'None of these match' }));
    fireEvent.change(screen.getByLabelText(/search Google Places/), { target: { value: 'Kiddo Coffee Redfern' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Search' })));
    fireEvent.click(screen.getByRole('button', { name: /Kiddo Coffee Redfern/ }));
    fireEvent.change(screen.getByLabelText('Venue name'), { target: { value: 'Kiddo Coffee (edited)' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save without verification' })));
    expect(mocks.saveSharedVenue.mock.calls[0][0]).toMatchObject({ name: 'Kiddo Coffee (edited)', lat: null, lon: null });
  });

  it('says it could not read the caption, offers screenshots and a retry, instead of guessing', async () => {
    const message = "We couldn't read this post's caption. TikTok, Instagram and Facebook sometimes block us, so try again, or search for the venue below.";
    await start({ candidates: [], issue: { stage: 'identify', retryable: true, cause: new Error(message) } });
    expect(screen.getByRole('alert')).toHaveTextContent("We couldn't read this post's caption. Add screenshots that show the venue and we'll try again!");
    expect(screen.getByText(/Tip: you can pick up to 6 screenshots at once/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add screenshots' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry identification' })).toBeInTheDocument();
    expect(screen.getByLabelText(/search Google Places/)).toBeInTheDocument();
  });

  it('keeps the general message when the caption was read but named no venue', async () => {
    await start({ candidates: [], issue: { stage: 'identify', retryable: true, cause: new Error('No venues found') } });
    expect(screen.getByRole('alert')).toHaveTextContent("Sorry, we couldn't AI Save this. Add screenshots and we'll try again!");
    expect(screen.getByRole('button', { name: 'Add screenshots' })).toBeInTheDocument();
  });

  it('reads picked screenshots on the screenshot screen (at most six, shrunk first)', async () => {
    shotMocks.shrinkImages.mockResolvedValue(['data:image/jpeg;base64,AAAA']);
    await start({ candidates: [], issue: { stage: 'identify', retryable: true } });
    const files = Array.from({ length: 8 }, (_, i) => new File(['x'], `shot${i}.png`, { type: 'image/png' }));
    await act(async () => fireEvent.change(screen.getByTestId('screenshot-input'), { target: { files } }));
    expect(shotMocks.shrinkImages).toHaveBeenCalledWith(files, 6);
    expect(screen.getByText('Screenshot screen: 8 picked')).toBeInTheDocument();
  });

  it('does not show the screenshot message when a venue was read, but keeps a smaller screenshot option for a reel', async () => {
    await start({ candidates: [{ ...candidate, address: '' }], issue: { stage: 'verify', retryable: false, reason: 'needs_review' } });
    expect(screen.queryByText(/so we couldn't save it|couldn't AI Save this/)).not.toBeInTheDocument();
    expect(screen.getByText(/If it's only shown in the video, add screenshots/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add screenshots' })).toBeInTheDocument();
  });

  it('does not offer screenshots on a reel when the venue was found', async () => {
    await start();
    expect(screen.queryByText(/Wrong venue, or one missing\?/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add screenshots' })).not.toBeInTheDocument();
  });

  it('does not offer screenshots for a website link, or when the service is the problem', async () => {
    mocks.identifySharedVenue.mockResolvedValueOnce({ venue, candidates: [candidate] });
    await act(async () => render(<AiSaveDialog link="https://kiddo.coffee/" onClose={vi.fn()} onPlan={vi.fn()} />));
    expect(screen.queryByRole('button', { name: 'Add screenshots' })).not.toBeInTheDocument();
  });

  it('records the attempt when the search starts, then what the search found', async () => {
    attempts.attemptIdFor.mockReturnValue('attempt-1');
    await start({ candidates: [], issue: { stage: 'identify', retryable: true, cause: new Error("We couldn't read this post's caption. TikTok, Instagram and Facebook sometimes block us, so try again, or search for the venue below.") } });
    expect(results.start).toHaveBeenCalledWith({ attemptId: 'attempt-1', link });
    expect(results.search).toHaveBeenCalledWith(expect.objectContaining({ attemptId: 'attempt-1', searchOutcome: 'no_caption', venueCount: 0 }));
  });

  it('records a found venue and a usage limit as their own search outcomes', async () => {
    attempts.attemptIdFor.mockReturnValue('attempt-2');
    await start();
    expect(results.search).toHaveBeenLastCalledWith(expect.objectContaining({ searchOutcome: 'found', aiVenueName: 'Test cafe', venueCount: 1 }));
    cleanup();
    await start({ candidates: [], issue: { stage: 'identify', retryable: true, reason: 'testing_limit', retryAfterSeconds: 60 } });
    expect(results.search).toHaveBeenLastCalledWith(expect.objectContaining({ searchOutcome: 'limit' }));
  });

  it('does not record a search start for a result reopened from Notifications', async () => {
    attempts.attemptIdFor.mockReturnValue('attempt-3');
    const stored = { link, at: Date.now(), finished: true, result: { venue, candidates: [candidate] }, progress: {} };
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} stored={stored as never} />));
    expect(results.start).not.toHaveBeenCalled();
    expect(results.search).not.toHaveBeenCalled();
  });

  it('passes the caption that came with the share on to AI Save', async () => {
    const shared = 'Ocean Royale at Club Auburn https://vt.tiktok.com/ZSsFTaXA9/';
    mocks.identifySharedVenue.mockResolvedValueOnce({ venue, candidates: [candidate] });
    await act(async () => render(<AiSaveDialog link={link} sharedText={shared} onClose={vi.fn()} onPlan={vi.fn()} />));
    expect(mocks.identifySharedVenue.mock.calls[0][1]).toMatchObject({ identification: { sharedText: shared } });
  });

  it('leaves the name, address and search boxes empty when nothing credible was found, whatever the creator is called', async () => {
    mocks.identifySharedVenue.mockImplementationOnce(async (_link: string, progress: { identification?: unknown }) => {
      // The metadata says who posted it (a creator handle), but nothing about which place it is.
      progress.identification = { metadata: { platform: 'tiktok', handle: 'dandelion.garden' } };
      return { candidates: [], issue: { stage: 'identify', retryable: true } };
    });
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} />));
    expect(screen.getByLabelText('Venue name')).toHaveValue('');
    expect(screen.getByLabelText('Address')).toHaveValue('');
    expect(screen.getByLabelText(/search Google Places/)).toHaveValue('');
  });

  it('never shows what the AI read as a Google choice when Google found nothing', async () => {
    await start({ candidates: [], issue: { stage: 'identify', retryable: true } });
    expect(screen.getByLabelText(/search Google Places/)).toBeInTheDocument();
  });
});

describe('No Google choices', () => {
  beforeEach(() => vi.resetAllMocks());
  it('does not present the AI-read venue as a Google choice when Google found nothing', async () => {
    await start({ candidates: [{ ...candidate, lat: 5, lon: 6 }], issue: { stage: 'verify', retryable: false, reason: 'no_match' } });
    expect(screen.queryByText('Confirm the venue')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Possible matches' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save without verification' })).toBeEnabled();
  });
});

describe('Saving and sharing a venue Google has not confirmed', () => {
  beforeEach(() => vi.resetAllMocks());
  const unconfirmed = { ...candidate, lat: null, lon: null };
  const review = { candidates: [unconfirmed], issue: { stage: 'verify' as const, retryable: false, reason: 'needs_review' as const } };

  const found = { name: 'Test cafe', address: '9 Google Rd, Testville VIC 3000', type: 'food', lat: -37.9, lon: 145.1 };
  /** A post that names the venue but no street, recording what it read as the real search does. */
  async function startNoStreet() {
    const candidates = [{ ...unconfirmed, address: '' }];
    mocks.identifySharedVenue.mockImplementationOnce(async (_link: string, progress: { candidates?: unknown }) => {
      progress.candidates = candidates;
      return { candidates, issue: review.issue };
    });
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} />));
  }

  it('fills the empty address from the automatic Google search when one place has the same name', async () => {
    places.search.mockResolvedValue([found, { ...found, name: 'Another cafe', address: '2 Other St' }]);
    mocks.saveSharedVenue.mockResolvedValue(saved);
    await startNoStreet();
    expect(places.search.mock.calls[0][0]).toBe('Test cafe');
    expect(screen.getByLabelText('Address')).toHaveValue('9 Google Rd, Testville VIC 3000');
    expect(mocks.saveSharedVenue).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save this place' })));
    expect(mocks.saveSharedVenue.mock.calls[0][0]).toMatchObject({ address: found.address, lat: -37.9, lon: 145.1 });
  });

  // A post naming two branches could only save one of them (phone test, 3 Dec 2026).
  it('saves two picked places together, with one main button', async () => {
    const bassHill = { ...found, name: 'Sugar Drip - Bass Hill', address: '786 Hume Hwy, Bass Hill NSW 2197', lat: -33.9, lon: 151.02, venueToken: 't1' };
    const belmore = { ...found, name: 'Sugar Drip - Belmore', address: '104 Kingsgrove Rd, Belmore NSW 2192', lat: -33.91, lon: 151.09, venueToken: 't2' };
    places.search.mockResolvedValue([bassHill, belmore]);
    mocks.saveSharedVenue.mockImplementation(async (details: { name: string }) => ({ ...saved, id: `id-${details.name}`, name: details.name }));
    await startNoStreet();
    expect(screen.getByText('Tap a place to use it. You can pick more than one.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Sugar Drip - Bass Hill/ }));
    expect(screen.getByLabelText('Address')).toHaveValue(bassHill.address);
    expect(screen.queryByRole('button', { name: /Save selected/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Sugar Drip - Belmore/ }));
    expect(screen.queryByRole('button', { name: 'Save this place' })).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save selected (2)' })));
    expect(mocks.saveSharedVenue.mock.calls.map(([details]) => [details.name, details.venueToken]))
      .toEqual([['Sugar Drip - Bass Hill', 't1'], ['Sugar Drip - Belmore', 't2']]);
    expect(screen.getAllByText('Saved to My Venues')).toHaveLength(2);
  });

  it('a second tap on a picked place unpicks it', async () => {
    const other = { ...found, name: 'Another branch', address: '2 Other St, Testville VIC 3000', lat: -37.8, lon: 145.2 };
    places.search.mockResolvedValue([found, other]);
    await startNoStreet();
    fireEvent.click(screen.getByRole('button', { name: /Another branch/ }));
    fireEvent.click(screen.getByRole('button', { name: /Test cafe/ }));
    expect(screen.getByRole('button', { name: 'Save selected (2)' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: /Test cafe/ }));
    expect(screen.queryByRole('button', { name: /Save selected/ })).toBeNull();
    expect(screen.getByLabelText('Address')).toHaveValue(other.address);
  });

  it('leaves the address empty when two places share the name', async () => {
    places.search.mockResolvedValue([found, { ...found, address: '40 Branch Rd, Elsewhere VIC 3001' }]);
    await startNoStreet();
    expect(screen.getByRole('group', { name: 'Places found' })).toHaveTextContent('40 Branch Rd');
    expect(screen.getByLabelText('Address')).toHaveValue('');
  });

  it('never fills over an address the user typed while Google was searching', async () => {
    let answer!: (places: unknown[]) => void;
    places.search.mockReturnValue(new Promise(resolve => { answer = resolve; }));
    await startNoStreet();
    expect(places.search).toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: '5 My St' } });
    await act(async () => answer([found]));
    expect(screen.getByRole('group', { name: 'Places found' })).toHaveTextContent('9 Google Rd');
    expect(screen.getByLabelText('Address')).toHaveValue('5 My St');
  });

  it('shows the saved venue with Quick Share and Create plan after a save without verification', async () => {
    mocks.saveSharedVenue.mockResolvedValue({ ...saved, lat: null, lon: null });
    await start(review);
    expect(screen.queryByRole('button', { name: 'Quick Share' })).not.toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save without verification' })));
    expect(screen.getByRole('button', { name: 'Saved' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Quick Share' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Create plan' })).toBeEnabled();
    expect(screen.getByText('Address not checked on Google. Verify before you go!')).toBeInTheDocument();
  });

  it('tells the user when only the area is known, and does not call that accurate', async () => {
    mocks.saveSharedVenue.mockResolvedValue({ ...saved, address: 'Chatswood, NSW', lat: null, lon: null });
    await start({ ...review, candidates: [{ ...unconfirmed, address: 'Chatswood, NSW' }] });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save without verification' })));
    expect(screen.getByText('Area only, not checked on Google. Verify before you go!')).toBeInTheDocument();
    expect(screen.queryByText(/^Address not checked/)).not.toBeInTheDocument();
  });

  it('warns when the venue Google confirmed is not named in the post', async () => {
    await start({ venue: { ...venue, name: 'Oyama Ramen', mentioned: false }, candidates: [candidate] });
    expect(screen.getByText("Not mentioned in the post. Check it's the right place before saving.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save Venue' })).toBeEnabled();
  });

  // 24 Dec 2026: a TikTok about Mix Mex was saved as the street the creator's suburb tag stood on.
  it('asks for the venue name when all it found is a street, and still lets the user save it', async () => {
    await start({ venue: { ...venue, name: 'Whitcroft Place', address: 'Whitcroft Pl, Oxley Park NSW 2760' }, candidates: [candidate] });
    expect(screen.getByText("This looks like a street, not a venue. Tap Edit to add the venue's name.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save Venue' })).toBeEnabled();
  });

  it('shows no warning for a Google-verified venue', async () => {
    await start();
    expect(screen.queryByText(/not checked on Google/)).not.toBeInTheDocument();
  });

  it('flags an unverified venue on the shared page, not in the chat message', async () => {
    mocks.saveSharedVenue.mockResolvedValue({ ...saved, lat: null, lon: null });
    mocks.publishVenue.mockResolvedValue('https://www.theunsaved.app/v/id?u=1');
    mocks.sendRecommendationLink.mockResolvedValue('shared');
    await start(review);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save without verification' })));
    fireEvent.click(screen.getByRole('button', { name: 'Quick Share' }));
    expect(screen.getAllByText(/Address not verified/).length).toBeGreaterThan(0);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Share venue' })));
    expect(mocks.publishVenue.mock.calls[0][2]).toEqual({ unverified: true });
    expect(mocks.sendRecommendationMessage).not.toHaveBeenCalled();
    expect(mocks.sendRecommendationLink).toHaveBeenCalledWith('https://www.theunsaved.app/v/id?u=1', expect.any(String));
  });

  it('says when sharing failed and lets the person try again', async () => {
    mocks.publishVenue.mockRejectedValue(new Error('offline'));
    await start();
    fireEvent.click(screen.getByRole('button', { name: 'Quick Share' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Share venue' })));
    expect(screen.getByRole('alert')).toHaveTextContent('Could not share. Try again.');
    expect(screen.getByRole('button', { name: 'Share venue' })).toBeEnabled();
  });

  it('sends just the link, with no message box, and stays open (founder, 22 Dec 2026)', async () => {
    mocks.publishVenue.mockResolvedValue('https://www.theunsaved.app/v/id');
    mocks.sendRecommendationLink.mockResolvedValue('shared');
    const { onClose } = await start();
    fireEvent.click(screen.getByRole('button', { name: 'Quick Share' }));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Share venue' })));
    expect(mocks.sendRecommendationMessage).not.toHaveBeenCalled();
    expect(mocks.sendRecommendationLink).toHaveBeenCalledWith('https://www.theunsaved.app/v/id', 'Test cafe');
    expect(screen.getByRole('button', { name: 'Share venue' })).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows the buttons greyed out while it looks, then ready once the venue is found (founder, 22 Dec 2026)', async () => {
    let finish: (result: SharedVenueResult) => void = () => undefined;
    mocks.identifySharedVenue.mockReturnValueOnce(new Promise<SharedVenueResult>(resolve => { finish = resolve; }));
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} />));
    expect(screen.getByRole('status')).toHaveTextContent('Opening the link…');
    expect(screen.getByText('Tap me for tips!')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Write a message' })).not.toBeInTheDocument();
    for (const name of ['Save Venue', 'Quick Share', 'Create plan']) expect(screen.getByRole('button', { name })).toBeDisabled();
    await act(async () => finish({ venue, candidates: [candidate] }));
    expect(screen.queryByRole('list', { name: 'AI Save steps' })).not.toBeInTheDocument();
    for (const name of ['Save Venue', 'Quick Share', 'Create plan']) expect(screen.getByRole('button', { name })).toBeEnabled();
  });

  it('ticks each step only when it has really passed, without animation frames, and says each new one once (founder, 28 Dec 2026)', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    vi.stubGlobal('requestAnimationFrame', () => 0);
    let progress: Record<string, unknown> = {};
    let finish: (result: SharedVenueResult) => void = () => undefined;
    mocks.identifySharedVenue.mockImplementationOnce((_link: string, now: Record<string, unknown>) => { progress = now; return new Promise<SharedVenueResult>(resolve => { finish = resolve; }); });
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} />));
    const later = (change: Record<string, unknown>) => { Object.assign(progress, change); act(() => { vi.advanceTimersByTime(250); }); };
    const done = () => screen.getAllByRole('listitem').filter(item => item.textContent?.startsWith('Done')).map(item => item.textContent?.replace('Done: ', ''));
    // However long it takes, nothing is ticked by itself.
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(done()).toEqual([]);
    later({ checkedSaved: true });
    expect(done()).toEqual(['Opening the link']);
    expect(screen.getByRole('status')).toHaveTextContent('Reading the caption…');
    later({ identification: { metadata: {} } });
    later({ candidates: [candidate, candidate, candidate], searched: true });
    expect(done()).toEqual(['Opening the link', 'Reading the caption']);
    expect(screen.getByRole('status')).toHaveTextContent('Finding 3 venues…');
    later({ finding: 'done' });
    expect(screen.getByRole('status')).toHaveTextContent('Confirming on Google Maps…');
    vi.useRealTimers();
    vi.unstubAllGlobals();
    await act(async () => finish({ venue, candidates: [candidate] }));
    expect(screen.queryByRole('list', { name: 'AI Save steps' })).not.toBeInTheDocument();
  });

  it('stops at the step that failed and names it, with the usual message, code and ways on', async () => {
    mocks.identifySharedVenue.mockImplementationOnce(async (_link: string, now: Record<string, unknown>) => { now.checkedSaved = true; return { candidates: [], issue: { stage: 'identify', retryable: true } }; });
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} />));
    expect(screen.getByText('It stopped at “Reading the caption”.')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map(item => item.textContent)).toEqual(['Done: Opening the link', 'Stopped here: Reading the caption', 'Next: Finding the venue', 'Next: Confirming on Google Maps']);
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
  });

  it("shows the venue's own photo, asking Google once, also in Quick Share", async () => {
    places.photo.mockResolvedValue('https://photos.example/cafe.jpg');
    const found = { ...venue, venueToken: 'photo-token' };
    await start({ venue: found, candidates: [{ ...candidate, venueToken: 'photo-token' }] });
    const photo = () => document.querySelector('img[src="https://photos.example/cafe.jpg"]');
    expect(photo()).toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Quick Share' })));
    expect(photo()).toBeInTheDocument();
    expect(places.photo.mock.calls).toEqual([['photo-token']]);
  });

  it('never looks for a photo of an address Google has not confirmed', async () => {
    await start({ venue: { ...venue, lat: null, lon: null, venueToken: 'unconfirmed-token' }, candidates: [] });
    expect(places.photo).not.toHaveBeenCalled();
  });

  it('lists only Google places under Places found, never what the AI read', async () => {
    await start({ ...review, candidates: [unconfirmed, { ...candidate, name: 'Real Cafe', lat: 3, lon: 4 }] });
    expect(screen.getByRole('button', { name: /Real Cafe/ })).toBeInTheDocument();
    const found = screen.getByRole('group', { name: 'Places found' });
    expect(found).not.toHaveTextContent('Test cafe');
  });
});

describe('A post that names several venues', () => {
  beforeEach(() => vi.resetAllMocks());
  const alpha = { venue: { ...venue, name: 'Alpha', lat: 1, lon: 2 }, verified: true };
  const beta = { venue: { ...venue, name: 'Beta', address: '2 Test St, Sydney NSW', lat: null, lon: null }, verified: false };
  const gamma = { venue: { ...venue, name: 'Gamma', address: '', lat: null, lon: null }, verified: false };
  const startRows = async (onSaved = vi.fn()) => {
    mocks.identifySharedVenue.mockResolvedValueOnce({ rows: [alpha, beta, gamma], candidates: [] });
    const onPlan = vi.fn();
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={onPlan} onSaved={onSaved} />));
    return { onSaved, onPlan };
  };
  const box = (name: string) => screen.getByRole('checkbox', { name: `Save ${name}` });

  // Founder, 3 Dec 2026: a venue with no address is not a card of its own; one line offers to search for the rest.
  it('lists the venues with an address, confirmed ones ticked, and one line for the rest', async () => {
    await startRows();
    expect(screen.getByText('We found 2 venues. Tick the ones to save.')).toBeInTheDocument();
    expect(box('Alpha')).toHaveAttribute('aria-checked', 'true');
    expect(box('Beta')).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByRole('checkbox', { name: 'Save Gamma' })).not.toBeInTheDocument();
    expect(screen.getByText('Confirmed on Google Maps')).toBeInTheDocument();
    expect(screen.getByText('Address not checked on Google. Verify before you go!')).toBeInTheDocument();
    expect(screen.queryByText('This venue cannot be saved without an address.')).not.toBeInTheDocument();
    expect(screen.getByText("We couldn't find Gamma on Google Maps. Try searching by name.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Search by name' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Save selected (1)' })).toBeEnabled();
    expect(mocks.saveSharedVenue).not.toHaveBeenCalled();
  });

  it('does not pre-tick a Google-confirmed venue the post never names, and says why', async () => {
    const guessed = { venue: { ...venue, name: 'Ame', lat: 1, lon: 2 }, verified: true, mentioned: false };
    mocks.identifySharedVenue.mockResolvedValueOnce({ rows: [alpha, guessed], candidates: [] });
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} />));
    expect(box('Alpha')).toHaveAttribute('aria-checked', 'true');
    expect(box('Ame')).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText("Not mentioned in the post. Check it's the right place before saving.")).toBeInTheDocument();
    // Only the named venue says Confirmed on Google Maps.
    expect(screen.getAllByText('Confirmed on Google Maps')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Save selected (1)' })).toBeEnabled();
  });

  it('does not pre-tick a street, and asks for the name of the venue on it', async () => {
    const street = { venue: { ...venue, name: 'Whitcroft Place', address: 'Whitcroft Pl, Oxley Park NSW 2760', lat: 1, lon: 2 }, verified: true };
    mocks.identifySharedVenue.mockResolvedValueOnce({ rows: [alpha, street], candidates: [] });
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} />));
    expect(box('Alpha')).toHaveAttribute('aria-checked', 'true');
    expect(box('Whitcroft Place')).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText("This looks like a street, not a venue. Tap Edit to add the venue's name.")).toBeInTheDocument();
  });

  it('says to check a name read from a slide, only under that venue, and not once Google\'s place is chosen', async () => {
    const place = { name: 'Beta Bar', address: '2 Test St, Sydney NSW 2000', lat: -33.8, lon: 151.2, type: 'food' as const };
    const slide = { venue: { ...venue, name: 'Beta', address: '', lat: null, lon: null }, verified: false, fromPicture: true, suggestion: place };
    mocks.identifySharedVenue.mockResolvedValueOnce({ rows: [alpha, slide], candidates: [] });
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} />));
    expect(screen.getAllByText('Read from a picture, so check the name.')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Yes, use this: Beta Bar' }));
    expect(screen.queryByText('Read from a picture, so check the name.')).not.toBeInTheDocument();
  });

  // Update 14: Google's closest place for a venue it did not confirm was found and then thrown away (I2, 25 Nov).
  it('offers Google\'s closest place as "Is this it?", unticked, and uses it only when the user says yes', async () => {
    const place = { name: 'Brothers Ben Cafe', address: '1 Crystal St, Petersham NSW 2049', lat: -33.89, lon: 151.15, type: 'food' as const };
    const handle = { venue: { ...venue, name: 'brothersbencafe', address: 'Petersham, Sydney', lat: null, lon: null }, verified: false, suggestion: place };
    mocks.identifySharedVenue.mockResolvedValueOnce({ rows: [alpha, handle], candidates: [] });
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} />));
    expect(screen.getByText("Is this it? Google's closest match:")).toBeInTheDocument();
    expect(screen.getByText('1 Crystal St, Petersham NSW 2049')).toBeInTheDocument();
    expect(box('brothersbencafe')).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Yes, use this: Brothers Ben Cafe' }));
    expect(box('Brothers Ben Cafe')).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByText("Is this it? Google's closest match:")).not.toBeInTheDocument();
    expect(screen.getAllByText('Confirmed on Google Maps')).toHaveLength(2);
    mocks.saveSharedVenue.mockImplementation(async (details: { name: string }) => ({ ...saved, name: details.name }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save selected (2)' })));
    expect(mocks.saveSharedVenue).toHaveBeenCalledWith(expect.objectContaining({ name: 'Brothers Ben Cafe', address: '1 Crystal St, Petersham NSW 2049', lat: -33.89, lon: 151.15 }), link);
  });

  it('ticks a venue when any part of its card is tapped, not only the box', async () => {
    await startRows();
    expect(box('Beta')).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(screen.getByText('2 Test St, Sydney NSW'));
    expect(box('Beta')).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByText('Beta'));
    expect(box('Beta')).toHaveAttribute('aria-checked', 'false');
  });

  it('saves only the ticked venues, then shares each saved one separately, back at the list each time (founder, 23 Dec 2026)', async () => {
    mocks.saveSharedVenue.mockImplementation(async (details: { name: string }) => ({ ...saved, name: details.name }));
    const { onSaved } = await startRows();
    fireEvent.click(box('Beta'));
    expect(screen.getByRole('button', { name: 'Save selected (2)' })).toBeEnabled();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save selected (2)' })));
    expect(mocks.saveSharedVenue.mock.calls).toEqual([[alpha.venue, link], [beta.venue, link]]);
    expect(onSaved).toHaveBeenCalledOnce();
    expect(screen.getAllByText('Saved to My Venues')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /Save selected/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Quick Share/ }).map(button => button.getAttribute('aria-label')))
      .toEqual(['Quick Share Alpha', 'Quick Share Beta']);
    mocks.publishVenue.mockResolvedValue('https://www.theunsaved.app/v/id');
    mocks.sendRecommendationLink.mockResolvedValueOnce('cancelled').mockResolvedValue('shared');
    const share = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Share venue' })));
    fireEvent.click(screen.getByRole('button', { name: 'Quick Share Alpha' }));
    expect(screen.getByText('Recommend this venue to a friend.')).toBeInTheDocument();
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    // Backing out of the phone's share sheet is not a share.
    await share();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.queryByText('Saved and shared')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Quick Share Alpha' }));
    await share();
    expect(screen.getAllByText('Saved and shared')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Quick Share Beta' }));
    await share();
    expect(mocks.sendRecommendationLink.mock.calls.map(call => call[1])).toEqual(['Alpha', 'Alpha', 'Beta']);
    expect(screen.getAllByText('Saved and shared')).toHaveLength(2);
  });

  it('plans the confirmed and saved venues of a list together (founder, 17 Dec 2026)', async () => {
    mocks.saveSharedVenue.mockImplementation(async (details: { name: string }) => ({ ...saved, name: details.name }));
    const { onPlan } = await startRows();
    // Beta is not confirmed on Google yet, so it can't go into a plan: Alpha goes straight on.
    fireEvent.click(screen.getByRole('button', { name: 'Create plan' }));
    expect(onPlan).toHaveBeenLastCalledWith(alpha.venue);
    fireEvent.click(box('Beta'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save selected (2)' })));
    fireEvent.click(screen.getByRole('button', { name: 'Create plan' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create plan (2)' }));
    expect(onPlan).toHaveBeenLastCalledWith(alpha.venue, [beta.venue]);
  });

  it('ticking another venue after saving brings Save selected back', async () => {
    mocks.saveSharedVenue.mockImplementation(async (details: { name: string }) => ({ ...saved, name: details.name }));
    await startRows();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save selected (1)' })));
    expect(screen.queryByRole('button', { name: /Save selected/ })).not.toBeInTheDocument();
    fireEvent.click(box('Beta'));
    expect(screen.getByRole('button', { name: 'Save selected (1)' })).toBeEnabled();
  });

  // A post with several branches had no way to put them in a collection (phone report, 29 Nov).
  it('offers Add to collection on each saved venue, for that venue only', async () => {
    mocks.saveSharedVenue.mockImplementation(async (details: { name: string }) => ({ ...saved, id: `id-${details.name}`, name: details.name }));
    await startRows();
    expect(screen.queryByRole('button', { name: 'Add to collection' })).not.toBeInTheDocument();
    fireEvent.click(box('Beta'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save selected (2)' })));
    expect(screen.getAllByRole('button', { name: 'Add to collection' }).map(button => button.dataset.venue)).toEqual(['id-Alpha', 'id-Beta']);
  });

  // "Search by name" opens the search we already have for the first venue with no address (founder, 3 Dec 2026).
  it('searches by name for a venue with no address, and saves what was found or typed', async () => {
    mocks.saveSharedVenue.mockImplementation(async (details: { name: string }) => ({ ...saved, name: details.name }));
    await startRows();
    fireEvent.click(screen.getByRole('button', { name: 'Search by name' }));
    expect(screen.getByRole('group', { name: 'Edit Gamma' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save selected/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: '9 King St, Newtown NSW' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(box('Gamma')).toHaveAttribute('aria-checked', 'true');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save selected (2)' })));
    expect(mocks.saveSharedVenue).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'Gamma', address: '9 King St, Newtown NSW', lat: null, lon: null }), link);
  });

  it('leaves a venue as it was when the search is cancelled', async () => {
    await startRows();
    fireEvent.click(screen.getByRole('button', { name: 'Search by name' }));
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: 'Somewhere else' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('checkbox', { name: 'Save Gamma' })).not.toBeInTheDocument();
    expect(screen.getByText("We couldn't find Gamma on Google Maps. Try searching by name.")).toBeInTheDocument();
  });

  // The search opened above the cards and the venue found popped back to the top (founder, 3 Dec 2026).
  it('opens the search under the cards, and adds the venue found at the bottom', async () => {
    mocks.identifySharedVenue.mockResolvedValueOnce({ rows: [gamma, alpha, beta], candidates: [] });
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} />));
    fireEvent.click(screen.getByRole('button', { name: 'Search by name' }));
    const editor = screen.getByRole('group', { name: 'Edit Gamma' });
    expect(box('Beta').compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: '9 King St, Newtown NSW' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getAllByRole('checkbox').map(item => item.getAttribute('aria-label'))).toEqual(['Save Alpha', 'Save Beta', 'Save Gamma']);
    expect(box('Gamma')).toHaveAttribute('aria-checked', 'true');
  });

  it('still names what was not found after the others are saved (founder, 30 Dec 2026: “only 9 found?”)', async () => {
    mocks.saveSharedVenue.mockImplementation(async (details: { name: string }) => ({ ...saved, name: details.name }));
    await startRows();
    expect(screen.getByRole('button', { name: 'Search by name' })).toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save selected (1)' })));
    expect(screen.getByText("We couldn't find Gamma on Google Maps. Try searching by name.")).toBeInTheDocument();
  });

  it('says it is unsure when no venue in the list has an address', async () => {
    mocks.identifySharedVenue.mockResolvedValueOnce({ rows: [gamma], candidates: [] });
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} />));
    expect(screen.getByText("We're unsure of the venues in this post.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Search by name' })).toBeEnabled();
  });

  // 4 Dec 2026: a food truck Google had found was hidden because the venue had no address, along with Google's match.
  it("shows Google's match for a venue with no address, and saves it once accepted", async () => {
    const suggestion = { name: 'Marble & Flame', address: '1 Test Rd, Bankstown NSW 2200', lat: 3, lon: 4, venueToken: 'token' };
    mocks.identifySharedVenue.mockResolvedValueOnce({ rows: [{ ...gamma, suggestion }], candidates: [] });
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} />));
    expect(screen.getByText('We found 1 venue. Tick the ones to save.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Search by name' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, use this: Marble & Flame' }));
    expect(box('Marble & Flame')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: 'Save selected (1)' })).toBeEnabled();
  });

  it('opens Edit inside the card, once, for a venue with a Google match and no address', async () => {
    const suggestion = { name: 'Marble & Flame', address: '1 Test Rd, Bankstown NSW 2200', lat: 3, lon: 4, venueToken: 'token' };
    mocks.identifySharedVenue.mockResolvedValueOnce({ rows: [{ ...gamma, suggestion }], candidates: [] });
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} />));
    fireEvent.click(screen.getByRole('button', { name: 'Edit Gamma' }));
    expect(screen.getAllByRole('group', { name: 'Edit Gamma' })).toHaveLength(1);
  });

  // The overlay is meant to be fast (2 Dec): an unchecked address is saved as it is, and fixed later on the venue page.
  it('lets an unchecked venue be saved without editing it', async () => {
    await startRows();
    fireEvent.click(box('Beta'));
    expect(screen.getByRole('button', { name: 'Save selected (2)' })).toBeEnabled();
  });

  // Founder, 17 Dec 2026: a list had no Create plan, and Edit only where there was no address.
  it('offers Create plan on each venue in the list, saved or not', async () => {
    mocks.saveSharedVenue.mockImplementation(async (details: { name: string }) => ({ ...saved, name: details.name }));
    mocks.identifySharedVenue.mockResolvedValueOnce({ rows: [alpha, beta], candidates: [] });
    const onPlan = vi.fn();
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={onPlan} />));
    fireEvent.click(screen.getByRole('button', { name: 'Create plan with Beta' }));
    expect(onPlan).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Beta' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save selected (1)' })));
    fireEvent.click(screen.getByRole('button', { name: 'Create plan with Alpha' }));
    expect(onPlan).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Alpha' }));
  });

  it('saves an edited known venue as edited, not as the venue we already had', async () => {
    mocks.saveSharedVenue.mockImplementation(async (details: { name: string }) => ({ ...saved, name: details.name }));
    mocks.identifySharedVenue.mockResolvedValueOnce({ rows: [{ ...alpha, venue: { ...alpha.venue, knownVenueId: 'known' } }, beta], candidates: [] });
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} />));
    fireEvent.click(screen.getByRole('button', { name: 'Edit Alpha' }));
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: '9 King St, Newtown NSW' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save selected (1)' })));
    expect(mocks.saveSharedVenue).toHaveBeenCalledWith(
      expect.objectContaining({ address: '9 King St, Newtown NSW', knownVenueId: undefined }), link);
  });

  it('rates each venue on its own, and sends every rating with the result', async () => {
    await startRows();
    const ticked = box('Beta').getAttribute('aria-checked');
    fireEvent.click(screen.getByRole('button', { name: 'Wrong venue? Alpha' }));
    fireEvent.click(screen.getByRole('button', { name: 'Wrong venue? Beta' }));
    // Marking a venue wrong is not a tap on its card.
    expect(box('Beta')).toHaveAttribute('aria-checked', ticked);
    expect(box('Beta')).not.toContainElement(screen.getByRole('button', { name: 'Undo: Beta is not wrong' }));
    const last = results.record.mock.calls[results.record.mock.calls.length - 1][0];
    expect(last.venueRatings).toEqual([
      { name: 'Alpha', address: '1 Test St', rating: 'dislike' },
      { name: 'Beta', address: '2 Test St, Sydney NSW', rating: 'dislike' },
    ]);
    expect(screen.queryByText('Was this the right venue?')).not.toBeInTheDocument();
  });

  it('keeps a venue that failed to save ticked, says so, and saves only that one on the next try', async () => {
    mocks.saveSharedVenue.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce(saved);
    await startRows();
    fireEvent.click(box('Beta'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save selected (2)' })));
    expect(screen.getByRole('alert')).toHaveTextContent('One venue could not be saved');
    expect(screen.getByRole('button', { name: 'Save selected (1)' })).toBeEnabled();
    mocks.saveSharedVenue.mockResolvedValueOnce(saved);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save selected (1)' })));
    expect(mocks.saveSharedVenue).toHaveBeenCalledTimes(3);
    expect(mocks.saveSharedVenue.mock.calls[2][0]).toBe(alpha.venue);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Picking up where it stopped, and keeping tags', () => {
  beforeEach(() => vi.resetAllMocks());
  const needsReview = { stage: 'verify' as const, retryable: false, reason: 'needs_review' as const };

  it('continues from the progress kept for this link instead of starting over', async () => {
    const earlier = { candidates: [{ ...candidate, tags: ['pizza'] }], searched: true };
    store.readProgress.mockResolvedValue(earlier);
    mocks.identifySharedVenue.mockResolvedValueOnce({ venue, candidates: [candidate] });
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} />));
    expect(store.readProgress).toHaveBeenCalledWith(link);
    expect(mocks.identifySharedVenue.mock.calls[0][1]).toBe(earlier);
    expect(store.writeProgress).toHaveBeenCalledWith(link, earlier);
  });

  it('does not read kept progress when the caller already gave progress', async () => {
    mocks.identifySharedVenue.mockResolvedValueOnce({ venue, candidates: [candidate] });
    const given = { candidates: [candidate] };
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} initialProgress={given} />));
    expect(store.readProgress).not.toHaveBeenCalled();
    expect(mocks.identifySharedVenue.mock.calls[0][1]).toBe(given);
  });

  it('saves the tags AI Save read with the Google place the user confirmed', async () => {
    mocks.saveSharedVenue.mockResolvedValue(saved);
    const places = [{ ...candidate, name: 'Real Cafe', lat: 3, lon: 4 }];
    mocks.identifySharedVenue.mockResolvedValueOnce({ candidates: places, choices: places, issue: { stage: 'verify', retryable: false, reason: 'no_match' } });
    const given = { candidates: [{ ...candidate, tags: ['pizza', 'vegan'] }] };
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} initialProgress={given} />));
    // Ticked already when it's the best match; tapping again would untick it.
    if (screen.getByRole('checkbox').getAttribute('aria-checked') !== 'true') fireEvent.click(screen.getByRole('checkbox'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Confirm & Save' })));
    expect(mocks.saveSharedVenue.mock.calls[0][0]).toMatchObject({ name: 'Real Cafe', tags: ['pizza', 'vegan'] });
  });

  it('keeps the tags for the same venue', async () => {
    mocks.saveSharedVenue.mockResolvedValue(saved);
    const given = { candidates: [{ ...candidate, tags: ['pizza'] }] };
    mocks.identifySharedVenue.mockResolvedValueOnce({ candidates: [{ ...candidate, lat: null, lon: null }], issue: needsReview });
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} initialProgress={given} />));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save without verification' })));
    expect(mocks.saveSharedVenue.mock.calls[0][0]).toMatchObject({ name: 'Test cafe', tags: ['pizza'] });
  });

  it('drops the tags when the venue name is typed over by hand', async () => {
    mocks.saveSharedVenue.mockResolvedValue(saved);
    const given = { candidates: [{ ...candidate, tags: ['pizza'] }] };
    mocks.identifySharedVenue.mockResolvedValueOnce({ candidates: [{ ...candidate, lat: null, lon: null }], issue: needsReview });
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} initialProgress={given} />));
    fireEvent.change(screen.getByLabelText('Venue name'), { target: { value: 'A different place' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save without verification' })));
    expect(mocks.saveSharedVenue.mock.calls[0][0]).toMatchObject({ name: 'A different place', tags: [] });
  });
});

describe('Asking Google on its own when nothing could be confirmed', () => {
  beforeEach(() => vi.resetAllMocks());
  const needsReview = { stage: 'verify' as const, retryable: false, reason: 'needs_review' as const };
  const found = [{ name: 'Real Cafe', address: '9 Real St, Sydney NSW', lat: 3, lon: 4, type: 'food' as const }];
  const render_ = async (result: SharedVenueResult, progress?: object) => {
    mocks.identifySharedVenue.mockResolvedValueOnce(result);
    await act(async () => render(<AiSaveDialog link={link} onClose={vi.fn()} onPlan={vi.fn()} initialProgress={progress} />));
  };
  const named = { candidates: [{ ...candidate, address: 'Chatswood, NSW', lat: null, lon: null }] };

  it('searches Google once by the venue name and its place, and offers the results to tap', async () => {
    places.search.mockResolvedValue(found);
    await render_({ ...named, issue: needsReview }, { candidates: named.candidates });
    expect(places.search).toHaveBeenCalledTimes(1);
    expect(places.search.mock.calls[0][0]).toBe('Test cafe, Chatswood, NSW');
    expect(screen.getByRole('button', { name: /Real Cafe/ })).toBeInTheDocument();
    // The message already on screen stays: nothing was confirmed yet.
    expect(screen.getByRole('alert')).toHaveTextContent('could not confirm it automatically');
    expect(mocks.saveSharedVenue).not.toHaveBeenCalled();
  });

  it('keeps what the AI read in the form when Google finds nothing, and says nothing extra', async () => {
    places.search.mockResolvedValue([]);
    await render_({ ...named, issue: needsReview }, { candidates: named.candidates });
    expect(places.search).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Venue name')).toHaveValue('Test cafe');
    expect(screen.queryByRole('group', { name: 'Places found' })).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).not.toHaveTextContent('found nothing');
  });

  it('keeps going when the automatic search fails', async () => {
    places.search.mockRejectedValue(new Error('offline'));
    await render_({ ...named, issue: needsReview }, { candidates: named.candidates });
    expect(screen.getByLabelText('Venue name')).toHaveValue('Test cafe');
    expect(screen.getByRole('alert')).toHaveTextContent('could not confirm it automatically');
  });

  it('never searches from the creator handle, when the post named no venue', async () => {
    await render_({ candidates: [], issue: { stage: 'identify', retryable: true } },
      { identification: { metadata: { handle: 'wanlineating' } } });
    expect(places.search).not.toHaveBeenCalled();
  });

  it('does not search when the service is the problem, when Google already offered places, or when a venue was confirmed', async () => {
    await render_({ ...named, issue: { stage: 'verify', retryable: true, reason: 'unavailable' } }, { candidates: named.candidates });
    expect(places.search).not.toHaveBeenCalled();
    const choices = [{ ...candidate, name: 'Real Cafe', lat: 3, lon: 4 }];
    await render_({ candidates: choices, choices, issue: { stage: 'verify', retryable: false, reason: 'no_match' } }, { candidates: named.candidates });
    expect(places.search).not.toHaveBeenCalled();
    await render_({ venue, candidates: [candidate] }, { candidates: named.candidates });
    expect(places.search).not.toHaveBeenCalled();
  });

  it('lets the user tap a found place and save it with its coordinates', async () => {
    places.search.mockResolvedValue(found);
    mocks.saveSharedVenue.mockResolvedValue(saved);
    await render_({ ...named, issue: needsReview }, { candidates: [{ ...named.candidates[0], tags: ['pizza'] }] });
    fireEvent.click(screen.getByRole('button', { name: /Real Cafe/ }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save this place' })));
    expect(mocks.saveSharedVenue.mock.calls[0][0]).toMatchObject({ name: 'Real Cafe', address: '9 Real St, Sydney NSW', lat: 3, lon: 4, tags: ['pizza'] });
  });
});

describe('Linking saves to the shared venue', () => {
  beforeEach(() => vi.resetAllMocks());
  const google = { ...candidate, name: 'Real Cafe', address: '9 Real St, Sydney NSW 2000', lat: 3, lon: 4, venueToken: 'stamp-real' };
  const review = { candidates: [google], issue: { stage: 'verify' as const, retryable: false, reason: 'needs_review' as const } };

  it('passes the stamp of a verified venue to the save', async () => {
    mocks.saveSharedVenue.mockResolvedValue(saved);
    await start({ venue: { ...venue, venueToken: 'stamp-verified' }, candidates: [candidate] });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save Venue' })));
    expect(mocks.saveSharedVenue.mock.calls[0][0]).toMatchObject({ venueToken: 'stamp-verified' });
  });

  it('passes the stamp of the place chosen under Confirm the venue', async () => {
    mocks.saveSharedVenue.mockResolvedValue(saved);
    const choices = [{ ...google, order: 1 }];
    await start({ candidates: choices, choices, issue: { stage: 'verify', retryable: false, reason: 'no_match' } });
    // Ticked already when it's the best match; tapping again would untick it.
    if (screen.getByRole('checkbox').getAttribute('aria-checked') !== 'true') fireEvent.click(screen.getByRole('checkbox'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Confirm & Save' })));
    expect(mocks.saveSharedVenue.mock.calls[0][0]).toMatchObject({ name: 'Real Cafe', venueToken: 'stamp-real' });
  });

  it('passes the stamp of a Google place picked in the form, but not once the address is edited', async () => {
    mocks.saveSharedVenue.mockResolvedValue(saved);
    await start(review);
    fireEvent.click(screen.getByRole('button', { name: /Real Cafe/ }));
    await act(async () => fireEvent.submit(screen.getByLabelText('Address').closest('form')!));
    expect(mocks.saveSharedVenue.mock.calls[0][0]).toMatchObject({ name: 'Real Cafe', venueToken: 'stamp-real' });
  });

  it('saves an edited address without a stamp', async () => {
    mocks.saveSharedVenue.mockResolvedValue(saved);
    await start(review);
    fireEvent.click(screen.getByRole('button', { name: /Real Cafe/ }));
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: '10 Real St, Sydney NSW 2000' } });
    await act(async () => fireEvent.submit(screen.getByLabelText('Address').closest('form')!));
    expect(mocks.saveSharedVenue.mock.calls[0][0].venueToken).toBeUndefined();
  });
});

/**
 * The success rate: every save writes one row for its attempt (what AI Save did, how, and the signals that need no tap),
 * and a thumbs up or down updates that same row. None of it may get in the way of saving.
 */
describe('tracking the success rate', () => {
  const found = { name: 'Ocean Royale', address: '12-14 Northumberland Road, Auburn NSW 2144', type: 'food' as const, link, lat: 1, lon: 2 };
  const record = () => results.record;
  const last = () => results.record.mock.calls[results.record.mock.calls.length - 1][0];
  beforeEach(() => { vi.resetAllMocks(); results.record.mockResolvedValue(true); });

  it('records a venue AI Save confirmed, with the saved venue, the kind of post and how long it took', async () => {
    mocks.saveSharedVenue.mockResolvedValue({ ...saved, id: 'saved-1', name: 'Ocean Royale' });
    await start({ venue: found, candidates: [{ ...found, order: 1, tags: [] }] });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save Venue' })));
    expect(last()).toMatchObject({
      platform: 'instagram', postKind: 'video', link, outcome: 'confirmed', venueName: 'Ocean Royale', savedVenueId: 'saved-1',
      edited: false, usedNoneOfThese: false, usedPastedCaption: false,
    });
    expect(last().attemptId).toMatch(/^[0-9a-f-]{36}$/);
    expect(typeof last().durationMs).toBe('number');
    expect(last().venueRatings).toBeUndefined();
  });

  it('records a venue Google did not confirm as unconfirmed', async () => {
    mocks.saveSharedVenue.mockResolvedValue({ ...saved, id: 'saved-2' });
    await start({ venue: { ...found, lat: null, lon: null }, candidates: [{ ...found, order: 1, tags: [] }] });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save Venue' })));
    expect(last()).toMatchObject({ outcome: 'unconfirmed' });
  });

  it('adds a wrong venue to the same attempt after saving, and keeps what was recorded', async () => {
    mocks.saveSharedVenue.mockResolvedValue({ ...saved, id: 'saved-1', name: 'Ocean Royale' });
    await start({ venue: found, candidates: [{ ...found, order: 1, tags: [] }] });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save Venue' })));
    const attempt = last().attemptId;
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Wrong venue\?/ })));
    expect(last()).toMatchObject({ attemptId: attempt, outcome: 'confirmed', venueName: 'Ocean Royale', venueRatings: [expect.objectContaining({ name: 'Ocean Royale', rating: 'dislike' })] });
  });

  it('records a wrong venue at once, then updates the same record with the reason', async () => {
    mocks.saveSharedVenue.mockResolvedValue({ ...saved, id: 'saved-1' });
    await start({ venue: found, candidates: [{ ...found, order: 1, tags: [] }] });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save Venue' })));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Wrong venue\?/ })));
    expect(last().venueRatings).toEqual([expect.objectContaining({ rating: 'dislike' })]);
    expect(last().venueRatings?.[0].reason).toBeUndefined();
    const attempt = last().attemptId;
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Wrong venue' })));
    expect(last()).toMatchObject({ attemptId: attempt, outcome: 'confirmed', venueRatings: [expect.objectContaining({ rating: 'dislike', reason: 'wrong_venue' })] });
  });

  it('records a rating given before saving as not saved', async () => {
    await start({ venue: found, candidates: [{ ...found, order: 1, tags: [] }] });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Wrong venue\?/ })));
    expect(last()).toMatchObject({ outcome: 'not_saved', venueRatings: [expect.objectContaining({ rating: 'dislike' })] });
    expect(mocks.saveSharedVenue).not.toHaveBeenCalled();
  });

  it('records that the result was edited, and that it was then typed by hand', async () => {
    mocks.saveSharedVenue.mockImplementation(async (details: { name: string }) => ({ ...saved, id: 'saved-3', name: details.name }));
    await start({ venue: found, candidates: [{ ...found, order: 1, tags: [] }] });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Venue name'), { target: { value: 'Ocean Royale Chinese Restaurant' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save without verification' })));
    expect(last()).toMatchObject({ outcome: 'manual', foundBy: 'manual', edited: true, venueName: 'Ocean Royale Chinese Restaurant' });
  });

  it('records what AI Save first said next to what was saved, so a correction can be studied', async () => {
    mocks.saveSharedVenue.mockImplementation(async (details: { name: string; address: string }) => ({ ...saved, id: 'saved-5', name: details.name, address: details.address }));
    await start({ venue: found, candidates: [{ ...found, order: 1, tags: [] }] });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Venue name'), { target: { value: 'Test Cafe Annex' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save without verification' })));
    expect(last()).toMatchObject({
      edited: true, venueName: 'Test Cafe Annex', venueAddress: found.address,
      aiVenueName: found.name, aiVenueAddress: found.address,
    });
  });

  it('records "None of these match", and a Google place picked by searching', async () => {
    mocks.saveSharedVenue.mockImplementation(async (details: { name: string }) => ({ ...saved, id: 'saved-4', name: details.name }));
    places.search.mockResolvedValue([{ name: 'Certified Pizza St Marys', address: '5 Crana St, St Marys NSW 2760', type: 'food', lat: -33.77, lon: 150.77 }]);
    const choices = [{ ...found, name: 'Wrong Place', order: 1, tags: [] }];
    await start({ candidates: choices, choices, issue: { stage: 'verify', retryable: false, reason: 'no_match' } });
    fireEvent.click(screen.getByRole('button', { name: 'None of these match' }));
    fireEvent.change(screen.getByLabelText(/search Google Places/), { target: { value: 'Certified pizza st marys' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Search' })));
    fireEvent.click(screen.getByRole('button', { name: /Certified Pizza St Marys/ }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save this place' })));
    expect(last()).toMatchObject({ outcome: 'searched', usedNoneOfThese: true, venueName: 'Certified Pizza St Marys' });
  });

  it('records a place chosen from the Confirm the venue list', async () => {
    mocks.saveSharedVenue.mockResolvedValue({ ...saved, id: 'saved-5', name: 'Ocean Royale' });
    const choices = [{ ...found, order: 1, tags: [] }];
    await start({ candidates: choices, choices, issue: { stage: 'verify', retryable: false, reason: 'ambiguous' } });
    // Ticked already when it's the best match; tapping again would untick it.
    if (screen.getByRole('checkbox').getAttribute('aria-checked') !== 'true') fireEvent.click(screen.getByRole('checkbox'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Confirm & Save' })));
    expect(last()).toMatchObject({ outcome: 'chosen', savedVenueId: 'saved-5', usedNoneOfThese: false });
  });

  it('records a list of venues as one result with how many were saved', async () => {
    mocks.saveSharedVenue.mockImplementation(async (details: { name: string }) => ({ ...saved, id: 'id-' + details.name, name: details.name }));
    const alpha = { venue: { ...found, name: 'Alpha' }, verified: true };
    const gamma = { venue: { ...found, name: 'Gamma' }, verified: true };
    await start({ rows: [alpha, gamma], candidates: [] });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save selected (2)' })));
    expect(last()).toMatchObject({ outcome: 'multiple', venueCount: 2, venueName: 'Alpha' });
  });

  it('never lets a failed or broken write stop a save', async () => {
    mocks.saveSharedVenue.mockResolvedValue({ ...saved, id: 'saved-7', name: found.name, address: found.address });
    results.record.mockRejectedValueOnce(new Error('offline'));
    await start({ venue: found, candidates: [{ ...found, order: 1, tags: [] }] });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save Venue' })));
    expect(screen.getByRole('button', { name: 'Saved' })).toBeDisabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    results.record.mockImplementationOnce(() => { throw new Error('broken'); });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Wrong venue\?/ })));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(record()).toHaveBeenCalledTimes(2);
  });
});

describe('a venue found among ours by the name the AI read (3 Dec 2026)', () => {
  beforeEach(() => vi.resetAllMocks());
  const known = { ...venue, knownVenueId: 'venue-1' };

  it('reads like any Google-confirmed venue and offers to search again', async () => {
    await start({ venue: known, candidates: [candidate], known: true, knownFrom: 'name' });
    expect(screen.getByText('Confirmed on Google Maps')).toBeTruthy();
    mocks.identifySharedVenue.mockResolvedValueOnce({ venue: { ...venue, name: 'Other cafe' }, candidates: [candidate] });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Not right? Search again' })); });
    expect(mocks.identifySharedVenue.mock.calls[1][1]).toMatchObject({ skipKnown: true });
    expect(screen.getByText('Other cafe')).toBeTruthy();
  });

  it('found by name alone: asks to verify with Google and searches by name when it is not', async () => {
    await start({ venue: known, candidates: [candidate], known: true, knownFrom: 'name', unsure: true });
    expect(screen.getByText('Please verify with Google.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Not right? Search again' })).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Not here? Search by name' })); });
    expect(screen.getByLabelText('Change location: search Google Places')).toHaveValue(venue.name);
    expect(screen.queryByText('Please verify with Google.')).toBeNull();
    // Nothing was saved, and AI Save did not start again.
    expect(mocks.saveSharedVenue).not.toHaveBeenCalled();
    expect(mocks.identifySharedVenue).toHaveBeenCalledTimes(1);
  });
});

describe('a venue already known, found without AI (2 Dec 2026)', () => {
  beforeEach(() => vi.resetAllMocks());

  it('says so, saves it onto the shared venue, and offers to search with AI instead', async () => {
    const known = { ...venue, knownVenueId: 'venue-1' };
    await start({ venue: known, candidates: [candidate], known: true });
    expect(screen.getByText('Confirmed on Google Maps')).toBeTruthy();
    mocks.identifySharedVenue.mockResolvedValueOnce({ venue: { ...venue, name: 'Other cafe' }, candidates: [candidate] });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Not right? Search again' })); });
    const progress = mocks.identifySharedVenue.mock.calls[1][1];
    expect(progress).toMatchObject({ skipKnown: true });
    expect(progress.known).toBeUndefined();
    expect(screen.queryByText('Confirmed on Google Maps')).toBeNull();
    expect(screen.getByText('Other cafe')).toBeTruthy();
  });

  it('saves the known venue with its shared venue id', async () => {
    const known = { ...venue, knownVenueId: 'venue-1' };
    mocks.saveSharedVenue.mockResolvedValue(saved);
    await start({ venue: known, candidates: [candidate], known: true });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save Venue' })); });
    expect(mocks.saveSharedVenue).toHaveBeenCalledWith(known, link);
    expect(screen.queryByText('Confirmed on Google Maps')).toBeNull();
  });

  it('says it cannot reach the server when the request never got there', async () => {
    const { ProviderUnavailableError } = await import('../lib/providerErrors');
    await start({ candidates: [], issue: { stage: 'identify', retryable: true, reason: 'unreachable', cause: new ProviderUnavailableError('unreachable') } });
    expect(screen.getByRole('alert').textContent).toContain("Can't reach The Unsaved's server");
  });
});
