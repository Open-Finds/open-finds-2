import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ plan: vi.fn(), stop: vi.fn() }));
vi.mock('./supabase', async (original) => ({ ...(await original<typeof import('./supabase')>()), updatePlan: mocks.plan, updateStop: mocks.stop }));
import { detailsOf, saveEventDetails } from './eventEdit';
import type { Plan, Stop } from './supabase';

const plan = { id: 'p1', title: 'Out with Pho Vien', date: '2026-12-07', location: 'Melbourne', end_time: null, end_date: null } as unknown as Plan;
const stops = [{ id: 'a', time: '19:00:00', sort_order: 0 }, { id: 'b', time: '20:30:00', sort_order: 1 }] as unknown as Stop[];
beforeEach(() => {
  mocks.plan.mockReset().mockImplementation(async (_id, u) => ({ ...plan, ...u }));
  mocks.stop.mockReset().mockImplementation(async (id, u) => ({ ...stops.find((s) => s.id === id), ...u }));
});

it('reads the details from the plan and its first stop', () => {
  expect(detailsOf(plan, stops)).toEqual({ title: 'Out with Pho Vien', date: '2026-12-07', startTime: '19:00', endTime: '', endDate: '', location: 'Melbourne', info: '' });
});

it('saves name, date and meet-up without touching stops when the start time is the same', async () => {
  await saveEventDetails(plan, stops, { ...detailsOf(plan, stops), title: ' Friday ', location: '' });
  expect(mocks.plan).toHaveBeenCalledWith('p1', { title: 'Friday', date: '2026-12-07', location: null });
  expect(mocks.stop).not.toHaveBeenCalled();
});

it('a new start time moves every stop by the same amount (founder, 7 Dec)', async () => {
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
it('an all-day event shows no times, stays all day when saved, and spaces its stops out once it gets a time (founder, 10 Dec)', async () => {
  const details = detailsOf(allDayPlan, allDayStops);
  expect(details).toMatchObject({ startTime: '', endTime: '', endDate: '' });
  await saveEventDetails(allDayPlan, allDayStops, details);
  expect(mocks.plan.mock.calls[0][1]).toMatchObject({ end_time: '23:59', end_date: '2026-12-07' });
  expect(mocks.stop).not.toHaveBeenCalled();
  await saveEventDetails(allDayPlan, allDayStops, { ...details, startTime: '18:00' });
  expect(mocks.stop.mock.calls).toEqual([['a', { time: '18:00' }], ['b', { time: '19:30' }]]);
  expect(mocks.plan.mock.calls[1][1]).toMatchObject({ end_time: null, end_date: null });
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
