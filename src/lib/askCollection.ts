export type SavedPlace = { id: string; name: string };
const SAVED = 'unsaved:venue-saved';

/**
 * MD's Settings, tracker 13: a venue was just saved somewhere with no room to pick a collection first (Quick Find, a group
 * collection). The app asks which collections it goes in, when the toggle is on; otherwise nothing listens.
 */
export function askCollection(venue: SavedPlace): void {
  window.dispatchEvent(new CustomEvent<SavedPlace>(SAVED, { detail: { id: venue.id, name: venue.name } }));
}

export function onAskCollection(listener: (venue: SavedPlace) => void): () => void {
  const handle = (event: Event) => listener((event as CustomEvent<SavedPlace>).detail);
  window.addEventListener(SAVED, handle);
  return () => window.removeEventListener(SAVED, handle);
}
