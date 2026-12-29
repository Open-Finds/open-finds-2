import { describe, expect, it } from 'vitest';
import { onlyExactName, sameName } from './aiSaveNameHint';
import { brandKey, compareVenues, findSamePlace, possibleDuplicates, sameChain } from './venueBranches';
import { captionHandles, handleMatchesName } from './venueEvidence';
import { findSimilarVenues, normalizeName } from './venueMatch';
import { venueNameKey } from './venueNameKey';

/**
 * Past AI Save matching bugs, each tried on many names and every way of writing them, instead of one example each
 * (founder, 28 Dec 2026). A new bug: add its name to a list here.
 */
const NAMES = ['Marble & Flame', 'Salt & Straw', 'Bread & Butter Project', "Mary's", "Harry's Café de Wheels", 'Phở Đông', 'Bánh Mì Hội An', 'Crème Brûlée Bar', 'Smørrebrød & Co', 'Łódź Kitchen', "O'Brien’s Pub", 'Guzman y Gomez',
  'El Loco @ Slip Inn', 'Fish n Chips', 'Mr. Wong', 'Chat Thai (Haymarket)', 'Level 33', '10 William St', 'Ishiyama – Japanese Dining', 'Zheng’s Skewer BBQ', 'Ēst.', 'Ms.G’s', 'Café Sydney', 'Lüke & Söhne'];
const plain = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/Ł/g, 'L');
/** The ways captions, Google and people write the same name. */
const WAYS: [string, (s: string) => string][] = [
  ['as it is', (s) => s], ['capitals', (s) => s.toUpperCase()], ['small letters', (s) => s.toLowerCase()], ['no accents', plain],
  ['"&" as "and"', (s) => s.replace(/&/g, 'and')], ['"&" as "n"', (s) => s.replace(/&/g, 'n')], ['"&" without spaces', (s) => s.replace(/ & /g, '&')],
  ['curly and straight quotes', (s) => s.replace(/['’]/g, (c) => c === "'" ? '’' : "'")], ['other dashes', (s) => s.replace(/[–-]/g, '-')], ['extra spaces', (s) => `  ${s.replace(/ /g, '   ')} `],
  ['accents typed as separate marks', (s) => s.normalize('NFD')],
];
const spellings = NAMES.flatMap((name) => WAYS.map(([way, write]) => [name, way, write(name)] as const));
const at = (name: string, address: string, more: object = {}) => ({ id: `${name}|${address}`, name, address, ...more });
const google = (name: string, address = '1 King St, Newtown NSW 2042') => ({ name, address, lat: -33.9, lon: 151.18 }) as Parameters<typeof sameName>[1];

describe('one name, written many ways', () => {
  it.each(spellings)('%s, %s', (name, _way, written) => {
    expect(venueNameKey(written)).toBe(venueNameKey(name));
    expect(venueNameKey(written)).not.toBe('');
    expect(sameName(written, google(name))).toBe(venueNameKey(name).length >= 4);
    expect(onlyExactName(written, [google(name), google('Somewhere Else')])?.name).toBe(venueNameKey(name).length >= 3 ? name : undefined);
    // Saved before under the other spelling, at the same address: the same place.
    expect(compareVenues(at(written, '5 George St, Sydney NSW 2000'), at(name, '5 George Street, Sydney NSW 2000'))).toBe('same');
  });

  it.each(NAMES)('%s is found from its own @handle', (name) => {
    const words = plain(name).toLowerCase().replace(/&/g, 'and').replace(/['’.()@–]/g, '').split(/\s+/).filter(Boolean);
    for (const handle of [words.join(''), words.join('_'), words.join('.'), `${words.join('')}_sydney`, `${words.join('')}.au`]) {
      const [read] = captionHandles([`So good! @${handle}, go now 🔥 #foodie`]);
      expect(read).toBe(handle);
      if (words.join('').length >= 6) expect(handleMatchesName(read, name)).toBe(true);
    }
  });
});

describe('names that look alike but are not the same place', () => {
  const PAIRS: [string, string][] = [['Level 33', 'Level 8'], ['Mr. Wong', 'Mrs Wong'], ['Chat Thai', 'Chatkazz'], ['Bar Luca', 'Bar Lucio'], ['Salt & Straw', 'Salt & Pepper'], ['Sushi Hub', 'Sushi Rio'], ['The Grounds', 'The Ground'], ['Ishiyama', 'Ishigaki'],
    ['海底捞火锅', '小肥羊'], ['한식당', '김밥천국'], ['Phở Đông', 'Phở Đô'], ['Bowling Club', 'Sports Club'], ['10 William St', '11 William St']];
  it.each(PAIRS)('%s and %s', (a, b) => {
    expect(venueNameKey(a)).not.toBe(venueNameKey(b));
    expect(sameChain(at(a, ''), at(b, ''))).toBe(false);
    expect(compareVenues(at(a, '5 George St, Sydney NSW 2000'), at(b, '5 George St, Sydney NSW 2000'))).toBeNull();
    expect(onlyExactName(a, [google(b)])).toBeUndefined();
    expect(possibleDuplicates([at(a, '5 George St, Sydney NSW 2000'), at(b, '5 George St, Sydney NSW 2000')])).toEqual([]);
  });

  it('a name in any alphabet is still the same as itself', () => {
    for (const name of ['海底捞火锅', '한식당', 'مطعم الشام', 'Ταβέρνα']) expect(compareVenues(at(name, '5 George St, Sydney NSW 2000'), at(name, '5 George St, Sydney NSW 2000'))).toBe('same');
  });

  it('a name with no letters at all matches nothing', () => {
    for (const name of ['🍜🍜', '...', '']) {
      expect(sameChain(at(name, ''), at('🍕', ''))).toBe(false);
      expect(findSimilarVenues({ name, address: '' }, [{ name: '!!!', address: '9 Other St' }])).toEqual([]);
    }
  });
});

describe('branches', () => {
  const CHAINS = ['Chat Thai', 'Guzman y Gomez', 'Gelato Messina', 'Bánh Mì Hội An', 'Two Sisters Deli', 'Harry’s Burgers'];
  const SUBURBS = [['Bankstown', '12 North Tce, Bankstown NSW 2200', -33.917, 151.034], ['Newtown', '99 King St, Newtown NSW 2042', -33.897, 151.179], ['Haymarket', '20 Campbell St, Haymarket NSW 2000', -33.879, 151.206], ['Parramatta', '4 Church St, Parramatta NSW 2150', -33.815, 151.003]] as const;
  it.each(CHAINS)('%s in different suburbs is a branch, whichever is saved first', (chain) => {
    const all = SUBURBS.flatMap(([suburb, address, lat, lon], i) => [chain, `${chain} ${suburb}`, `${chain} - ${suburb}`, `${chain} (${suburb})`].map((name) => ({ ...at(name, address, { lat, lon }), i })));
    for (const a of all) for (const b of all) expect(compareVenues(a, b)).toBe(a.i === b.i ? 'same' : 'branch');
    expect(new Set(all.map(brandKey)).size).toBe(1);
    expect(findSamePlace(all[0], all.filter((v) => v.i !== 0))).toBeNull();
  });

  it('comparing works the same both ways round, for every pair', () => {
    const all = NAMES.flatMap((name) => [at(name, '5 George St, Sydney NSW 2000'), at(name, 'Newtown, Sydney NSW'), at(name, '')]);
    for (const a of all) for (const b of all) expect(compareVenues(a, b)).toBe(compareVenues(b, a));
  });
});

it('never reads part of an email, a price or the creator as a venue’s handle', () => {
  for (const text of ['mail me at hi@cafe.com', 'only $5 @ 6pm', '@', '@@', 'a@b', '@me']) expect(captionHandles([text])).toEqual([]);
  expect(captionHandles(['by @Creator_One at @the.venue. and @THE.VENUE'], ['@creator_one'])).toEqual(['the.venue']);
});

it('an accent never changes what a name is made of', () => {
  for (const name of NAMES) expect(normalizeName(name)).toBe(normalizeName(plain(name)));
});
