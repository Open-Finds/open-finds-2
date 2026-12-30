import { expect, it } from 'vitest';
import { mapsVenueDirectionsUrl, mapsVenueUrl } from './maps';
const place = { name: 'Myung Jang Korean BBQ & Pocha', address: '363A Pitt St, Sydney NSW 2000' };
const asked = (url: string | null) => Object.fromEntries(new URL(url!).searchParams);

it('opens the venue itself on Google Maps, by its id when known', () => {
  expect(asked(mapsVenueUrl(place))).toEqual({ api: '1', query: 'Myung Jang Korean BBQ & Pocha, 363A Pitt St, Sydney NSW 2000' });
  expect(asked(mapsVenueUrl(place, 'ChIJabc')).query_place_id).toBe('ChIJabc');
  expect(asked(mapsVenueUrl({ name: 'Wentworth Park', address: 'Wentworth Park, Glebe NSW' })).query).toBe('Wentworth Park, Glebe NSW');
});
it('Directions go to the venue, not only its street address (regression, 30 Dec)', () => {
  expect(asked(mapsVenueDirectionsUrl(place, 'ChIJabc'))).toEqual({ api: '1', destination: 'Myung Jang Korean BBQ & Pocha, 363A Pitt St, Sydney NSW 2000', destination_place_id: 'ChIJabc' });
});
it('without the id they keep the address: a name alone can lead to another branch', () => {
  expect(asked(mapsVenueDirectionsUrl(place))).toEqual({ api: '1', destination: '363A Pitt St, Sydney NSW 2000' });
});
