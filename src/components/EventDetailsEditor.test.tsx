import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { EventDetailsEditor } from './EventDetailsEditor';
import type { Plan, Stop } from '../lib/supabase';

const plan = { id: 'p1', title: 'Out', date: '2027-01-04', location: null, start_time: '19:00:00', end_time: null, end_date: null } as unknown as Plan;
const stop = (day: number) => ({ id: `s${day}`, time: '19:00:00', sort_order: day, day }) as unknown as Stop;
const show = (p: Plan, stops: Stop[]) => render(<EventDetailsEditor plan={p} stops={stops} onSaved={vi.fn()} onCancel={vi.fn()} />);

it('has no finish date, and says when the end time is the next morning (founder, 22 Dec)', () => {
  show(plan, [stop(1)]);
  expect(screen.queryByLabelText(/Finish date/)).toBeNull();
  expect(screen.queryByText('Finishes the next morning.')).toBeNull();
  fireEvent.change(screen.getByLabelText(/End time/), { target: { value: '01:00' } });
  expect(screen.getByText('Finishes the next morning.')).toBeInTheDocument();
});

it('a trip says how long it runs and its finish follows the start', () => {
  show({ ...plan, end_time: '23:59:00', end_date: '2027-01-06' } as Plan, [stop(1), stop(3)]);
  expect(screen.getByText(/^3 days, finishes Wed 6 Jan/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/^Date/), { target: { value: '2027-02-01' } });
  expect(screen.getByText(/^3 days, finishes Wed 3 Feb/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Make it one day' })).toBeNull();
});

it('extra days without stops can be taken off', () => {
  show({ ...plan, end_time: '23:00:00', end_date: '2027-01-06' } as Plan, [stop(1)]);
  fireEvent.click(screen.getByRole('button', { name: 'Make it one day' }));
  expect(screen.queryByText(/3 days/)).toBeNull();
});
