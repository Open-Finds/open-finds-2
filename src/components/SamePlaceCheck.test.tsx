import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { SavedVenue } from '../lib/supabase';

const fetchSavedVenues = vi.fn();
const updateSavedVenue = vi.fn();
vi.mock('../lib/supabase', () => ({
  fetchSavedVenues: () => fetchSavedVenues(),
  updateSavedVenue: (...args: unknown[]) => updateSavedVenue(...args),
}));

import { useSamePlaceCheck, type SamePlaceCandidate } from './SamePlaceCheck';

const old = { id: 'old', name: 'Taco Supremo', address: '27 Glebe Point Road, Glebe', lat: null, lon: null, venue_id: null, user_id: 'me', created_at: '2026-12-01' } as SavedVenue;
const fresh = { id: 'new', name: 'TACO SUPREMO', address: '27 Glebe Point Rd, Glebe NSW 2037', lat: -33.88, lon: 151.19, venue_id: 'v', user_id: 'me', created_at: '2026-12-20' } as SavedVenue;

function Harness({ candidate, save }: { candidate: SamePlaceCandidate; save: () => Promise<SavedVenue> }) {
  const check = useSamePlaceCheck();
  const [result, setResult] = useState('');
  return <>
    <button type="button" onClick={async () => { const row = await check.guard(candidate, save); setResult(row ? row.id : 'nothing'); }}>Save</button>
    <p>result: {result}</p>
    {check.window}
  </>;
}

const google: SamePlaceCandidate = { name: fresh.name, address: fresh.address, lat: fresh.lat, lon: fresh.lon, verified: true };

describe('AI Save: Already saved?', () => {
  beforeEach(() => { fetchSavedVenues.mockReset(); updateSavedVenue.mockReset(); });

  it('asks before saving a place that is already saved under another address (the Taco Supremo duplicate)', async () => {
    fetchSavedVenues.mockResolvedValue([old]);
    const save = vi.fn().mockResolvedValue({ ...old, ...fresh, id: 'old' });
    render(<Harness candidate={google} save={save} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Already saved?')).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Same place, update mine' }));
    await waitFor(() => expect(screen.getByText('result: old')).toBeInTheDocument());
    // The old save gets Google's details first, so the save that follows links it instead of copying it.
    expect(updateSavedVenue).toHaveBeenCalledWith('old', { name: fresh.name, address: fresh.address, lat: fresh.lat, lon: fresh.lon });
    expect(updateSavedVenue.mock.invocationCallOrder[0]).toBeLessThan(save.mock.invocationCallOrder[0]);
  });

  it('"Different place" saves a new one', async () => {
    fetchSavedVenues.mockResolvedValue([old]);
    const save = vi.fn().mockResolvedValue(fresh);
    render(<Harness candidate={google} save={save} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Different place, save it' }));
    await waitFor(() => expect(screen.getByText('result: new')).toBeInTheDocument());
    expect(updateSavedVenue).not.toHaveBeenCalled();
  });

  it('an unchecked venue offers to keep the saved one, and saves nothing', async () => {
    fetchSavedVenues.mockResolvedValue([fresh]);
    const save = vi.fn();
    render(<Harness candidate={{ name: 'Taco Supremo', address: '27 Glebe Point Road, Glebe', verified: false }} save={save} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Same place, keep mine' }));
    await waitFor(() => expect(screen.getByText('result: new')).toBeInTheDocument());
    expect(save).not.toHaveBeenCalled();
  });

  it('another branch saves without asking', async () => {
    fetchSavedVenues.mockResolvedValue([{ ...old, name: "McDonald's Bankstown", address: '68 Rickard Rd, Bankstown NSW 2200', lat: -33.918, lon: 151.033 }]);
    const save = vi.fn().mockResolvedValue(fresh);
    render(<Harness candidate={{ name: "McDonald's Liverpool", address: '1 Macquarie St, Liverpool NSW 2170', lat: -33.92, lon: 150.924, verified: true }} save={save} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByText('result: new')).toBeInTheDocument());
    expect(screen.queryByText('Already saved?')).not.toBeInTheDocument();
  });

  it('still saves when the saved list cannot be read', async () => {
    fetchSavedVenues.mockRejectedValue(new Error('offline'));
    const save = vi.fn().mockResolvedValue(fresh);
    render(<Harness candidate={google} save={save} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByText('result: new')).toBeInTheDocument());
  });
});
