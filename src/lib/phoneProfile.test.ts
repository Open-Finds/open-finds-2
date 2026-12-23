import { beforeEach, expect, it, vi } from 'vitest';
import { extractVenuesFromLink, readPostCaption, type VenueExtractionProgress } from './openai';

const phone = vi.hoisted(() => ({ platform: 'android', read: vi.fn() }));
vi.mock('@capacitor/core', async original => ({
  ...await original<typeof import('@capacitor/core')>(),
  Capacitor: { getPlatform: () => phone.platform, isNativePlatform: () => phone.platform !== 'web' },
}));
vi.mock('./nativeShare', () => ({ nativeShare: { readInstagramProfile: phone.read } }));
vi.mock('./edgeAuth', () => ({ edgeAuthHeaders: async () => ({}) }));

const link = 'https://www.instagram.com/so.surryhills?knvt=abc==';
const address = 'Shop 1/102-104 Albion St, Surry Hills NSW 2010';
const post = (caption: string) => `{"caption":{"text":${JSON.stringify(caption)}},"user":{"username":"so.surryhills"}}`;
const page = `<script>{"biography":"SOFT OPENING\\nGood food, coffee","full_name":"S\\u00f4.Surryhills"},${post(`Now open\n${address}`)},${post(`See you\n${address}`)}</script>`;
/** What the live server answers when Instagram gives it no page (22 Dec 2026). */
const refused = {
  platform: 'instagram', contentType: 'profile', url: link, handle: 'so.surryhills', fetched: false, ogTitle: null, ogDescription: null,
  metaDescription: null, rawText: null, oembedTitle: null,
};
const server = (meta: object) => vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(meta))
  .mockResolvedValue(Response.json({ choices: [{ message: { content: JSON.stringify({ venues: [{ name: 'Sô Surry Hills', address, type: 'food', order: 1 }] }) } }] })));

beforeEach(() => {
  phone.platform = 'android';
  phone.read.mockReset().mockResolvedValue({ html: page });
});

it('reads an Instagram profile on the phone when Instagram refused the server, once for the whole AI Save', async () => {
  server(refused);
  const progress: VenueExtractionProgress = {};
  await readPostCaption(link, progress);
  const venues = await extractVenuesFromLink(link, { verifySeparately: true, progress, search: false });
  expect(phone.read.mock.calls).toEqual([[{ handle: 'so.surryhills' }]]);
  const prompt = JSON.parse(String(vi.mocked(fetch).mock.calls[1][1]?.body)).messages[1].content as string;
  expect(prompt).toContain('Good food, coffee');
  expect(prompt).toContain(address);
  expect(venues).toEqual([expect.objectContaining({ name: 'Sô Surry Hills', address })]);
});

it('reads it on the phone when the server only got the follower count', async () => {
  server({ ...refused, fetched: true, ogDescription: '200 Followers, 0 Following, 7 Posts - See Instagram photos and videos from Sô (@so.surryhills)' });
  const progress: VenueExtractionProgress = {};
  await readPostCaption(link, progress);
  expect(progress.metadata?.ogDescription).toContain(address);
});

it('leaves the phone out of it when the server read the bio, for a post, and on the website', async () => {
  for (const [platform, meta] of [
    ['android', { ...refused, fetched: true, ogDescription: 'Sô (@so.surryhills) on Instagram: "Good food"' }],
    ['android', { ...refused, contentType: 'reel', fetched: true, ogDescription: 'Lunch' }],
    ['web', refused],
  ] as const) {
    phone.platform = platform;
    server(meta);
    await readPostCaption(link, {});
  }
  expect(phone.read).not.toHaveBeenCalled();
});

it('carries on as before when the phone is refused too, or gets a page with no profile in it', async () => {
  phone.read.mockRejectedValueOnce(new Error('Instagram answered 302')).mockResolvedValueOnce({ html: '<title>Login • Instagram</title>' });
  for (let i = 0; i < 2; i++) {
    server(refused);
    const progress: VenueExtractionProgress = {};
    await expect(readPostCaption(link, progress)).resolves.toEqual([]);
    expect(progress.metadata).toBeUndefined();
  }
  expect(phone.read).toHaveBeenCalledTimes(2);
});
