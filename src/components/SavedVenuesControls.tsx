import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Reorder, useDragControls } from 'framer-motion';
import { SegmentedControl } from './ui/segmented-control';
import { Check, ChevronRight, Folder, Folders, Grid3x3, GripVertical, LayoutGrid, LayoutList, ListChecks, Pencil, Plus, RectangleVertical, Search, SlidersHorizontal, Trash2, UserPlus, Users, X } from 'lucide-react';
import type { Collection, SavedVenue } from '../lib/supabase';
import { CATEGORIES, CATEGORY_LABELS, categoryOf, type Category } from '../lib/taxonomy';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { DIETARY_ICONS } from '../lib/dietaryIcons';
import { DIETARY_OPTIONS } from '../lib/dietary';
import { COLLECTION_SORTS, COLLECTION_SORT_LABELS, SORTS, SORT_LABELS, VIEWS, VIEW_LABELS, type CollectionSort, type VenueSort, type VenueView } from '../lib/venueSort';
import { AppSelect } from './ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { VenueThumb } from './VenueThumb';
import { ConfirmDialog } from './ConfirmDialog';
export { ConfirmDialog };
import { cn } from '../lib/utils';

/* ── Toolbar ── */

export function SortSelect({ value, onChange }: { value: VenueSort; onChange: (sort: VenueSort) => void }) {
  return (
    <AppSelect
      value={value}
      onChange={(v) => onChange(v as VenueSort)}
      options={SORTS.map((s) => ({ value: s, label: SORT_LABELS[s] }))}
      ariaLabel="Sort venues"
      className="h-11 w-auto min-w-[8.5rem] rounded-full px-4 text-small"
      contentClassName="min-w-[10rem]"
    />
  );
}

const VIEW_ICONS: Record<VenueView, typeof LayoutList> = { list: LayoutList, grid: LayoutGrid, large: RectangleVertical, photo: Grid3x3 };

export function ViewSwitch({ value, onChange }: { value: VenueView; onChange: (view: VenueView) => void }) {
  return (
    <div role="group" aria-label="View" className="flex shrink-0 rounded-md border border-border bg-card p-0.5">
      {VIEWS.map((v) => {
        const Icon = VIEW_ICONS[v];
        const on = v === value;
        return (
          <button key={v} type="button" aria-pressed={on} aria-label={`${VIEW_LABELS[v]} view`} title={VIEW_LABELS[v]} onClick={() => onChange(v)}
            className={cn('flex size-10 items-center justify-center rounded-sm transition-colors',
              on ? 'bg-primary-soft text-primary-text' : 'text-muted-foreground hover:bg-muted')}>
            <Icon size={18} aria-hidden />
          </button>
        );
      })}
    </div>
  );
}

/** Choose several venues for one plan. A picture, not the word: the word pushed the views off the row (founder, 17 Dec). */
export function SelectButton({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button type="button" data-tip="select" aria-pressed={on} aria-label="Select venues" title="Select venues" onClick={onClick}
      className={cn('flex size-12 shrink-0 items-center justify-center rounded-md border transition-colors',
        on ? 'border-ai bg-ai-soft text-ai-soft-foreground' : 'border-input bg-card text-foreground hover:bg-muted')}>
      <ListChecks size={18} aria-hidden />
    </button>
  );
}

export function FilterButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={count ? `Filters, ${count} on` : 'Filters'}
      className={cn('relative flex size-12 shrink-0 items-center justify-center rounded-md border bg-card transition-colors hover:bg-muted',
        count ? 'border-info text-info' : 'border-input text-foreground')}>
      <SlidersHorizontal size={18} aria-hidden />
      {count > 0 && <span className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-info text-xs tabular-nums text-info-foreground">{count}</span>}
    </button>
  );
}

/* ── Filter window: type and dietary, with the same blue outline icons ── */

const chip = (on: boolean) => cn('inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-small transition-colors',
  on ? 'border-info bg-info-soft text-foreground' : 'border-border bg-card text-foreground hover:bg-muted');

export function VenueFilterDialog({ open, onOpenChange, category, onCategory, dietary, onDietary, availableDietary, resultCount }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category: Category | 'all';
  onCategory: (c: Category | 'all') => void;
  dietary: string[];
  onDietary: (keys: string[]) => void;
  /** Needs some venue is tagged with; chosen ones stay listed even if none match now. */
  availableDietary: string[];
  resultCount: number;
}) {
  const shown = DIETARY_OPTIONS.filter((o) => availableDietary.includes(o.key) || dietary.includes(o.key));
  const toggleDietary = (key: string) => onDietary(dietary.includes(key) ? dietary.filter((k) => k !== key) : [...dietary, key]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Filter venues</DialogTitle>
          <DialogDescription className="sr-only">Choose a type and dietary needs.</DialogDescription>
        </DialogHeader>
        <section>
          <h3 className="mb-2 text-label text-muted-foreground">Type</h3>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Type">
            {CATEGORIES.map((c) => {
              const Icon = CATEGORY_ICONS[c];
              const on = category === c;
              return (
                <button key={c} type="button" aria-pressed={on} className={chip(on)} onClick={() => onCategory(on ? 'all' : c)}>
                  <Icon size={16} className="text-info" aria-hidden />{CATEGORY_LABELS[c]}
                </button>
              );
            })}
          </div>
        </section>
        <section>
          <h3 className="mb-2 text-label text-muted-foreground">Dietary</h3>
          {shown.length === 0 ? (
            <p className="text-small text-muted-foreground">None of your venues have dietary tags yet. Add tags such as vegan or halal when you edit a venue.</p>
          ) : (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Dietary">
              {shown.map((o) => {
                const Icon = DIETARY_ICONS[o.key];
                const on = dietary.includes(o.key);
                return (
                  <button key={o.key} type="button" aria-pressed={on} className={chip(on)} onClick={() => toggleDietary(o.key)}>
                    {Icon && <Icon size={16} className="text-info" aria-hidden />}{o.label}
                  </button>
                );
              })}
            </div>
          )}
          {shown.length > 0 && <p className="mt-2 text-small text-muted-foreground">Only tags used on your venues show here.</p>}
        </section>
        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <button type="button" className="btn-ghost btn-sm text-info" onClick={() => { onCategory('all'); onDietary([]); }}>Clear all</button>
          <button type="button" className="btn-primary" onClick={() => onOpenChange(false)}>
            Show {resultCount} venue{resultCount === 1 ? '' : 's'}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ── Collections: one line on the page, the rest in a window (founder, 14 Dec), all purple ── */

const pill = (on: boolean) => cn('inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-small transition-colors',
  on ? 'border-accent-highlight bg-accent-highlight/15 font-medium text-accent-highlight'
    : 'border-accent-highlight/40 bg-card text-accent-highlight hover:bg-accent-highlight/10');

/**
 * All, then as many collections as fit on one line, then the All button, which never moves to a second line.
 * Pills that would wrap are hidden (and out of the tab order), so nothing scrolls sideways.
 */
export function CollectionTabs({ collections, allCount, counts, total, active, onSelect, onShowAll, className }: {
  className?: string;
  /** In page order: the chosen one first, then most recently added to. */
  collections: Collection[];
  allCount: number;
  counts: Record<string, number>;
  total: number;
  active: string | null;
  onSelect: (id: string | null) => void;
  onShowAll: () => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const ids = collections.map((c) => c.id).join(',');
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const measure = () => {
      const items = Array.from(el.querySelectorAll<HTMLElement>('[data-pill]'));
      const top = items[0]?.offsetTop ?? 0;
      const next = new Set(items.filter((i) => i.offsetTop > top).map((i) => i.dataset.pill!));
      setHidden((prev) => (prev.size === next.size && [...next].every((id) => prev.has(id)) ? prev : next));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ids, total]);
  return (
    <div className={cn('flex items-start gap-2', className)}>
      <div ref={row} role="group" aria-label="Collections" className="flex h-11 min-w-0 flex-1 flex-wrap gap-2 overflow-hidden">
        <button type="button" data-pill="all" aria-pressed={active === null} className={pill(active === null)} onClick={() => onSelect(null)}>
          All <span className="tabular-nums text-accent-highlight/70">{total}</span>
        </button>
        {collections.map((c) => {
          const on = active === c.id;
          const off = hidden.has(c.id);
          return (
            <button key={c.id} type="button" data-pill={c.id} aria-pressed={on} aria-hidden={off || undefined} tabIndex={off ? -1 : undefined}
              className={cn(pill(on), 'max-w-[12rem]', off && 'invisible')} onClick={() => onSelect(on ? null : c.id)}>
              <span className="truncate">{c.name}</span> <span className="tabular-nums text-accent-highlight/70">{counts[c.id] ?? 0}</span>
            </button>
          );
        })}
      </div>
      <button type="button" data-tip="collections" onClick={onShowAll} aria-label={allCount ? `All collections, ${allCount}` : 'New collection'}
        className="btn-add min-h-11 shrink-0 rounded-full px-4 text-small">
        <Folders size={16} aria-hidden />{allCount ? <>All <span className="tabular-nums">{allCount}</span></> : 'New'}
      </button>
    </div>
  );
}

/** Small round faces for the people in a shared collection. */
function Faces({ people }: { people: { user_id: string; display_name: string | null; username: string | null }[] }) {
  const name = (p: typeof people[number]) => p.display_name || p.username || 'Friend';
  const shown = people.slice(0, 3);
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      <span className="flex shrink-0 pl-1.5" aria-hidden>
        {shown.map((p) => (
          <span key={p.user_id} className="-ml-1.5 flex size-5 items-center justify-center rounded-full border-2 border-popover bg-accent-highlight/20 text-[11px] font-medium text-accent-highlight">
            {name(p).charAt(0).toUpperCase()}
          </span>
        ))}
      </span>
      <span className="truncate">with {people.map(name).join(', ')}</span>
    </span>
  );
}

type Member = { user_id: string; display_name: string | null; username: string | null };

/**
 * Every collection: sort (A–Z, Newest, Most saved, Custom), drag to reorder in Custom, a photo for each,
 * friends' faces on shared ones; add a friend, rename in place, or delete your own; leave a friend's.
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
            <button type="button" aria-label="Save name" onClick={() => void saveName()} className="flex size-10 shrink-0 items-center justify-center rounded-full text-success hover:bg-muted"><Check size={18} aria-hidden /></button>
            <button type="button" aria-label="Cancel rename" onClick={() => setRenaming(null)} className="flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X size={18} aria-hidden /></button>
          </>
        ) : (
          <>
            <button type="button" aria-pressed={on} onClick={() => { onSelect(c.id); onOpenChange(false); }}
              className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-md px-1 text-left hover:bg-muted">
              <span className={cn('flex min-w-0 items-center gap-1.5 text-body text-foreground', on && 'font-medium')}>
                <span className="truncate">{c.name}</span>
                <span className="shrink-0 text-small tabular-nums text-muted-foreground">{counts[c.id] ?? 0}</span>
                {on && <Check size={14} className="shrink-0 text-accent-highlight" aria-label="Open now" />}
              </span>
              {!mine ? <span className="truncate text-xs text-muted-foreground">Shared with you{people.length ? ` · with ${people.map((p) => p.display_name || p.username || 'Friend').join(', ')}` : ''}</span>
                : people.length > 0 && <Faces people={people} />}
            </button>
            {mine ? (
              <span className="flex shrink-0 items-center">
                <button type="button" aria-label={`Add friends to ${c.name}`} onClick={() => onShare(c)} className="flex size-10 items-center justify-center rounded-full text-info hover:bg-muted"><UserPlus size={18} aria-hidden /></button>
                <button type="button" aria-label={`Rename ${c.name}`} onClick={() => setRenaming({ id: c.id, name: c.name })} className="flex size-10 items-center justify-center rounded-full text-info hover:bg-muted"><Pencil size={17} aria-hidden /></button>
                <button type="button" aria-label={`Delete ${c.name}`} onClick={() => setConfirm({ kind: 'delete', c })} className="flex size-10 items-center justify-center rounded-full text-destructive-text hover:bg-muted"><Trash2 size={17} aria-hidden /></button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirm({ kind: 'leave', c })} className="btn-outline btn-sm shrink-0">Leave</button>
            )}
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
          {dragging && collections.length > 1 && <p className="-mt-2 text-small text-muted-foreground">Drag the handles to put them in your own order.</p>}
          {collections.length === 0 ? (
            <p className="text-small text-muted-foreground">No collections yet. Make one to group venues, such as date nights or a trip.</p>
          ) : list.length === 0 ? (
            <p className="text-small text-muted-foreground">No collection called “{query.trim()}”.</p>
          ) : dragging ? (
            <Reorder.Group as="ul" axis="y" values={order} onReorder={setOrder} aria-label="All collections" className="-mx-1 divide-y divide-border">
              {list.map(row)}
            </Reorder.Group>
          ) : (
            <ul aria-label="All collections" className="-mx-1 divide-y divide-border">{list.map(row)}</ul>
          )}
          <button type="button" className="btn-add min-h-11 w-full" onClick={onNew}>
            <Plus size={16} aria-hidden />New collection
          </button>
        </DialogContent>
      </Dialog>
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
      className="flex h-11 w-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted active:cursor-grabbing">
      <GripVertical size={18} aria-hidden />
    </button>
  );
}

/** A new collection's name: a window, like every pop-up. Rename and delete live in the All collections window. */
export function CollectionDialog({ open, onOpenChange, onCreate }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setName(''); }, [open]);
  const submit = async () => {
    const n = name.trim();
    if (!n) return;
    setBusy(true);
    try {
      await onCreate(n);
      onOpenChange(false);
    } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New collection</DialogTitle>
          <DialogDescription className="sr-only">Name your new collection.</DialogDescription>
        </DialogHeader>
        <div>
          <label htmlFor="collection-name" className="mb-1.5 block text-label text-foreground">Name</label>
          <input id="collection-name" type="text" value={name} onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void submit(); } }}
            placeholder="Bali dinners"
            className="w-full rounded-md border border-input bg-card px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none dark:bg-background" />
        </div>
        <button type="button" className="btn-primary w-full" disabled={busy || !name.trim()} onClick={() => void submit()}>
          <Check size={16} aria-hidden />Create collection
        </button>
      </DialogContent>
    </Dialog>
  );
}

/* ── The compact views: list, grid and photo ── */

function CategoryFallback({ venue, size }: { venue: SavedVenue; size: number }) {
  const Icon = CATEGORY_ICONS[categoryOf(venue)];
  return <Icon size={size} className="text-info" aria-hidden />;
}

/** Suburb-ish: the address's second-last part ("12 King St, Newtown NSW 2042, Australia" → "Newtown NSW 2042"). */
function shortPlace(address: string): string {
  const parts = address.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 3) return parts[parts.length - 2];
  return parts[parts.length - 1] ?? address;
}

type TileProps = {
  venue: SavedVenue;
  distance: string | null;
  onOpen: () => void;
  readOnly?: boolean;
  /** Your own venues get a pencil and a bin (founder, 14 Dec); someone else's in a shared collection don't. */
  onEdit?: () => void;
  onRemove?: () => void;
};

/** Pencil (edit window) and bin (remove window), the same on every view that has room for them. */
function VenueActions({ venue, onEdit, onRemove, floating = false }: { venue: SavedVenue; onEdit?: () => void; onRemove?: () => void; floating?: boolean }) {
  if (!onEdit && !onRemove) return null;
  const btn = cn('flex size-10 items-center justify-center rounded-full transition-colors',
    floating ? 'border border-border bg-card/95 shadow-1' : 'hover:bg-muted');
  return (
    <span className={cn('flex shrink-0 items-center', floating ? 'absolute right-1.5 top-1.5 gap-1' : 'gap-0.5')}>
      {onEdit && <button type="button" aria-label={`Edit ${venue.name}`} onClick={onEdit} className={cn(btn, 'text-info')}><Pencil size={17} aria-hidden /></button>}
      {onRemove && <button type="button" aria-label={`Remove ${venue.name}`} onClick={onRemove} className={cn(btn, 'text-destructive-text')}><Trash2 size={17} aria-hidden /></button>}
    </span>
  );
}

export function VenueRow({ venue, distance, onOpen, readOnly, onEdit, onRemove }: TileProps) {
  const actions = !!(onEdit || onRemove);
  return (
    <li className="flex min-w-0 items-center pr-1.5">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted">
        <VenueThumb venueId={venue.id} type={venue.type} photoUrl={venue.photo_url} checked={!!venue.photo_checked_at} canFetch={!readOnly}
          className="size-12 rounded-md" fallback={<CategoryFallback venue={venue} size={20} />} />
        <span className="min-w-0 flex-1">
          <span className="look-heading block truncate text-body font-medium text-foreground">{venue.name}</span>
          <span className="block truncate text-small text-muted-foreground">{shortPlace(venue.address)}</span>
        </span>
        {distance && <span className="shrink-0 text-small font-medium tabular-nums text-foreground">{distance}</span>}
        {!actions && <ChevronRight size={18} className="shrink-0 text-muted-foreground" aria-hidden />}
      </button>
      <VenueActions venue={venue} onEdit={onEdit} onRemove={onRemove} />
    </li>
  );
}

/**
 * A venue to choose, in whichever view is open. The chosen ones are highlighted, with no tick (founder, 17 Dec);
 * the tick box itself is only for screen readers and keyboards.
 */
export function VenueSelectItem({ venue, distance, view, canFetch, selected, onToggle }: {
  venue: SavedVenue; distance: string | null; view: VenueView; canFetch: boolean; selected: boolean; onToggle: () => void;
}) {
  const thumb = (className: string, size: number) => <VenueThumb venueId={venue.id} type={venue.type} photoUrl={venue.photo_url} checked={!!venue.photo_checked_at}
    canFetch={canFetch && view !== 'list'} className={className} fallback={<CategoryFallback venue={venue} size={size} />} />;
  const name = <span className="look-heading block truncate text-body font-medium text-foreground">{venue.name}</span>;
  return (
    <li className="min-w-0">
      <label className={cn('relative block cursor-pointer overflow-hidden',
        view === 'photo' ? 'aspect-square rounded-sm bg-muted' : view === 'list' ? '' : 'rounded-lg border border-border bg-card')}>
        <input type="checkbox" checked={selected} onChange={onToggle} aria-label={venue.name} className="peer sr-only" />
        {view === 'photo' ? <>
          {thumb('size-full rounded-none', 24)}
          <span className="absolute inset-x-0 bottom-0 truncate bg-card/90 px-1 py-0.5 text-center text-xs text-foreground">{venue.name}</span>
        </> : view === 'list' ? <span className="flex min-w-0 items-center gap-3 px-3 py-2.5">
          {thumb('size-12 rounded-md', 20)}
          <span className="min-w-0 flex-1">{name}<span className="block truncate text-small text-muted-foreground">{shortPlace(venue.address)}</span></span>
          {distance && <span className="shrink-0 text-small font-medium tabular-nums text-foreground">{distance}</span>}
        </span> : <>
          {thumb('aspect-[4/3] h-auto w-full rounded-none', 32)}
          <span className="block min-w-0 p-2.5">{name}<span className="block truncate text-small tabular-nums text-muted-foreground">{distance ?? shortPlace(venue.address)}</span></span>
        </>}
        <span aria-hidden className={cn('pointer-events-none absolute inset-0 rounded-[inherit] border-[3px] transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-inset peer-focus-visible:ring-ring',
          selected ? 'border-ai bg-ai/20' : 'border-transparent')} />
      </label>
    </li>
  );
}

export function VenueTile({ venue, distance, onOpen, readOnly, onEdit, onRemove }: TileProps) {
  return (
    <div className="relative min-w-0">
      <button type="button" onClick={onOpen} className="flex w-full min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card text-left transition-colors hover:border-input">
        <VenueThumb venueId={venue.id} type={venue.type} photoUrl={venue.photo_url} checked={!!venue.photo_checked_at} canFetch={!readOnly}
          className="aspect-[4/3] h-auto w-full rounded-none" fallback={<CategoryFallback venue={venue} size={32} />} />
        <span className="min-w-0 p-2.5">
          <span className="look-heading block truncate text-small font-medium text-foreground">{venue.name}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {distance ? <span className="tabular-nums">{distance}</span> : shortPlace(venue.address)}
          </span>
        </span>
      </button>
      <VenueActions venue={venue} onEdit={onEdit} onRemove={onRemove} floating />
    </div>
  );
}

export function VenuePhoto({ venue, distance, onOpen, readOnly }: TileProps) {
  return (
    <button type="button" onClick={onOpen} aria-label={distance ? `${venue.name}, ${distance}` : venue.name}
      className="relative block aspect-square min-w-0 overflow-hidden rounded-sm bg-muted">
      <VenueThumb venueId={venue.id} type={venue.type} photoUrl={venue.photo_url} checked={!!venue.photo_checked_at} canFetch={!readOnly}
        className="size-full rounded-none"
        fallback={<span className="flex flex-col items-center gap-1 px-1 text-center">
          <CategoryFallback venue={venue} size={24} />
          <span className="line-clamp-2 text-xs text-muted-foreground">{venue.name}</span>
        </span>} />
    </button>
  );
}
