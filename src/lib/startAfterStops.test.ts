import { expect, it } from 'vitest';
import { startAfterStops } from './eventEdit';
import { randomSaved, emptyDraft, distanceKm, type PlannerVenue } from './planner';
import { planToCalendarEvent } from './calendar';
import type { Plan, Stop } from './supabase';

const plan = (over: Partial<Plan> = {}) => ({ id: 'p', title: 'Out', date: '2026-12-31', start_time: '00:00:00', end_time: '23:59:00', end_date: '2026-12-31', location: null, ...over }) as Plan;
const stop = (time: string, set: boolean, n = 0) => ({ id: `s${n}`, name: `Stop ${n}`, address: `${n} King St`, time: `${time}:00`, time_set: set, sort_order: n, day: 1 }) as Stop;

it('a plan starts when its first place does, once that has a time (founder, 30 Dec 2026)', () => {
  expect(startAfterStops(plan(), [stop('00:00', false)], [stop('18:00', true)])).toEqual({ start_time: '18:00', end_time: null, end_date: null });
  // It keeps following it, and is all day again when the time is taken off.
  const timed = plan({ start_time: '18:00:00', end_time: null, end_date: null });
  expect(startAfterStops(timed, [stop('18:00', true)], [stop('19:30', true)])).toEqual({ start_time: '19:30' });
  expect(startAfterStops(timed, [stop('18:00', true)], [stop('18:00', false)])).toEqual({ start_time: '00:00', end_time: '23:59', end_date: '2026-12-31' });
});

it('a start the host chose, such as a time to meet first, stays; so does a plan whose first place has no time', () => {
  expect(startAfterStops(plan({ start_time: '17:30:00', end_time: null, end_date: null }), [stop('18:00', true)], [stop('19:00', true)])).toBeNull();
  expect(startAfterStops(plan(), [stop('00:00', false)], [stop('00:00', false)])).toBeNull();
  expect(startAfterStops(plan({ end_date: '2027-01-02' }), [stop('00:00', false)], [stop('18:00', true)])).toBeNull();
});

it('a calendar opens on where to meet first, and says so', () => {
  const event = planToCalendarEvent(plan({ location: 'Town Hall steps', start_time: '17:30:00', end_time: null, end_date: null }), [stop('18:00', true)]);
  expect(event.location).toBe('Town Hall steps'); expect(event.description).toContain('Meet first: Town Hall steps');
  expect(event.start.getHours()).toBe(17);
  expect(planToCalendarEvent(plan(), [stop('18:00', true)]).location).toBe('0 King St');
});

it('surprise picks are near one another, not each on another side of the city (30 Dec 2026)', () => {
  const at = (id: string, category: 'food' | 'bar', lat: number, lon: number) => ({ id, name: id, address: id, category, source: 'saved', link: null, lat, lon, tags: [], entityKind: 'venue' }) as PlannerVenue;
  // Two in Darling Point, two in Brookvale, across the harbour.
  const saves = [at('a', 'food', -33.873, 151.237), at('b', 'bar', -33.875, 151.24), at('c', 'food', -33.765, 151.27), at('d', 'bar', -33.763, 151.273)];
  for (let i = 0; i < 40; i++) {
    const [one, two] = randomSaved({ ...emptyDraft(), counts: { ...emptyDraft().counts, food: 1, bar: 1 } }, saves);
    expect(distanceKm({ lat: one.lat!, lon: one.lon! }, { lat: two.lat!, lon: two.lon! })).toBeLessThan(2);
  }
});
