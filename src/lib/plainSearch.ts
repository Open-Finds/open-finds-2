import { readCached, writeCached } from './cache';
import { DIETS } from './placeFilter';
import { REGION_NAMES, REGIONS, regionOf } from './regions';
import { SYDNEY_SUBURBS } from './sydneySuburbs';
import { CATEGORY_LABELS, normalizeTags, tagLabel, type Category } from './taxonomy';

/**
 * Discover's search in normal sentences (founder, 30 Dec 2026): "food in Sydney", "best ramen newtown", "vegan brunch near me". Worked out
 * on the phone from words the app knows, with no AI and no cost. Anything it does not fully understand is a venue's name, as before.
 */
export type Asked = {
  /** A food, a cuisine or a style: "specialty:ramen". */ tag: string | null;
  /** Kinds of place, and what they are called together: "Food" is also cafes and dessert. */ kinds: Category[]; kindLabel: string | null;
  /** Dietary needs, as in the filter. */ diets: string[];
  /** A venue's name. */ name: string | null;
  /** Where, as they typed it. */ place: string | null; nearMe: boolean;
  /** Understood, but nothing we can check: "tonight". */ missed: string[];
};
export const NOTHING_ASKED: Asked = { tag: null, kinds: [], kindLabel: null, diets: [], name: null, place: null, nearMe: false, missed: [] };

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

type Kind = { kinds: Category[]; label: string };
const kind = (kinds: Category[], label = CATEGORY_LABELS[kinds[0]]): Kind => ({ kinds, label });
const words = <T,>(list: string, value: T): Record<string, T> => Object.fromEntries(list.split(', ').map((w) => [w, value]));
const KINDS: Record<string, Kind> = {
  ...words('food, eat, eats, food spots', kind(['food', 'cafe', 'dessert'], 'Food')),
  ...words('restaurant, lunch, dinner', kind(['food'])),
  ...words('dessert, sweets, sweet treats', kind(['dessert'])), ...words('cafe', kind(['cafe'])),
  ...words('bar, pub', kind(['bar'])), ...words('drinks', kind(['bar', 'nightlife'], 'Drinks')),
  ...words('club, nightclub, clubbing, rave, party', kind(['nightlife'])),
  // "Activity" is the kind itself, without parks and walks (founder, 30 Dec 2026: Tumbalong Park is not an activity).
  ...words('activity, activities', kind(['activity'])), ...words('things to do, stuff to do, fun', kind(['activity', 'outdoors'], 'Things to do')),
  ...words('nature, park', kind(['outdoors'])),
};
/** Other ways to say a tag the app has. */
const TAGS: Record<string, string> = {
  ...words('cheap, cheap eats, budget, affordable', 'attribute:budget_friendly'), ...words('romantic, date', 'attribute:date_night'),
  ...words('breakfast', 'specialty:brunch'), ...words('kid friendly, kids', 'attribute:family_friendly'), ...words('noodles', 'specialty:noodle_soup'),
  ...words('fancy', 'attribute:fine_dining'), ...words('rooftop bar', 'attribute:rooftop'), ...words('k bbq', 'specialty:korean_bbq'),
};
const DIET_WORDS: Record<string, string> = { ...Object.fromEntries(DIETS.flatMap((d) => [[plain(d.label), d.key], [plain(d.key), d.key]])), veggie: 'vegetarian' };
const FILLERS = new Set('a an the some any best good great nice top cool new find me my for with and to go spot spots place places somewhere where'.split(' '));
const TIMES = new Set(['tonight', 'today', 'tomorrow', 'now', 'open now', 'open late', 'this weekend', 'this week', 'weekend', 'right now']);
const NEAR_ME = /(?:^| )(?:near me|nearby|around me|close to me|near here|around here|close by)(?= |$)/;
const BEFORE_PLACE = new Set(['in', 'near', 'around', 'at']);
/** "Ramens" and "burger" are the same words as the ones we know. */
const forms = (w: string) => [w, `${w}s`, w.replace(/s$/, ''), w.replace(/es$/, '')];

type Meaning = { kind: Kind } | { tag: string } | { diet: string } | { missed: string } | { filler: true };
function meaning(phrase: string): Meaning | null {
  if (TIMES.has(phrase)) return { missed: phrase };
  for (const f of forms(phrase)) {
    if (KINDS[f]) return { kind: KINDS[f] };
    if (TAGS[f]) return { tag: TAGS[f] };
    if (DIET_WORDS[f]) return { diet: DIET_WORDS[f] };
    const [tag] = normalizeTags([f]);
    if (tag?.startsWith('category:')) return { kind: kind([tag.slice(9) as Category]) };
    if (/^(cuisine|specialty|attribute):/.test(tag ?? '')) return { tag };
  }
  return FILLERS.has(phrase) ? { filler: true } : null;
}

type Read = Pick<Asked, 'tag' | 'kinds' | 'kindLabel' | 'diets' | 'missed'> & { /** Every word was understood. */ all: boolean; /** Something to look for, more than "the best places". */ some: boolean };
const RANK = ['specialty', 'cuisine', 'attribute'];
function read(tokens: string[]): Read {
  const tags: string[] = [], diets: string[] = [], missed: string[] = [];
  let found: Kind | null = null, all = true;
  for (let i = 0; i < tokens.length;) {
    let size = Math.min(4, tokens.length - i), hit: Meaning | null = null;
    for (; size > 0 && !hit; size--) hit = meaning(tokens.slice(i, i + size).join(' '));
    if (!hit) { all = false; i++; continue; }
    i += size + 1;
    if ('kind' in hit) found = found && found.label !== 'Food' ? found : hit.kind;
    else if ('tag' in hit) tags.push(hit.tag);
    else if ('diet' in hit) diets.push(hit.diet);
    else if ('missed' in hit) missed.push(hit.missed);
  }
  const family = (t: string) => RANK.indexOf(t.split(':')[0]), [tag = null, ...others] = [...new Set(tags)].sort((a, b) => family(a) - family(b));
  // "Ramen restaurant" is ramen: the kind adds nothing to a food, but it does to a style ("date night bar").
  const foodAnyway = !!tag && family(tag) < 2 && !!found?.kinds.includes('food');
  return { tag, kinds: found && !foodAnyway ? found.kinds : [], kindLabel: found && !foodAnyway ? found.label : null, diets: [...new Set(diets)],
    missed: [...others.map((t) => tagLabel(t).toLowerCase()), ...missed], all, some: !!tag || !!found || diets.length > 0 };
}

/** The name in `known`, spelt properly, for words typed any way. */
const nameOf = (typed: string, known: string[]) => { const as = known.find((s) => plain(s) === typed); return as ? regionOf(as)?.name ?? as : null; };

/** A suburb we know the name of, so words with it are never a venue's name. */
export const isSuburb = (place: string, mine: string[] = []) => !!nameOf(plain(place), ['Sydney', 'Sydney CBD', ...REGION_NAMES, ...SYDNEY_SUBURBS, ...mine]);

/** What a typed sentence asks for. `mine`: suburbs this person has places in, besides Sydney's own. */
export function understand(text: string, mine: string[] = []): Asked {
  const whole = text.trim(), byName = { ...NOTHING_ASKED, name: whole || null }, known = ['Sydney', 'Sydney CBD', ...REGION_NAMES, ...SYDNEY_SUBURBS, ...mine];
  if (!plain(whole)) return byName;
  const near = NEAR_ME.test(plain(whole)), tokens = plain(whole).replace(NEAR_ME, ' ').trim().split(' ').filter(Boolean);
  const answer = (r: Read, over: Partial<Asked> = {}): Asked => ({ ...NOTHING_ASKED, tag: r.tag, kinds: r.kinds, kindLabel: r.kindLabel, diets: r.diets, missed: r.missed, nearMe: near, ...over });

  // "Ramen in Newtown tonight": the words after the last "in" are where.
  const at = tokens.reduce((last, t, i) => BEFORE_PLACE.has(t) && i < tokens.length - 1 ? i : last, -1);
  if (at >= 0 && !near) {
    let end = tokens.length;
    const missed: string[] = [];
    for (let size = 2; size > 0; size--) if (end - size > at + 1 && TIMES.has(tokens.slice(end - size, end).join(' '))) { missed.push(tokens.slice(end - size, end).join(' ')); end -= size; break; }
    const typed = tokens.slice(at + 1, end).join(' '), place = nameOf(typed, known), front = read(tokens.slice(0, at));
    const said = { place: place ?? typed, missed: [...front.missed, ...missed] };
    if (front.all && (front.some || (place && !missed.length))) return answer(front, said);
    // "Messina in Newtown": a name, there. Only for a suburb we know: "Hole in the Wall" is all one name.
    if (place && at > 0) return { ...NOTHING_ASKED, name: tokens.slice(0, at).join(' '), place, missed };
  }
  const all = read(tokens);
  if (all.all && all.some) return answer(all);
  if (near && !tokens.length) return answer(all);
  // "Best ramen newtown", "newtown ramen", "newtown": a suburb we know at either end, and every other word understood.
  if (!near) for (let size = Math.min(3, tokens.length); size > 0; size--) for (const [typed, rest] of [[tokens.slice(-size), tokens.slice(0, -size)], [tokens.slice(0, size), tokens.slice(size)]]) {
    const place = nameOf(typed.join(' '), known), r = read(rest);
    if (place && r.all && (r.some || !rest.length || !r.missed.length)) return answer(r, { place });
  }
  if (near && tokens.length) return { ...NOTHING_ASKED, name: tokens.join(' '), nearMe: true };
  return byName;
}

/** "Ramen", "Things to do", "“messina”": what is looked for, in a few words. Null: everything there. */
export const whatOf = (a: Asked): string | null => a.name ? `“${a.name}”` : a.tag && a.kindLabel ? `${tagLabel(a.tag)} · ${a.kindLabel}` : a.tag ? tagLabel(a.tag) : a.kindLabel;

/** What someone may mean while they are still typing: "ramen in newt" is Ramen in Newtown. Only sentences with a place; single words have their own list. */
export function placeGuesses(text: string, mine: string[] = [], most = 2): { text: string; what: string | null; place: string }[] {
  const typed = plain(text), at = Math.max(...[...BEFORE_PLACE].map((w) => typed.lastIndexOf(` ${w} `) < 0 ? -1 : typed.lastIndexOf(` ${w} `) + w.length + 2));
  const full = understand(text, mine);
  if (full.place && isSuburb(full.place, mine)) return [{ text, what: whatOf(full), place: full.place }];
  if (at < 0) return [];
  const start = typed.slice(at), front = read(typed.slice(0, at).trim().split(' ').slice(0, -1));
  if (!start || !front.all || !front.some) return [];
  return [...new Set(['Sydney', ...mine, ...SYDNEY_SUBURBS, ...REGIONS.map((r) => r.name)])].filter((s) => plain(s).startsWith(start)).slice(0, most).map((place) => {
    const what = whatOf({ ...NOTHING_ASKED, ...front });
    return { text: `${typed.slice(0, at)}${place}`, what, place };
  });
}

/** What was searched for lately, newest first. In the app's own copy on the phone, which signing out empties. */
const RECENT = 4, LATELY = 'for-you:searches';
export const recentSearches = (): string[] => readCached<string[]>(LATELY) ?? [];
export const rememberSearch = (text: string): void => { writeCached(LATELY, [text, ...recentSearches().filter((t) => plain(t) !== plain(text))].slice(0, RECENT)); };
export const forgetSearches = (): void => { writeCached(LATELY, []); };

/** The same words on TikTok, for when there is nothing more here. What they find comes back through Share. */
export const tiktokSearch = (text: string) => `https://www.tiktok.com/search?q=${encodeURIComponent(text)}`;
