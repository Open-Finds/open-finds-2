import { expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const mocks = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock('../lib/supabase', () => ({ updateStop: mocks.update }));
vi.mock('./CheckItOut', () => ({ CheckItOut: () => null }));
import { StopCard } from './StopCard';
import type { Stop } from '../lib/supabase';

const stop = { id: 's1', plan_id: 'p1', name: 'Pho Vien', address: '283 Liverpool Rd, Ashfield NSW 2131', time: '19:00:00', vibe_link: null, sort_order: 0, venue_partner_id: null } as unknown as Stop;

it('editing a stop on the itinerary page changes only its time (founder, 7 Dec)', async () => {
  mocks.update.mockResolvedValue({ ...stop, time: '18:00:00' });
  const saved = vi.fn(); const user = userEvent.setup();
  render(<StopCard stop={stop} index={0} onSaved={saved} />);
  await user.click(screen.getByRole('button', { name: 'Edit stop' }));
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.getByText('Pho Vien')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /Save/ }));
  await waitFor(() => expect(saved).toHaveBeenCalled());
  expect(Object.keys(mocks.update.mock.calls[0][1])).toEqual(['time']);
});

it('removes a stop after asking once', async () => {
  const remove = vi.fn().mockResolvedValue(undefined); const user = userEvent.setup();
  render(<StopCard stop={stop} index={0} onSaved={vi.fn()} onRemove={remove} />);
  await user.click(screen.getByRole('button', { name: 'Edit stop' }));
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
  expect(screen.queryByRole('button', { name: 'Edit stop' })).not.toBeInTheDocument();
  rerender(<StopCard stop={stop} index={1} onSaved={vi.fn()} />);
  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByRole('button', { name: 'Edit stop' })).toBeInTheDocument();
});
