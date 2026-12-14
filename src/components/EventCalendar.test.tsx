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
