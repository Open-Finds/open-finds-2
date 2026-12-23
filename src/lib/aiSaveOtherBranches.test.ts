import { beforeEach, describe, expect, it, vi } from 'vitest';
import { captionNamesBranch, hintsAtBranches, withOtherBranches } from './aiSaveOtherBranches';
import type { VenueExtractionProgress } from './openai';
import type { SharedVenue } from './aiSave';

const search = vi.hoisted(() => vi.fn());
vi.mock('./apiKeys', () => ({ searchGooglePlaces: search }));
vi.mock('./openai', () => ({
  captionPlainText: (meta?: { ogDescription?: string }) => meta?.ogDescription ?? '',
  captionFromShare: (text?: string) => text ?? '',
}));

const post = (ogDescription: string) => ({ metadata: { platform: 'instagram', ogDescription } }) as unknown as VenueExtractionProgress;
const burwood: SharedVenue = {
  name: 'Makkee Dessert Bar Burwood', address: '1 Burwood Rd, Burwood NSW 2134, Australia', type: 'dessert', link: 'https://instagram.com/reel/x',
  lat: -33.877, lon: 151.104, tags: ['dessert'], venueToken: 'tok-burwood',
};
const google = [
  { name: 'Makkee Dessert Bar Burwood', address: '1 Burwood Rd, Burwood NSW 2134, Australia', lat: -33.877, lon: 151.104, venueToken: 'tok-burwood' },
  { name: 'Makkee Dessert Bar Haymarket', address: '9 Dixon St, Haymarket NSW 2000, Australia', lat: -33.879, lon: 151.204, venueToken: 'tok-city' },
  { name: 'Makkee Dessert Bar Eastwood', address: '5 Rowe St, Eastwood NSW 2122, Australia', lat: -33.79, lon: 151.08, venueToken: 'tok-eastwood' },
  { name: 'Other Dessert Bar', address: '3 Burwood Rd, Burwood NSW 2134, Australia', lat: -33.878, lon: 151.104, venueToken: 'tok-other' },
];

describe('hintsAtBranches', () => {
  it('sees two pins, a pin line naming two places, and "both stores"', () => {
    expect(hintsAtBranches('📍 Burwood\n📍 City')).toBe(true);
    expect(hintsAtBranches('Mango sago 🥭\n📍 Burwood & City')).toBe(true);
    expect(hintsAtBranches('Now at both stores!')).toBe(true);
  });
  it('stays quiet for a caption about one place', () => {
    expect(hintsAtBranches('Best mango dessert 🥭\n📍 Burwood')).toBe(false);
  });
});

describe('captionNamesBranch', () => {
  it('matches the suburb, the street, or city for a city-centre branch', () => {
    expect(captionNamesBranch('📍 Burwood & City', '9 Dixon St, Haymarket NSW 2000')).toBe(true);
    expect(captionNamesBranch('📍 Burwood & Eastwood', '5 Rowe St, Eastwood NSW 2122')).toBe(true);
    expect(captionNamesBranch('find us on Dixon Street', '9 Dixon St, Haymarket NSW 2000')).toBe(true);
  });
  it('ignores hashtags and a plain mention of Sydney', () => {
    expect(captionNamesBranch('#eastwood dessert in Sydney', '5 Rowe St, Eastwood NSW 2122')).toBe(false);
  });
});

describe('withOtherBranches', () => {
  beforeEach(() => { search.mockReset(); search.mockResolvedValue(google); });

  it('adds the city branch the caption names (Makkee Burwood and City, 22 Dec 2026)', async () => {
    const rows = await withOtherBranches(burwood, post('Mango heaven 🥭\n📍 Burwood & City'), 'attempt');
    expect(search).toHaveBeenCalledTimes(1);
    expect(rows?.map(row => row.venue.name)).toEqual(['Makkee Dessert Bar Burwood', 'Makkee Dessert Bar Haymarket']);
    expect(rows?.every(row => row.verified)).toBe(true);
    expect(rows?.[1].venue).toMatchObject({ venueToken: 'tok-city', link: burwood.link, type: 'dessert' });
  });

  it('never adds a branch the caption does not name, or another business', async () => {
    const rows = await withOtherBranches(burwood, post('📍 Burwood & City'), 'attempt');
    expect(rows?.map(row => row.venue.name)).not.toContain('Makkee Dessert Bar Eastwood');
    expect(rows?.map(row => row.venue.name)).not.toContain('Other Dessert Bar');
  });

  it('makes no Google search when the caption names one place', async () => {
    expect(await withOtherBranches(burwood, post('So good 🥭\n📍 Burwood'), 'attempt')).toBeNull();
    expect(search).not.toHaveBeenCalled();
  });

  it('keeps the one venue when Google finds no other named branch', async () => {
    search.mockResolvedValue([google[0]]);
    expect(await withOtherBranches(burwood, post('📍 Burwood & City'), 'attempt')).toBeNull();
  });
});
