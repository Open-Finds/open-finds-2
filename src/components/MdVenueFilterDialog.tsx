import type { ReactNode } from 'react';
import type { Collection } from '../lib/supabase';
import { CATEGORIES, CATEGORY_LABELS } from '../lib/taxonomy';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { DIETARY_ICONS } from '../lib/dietaryIcons';
import { DIETARY_OPTIONS } from '../lib/dietary';
import { NO_FILTER, type MultiFilter } from '../lib/mdVenueFilter';
import { SegmentedControl } from './ui/segmented-control';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { cn } from '../lib/utils';

const chip = (on: boolean) => cn('inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border px-3.5 text-small transition-colors',
  on ? 'border-info bg-info-soft text-foreground' : 'border-border bg-card text-foreground hover:bg-muted');
const flip = <T,>(list: T[], item: T) => list.includes(item) ? list.filter(other => other !== item) : [...list, item];

/** MD's Settings, tracker 20: replaces the usual filter window while its toggle is on. */
export function MdVenueFilterDialog({ open, onOpenChange, filter, onFilter, collections, availableDietary, resultCount, sorting, choosing }: {
  open: boolean; onOpenChange: (open: boolean) => void; filter: MultiFilter; onFilter: (filter: MultiFilter) => void;
  collections: Collection[]; availableDietary: string[]; resultCount: number;
  /** Sort by and Show as, and Choose several: the same ones as the usual window. */ sorting?: ReactNode; choosing?: ReactNode;
}) {
  const needs = DIETARY_OPTIONS.filter(option => availableDietary.includes(option.key) || filter.dietary.includes(option.key));
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent>
    <DialogHeader><DialogTitle>Filter venues</DialogTitle><DialogDescription>Pick as many as you like.</DialogDescription></DialogHeader>
    {sorting}
    <div className="grid min-w-0 gap-1">
      <SegmentedControl ariaLabel="Show venues that match" className="w-full" value={filter.match} onChange={match => onFilter({ ...filter, match })}
        options={[{ value: 'any', label: 'Any (or)' }, { value: 'all', label: 'All (and)' }]} />
      <p className="text-small text-muted-foreground">{filter.match === 'any' ? 'Shows venues with at least one of your picks.' : 'Shows only venues with every one of your picks.'}</p>
    </div>
    <section className="min-w-0"><h3 className="mb-2 text-label text-muted-foreground">Type</h3>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Type">{CATEGORIES.map(type => {
        const Icon = CATEGORY_ICONS[type];
        const on = filter.types.includes(type);
        return <button key={type} type="button" aria-pressed={on} className={chip(on)} onClick={() => onFilter({ ...filter, types: flip(filter.types, type) })}><Icon size={16} className="text-info" aria-hidden />{CATEGORY_LABELS[type]}</button>;
      })}</div>
    </section>
    {collections.length > 0 && <section className="min-w-0"><h3 className="mb-2 text-label text-muted-foreground">Collections</h3>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Collections">{collections.map(collection => {
        const on = filter.collections.includes(collection.id);
        return <button key={collection.id} type="button" aria-pressed={on} className={chip(on)} onClick={() => onFilter({ ...filter, collections: flip(filter.collections, collection.id) })}><span className="truncate">{collection.name}</span></button>;
      })}</div>
    </section>}
    {needs.length > 0 && <section className="min-w-0"><h3 className="mb-2 text-label text-muted-foreground">Dietary</h3>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Dietary">{needs.map(option => {
        const Icon = DIETARY_ICONS[option.key];
        const on = filter.dietary.includes(option.key);
        return <button key={option.key} type="button" aria-pressed={on} className={chip(on)} onClick={() => onFilter({ ...filter, dietary: flip(filter.dietary, option.key) })}>{Icon && <Icon size={16} className="text-info" aria-hidden />}{option.label}</button>;
      })}</div>
    </section>}
    {choosing}
    <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
      <button type="button" className="btn-ghost btn-sm text-info" onClick={() => onFilter({ ...NO_FILTER, match: filter.match })}>Clear all</button>
      <button type="button" className="btn-primary" onClick={() => onOpenChange(false)}>Show {resultCount} venue{resultCount === 1 ? '' : 's'}</button>
    </div>
  </DialogContent></Dialog>;
}
