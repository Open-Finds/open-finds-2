import { expect, it } from 'vitest';
import { detailsProblem, endsNextDay, settleDetails } from './planDetails';

const d = (patch: Partial<Parameters<typeof settleDetails>[0]>) => ({ name: '', date: '2026-12-11', endDate: '', startTime: '', endTime: '', ...patch });

it('never blocks the pop-up for blanks or odd combinations (founder, 8 Dec)', () => {
  for (const x of [d({}), d({ endDate: '2026-12-11' }), d({ endDate: '2026-12-10' }), d({ endDate: '2026-12-13' }),
    d({ startTime: '18:00', endDate: '2026-12-11', endTime: '17:00' }), d({ endTime: '01:00' }), d({ date: '', endDate: '2026-12-11' })]) {
    expect(detailsProblem(x)).toBe('');
  }
});

it('drops a finish date on or before the start, and a later one with no time runs to the end of that day', () => {
  expect(settleDetails(d({ endDate: '2026-12-11' }))).toMatchObject({ endDate: '', endTime: '' });
  expect(settleDetails(d({ endDate: '2026-12-13' }))).toMatchObject({ endDate: '2026-12-13', endTime: '23:59' });
  expect(endsNextDay(settleDetails(d({ startTime: '18:00', endDate: '2026-12-11', endTime: '17:00' })))).toBe(true);
});
