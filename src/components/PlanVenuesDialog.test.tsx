import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
vi.mock('./QuickSharePanel', () => ({ QuickSharePanel: ({ venue }: { venue: { name: string } }) => <p>Sharing {venue.name}</p> }));
import { CreatePlanButton } from './PlanVenuesDialog';
import { VenueSavedDialog } from './VenueSavedDialog';
import type { SharedVenue } from '../lib/aiSave';

const venue = (n: number): SharedVenue => ({ name: `Place ${n}`, address: `${n} King St`, type: 'food', link: null });
const create = () => screen.getByRole('button', { name: /^Create Plan/ });

it('one venue goes straight to a plan, and none offers nothing', async () => {
  const plan = vi.fn();
  const { rerender } = render(<CreatePlanButton venues={[venue(1)]} onPlan={plan} />);
  await userEvent.click(create());
  expect(plan).toHaveBeenCalledWith(venue(1));
  rerender(<CreatePlanButton venues={[]} onPlan={plan} />);
  expect(screen.queryByRole('button')).toBeNull();
});

it('several venues: choose which go into the one new plan, all ticked to begin with (founder, 17 Dec)', async () => {
  const plan = vi.fn(); const user = userEvent.setup();
  render(<CreatePlanButton venues={[1, 2, 3].map(venue)} onPlan={plan} />);
  await user.click(create());
  expect(plan).not.toHaveBeenCalled();
  expect(screen.getAllByRole('checkbox').every((b) => (b as HTMLInputElement).checked)).toBe(true);
  await user.click(screen.getByRole('checkbox', { name: 'Place 2' }));
  await user.click(screen.getByRole('button', { name: 'Create Plan (2)' }));
  expect(plan).toHaveBeenCalledWith(venue(1), [venue(3)]);
});

it('only six can be ticked, and unticking one frees a place', async () => {
  const user = userEvent.setup();
  render(<CreatePlanButton venues={[1, 2, 3, 4, 5, 6, 7].map(venue)} onPlan={vi.fn()} />);
  await user.click(create());
  expect(screen.getByRole('checkbox', { name: 'Place 7' })).toBeDisabled();
  expect(screen.getByText(/up to six stops/)).toBeInTheDocument();
  await user.click(screen.getByRole('checkbox', { name: 'Place 1' }));
  await user.click(screen.getByRole('checkbox', { name: 'Place 7' }));
  expect(screen.getByRole('checkbox', { name: 'Place 1' })).toBeDisabled();
});

it('after saving in the app: Quick Share, Create Plan and Done, like quick save (founder, 17 Dec)', async () => {
  const on = { onClose: vi.fn(), onPlan: vi.fn() }; const user = userEvent.setup();
  render(<VenueSavedDialog venue={venue(1)} {...on} />);
  await user.click(create());
  expect(on.onPlan).toHaveBeenCalledWith(venue(1));
  await user.click(screen.getByRole('button', { name: 'Done' }));
  expect(on.onClose).toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Quick Share' }));
  expect(screen.getByText('Sharing Place 1')).toBeInTheDocument();
});
