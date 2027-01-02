import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), limit: vi.fn(), key: vi.fn(), db: vi.fn(), token: vi.fn(), env: {} as Record<string, string> }));
vi.mock('../_shared/venueToken.ts', () => ({ verifyVenueToken: mocks.token, verifyPhotoToken: mocks.token }));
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
const database = (placeId: string | null, picture?: string) => ({
  from: (table: string) => ({
    select: (columns: string) => {
      const row = table === 'place_covers' ? (picture ? { url: picture } : null)
        : table === 'venues' ? { id: 'shared-1', google_place_id: placeId }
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

describe('venue-photo for a Quick Share link', () => {
  const stored = 'https://lh3.googleusercontent.com/saved';
  const share = (options: { snapshot?: Record<string, unknown> | null; savedPhoto?: string } = {}) => {
    const updates: unknown[] = [];
    const filters: string[] = [];
    const snapshot = options.snapshot === undefined ? { name: 'Test Cafe', address: '1 Test St' } : options.snapshot;
    mocks.db.mockReturnValue({
      from: (table: string) => {
        const row = table === 'venue_recommendations' ? (snapshot && { snapshot })
          : (options.savedPhoto ? { photo_url: options.savedPhoto } : null);
        const query = {
          eq: (column: string, value: string) => { filters.push(`${table}.${column}=${value}`); return query; },
          not: () => query, limit: () => query, maybeSingle: async () => ({ data: row }),
        };
        const write = { eq: () => write, then: (done: (v: unknown) => void) => done({ error: null }) };
        return { select: () => query, update: (value: unknown) => { updates.push(value); return write; } };
      },
    });
    return { updates, filters };
  };
  const google = () => vi.fn()
    .mockResolvedValueOnce(Response.json({ photos: [{ name: 'places/p1/photos/x' }] }))
    .mockResolvedValueOnce(Response.json({ photoUri: 'https://lh3.example/photo.jpg' }));

  it('only works on a link the caller published', async () => {
    const { updates, filters } = share({ snapshot: null });
    vi.stubGlobal('fetch', vi.fn());
    expect((await request({ recommendation_id: 'r1' })).status).toBe(404);
    expect(filters).toContain('venue_recommendations.publisher_id=user-1');
    expect(fetch).not.toHaveBeenCalled();
    expect(updates).toEqual([]);
  });

  it('uses the signed Google place, with no paid search, and stores the photo', async () => {
    const { updates } = share();
    mocks.token.mockResolvedValue({ google_place_id: 'ChIJ_checked_place', name: 'Test Cafe', address: '1 Test St' });
    vi.stubGlobal('fetch', google());
    expect(await (await request({ recommendation_id: 'r1', venue_token: 't' })).json()).toEqual({ url: 'https://lh3.example/photo.jpg' });
    expect(mocks.token).toHaveBeenCalledWith('t', 'user-1');
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain('/places/ChIJ_checked_place');
    expect(updates).toEqual([{ snapshot: { name: 'Test Cafe', address: '1 Test St', photo_url: 'https://lh3.example/photo.jpg' } }]);
  });

  it('searches for the published name and address when the signed place is a different one', async () => {
    share();
    mocks.token.mockResolvedValue({ google_place_id: 'ChIJ_another_place', name: 'Elsewhere', address: '9 Other Rd' });
    mediaOk();
    await request({ recommendation_id: 'r1', venue_token: 't', name: 'Injected' });
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toContain('searchText');
    expect(JSON.parse(String(init.body)).textQuery).toBe('Test Cafe 1 Test St');
  });

  it('reuses the photo from the caller’s own save without paying Google', async () => {
    share({ savedPhoto: stored });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 200 })));
    expect(await (await request({ recommendation_id: 'r1' })).json()).toEqual({ url: stored });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(mocks.limit).not.toHaveBeenCalled();
  });

  it('does not look again for a place already found to have no photo', async () => {
    share({ snapshot: { name: 'Test Cafe', address: '1 Test St', photo_url: null } });
    vi.stubGlobal('fetch', vi.fn());
    expect(await (await request({ recommendation_id: 'r1' })).json()).toEqual({ url: null });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('stops at the hourly limit', async () => {
    share();
    mocks.limit.mockResolvedValue({ allowed: false, retryAfter: 60 });
    vi.stubGlobal('fetch', vi.fn());
    expect((await request({ recommendation_id: 'r1' })).status).toBe(429);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('venue-photo for a Quick Find Google place', () => {
  const google = () => vi.fn()
    .mockResolvedValueOnce(Response.json({ photos: [{ name: 'places/p1/photos/x' }] }))
    .mockResolvedValueOnce(Response.json({ photoUri: 'https://lh3.example/photo.jpg' }));

  it('looks up the signed place by id, with no paid search, and stores nothing', async () => {
    // Only read, for a picture of the place's own.
    const db = database('ChIJ_other'), update = vi.fn();
    mocks.db.mockReturnValue({ from: (table: string) => ({ ...db.from(table), update }) });
    mocks.token.mockResolvedValue({ google_place_id: 'ChIJ_quick_place', name: 'New Cafe', address: '9 New St' });
    vi.stubGlobal('fetch', google());
    expect(await (await request({ venue_token: 't' })).json()).toEqual({ url: 'https://lh3.example/photo.jpg' });
    expect(mocks.token).toHaveBeenCalledWith('t', 'user-1');
    const urls = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    expect(urls[0]).toContain('/places/ChIJ_quick_place');
    expect(urls.some((url) => url.includes('searchText'))).toBe(false);
    expect(update).not.toHaveBeenCalled();
  });

  it('refuses a token that is forged, expired or issued to someone else', async () => {
    mocks.token.mockResolvedValue(null);
    vi.stubGlobal('fetch', vi.fn());
    expect((await request({ venue_token: 'forged' })).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
    expect(mocks.limit).not.toHaveBeenCalled();
  });

  const quickPlace = () => mocks.token.mockResolvedValue({ google_place_id: 'ChIJ_quick_place', name: 'New Cafe', address: '9 New St' });

  it('counts Quick Find cards against a daily limit of 150 that fails closed', async () => {
    quickPlace();
    vi.stubGlobal('fetch', google());
    expect((await request({ venue_token: 't', quick_find: true })).status).toBe(200);
    expect(mocks.limit).toHaveBeenCalledWith('venue-photo', 'user-1', 200, 3600);
    expect(mocks.limit).toHaveBeenCalledWith('quick-find-photo', 'user-1', 150, 86400, { failClosed: true });
  });

  const stamped = (photo: unknown) => mocks.token.mockResolvedValue({ google_place_id: 'ChIJ_quick_place', name: 'New Cafe', address: '9 New St', photo });

  it('uses the photo named in the stamp, skipping the place lookup', async () => {
    stamped({ name: 'places/p1/photos/stamped', by: 'Sam Lee', uri: '//maps.google.com/maps/contrib/123' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ photoUri: 'https://lh3.example/photo.jpg' })));
    expect(await (await request({ venue_token: 't', quick_find: true })).json()).toEqual({
      url: 'https://lh3.example/photo.jpg', credit: { name: 'Sam Lee', uri: 'https://maps.google.com/maps/contrib/123' },
    });
    expect(vi.mocked(fetch).mock.calls.map(([url]) => String(url))).toEqual([expect.stringContaining('/places/p1/photos/stamped/media')]);
  });

  it('looks the place up when the stamped photo name no longer works', async () => {
    stamped({ name: 'places/p1/photos/old', by: 'Sam Lee', uri: null });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(null, { status: 400 }))
      .mockResolvedValueOnce(Response.json({ photos: [{ name: 'places/p1/photos/new', authorAttributions: [{ displayName: 'Ana' }] }] }))
      .mockResolvedValueOnce(Response.json({ photoUri: 'https://lh3.example/new.jpg' })));
    expect(await (await request({ venue_token: 't', quick_find: true })).json()).toEqual({ url: 'https://lh3.example/new.jpg', credit: { name: 'Ana', uri: null } });
  });

  it('asks Google nothing for a place already known to have no photo', async () => {
    stamped(null);
    vi.stubGlobal('fetch', vi.fn());
    expect(await (await request({ venue_token: 't', quick_find: true })).json()).toEqual({ url: null });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('calls Google for nothing once the daily limit is reached', async () => {
    quickPlace();
    mocks.limit.mockImplementation(async (bucket: string) => ({ allowed: bucket !== 'quick-find-photo', retryAfter: 60 }));
    vi.stubGlobal('fetch', vi.fn());
    const response = await request({ venue_token: 't', quick_find: true });
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ url: null });
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([['admin', 200], ['manager', 429], [null, 429]])('past the daily limit, role %s gets %i', async (role, status) => {
    quickPlace();
    mocks.limit.mockImplementation(async (bucket: string) => ({ allowed: bucket !== 'quick-find-photo', retryAfter: 60 }));
    const query = { eq: vi.fn(() => query), maybeSingle: async () => ({ data: { role } }) };
    mocks.db.mockReturnValue({ from: () => ({ select: () => query }) });
    vi.stubGlobal('fetch', google());
    expect((await request({ venue_token: 't', quick_find: true })).status).toBe(status);
    expect(query.eq).toHaveBeenCalledWith('id', 'user-1');
  });

  it("leaves AI Save's photos out of Quick Find's daily limit", async () => {
    quickPlace();
    vi.stubGlobal('fetch', google());
    await request({ venue_token: 't' });
    expect(mocks.limit.mock.calls.map(([bucket]) => bucket)).toEqual(['venue-photo']);
  });

  it("returns the photographer's name, with a link only when it is Google's", async () => {
    const taken = (uri: string) => vi.fn()
      .mockResolvedValueOnce(Response.json({ photos: [{ name: 'places/p1/photos/x', authorAttributions: [{ displayName: 'Sam Lee', uri }] }] }))
      .mockResolvedValueOnce(Response.json({ photoUri: 'https://lh3.example/photo.jpg' }));
    quickPlace();
    vi.stubGlobal('fetch', taken('//maps.google.com/maps/contrib/123'));
    expect(await (await request({ venue_token: 't' })).json()).toEqual({
      url: 'https://lh3.example/photo.jpg', credit: { name: 'Sam Lee', uri: 'https://maps.google.com/maps/contrib/123' },
    });
    vi.stubGlobal('fetch', taken('https://google.com.evil.example/x'));
    expect((await (await request({ venue_token: 't' })).json()).credit).toEqual({ name: 'Sam Lee', uri: null });
  });

  it('stops at the hourly limit', async () => {
    mocks.token.mockResolvedValue({ google_place_id: 'ChIJ_quick_place', name: 'New Cafe', address: '9 New St' });
    mocks.limit.mockResolvedValue({ allowed: false, retryAfter: 60 });
    vi.stubGlobal('fetch', vi.fn());
    expect((await request({ venue_token: 't' })).status).toBe(429);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('venue-photo for a place with somebody’s own photo as its picture (founder, 27 Dec 2026)', () => {
  const picture = 'https://crpkzysdtnoomzimibhe.supabase.co/storage/v1/object/public/place-photos/shared-1/a.jpg';
  beforeEach(() => { mocks.db.mockReturnValue(database('ChIJ_linked_place', picture)); vi.stubGlobal('fetch', vi.fn()); });

  it('gives it for a save, also when asked to look again, and pays Google nothing', async () => {
    expect(await (await request({ venue_id: 'v1' })).json()).toEqual({ url: picture });
    expect(await (await request({ venue_id: 'v1', refresh: true })).json()).toEqual({ url: picture });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('gives it on a Quick Find card, even past the daily limit', async () => {
    mocks.token.mockResolvedValue({ google_place_id: 'ChIJ_linked_place', name: 'Test Cafe', address: '1 Test St' });
    mocks.limit.mockResolvedValue({ allowed: false, retryAfter: 60 });
    expect(await (await request({ venue_token: 'signed', quick_find: true })).json()).toEqual({ url: picture });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('venue-photo for a place in For you (founder, 28 Dec 2026)', () => {
  const id = '65650000-0000-4000-8000-000000000101', url = 'https://lh3.googleusercontent.com/new';
  type Row = { url: string | null; by_name: string | null; by_link: string | null; checked_at: string } | null;
  let kept: Row, claim: boolean, wrote: unknown[], venue: Record<string, unknown> | null, shown: boolean;
  const shared = () => ({ from: (table: string) => {
    let act = 'read', body: unknown;
    const done = () => {
      if (act === 'claim') return { data: claim ? [{ place_id: id }] : [] };
      if (act === 'update' || act === 'delete') { wrote.push(act === 'delete' ? 'deleted' : body); return { error: null }; }
      return { data: table === 'venues' ? venue : table === 'saved_venues' ? (shown ? { id: 's' } : null) : table === 'place_photos' ? kept : null };
    };
    const q: Record<string, unknown> = { eq: () => q, limit: () => q, maybeSingle: async () => done(), then: (ok: (v: unknown) => unknown) => Promise.resolve(done()).then(ok),
      select: () => { if (act !== 'read') act = 'claim'; return q; }, update: (b: unknown) => { act = 'update'; body = b; return q; }, upsert: () => { act = 'upsert'; return q; }, delete: () => { act = 'delete'; return q; } };
    return q;
  } });
  const google = (photos: unknown, media: Response = Response.json({ photoUri: url })) => vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ photos })).mockResolvedValueOnce(media));
  beforeEach(() => { kept = null; claim = true; wrote = []; shown = true; venue = { id, google_place_id: 'ChIJ_x', verification: 'google_verified', not_for_discover: false }; mocks.db.mockImplementation(shared); vi.stubGlobal('fetch', vi.fn()); });

  it('looks once, keeps the photo with its photographer, and names them', async () => {
    google([{ name: 'places/x/photos/y', authorAttributions: [{ displayName: 'Sam Lee', uri: '//maps.google.com/maps/contrib/1' }] }]);
    expect(await (await request({ place_id: id })).json()).toEqual({ url, credit: { name: 'Sam Lee', uri: 'https://maps.google.com/maps/contrib/1' } });
    expect(wrote).toEqual([{ url, by_name: 'Sam Lee', by_link: 'https://maps.google.com/maps/contrib/1' }]);
  });

  it('pays Google nothing for one that is kept, or that has none', async () => {
    kept = { url: null, by_name: null, by_link: null, checked_at: 'x' };
    expect(await (await request({ place_id: id })).json()).toEqual({ url: null }); expect(fetch).not.toHaveBeenCalled();
    kept = { url, by_name: 'Sam Lee', by_link: null, checked_at: 'x' }; vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null)));
    expect(await (await request({ place_id: id })).json()).toEqual({ url, credit: { name: 'Sam Lee', uri: null } });
    expect(vi.mocked(fetch).mock.calls.map(([, init]) => init?.method)).toEqual(['HEAD']);
  });

  it('two people at once pay once', async () => {
    claim = false; expect(await (await request({ place_id: id })).json()).toEqual({ url: null }); expect(fetch).not.toHaveBeenCalled();
  });

  it('a slip at Google is not taken for "no photo"', async () => {
    google([{ name: 'places/x/photos/y' }], new Response(null, { status: 500 }));
    expect((await request({ place_id: id })).status).toBe(502); expect(wrote).toEqual(['deleted']);
  });

  it('nothing for a place nobody shares, one taken out, or a made-up id, and stops at the limit', async () => {
    shown = false; expect((await request({ place_id: id })).status).toBe(404);
    shown = true; venue = { ...venue, not_for_discover: true }; expect((await request({ place_id: id })).status).toBe(404);
    expect((await request({ place_id: "x' or 1=1" })).status).toBe(404);
    venue = { ...venue, not_for_discover: false }; mocks.limit.mockResolvedValue({ allowed: false, retryAfter: 60 });
    expect((await request({ place_id: id })).status).toBe(429); expect(fetch).not.toHaveBeenCalled();
  });
});
