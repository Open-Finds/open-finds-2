import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const api = vi.hoisted(() => ({ fetchInvitedPlanIds: vi.fn(), fetchSavedPlanIds: vi.fn(), savePlan: vi.fn(), unsavePlan: vi.fn() }));
vi.mock('../lib/supabase', () => api);
import { SavePlanButton } from './SavePlanButton';
import { addLocalSavedPlan, readLocalSavedPlans, removeLocalSavedPlan } from '../lib/savedPlans';

beforeEach(() => {
  localStorage.clear();
  api.fetchInvitedPlanIds.mockReset().mockResolvedValue([]); api.fetchSavedPlanIds.mockReset().mockResolvedValue([]);
  api.savePlan.mockReset().mockResolvedValue(undefined); api.unsavePlan.mockReset().mockResolvedValue(undefined);
});

it('saves and removes a plan (founder, 10 Dec)', async () => {
  render(<SavePlanButton planId="p1" signedIn />); const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Save plan' }));
  expect(await screen.findByText('It’s in your Calendar.')).toBeInTheDocument();
  expect(api.savePlan).toHaveBeenCalledWith('p1');
  await user.click(screen.getByRole('button', { name: 'Plan saved' }));
  expect(await screen.findByRole('button', { name: 'Save plan' })).toBeInTheDocument();
});

it('signed out, says it is on this phone and offers sign in', async () => {
  render(<SavePlanButton planId="p1" signedIn={false} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Save plan' }));
  expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument();
});

it('does not claim it saved when it failed', async () => {
  api.savePlan.mockRejectedValue(new Error('full'));
  render(<SavePlanButton planId="p1" signedIn={false} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Save plan' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save');
  expect(screen.getByRole('button', { name: 'Save plan' })).toBeInTheDocument();
});

it('is hidden when an invite already puts the plan in the Calendar', async () => {
  api.fetchInvitedPlanIds.mockResolvedValue(['p1']);
  render(<SavePlanButton planId="p1" signedIn />);
  await waitFor(() => expect(api.fetchInvitedPlanIds).toHaveBeenCalled());
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('keeps plans on the phone once each', () => {
  addLocalSavedPlan('a'); addLocalSavedPlan('a'); addLocalSavedPlan('b');
  expect(readLocalSavedPlans()).toEqual(['a', 'b']);
  removeLocalSavedPlan('a');
  expect(readLocalSavedPlans()).toEqual(['b']);
});
