import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Plan, Stop } from '../lib/supabase';

const mocks = vi.hoisted(() => ({ settings: {} as Record<string, unknown>, update: vi.fn(), extras: vi.fn(), shared: vi.fn(), mark: vi.fn(), user: 'guest' }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ session: { user: { id: mocks.user } }, displayName: 'Sam', subscriptionTier: 'free', premiumUnlocked: true }) }));
vi.mock('../lib/mdSettings', async original => ({ ...(await original<object>()), useMdSettings: () => ({ settings: mocks.settings, update: mocks.update, error: '' }) }));
vi.mock('../lib/mdPlanExtras', async original => ({ ...(await original<object>()), fetchPlanExtras: mocks.extras, fetchSharedExtras: mocks.shared, markChecklistItem: mocks.mark }));
vi.mock('./InviteFriendsModal', () => ({ InviteFriendsModal: () => null }));
vi.mock('./EventShareSheet', () => ({ EventShareSheet: () => null }));
vi.mock('./AddToCalendar', () => ({ AddToCalendar: () => null }));
vi.mock('./CheckItOut', () => ({ CheckItOut: () => null }));
vi.mock('../lib/supabase', async original => ({ ...(await original<object>()),
  fetchPlan: async () => ({ id: 'p1', owner_id: 'host', title: 'Camping', date: '2099-01-02', end_time: null, end_date: null, location: null, guests_can_invite: true }) as Plan,
  fetchStops: async () => [{ id: 's1', name: 'Campsite', address: '1 Bush Rd', time: '10:00:00', day: 1, sort_order: 0 }] as unknown as Stop[],
  fetchRsvps: async () => [], fetchSponsoredVenues: async () => [], fetchPlanCohosts: async () => [] }));

import { MdChecklist } from './MdChecklist';
import { DashboardPage } from '../pages/Dashboard';
import { checklistShareText } from '../lib/mdChecklist';
import { cleanSharedItems, type ChecklistItem, type ChecklistMark } from '../lib/eventChecklist';
import { cleanSettings, EMPTY_SETTINGS } from '../lib/mdSettings';

const shared = () => cleanSharedItems([
  { id: 'h', text: 'Essential', kind: 'heading' },
  { id: 'a', text: 'Water', done: false, takers: [] },
  { id: 'c', text: 'Esky', done: true, contribute: true, takers: [{ name: 'Robert', contributed: true, note: 'A big one', mine: false }] },
])!;

beforeEach(() => {
  mocks.settings = { ...EMPTY_SETTINGS };
  mocks.update.mockReset().mockResolvedValue(undefined);
  mocks.mark.mockReset().mockResolvedValue(undefined);
  mocks.extras.mockReset().mockResolvedValue({ checklist: null, stopEnds: {} });
  mocks.shared.mockReset().mockResolvedValue({ items: shared(), stopEnds: {} });
  mocks.user = 'guest';
});

const Host = ({ first = [], onMark }: { first?: ChecklistItem[]; onMark?: (id: string, mark: ChecklistMark) => Promise<void> }) => {
  const [items, setItems] = useState<ChecklistItem[] | null>(first);
  return <><MdChecklist items={items} view="page" canEdit owner="host" onMark={onMark} shared={shared()} onSave={async next => setItems(next)} />
    <output data-testid="saved">{JSON.stringify(items)}</output></>;
};
const saved = () => JSON.parse(screen.getByTestId('saved').textContent!) as ChecklistItem[];

describe('tracker 41: shared checklists', () => {
  it('the host adds headings, hides an item from guests and lets anyone tick another', async () => {
    const user = userEvent.setup();
    render(<Host />);
    await user.type(screen.getByLabelText('New checklist item'), 'Essential');
    await user.click(screen.getByRole('button', { name: 'Add as a heading' }));
    await user.type(screen.getByLabelText('New checklist item'), 'Esky{Enter}');
    await user.type(screen.getByLabelText('New checklist item'), 'Present{Enter}');
    expect(screen.queryByLabelText('Essential, done')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Options for Present' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('switch', { name: 'Guests can see it' }));
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Options for Esky' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('switch', { name: 'Anyone can tick it' }));
    expect(saved().map(({ text, kind, shared, contribute }) => ({ text, kind, shared, contribute }))).toEqual([
      { text: 'Essential', kind: 'heading' }, { text: 'Esky', contribute: true }, { text: 'Present', shared: false }]);
  });

  it("the host's tick on an 'anyone can tick it' item says they've got it, and shows who else has", async () => {
    const user = userEvent.setup();
    render(<Host first={[{ id: 'c', text: 'Esky', done: false, contribute: true }, { id: 'a', text: 'Water', done: false }]} onMark={mocks.mark} />);
    expect(screen.getByText('Got it: Robert')).toBeInTheDocument();
    await user.click(screen.getByLabelText('Esky, done'));
    expect(mocks.mark).toHaveBeenCalledWith('c', { done: true, note: null, noteShared: false });
    await user.click(screen.getByLabelText('Water, done'));
    expect(saved().find(item => item.id === 'a')!.done).toBe(true);
  });

  it('a guest ticks for themselves, takes an item and adds a note they keep to themselves', async () => {
    const user = userEvent.setup();
    render(<MdChecklist items={null} view="page" canEdit={false} owner="guest" shared={shared()} onMark={mocks.mark} onSave={async () => undefined} />);
    expect(screen.getByText('Essential')).toBeInTheDocument();
    expect(screen.getByText('Robert: A big one')).toBeInTheDocument();
    await user.click(screen.getByLabelText('Esky, done'));
    expect(mocks.mark).toHaveBeenLastCalledWith('c', { done: true, note: null, noteShared: false });
    await user.click(screen.getByRole('button', { name: 'Water: details and notes' }));
    const window = within(screen.getByRole('dialog'));
    await user.type(window.getByLabelText('Your note'), 'Two bottles');
    await user.click(window.getByRole('checkbox', { name: 'Share my note with others' }));
    await user.click(window.getByRole('button', { name: 'Save note' }));
    expect(mocks.mark).toHaveBeenLastCalledWith('a', { done: false, note: 'Two bottles', noteShared: false });
  });

  it('saves a template and starts a new checklist from it', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Host first={[{ id: 'h', text: 'Essential', done: false, kind: 'heading' }, { id: 'a', text: 'Tent', done: true, contribute: true }]} />);
    await user.click(screen.getByRole('button', { name: 'Save as template' }));
    const name = screen.getByLabelText('Template name');
    await user.clear(name); await user.type(name, 'Camping');
    await user.click(screen.getByRole('button', { name: 'Save template' }));
    const template = mocks.update.mock.lastCall![0].checklistTemplates[0];
    expect(template.name).toBe('Camping');
    expect(template.items.map((i: ChecklistItem) => [i.text, i.done, i.kind, i.contribute])).toEqual([['Essential', false, 'heading', undefined], ['Tent', false, undefined, true]]);
    unmount();

    mocks.settings = cleanSettings({ ...EMPTY_SETTINGS, checklistTemplates: [template] });
    const save = vi.fn().mockResolvedValue(undefined);
    render(<MdChecklist items={null} view="page" canEdit owner="host" onSave={save} />);
    await user.click(screen.getByRole('button', { name: 'Add a checklist' }));
    await user.click(screen.getByRole('button', { name: /Camping/ }));
    const made = save.mock.lastCall![0] as ChecklistItem[];
    expect(made.map(i => i.text)).toEqual(['Essential', 'Tent']);
    expect(made[1].id).not.toBe('a');
  });

  it('Share checklist writes only the shared items, under their headings', () => {
    expect(checklistShareText('Camping', [{ id: 'h', text: 'Essential', done: false, kind: 'heading' }, { id: 'x', text: 'Secret', done: false, shared: false }, ...shared().slice(1)], 'https://theunsaved.app/p'))
      .toBe('Camping checklist\n\nEssential\n☐ Water\n☑ Esky (got it: Robert)\n\nhttps://theunsaved.app/p');
  });

  it("on the event page a guest gets the shared items, and their tick is saved as their own", async () => {
    mocks.settings = { ...EMPTY_SETTINGS, features: { eventChecklist: true }, checklistView: 'page' };
    const user = userEvent.setup();
    render(<DashboardPage id="p1" checklistView="page" />);
    await user.click(await screen.findByLabelText('Water, done'));
    await waitFor(() => expect(mocks.mark).toHaveBeenCalledWith('p1', 'a', { done: true, note: null, noteShared: false }));
    expect(mocks.extras).not.toHaveBeenCalled();
  });

  it("a guest without MD's checklist switch still sees the shared items, read-only", async () => {
    render(<DashboardPage id="p1" />);
    expect(await screen.findByText('Got it: Robert')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Water, done' })).not.toBeInTheDocument();
  });
});
