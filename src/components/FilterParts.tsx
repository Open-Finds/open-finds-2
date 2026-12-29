import type { ReactNode } from 'react';
import { ArrowLeft, Check, ChevronRight, type LucideIcon } from 'lucide-react';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { CATEGORIES, CATEGORY_LABELS, type Category } from '../lib/taxonomy';
import { cn } from '../lib/utils';
import { DialogHeader, DialogTitle, DialogDescription } from './ui/dialog';

/**
 * The parts of a filter window, the same in For you and Places (founder, 28 Dec 2026: the old one was two screens of buttons that all
 * looked alike). It fits one screen: the kinds as icons, one row for one choice, a line that opens a tick list for anything longer, and
 * the main button always in view.
 */
export const flip = <T,>(list: T[], one: T) => list.includes(one) ? list.filter((x) => x !== one) : [...list, one];

/** The seven kinds of place, with Quick Find's icons. As many as they like. */
export function KindTiles({ value, onChange }: { value: Category[]; onChange: (value: Category[]) => void }) {
  return <section className="grid gap-2"><h3 className="text-label" id="filter-kind">What do you feel like?</h3>
    <div role="group" aria-labelledby="filter-kind" className="grid grid-cols-[repeat(auto-fill,minmax(max(3.5rem,calc((100%-24px)/4)),1fr))] gap-2">{CATEGORIES.map((c) => { const Icon = CATEGORY_ICONS[c], on = value.includes(c);
      return <button key={c} type="button" aria-pressed={on} onClick={() => onChange(flip(value, c))}
        className={cn('relative flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-md text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-[400px]:text-small min-[400px]:font-semibold', on ? 'bg-card ring-2 ring-inset ring-primary' : 'bg-muted hover:bg-muted/70')}>
        {on && <span aria-hidden className="absolute right-1 top-1 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground"><Check size={12} strokeWidth={3} /></span>}
        <Icon size={22} className="text-ai" aria-hidden />{CATEGORY_LABELS[c]}</button>; })}</div></section>;
}

/** A choice that is seldom changed: one line saying what it is now, which opens its own list. */
export function OptionLine({ icon: Icon, title, value, set, onClick }: { icon: LucideIcon; title: string; value: string; /** Something is chosen. */ set?: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="flex min-h-14 w-full items-center gap-3 border-t border-border text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
    <Icon size={20} className="shrink-0" aria-hidden /><span className="min-w-0 flex-1"><span className="block text-label">{title}</span><span className={cn('block truncate text-small', set ? 'font-semibold text-primary-text' : 'text-muted-foreground')}>{value}</span></span>
    <ChevronRight size={20} className="shrink-0 text-muted-foreground" aria-hidden /></button>;
}

export type Tick = { key: string; label: string; hint?: string };
/** The list a line opens, in the same window: Back or Done returns to the filter. Long lists scroll between the title and Done. */
export function TickList({ title, about, groups, value, onChange, onBack }: { title: string; about: ReactNode; groups: { name?: string; items: Tick[] }[]; value: string[]; onChange: (value: string[]) => void; onBack: () => void }) {
  return <div className="grid min-w-0 gap-3">
    <DialogHeader><div className="-ml-2 flex items-center gap-1"><button type="button" aria-label="Back to the filter" onClick={onBack} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><ArrowLeft size={20} aria-hidden /></button><DialogTitle>{title}</DialogTitle></div>
      <DialogDescription>{about}</DialogDescription></DialogHeader>
    <div className="-mx-2 max-h-[max(11rem,calc(100dvh-22rem))] overflow-y-auto overscroll-contain px-2" tabIndex={-1}>{groups.map(({ name, items }) => <div key={name ?? ''} role="group" aria-label={name ?? title}>
      {name && <h3 className="pb-1 pt-3 text-label">{name}</h3>}
      {items.map((t) => { const on = value.includes(t.key); return <button key={t.key} type="button" role="checkbox" aria-checked={on} onClick={() => onChange(flip(value, t.key))}
        className="flex min-h-12 w-full items-center gap-3 border-t border-border text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        <span className="min-w-0 flex-1">{t.label}{t.hint && <span className="block text-small text-muted-foreground">{t.hint}</span>}</span>
        <span aria-hidden className={cn('grid size-6 shrink-0 place-items-center rounded-sm border-2', on ? 'border-primary bg-primary text-primary-foreground' : 'border-input')}>{on && <Check size={16} strokeWidth={3} />}</span></button>; })}
    </div>)}</div>
    <button type="button" className="btn-primary w-full" onClick={onBack}>Done</button>
  </div>;
}

/** The end of the window: Clear, and the main button, which says how many there are. */
export function FilterEnd({ clearable, onClear, onShow, children }: { clearable: boolean; onClear: () => void; onShow: () => void; children: ReactNode }) {
  return <div className="flex gap-2 border-t border-border pt-4"><button type="button" className="btn-ghost" disabled={!clearable} onClick={onClear}>Clear</button>
    <button type="button" className="btn-primary flex-1 tabular-nums" onClick={onShow}>{children}</button></div>;
}
