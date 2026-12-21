import { useCallback, useRef, useState, type ReactNode } from 'react';
import { fetchSavedVenues, updateSavedVenue, type SavedVenue } from '../lib/supabase';
import { findSamePlace, type BranchPlace } from '../lib/venueBranches';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

type Choice = 'update' | 'mine' | 'new' | 'cancel';
type Ask = { saved: SavedVenue; candidate: BranchPlace; google: boolean; maybe: boolean; answer: (choice: Choice) => void };

export type SamePlaceCandidate = BranchPlace & {
  /** Google found it (it has a map pin): "update mine" gives the old save Google's details and links it. */
  verified: boolean;
};

/**
 * Before AI Save saves a place: "You have Taco Supremo at 27 Glebe Point Road. Is this the same place?"
 * (founder, 21 Dec 2026). Different branches of a chain never ask; see venueBranches.
 *
 * `guard(candidate, save)` resolves with the saved venue to show: the new save, the old one kept, or the old one
 * updated and linked. Null: the window was closed and nothing was saved.
 */
export function useSamePlaceCheck(): {
  guard: (candidate: SamePlaceCandidate, save: () => Promise<SavedVenue>) => Promise<SavedVenue | null>;
  window: ReactNode;
} {
  const saves = useRef<SavedVenue[] | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);

  const guard = useCallback(async (candidate: SamePlaceCandidate, save: () => Promise<SavedVenue>) => {
    // The check must never stop a save: no list (offline, slow) means it saves as before.
    if (!saves.current) {
      try { saves.current = await fetchSavedVenues(); } catch { saves.current = null; }
    }
    const hit = saves.current ? findSamePlace(candidate, saves.current) : null;
    if (hit) {
      const choice = await new Promise<Choice>((answer) => setAsk({
        saved: hit.venue, candidate, google: candidate.verified, maybe: hit.likeness === 'maybe', answer,
      }));
      setAsk(null);
      if (choice === 'cancel') return null;
      if (choice === 'mine') return hit.venue;
      if (choice === 'update') {
        // The old save takes Google's name and address; the save that follows then finds it by them and links it
        // (save_verified_venue / save_known_venue adopt an unlinked save with the same name and address).
        try {
          await updateSavedVenue(hit.venue.id, {
            name: candidate.name, address: candidate.address,
            ...(candidate.lat != null && candidate.lon != null ? { lat: candidate.lat, lon: candidate.lon } : {}),
          });
        } catch (cause) {
          console.warn('[same-place] the old save could not be updated; saving the new one', cause);
        }
      }
    }
    const row = await save();
    if (saves.current) saves.current = [row, ...saves.current.filter((v) => v.id !== row.id)];
    return row;
  }, []);

  const window = ask && (
    <Dialog open onOpenChange={(open) => { if (!open) ask.answer('cancel'); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Already saved?</DialogTitle>
          <DialogDescription>
            You have <strong className="text-foreground">{ask.saved.name}</strong> at {ask.saved.address}.
            {ask.maybe ? ' Its address is vague, so we can’t tell.' : ''} Is this the same place?
          </DialogDescription>
        </DialogHeader>
        <button type="button" className="btn-primary w-full" onClick={() => ask.answer(ask.google ? 'update' : 'mine')}>
          {ask.google ? 'Same place, update mine' : 'Same place, keep mine'}
        </button>
        {ask.google && <p className="-mt-2 text-small text-muted-foreground">Yours gets Google’s address. Your notes, rating and collections stay.</p>}
        <button type="button" className="btn-ai-soft w-full" onClick={() => ask.answer('new')}>Different place, save it</button>
      </DialogContent>
    </Dialog>
  );

  return { guard, window };
}

