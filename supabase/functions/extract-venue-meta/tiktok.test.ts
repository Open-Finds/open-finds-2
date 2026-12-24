import { expect, it } from 'vitest';
import { tiktokPost, tiktokPostLink } from './tiktok';

const url = 'https://www.tiktok.com/@lillatatiana_/video/7704909244373454100';
const caption = 'Western Sydney, add this one to your food list!! 📍 Mix Mex, Oxley Park @MiX-MEX\nSo "good" #westernsydney';
const page = (item: unknown, scope = 'webapp.video-detail') =>
  `<title>TikTok - Make Your Day</title><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${
    JSON.stringify({ __DEFAULT_SCOPE__: { 'webapp.app-context': { desc: 'not this' }, [scope]: { itemInfo: { itemStruct: item } } } })}</script>`;
const item = { id: '7704909244373454100', desc: caption, author: { uniqueId: 'lillatatiana_', nickname: 'LILLA' } };

it('reads the caption and the creator of the post the link names', () => {
  expect(tiktokPost(page(item), url)).toEqual({ caption, author: 'LILLA', handle: 'lillatatiana_' });
  expect(tiktokPost(page(item), url + '?is_from_webapp=1')?.caption).toBe(caption);
});

it('gives nothing for another post, an empty caption, a robot check, broken data or no page', () => {
  expect(tiktokPost(page({ ...item, id: '1' }), url)).toBeNull();
  expect(tiktokPost(page({ ...item, desc: ' ' }), url)).toBeNull();
  expect(tiktokPost('<script id="slardar-config" type="application/json">{"slardarClient":"SlardarWAF"}</script>', url)).toBeNull();
  expect(tiktokPost('<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">{"__DEFAULT_SCOPE__":</script>', url)).toBeNull();
  expect(tiktokPost('<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">null</script>', url)).toBeNull();
  expect(tiktokPost(null, url)).toBeNull();
});

it('only accepts full TikTok post links', () => {
  expect(tiktokPostLink(url)).toEqual({ handle: 'lillatatiana_', kind: 'video', id: '7704909244373454100' });
  expect(tiktokPostLink('https://www.tiktok.com/@a.b/photo/12')?.kind).toBe('photo');
  for (const other of ['https://vt.tiktok.com/ZSGEMQUCD/', 'https://www.tiktok.com/@a', 'https://www.instagram.com/reel/X/',
    'https://www.tiktok.com.evil.test/@a/video/1', 'https://evil.test/www.tiktok.com/@a/video/1', 'nonsense', null]) {
    expect(tiktokPostLink(other)).toBeNull();
  }
});
