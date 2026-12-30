import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guestSave, identifySharedVenue, keepEveryVenue, regionOnly, searchableName, startPointFrom, publishVenue, sharedPageLink, readGuestSave, saveSharedVenue, sendRecommendation, sendRecommendationLink, sendRecommendationMessage, sourceUrl } from './aiSave';
import { ProviderUnavailableError } from './providerErrors';

const mocks = vi.hoisted(() => ({
  extract: vi.fn(), byName: vi.fn(), search: vi.fn(), match: vi.fn(), choices: vi.fn(), maps: vi.fn(), lookup: vi.fn(), rpc: vi.fn(), updateTags: vi.fn(), session: { id: 'test-user' },
  openShared: vi.fn(), known: vi.fn(), byAccount: vi.fn(), named: vi.fn(), saveKnown: vi.fn(), remember: vi.fn(), noteHandles: vi.fn(), caption: vi.fn(),
  /** Which names the post itself mentions (by default, all of them). */
  mentioned: { names: null as string[] | null },
}));
vi.mock('./openai', () => ({
  extractVenuesFromLink: mocks.extract, hasSourceAddress: () => false, forgetPostRead: () => undefined,
  readPostCaption: (...args: unknown[]) => mocks.caption(...args) ?? Promise.resolve([]),
  captionPlainText: (meta?: { ogDescription?: string }) => meta?.ogDescription ?? '', captionFromShare: (text?: string) => text ?? '',
  mentionedInSource: (_progress: unknown, ...names: string[]) => !mocks.mentioned.names || names.some(name => mocks.mentioned.names!.includes(name)),
}));
vi.mock('./apiKeys', () => ({
  isGoogleMapsLink: mocks.maps,
  searchGooglePlaces: (...args: unknown[]) => mocks.search(...args) ?? Promise.resolve([]),
  verifyVenuePlaceDetailed: async (...args: unknown[]) => ({ match: await mocks.match(...args), candidates: mocks.choices(...args) ?? [] }),
}));
vi.mock('./aiSaveNameHint', async original => ({ ...(await original<typeof import('./aiSaveNameHint')>()), findByName: mocks.byName }));
// By default the shared lookup is unavailable, so AI Save behaves exactly as before it existed (own saves only).
vi.mock('./knownVenues', async original => ({
  ...(await original<typeof import('./knownVenues')>()),
  knownVenueLookup: (...args: unknown[]) => mocks.known(...args) ?? Promise.reject(new Error('not deployed')),
  venuesForHandles: (...args: unknown[]) => mocks.byAccount(...args) ?? Promise.resolve([]),
  venuesForNames: (...args: unknown[]) => mocks.named(...args) ?? Promise.resolve([]),
  saveKnownVenue: mocks.saveKnown, rememberHandles: (...args: unknown[]) => mocks.remember(...args) ?? Promise.resolve(),
  noteHandles: mocks.noteHandles,
}));
vi.mock('./geolocation', () => ({ quietLocation: async () => null }));
vi.mock('./edgeAuth', () => ({ edgeAuthHeaders: async () => ({ Authorization: 'Bearer session' }) }));
vi.mock('./supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: mocks.session.id } } } }) },
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ limit: mocks.lookup }) }) }) }),
    rpc: mocks.rpc,
  },
  updateSavedVenue: mocks.updateTags,
  openSharedVenue: async (id?: string | null) => (id ? await mocks.openShared(id) ?? null : null),
}));

const link = 'https://www.instagram.com/reel/test/';
const venue = { name: 'Cafe', address: '1 Test St', type: 'food' as const, link };

afterEach(() => {
  localStorage.clear();
  mocks.session.id = 'test-user';
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

describe('tags saved with a venue', () => {
  const row = { ...venue, id: 'persisted', tags: null as string[] | null };

  it('adds the tags AI Save read after the save, so a search for them finds the venue', async () => {
    mocks.rpc.mockResolvedValue({ data: row, error: null });
    mocks.updateTags.mockResolvedValue({ ...row, tags: ['pizza', 'dessert'] });
    const saved = await saveSharedVenue({ ...venue, tags: ['pizza', 'dessert'] }, link);
    expect(mocks.rpc.mock.calls[0][1].p_venue).not.toHaveProperty('tags');
    expect(mocks.updateTags).toHaveBeenCalledWith('persisted', { tags: ['pizza', 'dessert'] });
    expect(saved.tags).toEqual(['pizza', 'dessert']);
  });

  it('adds only the tags the saved venue does not already have', async () => {
    mocks.rpc.mockResolvedValue({ data: { ...row, tags: ['Pizza'] }, error: null });
    mocks.updateTags.mockResolvedValue({ ...row, tags: ['Pizza', 'vegan'] });
    await saveSharedVenue({ ...venue, tags: ['pizza', 'vegan'] }, link);
    expect(mocks.updateTags).toHaveBeenCalledWith('persisted', { tags: ['Pizza', 'vegan'] });
    mocks.updateTags.mockClear();
    mocks.rpc.mockResolvedValue({ data: { ...row, tags: ['pizza'] }, error: null });
    await saveSharedVenue({ ...venue, tags: ['pizza'] }, link);
    await saveSharedVenue(venue, link);
    expect(mocks.updateTags).not.toHaveBeenCalled();
  });

  it('still saves the venue when its tags cannot be added', async () => {
    mocks.rpc.mockResolvedValue({ data: row, error: null });
    mocks.updateTags.mockRejectedValue(new Error('offline'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(saveSharedVenue({ ...venue, tags: ['pizza'] }, link)).resolves.toEqual(row);
  });
});

describe('share venue persistence', () => {
  it('strips reel tracking but preserves a non-social query that identifies a place', () => {
    expect(sourceUrl(link + '?igsh=token')).toBe(link);
    expect(sourceUrl('https://maps.google.com/?cid=12#fragment')).toBe('https://maps.google.com/?cid=12');
    expect(() => sourceUrl('https://user:secret@example.com')).toThrow();
  });

  it('reuses an existing saved choice for the exact link without calling providers or writing', async () => {
    const row = { ...venue, id: 'existing' };
    mocks.lookup.mockResolvedValue({ data: [row], error: null });
    await expect(identifySharedVenue(link + '?igsh=test')).resolves.toMatchObject({ saved: row });
    expect(mocks.extract).not.toHaveBeenCalled();
    expect(mocks.match).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('marks a Google-confirmed venue the post never names, and leaves a named one unmarked', async () => {
    mocks.lookup.mockResolvedValue({ data: [], error: null });
    mocks.extract.mockResolvedValue([{ ...venue, name: 'Oyama Ramen' }]);
    mocks.match.mockResolvedValue({ ...venue, name: 'Oyama Ramen', address: '363 Anzac Parade, Kingsford NSW 2032', lat: 1, lon: 2 });
    mocks.mentioned.names = ['Ocean Royale'];
    try {
      const guessed = await identifySharedVenue(link);
      expect(guessed.venue).toMatchObject({ name: 'Oyama Ramen', lat: 1, mentioned: false });
      mocks.mentioned.names = ['Oyama Ramen'];
      const named = await identifySharedVenue(link + '?again');
      expect(named.venue?.mentioned).toBeUndefined();
    } finally {
      mocks.mentioned.names = null;
    }
  });

  it('returns the corroborated venue and waits for an explicit save', async () => {
    mocks.lookup.mockResolvedValue({ data: [], error: null });
    mocks.extract.mockResolvedValue([venue]);
    mocks.match.mockResolvedValue({ ...venue, address: '1 Test St, Australia', lat: 1, lon: 2 });
    const row = { ...venue, id: 'persisted' };
    mocks.rpc.mockResolvedValue({ data: row, error: null });
    const result = await identifySharedVenue(link);
    expect(result.venue).toMatchObject({ address: '1 Test St, Australia', lat: 1, lon: 2 });
    expect(result.candidates).toMatchObject([{ address: '1 Test St' }]);
    expect(mocks.rpc).not.toHaveBeenCalled();
    await expect(saveSharedVenue(result.venue!, link)).resolves.toEqual(row);
    expect(mocks.rpc).toHaveBeenCalledWith('save_shared_venue', {
      p_venue: expect.objectContaining({ link, lat: 1, lon: 2 }),
    });
  });

  describe('the cheap AI first, the AI with web search only when needed', () => {
    const real = { ...venue, name: 'Real Cafe', address: '9 Real St, Sydney NSW 2000' };
    const searches = () => mocks.extract.mock.calls.map(([, options]) => options.search);

    it('asks the plain AI first and does not search the web when Google confirms', async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValue([venue]);
      mocks.match.mockResolvedValue({ ...venue, lat: 1, lon: 2 });
      await identifySharedVenue(link);
      expect(searches()).toEqual([false]);
    });

    it('asks the AI with web search when the plain AI found nothing to look up', async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValueOnce([{ ...venue, address: '' }]).mockResolvedValueOnce([venue]);
      mocks.match.mockResolvedValue({ ...venue, lat: 1, lon: 2 });
      const result = await identifySharedVenue(link);
      expect(searches()).toEqual([false, true]);
      expect(result.venue).toBeDefined();
    });

    // Regression: with no place in the post, the AI with web search once guessed a US cafe for a UK bakery.
    it('asks Google for the venue name in the post before the AI with web search guesses where it is', async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValueOnce([{ ...venue, name: 'Boulangerie de Saigon', address: '' }]);
      mocks.byName.mockResolvedValue({ venue: { ...venue, name: 'Boulangerie de Saigon', address: 'Low Pavement, Nottingham, UK', venueToken: 't' } });
      const progress = {};
      const result = await identifySharedVenue(link, progress);
      expect(searches()).toEqual([false]);
      expect(mocks.match).not.toHaveBeenCalled();
      expect(result.venue).toMatchObject({ address: 'Low Pavement, Nottingham, UK' });
      expect(progress).toMatchObject({ nameSearched: true });
    });

    it('offers the branches to pick from when several places share the name, and again on a reopened screen', async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValueOnce([{ ...venue, address: '' }]);
      const choices = [{ ...venue, address: 'Sydney', order: 1, tags: [] }, { ...venue, address: 'Melbourne', order: 2, tags: [] }];
      mocks.byName.mockResolvedValue({ choices });
      const progress = {};
      const first = await identifySharedVenue(link, progress);
      expect(first).toMatchObject({ choices, issue: { reason: 'ambiguous' } });
      const again = await identifySharedVenue(link, progress);
      expect(again.choices).toEqual(choices);
      expect(mocks.byName).toHaveBeenCalledTimes(1);
      expect(searches()).toEqual([false]);
    });

    it('carries on to the AI with web search when the name search finds nothing or fails', async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValueOnce([{ ...venue, address: '' }]).mockResolvedValueOnce([venue]);
      mocks.byName.mockRejectedValue(new Error('down'));
      mocks.match.mockResolvedValue({ ...venue, lat: 1, lon: 2 });
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect((await identifySharedVenue(link)).venue).toBeDefined();
      expect(searches()).toEqual([false, true]);
    });

    it('searches the web once when Google cannot match the plain answer, then checks Google again', async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValueOnce([venue]).mockResolvedValueOnce([real]);
      mocks.match.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...real, lat: 1, lon: 2 });
      const progress = {};
      const result = await identifySharedVenue(link, progress);
      expect(searches()).toEqual([false, true]);
      expect(mocks.match).toHaveBeenCalledTimes(2);
      expect(result.venue).toMatchObject({ name: 'Real Cafe' });
      expect(progress).toMatchObject({ searched: true });
    });

    it('never searches a second time, and offers Google choices when nothing matches', async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValueOnce([venue]).mockResolvedValueOnce([real]);
      mocks.match.mockResolvedValue(null);
      const progress = {};
      const result = await identifySharedVenue(link, progress);
      expect(searches()).toEqual([false, true]);
      expect(result.issue).toMatchObject({ reason: 'no_match' });
      mocks.extract.mockClear();
      await identifySharedVenue(link, { ...progress, candidates: [{ ...venue, order: 1, tags: [] }] });
      expect(mocks.extract).not.toHaveBeenCalled();
    });

    it('does not send the same answer to Google twice', async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValue([venue]);
      mocks.match.mockResolvedValue(null);
      await identifySharedVenue(link);
      expect(searches()).toEqual([false, true]);
      expect(mocks.match).toHaveBeenCalledOnce();
    });

    it('never replaces details the user corrected', async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.match.mockResolvedValue(null);
      await identifySharedVenue(link, { checkedSaved: true, candidates: [{ ...venue, order: 1, tags: [] }] });
      expect(mocks.extract).not.toHaveBeenCalled();
    });
  });

  it('does not save ambiguous, missing, or unverified addresses', async () => {
    mocks.lookup.mockResolvedValue({ data: [], error: null });
    mocks.extract.mockResolvedValueOnce([venue, { ...venue, name: 'Other' }])
      .mockResolvedValueOnce([{ ...venue, address: '' }]).mockResolvedValueOnce([venue]);
    mocks.match.mockResolvedValue(null);
    for (let i = 0; i < 3; i++) await expect(identifySharedVenue(link)).resolves.not.toHaveProperty('saved');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('leaves source conflicts and ambiguous captions for manual correction', async () => {
    mocks.lookup.mockResolvedValue({ data: [], error: null });
    const candidate = { ...venue, requiresManualCorrection: true };
    mocks.extract.mockResolvedValue([candidate]);
    await expect(identifySharedVenue(link)).resolves.toEqual({
      candidates: [candidate], issue: { stage: 'verify', retryable: false, reason: 'needs_review' },
    });
    expect(mocks.match).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  /**
   * Regression, 1 Dec 2026: a reel naming four waterfalls only in hashtags. The plain AI read all four (no addresses),
   * then the AI with web search returned one, and its answer replaced the list: AI Save offered 1 of 4.
   */
  describe('a post that names several venues without addresses', () => {
    const named = (name: string) => ({ ...venue, name, address: '', type: 'activity' as const, order: 1, tags: [] });
    const falls = ['Florence Falls', 'Wallaman Falls', 'Blackdown Falls', 'Wooroonooran'].map(named);
    const place = (name: string, address: string) => ({ name, address, type: 'activity' as const, lat: -17, lon: 145, venueToken: 't-' + name });

    it('keeps every venue the post named when the web search finds fewer', () => {
      const kept = keepEveryVenue(falls, [{ ...named('Wallaman Falls'), address: 'Lookout Rd, Wallaman QLD 4850' }]);
      expect(kept.map(item => item.name)).toEqual(['Florence Falls', 'Wallaman Falls', 'Blackdown Falls', 'Wooroonooran']);
      expect(kept[1].address).toBe('Lookout Rd, Wallaman QLD 4850');
      expect(kept.map(item => item.order)).toEqual([1, 2, 3, 4]);
    });

    it('uses the web search answer as it is when the post named one venue or none', () => {
      const searched = [{ ...named('Real Cafe'), address: '9 Real St' }];
      expect(keepEveryVenue([named('Cafe')], searched)).toBe(searched);
      expect(keepEveryVenue([], searched)).toBe(searched);
    });

    it('offers all four, checking each by name on Google: one exact name is confirmed, several are only suggested', async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValueOnce(falls).mockResolvedValueOnce([{ ...named('Wallaman Falls'), address: 'Lookout Rd, Wallaman QLD 4850' }]);
      mocks.match.mockResolvedValue(place('Wallaman Falls', 'Lookout Rd, Wallaman QLD 4850'));
      mocks.search.mockImplementation(async (query: string) => ({
        'Florence Falls': [place('Florence Falls', 'Litchfield Park NT 0822'), place('Florence Falls Campground', 'Litchfield Park NT 0822')],
        'Blackdown Falls': [place('Blackdown Tableland National Park', 'Blackdown QLD 4702')],
        'Wooroonooran': [place('Wooroonooran National Park', 'Wooroonooran QLD 4860'), place('Wooroonooran Safari', 'Cairns QLD')],
      } as Record<string, unknown[]>)[query] ?? []);
      const result = await identifySharedVenue(link);
      const rows = result.rows ?? [];
      expect(rows.map(row => row.venue.name)).toEqual(['Florence Falls', 'Wallaman Falls', 'Blackdown Falls', 'Wooroonooran']);
      expect(rows.map(row => row.verified)).toEqual([true, true, false, false]);
      expect(rows[0].venue.address).toBe('Litchfield Park NT 0822');
      expect(rows[3].suggestion?.name).toBe('Wooroonooran National Park');
      expect(mocks.rpc).not.toHaveBeenCalled();
    });
  });

  describe('a post that names several venues', () => {
    const item = (name: string, address = '1 Test St, Sydney NSW 2000') => ({ ...venue, name, address, order: 1, tags: ['pizza'] });

    it('checks every venue with Google and returns one row each, confirmed or not', async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValue([item('A'), item('B'), item('C')]);
      mocks.match.mockImplementation(async (details: { name: string }) =>
        details.name === 'B' ? null : { name: details.name + ' (Google)', address: '2 Real St', type: 'food', lat: 1, lon: 2 });
      const result = await identifySharedVenue(link);
      expect(result.issue).toBeUndefined();
      expect(result.rows?.map(row => [row.venue.name, row.verified])).toEqual([['A (Google)', true], ['B', false], ['C (Google)', true]]);
      expect(result.rows?.[0].venue).toMatchObject({ address: '2 Real St', lat: 1, lon: 2, link, tags: ['pizza'] });
      expect(result.rows?.[1].venue).toMatchObject({ address: '1 Test St, Sydney NSW 2000', lat: null, lon: null });
      expect(mocks.match).toHaveBeenCalledTimes(3);
    });

    it('marks each row the post never names, confirmed by Google or not', async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValue([item('Ame'), item('The Palace')]);
      mocks.match.mockImplementation(async (details: { name: string }) => ({ name: details.name, address: '2 Real St', type: 'food', lat: 1, lon: 2 }));
      mocks.mentioned.names = ['The Palace'];
      try {
        const result = await identifySharedVenue(link);
        expect(result.rows?.map(row => [row.venue.name, row.verified, row.mentioned])).toEqual([['Ame', true, false], ['The Palace', true, undefined]]);
      } finally {
        mocks.mentioned.names = null;
      }
    });

    // Update 14 (I2, 25 Nov): @handles reached Google as one word, and Google's closest place was thrown away.
    it('sends an @handle to Google as words and keeps the original name on screen', async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValue([item('connection_n_co.rosebery', 'Rosebery, Sydney'), item('B-side cafe', 'Darling Point, Sydney')]);
      mocks.match.mockResolvedValue(null);
      const result = await identifySharedVenue(link);
      expect(mocks.match.mock.calls.map(([details]) => (details as { name: string }).name)).toEqual(['connection n co rosebery', 'B-side cafe']);
      expect(result.rows?.[0].venue.name).toBe('connection_n_co.rosebery');
    });

    // 1 Dec 2026: a Google place with exactly the venue's name ("brothersbencafe" / "Brothers Ben Cafe") is confirmed and
    // ticked, not left as "Is this it?". A different name is still only a suggestion.
    it("confirms Google's closest place when its name is exactly the venue's", async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValue([item('brothersbencafe', 'Petersham, Sydney'), item('A')]);
      const place = { name: 'Brothers Ben Cafe', address: '1 Crystal St, Petersham NSW 2049', lat: -33.89, lon: 151.15 };
      mocks.match.mockImplementation(async (details: { name: string }) => details.name === 'A' ? { name: 'A', address: '1 Test St', type: 'food', lat: 1, lon: 2 } : null);
      mocks.choices.mockImplementation((details: { name: string }) => details.name === 'A' ? [] : [place]);
      const result = await identifySharedVenue(link);
      expect(result.rows?.[0]).toMatchObject({ verified: true, venue: { name: 'Brothers Ben Cafe', address: place.address, lat: place.lat, lon: place.lon } });
      expect(result.rows?.[0].suggestion).toBeUndefined();
    });

    it("keeps Google's closest place as a suggestion when its name is different", async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValue([item('brothersbencafe', 'Petersham, Sydney'), item('A')]);
      const place = { name: 'Brothers Ben Cafe Annandale', address: '1 Crystal St, Petersham NSW 2049', lat: -33.89, lon: 151.15 };
      mocks.match.mockImplementation(async (details: { name: string }) => details.name === 'A' ? { name: 'A', address: '1 Test St', type: 'food', lat: 1, lon: 2 } : null);
      mocks.choices.mockImplementation((details: { name: string }) => details.name === 'A' ? [] : [place]);
      const result = await identifySharedVenue(link);
      expect(result.rows?.[0]).toMatchObject({ verified: false, suggestion: place, venue: { name: 'brothersbencafe', lat: null } });
      expect(result.rows?.[1].suggestion).toBeUndefined();
    });

    it('reads only real handles as handles', () => {
      expect(searchableName('@b_side_cafe')).toBe('b side cafe');
      expect(searchableName('sanjava2.0')).toBe('sanjava2 0');
      expect(searchableName('Feng You')).toBe('Feng You');
      expect(searchableName('St. Ali Cafe')).toBe('St. Ali Cafe');
      expect(searchableName('brothersbencafe')).toBe('brothersbencafe');
    });

    it('takes at most ten venues', async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValue('ABCDEFGHIJKL'.split('').map(name => item(name)));
      mocks.match.mockResolvedValue(null);
      const result = await identifySharedVenue(link);
      expect(result.rows).toHaveLength(10);
      expect(mocks.match).toHaveBeenCalledTimes(10);
    });

    it('keeps a venue with no address as an unconfirmed row without asking Google', async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValue([item('A'), item('B', '')]);
      mocks.match.mockResolvedValue({ name: 'A', address: '1 Test St', type: 'food', lat: 1, lon: 2 });
      const result = await identifySharedVenue(link);
      expect(result.rows?.map(row => row.verified)).toEqual([true, false]);
      expect(mocks.match).toHaveBeenCalledOnce();
    });

    it('keeps the venues that were checked when one check fails, and reports a service problem only if all fail', async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValue([item('A'), item('B')]);
      mocks.match.mockRejectedValueOnce(new ProviderUnavailableError('unavailable', 503))
        .mockResolvedValueOnce({ name: 'B', address: '1 Test St', type: 'food', lat: 1, lon: 2 });
      const result = await identifySharedVenue(link);
      expect(result.rows?.map(row => row.verified)).toEqual([false, true]);
      mocks.match.mockRejectedValue(new ProviderUnavailableError('unavailable', 503));
      const failed = await identifySharedVenue(link, { checkedSaved: true, candidates: [item('A'), item('B')] });
      expect(failed.rows).toBeUndefined();
      expect(failed.issue).toMatchObject({ reason: 'unavailable' });
    });

    it('does not check again when the dialog is reopened', async () => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValue([item('A'), item('B')]);
      mocks.match.mockResolvedValue(null);
      const progress = {};
      await identifySharedVenue(link, progress);
      mocks.match.mockClear();
      mocks.extract.mockClear();
      const again = await identifySharedVenue(link, progress);
      expect(again.rows).toHaveLength(2);
      expect(mocks.match).not.toHaveBeenCalled();
      expect(mocks.extract).not.toHaveBeenCalled();
    });
  });

  it('reports a Google answer that matched nothing as no match', async () => {
    mocks.lookup.mockResolvedValue({ data: [], error: null });
    mocks.extract.mockResolvedValue([venue]);
    mocks.match.mockResolvedValue(null);
    await expect(identifySharedVenue(link)).resolves.toMatchObject({
      issue: { stage: 'verify', retryable: false, reason: 'no_match' },
    });
  });

  it.each(['auth', 'busy', 'limit', 'unavailable'] as const)(
    'reports a %s provider problem during verification as retryable, never as no match', async (reason) => {
      mocks.lookup.mockResolvedValue({ data: [], error: null });
      mocks.extract.mockResolvedValue([venue]);
      mocks.match.mockRejectedValue(new ProviderUnavailableError(reason, 503));
      const result = await identifySharedVenue(link);
      expect(result.issue).toMatchObject({ stage: 'verify', retryable: true, reason });
      expect(result.candidates).toEqual([venue]);
      expect(mocks.rpc).not.toHaveBeenCalled();
    });

  it('does not offer a retry for an exact request the backend already saw', async () => {
    mocks.lookup.mockResolvedValue({ data: [], error: null });
    mocks.extract.mockResolvedValue([venue]);
    mocks.match.mockRejectedValue(new ProviderUnavailableError('duplicate', 409, 'duplicate_request'));
    await expect(identifySharedVenue(link)).resolves.toMatchObject({
      issue: { stage: 'verify', retryable: false, reason: 'duplicate' },
    });
  });

  it('reports a provider problem during identification as a service problem, not a missing venue', async () => {
    mocks.lookup.mockResolvedValue({ data: [], error: null });
    mocks.extract.mockRejectedValueOnce(new ProviderUnavailableError('limit', 429, 'budget_exhausted'));
    await expect(identifySharedVenue(link)).resolves.toMatchObject({
      candidates: [], issue: { stage: 'identify', retryable: true, reason: 'limit' },
    });
    mocks.extract.mockResolvedValueOnce([]);
    const none = await identifySharedVenue(link);
    expect(none.issue).toEqual({ stage: 'identify', retryable: true });
  });

  it('reuses identification after a verification failure, and reuses verification after a write failure', async () => {
    const progress = {};
    const row = { ...venue, id: 'persisted' };
    mocks.lookup.mockResolvedValue({ data: [], error: null });
    mocks.extract.mockResolvedValue([venue]);
    mocks.match.mockRejectedValueOnce(new Error('Places unavailable'))
      .mockResolvedValueOnce({ ...venue, lat: 1, lon: 2 });
    mocks.rpc.mockResolvedValueOnce({ data: null, error: new Error('Write failed') })
      .mockResolvedValueOnce({ data: row, error: null });

    await expect(identifySharedVenue(link, progress)).resolves.toMatchObject({ candidates: [venue], issue: { stage: 'verify' } });
    const { venue: verified } = await identifySharedVenue(link, progress);
    expect(verified).toMatchObject({ ...venue, lat: 1, lon: 2 });
    await expect(saveSharedVenue(verified!, link)).rejects.toThrow('Write failed');
    await expect(saveSharedVenue(verified!, link)).resolves.toEqual(row);
    expect(mocks.lookup).toHaveBeenCalledOnce();
    expect(mocks.extract).toHaveBeenCalledOnce();
    expect(mocks.match).toHaveBeenCalledTimes(2);
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
    expect(mocks.rpc.mock.calls[0]).toEqual(mocks.rpc.mock.calls[1]);
  });

  it('uses a Maps link directly and reports a failed identification separately', async () => {
    const mapsLink = 'https://maps.app.goo.gl/test';
    mocks.maps.mockReturnValueOnce(true);
    mocks.lookup.mockResolvedValue({ data: [], error: null });
    mocks.match.mockResolvedValue(null);
    await expect(identifySharedVenue(mapsLink)).resolves.toMatchObject({ issue: { stage: 'verify' } });
    expect(mocks.match).toHaveBeenCalledWith({ url: mapsLink }, expect.stringMatching(/^[0-9a-f-]{36}$/));
    expect(mocks.extract).not.toHaveBeenCalled();

    mocks.extract.mockRejectedValueOnce(new Error('AI unavailable'));
    await expect(identifySharedVenue(link)).resolves.toMatchObject({ issue: { stage: 'identify' } });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('asks for the venue photo before a confirmed link goes out, and shares anyway if that fails', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://crpkzysdtnoomzimibhe.supabase.co');
    vi.stubEnv('VITE_STAGING_RECOMMENDATION_ORIGIN', 'https://staging.example.test');
    mocks.rpc.mockResolvedValue({ data: 'recommendation-id', error: null });
    const photo = vi.fn(async () => Response.json({ url: null }));
    vi.stubGlobal('fetch', photo);
    await publishVenue({ ...venue, venueToken: 'stamp' }, undefined, { unverified: false });
    expect(photo).toHaveBeenCalledWith('https://crpkzysdtnoomzimibhe.supabase.co/functions/v1/venue-photo',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ recommendation_id: 'recommendation-id', venue_token: 'stamp' }) }));
    photo.mockClear();
    await publishVenue(venue, undefined, { unverified: true });
    expect(photo).not.toHaveBeenCalled();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(publishVenue(venue)).resolves.toBe('https://staging.example.test/venue/recommendation-id');
    vi.unstubAllGlobals();
  });

  it('links a staging recommendation to the staging guest route', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({})));
    vi.stubEnv('VITE_SUPABASE_URL', 'https://crpkzysdtnoomzimibhe.supabase.co');
    vi.stubEnv('VITE_STAGING_RECOMMENDATION_ORIGIN', 'https://staging.example.test');
    mocks.rpc.mockResolvedValue({ data: 'recommendation-id', error: null });

    const details = { ...venue, lat: 1, lon: 2, personal_note: 'private' };
    await expect(publishVenue(details))
      .resolves.toBe('https://staging.example.test/venue/recommendation-id');
    expect(mocks.rpc).toHaveBeenCalledWith('publish_standalone_venue_recommendation', { p_venue: venue });
  });

  it('flags an unverified venue in the public link, and only then', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({})));
    vi.stubEnv('VITE_SUPABASE_URL', 'https://crpkzysdtnoomzimibhe.supabase.co');
    vi.stubEnv('VITE_STAGING_RECOMMENDATION_ORIGIN', 'https://staging.example.test');
    mocks.rpc.mockResolvedValue({ data: 'recommendation-id', error: null });
    await expect(publishVenue(venue, undefined, { unverified: true }))
      .resolves.toBe('https://staging.example.test/venue/recommendation-id?u=1');
    await expect(publishVenue(venue, undefined, { unverified: false }))
      .resolves.toBe('https://staging.example.test/venue/recommendation-id');
  });

  it('shares the message and the link as two separate shares', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    try {
      await expect(sendRecommendationMessage('Down?')).resolves.toBe('shared');
      await expect(sendRecommendationLink('https://example.com/v/test', 'Yee3')).resolves.toBe('shared');
      expect(share.mock.calls).toEqual([
        [{ title: 'Venue recommendation', text: 'Down?' }],
        [{ title: 'Yee3', url: 'https://example.com/v/test' }],
      ]);
    } finally {
      Reflect.deleteProperty(navigator, 'share');
    }
  });

  it('fails before publishing when a staging URL is missing or points to production', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://crpkzysdtnoomzimibhe.supabase.co');
    vi.stubEnv('VITE_STAGING_RECOMMENDATION_ORIGIN', '');
    await expect(publishVenue(venue)).rejects.toThrow('Public recommendation URL is unavailable');
    vi.stubEnv('VITE_STAGING_RECOMMENDATION_ORIGIN', 'https://www.theunsaved.app');
    await expect(publishVenue(venue)).rejects.toThrow('Public recommendation URL is unavailable');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('persists guest saves and overwrites the same recommendation key', () => {
    guestSave('public-id', venue);
    guestSave('public-id', { ...venue, name: 'Updated Cafe' });
    expect(localStorage.length).toBe(1);
    expect(readGuestSave('public-id')?.name).toBe('Updated Cafe');
  });

  it('does not copy when the system share sheet is cancelled', async () => {
    Object.defineProperty(navigator, 'share', {
      configurable: true, value: vi.fn().mockRejectedValue(new DOMException('Cancelled', 'AbortError')),
    });
    try {
      await expect(sendRecommendation('Try this', 'https://example.com/v/test')).resolves.toBe('cancelled');

    } finally {
      Reflect.deleteProperty(navigator, 'share');
    }
  });
});

/**
 * One AI Save attempt is one id, sent with every request it makes, so the
 * server counts it once however many functions it calls. It survives retries
 * and an accidental close, and ends when the venue is saved.
 */
describe('AI Save attempt ids', () => {
  const other = 'https://www.tiktok.com/@user/video/123';
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const ready = () => {
    mocks.lookup.mockResolvedValue({ data: [], error: null });
    mocks.extract.mockResolvedValue([venue]);
    mocks.match.mockResolvedValue({ ...venue, lat: 1, lon: 2 });
  };
  const idsUsed = () => [
    ...mocks.extract.mock.calls.map(([, options]) => options?.attemptId),
    ...mocks.match.mock.calls.map(([, attemptId]) => attemptId),
  ];

  it('uses one id for the extraction and the verification of an attempt', async () => {
    ready();
    const progress: Record<string, unknown> = {};
    await identifySharedVenue(link, progress);
    const [id, second] = idsUsed();
    expect(id).toMatch(uuid);
    expect(second).toBe(id);
    expect(progress.attemptId).toBe(id);
  });

  it('keeps the id when the same attempt is retried', async () => {
    ready();
    mocks.match.mockRejectedValueOnce(new ProviderUnavailableError('unavailable', 503)).mockResolvedValue({ ...venue, lat: 1, lon: 2 });
    const progress = {};
    await identifySharedVenue(link, progress);
    await identifySharedVenue(link, progress);
    expect(new Set(idsUsed()).size).toBe(1);
  });

  it('keeps the id after an accidental close: reopening the same link continues the attempt', async () => {
    ready();
    await identifySharedVenue(link, {});
    await identifySharedVenue(link, {});
    expect(mocks.extract).toHaveBeenCalledTimes(2);
    expect(new Set(idsUsed()).size).toBe(1);
  });

  it('starts a new attempt for a different link, and for a different account', async () => {
    ready();
    await identifySharedVenue(link, {});
    await identifySharedVenue(other, {});
    mocks.session.id = 'someone-else';
    await identifySharedVenue(link, {});
    expect(new Set(idsUsed()).size).toBe(3);
  });

  it('ends the attempt when the venue is saved, so the next intentional save is a new one', async () => {
    ready();
    mocks.rpc.mockResolvedValue({ data: { ...venue, id: 'saved' }, error: null });
    const first = {};
    const { venue: verified } = await identifySharedVenue(link, first);
    await saveSharedVenue(verified!, link);
    await identifySharedVenue(link, {});
    const ids = idsUsed();
    expect(new Set(ids).size).toBe(2);
    expect(ids[0]).not.toBe(ids[ids.length - 1]);
  });

  it('keeps the attempt when a save fails, so the retry is the same attempt', async () => {
    ready();
    mocks.rpc.mockResolvedValue({ data: null, error: new Error('Write failed') });
    const { venue: verified } = await identifySharedVenue(link, {});
    await expect(saveSharedVenue(verified!, link)).rejects.toThrow('Write failed');
    await identifySharedVenue(link, {});
    expect(new Set(idsUsed()).size).toBe(1);
  });

  it('does not reuse an id once it is nearly as old as the server will accept', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-17T10:00:00Z'));
    ready();
    await identifySharedVenue(link, {});
    vi.setSystemTime(new Date('2026-11-17T10:24:00Z'));
    await identifySharedVenue(link, {});
    expect(new Set(idsUsed()).size).toBe(1);
    vi.setSystemTime(new Date('2026-11-17T10:26:00Z'));
    await identifySharedVenue(link, {});
    expect(new Set(idsUsed()).size).toBe(2);
  });

  it.each(['attempt_expired', 'attempt_limit'] as const)('drops the id when the server says %s, so the retry is a new attempt', async (reason) => {
    ready();
    mocks.match.mockRejectedValueOnce(new ProviderUnavailableError(reason, 410, reason)).mockResolvedValue({ ...venue, lat: 1, lon: 2 });
    const progress = {};
    const refused = await identifySharedVenue(link, progress);
    expect(refused.issue).toMatchObject({ stage: 'verify', retryable: true, reason });
    await identifySharedVenue(link, progress);
    const ids = idsUsed();
    expect(new Set(ids).size).toBe(2);
    expect(ids[ids.length - 1]).not.toBe(ids[0]);
  });

  it('reports the testing limit with the wait, keeps the id, and keeps the retry available', async () => {
    ready();
    mocks.match.mockRejectedValueOnce(new ProviderUnavailableError('testing_limit', 429, 'testing_limit', undefined, 723));
    const progress = {};
    const refused = await identifySharedVenue(link, progress);
    expect(refused.issue).toMatchObject({ stage: 'verify', retryable: true, reason: 'testing_limit', retryAfterSeconds: 723 });
    expect(refused.candidates).toEqual([venue]);
    mocks.match.mockResolvedValue({ ...venue, lat: 1, lon: 2 });
    await identifySharedVenue(link, progress);
    expect(new Set(idsUsed()).size).toBe(1);
  });

  it('still works when browser storage is unavailable, with one id for the dialog', async () => {
    ready();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    const progress = {};
    await identifySharedVenue(link, progress);
    await identifySharedVenue(link, progress);
    expect(idsUsed()[0]).toMatch(uuid);
    expect(new Set(idsUsed()).size).toBe(1);
  });

  it('sends no id for a saved link, because no provider is called', async () => {
    mocks.lookup.mockResolvedValue({ data: [{ ...venue, id: 'existing' }], error: null });
    await identifySharedVenue(link, {});
    expect(idsUsed()).toEqual([]);
    expect(localStorage.length).toBe(0);
  });
});

describe('saves linked to the shared venue', () => {
  const stamped = { ...venue, lat: 1, lon: 2, tags: ['category:cafe'], venueToken: 'stamp' };
  const row = { ...venue, id: 'linked', venue_id: 'shared-1', tags: [] as string[] };

  it('saves a stamped Google place through save-verified-venue', async () => {
    const fetchMock = vi.fn(async () => Response.json(row));
    vi.stubGlobal('fetch', fetchMock);
    mocks.updateTags.mockResolvedValue({ ...row, tags: ['category:cafe'] });
    await expect(saveSharedVenue(stamped, link)).resolves.toMatchObject({ id: 'linked' });
    expect(mocks.rpc).not.toHaveBeenCalled();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/functions\/v1\/save-verified-venue$/);
    expect(JSON.parse(String(init.body))).toEqual({
      venueToken: 'stamp', name: 'Cafe', address: '1 Test St', type: 'food', link, category: 'cafe',
    });
    vi.unstubAllGlobals();
  });

  it('falls back to the usual save when the linked save is refused', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'invalid_venue_token' }, { status: 400 })));
    mocks.rpc.mockResolvedValue({ data: { ...row, id: 'plain', venue_id: null }, error: null });
    mocks.updateTags.mockImplementation(async (id: string, patch: object) => ({ ...row, id, venue_id: null, ...patch }));
    await expect(saveSharedVenue(stamped, link)).resolves.toMatchObject({ id: 'plain' });
    expect(mocks.rpc).toHaveBeenCalledWith('save_shared_venue', {
      p_venue: { name: 'Cafe', address: '1 Test St', type: 'food', lat: 1, lon: 2, link },
    });
    vi.unstubAllGlobals();
  });

  it('falls back when the network fails, and never sends the stamp to the database', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    mocks.rpc.mockResolvedValue({ data: { ...row, id: 'plain' }, error: null });
    await saveSharedVenue(stamped, link);
    expect(JSON.stringify(mocks.rpc.mock.calls)).not.toContain('stamp');
    vi.unstubAllGlobals();
  });

  it('saves an unstamped venue the usual way without calling the server', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    mocks.rpc.mockResolvedValue({ data: { ...row, id: 'plain' }, error: null });
    await saveSharedVenue(venue, link);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

const slideMock = vi.hoisted(() => ({ find: vi.fn() }));
vi.mock('./aiSaveSlides', () => ({ findFromSlides: slideMock.find }));

describe('carousel slide reading (backup step)', () => {
  const carousel = 'https://www.instagram.com/p/carousel/';
  const slides = ['https://x.cdninstagram.com/1.jpg', 'https://x.cdninstagram.com/2.jpg'];
  const slideRow = { venue: { ...venue, name: 'Phuong 18', link: carousel }, verified: true };
  const post = (items: unknown[], withSlides = true) => mocks.extract.mockImplementation(async (_url: string, options: { progress: Record<string, unknown> }) => {
    options.progress.metadata = { platform: 'instagram', ...(withSlides ? { slides } : {}) };
    return items;
  });
  const setup = () => { mocks.lookup.mockResolvedValue({ data: [], error: null }); mocks.maps.mockReturnValue(false); };

  it('reads the slides when the post gives nothing to save, and keeps the result for a reopened screen', async () => {
    setup();
    post([]);
    slideMock.find.mockResolvedValue([slideRow]);
    const progress = {};
    expect((await identifySharedVenue(carousel, progress)).rows).toEqual([slideRow]);
    expect(slideMock.find).toHaveBeenCalledOnce();
    mocks.extract.mockClear();
    expect((await identifySharedVenue(carousel, progress)).rows).toEqual([slideRow]);
    expect(slideMock.find).toHaveBeenCalledOnce();
    expect(mocks.extract).not.toHaveBeenCalled();
  });

  it('never reads the slides when the usual reading found a venue', async () => {
    setup();
    post([{ name: 'Cafe', address: '1 Test St', type: 'food', order: 1, tags: [] }]);
    mocks.match.mockResolvedValue({ name: 'Cafe', address: '1 Test St', lat: 1, lon: 2 });
    expect((await identifySharedVenue(carousel, {})).venue?.name).toBe('Cafe');
    expect(slideMock.find).not.toHaveBeenCalled();
  });

  it('never runs for a post that is not a carousel', async () => {
    setup();
    post([], false);
    await identifySharedVenue(carousel, {});
    expect(slideMock.find).not.toHaveBeenCalled();
  });

  // Regression (1 Dec 2026, walkmyworld carousel): "Blue Mountains" from a hashtag counted as something to save,
  // so the six hikes written on the slides were never read.
  it('reads the slides when the only thing found is a region or a venue with no address', async () => {
    setup();
    post([
      { name: 'Walk My World', address: '', type: 'activity', order: 1, tags: [] },
      { name: 'Blue Mountains', address: 'Blue Mountains, New South Wales', type: 'activity', order: 2, tags: [] },
    ]);
    mocks.match.mockResolvedValue({ name: 'Blue Mountains', address: 'Blue Mountains, New South Wales', lat: 1, lon: 2 });
    slideMock.find.mockResolvedValue([slideRow]);
    expect((await identifySharedVenue(carousel, {})).rows).toEqual([slideRow]);
    expect(slideMock.find).toHaveBeenCalledOnce();
  });

  it('keeps the usual result when the slides give nothing, or reading them fails', async () => {
    setup();
    post([]);
    slideMock.find.mockResolvedValueOnce(null);
    expect((await identifySharedVenue(carousel, {})).issue?.stage).toBe('identify');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    slideMock.find.mockRejectedValueOnce(new Error('AI down'));
    expect((await identifySharedVenue(carousel, {})).issue?.stage).toBe('identify');
  });
});

describe('regionOnly', () => {
  it('is a region when the address is only the name and its state, with no street number', () => {
    expect(regionOnly('Blue Mountains', 'Blue Mountains, New South Wales')).toBe(true);
    expect(regionOnly('Blue Mountains', 'Blue Mountains')).toBe(true);
  });
  it('is a place when the address has a street number or says something else', () => {
    expect(regionOnly('Sphinx memorial track', 'Bobbin Head Rd, North Turramurra NSW 2074')).toBe(false);
    expect(regionOnly('Dee Why Beach', 'Dee Why, Northern Beaches, Sydney')).toBe(false);
    expect(regionOnly('Palmer & Co.', 'Abercrombie Lane, Sydney NSW 2000')).toBe(false);
    expect(regionOnly('Thornleigh walk', '1 Morgan St, Thornleigh NSW 2120')).toBe(false);
  });
  // 1 Dec 2026: Google's suburb "Thornleigh NSW 2120, Australia" was saved as a venue; a postcode is still only an area.
  it('is a region when the address adds only a postcode and the country', () => {
    expect(regionOnly('Thornleigh', 'Thornleigh NSW 2120, Australia')).toBe(true);
  });
});

describe('startPointFrom', () => {
  it('reads where a walk starts from the caption', () => {
    expect(startPointFrom('A beginner walk\n📍 Start: Thornleigh Train Station\n🥾 Beginner-friendly | Easy walk')).toBe('Thornleigh Train Station');
    expect(startPointFrom('Starting point - Spit Bridge #sydney')).toBe('Spit Bridge');
    expect(startPointFrom('The loop starts at Bondi Beach, then heads south.')).toBe('Bondi Beach');
  });
  it('finds nothing when the caption never says where it starts', () => {
    expect(startPointFrom('Start your day with the best croissant in Sydney')).toBeNull();
    expect(startPointFrom('No car needed for this hidden city trail')).toBeNull();
  });
});

describe('a post that names only an area (the Thornleigh bushwalk, 1 Dec 2026)', () => {
  const caption = 'No car needed for this hidden city trail\n📍 Start: Thornleigh Train Station\n🥾 Beginner-friendly | Easy walk\n#sydney #hiking #bushwalk';
  const suburb = { name: 'Thornleigh', address: 'Thornleigh NSW 2120, Australia', type: 'activity', lat: -33.73, lon: 151.08 };
  const setUp = () => {
    mocks.lookup.mockResolvedValue({ data: [], error: null });
    mocks.extract.mockResolvedValue([{ name: 'Thornleigh', address: 'Thornleigh NSW 2120', type: 'activity', order: 1, tags: [] }]);
    mocks.byName.mockResolvedValue(null);
    mocks.match.mockResolvedValue(suburb);
  };

  it('never offers the suburb as the venue, and offers where the walk starts instead, unpicked', async () => {
    setUp();
    mocks.search.mockResolvedValue([{ name: 'Thornleigh', address: 'Station St, Thornleigh NSW 2120', lat: -33.732, lon: 151.079 }]);
    const result = await identifySharedVenue(link, { identification: { sharedText: caption } });
    expect(result.venue).toBeUndefined();
    expect(mocks.search.mock.calls[0][0]).toBe('Thornleigh Train Station');
    expect(result.choices).toEqual([expect.objectContaining({ name: 'Walk from Thornleigh Train Station', address: 'Station St, Thornleigh NSW 2120', lat: -33.732 })]);
    expect(result.issue).toMatchObject({ reason: 'no_match', weak: true, areaOnly: { area: 'Thornleigh', search: 'Thornleigh walk' } });
  });

  it('offers nothing to pick when the caption does not say where it starts', async () => {
    setUp();
    const result = await identifySharedVenue(link, { identification: { sharedText: 'A lovely bushwalk near the city #hiking' } });
    expect(result.venue).toBeUndefined();
    expect(result.choices).toEqual([]);
    expect(result.issue?.areaOnly).toEqual({ area: 'Thornleigh', search: 'Thornleigh walk' });
    expect(mocks.search).not.toHaveBeenCalled();
  });

  // 2 Dec 2026: "Walk from ..." counted as something to save, so a carousel naming the walk on its slides was never read.
  it('still reads a carousel\'s slides, and keeps "Walk from ..." when they name nothing', async () => {
    setUp();
    mocks.search.mockResolvedValue([{ name: 'Thornleigh', address: 'Station St, Thornleigh NSW 2120', lat: -33.732, lon: 151.079 }]);
    const metadata = { platform: 'instagram', slides: ['https://x.cdninstagram.com/1.jpg', 'https://x.cdninstagram.com/2.jpg'] } as unknown as NonNullable<NonNullable<Parameters<typeof identifySharedVenue>[1]>['identification']>['metadata'];
    const walk = { venue: { name: 'Benowie Track', address: 'Thornleigh NSW 2120', type: 'activity', link, lat: 1, lon: 2, tags: [] }, verified: true };
    slideMock.find.mockResolvedValueOnce([walk]);
    expect((await identifySharedVenue(link, { identification: { sharedText: caption, metadata } })).rows).toEqual([walk]);
    slideMock.find.mockResolvedValueOnce(null);
    const kept = await identifySharedVenue(link, { identification: { sharedText: caption, metadata } });
    expect(kept.choices?.[0].name).toBe('Walk from Thornleigh Train Station');
    expect(slideMock.find).toHaveBeenCalledTimes(2);
  });
});

describe('venues already known are reused before any AI (2 Dec 2026)', () => {
  const appizza = { id: 'venue-appizza', name: 'Appizza', address: '191-195 Oxford St, Darlinghurst NSW 2010', suburb: 'Darlinghurst',
    lat: -33.879, lon: 151.218, category: 'food' };
  const westwood = { id: 'venue-westwood', name: 'Westwood', address: '245 Australia St, Newtown NSW 2042', suburb: 'Newtown',
    lat: -33.89, lon: 151.17, category: 'cafe' };
  const quiet = () => vi.spyOn(console, 'warn').mockImplementation(() => {});

  // Founder, 3 Dec 2026: one venue has many posts, so the venue names the AI reads are checked instead (see below).
  it('no longer reuses someone else\'s save of the same post: the post is read', async () => {
    mocks.known.mockResolvedValue({ mine: [], venues: [appizza] });
    mocks.extract.mockResolvedValue([{ name: 'Appizza', address: 'Darlinghurst', type: 'food', order: 1, tags: [] }]);
    mocks.named.mockResolvedValue([{ ...appizza, sure: true }]);
    const result = await identifySharedVenue('https://www.instagram.com/p/DVdHLxKEjAP/');
    expect(mocks.caption).toHaveBeenCalled();
    expect(mocks.extract).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ known: true, knownFrom: 'name', venue: { knownVenueId: 'venue-appizza' } });
  });

  it('still says "already saved" for the person\'s own save of the post', async () => {
    const row = { ...venue, id: 'mine', venue_id: 'venue-appizza' };
    mocks.known.mockResolvedValue({ mine: [row], venues: [appizza] });
    await expect(identifySharedVenue(link)).resolves.toMatchObject({ saved: row });
    expect(mocks.extract).not.toHaveBeenCalled();
  });

  it('finds a venue from the @account the caption tags, after reading the caption and before the AI', async () => {
    mocks.known.mockResolvedValue({ mine: [], venues: [] });
    mocks.caption.mockResolvedValue(['sydneyfoodie', 'westwood.newtown']);
    mocks.byAccount.mockResolvedValue([{ ...westwood, handle: 'westwood.newtown' }]);
    const result = await identifySharedVenue('https://www.instagram.com/p/DeTPLiNkrss/');
    expect(mocks.byAccount).toHaveBeenCalledWith(['sydneyfoodie', 'westwood.newtown']);
    expect(mocks.noteHandles).toHaveBeenCalledWith('https://www.instagram.com/p/DeTPLiNkrss/', ['sydneyfoodie', 'westwood.newtown']);
    expect(result).toMatchObject({ known: true, venue: { name: 'Westwood', knownVenueId: 'venue-westwood' } });
    expect(mocks.extract).not.toHaveBeenCalled();
  });

  // Makkee Dessert Bar (22 Dec 2026): the caption named Burwood and the city, AI Save offered only the Burwood it knew.
  it('adds the other branch the caption names to a venue known from its @account', async () => {
    mocks.known.mockResolvedValue({ mine: [], venues: [] });
    mocks.caption.mockResolvedValue(['makkee.dessertbar']);
    mocks.byAccount.mockResolvedValue([{ id: 'venue-burwood', name: 'Makkee Dessert Bar Burwood', address: '1 Burwood Rd, Burwood NSW 2134',
      suburb: 'Burwood', lat: -33.877, lon: 151.104, category: 'dessert', handle: 'makkee.dessertbar' }]);
    mocks.search.mockResolvedValue([
      { name: 'Makkee Dessert Bar Burwood', address: '1 Burwood Rd, Burwood NSW 2134', lat: -33.877, lon: 151.104 },
      { name: 'Makkee Dessert Bar Haymarket', address: '9 Dixon St, Haymarket NSW 2000', lat: -33.879, lon: 151.204, venueToken: 'tok-city' },
    ]);
    const progress = { identification: { sharedText: 'Mango sago 🥭\n📍 Burwood & City' } };
    const result = await identifySharedVenue(link, progress);
    expect(result.rows?.map(row => row.venue.name)).toEqual(['Makkee Dessert Bar Burwood', 'Makkee Dessert Bar Haymarket']);
    expect(result.rows?.[0].venue.knownVenueId).toBe('venue-burwood');
    expect(mocks.extract).not.toHaveBeenCalled();
    // A reopened screen shows the same list with no new search.
    mocks.search.mockClear();
    expect((await identifySharedVenue(link, progress)).rows).toHaveLength(2);
    expect(mocks.search).not.toHaveBeenCalled();
  });

  it('asks the AI as before for a post and accounts it has never seen', async () => {
    mocks.known.mockResolvedValue({ mine: [], venues: [] });
    mocks.caption.mockResolvedValue(['sydneyfoodie']);
    mocks.byAccount.mockResolvedValue([]);
    mocks.extract.mockResolvedValue([{ name: 'New Place', address: '1 New St, Sydney NSW 2000', type: 'food', order: 1, tags: [] }]);
    mocks.match.mockResolvedValue({ name: 'New Place', address: '1 New St, Sydney NSW 2000', lat: 1, lon: 2, venueToken: 'stamp' });
    const result = await identifySharedVenue(link);
    expect(mocks.extract).toHaveBeenCalledTimes(1);
    expect(result.known).toBeUndefined();
    expect(result.venue).toMatchObject({ name: 'New Place', venueToken: 'stamp' });
  });

  it('"Not right? Search with AI" skips the known venues and asks the AI', async () => {
    mocks.known.mockResolvedValue({ mine: [], venues: [] });
    mocks.caption.mockResolvedValue(['appizzabar']);
    mocks.byAccount.mockResolvedValue([{ ...appizza, handle: 'appizzabar' }]);
    const progress = {};
    await identifySharedVenue(link, progress);
    Object.assign(progress, { known: undefined, skipKnown: true });
    mocks.extract.mockResolvedValue([{ name: 'Other', address: '2 Other St, Sydney NSW 2000', type: 'food', order: 1, tags: [] }]);
    mocks.match.mockResolvedValue({ name: 'Other', address: '2 Other St, Sydney NSW 2000', lat: 1, lon: 2 });
    const result = await identifySharedVenue(link, progress);
    expect(mocks.extract).toHaveBeenCalledTimes(1);
    // Only the first search checked the accounts.
    expect(mocks.byAccount).toHaveBeenCalledTimes(1);
    expect(result.venue?.name).toBe('Other');
  });

  it('a failed account lookup never stops AI Save', async () => {
    quiet();
    mocks.known.mockResolvedValue({ mine: [], venues: [] });
    mocks.caption.mockResolvedValue(['westwood.newtown']);
    mocks.byAccount.mockRejectedValue(new Error('offline'));
    mocks.extract.mockResolvedValue([{ name: 'Westwood', address: '245 Australia St, Newtown NSW 2042', type: 'food', order: 1, tags: [] }]);
    mocks.match.mockResolvedValue({ name: 'Westwood', address: '245 Australia St, Newtown NSW 2042', lat: 1, lon: 2 });
    await expect(identifySharedVenue(link)).resolves.toMatchObject({ venue: { name: 'Westwood' } });
  });

  it('saves a known venue onto the shared venue, with no Google call, and remembers its account', async () => {
    const row = { ...venue, id: 'saved-b', venue_id: 'venue-appizza', tags: [] };
    mocks.saveKnown.mockResolvedValue(row);
    const saved = await saveSharedVenue({ ...venue, lat: 1, lon: 2, knownVenueId: 'venue-appizza' }, link + '?igsh=x');
    expect(mocks.saveKnown).toHaveBeenCalledWith('venue-appizza', link, 'food');
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.remember).toHaveBeenCalledWith(link, row);
    expect(saved).toEqual(row);
  });

  it('a known venue that cannot be saved that way is still saved the usual way', async () => {
    quiet();
    const row = { ...venue, id: 'fallback', tags: [] };
    mocks.saveKnown.mockRejectedValue(new Error('function missing'));
    mocks.rpc.mockResolvedValue({ data: row, error: null });
    await expect(saveSharedVenue({ ...venue, lat: 1, lon: 2, knownVenueId: 'venue-appizza' }, link)).resolves.toEqual(row);
    expect(mocks.rpc).toHaveBeenCalledWith('save_shared_venue', expect.anything());
  });
});

describe('our venues are checked for the names the AI read, before Google or web search (3 Dec 2026)', () => {
  const westwood = { id: 'venue-westwood', name: 'Westwood', address: '245 Australia St, Newtown NSW 2042', suburb: 'Newtown',
    lat: -33.89, lon: 151.17, category: 'cafe' };
  const harmony = { id: 'venue-harmony', name: 'Harmony Mart', address: '16-18 Quay St, Haymarket NSW 2000', suburb: 'Haymarket',
    lat: -33.88, lon: 151.2, category: 'food' };
  const read = (name: string, address = '') => ({ name, address, type: 'food' as const, order: 1, tags: ['cafe'] });
  const quietWarn = () => vi.spyOn(console, 'warn').mockImplementation(() => {});
  beforeEach(() => { mocks.known.mockResolvedValue({ mine: [], venues: [] }); });

  it('one venue we have: offered with no Google check and no web search', async () => {
    mocks.extract.mockResolvedValue([read('Westwood', 'Newtown')]);
    mocks.named.mockResolvedValue([{ ...westwood, sure: true }]);
    const progress: Record<string, unknown> = {};
    const result = await identifySharedVenue(link, progress);
    expect(mocks.named).toHaveBeenCalledWith([read('Westwood', 'Newtown')]);
    expect(result).toMatchObject({ known: true, knownFrom: 'name',
      venue: { name: 'Westwood', knownVenueId: 'venue-westwood', lat: -33.89, tags: ['cafe'] } });
    expect(result.unsure).toBeUndefined();
    expect(mocks.extract).toHaveBeenCalledTimes(1);
    expect(mocks.extract.mock.calls[0][1]).toMatchObject({ search: false });
    expect(mocks.match).not.toHaveBeenCalled();
    expect(mocks.byName).not.toHaveBeenCalled();
    expect(progress.fromOurVenues).toBe(1);
  });

  it('found by name alone (the post gives no place): offered, marked unsure', async () => {
    mocks.extract.mockResolvedValue([read('Westwood')]);
    mocks.named.mockResolvedValue([{ ...westwood, sure: false }]);
    const result = await identifySharedVenue(link);
    expect(result).toMatchObject({ known: true, knownFrom: 'name', unsure: true, venue: { knownVenueId: 'venue-westwood' } });
    expect(mocks.byName).not.toHaveBeenCalled();
  });

  it('a reopened screen shows the same known venue, still unsure, without asking again', async () => {
    mocks.extract.mockResolvedValue([read('Westwood')]);
    mocks.named.mockResolvedValue([{ ...westwood, sure: false }]);
    const progress = {};
    await identifySharedVenue(link, progress);
    const again = await identifySharedVenue(link, progress);
    expect(again).toMatchObject({ known: true, knownFrom: 'name', unsure: true });
    expect(mocks.extract).toHaveBeenCalledTimes(1);
    expect(mocks.named).toHaveBeenCalledTimes(1);
  });

  it('several venues, all ours: a list, all confirmed', async () => {
    mocks.extract.mockResolvedValue([read('Westwood', 'Newtown'), read('Harmony Mart', 'Haymarket')]);
    mocks.named.mockResolvedValue([{ ...westwood, sure: true }, { ...harmony, sure: true }]);
    const result = await identifySharedVenue(link);
    expect(result.rows?.map(row => [row.venue.knownVenueId, row.verified])).toEqual([['venue-westwood', true], ['venue-harmony', true]]);
    expect(result.known).toBe(true);
    expect(mocks.match).not.toHaveBeenCalled();
  });

  it('several venues, some ours: ours confirmed, the rest checked on Google, in the post\'s order', async () => {
    mocks.extract.mockResolvedValue([read('New Place', '1 New St, Sydney NSW 2000'), read('Westwood', 'Newtown'), read('Gamma', '')]);
    mocks.named.mockResolvedValue([null, { ...westwood, sure: true }, null]);
    mocks.match.mockResolvedValue({ name: 'New Place', address: '1 New St, Sydney NSW 2000', lat: 1, lon: 2, venueToken: 'stamp' });
    const progress: Record<string, unknown> = {};
    const result = await identifySharedVenue(link, progress);
    expect(result.rows?.map(row => row.venue.name)).toEqual(['New Place', 'Westwood', 'Gamma']);
    expect(result.rows?.[1]).toMatchObject({ verified: true, venue: { knownVenueId: 'venue-westwood' } });
    expect(result.rows?.[0]).toMatchObject({ verified: true, venue: { venueToken: 'stamp' } });
    expect(mocks.match).toHaveBeenCalledTimes(1);
    expect(result.known).toBeUndefined();
    expect(progress.fromOurVenues).toBe(1);
  });

  it('several venues: a name with no place is not taken as ours', async () => {
    mocks.extract.mockResolvedValue([read('Westwood'), read('New Place', '1 New St, Sydney NSW 2000')]);
    mocks.named.mockResolvedValue([{ ...westwood, sure: false }, null]);
    mocks.match.mockResolvedValue(null);
    const progress: Record<string, unknown> = {};
    const result = await identifySharedVenue(link, progress);
    expect(result.rows?.some(row => row.venue.knownVenueId)).toBe(false);
    expect(progress.fromOurVenues).toBeUndefined();
  });

  it('none ours: Google and web search exactly as before', async () => {
    mocks.extract.mockResolvedValue([read('New Place', '1 New St, Sydney NSW 2000')]);
    mocks.named.mockResolvedValue([null]);
    mocks.match.mockResolvedValue({ name: 'New Place', address: '1 New St, Sydney NSW 2000', lat: 1, lon: 2 });
    const result = await identifySharedVenue(link);
    expect(result.known).toBeUndefined();
    expect(result.venue).toMatchObject({ name: 'New Place' });
    expect(mocks.match).toHaveBeenCalledTimes(1);
  });

  it('a failed lookup never stops AI Save', async () => {
    quietWarn();
    mocks.extract.mockResolvedValue([read('Westwood', 'Newtown')]);
    mocks.named.mockRejectedValue(new Error('not deployed'));
    mocks.match.mockResolvedValue({ name: 'Westwood', address: westwood.address, lat: 1, lon: 2 });
    await expect(identifySharedVenue(link)).resolves.toMatchObject({ venue: { name: 'Westwood' } });
  });

  it('"Not right? Search again" checks Google instead, without asking the AI again', async () => {
    mocks.extract.mockResolvedValue([read('Westwood', 'Newtown')]);
    mocks.named.mockResolvedValue([{ ...westwood, sure: true }]);
    const progress = {};
    await identifySharedVenue(link, progress);
    Object.assign(progress, { known: undefined, skipKnown: true });
    mocks.match.mockResolvedValue({ name: 'Westwood Bakery', address: '1 Other St, Newtown NSW 2042', lat: 1, lon: 2 });
    const result = await identifySharedVenue(link, progress);
    expect(mocks.named).toHaveBeenCalledTimes(1);
    expect(mocks.extract).toHaveBeenCalledTimes(1);
    expect(result.venue?.name).toBe('Westwood Bakery');
  });
});

describe('Quick Share sends the one shared page of a Google-confirmed venue', () => {
  const origin = 'https://staging.example.test';
  const page = `${origin}/place/shared-1?post=www.instagram.com/reel/test`;
  const send = vi.fn();
  /** Separate links made. Asking for the page's short link is not one. */
  const published = () => mocks.rpc.mock.calls.filter(([name]) => name !== 'short_place_link');
  beforeEach(() => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://crpkzysdtnoomzimibhe.supabase.co');
    vi.stubEnv('VITE_STAGING_RECOMMENDATION_ORIGIN', origin);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mocks.lookup.mockResolvedValue({ data: [], error: null });
    mocks.openShared.mockImplementation(async (id: string) => ({ id, photo_url: 'https://lh3.googleusercontent.com/x' }));
    mocks.rpc.mockResolvedValue({ data: 'copy-1', error: null });
    send.mockImplementation(async () => Response.json({ venue_id: 'shared-1' }));
    vi.stubGlobal('fetch', send);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('for a venue we already know, with no copy made and no server photo lookup', async () => {
    await expect(publishVenue({ ...venue, knownVenueId: 'shared-1' })).resolves.toBe(page);
    expect(published()).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });

  it("for the sharer's own linked save, looking its photo up once when there is none", async () => {
    mocks.lookup.mockResolvedValue({ data: [{ id: 'save-1', venue_id: 'shared-1', photo_url: null, photo_checked_at: null }], error: null });
    mocks.openShared.mockResolvedValue({ id: 'shared-1', photo_url: null });
    await expect(publishVenue({ ...venue, venueToken: 'stamp' })).resolves.toBe(page);
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0][0]).toMatch(/\/venue-photo$/);
    expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({ venue_id: 'save-1' });
  });

  it('for a place that was never saved, from its signed stamp, without saving it', async () => {
    await expect(publishVenue({ ...venue, venueToken: 'stamp' })).resolves.toBe(page);
    expect(send.mock.calls[0][0]).toMatch(/\/save-verified-venue$/);
    // Never as venueToken: a server without this option would save the venue.
    expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({ shareToken: 'stamp', category: 'food' });
    expect(published()).toEqual([]);
  });

  it('Quick Find gets the same page, or nothing at all, never a separate link', async () => {
    await expect(sharedPageLink({ ...venue, venueToken: 'stamp' })).resolves.toBe(page);
    mocks.openShared.mockResolvedValue(null);
    await expect(sharedPageLink({ ...venue, venueToken: 'stamp' })).resolves.toBeNull();
    expect(published()).toEqual([]);
  });

  it('never for an unverified venue, which keeps a link of its own', async () => {
    await expect(publishVenue({ ...venue, knownVenueId: 'shared-1', venueToken: 'stamp' }, undefined, { unverified: true }))
      .resolves.toBe(`${origin}/venue/copy-1?u=1`);
    expect(mocks.openShared).not.toHaveBeenCalled();
  });

  it('falls back to a link of its own when the shared page cannot be opened, or nothing identifies the place', async () => {
    mocks.openShared.mockResolvedValue(null);
    await expect(publishVenue({ ...venue, knownVenueId: 'shared-1' })).resolves.toBe(`${origin}/venue/copy-1`);
    send.mockImplementation(async () => Response.json({ error: 'invalid_venue_token' }, { status: 400 }));
    await expect(publishVenue({ ...venue, venueToken: 'old' })).resolves.toBe(`${origin}/venue/copy-1`);
    mocks.lookup.mockRejectedValue(new Error('offline'));
    await expect(publishVenue(venue)).resolves.toBe(`${origin}/venue/copy-1`);
  });
});
