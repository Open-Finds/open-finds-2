import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { detailsProblem, endsNextDay, settleDetails } from './planDetails';

const d = (patch: Partial<Parameters<typeof settleDetails>[0]>) => ({ name: '', date: '2026-12-11', endDate: '', startTime: '', endTime: '', ...patch });

// A fixed day, so the dates below never turn into "Today".
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T12:00:00') }); });
afterEach(() => { vi.useRealTimers(); });

it('never blocks the pop-up for blanks or odd combinations (founder, 8 Dec)', () => {
  for (const x of [d({}), d({ endDate: '2026-12-11' }), d({ endDate: '2026-12-10' }), d({ endDate: '2026-12-13' }),
    d({ startTime: '18:00', endDate: '2026-12-11', endTime: '17:00' }), d({ endTime: '01:00' }), d({ date: '', endDate: '2026-12-11' })]) {
    expect(detailsProblem(x)).toBe('');
  }
});

it('drops a finish date on or before the start, and a later one with no time runs to the end of that day', () => {
  expect(settleDetails(d({ endDate: '2026-12-11' }))).toMatchObject({ endDate: '', startTime: '00:00', endTime: '23:59' });
  expect(settleDetails(d({ endDate: '2026-12-13' }))).toMatchObject({ endDate: '2026-12-13', endTime: '23:59' });
  expect(endsNextDay(settleDetails(d({ startTime: '18:00', endDate: '2026-12-11', endTime: '17:00' })))).toBe(true);
});

it('sums up the folded Date and time row', async () => {
  const { whenSummary } = await import('./planDetails');
  const { localDate } = await import('./planner');
  expect(whenSummary(d({ date: '' }))).toBe('Today, all day');
  expect(whenSummary(d({ date: '2099-12-31' }))).toBe('Date to be decided');
  expect(whenSummary(d({ endDate: '2026-12-13' }))).toBe('Fri 11 Dec – Sun 13 Dec, all day');
  expect(whenSummary(d({ date: localDate(), startTime: '18:30', endTime: '23:00' }))).toBe('Today, 6:30 pm – 11:00 pm');
  expect(whenSummary(d({ startTime: '18:00', endDate: '2026-12-13', endTime: '11:00' }))).toBe('Fri 11 Dec, 6:00 pm – Sun 13 Dec, 11:00 am');
});
