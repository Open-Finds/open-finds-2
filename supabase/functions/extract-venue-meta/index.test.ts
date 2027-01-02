import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), limit: vi.fn(), rpc: vi.fn() }));
vi.mock('../_shared/auth.ts', () => ({ requireUser: mocks.auth, serviceClient: () => ({ rpc: mocks.rpc }) }));
vi.mock('../_shared/ratelimit.ts', () => ({ consumeRateLimit: mocks.limit }));

let handler: (req: Request) => Promise<Response>;
const USER = '11111111-1111-4111-8111-111111111111';
const STAGING_ENV: Record<string, string> = {
  SUPABASE_URL: 'https://crpkzysdtnoomzimibhe.supabase.co', ALLOWED_ORIGINS: 'https://app.test', STAGING_PROVIDER_USERS: USER,
  STAGING_PROVIDER_CAMPAIGN: 'camp_1', STAGING_ANDROID_PROVIDERS_ENABLED: 'true', STAGING_PROVIDER_ENABLED: 'false',
};

async function boot(env: Record<string, string> = {}) {
  vi.resetModules();
  vi.stubGlobal('Deno', {
    env: { get: (name: string) => env[name] ?? '' }, serve: (fn: typeof handler) => { handler = fn; },
    resolveDns: async (_host: string, family: string) => (family === 'A' ? ['93.184.216.34'] : []),
  });
  await import('./index');
}
const request = (url: string, headers: Record<string, string> = {}) => handler(new Request('http://localhost/extract', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ url }),
}));
const fetched = () => vi.mocked(fetch).mock.calls.map(([url]) => String(url));
const answer = (routes: Record<string, () => Response>) => vi.mocked(fetch).mockImplementation(async (input) => {
  const url = String(input);
  const hit = Object.keys(routes).find((fragment) => url.includes(fragment));
  return hit ? routes[hit]() : new Response('nope', { status: 500 });
});
const html = (body: string) => new Response(body, { status: 200 });
const reel = 'https://www.instagram.com/reel/CODE123/';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ ok: true, user: { id: USER } });
  mocks.limit.mockResolvedValue({ available: true, allowed: true, remaining: 5, retryAfter: 0 });
  mocks.rpc.mockResolvedValue({ data: { allowed: true }, error: null });
});

describe('extract-venue-meta location and keywords', () => {
  beforeEach(() => boot());

  it('reads the location a TikTok creator tagged and the page keywords, and nothing else from the page', async () => {
    const poi = '{"name":"Chatswood","address":"New South Wales, Australia","city":"","id":"123","ttTypeNameTiny":"Other Places"}';
    answer({
      'tiktok.com/oembed': () => Response.json({ title: 'matcha at @Makers Daily', author_name: 'Sydney Seens', author_unique_id: 'sydney.seens' }),
      'tiktok.com/@sydney.seens': () => html(`<html><head><meta name="keywords" content="sydney matcha, chatswood eats"></head><body><script>{"itemStruct":{"poi":${poi}}}</script></body></html>`),
    });
    const body = await (await request('https://www.tiktok.com/@sydney.seens/video/1')).json();
    expect(body.location).toEqual({ name: 'Chatswood', address: 'New South Wales, Australia', kind: 'Other Places' });
    expect(body.keywords).toBe('sydney matcha, chatswood eats');
  });

  it('has no location when the page carries no tag, and ignores a malformed one', async () => {
    answer({ 'tiktok.com/oembed': () => Response.json({ title: 'x' }), 'tiktok.com/@a': () => html('<html>{"poi":{"name":}</html>') });
    const body = await (await request('https://www.tiktok.com/@a/video/2')).json();
    expect(body.location).toBeNull();
  });
});

describe('extract-venue-meta TikTok captions', () => {
  beforeEach(() => boot());
  const post = 'https://www.tiktok.com/@lillatatiana_/video/7704909244373454100';
  const page = `<title>TikTok - Make Your Day</title><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">${JSON.stringify({ __DEFAULT_SCOPE__: {
    'webapp.video-detail': { itemInfo: { itemStruct: { id: '7704909244373454100', desc: 'Go now 📍 Mix Mex, Oxley Park', author: { uniqueId: 'lillatatiana_', nickname: 'LILLA' } } } } } })}</script>`;
  const oembeds = () => fetched().filter((url) => url.includes('tiktok.com/oembed')).length;

  // 24 Dec 2026: TikTok's caption service answers without a title, and a street was saved instead of Mix Mex.
  it('reads the caption from the page when oEmbed answers without one, and does not ask oEmbed again', async () => {
    answer({ 'tiktok.com/oembed': () => Response.json({ version: '1.0', type: 'video' }), 'tiktok.com/@': () => html(page) });
    const body = await (await request(post)).json();
    expect(body).toMatchObject({ ogDescription: 'Go now 📍 Mix Mex, Oxley Park', oembedTitle: 'Go now 📍 Mix Mex, Oxley Park', oembedAuthor: 'LILLA', handle: 'lillatatiana_' });
    expect(oembeds()).toBe(1);
  });

  it('does not wait for oEmbed retries when the page already gave the caption', async () => {
    answer({ 'tiktok.com/oembed': () => new Response('Forbidden', { status: 403 }), 'tiktok.com/@': () => html(page) });
    expect(await (await request(post)).json()).toMatchObject({ oembedTitle: 'Go now 📍 Mix Mex, Oxley Park' });
    expect(oembeds()).toBe(1);
  });

  it('still uses an oEmbed caption when TikTok shows the page as a robot check, and has none when both fail', async () => {
    const check = () => html('<script id="slardar-config">{}</script>');
    answer({ 'tiktok.com/oembed': () => Response.json({ title: 'Lunch at Mix Mex' }), 'tiktok.com/@': check });
    expect(await (await request(post)).json()).toMatchObject({ oembedTitle: 'Lunch at Mix Mex' });
    answer({ 'tiktok.com/oembed': () => Response.json({ type: 'video' }), 'tiktok.com/@': check });
    expect(await (await request(post)).json()).toMatchObject({ oembedTitle: null, ogDescription: null, url: post });
  });
});

describe('extract-venue-meta Facebook captions', () => {
  const share = 'https://www.facebook.com/share/r/1T47MiZ6xN/';
  const full = 'Save these 10 Vietnam trips for 2027! Vietnam is full of places. 1. Ha Giang Loop 2. Ta Xua';
  const page = '<meta property="og:title" content="10K views | Save these 10 Vietnam trips | Vietnam Express Sapa" />' +
    '<meta property="og:description" content="Save these 10 Vietnam trips for 2027! Vietnam is full of..." />' +
    `<script>{"message":{"text":${JSON.stringify(full)}}}</script>`;

  // 29 Dec 2026: the summary stopped before the list, so a reel of ten places found nothing.
  it('returns the whole caption, from one page opened once', async () => {
    await boot();
    answer({ 'facebook.com/share/r/': () => html(page) });
    expect(await (await request(share)).json()).toMatchObject({
      platform: 'facebook', ogTitle: 'Vietnam Express Sapa', ogDescription: full, metaDescription: null, handle: null, fetched: true,
    });
    expect(fetched()).toEqual([share]);
  });

  it('keeps the short summary when the page has no full caption', async () => {
    await boot();
    answer({ 'facebook.com/share/r/': () => html(page.split('<script>')[0]) });
    expect(await (await request(share)).json()).toMatchObject({ ogDescription: 'Save these 10 Vietnam trips for 2027! Vietnam is full of...' });
  });

  it('on staging, reads a Facebook page over 512 KB but still refuses any other page that big', async () => {
    await boot(STAGING_ENV);
    const big = 'x'.repeat(600_000);
    answer({ 'facebook.com/share/r/': () => html(big + page), 'example.com': () => html(big + page) });
    const ask = async (url: string) => (await request(url, { Origin: 'https://app.test' })).json();
    expect(await ask(share)).toMatchObject({ ogDescription: full });
    expect((await ask('https://example.com/a')).ogDescription ?? null).toBeNull();
  });
});

describe('extract-venue-meta', () => {
  beforeEach(() => boot());

  it('uses the public caption embed for an Instagram post or reel, without scraping the page', async () => {
    answer({ '/p/CODE123/embed/captioned/': () => html('<div class="Caption">Try <b>Test Cafe</b> at 1 Test St, Sydney</div>') });
    const response = await request(reel);
    expect(await response.json()).toEqual({
      platform: 'instagram', contentType: 'reel', url: reel, handle: null, ogDescription: 'Try Test Cafe at 1 Test St, Sydney', fetched: true,
    });
    expect(fetched()).toEqual(['https://www.instagram.com/p/CODE123/embed/captioned/']);
  });

  // 15 Dec 2026: a reel whose caption never named the restaurant, only the collab account did.
  it('returns the accounts of a collab post with its caption, from the same single page', async () => {
    const header = '<div class="CollabUsernameRow"><a><span class="UsernameText">eunicexplores</span></a><span class="CollabSeparator">and</span>' +
      '<a><span class="UsernameText CollabUsernameText">aperitivosyd</span></a></div>';
    answer({ '/p/CODE123/embed/captioned/': () => html(header + '<div class="Caption">add this spot to your list in Leichhardt</div>') });
    const body = await (await request(reel)).json();
    expect(body).toMatchObject({ accounts: ['eunicexplores', 'aperitivosyd'], ogDescription: 'add this spot to your list in Leichhardt' });
    expect(fetched()).toHaveLength(1);
  });

  it('falls back to the oEmbed and page scrape when the embed has no caption', async () => {
    answer({
      '/embed/captioned/': () => html('<div class="Other">x</div>'),
      'graph.facebook.com': () => Response.json({ html: '<blockquote data-instgrm-permalink="https://www.instagram.com/p/CODE123/"></blockquote>' }),
      '/reel/CODE123/': () => html('<html><head><meta property="og:title" content="Test Cafe on Instagram"><meta property="og:description" content="Great food"></head></html>'),
    });
    const body = await (await request(reel)).json();
    expect(body).toMatchObject({ platform: 'instagram', contentType: 'reel', ogTitle: 'Test Cafe on Instagram', ogDescription: 'Great food', fetched: true });
    expect(fetched().some((url) => url.includes('graph.facebook.com'))).toBe(true);
  });

  it('retries a reel page up to three ways outside staging', async () => {
    answer({});
    await request(reel);
    expect(fetched().filter((url) => url.includes('/reel/CODE123/'))).toHaveLength(3);
    expect(fetched().some((url) => url.endsWith('?__d=1'))).toBe(true);
  });

  it('refuses private addresses, anonymous callers and callers over their limit before fetching anything', async () => {
    expect((await request('http://169.254.169.254/latest/meta-data')).status).toBe(400);
    mocks.auth.mockResolvedValueOnce({ ok: false, status: 401, error: 'Authentication required' });
    expect((await request(reel)).status).toBe(401);
    mocks.limit.mockResolvedValueOnce({ available: true, allowed: false, remaining: 0, retryAfter: 30 });
    const limited = await request(reel);
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBe('30');
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('extract-venue-meta on staging', () => {
  beforeEach(() => boot(STAGING_ENV));
  const staged = (url: string) => request(url, { Origin: 'https://app.test' });

  it('tries each reel page once, because every fetch is a counted provider call', async () => {
    answer({});
    const response = await staged(reel);
    expect(response.status).toBe(200);
    expect(fetched().filter((url) => url.includes('/reel/CODE123/'))).toHaveLength(1);
  });

  it('retries TikTok up to four times on staging when TikTok turns the request away', async () => {
    answer({ 'tiktok.com/oembed': () => new Response('Forbidden', { status: 403 }) });
    const response = await staged('https://www.tiktok.com/@user/video/123');
    expect(response.status).toBe(200);
    expect(fetched().filter((url) => url.includes('tiktok.com/oembed'))).toHaveLength(4);
  }, 15000);

  it('is refused for anyone who is not a listed test account', async () => {
    mocks.auth.mockResolvedValue({ ok: true, user: { id: '22222222-2222-4222-8222-222222222222' } });
    const response = await staged(reel);
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'synthetic_user_required' });
    expect(fetch).not.toHaveBeenCalled();
  });
});
