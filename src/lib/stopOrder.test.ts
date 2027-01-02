import { expect, it } from 'vitest';
import { sortStops, sortStopsForNight, type Plan, type Stop } from './supabase';
import { eventStart, isAllDay, isUntimed } from './allDay';
import { planToCalendarEvent } from './calendar';

const stop = (id: string, time: string, sort_order: number, more: Partial<Stop> = {}) => ({ id, name: id, address: '', time, sort_order, ...more }) as Stop;
const ids = (stops: Stop[]) => stops.map((s) => s.id);

it('a day with every time set is in time order, and one with a blank keeps the order chosen (founder, 17 Dec)', () => {
  expect(ids(sortStopsForNight([stop('late', '00:30', 0), stop('b', '21:00', 1), stop('a', '19:00', 2)]))).toEqual(['a', 'b', 'late']);
  expect(ids(sortStopsForNight([stop('x', '21:00', 1), stop('blank', '19:00', 2, { time_set: false }), stop('y', '22:00', 0)]))).toEqual(['y', 'x', 'blank']);
});

it('orders by day first', () => {
  const rows = [stop('d2', '09:00', 0, { day: 2 }), stop('d1', '20:00', 5, { day: 1 })];
  expect(ids(sortStopsForNight(rows))).toEqual(['d1', 'd2']);
  expect(ids(sortStops(rows))).toEqual(['d1', 'd2']);
});

it("uses the event's own start, or an older event's first stop", () => {
  expect(eventStart({ start_time: '18:00:00' }, [stop('a', '20:00:00', 0)])).toBe('18:00');
  expect(eventStart({}, [stop('a', '20:00:00', 0)])).toBe('20:00');
  expect(eventStart({}, [])).toBeUndefined();
  expect(isAllDay({ start_time: '18:00', end_time: '23:59' }, [stop('a', '00:00', 0)])).toBe(false);
  expect(isUntimed({}, stop('a', '18:00', 0, { time_set: false }))).toBe(true);
  expect(isUntimed({}, stop('a', '18:00', 0))).toBe(false);
});

it('the calendar export starts with the event and leaves blank times out', () => {
  const plan = { id: 'p', title: 'Out', date: '2026-12-20', start_time: '18:00:00', end_time: null, end_date: null } as unknown as Plan;
  const event = planToCalendarEvent(plan, [stop('First', '18:00', 0, { time_set: false }), stop('Second', '20:00', 1)]);
  expect(event.start.getHours()).toBe(18);
  expect(event.description).toBe('1. First\n2. 8:00 PM — Second');
});
