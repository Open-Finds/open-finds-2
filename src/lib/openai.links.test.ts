import { describe, it, expect, vi, beforeEach } from 'vitest';
import { pastedLink } from './links';
import { extractVenuesFromLink } from './openai';

// Records which edge function each call went to and the link it was sent.
const calls: { fn: string; url: string }[] = [];
vi.mock('./edgeAuth', () => ({ edgeAuthHeaders: async () => ({}) }));
vi.stubGlobal('fetch', vi.fn(async (endpoint: string, init?: RequestInit) => {
  const fn = String(endpoint).split('/functions/v1/')[1] ?? String(endpoint);
  const body = JSON.parse(String(init?.body ?? '{}'));
  calls.push({ fn, url: body.url });
  if (fn === 'resolve-place') {
    return new Response(JSON.stringify({
      name: 'Googong Cascades - viewing area', address: 'Googong Dam Rd, Yarrow NSW 2620',
      lat: -35.4, lon: 149.2, type: 'activity',
    }), { status: 200 });
  }
  return new Response(JSON.stringify({ error: 'stop here' }), { status: 500 });
}));

beforeEach(() => { calls.length = 0; });

/**
 * Regression: a Google Maps link pasted without "https://" was accepted by the
 * app but rejected by resolve-place, so nothing could be read or saved.
 */
describe('extractVenuesFromLink with links missing https://', () => {
  it('reads a Google Maps link pasted without https://', async () => {
    const items = await extractVenuesFromLink(
      'google.com/maps/place/Googong+Cascades+-+viewing+area,+Yarrow+NSW+2620/data=!4m2!3m1!1s0x6b164977162447fd:0xa03d49758f7d950?entry=gps',
    );
    expect(calls[0].fn).toBe('resolve-place');
    expect(calls[0].url.startsWith('https://google.com/maps/place/Googong')).toBe(true);
    expect(items[0].name).toBe('Googong Cascades - viewing area');
    expect(items[0].type).toBe('activity');
  });

  it('sends an Instagram link without https:// as a full link', async () => {
    await extractVenuesFromLink('instagram.com/reel/abc123/').catch(() => {});
    expect(calls[0]).toEqual({ fn: 'extract-venue-meta', url: 'https://instagram.com/reel/abc123/' });
  });

  it('leaves links that already start with https:// unchanged', async () => {
    await extractVenuesFromLink('https://www.instagram.com/reel/abc123/?igsh=x').catch(() => {});
    expect(calls[0].url).toBe('https://www.instagram.com/reel/abc123/?igsh=x');
  });
});

it('adds https:// to a pasted web link only', () => {
  expect(pastedLink(' google.com/maps/place/x ')).toBe('https://google.com/maps/place/x');
  expect(pastedLink('www.instagram.com/reel/abc/?igsh=x')).toBe('https://www.instagram.com/reel/abc/?igsh=x');
  for (const same of ['https://a.com/x', 'http://a.com', 'javascript:alert(1)', 'pho in bankstown', 'hello', '']) expect(pastedLink(same)).toBe(same);
});
