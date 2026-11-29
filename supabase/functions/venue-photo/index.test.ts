import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), limit: vi.fn(), key: vi.fn(), db: vi.fn(), env: {} as Record<string, string> }));
vi.mock('../_shared/auth.ts', () => ({ requireUser: mocks.auth, serviceClient: () => mocks.db() }));
vi.mock('../_shared/ratelimit.ts', () => ({ consumeRateLimit: mocks.limit }));
vi.mock('../_shared/maps.ts', () => ({ getGoogleMapsApiKey: mocks.key }));

const STAGING_URL = 'https://crpkzysdtnoomzimibhe.supabase.co';
let handler: (req: Request) => Promise<Response>;
const request = (body: unknown) => handler(new Request('http://localhost/venue-photo', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}));
const mediaOk = () => vi.stubGlobal('fetch', vi.fn()
  .mockResolvedValueOnce(Response.json({ places: [{ photos: [{ name: 'places/p1/photos/x' }] }] }))
  .mockResolvedValueOnce(Response.json({ photoUri: 'https://lh3.example/photo.jpg' })));

/** `placeId`: the save is linked to a shared venue with this Google id. */
const database = (placeId: string | null) => ({
  from: (table: string) => ({
    select: (columns: string) => {
      const row = table === 'venues' ? { google_place_id: placeId }
        : columns === 'venue_id' ? { venue_id: placeId ? 'shared-1' : null }
        : { id: 'v1', name: 'Test Cafe', address: '1 Test St', photo_url: null, photo_checked_at: null };
      const query = { eq: () => query, maybeSingle: async () => ({ data: row }) };
      return query;
    },
    update: () => ({ eq: async () => ({ error: null }) }),
  }),
});

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  mocks.env = {};
  vi.stubGlobal('Deno', { env: { get: (key: string) => mocks.env[key] ?? '' }, serve: (fn: typeof handler) => { handler = fn; } });
  mocks.auth.mockResolvedValue({ ok: true, user: { id: 'user-1' } });
  mocks.limit.mockResolvedValue({ allowed: true, retryAfter: 0 });
  mocks.key.mockResolvedValue('server-secret');
  mocks.db.mockReturnValue(database(null));
  await import('./index');
});

describe('venue-photo API key handling', () => {
  it('sends the Google key in a header and never in the photo URL', async () => {
    mediaOk();
    const response = await request({ venue_id: 'v1' });
    expect(response.status).toBe(200);
    const [mediaUrl, mediaInit] = vi.mocked(fetch).mock.calls[1] as [string, RequestInit];
    expect(mediaUrl).not.toContain('server-secret');
    expect(mediaUrl).not.toContain('key=');
    expect(new Headers(mediaInit.headers).get('X-Goog-Api-Key')).toBe('server-secret');
    expect(await response.json()).toEqual({ url: 'https://lh3.example/photo.jpg' });
  });

  it('on staging, uses the function environment key and not the database table', async () => {
    mocks.env = { SUPABASE_URL: STAGING_URL, GOOGLE_MAPS_API_KEY: 'staging-key' };
    mediaOk();
    expect((await request({ venue_id: 'v1' })).status).toBe(200);
    expect(mocks.key).not.toHaveBeenCalled();
    const [, searchInit] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(new Headers(searchInit.headers).get('X-Goog-Api-Key')).toBe('staging-key');
  });

  it('on staging with no key, fails closed without calling Google or the database table, and leaks no key', async () => {
    mocks.env = { SUPABASE_URL: STAGING_URL };
    vi.stubGlobal('fetch', vi.fn());
    const response = await request({ venue_id: 'v1' });
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain('key');
    expect(mocks.key).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('venue-photo for a save linked to a Google place', () => {
  const urls = () => vi.mocked(fetch).mock.calls.map(([url]) => String(url));

  it('asks Place Details for the photos only, with no paid search', async () => {
    mocks.db.mockReturnValue(database('ChIJ_linked_place'));
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json({ photos: [{ name: 'places/p1/photos/x' }] }))
      .mockResolvedValueOnce(Response.json({ photoUri: 'https://lh3.example/photo.jpg' })));
    expect(await (await request({ venue_id: 'v1' })).json()).toEqual({ url: 'https://lh3.example/photo.jpg' });
    expect(urls()[0]).toBe('https://places.googleapis.com/v1/places/ChIJ_linked_place');
    expect(urls().join()).not.toContain('searchText');
    const [, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(new Headers(init.headers).get('X-Goog-FieldMask')).toBe('photos');
  });

  it('stops there when the place has no photos', async () => {
    mocks.db.mockReturnValue(database('ChIJ_linked_place'));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({})));
    expect(await (await request({ venue_id: 'v1' })).json()).toEqual({ url: null });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('searches by name when the stored place id no longer works', async () => {
    mocks.db.mockReturnValue(database('ChIJ_outdated_place'));
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 404 }))
      .mockResolvedValueOnce(Response.json({ places: [{ photos: [{ name: 'places/p2/photos/y' }] }] }))
      .mockResolvedValueOnce(Response.json({ photoUri: 'https://lh3.example/other.jpg' })));
    expect(await (await request({ venue_id: 'v1' })).json()).toEqual({ url: 'https://lh3.example/other.jpg' });
    expect(urls()[1]).toContain('searchText');
  });
});
