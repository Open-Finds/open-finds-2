import { useEffect, useState } from 'react';
import { Loader2, Lock } from 'lucide-react';
import { checkActivitySharing, postponeActivityNotice, setActivitySharing, useActivitySharing } from '../lib/activitySharing';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/**
 * Shown once, to anyone with a friend: their saves are shared from now on, old ones too, unless they
 * keep them private. Nothing is shared before this has been seen. Closing it counts as seen (sharing
 * is on by default: founder, 15 Dec).
 */
export function ActivityNotice({ userId }: { userId: string }) {
  const { ask } = useActivitySharing();
  const [busy, setBusy] = useState<'share' | 'private' | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { void checkActivitySharing(userId); }, [userId]);

  const answer = async (sharing: boolean) => {
    setBusy(sharing ? 'share' : 'private'); setFailed(false);
    try { await setActivitySharing(userId, sharing); } catch { setFailed(true); } finally { setBusy(null); }
  };
  return (
    <Dialog open={ask} onOpenChange={(open) => {
      if (open || busy) return;
      // Already failed once: let them get on. Nothing is shared, and it asks again next time.
      if (failed) postponeActivityNotice(); else void answer(true);
    }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Friends can now see your saves</DialogTitle>
          <DialogDescription>This includes places you saved or visited before today. Only people you accepted as friends can see them. Your notes and links stay private.</DialogDescription>
        </DialogHeader>
        {failed && <p role="alert" className="text-small text-destructive-text">That could not be saved. Nothing is shared yet. Try again.</p>}
        <button type="button" className="btn-primary w-full" disabled={!!busy} onClick={() => void answer(true)}>
          {busy === 'share' && <Loader2 size={16} className="animate-spin" aria-hidden />}Share with friends
        </button>
        <button type="button" className="btn-outline w-full" disabled={!!busy} onClick={() => void answer(false)}>
          {busy === 'private' ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Lock size={16} aria-hidden />}Keep mine private
        </button>
        <p className="text-small text-muted-foreground">You can change this any time in Discover, under Friends.</p>
      </DialogContent>
    </Dialog>
  );
}
