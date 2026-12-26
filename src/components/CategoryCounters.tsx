import { Minus, Plus } from 'lucide-react';
import { CATEGORY_ICONS as icons } from '../lib/categoryIcons';
import { CATEGORIES, CATEGORY_LABELS, CATEGORY_SHORT, type Category } from '../lib/taxonomy';
const stepButton = 'flex size-10 shrink-0 items-center justify-center rounded-md text-primary-text focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40';
/** `available`: how many saves each category has; shown under the name, and + stops there (Random night). */
export function CategoryCounters({ counts, onChange, available, legend }: { counts: Record<Category, number>; onChange: (category: Category, delta: number) => void; available?: Record<Category, number>; legend?: string }) {
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  return <fieldset className="mb-5 min-w-0"><legend className="mb-3 text-label">{legend ?? 'Desired mix'} <span className="text-small font-normal text-muted-foreground">{legend ? `· ${total}/6` : `· optional · ${total}/6 preferences`}</span></legend>
    {/* − count + on one line keeps each tile short (founder, 6 Dec). */}
    <div className="grid grid-cols-3 gap-2" aria-label="Category preferences">{CATEGORIES.map((c) => { const Icon = icons[c]; return <div key={c} className={`flex min-w-0 flex-col items-center rounded-lg border px-1 pb-1 pt-2.5 ${counts[c] ? 'border-primary bg-card ring-2 ring-inset ring-primary' : 'border-border bg-card'}`}>
      <span className="flex max-w-full items-center gap-1.5"><Icon size={18} className="shrink-0 text-info" aria-hidden="true" /><span className="truncate text-small font-semibold" title={CATEGORY_LABELS[c]}>{CATEGORY_SHORT[c]}</span></span>
      {available && <span className="text-small text-muted-foreground tabular-nums">{available[c]} saved</span>}
      <div className="mt-0.5 flex w-full items-center justify-between">
        <button type="button" className={stepButton} aria-label={`Fewer ${CATEGORY_LABELS[c]} stops`} disabled={!counts[c]} onClick={() => onChange(c, -1)}><Minus size={16} /></button>
        <output className="text-center text-label tabular-nums" aria-label={`${CATEGORY_LABELS[c]} desired stops`}>{counts[c]}</output>
        <button type="button" className={stepButton} aria-label={`More ${CATEGORY_LABELS[c]} stops`} disabled={total >= 6 || (!!available && counts[c] >= available[c])} onClick={() => onChange(c, 1)}><Plus size={16} /></button>
      </div>
    </div>; })}</div><p className="sr-only">Choose any mix. Preferences never remove selected places.</p>
  </fieldset>;
}
