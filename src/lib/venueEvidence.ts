import { plainLetters } from './venueNameKey';
/**
 * Free evidence for where a venue is, read with plain code before any paid AI
 * or Google call: the area a creator tagged, the venue's own profile bio, and
 * an address written in any country. Nothing here talks to a paid service.
 */

export type TagLocation = { name: string; address: string; kind: string };

const AREA_KINDS = /^(city|other places|neighbou?rhood|suburb|town|district|region|state|province|country)$/i;

/**
 * A suburb or city from a location tag, e.g. "Chatswood, New South Wales, Australia".
 * Only when the tag is an area; a tag naming a venue is not an area.
 */
export function areaFromLocationTag(location: TagLocation | null | undefined): string | null {
  if (!location?.name?.trim()) return null;
  if (location.kind && !AREA_KINDS.test(location.kind.trim())) return null;
  const area = [location.name, location.address].map((part) => part?.trim()).filter(Boolean).join(', ');
  return area ? area.slice(0, 200) : null;
}

const STATE_ONWARDS = /[\s,]+(?:ACT|NSW|NT|QLD|SA|TAS|VIC|WA)\b.*$/i;

/**
 * Whether a location tag names only an area: its kind says so, or its name is just the suburb in its own address
 * ("Oxley Park" at "Whitcroft Pl, Oxley Park NSW 2760", which TikTok calls a park).
 */
export function tagIsOnlyArea(location: TagLocation): boolean {
  if (AREA_KINDS.test(location.kind.trim())) return true;
  const name = squash(location.name);
  return !!name && location.address.split(',').some((part) => squash(part.replace(STATE_ONWARDS, '')) === name);
}

/** The @handles in a caption (letters, digits, dots, underscores), without the creator's own handle. */
export function captionHandles(texts: (string | null | undefined)[], skip: (string | null | undefined)[] = []): string[] {
  const skipped = new Set(skip.filter((value): value is string => !!value).map((value) => value.toLowerCase().replace(/^@/, '')));
  const found = new Set<string>();
  for (const text of texts) {
    for (const match of (text ?? '').matchAll(/(?:^|[^\p{L}\p{N}._])@([A-Za-z0-9._]{3,30})/gu)) {
      const handle = match[1].replace(/[._]+$/, '').toLowerCase();
      if (handle.length >= 3 && !skipped.has(handle)) found.add(handle);
    }
  }
  return [...found];
}

const squash = (value: string) => plainLetters(value).replace(/[^a-z0-9]/g, '');

/** "@duchuongsandwiches" is the venue "Du Chuong Sandwiches"; "@darumabeerhouse_strathfield" is "Daruma Dumplings Beer House". */
export function handleMatchesName(handle: string, name: string): boolean {
  // "@saltandstraw" and "@saltnstraw" are "Salt & Straw": a handle has no "&", so it is written out (29 Dec 2026).
  return ['', ' and ', ' n '].some((and) => sameWords(squash(handle), squash(name.replace(/&/g, and))));
}
function sameWords(h: string, n: string): boolean {
  if (h.length < 5 || n.length < 5) return false;
  if (h === n || h.includes(n) || n.includes(h)) return true;
  let shared = 0;
  while (shared < h.length && shared < n.length && h[shared] === n[shared]) shared++;
  return shared >= 6;
}

const STREET_WORDS = 'street|st|road|rd|avenue|ave|lane|ln|drive|dr|place|pl|terrace|tce|way|parade|pde|crescent|cres|highway|hwy|boulevard|blvd|bvd|square|sq|court|ct|close|cl|plaza|walk|arcade|mall';
const STREET_ADDRESS = new RegExp(
  `(?:^|[^\\p{L}\\p{N}])((?:(?:shop|unit|suite|level|lvl)\\s*)?\\d+[a-z]?(?:\\s*[-/–]\\s*\\d+[a-z]?)*\\s+[\\p{L}.'’ -]{2,40}?\\s(?:${STREET_WORDS})\\b\\.?)`,
  'iu',
);

/**
 * A street address written in plain text, in any country: "shop1-2/ 12 churchill ave, strathfield, Sydney",
 * "68 Erskine Street, Sydney NSW". Returns the street and a little of what follows, or null.
 */
export function addressFromText(text: string | null | undefined): string | null {
  const clean = (text ?? '').replace(/https?:\/\/\S+/g, ' ').replace(/[#@]\S+/g, ' ').replace(/\s+/g, ' ');
  const found = clean.match(STREET_ADDRESS);
  if (!found || found.index === undefined) return null;
  const start = found.index + found[0].length - found[1].length;
  const tail = clean.slice(start + found[1].length, start + found[1].length + 60);
  // Stop at the first thing that is clearly not part of an address.
  const rest = tail.split(/[|•·"“”()\u{1F300}-\u{1FAFF}]|\.\s|\s{2,}/u)[0].replace(/\b(open|tel|phone|call|book|menu|since|est)\b.*$/i, '');
  return (found[1] + rest).replace(/\s+/g, ' ').replace(/[,\s-]+$/, '').trim() || null;
}

/**
 * For a line the creator labelled as an address ("Address: ..."): a number, then at least two comma-separated
 * parts. Streets in some countries have no street word ("215B Nguyen Trai, Cau Ong Lanh"), so no street word is needed.
 */
export function isWrittenAddress(text: string | null | undefined): boolean {
  const value = (text ?? '').trim();
  return value.length >= 8 && value.length <= 160 && /\d/.test(value) && value.split(',').filter((part) => part.trim()).length >= 2 &&
    !/[#@<>]|https?:/i.test(value);
}

/** Kinds of road, and how Google shortens them. Squares, malls, arcades and walks are left out: those are places to go. */
const ROADS: Record<string, string> = {
  street: 'st', road: 'rd', avenue: 'ave', lane: 'ln', drive: 'dr', place: 'pl', terrace: 'tce', parade: 'pde', crescent: 'cres',
  highway: 'hwy', boulevard: 'blvd', court: 'ct', close: 'cl', way: 'way',
};
const ROAD_ENDINGS = new Set(Object.values(ROADS));

/**
 * Whether a "venue" is only the street it stands on: "Whitcroft Place" at "Whitcroft Pl, Oxley Park NSW 2760", or
 * "68 Erskine Street" at "68 Erskine St, Sydney NSW 2000". A few real places are named like this (a laneway), so the screen
 * asks the user to check it and never refuses it.
 */
export function isBareStreet(name: string, address: string): boolean {
  const words = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').map((word) => ROADS[word] ?? word);
  const street = words(name);
  return street.length > 1 && ROAD_ENDINGS.has(street[street.length - 1]) && street.join(' ') === words(address.split(',')[0]).join(' ');
}

/** The bio part of an Instagram profile description: "5,077 Followers ... on Instagram: \"bio\"" is "bio". */
export function profileBio(description: string | null | undefined): string {
  if (!description) return '';
  const marked = description.match(/on Instagram:\s*["“]?([\s\S]*?)["”]?\s*$/i);
  return (marked ? marked[1] : description).replace(/&#064;/g, '@').replace(/&amp;/g, '&');
}

export type EvidenceItem = { name: string; address: string };

/**
 * Gives venues that have no street address the best free evidence, in this order:
 * 1. the address in the venue's own profile bio (found through an @handle in the caption that matches its name);
 * 2. the suburb or city the creator tagged.
 * Items are changed in place. Returns the addresses that came from a profile bio, so the caller can treat them as source-backed.
 */
export async function fillAddressEvidence(items: EvidenceItem[], context: {
  texts: (string | null | undefined)[];
  creatorHandle?: string | null;
  area: string | null;
  hasStreet: (address: string) => boolean;
  fetchBio: (handle: string) => Promise<string | null>;
  maxLookups?: number;
}): Promise<string[]> {
  const fromBios: string[] = [];
  const handles = captionHandles(context.texts, [context.creatorHandle]);
  let lookups = 0;
  for (const item of items) {
    if (item.address && context.hasStreet(item.address)) continue;
    const handle = handles.find((candidate) => handleMatchesName(candidate, item.name));
    if (handle && lookups < (context.maxLookups ?? 3)) {
      lookups++;
      const address = addressFromText(profileBio(await context.fetchBio(handle).catch(() => null)));
      if (address) {
        item.address = address;
        fromBios.push(address);
        continue;
      }
    }
    // No street: a suburb is enough for Google to find the venue by name.
    if (context.area && !item.address) item.address = context.area;
  }
  return fromBios;
}
