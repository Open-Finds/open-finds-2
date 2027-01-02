import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const mocks = vi.hoisted(() => ({ insert: vi.fn(), change: vi.fn(), push: vi.fn(), guestName: vi.fn(), from: vi.fn() }));
const Removed = vi.hoisted(() => class GuestRemovedError extends Error {});
vi.mock('../lib/supabase', () => ({
  // Guests can't write to tables; any direct access is a bug (the M01 lesson).
  supabase: { from: (...a: unknown[]) => { mocks.from(...a); throw new Error('no direct table writes'); } },
  GuestRemovedError: Removed,
  insertRsvp: mocks.insert, changeRsvp: mocks.change, sendGuestRsvpPushNotification: mocks.push, setGuestName: mocks.guestName,
}));
vi.mock('./Confetti', () => ({ Confetti: () => null }));
vi.mock('./AddToCalendar', () => ({ AddToCalendar: () => <button type="button">Add to Calendar</button> }));
import { RsvpForm } from './RsvpForm';
import type { Plan, Rsvp } from '../lib/supabase';

const plan = { id: 'p1', title: 'Friday', canceled: false } as Plan;
beforeEach(() => {
  localStorage.clear();
  mocks.insert.mockReset().mockResolvedValue({ id: 'r1' });
  mocks.change.mockReset().mockResolvedValue({ id: 'r1' });
  mocks.push.mockReset().mockResolvedValue(undefined);
  mocks.guestName.mockReset(); mocks.from.mockReset();
});

it("a guest types their name and taps I'm in on the event page; the list reloads (founder, 7 Dec)", async () => {
  const answered = vi.fn(); const user = userEvent.setup();
  render(<RsvpForm plan={plan} onAnswered={answered} />);
  await user.click(screen.getByRole('button', { name: /I'm in/ }));
  expect(screen.getByRole('alert')).toHaveTextContent('Please enter your name.');
  await user.type(screen.getByLabelText('Your name'), 'Sam');
  await user.click(screen.getByRole('button', { name: /I'm in/ }));
  await waitFor(() => expect(answered).toHaveBeenCalled());
  expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ plan_id: 'p1', name: 'Sam', status: 'in', guest_key: expect.stringMatching(/^[0-9a-f]{48}$/) }));
  expect(mocks.from).not.toHaveBeenCalled();
  expect(screen.getByText("You're in, Sam!")).toBeInTheDocument();
  expect(mocks.guestName).toHaveBeenCalledWith('Sam');
});

it('a second phone shows what the account answered, and changes it instead of adding them twice (founder, 30 Dec 2026)', async () => {
  const user = userEvent.setup();
  render(<RsvpForm plan={plan} signedInName="Mel" account={{ id: 'acc', name: 'Mel', status: 'maybe' } as Rsvp} onAnswered={vi.fn()} />);
  expect(screen.getByText('You might come, Mel.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Change' }));
  await user.click(screen.getByRole('button', { name: /I'm in/ }));
  await waitFor(() => expect(mocks.change).toHaveBeenCalledWith('acc', expect.any(String), 'in', undefined));
  expect(mocks.insert).not.toHaveBeenCalled();
  expect(await screen.findByText("You're in, Mel!")).toBeInTheDocument();
});

it('changing your mind edits the same RSVP instead of adding a second one', async () => {
  const user = userEvent.setup();
  const { unmount } = render(<RsvpForm plan={plan} onAnswered={vi.fn()} />);
  await user.type(screen.getByLabelText('Your name'), 'Sam');
  await user.click(screen.getByRole('button', { name: /I'm in/ }));
  await screen.findByText("You're in, Sam!");
  unmount();
  // Later, on the same phone.
  render(<RsvpForm plan={plan} onAnswered={vi.fn()} />);
  await user.click(screen.getByRole('button', { name: 'Change' }));
  await user.click(screen.getByRole('button', { name: /Can't make it/ }));
  await user.type(screen.getByLabelText(/Tell the host why/), 'Sick');
  await user.click(screen.getByRole('button', { name: 'Send answer' }));
  await waitFor(() => expect(mocks.change).toHaveBeenCalled());
  const [id, key, status, reason] = mocks.change.mock.calls[0];
  expect([id, status, reason]).toEqual(['r1', 'declined', 'Sick']);
  expect(key).toBe(mocks.insert.mock.calls[0][0].guest_key);
  expect(mocks.insert).toHaveBeenCalledTimes(1);
  expect(screen.getByText("You can't make it, Sam.")).toBeInTheDocument();
});

it('signed-in guests answer with their account name', async () => {
  const user = userEvent.setup();
  render(<RsvpForm plan={plan} signedInName="Robert" onAnswered={vi.fn()} />);
  expect(screen.queryByLabelText('Your name')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /I'm in/ }));
  await waitFor(() => expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ name: 'Robert' })));
  expect(mocks.guestName).not.toHaveBeenCalled();
});

it('shows why an answer failed', async () => {
  mocks.insert.mockRejectedValue(new Error('This plan has been canceled'));
  const user = userEvent.setup();
  render(<RsvpForm plan={plan} signedInName="Robert" onAnswered={vi.fn()} />);
  await user.click(screen.getByRole('button', { name: /I'm in/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent('canceled');
});

it('nothing to answer on a canceled event', () => {
  const { container } = render(<RsvpForm plan={{ ...plan, canceled: true }} onAnswered={vi.fn()} />);
  expect(container).toBeEmptyDOMElement();
});

it('a guest the host removed is told so plainly, and the phone forgets their answer (founder phone test, 8 Dec)', async () => {
  localStorage.setItem('unsaved:my-rsvp:p1', JSON.stringify({ id: 'r1', key: 'k', name: 'Rob', status: 'declined' }));
  mocks.change.mockRejectedValue(new Removed('The host removed you from this event.'));
  const answered = vi.fn(); const user = userEvent.setup();
  render(<RsvpForm plan={plan} onAnswered={answered} />);
  await user.click(screen.getByRole('button', { name: 'Change' }));
  await user.click(screen.getByRole('button', { name: /I'm in/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent('The host removed you from this event');
  expect(screen.queryByRole('button', { name: /I'm in/ })).not.toBeInTheDocument();
  expect(localStorage.getItem('unsaved:my-rsvp:p1')).toBeNull();
  expect(answered).toHaveBeenCalled();
});

it('after the host moves the date, a guest who said yes is asked "Still in?" and confirms in one tap (20 Dec plan)', async () => {
  const user = userEvent.setup(); const answered = vi.fn();
  localStorage.setItem('unsaved:my-rsvp:p1', JSON.stringify({ id: 'r1', key: 'k', name: 'Sam', status: 'in' }));
  render(<RsvpForm plan={plan} onAnswered={answered} confirmIds={['r1']} />);
  expect(screen.getByRole('heading', { name: 'The plan changed. Still in, Sam?' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Yes, still in' }));
  await waitFor(() => expect(mocks.change).toHaveBeenCalledWith('r1', 'k', 'in', undefined));
  expect(answered).toHaveBeenCalled();
});

it('someone else needing to confirm does not ask this guest', () => {
  localStorage.setItem('unsaved:my-rsvp:p1', JSON.stringify({ id: 'r1', key: 'k', name: 'Sam', status: 'in' }));
  render(<RsvpForm plan={plan} onAnswered={vi.fn()} confirmIds={['r2']} />);
  expect(screen.getByText("You're in, Sam!")).toBeInTheDocument();
});

it('shows the answer at once, and goes back to the question if it could not be saved (29 Dec)', async () => {
  let fail: (e: Error) => void = () => {};
  mocks.insert.mockReturnValue(new Promise((_, no) => { fail = no; }));
  const answered = vi.fn();
  render(<RsvpForm plan={plan} signedInName="Sam" onAnswered={answered} />);
  await userEvent.click(screen.getByRole('button', { name: /I'm in/ }));
  expect(screen.getByText("You're in, Sam!")).toBeInTheDocument();
  // Nothing is claimed before it is true.
  expect(screen.getByText('Saving…')).toBeInTheDocument();
  expect(answered).not.toHaveBeenCalled();
  fail(new Error('No connection'));
  expect(await screen.findByRole('alert')).toHaveTextContent('No connection');
  expect(screen.getByRole('button', { name: /I'm in/ })).toBeEnabled();
});

it('says only what is true after a yes, and offers the calendar when there is a date (founder, 30 Dec 2026)', async () => {
  const user = userEvent.setup(), dated = { ...plan, date: '2027-01-02' } as Plan;
  const guest = render(<RsvpForm plan={dated} onAnswered={vi.fn()} />);
  await user.type(screen.getByLabelText('Your name'), 'Sam');
  await user.click(screen.getByRole('button', { name: /I'm in/ }));
  // A guest has no Plans page.
  expect(await screen.findByText("Add it to your calendar, so you don't forget.")).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add to Calendar' })).toBeInTheDocument();
  guest.unmount();
  render(<RsvpForm plan={{ ...plan, id: 'p2', date: '2099-12-31' } as Plan} signedInName="Robin" onAnswered={vi.fn()} />);
  await user.click(screen.getByRole('button', { name: /I'm in/ }));
  expect(await screen.findByText("We'll tell you when the date is set.")).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Add to Calendar' })).toBeNull();
});
