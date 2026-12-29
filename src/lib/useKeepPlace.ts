import { useRef } from 'react';
import { markSeen } from './quickFind';
import { copyVenueToLibrary, deleteSavedVenue, type SavedVenue } from './supabase';

/** Saves a new place from its tile, without leaving the page, with Undo: on Home and Discover, like Quick Find's own cards. */
export function useKeepPlace({ userId, say, onStart, onFailed, onKept, onUndone }: {
  userId: string | undefined; say: (text: string, undo?: () => void) => void;
  /** Shows it as saved at once; `onFailed` takes that back. */ onStart?: (place: SavedVenue) => void; onFailed?: (place: SavedVenue) => void;
  /** `venue`: my own copy, which can be written a little differently. */ onKept: (place: SavedVenue, venue: SavedVenue) => void; onUndone: (place: SavedVenue, venue: SavedVenue) => void;
}) {
  const saving = useRef(false);
  /** `save`: another way to save it, for a place straight from Google. */
  return async (place: SavedVenue, save?: () => Promise<{ venue: SavedVenue; existed: boolean }>) => {
    if (saving.current) return;
    saving.current = true; onStart?.(place);
    try {
      const { venue, existed } = await (save?.() ?? copyVenueToLibrary(place, null));
      markSeen(userId, place); onKept(place, venue);
      say(`Saved ${place.name}`, existed ? undefined : () => { void deleteSavedVenue(venue.id).then(() => onUndone(place, venue), () => say(`Couldn’t undo that. ${place.name} is still in your places.`)); });
    } catch { onFailed?.(place); say(`Couldn’t save ${place.name}. Check your connection and try again.`); }
    saving.current = false;
  };
}
