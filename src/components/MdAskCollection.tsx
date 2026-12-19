import { useEffect, useState } from 'react';
import { AddToCollection } from './AddToCollection';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { VenueSavedDialog } from './VenueSavedDialog';
import { onAskCollection, sharedOf, type SavedPlace } from '../lib/askCollection';
import type { SharedVenue } from '../lib/aiSave';

/**
 * Right after a one-tap save. MD's Settings, tracker 13: "Saved. Add it to a collection?". Tracker 24: Quick Share, and
 * a new plan or one you already have, however it was saved.
 */
export function MdAskCollection({ enabled, plan = false, onPlan }: { enabled: boolean; plan?: boolean; onPlan?: (venue: SharedVenue) => void }) {
  const [venue, setVenue] = useState<SavedPlace>();
  const listening = enabled || plan;
  useEffect(() => listening ? onAskCollection(next => { if (plan || next.collections) setVenue(next); }) : undefined, [listening, plan]);
  if (!listening || !venue) return null;
  const close = () => setVenue(undefined);
  const collections = enabled && venue.collections && <div className="grid"><AddToCollection key={venue.id} venueId={venue.id} /></div>;
  if (plan && onPlan) return <VenueSavedDialog venue={sharedOf(venue)} onClose={close} onPlan={v => { close(); onPlan(v); }}>{collections}</VenueSavedDialog>;
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent>
      <DialogTitle>Saved to My Venues</DialogTitle>
      <DialogDescription>Add {venue.name} to a collection, or close this.</DialogDescription>
      {collections}
    </DialogContent>
  </Dialog>;
}
