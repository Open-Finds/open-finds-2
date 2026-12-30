import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Reorder, useDragControls } from 'framer-motion';
import { Check, Folder, GripVertical, LogOut, Pencil, Plus, Search, Trash2, UserPlus, Users, X } from 'lucide-react';
import type { Collection } from '../lib/supabase';
import { COLLECTION_SORTS, COLLECTION_SORT_LABELS, type CollectionSort } from '../lib/venueSort';
import { SegmentedControl } from './ui/segmented-control';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { ConfirmDialog } from './ConfirmDialog';
import { Faces } from './Face';
import { MoreMenu, MoreWindow, type MoreAction } from './MoreMenu';
import { useHold } from '../lib/useHold';
import { cn } from '../lib/utils';

/** Small round faces for the people in a shared collection. */
function With({ people }: { people: Member[] }) {
  const all = people.map((p) => ({ id: p.user_id, name: p.display_name || p.username || 'Friend' }));
  return <span className="flex min-w-0 items-center gap-1.5 text-small text-muted-foreground"><Faces people={all} size={24} /><span className="truncate">with {all.map((p) => p.name).join(', ')}</span></span>;
}

type Member = { user_id: string; display_name: string | null; username: string | null };

/**
 * Every collection: sort (A–Z, Newest, Most saved, Custom), drag to reorder in Custom, a photo for each,
 * friends' faces on shared ones. Its "…", or holding it, has the rest: add friends, rename in place or delete your own; leave a friend's.
 */
export function AllCollectionsDialog({
  open, onOpenChange, collections, counts, covers, members, myId, active, sort, onSort,
  onSelect, onNew, onShare, onRename, onDelete, onLeave, onReorder,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Already in the chosen sort. */
  collections: Collection[];
  counts: Record<string, number>;
  covers: Record<string, string>;
  /** Other people in each collection (not you), once loaded. */
  members: Record<string, Member[]>;
  myId: string | null;
  active: string | null;
  sort: CollectionSort;
  onSort: (sort: CollectionSort) => void;
  onSelect: (id: string) => void;
  onNew: () => void;
  onShare: (c: Collection) => void;
  onRename: (id: string, name: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onLeave: (id: string) => Promise<void>;
  /** Custom order changed: the full list of ids, first is top. */
  onReorder: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'delete' | 'leave'; c: Collection } | null>(null);
  const [held, setHeld] = useState<Collection | null>(null);
  const [order, setOrder] = useState<string[]>([]);
  useEffect(() => { if (open) { setQuery(''); setRenaming(null); } }, [open]);
  const ids = collections.map((c) => c.id).join(',');
  useEffect(() => setOrder(collections.map((c) => c.id)), [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  const byId = new Map(collections.map((c) => [c.id, c]));
  const q = query.trim().toLowerCase();
  const dragging = sort === 'custom' && !q;
  const list = (dragging ? order.map((id) => byId.get(id)).filter((c): c is Collection => !!c) : collections)
    .filter((c) => !q || c.name.toLowerCase().includes(q));

  const saveName = async () => {
    if (!renaming) return;
    const name = renaming.name.trim();
    const current = byId.get(renaming.id)?.name;
    if (name && name !== current) await onRename(renaming.id, name);
    setRenaming(null);
  };
  const move = (id: string, by: number) => {
    const i = order.indexOf(id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= order.length) return;
    const next = [...order];
    [next[i], next[j]] = [next[j], next[i]];
    setOrder(next);
    onReorder(next);
  };

  const actions = (c: Collection): MoreAction[] => c.user_id === myId ? [
    { label: 'Add friends', icon: UserPlus, onChoose: () => onShare(c) },
    { label: 'Rename', icon: Pencil, onChoose: () => setRenaming({ id: c.id, name: c.name }) },
    { label: 'Delete collection', icon: Trash2, danger: true, onChoose: () => setConfirm({ kind: 'delete', c }) },
  ] : [{ label: 'Leave collection', icon: LogOut, danger: true, onChoose: () => setConfirm({ kind: 'leave', c }) }];

  const row = (c: Collection) => {
    const mine = c.user_id === myId;
    const on = active === c.id;
    const people = members[c.id] ?? [];
    const editing = renaming?.id === c.id;
    const cover = covers[c.id];
    const body = (
      <>
        {dragging && (
          <ReorderGrip label={`Move ${c.name}`} onUp={() => move(c.id, -1)} onDown={() => move(c.id, 1)} />
        )}
        <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-accent-highlight/10" aria-hidden>
          {cover ? <img src={cover} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" />
            : mine ? <Folder size={16} className="text-accent-highlight" /> : <Users size={16} className="text-accent-highlight" />}
        </span>
        {editing ? (
          <>
            <label htmlFor={`rename-${c.id}`} className="sr-only">Collection name</label>
            <input id={`rename-${c.id}`} autoFocus value={renaming.name} onChange={(e) => setRenaming({ id: c.id, name: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void saveName(); } }}
              className="h-10 min-w-0 flex-1 rounded-md border border-ring bg-card px-2 text-foreground focus:outline-none dark:bg-background" />
            <button type="button" aria-label="Save name" onClick={() => void saveName()} className="flex size-11 shrink-0 items-center justify-center rounded-full text-success hover:bg-muted"><Check size={18} aria-hidden /></button>
            <button type="button" aria-label="Cancel rename" onClick={() => setRenaming(null)} className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={18} aria-hidden /></button>
          </>
        ) : (
          <>
            <HoldButton on={on} onOpen={() => { onSelect(c.id); onOpenChange(false); }} onHold={() => setHeld(c)}
              className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-md px-1 text-left hover:bg-muted">
              <span className={cn('flex min-w-0 items-center gap-1.5 text-body text-foreground', on && 'font-medium')}>
                <span className="line-clamp-2 [overflow-wrap:anywhere]">{c.name}</span>
                <span className="shrink-0 text-small tabular-nums text-muted-foreground">{counts[c.id] ?? 0}</span>
                {on && <Check size={14} className="shrink-0 text-accent-highlight" aria-label="Open now" />}
              </span>
              {!mine ? <span className="line-clamp-2 text-small text-muted-foreground">Shared with you{people.length ? ` · with ${people.map((p) => p.display_name || p.username || 'Friend').join(', ')}` : ''}</span>
                : people.length > 0 && <With people={people} />}
            </HoldButton>
            <MoreMenu label={`More for ${c.name}`} title={c.name} actions={actions(c)} className="-mr-3" />
          </>
        )}
      </>
    );
    return dragging ? (
      <DraggableRow key={c.id} id={c.id} onDrop={() => onReorder(orderRef.current)}>{body}</DraggableRow>
    ) : (
      <li key={c.id} className="flex min-w-0 items-center gap-1.5 py-1.5">{body}</li>
    );
  };

  // The latest order, for saving once a drag is let go.
  const orderRef = useRef(order);
  orderRef.current = order;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        {/* Escape while renaming cancels the rename, not the whole window. */}
        <DialogContent onEscapeKeyDown={(e) => { if (renaming) { e.preventDefault(); setRenaming(null); } }}>
          <DialogHeader>
            <DialogTitle>Collections</DialogTitle>
            <DialogDescription className="sr-only">Sort, open, share, rename, delete, or make a new collection.</DialogDescription>
          </DialogHeader>
          <SegmentedControl ariaLabel="Sort collections" value={sort} onChange={onSort} className="w-full grid-cols-4"
            options={COLLECTION_SORTS.map((s) => ({ value: s, label: COLLECTION_SORT_LABELS[s] }))} />
          {collections.length > 5 && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} aria-hidden />
              <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Find a collection" placeholder="Find a collection"
                className="h-11 w-full rounded-md border border-input bg-card pl-9 pr-3 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none dark:bg-background" />
            </div>
          )}
          {collections.length === 0 ? (
            <p className="text-small text-muted-foreground">No collections yet. Make one to group venues, such as date nights or a trip.</p>
          ) : list.length === 0 ? (
            <p className="text-small text-muted-foreground">No collection called “{query.trim()}”.</p>
          ) : dragging ? (
            <Reorder.Group as="ul" axis="y" values={order} onReorder={setOrder} aria-label="All collections" className="divide-y divide-border">
              {list.map(row)}
            </Reorder.Group>
          ) : (
            <ul aria-label="All collections" className="divide-y divide-border">{list.map(row)}</ul>
          )}
          <button type="button" className="btn-add min-h-11 w-full" onClick={onNew}>
            <Plus size={16} aria-hidden />New collection
          </button>
        </DialogContent>
      </Dialog>
      {held && <MoreWindow title={held.name} actions={actions(held)} onClose={() => setHeld(null)} />}
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => { if (!o) setConfirm(null); }}
        title={confirm ? (confirm.kind === 'delete' ? `Delete “${confirm.c.name}”?` : `Leave “${confirm.c.name}”?`) : ''}
        body={confirm?.kind === 'delete'
          ? `${(counts[confirm.c.id] ?? 0) === 0 ? "It's empty." : `The ${counts[confirm.c.id]} venue${counts[confirm.c.id] === 1 ? '' : 's'} in it stay in your saved venues.`} Anyone you shared it with loses access. This can't be undone.`
          : "You'll stop seeing this collection. Your own saved venues stay saved. The owner can add you again."}
        confirm={confirm?.kind === 'delete' ? 'Delete collection' : 'Leave collection'}
        onConfirm={async () => { if (!confirm) return; if (confirm.kind === 'delete') await onDelete(confirm.c.id); else await onLeave(confirm.c.id); }}
      />
    </>
  );
}

/** Tap to open the collection; hold for the same options as its "…". */
function HoldButton({ on, onOpen, onHold, className, children }: { on: boolean; onOpen: () => void; onHold: () => void; className: string; children: ReactNode }) {
  return <button type="button" aria-pressed={on} {...useHold(onOpen, onHold)} className={cn('select-none [-webkit-touch-callout:none]', className)}>{children}</button>;
}

/** A row that drags by its handle only, so the list still scrolls with a finger elsewhere. */
function DraggableRow({ id, onDrop, children }: { id: string; onDrop: () => void; children: ReactNode }) {
  const controls = useDragControls();
  return (
    <Reorder.Item as="li" value={id} dragListener={false} dragControls={controls} onDragEnd={onDrop}
      className="relative flex min-w-0 items-center gap-1.5 bg-popover py-1.5">
      <GripContext.Provider value={controls}>{children}</GripContext.Provider>
    </Reorder.Item>
  );
}

const GripContext = createContext<ReturnType<typeof useDragControls> | null>(null);

/** The drag handle. With a keyboard, the arrow keys move the row up and down. */
function ReorderGrip({ label, onUp, onDown }: { label: string; onUp: () => void; onDown: () => void }) {
  const controls = useContext(GripContext);
  return (
    <button type="button" aria-label={`${label}. Use the arrow keys to move it.`}
      onPointerDown={(e) => { e.preventDefault(); controls?.start(e); }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp') { e.preventDefault(); onUp(); }
        if (e.key === 'ArrowDown') { e.preventDefault(); onDown(); }
      }}
      className="-ml-3 -mr-1.5 flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted active:cursor-grabbing">
      <GripVertical size={18} aria-hidden />
    </button>
  );
}
