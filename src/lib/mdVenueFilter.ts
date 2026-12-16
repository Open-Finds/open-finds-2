import { categoriesOf, type Category } from './taxonomy';
import { matchesDietary } from './venueSearch';

/** MD's Settings, tracker 20: several types, collections and dietary needs at once, matching any of them or all of them. */
export type MultiFilter = { match: 'any' | 'all'; types: Category[]; collections: string[]; dietary: string[] };
export const NO_FILTER: MultiFilter = { match: 'any', types: [], collections: [], dietary: [] };
export const filterSize = (filter: MultiFilter) => filter.types.length + filter.collections.length + filter.dietary.length;

type Filterable = { id: string; name: string; type: string; tags: string[] | null };

export function matchesMulti(venue: Filterable, filter: MultiFilter, memberships: Record<string, string[]>): boolean {
  if (!filterSize(filter)) return true;
  const types = categoriesOf(venue);
  const inside = memberships[venue.id] ?? [];
  const checks = [
    ...filter.types.map(type => types.includes(type)),
    ...filter.collections.map(id => inside.includes(id)),
    ...filter.dietary.map(need => matchesDietary(venue.tags, [need])),
  ];
  return filter.match === 'all' ? checks.every(Boolean) : checks.some(Boolean);
}
