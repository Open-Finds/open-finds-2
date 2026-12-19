import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EventCalendar } from './EventCalendar';

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 10, 12)); });
afterEach(() => { vi.useRealTimers(); });
const days = () => screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed')).map((b) => b.textContent);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

it('shows the whole month first, keeps it open when a day is chosen, and folds to a week (founder, 12 Dec)', () => {
  const onSelect = vi.fn();
  const { rerender } = render(<EventCalendar dates={['2026-12-12']} selected={null} onSelect={onSelect} />);
  expect(days()).toHaveLength(31);
  expect(screen.getAllByRole('button', { name: /events planned/ })).toHaveLength(1);
  click(/^25\/12\/2026/);
  expect(onSelect).toHaveBeenLastCalledWith('2026-12-25');
  rerender(<EventCalendar dates={['2026-12-12']} selected="2026-12-25" onSelect={onSelect} />);
  expect(days()).toHaveLength(31);
  click(/December 2026/);
  expect(days()).toEqual(['21', '22', '23', '24', '25', '26', '27']);
});

it('moves a week at a time, names the month most of the week is in, and comes back with Today', () => {
  render(<EventCalendar dates={[]} selected={null} onSelect={vi.fn()} />);
  click(/December 2026/);
  expect(screen.queryByRole('button', { name: 'Today' })).toBeNull();
  for (let i = 0; i < 3; i++) click('Next week');
  expect(days()).toEqual(['28', '29', '30', '31', '1', '2', '3']);
  expect(screen.getByRole('button', { name: /December 2026/ })).toBeInTheDocument();
  click('Today');
  expect(days()[0]).toBe('7');
  click(/December 2026/); click('Next month');
  expect(screen.getByRole('button', { name: /January 2027/ })).toBeInTheDocument();
  click(/January 2027/);
  expect(days()).toContain('1');
});

it('a multi-day event has a thin line under its dates, joined across the week and broken at its ends (founder, 20 Dec)', () => {
  // Fri 18 to Tue 22 Dec 2026: over a weekend, so the row ends on Sunday and starts again on Monday.
  const trip = ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22'];
  render(<EventCalendar dates={trip} spans={[trip]} selected={null} onSelect={vi.fn()} />);
  const line = (day: number) => screen.getByRole('button', { name: new RegExp(`^${day}/12/2026`) }).querySelector('[data-trip-line]');
  expect(line(17)).toBeNull();
  expect(line(18)).toHaveClass('trip-line-start');
  expect(line(18)).not.toHaveClass('trip-line-end');
  expect(line(19)!.className).toBe('trip-line');
  expect(line(20)).toHaveClass('trip-line-end');
  expect(line(21)).toHaveClass('trip-line-start');
  expect(line(22)).toHaveClass('trip-line-end');
  expect(screen.getAllByRole('button', { name: /part of a multi-day event/ })).toHaveLength(5);
  // The line stands in for the dot.
  expect(screen.getByRole('button', { name: /^19\/12\/2026/ }).querySelector('.event-dot')).toBeNull();
});

it('shows two lines at most on one day', () => {
  const a = ['2026-12-14', '2026-12-15'], b = ['2026-12-15', '2026-12-16'], c = ['2026-12-15', '2026-12-17'];
  render(<EventCalendar dates={[...a, ...b, ...c]} spans={[a, b, c]} selected={null} onSelect={vi.fn()} />);
  expect(screen.getByRole('button', { name: /^15\/12\/2026/ }).querySelectorAll('[data-trip-line]')).toHaveLength(2);
});
