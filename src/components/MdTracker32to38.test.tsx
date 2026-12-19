import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Plan, Stop } from '../lib/supabase';

const mocks = vi.hoisted(() => ({ plans: vi.fn(), add: vi.fn(), updatePlan: vi.fn(), updateStop: vi.fn(), navigate: vi.fn(), shareText: vi.fn() }));
vi.mock('../lib/addToPlan', async original => ({ ...(await original<object>()), fetchJoinablePlans: mocks.plans, addVenuesToPlan: mocks.add }));
vi.mock('../lib/supabase', async original => ({ ...(await original<object>()), updatePlan: mocks.updatePlan, updateStop: mocks.updateStop }));
vi.mock('../lib/router', async original => ({ ...(await original<object>()), navigate: mocks.navigate }));
vi.mock('../lib/invite', async original => ({ ...(await original<object>()), shareTextOnly: mocks.shareText }));

import { MdPlanButton } from './MdPlanButton';
import { MdPlanShare } from './MdPlanShare';
import { planLayoutValues } from '../lib/mdPlanShare';
import { fitStopDate, moveStopToDate, stopDateOf } from '../lib/mdStopDate';
import { buildIcsItems, calendarItems, stopItems } from '../lib/mdCalendar';
import { detailsOf, saveEventDetails } from '../lib/eventEdit';
import { cleanSettings, EMPTY_SETTINGS, renderLayout } from '../lib/mdSettings';
import { newSettings } from '../lib/mdUpdates';

const plan = (patch: Partial<Plan> = {}) => ({ id: 'p1', title: 'Camping', date: '2026-12-21', end_date: null, end_time: null, start_time: null,
  location: null, host_name: 'Michael', canceled: false, ...patch }) as unknown as Plan;
const stop = (id: string, day: number, time = '00:00:00', time_set = false) => ({ id, name: `Site ${id}`, address: `${id} Bush Rd`, day, time, time_set, sort_order: day }) as unknown as Stop;

beforeEach(() => {
  Object.values(mocks).forEach(mock => mock.mockReset());
  mocks.updatePlan.mockImplementation(async (_id: string, patch: Partial<Plan>) => ({ ...plan(), ...patch }));
  mocks.updateStop.mockImplementation(async (id: string, patch: Partial<Stop>) => ({ ...stop(id, 1), ...patch }));
  mocks.shareText.mockResolvedValue('shared');
});

it('tracker 24 bug: View plan after Add to plan closes the save window, or hands the plan to the app from the share screen', async () => {
  const user = userEvent.setup();
  mocks.plans.mockResolvedValue([{ plan: { id: 'p9', title: 'Friday', date: '2026-12-26' }, stops: [], days: 1 }]);
  mocks.add.mockResolvedValue(1);
  const venue = { name: 'Cafe', address: '1 King St' };
  const closeSaveWindow = vi.fn();
  const { unmount } = render(<MdPlanButton existing venue={venue} onPlan={vi.fn()} onViewPlan={closeSaveWindow}>Create Plan</MdPlanButton>);
  await user.click(screen.getByRole('button', { name: 'Add to plan' }));
  await user.click(await screen.findByRole('button', { name: /Friday/ }));
  await user.click(await screen.findByRole('button', { name: /View plan/ }));
  expect(closeSaveWindow).toHaveBeenCalled();
  expect(mocks.navigate).toHaveBeenCalledWith('/plan/p9/dashboard');
  unmount();

  // On the phone's share screen the plan opens in the app itself.
  const openInApp = vi.fn();
  mocks.navigate.mockReset();
  render(<MdPlanButton existing venue={venue} onPlan={vi.fn()} onOpenPlan={openInApp}>Create Plan</MdPlanButton>);
  await user.click(screen.getByRole('button', { name: 'Add to plan' }));
  await user.click(await screen.findByRole('button', { name: /Friday/ }));
  await user.click(await screen.findByRole('button', { name: /View plan/ }));
  expect(openInApp).toHaveBeenCalledWith('p9');
  expect(mocks.navigate).not.toHaveBeenCalled();
});

it('tracker 37: a stop date inside the plan only moves the stop', () => {
  const p = plan({ end_date: '2026-12-27' });
  const change = fitStopDate(p, [stop('a', 1), stop('b', 2)], 'b', '2026-12-24');
  expect(change.plan).toBeNull();
  expect([...change.days]).toEqual([['b', 4]]);
  expect(stopDateOf(p, stop('b', 4))).toBe('2026-12-24');
});

it('tracker 37: a later date makes the plan finish then, an earlier one makes it start then and keeps the other dates', async () => {
  const p = plan({ end_date: '2026-12-22' });
  const stops = [stop('a', 1), stop('b', 2)];
  expect(fitStopDate(p, stops, 'b', '2026-12-25').plan).toEqual({ end_date: '2026-12-25' });
  const earlier = fitStopDate(p, stops, 'b', '2026-12-19');
  expect(earlier.plan).toEqual({ date: '2026-12-19', end_date: '2026-12-22' });
  expect(earlier.days.get('a')).toBe(3);
  expect(earlier.days.get('b')).toBe(1);
  expect(() => fitStopDate(p, stops, 'b', '2027-03-01')).toThrow(/up to 28 days/);
  const saved = await moveStopToDate(p, stops, 'b', '2026-12-25');
  expect(mocks.updatePlan).toHaveBeenCalledWith('p1', { end_date: '2026-12-25' });
  expect(mocks.updateStop).toHaveBeenCalledWith('b', { day: 5 });
  expect(saved.plan.end_date).toBe('2026-12-25');
});

it("tracker 35: Michael's camping trip is one item for the plan and one for each stop, for as long as that stop lasts", () => {
  const p = plan({ end_date: '2026-12-27', start_time: '00:00', end_time: '23:59' });
  const stops = [stop('a', 1), stop('b', 2), stop('c', 5)];
  const items = stopItems(p, stops);
  expect(items.map(i => i.allDay && [i.startDate, i.endDate])).toEqual([
    ['2026-12-21', '2026-12-23'], ['2026-12-22', '2026-12-26'], ['2026-12-25', '2026-12-28']]);
  const both = calendarItems(p, stops, 'both');
  expect(both).toHaveLength(4);
  expect(both[0]).toMatchObject({ allDay: true, startDate: '2026-12-21', endDate: '2026-12-28', title: 'Camping' });
  expect(calendarItems(p, stops, 'plan')).toHaveLength(1);
  expect(calendarItems(p, stops, 'stops')).toHaveLength(3);
  const ics = buildIcsItems(both);
  expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(4);
  expect(ics).toContain('DTSTART;VALUE=DATE:20261222');
});

it('tracker 35: a timed stop lasts until the next stop starts, the last one until the plan ends', () => {
  const p = plan({ date: '2026-12-26', start_time: '18:00', end_time: '23:00', end_date: '2026-12-26' });
  const items = stopItems(p, [stop('a', 1, '18:00:00', true), stop('b', 1, '20:30:00', true)]);
  expect(items.map(i => !i.allDay && [i.start.getHours(), i.end.getHours(), i.end.getMinutes()])).toEqual([[18, 20, 30], [20, 23, 0]]);
});

it('tracker 36: with Keep stop times, a new start time or all day leaves the stops alone', async () => {
  const p = plan({ date: '2026-12-07', start_time: '19:00' });
  const stops = [stop('a', 1, '19:00:00', true), stop('b', 1, '21:00:00', true)];
  await saveEventDetails(p, stops, { ...detailsOf(p, stops), startTime: '18:00' }, { keepStops: true });
  expect(mocks.updatePlan.mock.calls[0][1]).toMatchObject({ start_time: '18:00' });
  await saveEventDetails(p, stops, { ...detailsOf(p, stops), startTime: '', endTime: '' }, { keepStops: true });
  expect(mocks.updateStop).not.toHaveBeenCalled();
  // Without it the stops still move, as before.
  await saveEventDetails(p, stops, { ...detailsOf(p, stops), startTime: '18:00' });
  expect(mocks.updateStop).toHaveBeenCalledWith('a', { time: '18:00' });
});

it('tracker 34: a plan fills a layout, {stops} lists every stop, and Send message sends it', async () => {
  const user = userEvent.setup();
  const p = plan({ date: '2026-12-26', start_time: '18:00', end_time: '23:00', end_date: '2026-12-26' });
  const stops = [stop('a', 1, '18:00:00', true), stop('b', 1, '20:30:00', true)];
  const values = planLayoutValues(p, stops, 'https://theunsaved.app/e/p1');
  expect(values.stops).toBe('• 6:00 PM Site a, a Bush Rd\n• 8:30 PM Site b, b Bush Rd');
  expect(renderLayout('{message}\n{name}, {date} {time}\n{stops}\n{link}', { message: 'Keen?', ...values }))
    .toBe('Keen?\nCamping, Sat 26 Dec 6:00 PM\n• 6:00 PM Site a, a Bush Rd\n• 8:30 PM Site b, b Bush Rd\nhttps://theunsaved.app/e/p1');

  const usual = vi.fn();
  const settings = cleanSettings({ layouts: [{ id: 'l1', name: 'Stops', template: '{message}\n{name}\n{stops}\n{link}' }] });
  render(<MdPlanShare plan={p} stops={stops} url="https://theunsaved.app/e/p1" settings={settings} onShareUsual={usual} onClose={vi.fn()} />);
  await user.click(screen.getByRole('radio', { name: 'Stops' }));
  await user.click(screen.getByRole('button', { name: /Send message/ }));
  await waitFor(() => expect(mocks.shareText).toHaveBeenCalledWith('Camping', 'Camping\n• 6:00 PM Site a, a Bush Rd\n• 8:30 PM Site b, b Bush Rd\nhttps://theunsaved.app/e/p1'));
  await user.click(screen.getByRole('button', { name: /usual invite/ }));
  expect(usual).toHaveBeenCalled();
});

it('tracker 38: the pop-up lists only new features that are off and not dismissed, and only when it is switched on', () => {
  expect(newSettings(EMPTY_SETTINGS)).toEqual([]);
  const on = cleanSettings({ features: { updatePopup: true, stopDate: true }, popupSeen: ['33-no-invite-message'] });
  const ids = newSettings(on).map(u => u.id);
  expect(ids).toContain('35-calendar-items');
  expect(ids).not.toContain('37-stop-date');
  expect(ids).not.toContain('33-no-invite-message');
  expect(ids).not.toContain('38-update-popup');
  expect(cleanSettings({ popupSeen: ['a', 'a', 3] }).popupSeen).toEqual(['a']);
});
