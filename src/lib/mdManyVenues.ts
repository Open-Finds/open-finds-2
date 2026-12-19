import { venuePageUrl } from './venuePage';
import { resolveMessage } from './shareMessage';

/**
 * MD's Settings, tracker 30: several places in one message, as a list of options. Each has its name, address and its
 * page in the app, where friends can see it on a map and save it.
 */
export function manyVenuesMessage(message: string, venues: { id: string; name: string; address: string }[], page: (id: string) => string = venuePageUrl): string {
  const intro = resolveMessage(message, {}).trim();
  const list = venues.map(v => [`• ${v.name.trim()}`, v.address.trim() && `  ${v.address.trim()}`, `  ${page(v.id)}`].filter(Boolean).join('\n'));
  return [intro, list.join('\n\n'), 'Quick Shared using The Unsaved'].filter(Boolean).join('\n\n');
}

/** A tag added to every one, without doubling one it already has (any capitals). */
export const withTag = (tags: string[] | null | undefined, tag: string): string[] =>
  (tags ?? []).some(t => t.toLowerCase() === tag.toLowerCase()) ? (tags ?? []) : [...(tags ?? []), tag];
