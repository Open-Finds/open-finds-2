import { CATEGORY_LABELS, categoriesOf, matchesTaxonomy } from './taxonomy';

type Searchable = { name: string; address: string; type: string; tags?: string[] | null; collection?: string | null };

/**
 * "take away", "take-away" and "takeaway" are one word; commas split words too (founder, 22 Dec). KBBQ, K-BBQ and Korean
 * barbecue are all "korean bbq", so each finds the others in a name or a tag (founder, 30 Dec 2026).
 */
export const plainWords = (text: string) => text.toLowerCase().replace(/[_-]/g, ' ').replace(/\btake aways?\b/g, 'takeaway')
  .replace(/\bbarbe[cq]ues?\b/g, 'bbq').replace(/\bk ?bbq\b/g, 'korean bbq');
export const searchWords = (query: string) => plainWords(query).split(/[\s,]+/).filter(Boolean);

/**
 * Search saved venues by suburb (Bankstown), tag or dish (pho, japanese), category (cafe, nature)
 * or collection name (hikes). Every word has to match something, so "pho bankstown" finds pho in
 * Bankstown (founder, 6 Dec). Used by the Saved page and Create plan's From your saves.
 */
export function matchesVenueSearch(v: Searchable, query: string, collectionNames = ''): boolean {
  const words = searchWords(query);
  if (!words.length) return true;
  const text = plainWords([v.name, v.address, (v.tags ?? []).join(' '), v.collection ?? '',
    categoriesOf(v).map((c) => CATEGORY_LABELS[c]).join(' '), collectionNames].join(' '));
  return words.every((w) => text.includes(w) || matchesTaxonomy({ ...v, tags: v.tags ?? [] }, w));
}

/**
 * The Saved page's dietary buttons: the venue must have a tag for every need chosen (a vegan and a halal
 * friend need both). "gluten-free" also matches a tag written "attribute:gluten_free".
 */
export function matchesDietary(tags: string[] | null | undefined, wanted: string[]): boolean {
  const plain = (tags ?? []).map((tag) => tag.toLowerCase().replace(/_/g, '-'));
  return wanted.every((want) => plain.some((tag) => tag.includes(want)));
}
