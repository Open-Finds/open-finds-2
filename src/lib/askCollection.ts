import type { SharedVenue } from './aiSave';
import type { VenueType } from './supabase';

export type SavedPlace = { id: string; name: string; address?: string; type?: VenueType; link?: string | null; lat?: number | null; lon?: number | null; tags?: string[] | null;
  /** Saved with no room to pick collections first, so the app may ask (tracker 13). */
  collections?: boolean };
const SAVED = 'unsaved:venue-saved';

/**
 * MD's Settings, tracker 13: a venue was just saved somewhere with no room to pick a collection first (Quick Find, a group
 * collection). The app asks which collections it goes in, when the toggle is on; otherwise nothing listens.
 */
export function askCollection(venue: SavedPlace): void {
  window.dispatchEvent(new CustomEvent<SavedPlace>(SAVED, { detail: { ...pick(venue), collections: true } }));
}

/** MD's Settings, tracker 24: a venue was just saved where there is no plan button, so the app may offer one. */
export function announceSaved(venue: SavedPlace): void {
  window.dispatchEvent(new CustomEvent<SavedPlace>(SAVED, { detail: { ...pick(venue), collections: false } }));
}

const pick = ({ id, name, address, type, link, lat, lon, tags }: SavedPlace): SavedPlace => ({ id, name, address, type, link, lat, lon, tags });

/** The saved place as the share and plan buttons want it. */
export const sharedOf = (venue: SavedPlace): SharedVenue => ({ name: venue.name, address: venue.address ?? '', type: venue.type ?? 'activity',
  link: venue.link ?? null, lat: venue.lat ?? null, lon: venue.lon ?? null, tags: venue.tags ?? [] });

export function onAskCollection(listener: (venue: SavedPlace) => void): () => void {
  const handle = (event: Event) => listener((event as CustomEvent<SavedPlace>).detail);
  window.addEventListener(SAVED, handle);
  return () => window.removeEventListener(SAVED, handle);
}
