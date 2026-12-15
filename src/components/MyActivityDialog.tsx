import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { fetchSavedVenues, updateSavedVenue, type SavedVenue } from '../lib/supabase';
import { activityDay } from '../lib/friendActivity';
import { LoadError } from './LoadError';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

const STEP = 30;

/** What friends see of mine, newest first, with Hide on each place. */
export function MyActivityDialog({ onClose }: { onClose: () => void }) {
  const [venues, setVenues] = useState<SavedVenue[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [shown, setShown] = useState(STEP);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    const when = (v: SavedVenue) => v.visited_at ?? v.created_at;
    fetchSavedVenues().then(
      (rows) => { if (live) setVenues([...rows].sort((a, b) => Date.parse(when(b)) - Date.parse(when(a)))); },
      () => { if (live) setFailed(true); },
    );
    return () => { live = false; };
  }, [attempt]);

  const toggle = async (venue: SavedVenue) => {
    setBusy(venue.id); setSaveFailed(false);
    try {
      const updated = await updateSavedVenue(venue.id, { activity_hidden: !venue.activity_hidden });
      setVenues((rows) => rows && rows.map((v) => v.id === updated.id ? updated : v));
    } catch { setSaveFailed(true); } finally { setBusy(null); }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>What friends see</DialogTitle>
          <DialogDescription>Hide any place you would rather keep to yourself.</DialogDescription>
        </DialogHeader>
        {saveFailed && <p role="alert" className="text-small text-destructive-text">That could not be saved. Try again.</p>}
        {failed ? <LoadError onRetry={() => setAttempt((n) => n + 1)} />
          : !venues ? <p role="status" className="flex items-center gap-2 text-small text-muted-foreground"><Loader2 size={16} className="animate-spin" aria-hidden />Loading your places…</p>
          : venues.length === 0 ? <p className="text-small text-muted-foreground">You have no saved venues yet.</p>
          : <ul className="divide-y divide-border">{venues.slice(0, shown).map((v) => (
            <li key={v.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold [overflow-wrap:anywhere]">{v.name}</p>
                <p className="text-sm text-muted-foreground">
                  {v.activity_hidden ? 'Only you' : `${v.visited ? 'Visited' : 'Saved'} · ${v.visited && !v.visited_at ? 'saved ' : ''}${activityDay(v.visited_at ?? v.created_at)}`}
                </p>
              </div>
              <button type="button" className="btn-outline btn-sm min-h-11 shrink-0" disabled={busy === v.id} onClick={() => void toggle(v)}
                aria-label={`${v.activity_hidden ? 'Show' : 'Hide'} ${v.name}`}>{v.activity_hidden ? 'Show' : 'Hide'}</button>
            </li>
          ))}</ul>}
        {venues && venues.length > shown && <button type="button" className="btn-outline w-full" onClick={() => setShown((n) => n + STEP)}>Show more</button>}
      </DialogContent>
    </Dialog>
  );
}
