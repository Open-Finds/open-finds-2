import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { deleteSavedVenue } from '../lib/supabase';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/**
 * A window that asks before something can't be undone: removing a venue, deleting or leaving a
 * collection. The same window everywhere, no "tap twice" (founder, 14 Dec).
 */
export function ConfirmDialog({ open, onOpenChange, title, body, confirm, keep = 'Cancel', onConfirm }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body: string;
  confirm: string;
  /** The way out, where "Cancel" could be read as the thing itself ("Keep event"). */
  keep?: string;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => { if (open) setFailed(false); }, [open]);
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{body}</DialogDescription>
        </DialogHeader>
        {failed && <p role="alert" className="text-small text-destructive-text">That didn't work. Check your connection and try again.</p>}
        <button type="button" className="btn-destructive w-full" disabled={busy}
          onClick={async () => {
            setBusy(true);
            setFailed(false);
            try { await onConfirm(); onOpenChange(false); } catch { setFailed(true); } finally { setBusy(false); }
          }}>
          {busy && <Loader2 size={16} className="animate-spin" aria-hidden />}{confirm}
        </button>
        <button type="button" className="btn-ghost w-full" disabled={busy} onClick={() => onOpenChange(false)}>{keep}</button>
      </DialogContent>
    </Dialog>
  );
}

/** Removing a saved venue, wherever it's done from. */
export function RemoveVenueDialog({ venue, onOpenChange, onRemoved }: {
  /** The venue to ask about; null keeps the window shut. */
  venue: { id: string; name: string } | null;
  onOpenChange: (open: boolean) => void;
  onRemoved: (id: string) => void;
}) {
  return (
    <ConfirmDialog
      open={!!venue}
      onOpenChange={onOpenChange}
      title={venue ? `Remove “${venue.name}”?` : ''}
      body="It comes out of your saved venues and every collection it's in. This can't be undone."
      confirm="Remove venue"
      onConfirm={async () => {
        if (!venue) return;
        await deleteSavedVenue(venue.id);
        onRemoved(venue.id);
      }}
    />
  );
}
