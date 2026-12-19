import { useState, type ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { QuickSharePanel } from './QuickSharePanel';
import type { SharedVenue } from '../lib/aiSave';
import { MdPlanButton } from './MdPlanButton';
import { useAuth } from '../context/AuthContext';
import { isOn, useMdSettings } from '../lib/mdSettings';

/** After saving in the app, the same next steps as quick save (founder, 17 Dec): share it, or plan it. */
export function VenueSavedDialog({ venue, onClose, onPlan, children }: { venue: SharedVenue; onClose: () => void; onPlan?: (venue: SharedVenue) => void;
  /** Shown above the buttons (MD's Settings, tracker 13: pick collections). */
  children?: ReactNode }) {
  const { session } = useAuth();
  // MD's Settings, tracker 24/25: Add to plan offers the plans you already have too.
  const existing = isOn(useMdSettings(session?.user.id).settings, 'planAfterSave');
  const [sharing, setSharing] = useState(false);
  const [message, setMessage] = useState('');
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle className="pr-8">{sharing ? 'Quick Share' : 'Saved to My Venues'}</DialogTitle>
        <DialogDescription className="[overflow-wrap:anywhere]">{sharing ? 'Recommend this venue to a friend.' : venue.name}</DialogDescription>
      </DialogHeader>
      {sharing ? <QuickSharePanel venue={venue} message={message} onMessage={setMessage} onBack={() => setSharing(false)} /> : <>
        {children}
        <div className="grid grid-cols-2 gap-2 [&>button]:px-2">
          <Button variant="outline" onClick={() => setSharing(true)}>Quick Share</Button>
          {onPlan && <MdPlanButton existing={existing} venue={venue} onPlan={onPlan} variant="outline" onViewPlan={onClose}>Create Plan</MdPlanButton>}
        </div>
        <Button onClick={onClose}>Done</Button>
      </>}
    </DialogContent>
  </Dialog>;
}
