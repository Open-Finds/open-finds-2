import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ plan: vi.fn(), stop: vi.fn() }));
vi.mock('./supabase', async (original) => ({ ...(await original<typeof import('./supabase')>()), updatePlan: mocks.plan, updateStop: mocks.stop }));
import { detailsOf, saveEventDetails } from './eventEdit';
import { NO_DATE } from './noDate';
import type { Plan, Stop } from './supabase';

const plan = { id: 'p1', title: 'Out with Pho Vien', date: '2026-12-07', location: 'Melbourne', end_time: null, end_date: null } as unknown as Plan;
const stops = [{ id: 'a', time: '19:00:00', sort_order: 0 }, { id: 'b', time: '20:30:00', sort_order: 1 }] as unknown as Stop[];
beforeEach(() => {
  mocks.plan.mockReset().mockImplementation(async (_id, u) => ({ ...plan, ...u }));
  mocks.stop.mockReset().mockImplementation(async (id, u) => ({ ...stops.find((s) => s.id === id), ...u }));
});

it('reads the details from the plan and its first stop', () => {
  expect(detailsOf(plan, stops)).toEqual({ title: 'Out with Pho Vien', date: '2026-12-07', startTime: '19:00', endTime: '', days: 1, location: 'Melbourne', info: '' });
});

it('saves name, date and meet-up without touching stops when the start time is the same', async () => {
  await saveEventDetails(plan, stops, { ...detailsOf(plan, stops), title: ' Friday ', location: '' });
  expect(mocks.plan).toHaveBeenCalledWith('p1', { title: 'Friday', date: '2026-12-07', location: null, start_time: '19:00' });
  expect(mocks.stop).not.toHaveBeenCalled();
});

it('a new start time moves every chosen stop time by the same amount (founder, 7 Dec)', async () => {
  const r = await saveEventDetails(plan, stops, { ...detailsOf(plan, stops), startTime: '18:30' });
  expect(mocks.stop.mock.calls).toEqual([['a', { time: '18:30' }], ['b', { time: '20:00' }]]);
  expect(r.stops.map((s) => s.time)).toEqual(['18:30', '20:00']);
});

it('an end time before the start ends the next day, and clearing it removes it', async () => {
  await saveEventDetails(plan, stops, { ...detailsOf(plan, stops), endTime: '01:00' });
  expect(mocks.plan.mock.calls[0][1]).toMatchObject({ end_time: '01:00', end_date: '2026-12-08' });
  await saveEventDetails({ ...plan, end_time: '23:00', end_date: '2026-12-07' }, stops, { ...detailsOf(plan, stops), endTime: '' });
  expect(mocks.plan.mock.calls[1][1]).toMatchObject({ end_time: null, end_date: null });
});

it('needs a name', async () => {
  await expect(saveEventDetails(plan, stops, { ...detailsOf(plan, stops), title: '  ' })).rejects.toThrow('Add an event name.');
  expect(mocks.plan).not.toHaveBeenCalled();
});

const allDayPlan = { ...plan, end_time: '23:59:00', end_date: '2026-12-07' };
const allDayStops = stops.map((s) => ({ ...s, time: '00:00:00' }));
it('an all-day event shows no times, stays all day when saved, and leaves its stops blank once it gets a time (founder, 17 Dec)', async () => {
  const details = detailsOf(allDayPlan, allDayStops);
  expect(details).toMatchObject({ startTime: '', endTime: '', days: 1 });
  await saveEventDetails(allDayPlan, allDayStops, details);
  expect(mocks.plan.mock.calls[0][1]).toMatchObject({ end_time: '23:59', end_date: '2026-12-07' });
  expect(mocks.stop).not.toHaveBeenCalled();
  await saveEventDetails(allDayPlan, allDayStops, { ...details, startTime: '18:00' });
  expect(mocks.stop.mock.calls).toEqual([['a', { time: '18:00', time_set: false }], ['b', { time: '18:00', time_set: false }]]);
  expect(mocks.plan.mock.calls[1][1]).toMatchObject({ start_time: '18:00', end_time: null, end_date: null });
});

it('clearing both times makes a timed event all day', async () => {
  const r = await saveEventDetails(plan, stops, { ...detailsOf(plan, stops), startTime: '', endTime: '' });
  expect(r.plan).toMatchObject({ end_time: '23:59', end_date: '2026-12-07' });
  expect(r.stops.map((s) => s.time)).toEqual(['00:00', '00:00']);
});

it('saves event info only where the database has it (founder, 10 Dec)', async () => {
  const withInfo = { ...plan, event_info: null };
  await saveEventDetails(withInfo, stops, { ...detailsOf(withInfo, stops), info: ' Bring a plate ' });
  expect(mocks.plan).toHaveBeenLastCalledWith(plan.id, expect.objectContaining({ event_info: 'Bring a plate' }));
  await saveEventDetails(plan, stops, { ...detailsOf(plan, stops), info: 'Bring a plate' });
  expect(mocks.plan.mock.lastCall![1]).not.toHaveProperty('event_info');
});

it('an event with no date yet shows a blank date, stays undecided when saved, and takes a date later (founder, 17 Dec)', async () => {
  const undecided = { ...plan, date: NO_DATE, end_time: '23:59:00', end_date: NO_DATE };
  const allDay = stops.map((s) => ({ ...s, time: '00:00:00' }));
  const details = detailsOf(undecided, allDay);
  expect(details).toMatchObject({ date: '', startTime: '', endTime: '', days: 1 });
  await saveEventDetails(undecided, allDay, { ...details, location: 'Station' });
  expect(mocks.plan.mock.calls[0][1]).toMatchObject({ date: NO_DATE, end_date: NO_DATE, location: 'Station' });
  await saveEventDetails(undecided, allDay, { ...details, date: '2027-01-09' });
  expect(mocks.plan.mock.calls[1][1]).toMatchObject({ date: '2027-01-09', end_time: '23:59', end_date: '2027-01-09' });
});

it('an overnight event with no date yet does not show a made-up finish date, and a dated one can go back to undecided', async () => {
  expect(detailsOf({ ...plan, date: NO_DATE, end_time: '01:00:00', end_date: '2100-01-01' }, stops)).toMatchObject({ date: '', startTime: '19:00', endTime: '01:00', days: 1 });
  await saveEventDetails(plan, stops, { ...detailsOf(plan, stops), date: '' });
  expect(mocks.plan.mock.calls[0][1]).toMatchObject({ date: NO_DATE });
});

it('the event keeps its own start: blank stops stay blank and a chosen time moves with it (founder, 17 Dec)', async () => {
  const own = { ...plan, start_time: '18:00:00' };
  const mixed = [{ id: 'a', time: '18:00', time_set: false, sort_order: 0 }, { id: 'b', time: '20:00', time_set: true, sort_order: 1 }] as unknown as Stop[];
  expect(detailsOf(own, mixed).startTime).toBe('18:00');
  await saveEventDetails(own, mixed, { ...detailsOf(own, mixed), startTime: '18:30' });
  expect(mocks.stop.mock.calls).toEqual([['a', { time: '18:30', time_set: false }], ['b', { time: '20:30' }]]);
});

it('a stop with its own time does not stop an event being all day', async () => {
  const allDay = { ...allDayPlan, start_time: '00:00:00' };
  const one = [{ id: 'a', time: '12:30', time_set: true, sort_order: 0 }] as unknown as Stop[];
  expect(detailsOf(allDay, one)).toMatchObject({ startTime: '', endTime: '' });
  await saveEventDetails(allDay, one, { ...detailsOf(allDay, one), title: 'Picnic' });
  expect(mocks.stop).not.toHaveBeenCalled();
});

it('a plan over several days keeps its length when its start moves, and cannot be shorter than its stops (founder, 17 Dec)', async () => {
  const trip = { ...plan, date: '2027-01-04', start_time: '00:00:00', end_time: '23:59:00', end_date: '2027-01-07' } as Plan;
  const rows = [{ id: 'a', time: '00:00:00', sort_order: 0, day: 1, time_set: false }, { id: 'b', time: '00:00:00', sort_order: 1, day: 3, time_set: false }] as unknown as Stop[];
  await saveEventDetails(trip, rows, { ...detailsOf(trip, rows), date: '2027-02-01' });
  expect(mocks.plan).toHaveBeenLastCalledWith('p1', expect.objectContaining({ date: '2027-02-01', end_date: '2027-02-04' }));
  await expect(saveEventDetails(trip, rows, { ...detailsOf(trip, rows), days: 1 })).rejects.toThrow('stops up to day 3');
  // Given a start time but no end, it still runs to the end of its last day.
  await saveEventDetails(trip, rows, { ...detailsOf(trip, rows), startTime: '09:00' });
  expect(mocks.plan).toHaveBeenLastCalledWith('p1', expect.objectContaining({ start_time: '09:00', end_time: '23:59', end_date: '2027-01-07' }));
});

it('an undecided event saves with a date and start time and no finish; a trip keeps its days (founder, 22 Dec)', async () => {
  const undecided = { ...plan, date: NO_DATE, start_time: '00:00:00', end_time: '23:59:00', end_date: NO_DATE } as Plan;
  await saveEventDetails(undecided, allDayStops, { ...detailsOf(undecided, allDayStops), date: '2027-01-09', startTime: '18:00' });
  expect(mocks.plan).toHaveBeenLastCalledWith('p1', expect.objectContaining({ date: '2027-01-09', start_time: '18:00', end_time: null, end_date: null }));
  const rows = [{ id: 'a', time: '00:00:00', sort_order: 0, day: 1, time_set: false }, { id: 'b', time: '00:00:00', sort_order: 1, day: 3, time_set: false }] as unknown as Stop[];
  await saveEventDetails(undecided, rows, { ...detailsOf(undecided, rows), date: '2027-01-09' });
  expect(mocks.plan).toHaveBeenLastCalledWith('p1', expect.objectContaining({ date: '2027-01-09', end_date: '2027-01-11' }));
});

it('extra days with no stops can be taken off, and a late-morning finish the next day survives other edits', async () => {
  const long = { ...plan, start_time: '19:00:00', end_time: '22:00:00', end_date: '2026-12-09' } as Plan;
  expect(detailsOf(long, stops).days).toBe(3);
  await saveEventDetails(long, stops, { ...detailsOf(long, stops), days: 1 });
  expect(mocks.plan).toHaveBeenLastCalledWith('p1', expect.objectContaining({ end_time: '22:00', end_date: '2026-12-07' }));
  const next = { ...plan, start_time: '10:00:00', end_time: '11:00:00', end_date: '2026-12-08' } as Plan;
  await saveEventDetails(next, stops, { ...detailsOf(next, stops), location: 'Station' });
  expect(mocks.plan).toHaveBeenLastCalledWith('p1', expect.objectContaining({ end_time: '11:00', end_date: '2026-12-08' }));
});
