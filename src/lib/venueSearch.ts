import { CATEGORY_LABELS, categoriesOf, matchesTaxonomy } from './taxonomy';

type Searchable = { name: string; address: string; type: string; tags?: string[] | null; collection?: string | null };

/**
 * Search saved venues by suburb (Bankstown), tag or dish (pho, japanese), category (cafe, nature)
 * or collection name (hikes). Every word has to match something, so "pho bankstown" finds pho in
 * Bankstown (founder, 6 Dec). Used by the Saved page and Create plan's From your saves.
 */
export function matchesVenueSearch(v: Searchable, query: string, collectionNames = ''): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = [v.name, v.address, (v.tags ?? []).join(' '), v.collection ?? '',
    categoriesOf(v).map((c) => CATEGORY_LABELS[c]).join(' '), collectionNames].join(' ').toLowerCase();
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
