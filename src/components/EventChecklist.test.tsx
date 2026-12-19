import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Plan, Stop } from '../lib/supabase';

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), save: vi.fn(), shared: vi.fn(), user: 'host' }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: mocks.user } }, displayName: 'Sam', subscriptionTier: 'free', premiumUnlocked: true }) }));
vi.mock('../lib/eventChecklist', async original => ({ ...(await original<object>()), fetchChecklist: mocks.fetch, saveChecklist: mocks.save, fetchSharedChecklist: mocks.shared }));
// Michael's app loads the same checklist with its other plan extras (michael-apk only).
vi.mock('../lib/mdPlanExtras', async original => ({ ...(await original<object>()),
  fetchPlanExtras: async (id: string) => ({ checklist: await mocks.fetch(id), stopEnds: {} }), saveChecklist: mocks.save, fetchSharedExtras: mocks.shared }));
vi.mock('./InviteFriendsModal', () => ({ InviteFriendsModal: () => null }));
vi.mock('./EventShareSheet', () => ({ EventShareSheet: () => null }));
vi.mock('./AddToCalendar', () => ({ AddToCalendar: () => null }));
vi.mock('./CheckItOut', () => ({ CheckItOut: () => null }));
vi.mock('../lib/supabase', async original => ({ ...(await original<object>()),
  fetchPlan: async () => ({ id: 'p1', owner_id: 'host', title: 'Trip', date: '2099-01-02', end_time: null, end_date: null, location: null, guests_can_invite: true }) as Plan,
  fetchStops: async () => [{ id: 's1', name: 'Cafe', address: '1 King St', time: '10:00:00', day: 1, sort_order: 0 }] as unknown as Stop[],
  fetchRsvps: async () => [], fetchSponsoredVenues: async () => [], fetchPlanCohosts: async () => [] }));

import { DashboardPage } from '../pages/Dashboard';
import { EventChecklist } from './EventChecklist';
import { ChecklistSetting } from './ChecklistSetting';
import { SharedChecklist } from './SharedChecklist';
import { checklistOn, cleanChecklist, cleanSharedItems, setChecklistOn, type ChecklistItem } from '../lib/eventChecklist';

beforeEach(() => {
  localStorage.clear();
  mocks.fetch.mockReset().mockResolvedValue(null);
  mocks.save.mockReset().mockResolvedValue(undefined);
  mocks.shared.mockReset().mockResolvedValue(null);
  mocks.user = 'host';
});

describe('Settings > Advanced settings > Event checklist', () => {
  it('is off by default, and the switch turns it on and off on this device', async () => {
    const user = userEvent.setup();
    expect(checklistOn()).toBe(false);
    render(<ChecklistSetting />);
    const toggle = screen.getByRole('switch', { name: 'Event checklist' });
    expect(toggle).not.toBeChecked();
    await user.click(toggle);
    expect(checklistOn()).toBe(true);
    await user.click(toggle);
    expect(checklistOn()).toBe(false);
  });

  it('with it off, the event page shows no checklist and never reads one', async () => {
    render(<DashboardPage id="p1" />);
    expect(await screen.findByText('Cafe')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add a checklist' })).not.toBeInTheDocument();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('with it on, the host can add a checklist on the event page, and quick taps are all kept', async () => {
    setChecklistOn(true);
    mocks.fetch.mockResolvedValue([{ id: 'a', text: 'Tickets', done: false }, { id: 'b', text: 'Water', done: false }]);
    const user = userEvent.setup();
    render(<DashboardPage id="p1" />);
    await user.click(await screen.findByLabelText('Tickets, done'));
    await user.click(screen.getByLabelText('Water, done'));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(2));
    expect(mocks.save.mock.lastCall![1].every((item: ChecklistItem) => item.done)).toBe(true);
  });
});

describe('the checklist', () => {
  const Host = ({ first = null, canEdit = true }: { first?: ChecklistItem[] | null; canEdit?: boolean }) => {
    const [items, setItems] = useState(first);
    return <EventChecklist items={items} canEdit={canEdit} onSave={async next => { mocks.save(next); setItems(next); }} />;
  };

  it('is only a button until added, then adds, edits, ticks and sorts', async () => {
    const user = userEvent.setup();
    render(<Host />);
    await user.click(screen.getByRole('button', { name: 'Add a checklist' }));
    await user.type(screen.getByLabelText('New checklist item'), 'Tickets{Enter}');
    await user.type(screen.getByLabelText('New checklist item'), 'Water{Enter}');
    await user.click(screen.getByRole('button', { name: 'Edit Water' }));
    const edit = screen.getByRole('textbox', { name: 'Edit Water' });
    await user.clear(edit); await user.type(edit, 'Snacks{Enter}');
    await user.click(screen.getByLabelText('Snacks, done'));
    screen.getByRole('button', { name: /^Reorder Snacks/ }).focus(); await user.keyboard('{ArrowUp}');
    expect(mocks.save.mock.lastCall![0].map((item: ChecklistItem) => [item.text, item.done])).toEqual([['Snacks', true], ['Tickets', false]]);
  });

  it('guests can only read it, and see nothing when there is none', () => {
    const { container, unmount } = render(<Host canEdit={false} />);
    expect(container).toBeEmptyDOMElement();
    unmount();
    render(<Host canEdit={false} first={[{ id: 'a', text: 'Tickets', done: true }]} />);
    expect(screen.getByLabelText('Tickets, done')).toBeDisabled();
    expect(screen.queryByLabelText('New checklist item')).not.toBeInTheDocument();
    expect(cleanChecklist([{ id: 1 }, null, { id: 'a', text: 'Ok' }])).toEqual([{ id: 'a', text: 'Ok', done: false }]);
  });
});

describe('shared checklists (tracker 41)', () => {
  const shared = cleanSharedItems([
    { id: 'h', text: 'Essential', kind: 'heading' },
    { id: 'a', text: 'Water', done: false, takers: [] },
    { id: 'c', text: 'Esky', done: true, contribute: true, takers: [{ name: 'Robert', contributed: true, note: 'A big one', mine: false }] },
  ])!;

  it('a guest sees the shared items on the event page without the setting, and the host never asks for them', async () => {
    mocks.user = 'guest';
    mocks.shared.mockResolvedValue({ items: shared, stopDays: {} });
    render(<DashboardPage id="p1" />);
    expect(await screen.findByText('Esky')).toBeInTheDocument();
    expect(screen.getByText('Essential')).toBeInTheDocument();
    expect(screen.getByText('Got it: Robert')).toBeInTheDocument();
    expect(screen.getByText('Robert: A big one')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 done')).toBeInTheDocument();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('the host and an empty list show no shared view', async () => {
    render(<DashboardPage id="p1" />);
    expect(await screen.findByText('Cafe')).toBeInTheDocument();
    expect(mocks.shared).not.toHaveBeenCalled();
    const { container } = render(<SharedChecklist items={cleanSharedItems([{ id: 'h', text: 'Essential', kind: 'heading' }])!} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("keeps headings, hidden items and 'anyone can tick it' when the host edits in this app", () => {
    expect(cleanChecklist([{ id: 'h', text: 'Optional', done: true, kind: 'heading', contribute: true }, { id: 'b', text: 'Secret', done: false, shared: false }, { id: 'c', text: 'Esky', done: false, contribute: true }]))
      .toEqual([{ id: 'h', text: 'Optional', done: false, kind: 'heading' }, { id: 'b', text: 'Secret', done: false, shared: false }, { id: 'c', text: 'Esky', done: false, contribute: true }]);
    render(<EventChecklist items={[{ id: 'h', text: 'Optional', done: false, kind: 'heading' }, { id: 'a', text: 'Hat', done: false }]} canEdit onSave={async () => undefined} />);
    expect(screen.queryByLabelText('Optional, done')).not.toBeInTheDocument();
    expect(screen.getByText('0 of 1 done')).toBeInTheDocument();
  });
});
