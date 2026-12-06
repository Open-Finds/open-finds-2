import { GalleryHorizontal, LayoutGrid, Rows3, type LucideIcon } from 'lucide-react';
import { cn } from '../lib/utils';

import type { VenueLayout } from '../lib/venueLayout';

const LAYOUTS: { value: VenueLayout; label: string; Icon: LucideIcon }[] = [
  { value: 'row', label: 'Side by side, scroll across', Icon: GalleryHorizontal },
  { value: 'list', label: 'One column', Icon: Rows3 },
  { value: 'grid', label: 'Two columns', Icon: LayoutGrid },
];

export function VenueLayoutPicker({ value, onChange, className }: { value: VenueLayout; onChange: (layout: VenueLayout) => void; className?: string }) {
  return (
    <div role="radiogroup" aria-label="Card layout" className={cn('inline-grid shrink-0 grid-flow-col gap-1 rounded-md bg-muted p-1', className)}>
      {LAYOUTS.map(({ value: v, label, Icon }) => {
        const active = v === value;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={label}
            title={label}
            onClick={() => onChange(v)}
            className={cn(
              'inline-flex size-11 items-center justify-center rounded-sm border transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active ? 'border-border bg-card text-foreground shadow-1' : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            <Icon size={18} aria-hidden />
          </button>
        );
      })}
    </div>
  );
}
