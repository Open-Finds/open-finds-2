import { expect, it } from 'vitest';
import { endFields, isDate, endDayNote } from './eventTiming';
it('keeps an omitted end blank and requires an explicit next-day choice', () => {
  const d = { date: '2026-12-31', startTime: '22:00', endTime: '', endNextDay: false };
  expect(endFields(d)).toEqual({});
  expect(() => endFields({ ...d, endTime: '02:00' })).toThrow('next day');
  expect(endFields({ ...d, endTime: '02:00', endNextDay: true })).toEqual({ end_time: '02:00', end_date: '2027-01-01' });
});
it('rejects impossible calendar dates and invalid times', () => {
  expect(isDate('2026-02-30')).toBe(false);
  expect(() => endFields({ date: '2026-10-28', startTime: '25:00', endTime: '26:00', endNextDay: false })).toThrow();
});

it('a finish date ends the event that day, and must come after the start (founder, 8 Dec)', () => {
  const base = { date: '2026-12-11', startTime: '18:00', endNextDay: false };
  expect(endFields({ ...base, endTime: '11:00', endDate: '2026-12-13' })).toEqual({ end_time: '11:00', end_date: '2026-12-13' });
  expect(() => endFields({ ...base, endTime: '', endDate: '2026-12-13' })).toThrow('Add a finish time');
  expect(() => endFields({ ...base, endTime: '11:00', endDate: '2026-12-10' })).toThrow('on or after the start date');
  expect(() => endFields({ ...base, endTime: '17:00', endDate: '2026-12-11' })).toThrow('after the start time');
});

it('shows next day, or the finish date for longer events', () => {
  expect(endDayNote('2026-12-11', '2026-12-11')).toBe('');
  expect(endDayNote('2026-12-11', '2026-12-12')).toBe(' (next day)');
  expect(endDayNote('2026-12-11', '2026-12-13')).toBe(' (Sun 13 Dec)');
});
