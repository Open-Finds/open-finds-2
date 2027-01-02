import { CATEGORIES, CATEGORY_LABELS, categoryOf, type Category } from '../lib/taxonomy';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { cn } from '../lib/utils';

/** One line of category chips that scrolls sideways: All, then the seven categories with their blue icons. */
export function CategoryChips({ value, onChange, className }: { value: Category | 'all'; onChange: (value: Category | 'all') => void; className?: string }) {
  return (
    <div className={cn('-mx-1 flex gap-2 overflow-x-auto px-1 pb-2', className)} role="group" aria-label="Category">
      {(['all', ...CATEGORIES] as const).map((c) => {
        const Icon = c === 'all' ? null : CATEGORY_ICONS[c];
        return (
          <button key={c} type="button" aria-pressed={value === c} onClick={() => onChange(c)}
            className={cn('inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-small',
              value === c ? 'border-primary bg-card ring-2 ring-inset ring-primary text-primary-text' : 'border-border bg-card text-foreground')}>
            {Icon && <Icon size={16} className="text-info" aria-hidden />}
            {c === 'all' ? 'All' : CATEGORY_LABELS[c]}
          </button>
        );
      })}
    </div>
  );
}

/** A venue's category as a small blue icon and its name. */
export function CategoryTag({ category, className }: { category: Category; className?: string }) {
  const Icon = CATEGORY_ICONS[category];
  return <span className={cn('inline-flex items-center gap-1 text-small text-muted-foreground', className)}><Icon size={14} className="shrink-0 text-info" aria-hidden />{CATEGORY_LABELS[category]}</span>;
}

/** A partner venue's type, for a badge: blue icon and name. */
export function TypeTag({ type }: { type: string }) {
  const category = categoryOf({ type });
  const Icon = CATEGORY_ICONS[category];
  return <span className="inline-flex items-center gap-1"><Icon size={14} className="shrink-0 text-info" aria-hidden />{CATEGORY_LABELS[category]}</span>;
}

/** Just the category's blue icon, with its name for screen readers. */
export function CategoryIcon({ category, size = 16 }: { category: Category; size?: number }) {
  const Icon = CATEGORY_ICONS[category];
  return <span className="inline-flex shrink-0 text-info" title={CATEGORY_LABELS[category]}><Icon size={size} aria-hidden /><span className="sr-only">{CATEGORY_LABELS[category]}: </span></span>;
}
