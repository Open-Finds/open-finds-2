import { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { cn } from '../lib/utils';
import { addVenueToCollection, createCollection, fetchCollections, fetchVenueCollectionIds, removeVenueFromCollection, type Collection } from '../lib/supabase';

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Ticks the collections a saved venue is in. One box searches them, or creates a new one. */
export function AddToCollection({ venueId, size, className }: { venueId: string; size?: 'sm'; className?: string }) {
  const [open, setOpen] = useState(false);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState('');
  /** Until the list is in, we cannot tell whether a name is already taken, so nothing can be created. */
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const openList = async () => {
    setOpen(true); setError(''); setLoaded(false);
    try {
      const [all, mine] = await Promise.all([fetchCollections(), fetchVenueCollectionIds(venueId)]);
      setCollections(all); setTicked(new Set(mine)); setLoaded(true);
    } catch { setError('Could not load your collections. Tap Done, then try again.'); }
  };
  const tick = (id: string, on: boolean) => setTicked(current => {
    const next = new Set(current);
    if (on) next.add(id); else next.delete(id);
    return next;
  });
  const toggle = async (collection: Collection) => {
    const on = !ticked.has(collection.id);
    setBusy(true); setError('');
    try {
      await (on ? addVenueToCollection : removeVenueFromCollection)(collection.id, venueId);
      tick(collection.id, on); setQuery('');
    } catch { setError(on ? 'Could not add it. Try again.' : 'Could not remove it. Try again.'); }
    finally { setBusy(false); }
  };

  const name = query.trim();
  const matches = collections.filter(collection => collection.name.toLowerCase().includes(name.toLowerCase()));
  const existing = collections.find(collection => sameName(collection.name, name));
  const canCreate = loaded && Boolean(name) && !existing;

  const createAndAdd = async () => {
    setBusy(true); setError('');
    try {
      const created = await createCollection(name);
      // Listed straight away, so a failed add is retried by ticking it, not by making a second one.
      setCollections(current => [created, ...current]); setQuery('');
      await addVenueToCollection(created.id, venueId);
      tick(created.id, true);
    } catch { setError('Could not create or add it. Try again.'); }
    finally { setBusy(false); }
  };
  /** The keyboard's Enter: tick the collection with that name, or create it. */
  const enter = () => {
    if (busy || !loaded) return;
    if (existing) { if (ticked.has(existing.id)) setQuery(''); else void toggle(existing); }
    else if (canCreate) void createAndAdd();
  };

  const close = () => { setOpen(false); setQuery(''); };

  if (!open) {
    const names = collections.filter(collection => ticked.has(collection.id)).map(collection => collection.name);
    return <Button variant="outline" size={size} className={cn('min-w-0', className)} onClick={() => void openList()}>
      <span className="truncate">{names.length > 1 ? `In ${names.length} collections` : names.length ? `In ${names[0]}` : 'Add to collection'}</span>
    </Button>;
  }
  return (
    <div className="col-span-full grid w-full min-w-0 grid-cols-1 gap-2 rounded-lg border border-border bg-card p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <label className="min-w-0 text-sm font-semibold" htmlFor={`collection-search-${venueId}`}>Add to which collections?</label>
        <Button variant="ghost" size="icon" className="shrink-0" aria-label="Close collections" onClick={close}><X aria-hidden="true" /></Button>
      </div>
      <Input id={`collection-search-${venueId}`} placeholder="Search or create a collection" maxLength={60} enterKeyHint="done" autoComplete="off"
        value={query} onChange={event => setQuery(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); enter(); } }} />
      {!loaded && !error && <p role="status" className="text-sm text-muted-foreground">Loading your collections…</p>}
      {matches.length > 0 && <div role="group" aria-label="Your collections" className="scrollbar-visible grid max-h-[252px] grid-cols-1 gap-2 overflow-y-auto pr-2">
        {matches.map(collection => {
          const on = ticked.has(collection.id);
          return <Button key={collection.id} variant="outline" aria-pressed={on} disabled={busy}
            className={cn('w-full min-w-0 justify-between', on && 'border-primary bg-card ring-2 ring-inset ring-primary')} onClick={() => void toggle(collection)}>
            <span className="truncate">{collection.name}</span>
            {on && <Check aria-hidden="true" className="shrink-0 text-primary-text" />}
          </Button>;
        })}
      </div>}
      {canCreate && <Button variant="outline" className="min-w-0" disabled={busy} onClick={() => void createAndAdd()}>
        <Plus aria-hidden="true" className="shrink-0" /><span className="truncate">Create “{name}”</span>
      </Button>}
      {error && <p role="alert" className="text-sm text-destructive-text">{error}</p>}
      <Button variant="ghost" size="sm" onClick={close}>Done</Button>
    </div>
  );
}
