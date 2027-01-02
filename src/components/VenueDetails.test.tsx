import { expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SavedVenue } from '../lib/supabase';
const update = vi.hoisted(() => vi.fn());
const api = vi.hoisted(() => ({ addVenueToCollection: vi.fn(), deleteSavedVenue: vi.fn(), fetchCollections: vi.fn(), copyVenueToLibrary: vi.fn(), createCollection: vi.fn(), fetchSuggestedVenues: vi.fn(), fetchVenueBranches: vi.fn().mockResolvedValue([]), fetchFriendsRatings: vi.fn().mockResolvedValue([]), openSharedVenue: vi.fn().mockResolvedValue(null) }));
vi.mock('../lib/supabase', () => ({ updateSavedVenue: update, ...api }));
const share = vi.hoisted(() => vi.fn());
vi.mock('../lib/aiSave', () => ({ shareRecommendationOrigin: () => 'https://staging.example.test' }));
vi.mock('../lib/shareOrigin', () => ({ shareRecommendationOrigin: () => 'https://staging.example.test' }));
vi.mock('../lib/invite', () => ({ shareOrCopy: share, APP_URL: 'https://theunsaved.app' }));
import { VenueDetails } from './VenueDetails';
it('persists visited status and reports the returned record to the library', async () => {
  const venue = { id: 'v', name: 'Fixture café', address: '1 Test St', type: 'food', tags: [], visited: false } as unknown as SavedVenue;
  const onSaved = vi.fn(); update.mockResolvedValue({ ...venue, visited: true });
  render(<VenueDetails venue={venue} owned onClose={vi.fn()} onPlan={vi.fn()} onSaved={onSaved} />);
  await userEvent.click(screen.getByRole('button', { name: 'Mark visited' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ visited: true })));
  expect(update).toHaveBeenCalledWith('v', { visited: true });
});
it('hides edit and visited actions for another user’s shared venue', () => {
  const venue = { id: 'v', name: 'Shared fixture', address: '1 Test St', type: 'food', tags: [], visited: false } as unknown as SavedVenue;
  render(<VenueDetails venue={venue} owned={false} onClose={vi.fn()} onPlan={vi.fn()} onSaved={vi.fn()} />);
  expect(screen.queryByRole('button', { name: 'Quick Share' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^More for/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Mark visited' })).not.toBeInTheDocument();
});
it('reads the suburb and the source platform for the venue page', async () => {
  const { suburbOf, sourceOf } = await import('../lib/venuePage');
  expect(suburbOf('12 Liverpool Rd, Ashfield NSW 2131, Australia')).toBe('Ashfield, NSW');
  expect(suburbOf('Shop 3, 40 George St, Sydney NSW 2000')).toBe('Sydney, NSW');
  expect(suburbOf('Somewhere')).toBe('Somewhere');
  expect(sourceOf('https://www.instagram.com/reel/abc')).toEqual({ name: 'Instagram', video: true });
  expect(sourceOf('https://maps.google.com/?q=x')).toEqual({ name: 'Google Maps', video: false });
});

const someoneElses = { id: 'p', name: 'Hercules Cafe', address: '1 Test St, Ashfield NSW 2131', type: 'food', tags: [], visited: false, link: null } as unknown as SavedVenue;

it('asks a signed-out visitor to log in before saving or planning', async () => {
  const onLoginRequired = vi.fn(); const onPlan = vi.fn();
  render(<VenueDetails venue={someoneElses} owned={false} signedIn={false} onLoginRequired={onLoginRequired} onClose={vi.fn()} onPlan={onPlan} onSaved={vi.fn()} />);
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await userEvent.click(screen.getByRole('button', { name: 'Plan it' }));
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(onLoginRequired.mock.calls).toEqual([['save'], ['plan'], [null]]);
  expect(onPlan).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Mark visited' })).not.toBeInTheDocument();
});

it('saves someone else’s venue into a chosen collection', async () => {
  api.fetchCollections.mockResolvedValue([{ id: 'c1', name: 'Sydney cafés' }]);
  api.copyVenueToLibrary.mockResolvedValue({ venue: { ...someoneElses, id: 'mine' }, existed: false });
  const onCopied = vi.fn();
  render(<VenueDetails venue={someoneElses} owned={false} onCopied={onCopied} onClose={vi.fn()} onPlan={vi.fn()} onSaved={vi.fn()} />);
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await userEvent.click(await screen.findByRole('radio', { name: 'Sydney cafés' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save venue' }));
  await waitFor(() => expect(onCopied).toHaveBeenCalledWith(expect.objectContaining({ id: 'mine' })));
  expect(api.copyVenueToLibrary).toHaveBeenCalledWith(someoneElses, 'c1');
  expect(await screen.findByText('Saved to your venues.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Saved' })).toBeDisabled();
});

it('remembers a signed-out action until it is used', async () => {
  const { rememberVenueAction, pendingVenueAction, clearVenueAction } = await import('../lib/pendingVenue');
  rememberVenueAction('p', 'save');
  expect(pendingVenueAction()).toEqual({ id: 'p', action: 'save' });
  clearVenueAction();
  expect(pendingVenueAction()).toBeNull();
});

it('shares the venue page on the public website address, not the app’s own', async () => {
  const venue = { id: 'owned-id', name: 'Fixture cafe', address: '1 Test St, Ashfield NSW 2131', type: 'food', tags: [], link: null,
    personal_note: 'private note', visited: false } as unknown as SavedVenue;
  share.mockResolvedValue('copied');
  render(<VenueDetails venue={venue} owned onClose={vi.fn()} onPlan={vi.fn()} onSaved={vi.fn()} />);
  await userEvent.click(screen.getByRole('button', { name: 'Share' }));
  // Nothing personal (the note) goes in the message.
  await waitFor(() => expect(share).toHaveBeenCalledWith('Fixture cafe', '', 'https://staging.example.test/place/owned-id'));
  expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
});

it('shares the one shared page of a confirmed venue, and my own page when that cannot be opened', async () => {
  const venue = { id: 'owned-id', venue_id: 'shared-id', name: 'Fixture cafe', address: '1 Test St', type: 'food', tags: [],
    link: 'https://www.instagram.com/reel/abc/', visited: false } as unknown as SavedVenue;
  share.mockResolvedValue('shared');
  api.openSharedVenue.mockResolvedValueOnce({ id: 'shared-id' });
  render(<VenueDetails venue={venue} owned onClose={vi.fn()} onPlan={vi.fn()} onSaved={vi.fn()} />);
  await userEvent.click(screen.getByRole('button', { name: 'Share' }));
  await waitFor(() => expect(share).toHaveBeenLastCalledWith('Fixture cafe', '', 'https://staging.example.test/place/shared-id?post=www.instagram.com/reel/abc'));
  await userEvent.click(screen.getByRole('button', { name: 'Share' }));
  await waitFor(() => expect(share).toHaveBeenLastCalledWith('Fixture cafe', '', 'https://staging.example.test/place/owned-id'));
});

it('rates the venue from its page, and tapping the same star clears it', async () => {
  const venue = { id: 'r', name: 'Rated fixture', address: '1 Test St, Ashfield NSW 2131', type: 'food', tags: [], link: null, visited: false, rating: 4 } as unknown as SavedVenue;
  const onSaved = vi.fn(); update.mockReset(); update.mockResolvedValue({ ...venue, rating: 2 });
  render(<VenueDetails venue={venue} owned onClose={vi.fn()} onPlan={vi.fn()} onSaved={onSaved} />);
  expect(screen.getByRole('button', { name: '4 out of 5' })).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(screen.getByRole('button', { name: '2 out of 5' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ rating: 2 })));
  expect(update).toHaveBeenCalledWith('r', { rating: 2, rating_shared: true });
  await userEvent.click(screen.getByRole('button', { name: '4 out of 5' }));
  expect(update).toHaveBeenLastCalledWith('r', { rating: null, rating_shared: false });
});

it('hides the rating from someone else viewing the venue', () => {
  render(<VenueDetails venue={someoneElses} owned={false} onClose={vi.fn()} onPlan={vi.fn()} onSaved={vi.fn()} />);
  expect(screen.queryByRole('heading', { name: 'Your rating' })).not.toBeInTheDocument();
});

it('opens Edit as a pop-up over the venue page, without note, been-here or stars', async () => {
  const venue = { id: 'e', name: 'Edit fixture', address: '1 Test St, Ashfield NSW 2131', type: 'food', tags: [], link: null, visited: false } as unknown as SavedVenue;
  const onClose = vi.fn();
  render(<VenueDetails venue={venue} owned onClose={onClose} onPlan={vi.fn()} onSaved={vi.fn()} />);
  await userEvent.click(screen.getByRole('button', { name: 'More for Edit fixture' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Edit venue' }));
  const sheet = await screen.findByRole('dialog', { name: 'Edit venue' });
  expect(sheet).toHaveTextContent('Name');
  expect(sheet).not.toHaveTextContent('Personal note');
  expect(sheet).not.toHaveTextContent('Been here');
  await userEvent.click(screen.getByRole('button', { name: /Cancel/ }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit venue' })).not.toBeInTheDocument());
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByRole('heading', { name: 'Edit fixture' })).toBeInTheDocument();
});

// "You might also like": Back goes to the venue it was opened from, then leaves.
it('goes back through the suggestions that were opened', async () => {
  const { useState } = await import('react');
  const near = (id: string, name: string) => ({ id, name, address: `${id} St, Ashfield NSW 2131`, type: 'food', tags: [], link: null, lat: -33, lon: 151 }) as unknown as SavedVenue;
  const venues = [near('a', 'First cafe'), near('b', 'Second cafe')];
  const onClose = vi.fn();
  api.fetchSuggestedVenues.mockResolvedValue([]);
  function Host() {
    const [venue, setVenue] = useState(venues[0]);
    return <VenueDetails venue={venue} owned={false} related={venues} onOpenVenue={setVenue} onClose={onClose} onPlan={vi.fn()} onSaved={vi.fn()} />;
  }
  render(<Host />);
  await userEvent.click(await screen.findByRole('button', { name: /Second cafe/ }));
  expect(await screen.findByRole('heading', { name: 'Second cafe' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(await screen.findByRole('heading', { name: 'First cafe' })).toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(onClose).toHaveBeenCalledOnce();
});
it('the venue page removes your venue only after the same confirmation window', async () => {
  const venue = { id: 'gone', name: 'Remove me', address: '1 Test St', type: 'food', tags: [], visited: false } as unknown as SavedVenue;
  api.deleteSavedVenue.mockResolvedValue(undefined);
  const onDeleted = vi.fn();
  render(<VenueDetails venue={venue} owned onClose={vi.fn()} onPlan={vi.fn()} onSaved={vi.fn()} onDeleted={onDeleted} />);
  await userEvent.click(screen.getByRole('button', { name: 'More for Remove me' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Remove venue' }));
  const sure = within(await screen.findByRole('dialog', { name: 'Remove “Remove me”?' }));
  expect(api.deleteSavedVenue).not.toHaveBeenCalled();
  await userEvent.click(sure.getByRole('button', { name: 'Remove venue' }));
  await waitFor(() => expect(onDeleted).toHaveBeenCalledWith('gone'));
  expect(api.deleteSavedVenue).toHaveBeenCalledWith('gone');
});
it('shows the venue name without the orange underline', () => {
  render(<VenueDetails venue={someoneElses} owned={false} onClose={vi.fn()} onPlan={vi.fn()} onSaved={vi.fn()} />);
  const title = screen.getByRole('heading', { name: 'Hercules Cafe' });
  expect(title.querySelector('.reference-stroke')).toBeNull();
});
it('has one "…" beside the suburb, as in the Places list, not a pencil and a bin (founder, 30 Dec 2026)', () => {
  render(<VenueDetails venue={someoneElses} owned onClose={vi.fn()} onPlan={vi.fn()} onSaved={vi.fn()} onDeleted={vi.fn()} />);
  expect(screen.queryByRole('button', { name: /^(Edit|Remove)/ })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'More for Hercules Cafe' }).previousElementSibling).toHaveTextContent('Ashfield, NSW');
});
const rated = { id: 'f', name: 'Rated place', address: '1 Test St, Ashfield NSW 2131', type: 'food', tags: [], link: null, visited: false, rating: 4 } as unknown as SavedVenue;
const callbacks = () => ({ onClose: vi.fn(), onPlan: vi.fn(), onSaved: vi.fn() });

it('shows friends’ ratings under mine', async () => {
  api.fetchFriendsRatings.mockResolvedValueOnce([{ user_id: 'n', display_name: 'Nelly', rating: 5 }]);
  render(<VenueDetails venue={{ ...rated, rating_shared: true }} owned {...callbacks()} />);
  const list = await screen.findByRole('list', { name: 'Friends’ ratings' });
  expect(list).toHaveTextContent('Nelly5');
  expect(screen.getByText('Your friends can see this. Nobody else can.')).toBeInTheDocument();
});
it('offers to invite friends when none have rated it', async () => {
  share.mockReset(); share.mockResolvedValue('copied');
  render(<VenueDetails venue={rated} owned {...callbacks()} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Invite friends' }));
  expect(share).toHaveBeenCalledWith('The Unsaved', expect.any(String), 'https://theunsaved.app');
  expect(await screen.findByText('App link copied.')).toBeInTheDocument();
});
it('a rating from before sharing stays private until its owner shares it', async () => {
  update.mockReset(); update.mockResolvedValue({ ...rated, rating_shared: true });
  render(<VenueDetails venue={rated} owned {...callbacks()} />);
  expect(screen.getByText('Only you can see this.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Share with friends' }));
  expect(update).toHaveBeenCalledWith('f', { rating_shared: true });
});
it('on someone else’s venue, friends’ ratings show only when there are some, and never signed out', async () => {
  api.fetchFriendsRatings.mockClear();
  const { unmount } = render(<VenueDetails venue={rated} owned={false} {...callbacks()} />);
  await waitFor(() => expect(api.fetchFriendsRatings).toHaveBeenCalledWith('f'));
  expect(screen.queryByRole('button', { name: 'Invite friends' })).not.toBeInTheDocument();
  unmount(); api.fetchFriendsRatings.mockClear();
  render(<VenueDetails venue={rated} owned={false} signedIn={false} {...callbacks()} />);
  expect(api.fetchFriendsRatings).not.toHaveBeenCalled();
});

// "Switch branch" (22 Dec 2026): another branch people have saved opens as its own page.
it('switches to another branch from the venue page', async () => {
  const burwood = { id: '11111111-1111-4111-8111-111111111111', name: 'Makkee Dessert Bar Burwood', address: '1 Burwood Rd, Burwood NSW 2134', type: 'dessert', tags: [], link: null, lat: -33.877, lon: 151.104 } as unknown as SavedVenue;
  const city = { id: '22222222-2222-4222-8222-222222222222', name: 'Makkee Dessert Bar Haymarket', address: '9 Dixon St, Haymarket NSW 2000', type: 'dessert', tags: [], link: null, lat: -33.879, lon: 151.204, photo_url: null, is_mine: false };
  const other = { ...city, id: '33333333-3333-4333-8333-333333333333', name: 'Other Dessert Bar', address: '3 Burwood Rd, Burwood NSW 2134' };
  api.fetchVenueBranches.mockResolvedValue([city, other]);
  api.fetchSuggestedVenues.mockResolvedValue([]);
  const onOpenVenue = vi.fn();
  render(<VenueDetails venue={burwood} owned={false} asPage onOpenVenue={onOpenVenue} onClose={vi.fn()} onPlan={vi.fn()} onSaved={vi.fn()} />);
  expect(api.fetchVenueBranches).toHaveBeenCalledWith(burwood.id, expect.arrayContaining(['makkee']));
  await userEvent.click(await screen.findByRole('button', { name: 'Switch branch (1)' }));
  const list = within(await screen.findByRole('dialog', { name: 'Switch branch' }));
  expect(list.queryByText('Other Dessert Bar')).not.toBeInTheDocument();
  expect(list.getByText(/9 Dixon St/)).toBeInTheDocument();
  await userEvent.click(list.getByRole('button', { name: /Makkee Dessert Bar Haymarket/ }));
  expect(onOpenVenue).toHaveBeenCalledWith(expect.objectContaining({ id: city.id }));
});

it('shows no Switch branch when the chain has no other branch', async () => {
  const solo = { id: '44444444-4444-4444-8444-444444444444', name: 'Solo Cafe', address: '1 Test St, Ashfield NSW 2131', type: 'food', tags: [], link: null } as unknown as SavedVenue;
  api.fetchVenueBranches.mockResolvedValue([]);
  render(<VenueDetails venue={solo} owned={false} asPage onOpenVenue={vi.fn()} onClose={vi.fn()} onPlan={vi.fn()} onSaved={vi.fn()} />);
  await waitFor(() => expect(api.fetchVenueBranches).toHaveBeenCalled());
  expect(screen.queryByRole('button', { name: /Switch branch/ })).not.toBeInTheDocument();
});

it('Quick Find saves a venue its own way, then into the chosen collection', async () => {
  api.copyVenueToLibrary.mockClear();
  api.fetchCollections.mockResolvedValue([{ id: 'c1', name: 'Sydney cafés' }]);
  const saveVenue = vi.fn().mockResolvedValue({ venue: { ...someoneElses, id: 'linked' }, existed: false });
  const onCopied = vi.fn();
  render(<VenueDetails venue={someoneElses} owned={false} saveVenue={saveVenue} onCopied={onCopied} onClose={vi.fn()} onPlan={vi.fn()} onSaved={vi.fn()} />);
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await userEvent.click(await screen.findByRole('radio', { name: 'Sydney cafés' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save venue' }));
  await waitFor(() => expect(onCopied).toHaveBeenCalledWith(expect.objectContaining({ id: 'linked' })));
  expect(api.addVenueToCollection).toHaveBeenCalledWith('c1', 'linked');
  expect(api.copyVenueToLibrary).not.toHaveBeenCalled();
});

it('makes the link only when Share is tapped, and names who took the photo', async () => {
  share.mockReset(); share.mockResolvedValue('copied');
  const shareLink = vi.fn().mockResolvedValue('https://staging.example.test/place/shared-1');
  render(<VenueDetails venue={someoneElses} owned={false} shareLink={shareLink} photoCredit={{ name: 'Sam Lee', uri: 'https://maps.google.com/maps/contrib/1' }}
    onClose={vi.fn()} onPlan={vi.fn()} onSaved={vi.fn()} />);
  expect(screen.getByRole('link', { name: 'Sam Lee' })).toHaveAttribute('href', 'https://maps.google.com/maps/contrib/1');
  expect(shareLink).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Share' }));
  await waitFor(() => expect(share).toHaveBeenCalledWith('Hercules Cafe', '', 'https://staging.example.test/place/shared-1'));
});

it('shows Visited at once and takes it back when it could not be saved (29 Dec)', async () => {
  const venue = { id: 'v', name: 'Fixture café', address: '1 Test St', type: 'food', tags: [], visited: false } as unknown as SavedVenue;
  let fail: (e: Error) => void = () => {};
  update.mockReset().mockReturnValue(new Promise((_, no) => { fail = no; }));
  render(<VenueDetails venue={venue} owned onClose={vi.fn()} onPlan={vi.fn()} onSaved={vi.fn()} />);
  await userEvent.click(screen.getByRole('button', { name: 'Mark visited' }));
  const now = screen.getByRole('button', { name: 'Visited' });
  await userEvent.click(now);
  expect(update).toHaveBeenCalledTimes(1);
  fail(new Error('offline'));
  expect(await screen.findByRole('button', { name: 'Mark visited' })).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('alert')).toHaveTextContent('could not be saved');
});

it('has its own way to Google Maps, apart from Directions (founder, 30 Dec: "still didnt show me what i wanted to see")', () => {
  render(<VenueDetails venue={someoneElses} owned={false} onClose={vi.fn()} onPlan={vi.fn()} onSaved={vi.fn()} />);
  const maps = new URL(screen.getByRole('link', { name: /See it on Google Maps/ }).getAttribute('href')!);
  expect(maps.pathname).toBe('/maps/search/');
  expect(maps.searchParams.get('query')).toBe('Hercules Cafe, 1 Test St, Ashfield NSW 2131');
  expect(screen.getByRole('link', { name: 'Directions' }).getAttribute('href')).toContain('/maps/dir/');
});
