import { describe, it, expect } from 'vitest';
import { mapsDirectionsUrl, mapsPlace } from './maps';

describe('mapsDirectionsUrl', () => {
  it('puts every stop on one directions link, in order', () => {
    const url = mapsDirectionsUrl([
      '1 George St, Sydney',
      '2 Pitt St, Sydney',
      '3 York St, Sydney',
    ]);
    expect(url).toBeTruthy();
    const params = new URL(url!).searchParams;
    expect(params.get('destination')).toBe('3 York St, Sydney');
    expect(params.get('origin')).toBeNull();
    expect(params.get('waypoints')).toBe('1 George St, Sydney|2 Pitt St, Sydney');
  });

  it('never names the first stop as the start, so Maps goes from where the phone is (regression, 29 Dec)', () => {
    const params = new URL(mapsDirectionsUrl(['Appizza, Darlinghurst', 'Fresh Air Pancakes, Burwood'])!).searchParams;
    expect([params.get('origin'), params.get('destination'), params.get('waypoints')]).toEqual([null, 'Fresh Air Pancakes, Burwood', 'Appizza, Darlinghurst']);
  });

  it('uses a single stop as the destination', () => {
    const params = new URL(mapsDirectionsUrl(['55 Gertrude St'])!).searchParams;
    expect(params.get('destination')).toBe('55 Gertrude St');
    expect(params.get('waypoints')).toBeNull();
    expect(params.get('origin')).toBeNull();
  });

  it('falls back to the plan location when there are no stops', () => {
    const params = new URL(mapsDirectionsUrl([], 'Sydney')!).searchParams;
    expect(params.get('destination')).toBe('Sydney');
  });

  it('returns null when there is nowhere to go', () => {
    expect(mapsDirectionsUrl([])).toBeNull();
  });
});

describe('mapsPlace', () => {
  it.each([
    ['Pho Vien', '236/240 Georges River Rd, Croydon Park NSW 2133', '236/240 Georges River Rd, Croydon Park NSW 2133'],
    ['Pho Vien', 'Shop 2, 9A Restwell St, Bankstown', 'Shop 2, 9A Restwell St, Bankstown'],
    // No street number: the name says which place in the suburb.
    ['Wentworth Park', 'Glebe NSW 2037', 'Wentworth Park, Glebe NSW 2037'],
    ['Wentworth Park', 'Glebe NSW 2037 Australia', 'Wentworth Park, Glebe NSW 2037 Australia'],
    ['Wentworth Park', 'Wentworth Park, Glebe NSW', 'Wentworth Park, Glebe NSW'],
    ['Wentworth park', '', 'Wentworth park'],
    ['Place to be confirmed', '', ''],
  ])('%s at "%s"', (name, address, expected) => { expect(mapsPlace({ name, address })).toBe(expected); });
});
