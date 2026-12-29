import { NO_PLACE } from './planner';

/**
 * Google Maps directions for a whole itinerary.
 *
 * Several stops: the way from the first to the last, with those between as
 * waypoints, in order. The first is named as the start: with no start it was
 * a waypoint too, and the phone's Maps app showed one place of two (founder,
 * 29 Dec 2026). One stop: no start, so Maps goes from where the phone is.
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
  if (stops.length > 1) params.set('origin', stops[0]);
  if (stops.length > 2) params.set('waypoints', stops.slice(1, -1).join('|'));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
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
