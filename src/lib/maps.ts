import { NO_PLACE } from './planner';

/**
 * Google Maps directions for a whole itinerary.
 *
 * No start is ever named, so Maps goes from where the phone is: people want to
 * know how far it is from them (founder, 29 Dec 2026). The last stop is the
 * destination and the ones before it are waypoints, in order.
 * Encoding
 * goes through URLSearchParams once — encoding each address and then the
 * whole string turns a suburb into garbage and drops stops.
 */
export function mapsDirectionsUrl(addresses: string[], fallback?: string | null): string | null {
  const stops = addresses.map((a) => a.trim()).filter(Boolean);
  const params = new URLSearchParams({ api: '1' });

  if (stops.length === 0) {
    const place = fallback?.trim();
    if (!place) return null;
    params.set('destination', place);
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }

  params.set('destination', stops[stops.length - 1]);
  if (stops.length > 1) params.set('waypoints', stops.slice(0, -1).join('|'));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/**
 * A venue's own page on Google Maps, with its reviews, photos and hours (founder, 30 Dec 2026). `googleId` is Google's id for
 * the place; without it Maps searches for the name and address. A link costs nothing.
 */
export function mapsVenueUrl({ name, address }: { name: string; address: string }, googleId?: string | null): string {
  const params = new URLSearchParams({ api: '1', query: namedPlace(name, address) });
  if (googleId) params.set('query_place_id', googleId);
  return `https://www.google.com/maps/search/?${params.toString()}`;
}

/**
 * Directions to one venue: to the venue itself when Google's id for it is known. The name alone is not safe: "Pho Vien" at one
 * address went to another branch, and "Dinner at mums" to a restaurant (tested 30 Dec 2026). Without the id, the address.
 */
export function mapsVenueDirectionsUrl({ name, address }: { name: string; address: string }, googleId?: string | null): string | null {
  if (!googleId) return mapsDirectionsUrl([address], name);
  const params = new URLSearchParams({ api: '1', destination: namedPlace(name, address), destination_place_id: googleId });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/** "Name, address", without the name twice. */
function namedPlace(name: string, address: string): string {
  const [called, place] = [name.trim(), address.trim()];
  return !place ? called : !called || place.toLowerCase().startsWith(called.toLowerCase()) ? place : `${called}, ${place}`;
}

/**
 * What to ask Google Maps for: the street address when there is one, else the name with whatever is known of the
 * address. A park or a typed name often has no street address, and was left out of the route (founder, 22 Dec).
 */
export function mapsPlace({ name, address }: { name: string; address: string }): string {
  const place = address.trim(); const called = name.trim() === NO_PLACE ? '' : name.trim();
  if (!called || !place) return place || called;
  // A street number: "9 Restwell St", "Shop 2/236 Georges River Rd". Not a postcode: "Glebe NSW 2037".
  const street = /(^|[\s,])\d{1,4}[a-z]?([/-]\d+[a-z]?)*\s+(?!Australia\b)\p{L}{2,}/iu.test(place);
  return street || place.toLowerCase().startsWith(called.toLowerCase()) ? place : `${called}, ${place}`;
}
