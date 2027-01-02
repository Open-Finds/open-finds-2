import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  categoryFromGoogle, isOuting, notAnOuting, signVenueToken, suburbFromGoogle, VENUE_TOKEN_TTL_SECONDS, verifyPhotoToken, verifyVenueToken, type StampedPlace,
} from './venueToken';

const env: Record<string, string> = {};
const place: StampedPlace = {
  google_place_id: 'ChIJtestplace01', name: 'Chatime', address: '1 Victoria Ave, Chatswood NSW 2067, Australia',
  suburb: 'Chatswood', lat: -33.79, lon: 151.18, category: 'cafe',
};
const now = Date.UTC(2026, 10, 24);

beforeEach(() => {
  for (const key of Object.keys(env)) delete env[key];
  env.SUPABASE_SERVICE_ROLE_KEY = 'service-secret-1';
  vi.stubGlobal('Deno', { env: { get: (key: string) => env[key] ?? '' } });
});

describe('venue stamps', () => {
  it('round-trips Google details for the person it was issued to', async () => {
    const token = await signVenueToken(place, 'user-1', now);
    expect(token).toMatch(/^[\w-]+\.[\w-]+$/);
    expect(await verifyVenueToken(token, 'user-1', now + 1000)).toEqual(place);
  });

  it('carries the photo only for showing it, never into a save', async () => {
    const photo = { name: 'places/ChIJtestplace01/photos/AbC_1', by: 'Sam Lee', uri: null };
    const token = await signVenueToken({ ...place, photo }, 'user-1', now);
    expect(await verifyPhotoToken(token, 'user-1', now)).toEqual({ ...place, photo });
    expect(await verifyVenueToken(token, 'user-1', now)).toEqual(place);
    expect(await verifyPhotoToken(token, 'user-2', now)).toBeNull();
    expect(await verifyPhotoToken(await signVenueToken({ ...place, photo: null }, 'user-1', now), 'user-1', now)).toEqual({ ...place, photo: null });
  });

  it('drops a photo name that is not a plain Google photo name', async () => {
    const token = await signVenueToken({ ...place, photo: { name: 'places/x/photos/../../secret', by: null, uri: null } }, 'user-1', now);
    expect(await verifyPhotoToken(token, 'user-1', now)).toEqual(place);
  });

  it('refuses a stamp issued to someone else', async () => {
    const token = await signVenueToken(place, 'user-1', now);
    expect(await verifyVenueToken(token, 'user-2', now)).toBeNull();
  });

  it('refuses an expired stamp', async () => {
    const token = await signVenueToken(place, 'user-1', now);
    expect(await verifyVenueToken(token, 'user-1', now + VENUE_TOKEN_TTL_SECONDS * 1000)).toBeNull();
  });

  it('refuses a stamp whose details were changed', async () => {
    const token = (await signVenueToken(place, 'user-1', now))!;
    const [body, signature] = token.split('.');
    const forged = JSON.parse(Buffer.from(body, 'base64url').toString());
    forged.name = 'Hijacked';
    const forgedBody = Buffer.from(JSON.stringify(forged)).toString('base64url');
    expect(await verifyVenueToken(`${forgedBody}.${signature}`, 'user-1', now)).toBeNull();
  });

  it('refuses a stamp signed with another key', async () => {
    const token = await signVenueToken(place, 'user-1', now);
    env.SUPABASE_SERVICE_ROLE_KEY = 'service-secret-2';
    expect(await verifyVenueToken(token, 'user-1', now)).toBeNull();
  });

  it.each([undefined, 42, '', 'a.b.c', 'not-a-token', `${'x'.repeat(5000)}.y`])('refuses malformed input %#', async (input) => {
    expect(await verifyVenueToken(input, 'user-1', now)).toBeNull();
  });

  it('issues and accepts nothing without a key', async () => {
    const token = await signVenueToken(place, 'user-1', now);
    delete env.SUPABASE_SERVICE_ROLE_KEY;
    expect(await signVenueToken(place, 'user-1', now)).toBeNull();
    expect(await verifyVenueToken(token, 'user-1', now)).toBeNull();
  });

  it('does not stamp an incomplete place', async () => {
    expect(await signVenueToken({ ...place, google_place_id: 'short' }, 'user-1', now)).toBeNull();
    expect(await signVenueToken({ ...place, lat: 200 }, 'user-1', now)).toBeNull();
  });
});

describe('Google details for the shared venue', () => {
  it.each([
    [['night_club', 'bar'], 'nightlife'],
    [['bar', 'point_of_interest'], 'bar'],
    [['ice_cream_shop', 'food'], 'dessert'],
    [['coffee_shop', 'food'], 'cafe'],
    [['hiking_area'], 'outdoors'],
    [['vietnamese_restaurant', 'restaurant'], 'food'],
    [['bowling_alley'], 'activity'],
    [['point_of_interest', 'establishment'], null],
    // Google's main type decides (founder, 28 Dec 2026: restaurants were called bars, and waterfalls things to do).
    [['italian_restaurant', 'bar', 'restaurant'], 'food'],
    [['wine_bar', 'restaurant'], 'bar'],
    [['tourist_attraction', 'park'], 'outdoors'],
    [[null, 'bar', 'restaurant'], 'bar'],
  ])('maps %j to %s', (types, category) => {
    expect(categoryFromGoogle(types)).toBe(category);
  });

  it.each([
    [['finance', 'point_of_interest'], true], [['primary_school'], true], [[null, 'hospital'], true],
    [['korean_restaurant', 'store'], false], [['cafe', 'laundry'], false], [[null, 'parking', 'park'], false], [['point_of_interest'], false],
  ])('%j is not an outing: %s', (types, no) => { expect(notAnOuting(types)).toBe(no); });

  it.each([
    [['finance', 'point_of_interest', 'establishment'], false], [[null, 'finance', 'establishment'], false], [[null, 'point_of_interest', 'establishment'], false],
    [['marketing_consultant', 'service'], false], [['corporate_office'], false], [['service', 'establishment'], false], [[], false],
    [['cafe', 'food'], true], [['book_store', 'store'], true], [['swimming_pool'], true], [[null, 'tourist_attraction'], true], [['hotel', 'bar'], true],
  ])('%j is somewhere to go out to: %s', (types, yes) => { expect(isOuting(types)).toBe(yes); });

  it('reads the suburb from the address parts', () => {
    expect(suburbFromGoogle([
      { longText: '1', types: ['street_number'] },
      { longText: 'Chatswood', types: ['locality', 'political'] },
    ])).toBe('Chatswood');
    expect(suburbFromGoogle([{ longText: 'Shibuya', types: ['sublocality'] }])).toBe('Shibuya');
    expect(suburbFromGoogle(undefined)).toBeNull();
  });
});
