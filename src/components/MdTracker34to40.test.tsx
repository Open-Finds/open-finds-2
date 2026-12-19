import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Plan, Stop } from '../lib/supabase';

const mocks = vi.hoisted(() => ({ update: vi.fn(), share: vi.fn(), password: vi.fn(), messages: [] as string[] }));
vi.mock('../context/AuthContext', async original => ({ ...(await original<object>()), useAuth: () => ({ session: { user: { id: 'me' } } }) }));
vi.mock('../lib/mdSettings', async original => {
  const real = await original<typeof import('../lib/mdSettings')>();
  return { ...real, useMdSettings: () => ({ settings: { ...real.EMPTY_SETTINGS, messages: mocks.messages }, update: mocks.update, error: '' }) };
});
vi.mock('../lib/invite', async original => ({ ...(await original<object>()), shareOrCopy: mocks.share }));
vi.mock('../lib/supabase', async original => ({ ...(await original<object>()), getPlanPassword: mocks.password }));

import { MdSavedMessages } from './MdSavedMessages';
import { MainNavigation } from './MainNavigation';
import { calendarItems } from '../lib/mdCalendar';
import { cleanStopEnds } from '../lib/mdPlanExtras';
import { formatDistance } from '../lib/mdDistance';
import { savedMessageText } from '../lib/mdPlanShare';
import { cleanSettings, DEFAULT_CALENDAR, DEFAULT_HOME, fillFormat } from '../lib/mdSettings';

const plan = (patch: Partial<Plan> = {}) => ({ id: 'p1', title: 'Camping', date: '2026-12-21', end_date: '2026-12-27', end_time: '23:59', start_time: '00:00',
  location: null, event_info: 'Bring a torch', host_name: 'Michael', canceled: false, guests_can_invite: true, ...patch }) as unknown as Plan;
const stop = (id: string, day: number, time = '00:00:00', time_set = false) => ({ id, name: `Site ${id}`, address: `${id} Bush Rd`, day, time, time_set, sort_order: day }) as unknown as Stop;
const stops = [stop('a', 1), stop('b', 2), stop('c', 5)];

beforeEach(() => {
  Object.values(mocks).forEach(m => typeof m === 'function' && m.mockReset());
  mocks.messages = [];
  mocks.share.mockResolvedValue('shared');
  mocks.password.mockResolvedValue('sushi1912');
});

it('settings keep the new choices, and clean up anything odd', () => {
  const clean = cleanSettings({});
  expect(clean.messages).toEqual([]);
  expect(clean.calendar).toEqual(DEFAULT_CALENDAR);
  expect(clean.home).toEqual(DEFAULT_HOME);
  expect(clean.navMotion).toBe('moving');
  expect(clean.units).toBe('metric');
  const odd = cleanSettings({ messages: [' Keen? ', 'Keen?', 3, ''], navMotion: 'spinny', units: 'imperial',
    home: [{ id: 'upcoming', show: true }, { id: 'bogus', show: true }], calendar: { planTitle: '{name}!', stopNotes: 5 } });
  expect(odd.messages).toEqual(['Keen?']);
  expect(odd.navMotion).toBe('moving');
  expect(odd.units).toBe('imperial');
  expect(odd.home.map(h => h.id)).toEqual(['upcoming', 'next', 'stats', 'progress', 'ready']);
  expect(odd.home.filter(h => h.show).map(h => h.id)).toEqual(['upcoming']);
  expect(odd.calendar).toEqual({ ...DEFAULT_CALENDAR, planTitle: '{name}!' });
});

it("tracker 35: Michael's calendar rules for plan only, stops only and both", () => {
  const only = calendarItems(plan(), stops, 'plan');
  expect(only).toHaveLength(1);
  expect(only[0].title).toBe('Camping');
  expect(only[0].description).toContain('Bring a torch');
  expect(only[0].description).toContain('Site a, a Bush Rd');

  const both = calendarItems(plan(), stops, 'both');
  expect(both[0].description).toContain('Bring a torch');
  expect(both[0].description).not.toContain('Site a');
  // Stops: their own name (not the plan's) and their own address.
  expect(both.slice(1).map(i => i.title)).toEqual(['Site a', 'Site b', 'Site c']);
  expect(both[1].location).toBe('a Bush Rd');

  const custom = calendarItems(plan(), stops, 'stops', { ...DEFAULT_CALENDAR, stopTitle: '{stop} ({name})', stopNotes: '{address}' });
  expect(custom[0]).toMatchObject({ title: 'Site a (Camping)', description: 'a Bush Rd' });
  expect(fillFormat('{info}\n\n{stops}\n\n{link}', { '{info}': 'Hi', '{link}': 'x' })).toBe('Hi\n\nx');
});

it('tracker 36: a finish you set wins over the next stop starting, so there is room to travel', () => {
  const p = plan({ date: '2026-12-26', end_date: '2026-12-26', end_time: '23:00', start_time: '18:00' });
  const timed = [stop('a', 1, '18:00:00', true), stop('b', 1, '21:00:00', true)];
  const items = calendarItems(p, timed, 'stops', DEFAULT_CALENDAR, { a: { endTime: '20:15' } });
  expect(items[0].allDay === false && [items[0].end.getHours(), items[0].end.getMinutes()]).toEqual([20, 15]);
  const days = calendarItems(plan(), stops, 'stops', DEFAULT_CALENDAR, { a: { endDate: '2026-12-21' } });
  expect(days[0]).toMatchObject({ allDay: true, startDate: '2026-12-21', endDate: '2026-12-22' });
  expect(cleanStopEnds({ a: { endDate: '2026-12-21', endTime: '20:15:00' }, b: { endDate: 'soon' }, c: 'x' })).toEqual({ a: { endDate: '2026-12-21', endTime: '20:15' } });
});

it('tracker 36: distances in km and metres, or miles and feet', () => {
  expect(formatDistance(0.43, 'metric')).toBe('430 m');
  expect(formatDistance(3.456, 'metric')).toBe('3.5 km');
  expect(formatDistance(25.4, 'metric')).toBe('25 km');
  expect(formatDistance(3.2, 'imperial')).toBe('2.0 mi');
  expect(formatDistance(0.05, 'imperial')).toBe('160 ft');
});

it('tracker 34: an empty box above the link, Save keeps a message, and a private plan sends its password', async () => {
  const user = userEvent.setup();
  expect(savedMessageText('Keen?', 'pw1234', 'https://x/e/p1')).toBe('Keen?\n\nPassword: pw1234\n\nhttps://x/e/p1');
  mocks.messages = ['Old one'];
  render(<MdSavedMessages plan={plan({ guests_can_invite: false })} url="https://x/e/p1" passwordPlanId="p1" onClose={vi.fn()} />);
  expect(screen.getByLabelText(/Your message/)).toHaveValue('');
  expect(await screen.findByText(/Include the password \(sushi1912\)/)).toBeInTheDocument();
  await user.type(screen.getByLabelText(/Your message/), 'Who is in?');
  await user.click(screen.getByRole('button', { name: /Save message/ }));
  expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ messages: ['Old one', 'Who is in?'] }));
  await user.click(screen.getByRole('button', { name: /^Quick Share$/ }));
  expect(mocks.share).toHaveBeenCalledWith('Camping', 'Who is in?\n\nPassword: sushi1912', 'https://x/e/p1');

  // Saved messages: tap to use one, the bin asks before deleting.
  await user.click(screen.getByRole('button', { name: /Saved messages \(1\)/ }));
  await user.click(screen.getByRole('button', { name: 'Delete saved message: Old one' }));
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  expect(mocks.update).toHaveBeenLastCalledWith(expect.objectContaining({ messages: [] }));
});

it('tracker 39: a still menu opens the page tapped straight away and marks the page you are on', async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  render(<MainNavigation view="events" onChange={change} onQuickFind={vi.fn()} motion="static" />);
  const nav = screen.getByRole('navigation', { name: 'Primary' });
  expect(nav.querySelector('[aria-current="page"]')).toHaveAttribute('aria-label', 'Calendar');
  // Home is the middle page of the usual order: it sits in the circle and stays there.
  expect(nav.querySelector('[data-centre]')).toHaveAttribute('aria-label', 'Home');
  await user.click(nav.querySelector('[aria-label="Saved"]')!);
  expect(change).toHaveBeenCalledWith('venues');
});
