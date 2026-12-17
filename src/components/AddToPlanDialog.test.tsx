import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const api = vi.hoisted(() => ({ plans: vi.fn(), many: vi.fn(), stops: vi.fn(), add: vi.fn(), del: vi.fn() }));
vi.mock('../lib/supabase', () => ({ fetchAllPlans: api.plans, fetchStopsForPlans: api.many, fetchStops: api.stops, addPlanStops: api.add, deleteStop: api.del,
  sortStopsForNight: <T,>(rows: T[]) => rows }));
import { AddToPlanDialog } from './AddToPlanDialog';
import { NO_DATE } from '../lib/noDate';

const plan = (id: string, title: string, date: string, more = {}) => ({ id, title, date, canceled: false, trip_id: null, end_date: null, end_time: null, start_time: '18:00:00', ...more });
const stop = (id: string, name: string, more = {}) => ({ id, name, address: `${name} St`, time: '18:00', sort_order: 0, day: 1, ...more });
const full = Array.from({ length: 6 }, (_, i) => stop(`f${i}`, `Place ${i}`, { sort_order: i }));
const pho = { name: 'City Pho', address: '1 King St', link: 'https://example.test/r' };
const setup = (venues = [pho]) => {
  const on = { onClose: vi.fn(), onNewPlan: vi.fn(), onAdded: vi.fn() };
  render(<AddToPlanDialog venues={venues} {...on} />);
  return on;
};
let stored: Record<string, ReturnType<typeof stop>[]>;
beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  stored = { fri: [stop('s1', 'Bar', { sort_order: 4 })], busy: full, trip: [stop('t1', 'Temple', { day: 2 })], open: [] };
  api.plans.mockResolvedValue([
    plan('open', 'Someday', NO_DATE), plan('trip', 'Japan', '2099-03-01', { end_date: '2099-03-03', end_time: '23:59:00' }), plan('old', 'Last year', '2020-01-01'),
    plan('fri', 'Friday out', '2099-01-02', { end_date: '2099-01-03', end_time: '01:00:00' }), plan('busy', 'Full night', '2099-01-05')]);
  api.many.mockImplementation(async () => new Map(Object.entries(stored)));
  api.stops.mockImplementation(async (id: string) => stored[id]);
  api.add.mockResolvedValue(undefined);
});

it('lists upcoming plans soonest first, and adds the venue as a blank last stop', async () => {
  const on = setup(); const user = userEvent.setup();
  const rows = within(await screen.findByRole('list')).getAllByRole('button').map((b) => b.textContent);
  expect(rows.map((t) => t?.match(/Friday out|Full night|Japan|Someday|Last year/)?.[0])).toEqual(['Friday out', 'Full night', 'Japan', 'Someday']);
  // Ending at 1 am the next morning is still one day.
  expect(rows[0]).not.toContain('days');
  await user.click(screen.getByRole('button', { name: /Friday out/ }));
  await screen.findByText('City Pho added to Friday out.');
  expect(api.add).toHaveBeenCalledWith('fri', [{ name: 'City Pho', address: '1 King St', vibe_link: 'https://example.test/r', time: '18:00', time_set: false, day: 1, sort_order: 5 }]);
  expect(on.onAdded).toHaveBeenCalledOnce();
  await user.click(screen.getByRole('button', { name: /View plan/ }));
  expect(window.location.hash).toBe('#/plan/fri/dashboard');
});

it('asks which day of a longer plan', async () => {
  setup(); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /Japan/ }));
  expect(api.add).not.toHaveBeenCalled();
  const days = within(screen.getByRole('group', { name: 'Which day of Japan' })).getAllByRole('button');
  expect(days).toHaveLength(3);
  expect(days[1]).toHaveTextContent('Day 2 · Mon 2 Mar 1/6');
  await user.click(days[2]);
  expect(await screen.findByText('City Pho added to Japan, day 3.')).toBeInTheDocument();
  expect(api.add.mock.calls[0][1][0]).toMatchObject({ day: 3 });
});

it('says so when a plan is full, already has the venue, or only some would fit, and adds nothing', async () => {
  setup([pho, { name: 'Bar', address: 'Bar St', link: '' }, ...Array.from({ length: 4 }, (_, i) => ({ name: `New ${i}`, address: `${i}`, link: '' }))]);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /Full night/ }));
  expect(screen.getByRole('alert')).toHaveTextContent('Full: six stops');
  stored.fri = [...stored.fri, stop('s2', 'Cafe')];
  await user.click(screen.getByRole('button', { name: /Friday out/ }));
  // Someone else added a stop meanwhile: five new ones no longer fit.
  expect(await screen.findByText('Only room for 4 more. Choose fewer venues.')).toBeInTheDocument();
  expect(api.add).not.toHaveBeenCalled();
});

it('explains a lost connection without adding twice, and a database refusal', async () => {
  api.add.mockRejectedValueOnce(new Error('Failed to fetch')).mockRejectedValueOnce({ message: 'A plan can have up to 6 stops a day' });
  setup(); const user = userEvent.setup();
  const friday = await screen.findByRole('button', { name: /Friday out/ });
  await user.click(friday);
  expect(await screen.findByText(/Could not add to this plan. Check your connection/)).toBeInTheDocument();
  await user.click(friday);
  expect(await screen.findByText(/Full: six stops/)).toBeInTheDocument();
});

it('a place to be confirmed gives way to a real one', async () => {
  stored.open = [stop('tbc', 'Place to be confirmed')];
  setup(); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /Someday/ }));
  await waitFor(() => expect(api.del).toHaveBeenCalledWith('tbc'));
});

it('goes straight to a new plan when there is none to add to, and offers one when plans cannot load', async () => {
  api.plans.mockResolvedValueOnce([]);
  const first = setup();
  await waitFor(() => expect(first.onNewPlan).toHaveBeenCalledOnce());
  api.plans.mockRejectedValueOnce(new Error('offline'));
  const second = setup();
  await screen.findByRole('button', { name: /Try again|Retry/ });
  await userEvent.click(screen.getAllByRole('button', { name: 'New plan' }).pop()!);
  expect(second.onNewPlan).toHaveBeenCalledOnce();
});
