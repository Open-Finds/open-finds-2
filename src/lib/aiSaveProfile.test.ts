import { expect, it, vi } from 'vitest';
import { extractVenuesFromLink } from './openai';

vi.mock('./edgeAuth', () => ({ edgeAuthHeaders: async () => ({}) }));

/** 22 Dec 2026: a venue's profile link was read as its follower count only, so the AI never saw the bio or the address. */
it('gives the AI the bio and address the server read from an Instagram profile', async () => {
  const link = 'https://www.instagram.com/so.surryhills?knvt=abc==';
  const address = 'Shop 1/102-104 Albion St, Surry Hills NSW 2010';
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({
      platform: 'instagram', contentType: 'profile', url: link, handle: 'so.surryhills', fetched: true, ogTitle: 'Sô.Surryhills (@so.surryhills)',
      ogDescription: `Sô.Surryhills (@so.surryhills) on Instagram: "SOFT OPENING\nGood food, coffee & signature drinks.\n${address}"`,
    }))
    .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: JSON.stringify({ venues: [{ name: 'Sô Surry Hills', address, type: 'food', order: 1 }] }) } }] })));
  const venues = await extractVenuesFromLink(link, { verifySeparately: true, progress: {}, search: false });
  const prompt = JSON.parse(String(vi.mocked(fetch).mock.calls[1][1]?.body)).messages[1].content as string;
  expect(prompt).toContain(address);
  expect(venues).toEqual([expect.objectContaining({ name: 'Sô Surry Hills', address })]);
  expect(venues[0].requiresManualCorrection).toBeUndefined();
});
