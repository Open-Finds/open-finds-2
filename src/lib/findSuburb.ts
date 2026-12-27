import { searchGooglePlaces } from './apiKeys';
import type { Coord } from './geolocation';
import { inAttempt } from './inAttempt';
import { ProviderUnavailableError } from './providerErrors';
import { pickSuburb } from './quickFind';

type Found = { coord: Coord; label: string };
const suburbKey = (userId: string | undefined) => `unsaved:quick-find:suburbs:${userId ?? 'signed-out'}`;
function readSuburb(userId: string | undefined, query: string): Found | null {
  try {
    const hit = (JSON.parse(localStorage.getItem(suburbKey(userId)) ?? '{}') as Record<string, Found>)[query];
    return hit && Number.isFinite(hit.coord?.lat) && Number.isFinite(hit.coord?.lon) && typeof hit.label === 'string' ? hit : null;
  } catch { return null; }
}
function rememberSuburb(userId: string | undefined, query: string, found: Found) {
  try {
    const all = JSON.parse(localStorage.getItem(suburbKey(userId)) ?? '{}') as Record<string, unknown>;
    const keys = Object.keys(all).filter((k) => k !== query).slice(-49);
    localStorage.setItem(suburbKey(userId), JSON.stringify({ ...Object.fromEntries(keys.map((k) => [k, all[k]])), [query]: found }));
  } catch { /* storage unavailable */ }
}

/**
 * Where a typed suburb or postcode is: one Google search, then remembered on the phone. Ranked by `near`, so "Liverpool" is the one
 * nearby. A hint, not a filter: a faraway suburb typed in full still works. Null: there is no such place.
 */
export async function lookupSuburb(userId: string | undefined, query: string, near: () => Promise<Coord | null>): Promise<Found | null> {
  const key = query.toLowerCase(), remembered = readSuburb(userId, key);
  if (remembered) return remembered;
  const from = await near(), place = pickSuburb(await inAttempt('quick-find', (attempt) => searchGooglePlaces(query, attempt, from ?? undefined)), from);
  if (!place) return null;
  const found = { coord: { lat: place.lat, lon: place.lon }, label: place.address || place.name };
  rememberSuburb(userId, key, found);
  return found;
}

/** Why a Google search failed, for the person who asked. */
export function searchFailure(e: unknown, what: string): string {
  if (e instanceof ProviderUnavailableError && e.reason === 'testing_limit') {
    const minutes = Math.max(1, Math.ceil((e.retryAfterSeconds ?? 60) / 60));
    return `You've hit the testing limit for Google searches. Try again in ${minutes} min.`;
  }
  return `${what} is busy right now. Try again in a minute.`;
}
export const tidyLocationError = (e: unknown) =>
  e instanceof Error ? e.message.replace(/ Enter a suburb or postcode instead\.?| or enter a suburb or postcode\.?/, '') : 'Could not get your location.';
