import { useEffect, useState } from 'react';
import { AddToCollection } from './AddToCollection';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { onAskCollection, type SavedPlace } from '../lib/askCollection';

/** MD's Settings, tracker 13: "Saved. Add it to a collection?", right after a one-tap save. */
export function MdAskCollection({ enabled }: { enabled: boolean }) {
  const [venue, setVenue] = useState<SavedPlace>();
  useEffect(() => enabled ? onAskCollection(setVenue) : undefined, [enabled]);
  if (!enabled || !venue) return null;
  return <Dialog open onOpenChange={open => { if (!open) setVenue(undefined); }}>
    <DialogContent>
      <DialogTitle>Saved to My Venues</DialogTitle>
      <DialogDescription>Add {venue.name} to a collection, or close this.</DialogDescription>
      <div className="grid"><AddToCollection key={venue.id} venueId={venue.id} /></div>
    </DialogContent>
  </Dialog>;
}
