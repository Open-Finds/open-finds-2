import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { checkActivitySharing, setActivitySharing, useActivitySharing } from '../lib/activitySharing';
import { MyActivityDialog } from './MyActivityDialog';
import { FRIENDS_FEED } from '../lib/features';
import { Switch } from './ui/switch';

/** In Settings: whether friends see the places I save and visit, and Hide on a single place. Posts always show (founder, 17 Dec). */
export function ActivitySharing({ userId }: { userId: string }) {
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
      <section aria-label="Sharing with friends" className="mb-6 flow-box border border-border bg-card p-4">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <label htmlFor="share-activity" className="look-heading text-label">Show friends the places I save and visit</label>
            <p id="share-activity-hint" className="text-small text-muted-foreground">
              {sharing === false ? 'Off. Friends only see what you post, not your places or plans.'
                : FRIENDS_FEED ? 'In Discover, with any plans you choose to show. They always see what you post.'
                : "They see the stars you share on a place's page. Your albums have their own switch."}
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
