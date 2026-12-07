import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const data = vi.hoisted(() => ({
  createPlan: vi.fn(),
  createStops: vi.fn(),
  extract: vi.fn(),
  search: vi.fn(),
  save: vi.fn(),
}));
vi.mock('../lib/supabase', async original => ({ ...(await original<typeof import('../lib/supabase')>()), createPlan: data.createPlan, createStops: data.createStops }));
vi.mock('../lib/textExtract', async original => ({ ...(await original<typeof import('../lib/textExtract')>()), extractFromText: data.extract }));
vi.mock('../lib/apiKeys', async original => ({ ...(await original<typeof import('../lib/apiKeys')>()), searchGooglePlaces: data.search }));
vi.mock('../lib/aiSave', async original => ({ ...(await original<typeof import('../lib/aiSave')>()), saveSharedVenue: data.save }));
vi.mock('../lib/geolocation', () => ({ quietLocation: async () => null }));
vi.mock('../lib/attemptId', () => ({ attemptIdFor: async () => 'attempt' }));
vi.mock('../lib/invite', async original => ({ ...(await original<typeof import('../lib/invite')>()), getShareUrl: (id: string) => `https://app.test/#/plan/${id}/rsvp` }));

import { PasteTextDialog, QuickEventDialog } from './MdQuickActions';

describe("MD's quick event and paste text", () => {
  beforeEach(() => { localStorage.clear(); Object.values(data).forEach(mock => mock.mockReset()); });

  it('creates an event with no venue and builds the Quick Share message with its link', async () => {
    data.createPlan.mockResolvedValue({ id: 'p1', title: 'Lunch with family', date: '2026-12-13' });
    data.createStops.mockResolvedValue([{ id: 's1', name: "Sister's place", address: "Sister's place", time: '12:00', sort_order: 0 }]);
    render(<QuickEventDialog initial={{ title: '', date: '2026-12-13', startTime: '12:00', endTime: '', where: '', address: '' }} onClose={() => {}} onOpenPlan={() => {}} />);
    fireEvent.change(screen.getByLabelText(/Event name/), { target: { value: 'Lunch with family' } });
    fireEvent.change(screen.getByLabelText(/^Where/), { target: { value: "Sister's place" } });
    fireEvent.click(screen.getByRole('button', { name: 'Create event' }));
    expect(await screen.findByText('Event created')).toBeTruthy();
    expect(data.createPlan.mock.calls[0][0]).toMatchObject({ title: 'Lunch with family', date: '2026-12-13', location: "Sister's place" });
    expect(data.createStops.mock.calls[0][1][0]).toMatchObject({ name: "Sister's place", time: '12:00' });
    expect(screen.getByText(/https:\/\/app\.test\/#\/plan\/p1\/rsvp/).textContent).toContain('Lunch with family');
  });

  it("shows the AI's best guess even when Google finds nothing, and hands the details to a plan", async () => {
    data.extract.mockResolvedValue({ title: 'Tongs & family Xmas', isEvent: true, date: '2026-12-19', startTime: '14:00', endTime: '18:00',
      venueName: 'Star Residence Apartment', address: '', type: 'other', notes: 'BYO' });
    data.search.mockResolvedValue([]);
    const onPlan = vi.fn();
    render(<PasteTextDialog onClose={() => {}} onSaved={() => {}} onPlan={onPlan} />);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Tongs & family Xmas is on 19/12 from 2-6pm at the Star Residence Apartment' } });
    fireEvent.click(screen.getByRole('button', { name: /Read details/ }));
    expect(await screen.findByText("AI's best guess")).toBeTruthy();
    expect((screen.getByLabelText('Venue or place') as HTMLInputElement).value).toBe('Star Residence Apartment');
    expect(screen.getByText(/Not checked on Google/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Save venue' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Create plan' }));
    await waitFor(() => expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ title: 'Tongs & family Xmas', date: '2026-12-19', startTime: '14:00', where: 'Star Residence Apartment' })));
  });
});
