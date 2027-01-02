import { expect, it } from 'vitest';
import { groupEvents, weekStart } from './eventGroups';
import { NO_DATE } from './noDate';

const on = (date: string) => ({ date });
const labels = (now: Date, ...dates: string[]) => groupEvents(dates.map(on), now).map((g) => [g.label, g.events.map((e) => e.date)]);

it('sorts events into Today, This week and Later (founder, 10 Dec)', () => {
  // Thursday 10 December 2026: the week ends on Sunday the 13th.
  expect(labels(new Date(2026, 11, 10, 21), '2026-12-10', '2026-12-13', '2026-12-14', '2027-01-02')).toEqual([
    ['Today', ['2026-12-10']], ['This week', ['2026-12-13']], ['Later', ['2026-12-14', '2027-01-02']]]);
});

it('on a Sunday, tomorrow is already Later, and empty groups are left out', () => {
  expect(labels(new Date(2026, 11, 13), '2026-12-14')).toEqual([['Later', ['2026-12-14']]]);
  expect(weekStart(new Date(2026, 11, 13)).getDate()).toBe(7);
});

it('events with no date yet come first, on their own (founder, 17 Dec)', () => {
  expect(labels(new Date(2026, 11, 10), '2026-12-10', '2027-01-02', NO_DATE)).toEqual([
    ['Date to be decided', [NO_DATE]], ['Today', ['2026-12-10']], ['Later', ['2027-01-02']]]);
});
