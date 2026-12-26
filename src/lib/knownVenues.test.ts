import { afterEach, describe, expect, it, vi } from 'vitest';
import { venuesForNames } from './knownVenues';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('./supabase', () => ({ supabase: { rpc } }));

afterEach(() => vi.resetAllMocks());

const westwood = { id: 'venue-westwood', name: 'Westwood', address: '245 Australia St, Newtown NSW 2042', suburb: 'Newtown',
  lat: -33.89, lon: 151.17, category: 'cafe' };

describe('venuesForNames (3 Dec 2026)', () => {
  it('asks for each venue the AI read and answers in the same order', async () => {
    rpc.mockResolvedValue({ data: [null, { ...westwood, sure: true }], error: null });
    const found = await venuesForNames([{ name: 'New Place', address: '1 New St' }, { name: 'Westwood' }]);
    expect(rpc).toHaveBeenCalledWith('venues_for_names',
      { p_venues: [{ name: 'New Place', address: '1 New St' }, { name: 'Westwood', address: '' }] });
    expect(found).toEqual([null, { ...westwood, sure: true }]);
  });

  it('asks for at most 10 venues, and nothing when there are none', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await venuesForNames(Array.from({ length: 12 }, (_, index) => ({ name: `Venue ${index}` })));
    expect(rpc.mock.calls[0][1].p_venues).toHaveLength(10);
    rpc.mockClear();
    expect(await venuesForNames([])).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('ignores anything that is not a venue, and treats a missing "sure" as not sure', async () => {
    rpc.mockResolvedValue({ data: [{ id: 1 }, { ...westwood }], error: null });
    expect(await venuesForNames([{ name: 'A' }, { name: 'Westwood' }])).toEqual([null, { ...westwood, sure: false }]);
  });

  it('throws when the lookup fails, so the caller can carry on without it', async () => {
    rpc.mockResolvedValue({ data: null, error: new Error('not deployed') });
    await expect(venuesForNames([{ name: 'Westwood' }])).rejects.toThrow('not deployed');
  });
});
