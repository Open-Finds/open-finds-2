import { expect, it, vi } from 'vitest';
vi.mock('./supabase', () => ({ supabase: {} }));
import { birthDateProblem, birthdayIn, nextBirthday, outingDays, turning } from './sharedCalendar';
import { codeFor } from './eventColors';

it('a birthday comes back every year, and 29 February is kept on the 28th', () => {
  expect(nextBirthday({ day: 28, month: 12 }, '2026-12-28')).toBe('2026-12-28');
  expect(nextBirthday({ day: 27, month: 12 }, '2026-12-28')).toBe('2027-12-27');
  expect(birthdayIn({ day: 29, month: 2 }, 2027)).toBe('2027-02-28');
  expect(birthdayIn({ day: 29, month: 2 }, 2028)).toBe('2028-02-29');
});

it('says an age only when the year is known', () => {
  expect(turning({ year: 1996 }, '2026-12-30')).toBe('turns 30');
  expect(turning({ year: null }, '2026-12-30')).toBe('');
  expect(turning({ year: 2026 }, '2026-12-30')).toBe('');
});

it('takes real days only', () => {
  const now = new Date(2026, 11, 28), ask = (day: number, month: number, year: number | null = null) => birthDateProblem({ day, month, year }, now);
  expect(ask(29, 2)).toBe('');
  expect(ask(29, 2, 1995)).not.toBe('');
  expect(ask(31, 4)).not.toBe('');
  expect(ask(0, 4)).not.toBe('');
  expect(ask(1, 1, 2030)).not.toBe('');
});

it('an album over several days is on each of them', () => {
  expect(outingDays({ day: '2026-12-30', dayEnd: '2027-01-01' })).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  expect(outingDays({ day: '2026-12-30' })).toEqual(['2026-12-30']);
});

it('one colour for every birthday, and a name for my own colour; an event’s own colour wins', () => {
  const labels = { colors: { birthday: 'green' as const }, names: { pink: 'Family' } };
  expect(codeFor('birthday', null, labels)).toEqual({ key: 'birthday', label: 'Birthdays', token: '--event-green' });
  expect(codeFor('host', 'pink', labels)).toEqual({ key: 'pink', label: 'Family', token: '--event-pink' });
});
