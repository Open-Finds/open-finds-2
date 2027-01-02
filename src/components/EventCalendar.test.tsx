import { readFileSync } from 'node:fs';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EventCalendar } from './EventCalendar';
vi.mock('../lib/postPhotos', () => ({ postPhotoLinks: async (names: string[]) => names.map((n) => `https://x.example/${n}`) }));

const mark = (id: string, dates: string[], token = '--primary') => ({ id, dates, token });

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 10, 12)); });
afterEach(() => { vi.useRealTimers(); });
const days = () => screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed')).map((b) => b.textContent);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

it('shows the whole month first, keeps it open when a day is chosen, and folds to a week (founder, 12 Dec)', () => {
  const onSelect = vi.fn();
  const { rerender } = render(<EventCalendar marks={[mark('a', ['2026-12-12'])]} selected={null} onSelect={onSelect} />);
  expect(days()).toHaveLength(31);
  expect(screen.getAllByRole('button', { name: /1 event planned/ })).toHaveLength(1);
  click(/^25\/12\/2026/);
  expect(onSelect).toHaveBeenLastCalledWith('2026-12-25');
  rerender(<EventCalendar marks={[mark('a', ['2026-12-12'])]} selected="2026-12-25" onSelect={onSelect} />);
  expect(days()).toHaveLength(31);
  click(/December 2026/);
  expect(days()).toEqual(['21', '22', '23', '24', '25', '26', '27']);
});

it('moves a week at a time, names the month most of the week is in, and comes back with Today', () => {
  render(<EventCalendar marks={[]} selected={null} onSelect={vi.fn()} />);
  click(/December 2026/);
  expect(screen.queryByRole('button', { name: 'Back to today' })).toBeNull();
  for (let i = 0; i < 3; i++) click('Next week');
  expect(days()).toEqual(['28', '29', '30', '31', '1', '2', '3']);
  expect(screen.getByRole('button', { name: /December 2026/ })).toBeInTheDocument();
  click('Back to today');
  expect(days()[0]).toBe('7');
  click(/December 2026/); click('Next month');
  expect(screen.getByRole('button', { name: /January 2027/ })).toBeInTheDocument();
  click(/January 2027/);
  expect(days()).toContain('1');
});

it('a multi-day event has a thin line under its dates, joined across the week and broken at its ends (founder, 20 Dec)', () => {
  // Fri 18 to Tue 22 Dec 2026: over a weekend, so the row ends on Sunday and starts again on Monday.
  const trip = ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22'];
  render(<EventCalendar marks={[mark('t', trip, '--info')]} selected={null} onSelect={vi.fn()} />);
  const line = (day: number) => screen.getByRole('button', { name: new RegExp(`^${day}/12/2026`) }).parentElement!.querySelector('[data-trip-line]');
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
  render(<EventCalendar marks={[mark('a', a), mark('b', b), mark('c', c)]} selected={null} onSelect={vi.fn()} />);
  expect(screen.getByRole('button', { name: /^15\/12\/2026/ }).parentElement!.querySelectorAll('[data-trip-line]')).toHaveLength(2);
});

it('each event is a dot in its own colour, three at most, or two and how many more (founder, 23 and 28 Dec)', () => {
  const day = ['2026-12-24'];
  render(<EventCalendar marks={[mark('a', day), mark('b', day, '--ai'), mark('c', day, '--event-pink'), mark('d', day), mark('e', day)]} selected={null} onSelect={vi.fn()} />);
  const cell = screen.getByRole('button', { name: /^24\/12\/2026, 5 events planned/ });
  expect([...cell.querySelectorAll<HTMLElement>('.event-dot')].map((d) => d.getAttribute('style'))).toEqual(
    ['--primary', '--ai'].map((token) => expect.stringContaining(token)));
  expect(cell).toHaveTextContent('24+3');
});

it('only today and the chosen day stand out, not every day with an event (founder, 23 Dec)', () => {
  render(<EventCalendar marks={[mark('a', ['2026-12-12'])]} selected="2026-12-14" onSelect={vi.fn()} />);
  expect(screen.getByRole('button', { name: /^10\/12\/2026, today/ })).toHaveAttribute('data-today');
  expect(screen.getByRole('button', { name: /^12\/12\/2026/ })).not.toHaveAttribute('data-today');
  expect(screen.getAllByRole('button', { pressed: true }).map((b) => b.textContent)).toEqual(['14']);
});

it("a second multi-day event's line stays on its row when the first one ends (regression, 24 Dec)", () => {
  render(<EventCalendar marks={[mark('a', ['2026-12-14', '2026-12-15']), mark('b', ['2026-12-15', '2026-12-16'], '--ai')]} selected={null} onSelect={vi.fn()} />);
  const rowOfB = (date: string) => [...screen.getByRole('button', { name: new RegExp(`^${date}/12/2026`) }).parentElement!.querySelectorAll('[data-trip-line]')]
    .find((line) => line.getAttribute('style')?.includes('--ai'))?.getAttribute('data-trip-line');
  expect([rowOfB('15'), rowOfB('16')]).toEqual(['1', '1']);
});

it('a day that has been shows its photo in place of its dot (founder, 26 Dec)', async () => {
  render(<EventCalendar marks={[mark('a', ['2026-12-05']), mark('b', ['2026-12-06']), mark('c', ['2026-12-06'])]} pictures={new Map([['2026-12-05', { photo: 'me/1.jpg' }], ['2026-12-06', { url: 'https://y.example/2.jpg' }]])} selected={null} onSelect={vi.fn()} />);
  const day = screen.getByRole('button', { name: /^5\/12\/2026|^05\/12\/2026/ });
  await vi.waitFor(() => expect(day.querySelector('img')).toHaveAttribute('src', 'https://x.example/me/1.jpg'));
  expect(day.querySelector('.event-dot')).toBeNull();
  // Two on one day: the dots still say so.
  expect(screen.getByRole('button', { name: /^0?6\/12\/2026/ }).querySelectorAll('.event-dot')).toHaveLength(2);
});

it('birthdays are a cake, invitations without an answer a ring, and lines are never inside the square (founder, 28 Dec 2026)', () => {
  const day = ['2026-12-24'];
  render(<EventCalendar marks={[{ ...mark('b', ['2025-12-24', '2026-12-24'], '--event-pink'), birthday: true }, { ...mark('i', day, '--ai'), open: true }, mark('t', ['2026-12-23', '2026-12-24'], '--info')]} selected={null} onSelect={vi.fn()} />);
  const cell = screen.getByRole('button', { name: /^24\/12\/2026, 2 events planned, 1 birthday, part of a multi-day event/ });
  expect(cell.querySelector('.calendar-cake')).not.toBeNull();
  expect(cell.querySelector('.event-dot')).toHaveAttribute('data-open');
  expect(cell.querySelector('[data-trip-line]')).toBeNull();
  expect(cell.parentElement!.querySelectorAll('[data-trip-line]')).toHaveLength(1);
});

it('a trip adds nothing that could make its week taller: the date holds only its square and its lines (founder, 29 Dec 2026)', () => {
  render(<EventCalendar marks={[mark('b', ['2026-12-15', '2026-12-16'])]} selected={null} onSelect={vi.fn()} />);
  const inCell = (day: number) => [...screen.getByRole('button', { name: new RegExp(`^${day}/12/2026`) }).parentElement!.children].slice(1);
  expect(inCell(14)).toHaveLength(0);
  expect(inCell(15).map((el) => el.classList.contains('trip-line'))).toEqual([true]);
  const css = readFileSync('src/theme.css', 'utf8');
  expect(css).toMatch(/\.ux-calendar \.trip-line \{ position:absolute;/);
  expect(css).toMatch(/\.ux-calendar \.calendar-day \{ position:absolute; inset:0;/);
});

it('a plan not finished yet has a pencil on each of its days, never a line, and is not counted as planned', () => {
  render(<EventCalendar marks={[{ ...mark('d', ['2026-12-18', '2026-12-19']), draft: true }]} selected={null} onSelect={vi.fn()} />);
  const day = screen.getByRole('button', { name: '18/12/2026, 1 draft' });
  expect(day.querySelector('.calendar-draft')).not.toBeNull();
  expect(day.parentElement!.querySelector('[data-trip-line]')).toBeNull();
});

/** One finger, from the middle of the calendar or the handle. Returns whether the page may still scroll with it. */
const swipe = (x: number, y: number, on: Element = screen.getByRole('region', { name: 'Event calendar' })) => {
  const at = (dx: number, dy: number) => ({ clientX: 200 + dx, clientY: 300 + dy });
  fireEvent.touchStart(on, { touches: [at(0, 0)] });
  const free = fireEvent.touchMove(on, { touches: [at(x / 2, y / 2)], cancelable: true });
  fireEvent.touchMove(on, { touches: [at(x, y)], cancelable: true });
  fireEvent.touchEnd(on, { touches: [], changedTouches: [at(x, y)] });
  return free;
};
const scrolled = (y: number) => Object.defineProperty(window, 'scrollY', { value: y, configurable: true });

it('swiping sideways changes the month, and up and down folds and opens it (founder, 30 Dec 2026)', () => {
  const onSelect = vi.fn();
  render(<EventCalendar marks={[]} selected={null} onSelect={onSelect} />);
  expect(swipe(-120, 10)).toBe(false);
  expect(screen.getByRole('button', { name: /January 2027/ })).toBeInTheDocument();
  swipe(120, 10);
  expect(screen.getByRole('button', { name: /December 2026/ })).toBeInTheDocument();
  expect(onSelect).toHaveBeenLastCalledWith(null);
  swipe(30, 0);
  expect(screen.getByRole('button', { name: /December 2026/ })).toBeInTheDocument();
  // Down does nothing to a whole month, so it can still reload the page.
  expect(swipe(0, 100)).toBe(true);
  expect(swipe(5, -100)).toBe(false);
  expect(days()).toHaveLength(7);
  swipe(-120, 0);
  expect(days()[0]).toBe('14');
  expect(swipe(0, -100)).toBe(true);
  swipe(0, 100);
  expect(days()).toHaveLength(31);
});

it('once the page has scrolled, up and down belong to the page, but the handle still folds', () => {
  render(<EventCalendar marks={[]} selected={null} onSelect={vi.fn()} />);
  scrolled(200);
  try {
    expect(swipe(0, -100)).toBe(true);
    expect(days()).toHaveLength(31);
    swipe(0, -100, screen.getByRole('button', { name: 'Fold to one week' }));
    expect(days()).toHaveLength(7);
    click('Open the whole month');
    expect(days()).toHaveLength(31);
  } finally { scrolled(0); }
});

it('a week over two months opens to the month it was folded from', () => {
  vi.setSystemTime(new Date(2027, 0, 2, 12));
  render(<EventCalendar marks={[]} selected={null} onSelect={vi.fn()} />);
  click('Fold to one week');
  expect(days()[0]).toBe('28');
  expect(screen.getByRole('button', { name: /January 2027/ })).toBeInTheDocument();
  click('Open the whole month');
  expect(screen.getByRole('button', { name: /January 2027/ })).toBeInTheDocument();
  expect(days()).toHaveLength(31);
});
