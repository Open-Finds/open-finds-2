import { beforeEach, expect, it, vi } from 'vitest';
import { extractVenuesFromLink, NO_CAPTION_MESSAGE, readPostCaption, type VenueExtractionProgress } from './openai';

const phone = vi.hoisted(() => ({ platform: 'android', tiktok: vi.fn(), instagram: vi.fn() }));
vi.mock('@capacitor/core', async original => ({
  ...await original<typeof import('@capacitor/core')>(),
  Capacitor: { getPlatform: () => phone.platform, isNativePlatform: () => phone.platform !== 'web' },
}));
vi.mock('./nativeShare', () => ({ nativeShare: { readTikTokPost: phone.tiktok, readInstagramProfile: phone.instagram } }));
vi.mock('./edgeAuth', () => ({ edgeAuthHeaders: async () => ({}) }));

const link = 'https://vt.tiktok.com/ZSGEMQUCD/';
const url = 'https://www.tiktok.com/@lillatatiana_/video/7704909244373454100';
const caption = 'Add this one to your food list!! 📍 Mix Mex, Oxley Park @MiX-MEX';
const page = `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">${JSON.stringify({ __DEFAULT_SCOPE__: { 'webapp.video-detail': {
  itemInfo: { itemStruct: { id: '7704909244373454100', desc: caption, author: { uniqueId: 'lillatatiana_', nickname: 'LILLA' } } } } } })}</script>`;
/** What the live server answered for this post on 24 Dec 2026: no caption, only the suburb the creator tagged. */
const noCaption = {
  platform: 'tiktok', contentType: 'video', url, handle: 'lillatatiana_', fetched: true, ogTitle: null, ogDescription: null, metaDescription: null,
  pageTitle: 'TikTok - Make Your Day', rawText: null, oembedTitle: null, oembedAuthor: null,
  location: { name: 'Oxley Park', address: 'Whitcroft Pl, Oxley Park NSW 2760澳大利亚', kind: 'Park' },
};
const server = (meta: object) => vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(meta))
  .mockResolvedValue(Response.json({ choices: [{ message: { content: JSON.stringify({ venues: [{ name: 'Mix Mex', address: 'Oxley Park NSW', type: 'food', order: 1 }] }) } }] })));

beforeEach(() => {
  phone.platform = 'android';
  phone.instagram.mockReset();
  phone.tiktok.mockReset().mockResolvedValue({ html: page });
});

it('reads the caption on the phone when the server got none, once for the whole AI Save', async () => {
  server(noCaption);
  const progress: VenueExtractionProgress = {};
  await readPostCaption(link, progress);
  const venues = await extractVenuesFromLink(link, { verifySeparately: true, progress, search: false });
  expect(phone.tiktok.mock.calls).toEqual([[{ handle: 'lillatatiana_', kind: 'video', id: '7704909244373454100' }]]);
  expect(JSON.parse(String(vi.mocked(fetch).mock.calls[1][1]?.body)).messages[1].content).toContain('Mix Mex, Oxley Park');
  expect(venues).toEqual([expect.objectContaining({ name: 'Mix Mex' })]);
});

it('leaves the phone out of it when the server read the caption, and on the website', async () => {
  server({ ...noCaption, oembedTitle: caption, ogDescription: caption });
  await readPostCaption(link, {});
  phone.platform = 'web';
  server(noCaption);
  await readPostCaption(link, {});
  expect(phone.tiktok).not.toHaveBeenCalled();
});

it('never uses the TikTok reader for an Instagram link', async () => {
  const instagram = { ...noCaption, platform: 'instagram', location: null };
  for (const meta of [{ ...instagram, contentType: 'reel', url: 'https://www.instagram.com/reel/X/' },
    { ...instagram, contentType: 'profile', url: 'https://www.instagram.com/cafe/', handle: 'cafe' }]) {
    phone.instagram.mockRejectedValueOnce(new Error('refused'));
    server(meta);
    await readPostCaption(meta.url, {});
  }
  expect(phone.tiktok).not.toHaveBeenCalled();
});

it('says it could not read the caption, without asking the AI to guess, when the phone is refused too', async () => {
  phone.tiktok.mockRejectedValueOnce(new Error('TikTok answered 403')).mockResolvedValueOnce({ html: '<script id="slardar-config">{}</script>' });
  for (let i = 0; i < 2; i++) {
    server(noCaption);
    const progress: VenueExtractionProgress = {};
    await readPostCaption(link, progress);
    await expect(extractVenuesFromLink(link, { verifySeparately: true, progress, search: false })).rejects.toThrow(NO_CAPTION_MESSAGE);
    expect(fetch).toHaveBeenCalledTimes(1);
  }
});
