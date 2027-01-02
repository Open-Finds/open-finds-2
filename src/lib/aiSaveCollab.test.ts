import { beforeEach, describe, expect, it, vi } from 'vitest';
import { extractVenuesFromLink, mentionedInSource, readPostCaption, type VenueExtractionProgress } from './openai';
import { findByName } from './aiSaveNameHint';

const mocks = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock('./edgeAuth', () => ({ edgeAuthHeaders: async () => ({}) }));
vi.mock('./geolocation', () => ({ quietLocation: async () => null }));
vi.mock('./apiKeys', async original => ({ ...await original<object>(), searchGooglePlaces: mocks.search }));

/** 15 Dec 2026: the caption never names the restaurant ("location pinned in comments"); only the collab account does. */
const link = 'https://www.instagram.com/reel/Dg9VG-zTA9B/';
const caption = 'eunicexplores if you’re looking for authentic Italian food in Sydney, add this spot to your list. Leichhardt is known Sydney’s “Little Italy”. 📍 location pinned in comments #sydneyfood #leichhardt';
const meta = (extra = {}) => ({ platform: 'instagram', contentType: 'reel', url: link, handle: null, fetched: true, ogDescription: caption, ...extra });
const collab = meta({ accounts: ['eunicexplores', 'aperitivosyd'] });
const post = (metadata: object) => ({ metadata }) as unknown as VenueExtractionProgress;
const answer = (venues: object[]) => Response.json({ choices: [{ message: { content: JSON.stringify({ venues }) } }] });
const aiPrompts = () => vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes('/ai-proxy'))
  .map(([, init]) => JSON.parse(String(init?.body)).messages as { content: string }[]);

beforeEach(() => { vi.stubGlobal('fetch', vi.fn()); mocks.search.mockReset(); });

describe('AI Save on an Instagram collab post', () => {
  it('looks up the collab accounts among our venues', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json(collab));
    expect(await readPostCaption(link, {})).toEqual(['eunicexplores', 'aperitivosyd']);
  });

  it('gives the AI the collab accounts, within the size limit, and keeps the venue it reads from them', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(answer([{ name: 'Aperitivo', address: 'Leichhardt, Sydney', type: 'food', order: 1 }]))
      .mockResolvedValue(Response.json({ fetched: false }));
    const progress = post({ ...collab, ogDescription: caption + ' pizza'.repeat(400) });
    const venues = await extractVenuesFromLink(link, { verifySeparately: true, progress, search: false });
    const [messages] = aiPrompts();
    expect(messages[0].content).toContain('shared jointly');
    expect(messages[1].content).toContain('Collab accounts: @eunicexplores, @aperitivosyd');
    expect(messages[1].content).toContain('Leichhardt');
    expect(new TextEncoder().encode(JSON.stringify(messages)).length).toBeLessThan(8000);
    expect(venues).toEqual([expect.objectContaining({ name: 'Aperitivo', address: 'Leichhardt, Sydney' })]);
  });

  it('uses the address in the collab account\'s own profile', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(answer([{ name: 'Aperitivo', address: 'Leichhardt, Sydney', type: 'food', order: 1 }]))
      .mockResolvedValueOnce(Response.json({ fetched: true, ogDescription: 'Aperitivo on Instagram: "Wood-fired pizza 163 Norton St, Leichhardt"' }));
    const [venue] = await extractVenuesFromLink(link, { verifySeparately: true, progress: post(collab), search: false });
    expect(venue.address).toContain('163 Norton St');
  });

  it('sends a normal post to the AI exactly as before', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(answer([]));
    await extractVenuesFromLink(link, { verifySeparately: true, progress: post(meta()), search: false });
    const [messages] = aiPrompts();
    expect(messages[0].content).not.toContain('shared jointly');
    expect(messages[1].content).not.toContain('Collab accounts');
  });

  it('does not warn "not mentioned in the post" for the venue that shared it, only for others', () => {
    expect(mentionedInSource(post(collab), 'Aperitivo')).toBe(true);
    expect(mentionedInSource(post(collab), 'Oyama Ramen')).toBe(false);
    expect(mentionedInSource(post(meta()), 'Aperitivo')).toBe(false);
  });

  const read = (name: string) => [{ name, address: '', type: 'food' as const, order: 1, tags: [] }];
  const place = (name: string) => ({ name, address: '163 Norton St, Leichhardt NSW 2040', lat: -33.88, lon: 151.15, type: 'food' as const });

  it('asks before using a name read only from the accounts when there is no suburb to check it against', async () => {
    mocks.search.mockResolvedValue([place('Aperitivo')]);
    const result = await findByName(read('Aperitivo'), post(collab), link, undefined);
    expect(result && 'choices' in result && result.choices).toHaveLength(1);
  });

  it('still confirms a name the caption itself gives on a collab between two creators', async () => {
    mocks.search.mockResolvedValue([place('Aperitivo')]);
    const creators = { ...meta({ accounts: ['christian_pizza_chef', 'aboutpizza'] }), ogDescription: 'Best pizza at Aperitivo' };
    expect(await findByName(read('Aperitivo'), post(creators), link, undefined)).toHaveProperty('venue');
  });
});
