import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const api = vi.hoisted(() => ({ fetchPlanReminders: vi.fn(), savePlanReminders: vi.fn(), saveUsualReminders: vi.fn(), REMINDERS: [{ key: 'week', label: '1 week before' }, { key: 'day', label: 'Day before' }, { key: '2h', label: '2 hours before' }] }));
vi.mock('../lib/sharedCalendar', () => api);
import { PlanReminders } from './PlanReminders';

beforeEach(() => { api.fetchPlanReminders.mockReset().mockResolvedValue(['day', '2h']); api.savePlanReminders.mockReset().mockResolvedValue(undefined); });
const on = () => screen.getAllByRole('button', { pressed: true }).map((b) => b.textContent);

it('each person chooses their own, or none at all', async () => {
  const user = userEvent.setup();
  render(<PlanReminders planId="p1" timed />);
  await user.click(await screen.findByRole('button', { name: '1 week before' }));
  expect(on()).toEqual(['1 week before', 'Day before', '2 hours before']);
  await user.click(screen.getByRole('button', { name: "Don't remind me" }));
  expect(on()).toEqual(["Don't remind me"]);
  await waitFor(() => expect(api.savePlanReminders).toHaveBeenLastCalledWith('p1', []));
});

it('goes back to what was saved when saving fails', async () => {
  api.savePlanReminders.mockRejectedValue(new Error('offline'));
  render(<PlanReminders planId="p1" timed />);
  await userEvent.click(await screen.findByRole('button', { name: 'Day before' }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(on()).toEqual(['Day before', '2 hours before']);
});

it('stays away when the choice cannot be read', async () => {
  api.fetchPlanReminders.mockRejectedValue(new Error('no table'));
  const { container } = render(<PlanReminders planId="p1" timed />);
  await waitFor(() => expect(api.fetchPlanReminders).toHaveBeenCalled());
  expect(container).toBeEmptyDOMElement();
});
