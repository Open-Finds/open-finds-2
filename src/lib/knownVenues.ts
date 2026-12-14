import { supabase, type SavedVenue, type VenueType } from './supabase';

/**
 * Venues The Unsaved already knows (2 Dec 2026, founder's rule: the AI runs only for a venue never saved before).
 *
 * - known_venues_for_link: the Google-confirmed venues anyone saved from this post, and the caller's own saves from it.
 * - venues_for_handles: the venues whose own @account the caption tags.
 * - venues_for_names: our venue for each venue the AI read, matched by name and the place the AI read (3 Dec 2026).
 * - save_known_venue: the caller's own save of one of those venues, without asking Google again.
 *
 * Only public venue details come back, never who saved them. See migrations 20261203130000 and 20261203140000.
 */
export type KnownVenue = {
  id: string; name: string; address: string; suburb: string | null; lat: number; lon: number; category: string;
  /** The @account that found it (venues_for_handles only). */
  handle?: string;
};

export type KnownVenueLookup = { mine: SavedVenue[]; venues: KnownVenue[] };

const TYPE_FOR_CATEGORY: Record<string, VenueType> = {
  food: 'food', cafe: 'food', dessert: 'dessert', bar: 'bar', nightlife: 'bar', activity: 'activity', outdoors: 'activity',
};

/** The app's venue type for a shared venue's category. */
export const typeForCategory = (category: string): VenueType => TYPE_FOR_CATEGORY[category] ?? 'food';

const isKnownVenue = (value: unknown): value is KnownVenue => {
  const v = value as KnownVenue | null;
  return !!v && typeof v.id === 'string' && typeof v.name === 'string' && typeof v.address === 'string'
    && typeof v.lat === 'number' && typeof v.lon === 'number' && typeof v.category === 'string';
};

export async function knownVenueLookup(link: string): Promise<KnownVenueLookup> {
  const { data, error } = await supabase.rpc('known_venues_for_link', { p_link: link });
  if (error) throw error;
  const result = (data ?? {}) as { mine?: unknown; venues?: unknown };
  return {
    mine: Array.isArray(result.mine) ? result.mine as SavedVenue[] : [],
    venues: Array.isArray(result.venues) ? result.venues.filter(isKnownVenue) : [],
  };
}

export async function venuesForHandles(handles: string[]): Promise<KnownVenue[]> {
  if (!handles.length) return [];
  const { data, error } = await supabase.rpc('venues_for_handles', { p_handles: handles });
  if (error) throw error;
  return Array.isArray(data) ? data.filter(isKnownVenue) : [];
}

/** Our venue for a venue the AI read. sure: the place matched too; otherwise the AI read no place and only one venue has the name. */
export type NamedVenue = KnownVenue & { sure: boolean };

/**
 * Our Google-confirmed venue for each venue the AI read, in the same order: null where we have none (or a chain with no place
 * to tell its branches apart). See migration 20261203150000. Throws when the lookup fails; callers carry on without it.
 */
export async function venuesForNames(items: { name: string; address?: string }[]): Promise<(NamedVenue | null)[]> {
  const asked = items.slice(0, 10).map(item => ({ name: item.name.slice(0, 200), address: (item.address ?? '').slice(0, 500) }));
  if (!asked.length) return [];
  const { data, error } = await supabase.rpc('venues_for_names', { p_venues: asked });
  if (error) throw error;
  const found = Array.isArray(data) ? data : [];
  return asked.map((_, index) => {
    const venue = found[index] as NamedVenue | null | undefined;
    return venue && isKnownVenue(venue) ? { ...venue, sure: venue.sure === true } : null;
  });
}

export async function saveKnownVenue(venueId: string, link: string, type?: VenueType): Promise<SavedVenue> {
  const { data, error } = await supabase.rpc('save_known_venue', { p_venue: venueId, p_link: link, p_type: type ?? null });
  if (error || !data) throw error ?? new Error('Saving returned no venue.');
  return data as SavedVenue;
}

/**
 * The post's @accounts, kept per link while AI Save runs, so a confirmed save can teach the server which account is the
 * venue's (the server keeps only an account that starts with the venue's name). Never blocks or fails a save.
 */
const handlesByLink = new Map<string, string[]>();

export function noteHandles(link: string, handles: string[]): void {
  if (handles.length) handlesByLink.set(link, handles);
}

export async function rememberHandles(link: string, saved: SavedVenue): Promise<void> {
  const handles = handlesByLink.get(link);
  if (!handles?.length || !(saved as SavedVenue & { venue_id?: string | null }).venue_id) return;
  try {
    await supabase.rpc('remember_venue_handles', { p_saved: saved.id, p_handles: handles });
  } catch (cause) {
    console.warn('[ai-save] the venue was saved but its account was not remembered', cause);
  }
}
