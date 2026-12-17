import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { QuickSharePanel } from './QuickSharePanel';
import type { SharedVenue } from '../lib/aiSave';

/** After saving in the app, the same next steps as quick save (founder, 17 Dec): share it, or plan it. */
export function VenueSavedDialog({ venue, onClose, onPlan }: { venue: SharedVenue; onClose: () => void; onPlan?: (venue: SharedVenue) => void }) {
  const [sharing, setSharing] = useState(false);
  const [message, setMessage] = useState('');
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle className="pr-8">{sharing ? 'Quick Share' : 'Saved to My Venues'}</DialogTitle>
        <DialogDescription className="[overflow-wrap:anywhere]">{sharing ? 'Recommend this venue to a friend.' : venue.name}</DialogDescription>
      </DialogHeader>
      {sharing ? <QuickSharePanel venue={venue} message={message} onMessage={setMessage} onBack={() => setSharing(false)} /> : <>
        <div className="grid grid-cols-2 gap-2 [&>button]:px-2">
          <Button variant="outline" onClick={() => setSharing(true)}>Quick Share</Button>
          {onPlan && <Button variant="outline" onClick={() => onPlan(venue)}>Create Plan</Button>}
        </div>
        <Button onClick={onClose}>Done</Button>
      </>}
    </DialogContent>
  </Dialog>;
}
