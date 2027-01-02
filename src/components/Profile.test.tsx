import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ page: null as unknown, met: [] as unknown[], saved: [] as Record<string, unknown>[], fail: false }));
const api = vi.hoisted(() => Object.fromEntries(['fetchFriends', 'fetchSavedVenues', 'insertSavedVenue', 'fetchCollections', 'shareCollectionWithFriends', 'searchUsers', 'sendFriendRequest', 'acceptFriendRequest', 'declineFriendRequest', 'removeFriend',
  'fetchPostComments', 'addPostComment', 'deletePostComment', 'editPostComment', 'reportPostComment', 'fetchActivitySharing', 'upsertProfile', 'checkUsernameAvailable', 'fetchInvitedUserIdsForPlan', 'inviteUserToPlan'].map((n) => [n, vi.fn()])));
vi.mock('../lib/supabase', () => ({ COMMENT_MAX: 300, ...api, supabase: {
  rpc: async (name: string) => db.fail ? { data: null, error: new Error('no such function') } : { data: name === 'friend_page' ? db.page : db.met, error: null },
  from: () => ({ upsert: async (row: Record<string, unknown>) => { db.saved.push(row); return { error: null }; } }) } }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: 'me', user_metadata: {} } }, displayName: 'Robin', username: 'robin', refreshProfile: async () => {} }) }));
vi.mock('./VenueDetails', () => ({ VenueDetails: ({ venue }: { venue: { name: string } }) => <p>Opened {venue.name}</p> }));
import { resetCacheForTests } from '../lib/cache';
import { PeopleContext } from '../lib/people';
import { planWith, takePlanWith } from '../lib/planWith';
import { friendLink } from '../lib/profilePage';
import { AddFriendPage } from '../pages/AddFriend';
import { FriendsStrip } from './FriendsStrip';
import { RequestRow } from './HomeTiles';
import { InviteFriendsModal } from './InviteFriendsModal';
import { PostComments } from './PostComments';
import { YouHead } from './YouHead';
import { useFriends } from '../lib/useFriends';
import { useState } from 'react';

const friend = (over = {}) => ({ friendship_id: 'f1', user_id: 'mia', display_name: 'Mia Chen', username: 'mia', status: 'accepted', direction: 'incoming', created_at: '2026-01-01', ...over });
const place = (id: string, name: string, over = {}) => ({ id, name, address: `${id} King St, Newtown NSW 2042`, type: 'food', lat: null, lon: null, tags: [], photo_url: null, ...over });
const people = { onPlanWith: vi.fn(), onPlanPlace: vi.fn(), onAlbum: vi.fn() };
function Strip() { const list = useFriends(), [open, setOpen] = useState(false); return <FriendsStrip list={list} open={open} onOpen={setOpen} />; }
const openFriends = async () => { render(<PeopleContext.Provider value={people}><Strip /></PeopleContext.Provider>); await userEvent.click(screen.getByRole('button', { name: 'Add friends' })); return screen.findByRole('dialog', { name: 'Friends' }); };

beforeEach(() => {
  resetCacheForTests(); localStorage.clear(); sessionStorage.clear(); vi.clearAllMocks();
  Object.assign(db, { page: { bio: '', top: [] }, met: [], saved: [], fail: false });
  for (const f of Object.values(api)) f.mockResolvedValue(undefined);
  api.fetchFriends.mockResolvedValue([friend()]); api.fetchSavedVenues.mockResolvedValue([]); api.fetchCollections.mockResolvedValue([]); api.searchUsers.mockResolvedValue([]); api.fetchActivitySharing.mockResolvedValue(true);
});

it('picks my top 3 in the order I tap them, and never one I hid from friends', async () => {
  api.fetchSavedVenues.mockResolvedValue([place('1', 'Ramen'), place('2', 'Beach'), place('3', 'Cafe'), place('4', 'Bar'), place('5', 'Secret', { activity_hidden: true })]);
  render(<YouHead side="albums" onSide={vi.fn()} />);
  await userEvent.click(await screen.findByRole('button', { name: /Pick three places/ }));
  const page = await screen.findByRole('dialog', { name: 'My top 3' });
  await userEvent.click(await within(page).findByRole('button', { name: /Beach/ })); await userEvent.click(within(page).getByRole('button', { name: /Ramen/ })); await userEvent.click(within(page).getByRole('button', { name: /Cafe/ }));
  expect(within(page).getByRole('button', { name: /Bar/ })).toBeDisabled(); expect(within(page).queryByText('Secret')).toBeNull();
  await userEvent.click(within(page).getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(db.saved).toEqual([{ user_id: 'me', top_places: ['2', '1', '3'] }]));
});

it('a place in my top 3 opens', async () => {
  db.page = { bio: 'Ramen first', top: [place('1', 'Ramen')] }; api.fetchSavedVenues.mockResolvedValue([place('1', 'Ramen')]);
  render(<YouHead side="albums" onSide={vi.fn()} />);
  await userEvent.click(await screen.findByRole('button', { name: '1. Ramen' }));
  expect(await screen.findByText('Opened Ramen')).toBeInTheDocument(); expect(screen.getByRole('button', { name: 'Edit profile. About you: Ramen first' })).toBeInTheDocument();
});

it('saves the line about me, and leaves the top 3 alone', async () => {
  render(<YouHead side="albums" onSide={vi.fn()} />);
  await userEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  await userEvent.type(await screen.findByLabelText('About you'), ' Beaches ');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(db.saved).toEqual([{ user_id: 'me', bio: 'Beaches' }]));
});

it('works on a database that has no profiles yet', async () => {
  db.fail = true;
  render(<YouHead side="albums" onSide={vi.fn()} />);
  expect(await screen.findByRole('button', { name: '1 friend' })).toBeInTheDocument(); expect(screen.queryByText('My top 3')).toBeNull();
});

it('suggests people from my plans, but not who I know or said no to', async () => {
  api.fetchFriends.mockResolvedValue([friend(), friend({ friendship_id: 'f2', user_id: 'no', display_name: 'Nope', status: 'declined' })]);
  db.met = [{ user_id: 'mia', display_name: 'Mia Chen', plans: ['Swim'] }, { user_id: 'no', display_name: 'Nope', plans: ['Swim'] }, { user_id: 'priya', display_name: 'Priya', plans: ['Swim', 'Picnic'] }];
  const page = await openFriends(), met = await within(page).findByRole('region', { name: 'From your plans' });
  expect(met).toHaveTextContent('PriyaSwim, Picnic'); expect(met).not.toHaveTextContent('Nope'); expect(within(page).getByRole('region', { name: '1 friend' })).toHaveTextContent('Mia ChenSwim');
  await userEvent.click(within(met).getByRole('button', { name: 'Add Priya' }));
  expect(api.sendFriendRequest).toHaveBeenCalledWith('priya');
});

it('says so when a request cannot be sent again', async () => {
  db.met = [{ user_id: 'priya', display_name: 'Priya', plans: ['Swim'] }]; api.sendFriendRequest.mockRejectedValue({ code: '23505' });
  const page = await openFriends();
  await userEvent.click(await within(page).findByRole('button', { name: 'Add Priya' }));
  expect(await within(page).findByRole('alert')).toHaveTextContent('Ask them to add you instead');
});

it("a friend's page plans with them, and saves from their top 3 once, without a link", async () => {
  db.page = { bio: 'Will swim', top: [place('9', 'Cove'), place('8', 'Bakery')] }; api.fetchSavedVenues.mockResolvedValue([{ ...place('x', 'Bakery'), address: place('8', '').address }]);
  await openFriends();
  await userEvent.click(await screen.findByRole('button', { name: /^Mia Chen/ }));
  const page = await screen.findByRole('dialog', { name: 'Mia Chen' });
  expect(await within(page).findByText('Will swim')).toBeInTheDocument(); expect(await within(page).findByRole('button', { name: '2. Bakery, in your places' })).toBeInTheDocument();
  await userEvent.click(within(page).getByRole('button', { name: '1. Save Cove to your places' }));
  expect(await within(page).findByRole('button', { name: '1. Cove, in your places' })).toBeInTheDocument();
  expect(api.insertSavedVenue).toHaveBeenCalledOnce(); expect(api.insertSavedVenue).toHaveBeenCalledWith(expect.objectContaining({ name: 'Cove', link: null }));
  await userEvent.click(within(page).getByRole('button', { name: 'Plan something' })); expect(people.onPlanWith).toHaveBeenCalledWith('mia');
});

it('shares one of my own collections with a friend', async () => {
  api.fetchCollections.mockResolvedValue([{ id: 'c1', name: 'Date night', user_id: 'me' }, { id: 'c2', name: 'Theirs', user_id: 'mia' }]); api.shareCollectionWithFriends.mockResolvedValue(1);
  await openFriends(); await userEvent.click(await screen.findByRole('button', { name: /^Mia Chen/ })); await userEvent.click(await screen.findByRole('button', { name: 'Share collection' }));
  const box = await screen.findByRole('dialog', { name: 'Share a collection' });
  await userEvent.click(await within(box).findByRole('button', { name: 'Date night' })); expect(within(box).queryByText('Theirs')).toBeNull();
  expect(api.shareCollectionWithFriends).toHaveBeenCalledWith('c1', ['mia']); expect(await screen.findByText('Mia can see Date night now')).toBeInTheDocument();
});

it('somebody who is not a friend shows nothing but their name', async () => {
  api.fetchFriends.mockResolvedValue([friend({ status: 'pending' })]); db.page = { bio: 'Private', top: [] };
  await openFriends(); await userEvent.click(await screen.findByRole('button', { name: /^Mia Chen/ }));
  const page = await screen.findByRole('dialog', { name: 'Mia Chen' });
  expect(page).not.toHaveTextContent('Private'); expect(within(page).queryByRole('button', { name: 'Plan something' })).toBeNull();
  await userEvent.click(within(page).getByRole('button', { name: 'Accept' })); expect(api.acceptFriendRequest).toHaveBeenCalledWith('f1');
});

it('a friend link sends a request, and never adds by itself', async () => {
  api.fetchFriends.mockResolvedValue([]); api.searchUsers.mockResolvedValue([{ id: 'sam2', display_name: 'Sam Two', username: 'samtwo' }, { id: 'sam', display_name: 'Sam Lee', username: 'sam' }]);
  render(<AddFriendPage username="Sam" onBack={vi.fn()} onFriends={vi.fn()} />);
  const add = await screen.findByRole('button', { name: 'Add Sam' }); expect(api.sendFriendRequest).not.toHaveBeenCalled();
  await userEvent.click(add); expect(api.sendFriendRequest).toHaveBeenCalledWith('sam');
});

it('my friend link ends with my username', () => { expect(friendLink('robin')).toMatch(/\/u\/robin$/); });

it('Home answers a friend request, or leaves it for later', async () => {
  api.fetchFriends.mockResolvedValue([friend({ status: 'pending' }), friend({ friendship_id: 'f2', user_id: 'jo', display_name: 'Jo', status: 'pending' })]);
  render(<RequestRow tick={0} onAnswered={vi.fn()} />);
  expect(await screen.findByText('Mia Chen wants to be friends')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Not now' })); expect(api.declineFriendRequest).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Accept' })); expect(api.acceptFriendRequest).toHaveBeenCalledWith('f2');
});

it('a tap on any comment of my own album can delete it, and asks first', async () => {
  api.fetchPostComments.mockResolvedValue([{ id: 'c1', user_id: 'mia', display_name: 'Mia Chen', body: 'Best day', created_at: '2026-12-21T00:00:00Z', is_own: false, can_delete: true }]);
  render(<PostComments postId="p" seenBy="Your friends can see these." onCount={vi.fn()} />);
  await userEvent.click(await screen.findByText('Best day')); expect(screen.getByText(/Tap any comment to delete it/)).toBeInTheDocument();
  await userEvent.click(await screen.findByRole('button', { name: 'Delete comment' })); expect(api.deletePostComment).not.toHaveBeenCalled();
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'Delete this comment?' })).getByRole('button', { name: 'Delete comment' })); expect(api.deletePostComment).toHaveBeenCalledWith('c1');
});

it("somebody else's album offers no deleting of others' comments", async () => {
  api.fetchPostComments.mockResolvedValue([{ id: 'c1', user_id: 'mia', display_name: 'Mia Chen', body: 'Best day', created_at: '2026-12-21T00:00:00Z', is_own: false, can_delete: false }]);
  render(<PostComments postId="p" seenBy="Friends can see these." onCount={vi.fn()} />);
  await userEvent.click(await screen.findByText('Best day')); expect(await screen.findByRole('button', { name: 'Report comment' })).toBeInTheDocument(); expect(screen.queryByRole('button', { name: 'Delete comment' })).toBeNull();
  expect(screen.queryByText(/Tap any comment/)).toBeNull();
});

it('a plan started with a friend has them ticked, once', async () => {
  planWith('mia'); api.fetchInvitedUserIdsForPlan.mockResolvedValue(new Set());
  render(<InviteFriendsModal open justMade planId="p" onClose={vi.fn()} />);
  expect(await screen.findByRole('checkbox', { name: /Mia Chen/ })).toBeChecked(); expect(takePlanWith()).toBeNull();
});
