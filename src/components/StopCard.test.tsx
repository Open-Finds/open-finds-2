import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const mocks = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock('../lib/supabase', () => ({ updateStop: mocks.update }));
vi.mock('./CheckItOut', () => ({ CheckItOut: () => null }));
import { StopCard } from './StopCard';
import type { Stop } from '../lib/supabase';

const stop = { id: 's1', plan_id: 'p1', name: 'Pho Vien', address: '283 Liverpool Rd, Ashfield NSW 2131', time: '19:00:00', vibe_link: null, sort_order: 0, venue_partner_id: null } as unknown as Stop;

it('the pencil opens a window that changes only the time (founder, 7 and 17 Dec)', async () => {
  mocks.update.mockResolvedValue({ ...stop, time: '18:00:00' });
  const saved = vi.fn(); const user = userEvent.setup();
  render(<StopCard stop={stop} index={0} onSaved={saved} />);
  await user.click(screen.getByRole('button', { name: /^More for/ }));
  expect(screen.getByRole('dialog', { name: 'Pho Vien' })).toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  expect(screen.getByLabelText(/^Time/)).toHaveValue('19:00');
  fireEvent.change(screen.getByLabelText(/^Time/), { target: { value: '18:00' } });
  await user.click(screen.getByRole('button', { name: /Save/ }));
  await waitFor(() => expect(saved).toHaveBeenCalled());
  expect(mocks.update).toHaveBeenCalledWith('s1', { time: '18:00', time_set: true });
});

it('removes a stop after asking once', async () => {
  const remove = vi.fn().mockResolvedValue(undefined); const user = userEvent.setup();
  render(<StopCard stop={stop} index={0} onSaved={vi.fn()} onRemove={remove} />);
  await user.click(screen.getByRole('button', { name: /^More for/ }));
  await user.click(screen.getByRole('button', { name: /Remove stop/ }));
  expect(remove).not.toHaveBeenCalled();
  expect(screen.getByText('Remove Pho Vien from this plan?')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /^Remove$/ }));
  expect(remove).toHaveBeenCalledOnce();
});

it('shows the venue photo with the stop number, like the planner rows (founder, 8 Dec)', () => {
  const { container, rerender } = render(<StopCard stop={{ ...stop, photo_url: 'https://lh3.googleusercontent.com/x' }} index={1} onSaved={vi.fn()} canEdit={false} />);
  expect(container.querySelector('img')).toHaveAttribute('src', 'https://lh3.googleusercontent.com/x');
  expect(screen.getByText('2')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^More for/ })).not.toBeInTheDocument();
  rerender(<StopCard stop={stop} index={1} onSaved={vi.fn()} />);
  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByRole('button', { name: /^More for/ })).toBeInTheDocument();
});

it('a stop nobody gave a time shows none, opens blank, and a time can be cleared again (founder, 17 Dec)', async () => {
  mocks.update.mockReset().mockResolvedValue(stop); const user = userEvent.setup();
  const { rerender } = render(<StopCard stop={stop} index={0} onSaved={vi.fn()} untimed />);
  expect(screen.queryByText('7:00 PM')).toBeNull();
  await user.click(screen.getByRole('button', { name: /^More for/ }));
  expect(screen.getByLabelText(/^Time/)).toHaveValue('');
  await user.click(screen.getByRole('button', { name: /Save/ }));
  expect(mocks.update).not.toHaveBeenCalled();
  rerender(<StopCard stop={stop} index={0} onSaved={vi.fn()} />);
  expect(screen.getByText('7:00 PM')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /^More for/ }));
  await user.click(screen.getByRole('button', { name: 'Clear the time' }));
  await user.click(screen.getByRole('button', { name: /Save/ }));
  await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('s1', { time_set: false }));
});
