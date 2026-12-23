import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addressFromPosts, instagramProfile } from './profile';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), limit: vi.fn() }));
vi.mock('../_shared/auth.ts', () => ({ requireUser: mocks.auth, serviceClient: vi.fn() }));
vi.mock('../_shared/ratelimit.ts', () => ({ consumeRateLimit: mocks.limit }));

// The page data Instagram served for @so.surryhills on 22 Dec 2026, shortened.
const post = (caption: string, username = 'so.surryhills') =>
  `{"node":{"code":"X","caption":${JSON.stringify({ text: caption })},"seo_canonical_url":null,"user":{"username":"${username}","id":"1"}}}`;
const page = (bio: string, posts: string[], name = 'Sô.Surryhills') => '<html><head><title>Instagram</title>' +
  '<meta property="og:title" content="S&#xf4;.Surryhills (&#064;so.surryhills) &#x2022; Instagram photos and videos" />' +
  '<meta property="og:description" content="200 Followers, 0 Following, 7 Posts - See Instagram photos and videos from S&#xf4;.Surryhills (&#064;so.surryhills)" /></head>' +
  `<script type="application/json">{"user":{"biography":${JSON.stringify(bio)},"full_name":${JSON.stringify(name)}},"edges":[${posts.join(',')}]}</script></html>`;
const bio = 'SOFT OPENING \nNot so simple.\nGood food, coffee & signature drinks.\nLittle sister to @twosis.pyrmont\n7:30am - 3pm, 7 days';
const captions = [
  'Our first Christmas at SÔ Surry Hills 🎄\n\n#SoSurryHills\n📍Shop 1/102-104 Albion St, Surry Hills NSW 2010\n\n#surryhills',
  'Only 10 available each day!\n📍shop1/102-104 Albion Street Surry Hills, Sydney\n🕒 Mon - Fri: 7:30am - 2pm',
  'Hojicha that looks like whisky.\n📍 Sô Surry Hills\nShop 1, 102–104 Albion Street\nNot so simple. #sydneyfood',
  'Still a bit of a mess, but we’re getting there #surryhills',
];
const address = 'Shop 1/102-104 Albion St, Surry Hills NSW 2010';

describe('addressFromPosts', () => {
  it('takes the fullest spelling of the one address a venue writes under its posts', () => {
    expect(addressFromPosts(captions)).toBe(address);
  });

  it('gives nothing for one mention, several places, or ordinary writing with numbers', () => {
    expect(addressFromPosts([captions[0], 'no address'])).toBeNull();
    expect(addressFromPosts([...captions, '📍 5 Crana St, St Marys'])).toBeNull();
    expect(addressFromPosts(['5 minutes from this place', '5 minutes from this place'])).toBeNull();
    expect(addressFromPosts([])).toBeNull();
  });
});

describe('instagramProfile', () => {
  it('reads the bio, and adds the address from the posts when the bio has none', () => {
    const profile = instagramProfile(page(bio, captions.map((c) => post(c))), 'so.surryhills');
    expect(profile).toEqual({ title: 'Sô.Surryhills (@so.surryhills)', description: `Sô.Surryhills (@so.surryhills) on Instagram: "${bio}\n${address}"` });
  });

  it('keeps to the address in the bio when there is one', () => {
    const profile = instagramProfile(page('Banh mi\n12 King St, Newtown', captions.map((c) => post(c))), 'so.surryhills');
    expect(profile?.description).toContain('12 King St, Newtown');
    expect(profile?.description).not.toContain('Albion');
  });

  it('ignores posts by another account, and a page with no profile data', () => {
    expect(instagramProfile(page(bio, captions.map((c) => post(c, 'some.foodie'))), 'so.surryhills')?.description).not.toContain('Albion');
    expect(instagramProfile('<html>login</html>', 'so.surryhills')).toBeNull();
  });
});

describe('extract-venue-meta on an Instagram profile link', () => {
  let handler: (req: Request) => Promise<Response>;
  const read = async (html: string) => {
    vi.mocked(fetch).mockImplementation(async () => new Response(html, { status: 200 }));
    const response = await handler(new Request('http://localhost/extract', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://www.instagram.com/so.surryhills?knvt=abc==' }),
    }));
    return response.json();
  };

  beforeEach(async () => {
    vi.resetModules();
    mocks.auth.mockResolvedValue({ ok: true, user: { id: 'user' } });
    mocks.limit.mockResolvedValue({ available: true, allowed: true, remaining: 5, retryAfter: 0 });
    vi.stubGlobal('Deno', {
      env: { get: () => '' }, serve: (fn: typeof handler) => { handler = fn; },
      resolveDns: async (_host: string, family: string) => (family === 'A' ? ['93.184.216.34'] : []),
    });
    await import('./index');
  });

  it('answers with the bio and address instead of the follower count, from one page read', async () => {
    const body = await read(page(bio, captions.map((c) => post(c))));
    expect(body).toMatchObject({ contentType: 'profile', handle: 'so.surryhills', ogTitle: 'Sô.Surryhills (@so.surryhills)', fetched: true });
    expect(body.ogDescription).toContain(address);
    expect(body.ogDescription).not.toContain('Followers');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('keeps the page summary when Instagram sends no profile data', async () => {
    const body = await read('<html><meta property="og:description" content="200 Followers" /></html>');
    expect(body.ogDescription).toBe('200 Followers');
  });
});
