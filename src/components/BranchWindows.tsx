import { ChevronRight } from 'lucide-react';
import type { SavedVenue } from '../lib/supabase';
import type { BranchGroup } from '../lib/venueBranches';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { VenueThumb } from './VenueThumb';

const savedOn = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** "McDonald's · 3 branches": the saved branches, each opening its own page (founder, 21 Dec 2026). */
export function BranchGroupWindow({ group, distanceOf, onOpen, onSplit, onClose }: {
  group: BranchGroup<SavedVenue> | null;
  distanceOf: (v: SavedVenue) => string | null;
  onOpen: (v: SavedVenue) => void;
  /** "Not the same chain": the branches show as separate venues again. */
  onSplit: (key: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!group} onOpenChange={(open) => { if (!open) onClose(); }}>
      {group && <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="look-heading">{group.name}</DialogTitle>
          <DialogDescription>Your {group.venues.length} saved branches. Tap one to open it.</DialogDescription>
        </DialogHeader>
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
          {group.venues.map((v) => {
            const distance = distanceOf(v);
            return (
              <li key={v.id}>
                <button type="button" onClick={() => onOpen(v)} className="flex w-full min-w-0 items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted">
                  <VenueThumb venueId={v.id} type={v.type} photoUrl={v.photo_url} checked={!!v.photo_checked_at} canFetch className="size-12 rounded-md" />
                  <span className="min-w-0 flex-1">
                    <span className="look-heading block truncate text-body font-medium text-foreground">{v.name}</span>
                    <span className="block truncate text-small text-muted-foreground">{v.address}</span>
                  </span>
                  {distance && <span className="shrink-0 text-small font-medium tabular-nums text-foreground">{distance}</span>}
                  <ChevronRight size={18} className="shrink-0 text-muted-foreground" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
        <button type="button" className="btn-ghost w-full text-info" onClick={() => onSplit(group.key)}>Not the same chain? Show them separately</button>
      </DialogContent>}
    </Dialog>
  );
}

/**
 * "Possible duplicates": saves that look like one place saved twice. Delete a copy (the usual "Remove venue?" window
 * asks first) or keep both.
 */
export function DuplicatesWindow({ open, pairs, onRemove, onKeep, onOpen, onClose }: {
  open: boolean;
  pairs: [SavedVenue, SavedVenue][];
  onRemove: (v: SavedVenue) => void;
  onKeep: (a: SavedVenue, b: SavedVenue) => void;
  onOpen: (v: SavedVenue) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Possible duplicates</DialogTitle>
          <DialogDescription>
            {pairs.length ? 'These look like the same place saved twice. Delete the copy you don’t need, or keep both.' : 'No duplicates left. Nice and tidy.'}
          </DialogDescription>
        </DialogHeader>
        {pairs.length > 0 && <ul className="max-h-[60vh] space-y-3 overflow-y-auto">
          {pairs.map(([a, b]) => (
            <li key={`${a.id}:${b.id}`} className="rounded-lg border border-border bg-card p-3">
              <div className="grid gap-2">
                {[a, b].map((v) => (
                  <div key={v.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                    <button type="button" onClick={() => onOpen(v)} className="min-w-0 text-left">
                      <span className="look-heading block truncate text-body font-medium text-foreground">{v.name}</span>
                      <span className="block truncate text-small text-muted-foreground">{v.address}</span>
                      <span className="block text-xs tabular-nums text-muted-foreground">
                        Saved {savedOn(v.created_at)}{v.venue_id ? ' · checked on Google' : ''}{v.rating ? ` · rated ${v.rating}★` : ''}{v.visited ? ' · visited' : ''}
                      </span>
                    </button>
                    <button type="button" className="btn-outline btn-sm shrink-0 text-destructive-text" onClick={() => onRemove(v)}>Delete this copy</button>
                  </div>
                ))}
              </div>
              <button type="button" className="btn-ghost btn-sm mt-2 w-full text-info" onClick={() => onKeep(a, b)}>Keep both, they’re different</button>
            </li>
          ))}
        </ul>}
      </DialogContent>
    </Dialog>
  );
}
