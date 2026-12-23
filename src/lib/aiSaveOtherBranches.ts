/**
 * A post about one business that names more than one of its branches ("📍 Burwood & City"), when AI Save found only
 * one of them (founder, 22 Dec 2026: a Makkee Dessert Bar reel named Burwood and the city, AI Save offered only Burwood).
 *
 * After AI Save has one venue, the caption is read for signs of other branches. Only then is Google searched once for
 * the business's name, and a place is added only when it is the same chain and the caption names its suburb, its
 * street, or "city"/"CBD" for a city-centre branch. The user ticks which ones to save. No AI, no guessing.
 */
import { searchGooglePlaces } from './apiKeys';
import { captionFromShare, captionPlainText, type VenueExtractionProgress } from './openai';
import type { SharedVenue, VenueRow } from './aiSave';
import { brandName, compareVenues, sameChain } from './venueBranches';

const words = (value: string) => ` ${value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/** City-centre postcodes: a caption's "city" or "CBD" means the branch there. */
const CITY_POSTCODES = /\b(?:2000|3000|4000|5000|6000|7000|2601|0800)\b/;
const CITY_WORDS = /\b(?:city|cbd)\b/iu;
const STATES = new Set(['nsw', 'vic', 'qld', 'wa', 'sa', 'tas', 'act', 'nt', 'australia']);
const BIG_CITIES = new Set(['sydney', 'melbourne', 'brisbane', 'perth', 'adelaide', 'hobart', 'canberra', 'darwin']);
const STREET_TYPES: Record<string, string> = {
  st: 'street', rd: 'road', ave: 'avenue', av: 'avenue', pde: 'parade', hwy: 'highway', ln: 'lane', pl: 'place', dr: 'drive',
  cres: 'crescent', tce: 'terrace', blvd: 'boulevard', cct: 'circuit', sq: 'square',
};

/** The caption hints at more than one location: two or more pins, a list of locations, or "branches"/"both stores". */
export function hintsAtBranches(caption: string): boolean {
  const text = caption.normalize('NFKC');
  if ((text.match(/📍/gu) ?? []).length >= 2) return true;
  if (/\b(?:branches|locations|outlets|stores|both (?:stores|shops|locations|branches|venues)|another (?:store|branch|location)|new (?:store|branch|location)|also (?:at|in))\b/iu.test(text)) return true;
  // One pin line naming several places: "📍 Burwood & Haymarket", "📍Burwood | City", "📍 Burwood, Sydney CBD".
  for (const line of text.split('\n')) {
    const at = line.indexOf('📍');
    if (at >= 0 && /\s(?:&|and|\/|\||\+)\s|,\s*(?:\p{Lu}|city|cbd)/u.test(line.slice(at))) return true;
  }
  return CITY_WORDS.test(text) && /\b(?:and|&)\b/u.test(text);
}

/** The suburb of an address ("Burwood" from "123 Burwood Rd, Burwood NSW 2134, Australia"), without state or postcode. */
function suburbOf(address: string): string {
  const parts = address.split(',').map(part => part.trim()).filter(Boolean);
  const locality = parts.length > 1 && /\d/.test(parts[0]) ? parts[1] : parts[0] ?? '';
  return words(locality).trim().split(' ').filter(word => word && !STATES.has(word) && !/^\d+$/.test(word)).join(' ');
}

/** The street name of an address, with its type written out ("george street"), or ''. */
function streetOf(address: string): string {
  const first = address.split(',')[0] ?? '';
  const street = words(first.replace(/^[\d\s/–-]+[a-z]?\b/iu, '')).trim().split(' ');
  if (street.length < 2) return '';
  const last = street[street.length - 1];
  street[street.length - 1] = STREET_TYPES[last] ?? last;
  return street.join(' ');
}

/** The caption names this branch: its suburb, its street, or "city"/"CBD" for a city-centre branch. */
export function captionNamesBranch(caption: string, address: string): boolean {
  const text = words(caption.replace(/#\S+/gu, ' '));
  const suburb = suburbOf(address);
  if (suburb && !BIG_CITIES.has(suburb) && text.includes(` ${suburb} `)) return true;
  const street = streetOf(address);
  if (street) {
    const short = street.replace(/ (\w+)$/u, (_, type: string) => ` ${Object.keys(STREET_TYPES).find(key => STREET_TYPES[key] === type) ?? type}`);
    if (text.includes(` ${street} `) || text.includes(` ${short} `)) return true;
  }
  return CITY_WORDS.test(caption) && CITY_POSTCODES.test(address);
}

/** The post's caption, as AI Save read it. */
export function postCaption(identification: VenueExtractionProgress | undefined): string {
  return [captionPlainText(identification?.metadata), captionFromShare(identification?.sharedText)].filter(Boolean).join('\n');
}

/**
 * The venue AI Save found, and the chain's other branches the caption names, as a list to tick; null when the caption
 * names no other branch (the result stays as it was). One Google search, only when the caption hints at branches.
 */
export async function withOtherBranches(found: SharedVenue, identification: VenueExtractionProgress | undefined,
  attemptId: string | undefined): Promise<VenueRow[] | null> {
  const caption = postCaption(identification);
  if (!caption.trim() || !found.address.trim() || !hintsAtBranches(caption)) return null;
  const chain = brandName(found);
  if (chain.trim().length < 3) return null;
  const places = await searchGooglePlaces(chain, attemptId, null, 10);
  const extra: SharedVenue[] = [];
  for (const place of places) {
    const candidate = { name: place.name, address: place.address, lat: place.lat, lon: place.lon };
    if (!sameChain(candidate, found)) continue;
    if (place.venueToken && place.venueToken === found.venueToken) continue;
    if ([found, ...extra].some(other => compareVenues(candidate, other) === 'same')) continue;
    if (!captionNamesBranch(caption, place.address)) continue;
    extra.push({ name: place.name, address: place.address, type: place.type ?? found.type, link: found.link,
      lat: place.lat, lon: place.lon, venueToken: place.venueToken, tags: found.tags });
  }
  if (!extra.length) return null;
  return [found, ...extra].slice(0, 10).map(venue => ({ venue, verified: true }));
}
