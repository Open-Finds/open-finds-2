import { useRef } from 'react';
import { markSeen } from './quickFind';
import { copyVenueToLibrary, deleteSavedVenue, type SavedVenue } from './supabase';

/** Saves a new place from its tile, without leaving the page, with Undo: on Home and Discover, like Quick Find's own cards. */
export function useKeepPlace({ userId, say, onKept, onUndone }: {
  userId: string | undefined; say: (text: string, undo?: () => void) => void;
  /** `venue`: my own copy, which can be written a little differently. */ onKept: (place: SavedVenue, venue: SavedVenue) => void; onUndone: (place: SavedVenue, venue: SavedVenue) => void;
}) {
  const saving = useRef(false);
  return async (place: SavedVenue) => {
    if (saving.current) return;
    saving.current = true; say(`Saving ${place.name}…`);
    try {
      const { venue, existed } = await copyVenueToLibrary(place, null);
      markSeen(userId, place); onKept(place, venue);
      say(`Saved ${place.name}`, existed ? undefined : () => { void deleteSavedVenue(venue.id).then(() => onUndone(place, venue), () => say(`Couldn’t undo that. ${place.name} is still in your places.`)); });
    } catch { say(`Couldn’t save ${place.name}. Check your connection and try again.`); }
    saving.current = false;
  };
}
