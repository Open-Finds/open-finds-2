import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Plan, Stop } from '../lib/supabase';

const data = vi.hoisted(() => ({
  fetchAllPlans: vi.fn(), fetchStops: vi.fn(), insertStop: vi.fn(), updateStop: vi.fn(), deleteStop: vi.fn(),
  createPlan: vi.fn(), createStops: vi.fn(), fetchCollections: vi.fn(), addVenueToCollection: vi.fn(), fetchVenueCollectionIds: vi.fn(),
  insertSavedVenue: vi.fn(), fetchSavedVenues: vi.fn(async () => []), read: vi.fn(), send: vi.fn(), identify: vi.fn(), saveShared: vi.fn(),
}));
vi.mock('../lib/supabase', async original => ({ ...(await original<typeof import('../lib/supabase')>()), ...data }));
vi.mock('../lib/aiSaveScreenshots', async original => ({ ...(await original<object>()), findFromScreenshots: data.read }));
vi.mock('../lib/aiSave', async original => ({ ...(await original<object>()), sendRecommendationMessage: data.send, identifySharedVenue: data.identify, saveSharedVenue: data.saveShared }));
vi.mock('../lib/invite', async original => ({ ...(await original<object>()), getShareUrl: (id: string) => `https://app.test/#/plan/${id}/rsvp` }));
vi.mock('../lib/progressStore', () => ({ readProgress: async () => undefined, writeProgress: async () => undefined }));
vi.mock('../lib/attemptId', () => ({ attemptIdFor: async () => undefined, forgetAttempt: async () => undefined }));
vi.mock('../lib/aiSaveResults', async original => ({ ...(await original<object>()), recordAiSaveResult: async () => true, recordAiSaveStart: async () => true, recordAiSaveSearch: async () => true }));

import { addVenueToPlan } from '../lib/mdAddToPlan';
import { eventPhase } from '../lib/eventNow';
import { askCollection } from '../lib/askCollection';
import { cleanSettings } from '../lib/mdSettings';
import { MainNavigation } from './MainNavigation';
import { MdAddToPlan } from './MdAddToPlan';
import { MdAskCollection } from './MdAskCollection';
import { MdSideMenu } from './MdSideMenu';
import { ScreenshotSaveDialog } from './ScreenshotSaveDialog';
import { AiSaveDialog } from './AiSaveDialog';

/** Signed out, the last account's settings on this phone are used: the simplest way to switch features on here. */
const turnOn = (...keys: string[]) => localStorage.setItem('unsaved:md-settings:last-account',
  JSON.stringify(cleanSettings({ features: Object.fromEntries(keys.map(key => [key, true])) })));
const plan = (over: Partial<Plan> = {}) => ({ id: 'p1', title: 'Friday night', date: '2099-01-02', canceled: false, trip_id: null, ...over }) as Plan;
const stop = (id: string, name: string, time: string, sort_order: number) => ({ id, name, address: `${name} St`, time, sort_order }) as Stop;
const venue = { name: 'Aperitivo', address: '163 Norton St, Leichhardt', type: 'food' as const, link: 'https://www.instagram.com/reel/x/', lat: 1, lon: 2 };

beforeEach(() => {
  localStorage.clear();
  Object.values(data).forEach(mock => mock.mockReset());
  data.fetchCollections.mockResolvedValue([{ id: 'c1', name: 'Pizza' }]);
  data.fetchVenueCollectionIds.mockResolvedValue([]);
  data.addVenueToCollection.mockResolvedValue(undefined);
});

describe('tracker 14: an event is past only once it has ended', () => {
  const at = (text: string) => new Date(text).getTime();
  it('uses the finish time, including after midnight', () => {
    const night = { date: '2026-12-18', startTime: '21:00', end_time: '02:00', end_date: '2026-12-19' };
    expect(eventPhase(night, at('2026-12-18T20:59'))).toBe('upcoming');
    expect(eventPhase(night, at('2026-12-19T01:30'))).toBe('now');
    expect(eventPhase(night, at('2026-12-19T02:00'))).toBe('past');
    expect(eventPhase({ ...night, end_date: null }, at('2026-12-19T01:30'))).toBe('now');
  });
  it('covers events over several days, all-day events and ones with no finish time', () => {
    expect(eventPhase({ date: '2026-12-18', startTime: '10:00', end_time: '17:00', end_date: '2026-12-20' }, at('2026-12-19T23:00'))).toBe('now');
    expect(eventPhase({ date: '2026-12-18', startTime: '00:00', end_time: '23:59' }, at('2026-12-18T23:59:30'))).toBe('now');
    const open = { date: '2026-12-18', startTime: '12:00' };
    expect(eventPhase(open, at('2026-12-18T13:00'))).toBe('now');
    expect(eventPhase(open, at('2026-12-18T18:00'))).toBe('upcoming');
    expect(eventPhase(open, at('2026-12-19T00:00'))).toBe('past');
  });
});

describe('tracker 16: add a place to an existing plan', () => {
  it('adds it after the last stop, with its link', async () => {
    data.fetchStops.mockResolvedValue([stop('a', 'Bar', '19:00', 0), stop('b', 'Dinner', '20:30', 1)]);
    expect(await addVenueToPlan(plan(), venue)).toBe('22:00');
    expect(data.insertStop).toHaveBeenCalledWith('p1', expect.objectContaining({ name: 'Aperitivo', time: '22:00', sort_order: 2, vibe_link: venue.link }));
  });
  it('takes the place of "to be confirmed", and never adds a double or a seventh stop', async () => {
    data.fetchStops.mockResolvedValueOnce([stop('a', 'Place to be confirmed', '18:00', 0)]);
    expect(await addVenueToPlan(plan(), venue)).toBe('18:00');
    expect(data.updateStop).toHaveBeenCalledWith('a', expect.objectContaining({ name: 'Aperitivo' }));
    data.fetchStops.mockResolvedValueOnce([{ ...stop('a', 'Aperitivo', '18:00', 0), address: venue.address }]);
    await expect(addVenueToPlan(plan(), venue)).rejects.toThrow('already in this plan');
    data.fetchStops.mockResolvedValueOnce([0, 1, 2, 3, 4, 5].map(n => stop(String(n), `Stop ${n}`, '18:00', n)));
    await expect(addVenueToPlan(plan(), venue)).rejects.toThrow('6 stops');
    expect(data.insertStop).not.toHaveBeenCalled();
  });
  it('joins the last day of a plan over several days, and stays without a time when the stop before has none', async () => {
    const trip = plan({ end_date: '2099-01-04', end_time: '23:59' });
    const first = [0, 1, 2, 3, 4, 5].map(n => ({ ...stop(String(n), `Stop ${n}`, '18:00', n), day: 1 }));
    data.fetchStops.mockResolvedValueOnce([...first, { ...stop('z', 'Ramen', '12:00', 6), day: 3, time_set: false }]);
    expect(await addVenueToPlan(trip, venue)).toBe('');
    expect(data.insertStop).toHaveBeenCalledWith('p1', expect.objectContaining({ name: 'Aperitivo', day: 3, time_set: false }));
  });
  it('lists only plans still to come, or starts a new one', async () => {
    data.fetchAllPlans.mockResolvedValue([plan({ id: 'old', title: 'Last year', date: '2020-01-01' }), plan()]);
    data.fetchStops.mockResolvedValue([]);
    const onNewPlan = vi.fn();
    render(<MdAddToPlan venue={venue} onNewPlan={onNewPlan} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add Aperitivo to a plan' }));
    const friday = await screen.findByRole('button', { name: /Friday night/ });
    expect(screen.queryByText('Last year')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Create a new plan' }));
    expect(onNewPlan).toHaveBeenCalledOnce();
    fireEvent.click(friday);
    expect(await screen.findByText(/Added to Friday night/)).toBeInTheDocument();
  });
});

describe('tracker 15: the menus', () => {
  const pages = [{ id: 'venues' as const, label: 'Places' }, { id: 'home' as const }];
  it('shows only the chosen pages, in order and named, and they open', async () => {
    const onChange = vi.fn();
    render(<MainNavigation view="friends" onChange={onChange} onQuickFind={vi.fn()} pages={pages} />);
    const nav = within(screen.getByRole('navigation', { name: 'Primary' }));
    const names = nav.getAllByRole('button').map(button => button.getAttribute('aria-label'));
    expect(names).toEqual(['Places', 'Home']);
    for (const name of ['Places', 'Home']) expect(Number(nav.getByRole('button', { name }).style.opacity)).toBeGreaterThan(0.5);
    // Friends isn't in this menu, so no page is marked as the current one, and the middle one still opens.
    expect(nav.queryByRole('button', { current: 'page' })).toBeNull();
    fireEvent.click(nav.getByRole('button', { name: 'Places' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('venues'));
  });
  it('works with a single page', async () => {
    const onChange = vi.fn();
    render(<MainNavigation view="friends" onChange={onChange} onQuickFind={vi.fn()} pages={[{ id: 'home' }]} />);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Primary' })).getByRole('button', { name: 'Home' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('home'));
  });
  it('opens the side menu from the top left', async () => {
    const onChoose = vi.fn();
    render(<MdSideMenu pages={pages} current="home" onChoose={onChoose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open side menu' }));
    const menu = within(await screen.findByRole('navigation', { name: 'Side menu' }));
    expect(menu.getByRole('button', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    fireEvent.click(menu.getByRole('button', { name: 'Places' }));
    expect(onChoose).toHaveBeenCalledWith('venues');
  });
});

describe('tracker 13: collections on every save', () => {
  it('asks after a one-tap save, only when switched on', async () => {
    const { rerender } = render(<MdAskCollection enabled={false} />);
    act(() => askCollection({ id: 'v1', name: 'Cafe' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(<MdAskCollection enabled />);
    act(() => askCollection({ id: 'v1', name: 'Cafe' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Add Cafe to a collection');
  });
  it('saves screenshot venues into the collections picked while reading', async () => {
    turnOn('collectionEverywhere');
    let finish!: (rows: object[]) => void;
    data.read.mockReturnValue(new Promise(done => { finish = done; }));
    data.insertSavedVenue.mockResolvedValue({ ...venue, id: 'saved-1' });
    render(<ScreenshotSaveDialog count={1} loadImages={async () => ['x']} onClose={vi.fn()} onPlan={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Pizza' }));
    await act(async () => { finish([{ venue, verified: true }]); });
    fireEvent.click(await screen.findByRole('button', { name: 'Save Venue' }));
    await waitFor(() => expect(data.addVenueToCollection).toHaveBeenCalledWith('c1', 'saved-1'));
  });
});

describe('tracker 17: check the plan before it is shared', () => {
  it('opens the details first, shares only afterwards, with the plan link', async () => {
    turnOn('editPlanBeforeShare');
    data.identify.mockResolvedValue({ venue, candidates: [] });
    data.createPlan.mockResolvedValue(plan({ id: 'new' }));
    data.createStops.mockResolvedValue([stop('s', 'Aperitivo', '18:30', 0)]);
    data.send.mockResolvedValue('shared');
    const onOpenPlan = vi.fn();
    await act(async () => { render(<AiSaveDialog link={venue.link} onClose={vi.fn()} onPlan={vi.fn()} onOpenPlan={onOpenPlan} />); });
    fireEvent.click(await screen.findByRole('button', { name: 'Quick Share' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create plan and Share' }));
    expect(await screen.findByText('Check the plan')).toBeInTheDocument();
    expect(data.send).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Event name/), { target: { value: 'Pizza night' } });
    fireEvent.change(screen.getByLabelText(/^Start/), { target: { value: '18:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create plan' }));
    expect(await screen.findByText('Event created')).toBeInTheDocument();
    expect(data.createPlan).toHaveBeenCalledWith(expect.objectContaining({ title: 'Pizza night' }));
    expect(data.createStops).toHaveBeenCalledWith('new', [expect.objectContaining({ name: 'Aperitivo', time: '18:30', vibe_link: venue.link })]);
    expect(data.send).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Quick Share' }));
    await waitFor(() => expect(data.send).toHaveBeenCalledWith(expect.stringContaining('https://app.test/#/plan/new/rsvp')));
    fireEvent.click(screen.getByRole('button', { name: 'Open event' }));
    expect(onOpenPlan).toHaveBeenCalledWith('new');
  });
});
