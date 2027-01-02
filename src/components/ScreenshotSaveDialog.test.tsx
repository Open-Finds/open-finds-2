import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ScreenshotSaveDialog } from './ScreenshotSaveDialog';

const mocks = vi.hoisted(() => ({ read: vi.fn(), search: vi.fn(), insert: vi.fn(), update: vi.fn(), plan: vi.fn(), record: vi.fn() }));
vi.mock('../lib/aiSaveScreenshots', () => ({ findFromScreenshots: mocks.read, MAX_SCREENSHOTS: 6 }));
vi.mock('../lib/apiKeys', () => ({ searchGooglePlaces: mocks.search, fetchPlacePhoto: async () => null, fetchVenuePhoto: async () => null }));
vi.mock('../lib/geolocation', () => ({ quietLocation: async () => null }));
vi.mock('../lib/supabase', () => ({ insertSavedVenue: mocks.insert, updateSavedVenue: mocks.update }));
vi.mock('../lib/aiSaveResults', () => ({ recordAiSaveResult: mocks.record, REASON_LABELS: { wrong_venue: 'Wrong venue' } }));
vi.mock('./AddToCollection', () => ({ AddToCollection: ({ venueId }: { venueId: string }) => <p>Collections for {venueId}</p> }));

const row = (name: string, address: string, verified: boolean, extra = {}) =>
  ({ venue: { name, address, type: 'food', link: '', lat: 1, lon: 2, tags: [] }, verified, ...extra });
const images = ['data:image/jpeg;base64,AAAA'];
const open = async (count = 1) => {
  const onClose = vi.fn();
  await act(async () => { render(<ScreenshotSaveDialog onPlan={mocks.plan} count={count} loadImages={async () => images} onClose={onClose} />); });
  return onClose;
};

beforeEach(() => { vi.clearAllMocks(); mocks.insert.mockImplementation(async (venue: { name: string }) => ({ id: 'saved-' + venue.name, ...venue })); });

it('gives one venue the same four actions as a link save, and saves it without a link', async () => {
  mocks.read.mockResolvedValue([row('Boulangerie de Saigon', 'Low Pavement, Nottingham, UK', true)]);
  await open();
  expect(mocks.read).toHaveBeenCalledWith(images, expect.any(String), expect.any(Function));
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  for (const name of ['Edit', 'Quick Share', 'Create plan']) expect(screen.getByRole('button', { name })).toBeEnabled();
  expect(screen.getByLabelText('Search Google Maps')).toBeInTheDocument();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save Venue' })));
  expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ name: 'Boulangerie de Saigon', link: null, lat: 1, lon: 2 }));
  expect(screen.getByText('Saved')).toBeInTheDocument();
  expect(screen.getByText('Collections for saved-Boulangerie de Saigon')).toBeInTheDocument();
  expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({ platform: 'other', postKind: 'photo', outcome: 'confirmed', foundBy: 'ai' }));
});

it('says to check a name that was read from a picture, until it is saved', async () => {
  mocks.read.mockResolvedValue([row('Alpha', 'Sydney NSW', true, { fromPicture: true })]);
  await open();
  expect(screen.getByText('Read from a picture, so check the name.')).toBeInTheDocument();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save Venue' })));
  expect(screen.queryByText('Read from a picture, so check the name.')).not.toBeInTheDocument();
});

it('offers a near match only on request, never ticked', async () => {
  mocks.read.mockResolvedValue([row('Banh Mi Bay', '', false, { suggestion: { name: 'Banh Mi Bay', address: 'Sydney NSW', lat: 3, lon: 4 } })]);
  await open();
  const box = screen.getByRole('checkbox', { name: 'Save Banh Mi Bay' });
  expect(box).toHaveAttribute('aria-checked', 'false');
  expect(box).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Yes, use this: Banh Mi Bay' }));
  expect(screen.getByRole('button', { name: 'Save Venue' })).toBeEnabled();
  expect(screen.getByText('Sydney NSW')).toBeInTheDocument();
});

it('rates and edits each venue on its own', async () => {
  mocks.read.mockResolvedValue([row('Alpha', 'Sydney NSW', true), row('Beta', '', false)]);
  mocks.search.mockResolvedValue([{ name: 'Beta Bar', address: '2 Test St', lat: 3, lon: 4, type: 'drinks' }]);
  await open();
  expect(screen.getByRole('button', { name: 'Edit Alpha' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Wrong venue? Alpha' }));
  expect(mocks.record).toHaveBeenLastCalledWith(expect.objectContaining({
    outcome: 'not_saved', venueRatings: [{ name: 'Alpha', address: 'Sydney NSW', rating: 'dislike' }],
  }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit Beta' }));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Search Google Maps' })));
  fireEvent.click(screen.getByRole('button', { name: /Beta Bar/ }));
  expect(screen.getByRole('checkbox', { name: 'Save Beta Bar' })).toHaveAttribute('aria-checked', 'true');
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save selected (2)' })));
  expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ name: 'Beta Bar', address: '2 Test St', lat: 3, lon: 4 }));
});

it('falls back to searching by name when nothing can be read', async () => {
  mocks.read.mockResolvedValue([]);
  mocks.search.mockResolvedValue([{ name: 'Boulangerie de Saigon', address: 'Nottingham, UK', lat: 1, lon: 2, type: 'food' }]);
  await open(8);
  expect(screen.getByRole('alert')).toHaveTextContent("couldn't read a venue");
  expect(screen.getByText('Only the first 6 screenshots are read.')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Search Google Maps'), { target: { value: 'boulangerie de saigon' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Search' })));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /Boulangerie de Saigon/ })));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save Venue' })));
  expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ name: 'Boulangerie de Saigon', address: 'Nottingham, UK' }));
  expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'searched', foundBy: 'manual' }));
});

it('says so (and keeps the search) when the pictures cannot be opened or read', async () => {
  await act(async () => { render(<ScreenshotSaveDialog onPlan={mocks.plan} count={2} loadImages={async () => []} onClose={vi.fn()} />); });
  expect(screen.getByRole('alert')).toHaveTextContent("couldn't open these pictures");
  expect(screen.getByText('It stopped at “Reading your screenshots”.')).toBeInTheDocument();
  expect(mocks.read).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Search Google Maps')).toBeInTheDocument();
});

it('waits like the link sheet while reading, then shares a saved venue with no message box', async () => {
  let finish: (rows: unknown[]) => void = () => {};
  mocks.read.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  await open();
  expect(screen.getByRole('status')).toHaveTextContent('Reading your screenshots…');
  act(() => mocks.read.mock.calls[0][2](2));
  expect(screen.getByRole('status')).toHaveTextContent('Confirming on Google Maps…');
  expect(screen.getByRole('button', { name: 'Save Venue' })).toBeDisabled();
  await act(async () => finish([row('Eagle Rock', "Royal Nat'l Park NSW 2232", true)]));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save Venue' })));
  fireEvent.click(screen.getByRole('button', { name: 'Quick Share' }));
  expect(screen.getByText('Recommend this venue to a friend.')).toBeInTheDocument();
  expect(screen.queryByLabelText('Write a message')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Share venue' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Saved')).toBeInTheDocument();
});

it('keeps reading in the background when closed mid-read, then tells the phone it is ready', async () => {
  let finish: (rows: unknown[]) => void = () => {};
  mocks.read.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  const onClose = vi.fn(); const onBackground = vi.fn(async () => true); const onReady = vi.fn(); const onWorking = vi.fn();
  await act(async () => { render(<ScreenshotSaveDialog onPlan={mocks.plan} count={1} loadImages={async () => images} onClose={onClose}
    onBackground={onBackground} onReady={onReady} onWorking={onWorking} />); });
  expect(onWorking).toHaveBeenLastCalledWith(true);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Close' })));
  expect(onBackground).toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => finish([row('Eagle Rock', "Royal Nat'l Park NSW 2232", true)]));
  expect(onReady).toHaveBeenCalledWith(true);
  expect(onWorking).toHaveBeenLastCalledWith(false);
  expect(screen.getByText('Eagle Rock')).toBeInTheDocument();
});

it('hides while reading where there is no phone share screen, and comes back when done', async () => {
  let finish: (rows: unknown[]) => void = () => {};
  mocks.read.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  const onClose = await open();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Close' })));
  expect(screen.getByRole('status')).toHaveTextContent('still reading your screenshots');
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => finish([row('Eagle Rock', "Royal Nat'l Park NSW 2232", true)]));
  expect(screen.getByText('Eagle Rock')).toBeInTheDocument();
});

it('creates a plan from one venue before it is saved', async () => {
  mocks.read.mockResolvedValue([row('Alpha', 'Sydney NSW', true)]);
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Create plan' }));
  expect(mocks.plan).toHaveBeenCalledWith(expect.objectContaining({ name: 'Alpha', address: 'Sydney NSW', lat: 1, lon: 2, link: null }));
  expect(mocks.insert).not.toHaveBeenCalled();
});

it('updates the saved venue when it is edited after saving, never saving a second one', async () => {
  mocks.read.mockResolvedValue([row('Alpha', 'Sydney NSW', true)]);
  mocks.update.mockImplementation(async (id: string, details: object) => ({ id, ...details }));
  await open();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save Venue' })));
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  fireEvent.change(screen.getByLabelText('Venue name'), { target: { value: 'Alpha Bar' } });
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save Venue' })));
  expect(mocks.insert).toHaveBeenCalledOnce();
  expect(mocks.update).toHaveBeenCalledWith('saved-Alpha', expect.objectContaining({ name: 'Alpha Bar' }));
  expect(screen.getByRole('button', { name: 'Saved' })).toBeDisabled();
});

it('unticks the only venue found when the right one is searched for instead', async () => {
  mocks.read.mockResolvedValue([row('Wrong Cafe', 'Sydney NSW', true)]);
  mocks.search.mockResolvedValue([{ name: 'Right Cafe', address: '2 Test St', lat: 3, lon: 4, type: 'food' }]);
  await open();
  fireEvent.change(screen.getByLabelText('Search Google Maps'), { target: { value: 'right cafe' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Search' })));
  fireEvent.click(screen.getByRole('button', { name: /Right Cafe/ }));
  expect(screen.getByRole('checkbox', { name: 'Save Wrong Cafe' })).toHaveAttribute('aria-checked', 'false');
  expect(screen.getByRole('checkbox', { name: 'Save Right Cafe' })).toHaveAttribute('aria-checked', 'true');
});

it('offers Create plan on each venue in a list, before and after saving, when it has an address', async () => {
  mocks.read.mockResolvedValue([row('Alpha', 'Sydney NSW', true), row('Beta', '', false)]);
  await open();
  expect(screen.queryByRole('button', { name: 'Create plan with Beta' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Create plan with Alpha' }));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save selected (1)' })));
  fireEvent.click(screen.getByRole('button', { name: 'Create plan with Alpha' }));
  expect(mocks.plan).toHaveBeenCalledTimes(2);
});

it('offers Create plan for the confirmed venues, like quick save from a link (founder, 17 Dec)', async () => {
  mocks.read.mockResolvedValue([row('Alpha', '1 King St', true), row('Beta', '2 King St', true), row('Gamma', '', false)]);
  const onPlan = vi.fn();
  await act(async () => { render(<ScreenshotSaveDialog count={1} loadImages={async () => images} onClose={vi.fn()} onPlan={onPlan} />); });
  fireEvent.click(screen.getByRole('button', { name: 'Create plan' }));
  fireEvent.click(screen.getByRole('button', { name: 'Create plan (2)' }));
  expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ name: 'Alpha' }), [expect.objectContaining({ name: 'Beta' })]);
});
