import { beforeEach, describe, expect, it, vi } from 'vitest';
import { extractVenuesFromLink, forgetPostRead, NO_CAPTION_MESSAGE, readPostCaption } from './openai';

vi.mock('./edgeAuth', () => ({ edgeAuthHeaders: async () => ({}) }));

/** One extraction is one attempt: every request it makes carries one id, so the server counts it once. */
const link = 'https://www.instagram.com/reel/test/';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const aiAnswer = () => Response.json({ choices: [{ message: { content: '{"venues":[]}' } }] });
const metaAnswer = () => Response.json({ platform: 'instagram', url: link, fetched: true, ogDescription: 'Great cafe' });
const sent = (fragment: string) => vi.mocked(fetch).mock.calls
  .filter(([url]) => String(url).includes(fragment)).map(([, init]) => JSON.parse(String(init?.body)));

beforeEach(() => { vi.stubGlobal('fetch', vi.fn()); });

describe('attempt ids in AI Save requests', () => {
  it('sends the dialog id to the metadata service and the AI', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(metaAnswer()).mockResolvedValueOnce(aiAnswer());
    await extractVenuesFromLink(link, { verifySeparately: true, attemptId: '11111111-1111-4111-8111-111111111111' });
    expect(sent('/extract-venue-meta')).toEqual([{ url: link, attempt_id: '11111111-1111-4111-8111-111111111111' }]);
    expect(sent('/ai-proxy')).toHaveLength(1);
    expect(sent('/ai-proxy')[0]).toMatchObject({ purpose: 'extract', attempt_id: '11111111-1111-4111-8111-111111111111' });
  });

  it('creates one id per extraction when none is given, shared by its requests, and a new one for the next', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(metaAnswer()).mockResolvedValueOnce(aiAnswer())
      .mockResolvedValueOnce(metaAnswer()).mockResolvedValueOnce(aiAnswer());
    await extractVenuesFromLink(link);
    await extractVenuesFromLink(link);
    const [firstMeta, secondMeta] = sent('/extract-venue-meta');
    const [firstAi, secondAi] = sent('/ai-proxy');
    expect(firstMeta.attempt_id).toMatch(uuid);
    expect(firstAi.attempt_id).toBe(firstMeta.attempt_id);
    expect(secondAi.attempt_id).toBe(secondMeta.attempt_id);
    expect(secondMeta.attempt_id).not.toBe(firstMeta.attempt_id);
  });

  it('sends the id when a Maps link is resolved', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ name: 'Test Cafe', address: '1 Test St, Sydney NSW 2000', lat: 1, lon: 2 }));
    await extractVenuesFromLink('https://maps.app.goo.gl/AbCdEf123', { verifySeparately: true, attemptId: '22222222-2222-4222-8222-222222222222' });
    expect(sent('/resolve-place')).toEqual([{ url: 'https://maps.app.goo.gl/AbCdEf123', attempt_id: '22222222-2222-4222-8222-222222222222' }]);
  });

  it('keeps the id on a retry that reuses the page metadata', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(aiAnswer());
    const progress = { metadata: { platform: 'instagram', url: link, fetched: true, ogDescription: 'Great cafe' } } as never;
    await extractVenuesFromLink(link, { verifySeparately: true, progress, attemptId: '33333333-3333-4333-8333-333333333333' });
    expect(sent('/extract-venue-meta')).toHaveLength(0);
    expect(sent('/ai-proxy')[0].attempt_id).toBe('33333333-3333-4333-8333-333333333333');
  });

  // Reading the same post twice within seconds, with one attempt id, is refused by staging as a double tap, which the
  // app showed as "AI Save is busy with another request" (3 Dec, Facebook and Instagram links the server could not read).
  it('reads a post once when the caption read before the AI step comes back empty', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ platform: 'instagram', contentType: 'post', url: link, fetched: false }));
    const progress = {};
    const attemptId = '44444444-4444-4444-8444-444444444444';
    await readPostCaption(link, progress, attemptId);
    await expect(extractVenuesFromLink(link, { verifySeparately: true, progress, attemptId })).rejects.toThrow(NO_CAPTION_MESSAGE);
    expect(sent('/extract-venue-meta')).toHaveLength(1);
    expect(sent('/ai-proxy')).toHaveLength(0);
  });

  it('reports the failure of the first read instead of reading again', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: 'Upstream unavailable', code: 'provider_unavailable' }, { status: 503 }));
    const progress = {};
    const attemptId = '55555555-5555-4555-8555-555555555555';
    await readPostCaption(link, progress, attemptId);
    await expect(extractVenuesFromLink(link, { verifySeparately: true, progress, attemptId })).rejects.toBeTruthy();
    expect(sent('/extract-venue-meta')).toHaveLength(1);
  });

  it('reads the post afresh on a later retry', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(Response.json({ platform: 'instagram', contentType: 'post', url: link, fetched: false }))
      .mockResolvedValueOnce(metaAnswer()).mockResolvedValueOnce(aiAnswer());
    const progress = {};
    const attemptId = '66666666-6666-4666-8666-666666666666';
    await readPostCaption(link, progress, attemptId);
    await expect(extractVenuesFromLink(link, { verifySeparately: true, progress, attemptId })).rejects.toThrow(NO_CAPTION_MESSAGE);
    forgetPostRead(progress); // Retry starts a new run
    await extractVenuesFromLink(link, { verifySeparately: true, progress, attemptId });
    expect(sent('/extract-venue-meta')).toHaveLength(2);
  });

  // A website with nothing read does not stop the run, so the AI is asked twice (plain, then with web search). Facebook did the
  // same until 3 Dec 2026; an unreadable Facebook post now stops before the AI.
  it('reads an unreadable page once across the plain and web-search tries', async () => {
    const fb = 'https://example.com/best-cafes';
    vi.mocked(fetch)
      .mockResolvedValueOnce(Response.json({ platform: 'other', contentType: 'website', url: fb, fetched: false }))
      .mockResolvedValueOnce(aiAnswer()).mockResolvedValueOnce(aiAnswer());
    const progress = {};
    const attemptId = '77777777-7777-4777-8777-777777777777';
    await readPostCaption(fb, progress, attemptId);
    await extractVenuesFromLink(fb, { verifySeparately: true, progress, attemptId, search: false });
    await extractVenuesFromLink(fb, { verifySeparately: true, progress, attemptId, search: true });
    expect(sent('/extract-venue-meta')).toHaveLength(1);
    expect(sent('/ai-proxy')).toHaveLength(2);
  });
});
