import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronRight, Folders, Grid3x3, LayoutGrid, LayoutList, Leaf, ListChecks, RectangleVertical, SlidersHorizontal } from 'lucide-react';
import type { Collection, SavedVenue } from '../lib/supabase';
import { categoryOf, type Category } from '../lib/taxonomy';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { DIETARY_OPTIONS } from '../lib/dietary';
import { SORTS, SORT_LABELS, VIEWS, VIEW_LABELS, type VenueSort, type VenueView } from '../lib/venueSort';
import { AppSelect } from './ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { VenueThumb } from './VenueThumb';
import { VenueMenu, VenuePhotoCard } from './VenuePhotoCard';
import { kindAndPlace } from '../lib/discoverPlaces';
import { ConfirmDialog } from './ConfirmDialog';
import { FilterEnd, KindTiles, OptionLine, TickList } from './FilterParts';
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
            className={cn('flex size-11 items-center justify-center rounded-sm transition-colors',
              on ? 'bg-card text-foreground ring-2 ring-inset ring-primary' : 'text-muted-foreground hover:bg-muted')}>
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
      className="btn-outline relative h-12 shrink-0 px-4 text-info">
      <SlidersHorizontal size={18} aria-hidden />Filter
      {count > 0 && <span className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-info text-xs tabular-nums text-info-foreground">{count}</span>}
    </button>
  );
}

/* ── Filter window: the same parts as For you's, with the order and the look of the list (founder, 28 Dec 2026) ── */

/** How the list looks: shared with MD's own filter window (tracker 20). */
export function SortAndView({ sort, onSort, view, onView }: { sort: VenueSort; onSort: (sort: VenueSort) => void; view: VenueView; onView: (view: VenueView) => void }) {
  return <div className="flex flex-wrap items-end justify-between gap-3">
    <section><h3 className="mb-2 text-label text-muted-foreground">Sort by</h3><SortSelect value={sort} onChange={onSort} /></section>
    <section><h3 className="mb-2 text-label text-muted-foreground">Show as</h3><ViewSwitch value={view} onChange={onView} /></section>
  </div>;
}
export const ChooseSeveral = ({ onSelect }: { onSelect: () => void }) => <button type="button" className="btn-ai-soft w-full" onClick={onSelect}><ListChecks size={18} aria-hidden />Choose several for a plan</button>;

export function VenueFilterDialog({ open, onOpenChange, sort, onSort, view, onView, onSelect, categories, onCategories, dietary, onDietary, availableDietary, resultCount }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sort: VenueSort; onSort: (sort: VenueSort) => void;
  view: VenueView; onView: (view: VenueView) => void;
  /** Choose several venues for one plan. */
  onSelect?: () => void;
  categories: Category[];
  onCategories: (c: Category[]) => void;
  dietary: string[];
  onDietary: (keys: string[]) => void;
  /** Needs some venue is tagged with; chosen ones stay listed even if none match now. */
  availableDietary: string[];
  resultCount: number;
}) {
  const shown = DIETARY_OPTIONS.filter((o) => availableDietary.includes(o.key) || dietary.includes(o.key));
  const [ticking, setTicking] = useState(false);
  const close = (next: boolean) => { setTicking(false); onOpenChange(next); };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-sm" onEscapeKeyDown={(e) => { if (ticking) { e.preventDefault(); setTicking(false); } }}>
        {ticking ? <TickList title="Dietary needs" about={shown.length ? 'Only tags used on your places show here.' : 'None of your places have dietary tags yet. Add tags such as vegan or halal when you edit a place.'}
          groups={[{ items: shown.map((o) => ({ key: o.key, label: o.label })) }]} value={dietary} onChange={onDietary} onBack={() => setTicking(false)} />
        : <div className="grid min-w-0 gap-4">
          <DialogHeader>
            <DialogTitle>Filter</DialogTitle>
            <DialogDescription className="sr-only">Choose which places show, their order and how they look.</DialogDescription>
          </DialogHeader>
          <KindTiles value={categories} onChange={onCategories} />
          <div className="grid gap-2">
            <div className="flex items-center justify-between gap-3"><h3 className="text-label">Sort by</h3><SortSelect value={sort} onChange={onSort} /></div>
            <div className="flex items-center justify-between gap-3"><h3 className="text-label">Show as</h3><ViewSwitch value={view} onChange={onView} /></div>
          </div>
          <div>
            <OptionLine icon={Leaf} title="Dietary needs" value={DIETARY_OPTIONS.filter((o) => dietary.includes(o.key)).map((o) => o.label).join(', ') || 'Any'} set={dietary.length > 0} onClick={() => setTicking(true)} />
            {onSelect && <OptionLine icon={ListChecks} title="Choose several for a plan" value="Tick places in the list" onClick={onSelect} />}
          </div>
          <FilterEnd clearable={categories.length + dietary.length > 0} onClear={() => { onCategories([]); onDietary([]); }} onShow={() => close(false)}>
            Show {resultCount} {resultCount === 1 ? 'place' : 'places'}
          </FilterEnd>
        </div>}
      </DialogContent>
    </Dialog>
  );
}

/* ── Collections: one line on the page, the rest in a window (founder, 14 Dec), all purple ── */

const pill = (on: boolean) => cn('inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-small transition-colors',
  on ? 'border-primary bg-card ring-2 ring-inset ring-primary font-medium'
    : 'border-border bg-card hover:bg-muted');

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
      <button type="button" onClick={onShowAll} aria-label={allCount ? `All collections, ${allCount}` : 'New collection'}
        className="btn-add min-h-11 shrink-0 rounded-full px-4 text-small">
        <Folders size={16} aria-hidden />{allCount ? <>All <span className="tabular-nums">{allCount}</span></> : 'New'}
      </button>
    </div>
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

type TileProps = {
  venue: SavedVenue;
  distance: string | null;
  onOpen: () => void;
  readOnly?: boolean;
  /** Your own venues get a "⋯" with Edit and Remove (founder, 24 Dec); someone else's in a shared collection don't. */
  onEdit?: () => void;
  onRemove?: () => void;
};

export function VenueRow({ venue, distance, onOpen, readOnly, onEdit, onRemove }: TileProps) {
  const actions = !!(onEdit || onRemove);
  return (
    <li className="flex min-w-0 items-center pr-1.5">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted">
        <VenueThumb venueId={venue.id} type={venue.type} photoUrl={venue.photo_url} checked={!!venue.photo_checked_at} canFetch={!readOnly}
          className="size-12 rounded-md" fallback={<CategoryFallback venue={venue} size={20} />} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-label [overflow-wrap:anywhere]">{venue.name}</span>
          <span className="mt-0.5 block truncate text-small text-muted-foreground">{kindAndPlace(venue)}</span>
        </span>
        {distance && <span className="shrink-0 text-small font-medium tabular-nums text-foreground">{distance}</span>}
        {!actions && <ChevronRight size={18} className="shrink-0 text-muted-foreground" aria-hidden />}
      </button>
      <VenueMenu venue={venue} onEdit={onEdit} onRemove={onRemove} className="text-muted-foreground transition-colors hover:bg-muted" />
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
  return (
    <li className="min-w-0">
      <label className={cn('relative block cursor-pointer overflow-hidden',
        view === 'photo' ? 'aspect-square rounded-sm bg-muted' : view === 'list' ? '' : 'photo-card-choice')}>
        <input type="checkbox" checked={selected} onChange={onToggle} aria-label={venue.name} className="peer sr-only" />
        {view === 'photo' ? <>
          {thumb('size-full rounded-none', 24)}
          <span className="absolute inset-x-0 bottom-0 truncate bg-card/90 px-1 py-0.5 text-center text-xs text-foreground">{venue.name}</span>
        </> : view === 'list' ? <span className="flex min-w-0 items-center gap-3 px-3 py-2.5">
          {thumb('size-12 rounded-md', 20)}
          <span className="min-w-0 flex-1"><span className="line-clamp-2 text-label [overflow-wrap:anywhere]">{venue.name}</span><span className="mt-0.5 block truncate text-small text-muted-foreground">{kindAndPlace(venue)}</span></span>
          {distance && <span className="shrink-0 text-small font-medium tabular-nums text-foreground">{distance}</span>}
        </span> : <VenuePhotoCard venue={venue} small={view === 'grid'} canFetch={canFetch} distance={distance} hideLink />}
        <span aria-hidden className={cn('pointer-events-none absolute inset-0 rounded-[inherit] border-[3px] transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-inset peer-focus-visible:ring-ring',
          selected ? 'border-ai bg-ai/20' : 'border-transparent')} />
      </label>
    </li>
  );
}

export function VenueTile({ venue, distance, onOpen, readOnly, onEdit, onRemove }: TileProps) {
  return <VenuePhotoCard small venue={venue} distance={distance} canFetch={!readOnly} onOpen={onOpen} onEdit={onEdit} onRemove={onRemove} />;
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
