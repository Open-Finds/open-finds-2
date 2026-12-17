import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { checkActivitySharing, setActivitySharing, useActivitySharing } from '../lib/activitySharing';
import { MyActivityDialog } from './MyActivityDialog';
import { Switch } from './ui/switch';

/** What friends see of mine: the one switch for all of it, and Hide on a single place. */
export function ActivitySharing({ userId, hasFriends }: { userId: string; hasFriends: boolean }) {
  const { sharing } = useActivitySharing();
  const [switching, setSwitching] = useState(false);
  const [switchFailed, setSwitchFailed] = useState(false);
  const [mineOpen, setMineOpen] = useState(false);
  useEffect(() => { void checkActivitySharing(userId); }, [userId]);
  const toggleSharing = async (next: boolean) => {
    setSwitching(true); setSwitchFailed(false);
    try { await setActivitySharing(userId, next); } catch { setSwitchFailed(true); } finally { setSwitching(false); }
  };
  return <>
      <section aria-label="My sharing" className="flow-box border border-border bg-card p-4">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <label htmlFor="share-activity" className="look-heading text-label">Share my activity</label>
            <p id="share-activity-hint" className="text-small text-muted-foreground">
              {sharing === false ? 'Private. Friends see none of your posts, saves, visits or events.'
                : sharing === null && hasFriends ? 'Not shared yet.'
                : hasFriends ? 'Friends see your posts, saves and visits, and the events you choose to show.' : 'Friends you add will see your posts, saves and visits.'}
            </p>
          </div>
          {/* On by default: until they have been told, nothing is shared, but this is what they will get. */}
          <Switch id="share-activity" aria-describedby="share-activity-hint" checked={sharing !== false} disabled={switching || sharing === undefined} onCheckedChange={(next) => void toggleSharing(next)} />
        </div>
        {switchFailed && <p role="alert" className="mt-2 text-small text-destructive-text">That could not be saved. Check your connection and try again.</p>}
        {sharing !== false && <button type="button" onClick={() => setMineOpen(true)} className="mt-1 inline-flex min-h-11 items-center gap-1 text-small font-semibold text-info">See what friends see<ChevronRight size={16} aria-hidden /></button>}
      </section>
      {mineOpen && <MyActivityDialog onClose={() => setMineOpen(false)} />}
  </>;
}
