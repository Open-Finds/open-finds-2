import { useEffect, useState } from 'react';
import { Check, ChevronRight, Folder, Grid3x3, LayoutGrid, LayoutList, MoreHorizontal, Plus, RectangleVertical, SlidersHorizontal, Trash2, Users } from 'lucide-react';
import type { Collection, SavedVenue } from '../lib/supabase';
import { CATEGORIES, CATEGORY_LABELS, categoryOf, type Category } from '../lib/taxonomy';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { DIETARY_ICONS } from '../lib/dietaryIcons';
import { DIETARY_OPTIONS } from '../lib/tour';
import { SORTS, SORT_LABELS, VIEWS, VIEW_LABELS, type VenueSort, type VenueView } from '../lib/venueSort';
import { AppSelect } from './ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { VenueThumb } from './VenueThumb';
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

/* ── Collections as tabs ── */

export function CollectionTabs({ collections, counts, total, myId, active, onSelect, onNew, onOptions, className }: {
  className?: string;
  collections: Collection[];
  counts: Record<string, number>;
  total: number;
  myId: string | null;
  active: string | null;
  onSelect: (id: string | null) => void;
  onNew: () => void;
  onOptions: (c: Collection) => void;
}) {
  const tab = (on: boolean) => cn('inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-small transition-colors',
    on ? 'border-primary bg-primary-soft text-primary-text' : 'border-border bg-card text-foreground hover:bg-muted');
  return (
    <div className={cn('-mx-1 flex gap-2 overflow-x-auto px-1 pb-1', className)} role="group" aria-label="Collections">
      <button type="button" aria-pressed={active === null} className={tab(active === null)} onClick={() => onSelect(null)}>
        All <span className="tabular-nums text-muted-foreground">{total}</span>
      </button>
      {collections.map((c) => {
        const on = active === c.id;
        const mine = c.user_id === myId;
        return (
          <div key={c.id} className={cn(tab(on), 'pr-1', !(on && mine) && 'pr-4')}>
            <button type="button" aria-pressed={on} className="inline-flex items-center gap-1.5" onClick={() => onSelect(on ? null : c.id)}>
              {mine ? <Folder size={14} className="text-info" aria-hidden /> : <Users size={14} className="text-info" aria-label="Shared with you" />}
              {c.name}
              <span className="tabular-nums text-muted-foreground">{counts[c.id] ?? 0}</span>
            </button>
            {on && mine && (
              <button type="button" aria-label={`${c.name} options`} onClick={() => onOptions(c)}
                className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted">
                <MoreHorizontal size={16} aria-hidden />
              </button>
            )}
          </div>
        );
      })}
      <button type="button" onClick={onNew} aria-label="New collection" className={cn(tab(false), 'px-3 text-info')}>
        <Plus size={16} aria-hidden />New
      </button>
    </div>
  );
}

/** New collection, or rename/delete one (owner only): a window, like every pop-up. */
export function CollectionDialog({ open, onOpenChange, editing, onCreate, onRename, onDelete }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Set to rename/delete it; null for a new one. */
  editing: Collection | null;
  onCreate: (name: string) => Promise<void>;
  onRename: (id: string, name: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => { if (open) { setName(editing?.name ?? ''); setConfirmDelete(false); } }, [open, editing]);
  const submit = async () => {
    const n = name.trim();
    if (!n) return;
    setBusy(true);
    try {
      if (editing) await onRename(editing.id, n); else await onCreate(n);
      onOpenChange(false);
    } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit collection' : 'New collection'}</DialogTitle>
          <DialogDescription className="sr-only">{editing ? 'Rename or delete this collection.' : 'Name your new collection.'}</DialogDescription>
        </DialogHeader>
        <div>
          <label htmlFor="collection-name" className="mb-1.5 block text-label text-foreground">Name</label>
          <input id="collection-name" type="text" value={name} onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void submit(); } }}
            placeholder="Bali dinners"
            className="w-full rounded-md border border-input bg-card px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none dark:bg-background" />
        </div>
        <button type="button" className="btn-primary w-full" disabled={busy || !name.trim()} onClick={() => void submit()}>
          <Check size={16} aria-hidden />{editing ? 'Save name' : 'Create collection'}
        </button>
        {editing && (
          <button type="button" className={cn('w-full', confirmDelete ? 'btn-destructive' : 'btn-ghost text-destructive-text')} disabled={busy}
            onClick={async () => {
              if (!confirmDelete) { setConfirmDelete(true); return; }
              setBusy(true);
              try { await onDelete(editing.id); onOpenChange(false); } finally { setBusy(false); }
            }}>
            <Trash2 size={16} aria-hidden />{confirmDelete ? 'Tap again to delete. Venues stay saved.' : 'Delete collection'}
          </button>
        )}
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

type TileProps = { venue: SavedVenue; distance: string | null; onOpen: () => void; readOnly?: boolean };

export function VenueRow({ venue, distance, onOpen, readOnly }: TileProps) {
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full min-w-0 items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted">
        <VenueThumb venueId={venue.id} type={venue.type} photoUrl={venue.photo_url} checked={!!venue.photo_checked_at} canFetch={!readOnly}
          className="size-12 rounded-md" fallback={<CategoryFallback venue={venue} size={20} />} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body font-medium text-foreground">{venue.name}</span>
          <span className="block truncate text-small text-muted-foreground">{shortPlace(venue.address)}</span>
        </span>
        {distance && <span className="shrink-0 text-small font-medium tabular-nums text-foreground">{distance}</span>}
        <ChevronRight size={18} className="shrink-0 text-muted-foreground" aria-hidden />
      </button>
    </li>
  );
}

export function VenueTile({ venue, distance, onOpen, readOnly }: TileProps) {
  return (
    <button type="button" onClick={onOpen} className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-card text-left transition-colors hover:border-input">
      <VenueThumb venueId={venue.id} type={venue.type} photoUrl={venue.photo_url} checked={!!venue.photo_checked_at} canFetch={!readOnly}
        className="aspect-[4/3] h-auto w-full rounded-none" fallback={<CategoryFallback venue={venue} size={32} />} />
      <span className="min-w-0 p-2.5">
        <span className="block truncate text-small font-medium text-foreground">{venue.name}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {distance ? <span className="tabular-nums">{distance}</span> : shortPlace(venue.address)}
        </span>
      </span>
    </button>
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
