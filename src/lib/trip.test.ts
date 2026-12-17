import { describe, expect, it } from 'vitest';
import { emptyDraft, plannerReducer, persistPlannerDraft, readPlannerDraft, venueKey, type Category, type PlannerDraft, type PlannerVenue } from './planner';
import { allDays, moveToDay, openDay, randomiseDays, sameMixEveryDay, setDayCount, stopTotal } from './trip';
import { addDays, coversDay, datesOf, dayHeading, isUpcoming, planDays } from './planDays';

const tokyo = { lat: 35.68, lon: 139.76 }; const osaka = { lat: 34.69, lon: 135.5 };
const place = (name: string, category: Category, at: { lat: number; lon: number } | null, n = 0): PlannerVenue => ({ id: name, name, address: name, category, link: null, source: 'saved',
  lat: at ? at.lat + n / 1000 : null, lon: at ? at.lon : null, tags: [], entityKind: 'venue' });
const add = (d: PlannerDraft, ...names: string[]) => names.reduce((now, n) => plannerReducer(now, { type: 'add', venue: place(n, 'food', null) }), d);
const names = (d: PlannerDraft) => allDays(d).map((day) => day.stops.map((s) => s.name));
// The same shuffle every time.
const seeded = () => { let n = 7; return () => { n = (n * 16807) % 2147483647; return n / 2147483647; }; };
const pool = [...Array.from({ length: 12 }, (_, i) => place(`T${i}`, i % 2 ? 'food' : 'cafe', tokyo, i)), ...Array.from({ length: 12 }, (_, i) => place(`O${i}`, i % 2 ? 'food' : 'cafe', osaka, i))];

describe('days of a plan', () => {
  it('each day keeps its own stops and mix, up to 28 days of six stops', () => {
    let d = setDayCount(add(emptyDraft(), 'A', 'B'), 3);
    d = add(openDay(d, 2), 'C', 'A');
    expect(names(d)).toEqual([['A', 'B'], [], ['C', 'A']]);
    d = plannerReducer(d, { type: 'count', category: 'food', delta: 1 });
    expect(allDays(d).map((day) => day.counts.food)).toEqual([0, 0, 1]);
    expect(allDays(sameMixEveryDay(d)).map((day) => day.counts.food)).toEqual([1, 1, 1]);
    expect(allDays(setDayCount(d, 99))).toHaveLength(28);
    d = setDayCount(d, 1);
    expect(d.days).toBeUndefined(); expect(names(d)).toEqual([['A', 'B']]);
    expect(names(add(d, 'C', 'D', 'E', 'F', 'G'))[0]).toHaveLength(6);
  });

  it('moves a stop to another day, unless that day is full or has it', () => {
    let d = setDayCount(add(emptyDraft(), 'A', 'B'), 2);
    d = moveToDay(d, venueKey(place('A', 'food', null)), 1);
    expect(names(d)).toEqual([['B'], ['A']]);
    d = add(openDay(d, 1), 'B', '3', '4', '5', '6');
    expect(moveToDay(openDay(d, 0), venueKey(place('B', 'food', null)), 1).stops).toHaveLength(1);
  });

  it('randomises every day with no place twice, each day in one city, and one city before the next', () => {
    const d = randomiseDays(setDayCount(emptyDraft(), 8), [0, 1, 2, 3, 4, 5, 6, 7], pool, seeded());
    const days = names(d);
    expect(days.every((day) => day.length === 3)).toBe(true);
    expect(new Set(days.flat()).size).toBe(24);
    const cities = days.map((day) => [...new Set(day.map((n) => n[0]))].join(''));
    expect(cities.every((c) => c.length === 1)).toBe(true);
    expect(cities.filter((c, i) => i && c !== cities[i - 1])).toHaveLength(1);
  });

  it('follows each day’s own mix, keeps stops people chose, and leaves the other days alone', () => {
    let d = setDayCount(add(emptyDraft(), 'Mine'), 2);
    d = plannerReducer(plannerReducer(d, { type: 'count', category: 'food', delta: 1 }), { type: 'count', category: 'food', delta: 1 });
    d = plannerReducer(d, { type: 'count', category: 'cafe', delta: 1 });
    d = randomiseDays(d, [0], pool, seeded());
    expect(d.stops.map((s) => s.category).sort()).toEqual(['cafe', 'food', 'food']);
    expect(d.stops[0].name).toBe('Mine');
    expect(names(d)[1]).toEqual([]);
    const again = randomiseDays(d, [0], pool, seeded());
    expect(again.stops).toHaveLength(3);
    expect(stopTotal(allDays(randomiseDays(setDayCount(emptyDraft(), 28), Array.from({ length: 28 }, (_, i) => i), pool, seeded())))).toBe(24);
    expect(names(randomiseDays(setDayCount(emptyDraft(), 2), [0, 1], [], seeded()))).toEqual([[], []]);
  });

  it('is kept on the phone, and a broken copy falls back to one day', () => {
    const d = openDay(setDayCount(add(emptyDraft(), 'A'), 2), 1);
    persistPlannerDraft('u', d);
    expect(names(readPlannerDraft('u'))).toEqual([['A'], []]);
    persistPlannerDraft('u', { ...d, day: 9 });
    expect(readPlannerDraft('u').days).toBeUndefined();
  });
});

it('counts days: a late night is one, a trip is upcoming until it ends', () => {
  const night = { date: '2027-01-01', end_date: '2027-01-02', end_time: '02:00:00' };
  const trip = { date: '2027-02-27', end_date: '2027-03-02', end_time: '23:59:00' };
  expect([planDays(night, []), planDays(trip, []), planDays({ date: '2099-12-31', end_date: null, end_time: null }, [{ day: 5 }])]).toEqual([1, 4, 5]);
  expect(isUpcoming(trip, '2027-03-02')).toBe(true); expect(isUpcoming(trip, '2027-03-03')).toBe(false); expect(isUpcoming(night, '2027-01-02')).toBe(false);
  expect(datesOf(trip)).toEqual(['2027-02-27', '2027-02-28', '2027-03-01', '2027-03-02']);
  expect(coversDay(trip, '2027-03-01')).toBe(true);
  expect(addDays('2027-12-31', 1)).toBe('2028-01-01');
  expect(dayHeading('2027-01-04', 2)).toBe('Day 2 · Tue 5 Jan'); expect(dayHeading(null, 2)).toBe('Day 2');
});
