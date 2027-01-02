import { beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rows: [] as unknown[], rpc: vi.fn(), insert: vi.fn(), update: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: { user: { id: 'me' } } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    rpc: db.rpc,
    from: () => ({
      select: () => ({ order: async () => ({ data: db.rows, error: null }) }),
      insert: (row: object) => { db.insert(row); return { select: () => ({ single: async () => ({ data: { id: 'unlinked', ...row }, error: null }) }) }; },
      update: (row: object) => { db.update(row); return { eq: () => ({ select: () => ({ maybeSingle: async () => ({ data: { id: 'linked', venue_id: 'shared-1', ...row }, error: null }) }) }) }; },
    }),
  }),
}));
import { copyVenueToLibrary } from './supabase';

const venue = { name: 'Cafe', address: '1 Main St', type: 'food' as const, link: 'https://www.instagram.com/reel/abc', lat: 1, lon: 2, tags: ['category:cafe'], photo_url: 'https://lh3.googleusercontent.com/x', venue_id: 'shared-1' };
beforeEach(() => { vi.clearAllMocks(); db.rows = []; db.rpc.mockResolvedValue({ data: { id: 'linked', venue_id: 'shared-1' }, error: null }); });

// Regression: a save made from a shared venue page was not linked to the shared venue.
it('links a save from a shared page to the shared venue, keeping its photo so none is looked up again', async () => {
  const { venue: saved, existed } = await copyVenueToLibrary(venue, null);
  expect(db.rpc).toHaveBeenCalledWith('save_known_venue', { p_venue: 'shared-1', p_link: venue.link, p_type: 'food' });
  expect(saved).toMatchObject({ id: 'linked', venue_id: 'shared-1', photo_url: venue.photo_url });
  expect(existed).toBe(false);
  expect(db.insert).not.toHaveBeenCalled();
});

it('uses my linked save when I have one, even if I renamed it', async () => {
  db.rows = [{ ...venue, id: 'mine', name: 'Our cafe' }];
  await expect(copyVenueToLibrary(venue, null)).resolves.toMatchObject({ venue: { id: 'mine' }, existed: true });
  expect(db.rpc).not.toHaveBeenCalled();
});

it('links my older unlinked save without changing its tags or photo', async () => {
  db.rows = [{ ...venue, id: 'linked', venue_id: null }];
  await expect(copyVenueToLibrary(venue, null)).resolves.toMatchObject({ venue: { venue_id: 'shared-1' }, existed: true });
  expect(db.update).not.toHaveBeenCalled();
});

it('still saves, unlinked, when the server does not know the venue or there is no shared one', async () => {
  db.rpc.mockResolvedValue({ data: null, error: { code: '22023' } });
  await expect(copyVenueToLibrary(venue, null)).resolves.toMatchObject({ venue: { id: 'unlinked' }, existed: false });
  db.rpc.mockClear();
  await copyVenueToLibrary({ ...venue, venue_id: null }, null);
  expect(db.rpc).not.toHaveBeenCalled();
  expect(db.insert).toHaveBeenCalledTimes(2);
  expect(db.insert.mock.calls[0][0]).not.toHaveProperty('venue_id');
});
