import { beforeEach, describe, expect, it, vi } from 'vitest';
import jpeg from 'jpeg-js';

const loaded = vi.hoisted(() => ({ load: vi.fn(), place: vi.fn(), open: vi.fn() }));
vi.mock('../../api/_recommendation.js', async (original) => ({
  ...(await original<object>()),
  loadRecommendation: loaded.load,
  loadPlace: loaded.place,
  openPlaceLink: loaded.open,
  isUnverified: (req: { query?: { u?: string } }) => req.query?.u === '1',
}));
import venuePage from '../../api/venue.js';
import venueImage, { renderCard } from '../../api/venue-image.js';
import placePage from '../../api/place.js';

const id = '3b7b7392-9645-4c68-a478-ad812be03ba4';
const origin = 'https://www.theunsaved.app';
const found = (venue: Record<string, unknown>) => ({ venue, origin, staging: false });

function reply() {
  const res = { code: 0, headers: {} as Record<string, string>, body: undefined as unknown,
    status(code: number) { res.code = code; return res; },
    setHeader(name: string, value: string) { res.headers[name.toLowerCase()] = value; },
    send(body: unknown) { res.body = body; return res; } };
  return res;
}

beforeEach(() => { loaded.load.mockReset(); loaded.place.mockReset(); loaded.open.mockReset(); vi.unstubAllGlobals(); });

describe('share card image', () => {
  it('renders a small 1200 by 630 JPEG', async () => {
    const picture = Buffer.from(await renderCard({ type: 'dessert' }));
    expect(jpeg.decode(picture)).toMatchObject({ width: 1200, height: 630 });
    expect(picture.length).toBeLessThan(300_000);
  });

  it('still renders for an unknown type', async () => {
    const picture = await renderCard({ type: 'mystery' });
    expect(picture.length).toBeGreaterThan(1000);
  });

  it('serves the JPEG, cached', async () => {
    loaded.load.mockResolvedValue(found({ name: 'Yee3 • World Square •', address: '385 Pitt St', type: 'dessert' }));
    const res = reply();
    await venueImage({ query: { id } }, res);
    expect(res.code).toBe(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.headers['cache-control']).toContain('s-maxage');
    expect(Buffer.isBuffer(res.body)).toBe(true);
  });

  it('passes a missing venue through as the same error the page gives', async () => {
    loaded.load.mockResolvedValue({ error: { status: 404, message: 'Recommendation not found' } });
    const res = reply();
    await venueImage({ query: { id } }, res);
    expect(res.code).toBe(404);
    expect(res.body).toBe('Recommendation not found');
  });
});

describe('public venue page', () => {
  const venue = { name: 'Yee3 • World Square •', address: 'Shop 6/385 Pitt St, Sydney NSW 2000', type: 'dessert', link: 'https://www.instagram.com/reel/x/' };

  it('previews with the clean name and address under the picture, then opens the venue page in the app', async () => {
    loaded.load.mockResolvedValue(found(venue));
    const res = reply();
    await venuePage({ query: { id } }, res);
    const html = String(res.body);
    expect(res.code).toBe(200);
    // Chat apps print the title and the web address under the picture, which carries no words.
    expect(html).toContain('<meta property="og:title" content="Yee3 • World Square | Shop 6/385 Pitt St, Sydney NSW 2000">');
    expect(html).toContain('<meta property="og:description" content="The Unsaved">');
    expect(html).toContain(`<meta property="og:image" content="${origin}/api/venue-image?id=${id}&amp;v=4">`);
    expect(html).toContain('content="1200"');
    expect(html).toContain(`location.replace("/#/venue/${id}")`);
    expect(html).not.toContain('Address not confirmed');
  });

  it('uses just the name when there is no address', async () => {
    loaded.load.mockResolvedValue(found({ ...venue, address: '  ' }));
    const res = reply();
    await venuePage({ query: { id } }, res);
    expect(String(res.body)).toContain('<meta property="og:title" content="Yee3 • World Square">');
  });

  // Regression: "Katsu Haki | Katsu Haki, Shop 4a/505 George St".
  it('does not repeat the venue name at the start of the address', async () => {
    loaded.load.mockResolvedValue(found({ ...venue, name: 'Katsu Haki', address: 'Katsu Haki, Shop 4a/505 George St' }));
    const res = reply();
    await venuePage({ query: { id } }, res);
    expect(String(res.body)).toContain('<meta property="og:title" content="Katsu Haki | Shop 4a/505 George St">');
  });

  it('says so in the preview, and tells the app, when the address is not confirmed', async () => {
    loaded.load.mockResolvedValue(found(venue));
    const res = reply();
    await venuePage({ query: { id, u: '1' } }, res);
    const html = String(res.body);
    expect(html).toContain('NSW 2000 (address not confirmed)">');
    expect(html).toContain('Address not confirmed on Google Maps. Check it before you go.');
    expect(html).toContain(`location.replace("/#/venue/${id}?u=1")`);
  });

  it('escapes venue text and keeps only https links', async () => {
    loaded.load.mockResolvedValue(found({ ...venue, name: '<script>x</script>', link: 'javascript:alert(1)' }));
    const res = reply();
    await venuePage({ query: { id } }, res);
    const html = String(res.body);
    expect(html).not.toContain('<script>x');
    expect(html).not.toContain('javascript:');
  });

  it('returns the loader error unchanged', async () => {
    loaded.load.mockResolvedValue({ error: { status: 503, message: 'Venue recommendations are unavailable' } });
    const res = reply();
    await venuePage({ query: { id } }, res);
    expect([res.code, res.body]).toEqual([503, 'Venue recommendations are unavailable']);
  });
});

const photo = 'https://lh3.googleusercontent.com/places/abc=s4800-w800';
// A 1x1 PNG standing in for the venue photo.
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64');
const download = (body: Buffer, ok = true) => vi.fn(async () => new Response(new Uint8Array(body),
  { status: ok ? 200 : 403, headers: { 'content-type': 'image/png' } }));
const picture = async (photo_url: string) => {
  loaded.place.mockResolvedValue(found({ name: 'Yee3', address: '385 Pitt St', type: 'dessert', photo_url }));
  const res = reply();
  await venueImage({ query: { place: id } }, res);
  return res;
};

describe('venue photo previews', () => {
  it('fills the picture with the venue photo, and uses the background once the photo has expired', async () => {
    vi.stubGlobal('fetch', download(pixel));
    const withPhoto = await picture(photo);
    vi.stubGlobal('fetch', download(pixel, false));
    const expired = await picture(photo);
    expect([withPhoto.code, expired.code]).toEqual([200, 200]);
    expect(withPhoto.headers['content-type']).toBe('image/jpeg');
    expect(Buffer.compare(withPhoto.body as Buffer, expired.body as Buffer)).not.toBe(0);
  });

  // Regression: as a PNG, a card with a photo came to about 1 MB, too big for some chat apps.
  it('keeps the card small even for a very detailed photo', async () => {
    // Speckled noise, the hardest thing to compress.
    const data = Buffer.alloc(800 * 600 * 4);
    for (let i = 0, seed = 1; i < data.length; i++) data[i] = (seed = (seed * 48271) % 2147483647) & 255;
    const noisy = jpeg.encode({ data, width: 800, height: 600 }, 90).data;
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array(noisy), { headers: { 'content-type': 'image/jpeg' } })));
    const res = await picture(photo);
    expect(res.code).toBe(200);
    expect((res.body as Buffer).length).toBeLessThan(600_000);
  });

  it('still makes a card when the photo is unreadable', async () => {
    vi.stubGlobal('fetch', download(Buffer.from('not a picture')));
    expect((await picture(photo)).code).toBe(200);
  });

  it('never fetches an address that is not Google’s photo server', async () => {
    const fetched = vi.fn(); vi.stubGlobal('fetch', fetched);
    for (const photo_url of ['https://evil.example/x.jpg', 'http://lh3.googleusercontent.com/x',
      'https://lh3.googleusercontent.com.evil.example/x', 'https://1.bc.googleusercontent.com/x']) {
      loaded.place.mockResolvedValue(found({ name: 'Yee3', address: '385 Pitt St', type: 'dessert', photo_url }));
      const res = reply();
      await venueImage({ query: { place: id } }, res);
      expect(res.code).toBe(200);
    }
    expect(fetched).not.toHaveBeenCalled();
  });

  it('gives a saved venue link a preview, then opens the page in the app', async () => {
    loaded.place.mockResolvedValue(found({ name: 'Mary’s <Pizza>', address: '1 Test St', type: 'food', photo_url: photo }));
    const res = reply();
    await placePage({ query: { id } }, res);
    const html = String(res.body);
    expect(res.code).toBe(200);
    expect(html).toContain('<meta property="og:title" content="Mary’s &lt;Pizza&gt; | 1 Test St">');
    expect(html).toContain(`${origin}/api/venue-image?place=${id}`);
    expect(html).toContain(`<meta property="og:url" content="${origin}/place/${id}">`);
    expect(html).toContain(`location.replace("/#/place/${id}")`);
    expect(html).toContain('<meta property="og:image:width" content="1200">');
  });

  it('opens a short link on its venue and post, under the venue’s real name (founder, 30 Dec)', async () => {
    loaded.open.mockResolvedValue({ id, post: 'https://www.instagram.com/reel/abc' });
    loaded.place.mockResolvedValue(found({ name: 'Yee3', address: '385 Pitt St', type: 'dessert' }));
    const res = reply();
    await placePage({ query: { short: 'free-money-x7k2m' } }, res);
    expect(loaded.open).toHaveBeenCalledWith('x7k2m');
    expect(loaded.place).toHaveBeenCalledWith(id);
    expect(String(res.body)).toContain(`location.replace("/#/place/${id}?post=www.instagram.com/reel/abc")`);
    expect(String(res.body)).toContain(`<meta property="og:url" content="${origin}/p/yee3-x7k2m">`);
    expect(String(res.body)).not.toContain('free-money');
  });

  it('says so when a short link is mistyped or gone', async () => {
    const mistyped = reply();
    await placePage({ query: { short: 'pho-"><script>' } }, mistyped);
    expect(mistyped.code).toBe(404);
    expect(loaded.open).not.toHaveBeenCalled();
    loaded.open.mockResolvedValue({ error: { status: 404, message: 'Venue not found' } });
    const gone = reply();
    await placePage({ query: { short: 'pho-x7k2m' } }, gone);
    expect(gone.code).toBe(404);
    expect(loaded.place).not.toHaveBeenCalled();
  });

  it('passes the post a shared link carries on to the app, and nothing else', async () => {
    loaded.place.mockResolvedValue(found({ name: 'Yee3', address: '385 Pitt St', type: 'dessert' }));
    const good = reply();
    await placePage({ query: { id, post: 'www.instagram.com/reel/abc' } }, good);
    expect(String(good.body)).toContain(`location.replace("/#/place/${id}?post=www.instagram.com/reel/abc")`);
    const bad = reply();
    await placePage({ query: { id, post: 'evil.example/"</script><script>alert(1)</script>' } }, bad);
    expect(String(bad.body)).toContain(`location.replace("/#/place/${id}")`);
    expect(String(bad.body)).not.toContain('alert(1)');
  });

  it('keeps a made-up id out of the page when the venue is missing', async () => {
    loaded.place.mockResolvedValue({ error: { status: 404, message: 'Venue not found' } });
    const res = reply();
    await placePage({ query: { id: '"><script>alert(1)</script>' } }, res);
    expect(res.code).toBe(404);
    expect(String(res.body)).not.toContain('alert(1)');
    expect(String(res.body)).toContain('location.replace("/")');
  });
});
