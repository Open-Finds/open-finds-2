import { useEffect, type ReactNode } from 'react';
import { Check, ChevronLeft, Search, X } from 'lucide-react';
import { useBackHandler } from '../../lib/back';
import { CATEGORY_ICONS } from '../../lib/categoryIcons';
import type { Category } from '../../lib/taxonomy';
import type { SavedVenue } from '../../lib/supabase';
import { cn } from '../../lib/utils';
import { PageTitle } from '../PageTitle';
import { VenueThumb } from '../VenueThumb';
import type { ToastMessage } from './useToast';

/**
 * The calmer Create plans (founder, 22 Dec 2026: "the buttons are too big"). One orange button a screen; small actions
 * are blue words; switching is words with an orange line under the chosen one; the whole row can be tapped.
 */

/** A page of its own inside Create plans, with a back arrow. The phone's Back does the same as the arrow. */
export function PlanPage({ title, note, onBack, children, dock, toast }: { title: string; note?: string; onBack: () => void; children: ReactNode; dock?: ReactNode; toast?: ToastMessage | null }) {
  useBackHandler(true, onBack);
  useEffect(() => { window.scrollTo?.({ top: 0 }); }, []);
  return <main className="ux-page planner-page">
    <header className="mb-3 flex items-center gap-1">
      <button type="button" className="-ml-3 grid size-11 shrink-0 place-items-center" aria-label="Back" onClick={onBack}><ChevronLeft size={24} aria-hidden /></button>
      <PageTitle className="min-w-0 flex-1">{title}</PageTitle>
      {note && <span className="shrink-0 text-small text-muted-foreground">{note}</span>}
    </header>
    {children}
    <Dock toast={toast ?? null}>{dock}</Dock>
  </main>;
}

/** What sits over the menu at the bottom: a short message, then the page's orange button. */
export function Dock({ toast, children }: { toast: ToastMessage | null; children?: ReactNode }) {
  return <div className="plan-dock pointer-events-none [&>*]:pointer-events-auto">
    <div role="status">{toast && <div className="flex min-h-12 items-center gap-3 rounded-md bg-foreground px-4 text-small text-background shadow-2">
      <span className="min-w-0 flex-1 py-2 [overflow-wrap:anywhere]">{toast.text}</span>
      {toast.undo && <button type="button" className="min-h-11 shrink-0 font-bold underline" onClick={toast.undo}>Undo</button>}
    </div>}</div>
    {children}
  </div>;
}

/** A small action: blue words, with an icon if it helps. */
export function TextButton({ icon, children, onClick, disabled, label, className }: { icon?: ReactNode; children: ReactNode; onClick: () => void; disabled?: boolean; label?: string; className?: string }) {
  return <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className={cn('inline-flex min-h-11 items-center gap-1.5 text-left text-label text-info', className)}>{icon}{children}</button>;
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="flex min-h-11 items-end justify-between gap-3 pt-4"><h2 className="plain-title min-w-0 pb-1 text-subheading">{children}</h2>{action}</div>;
}

/** The round tick at the end of a row. */
export function Tick({ on }: { on: boolean }) {
  return <span aria-hidden className={cn('grid size-6 shrink-0 place-items-center rounded-full border-2', on ? 'border-primary bg-primary text-primary-foreground' : 'border-input text-transparent')}><Check size={14} strokeWidth={3} /></span>;
}

/** A venue's small photo, or its category icon when there isn't one. */
export function PlaceThumb({ category, raw }: { category: Category; raw?: SavedVenue }) {
  const Icon = CATEGORY_ICONS[category];
  const icon = <span className="grid size-12 shrink-0 place-items-center rounded-md bg-muted text-info" aria-hidden><Icon size={20} /></span>;
  return raw ? <VenueThumb venueId={raw.id} type={raw.type} photoUrl={raw.photo_url} checked={!!raw.photo_checked_at} canFetch className="size-12" fallback={<Icon size={20} className="text-info" />} /> : icon;
}

/** One place to tick. The name is in the plain font so a long list is quick to read. */
export function PlaceRow({ name, line, thumb, on, disabled, onToggle }: { name: string; line: string; thumb: ReactNode; on: boolean; disabled?: boolean; onToggle: () => void }) {
  return <button type="button" role="checkbox" aria-checked={on} disabled={disabled} onClick={onToggle}
    className="flex min-h-[68px] w-full items-center gap-3 border-b border-border py-2 text-left">
    {thumb}
    <span className="min-w-0 flex-1"><span className="block truncate text-label">{name}</span> <span className="block truncate text-small text-muted-foreground">{line}</span></span>
    <Tick on={on} />
  </button>;
}

/** Words to switch between, with an orange line under the chosen one. */
export function Choices<T extends string | number>({ label, value, options, onChange, className }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; className?: string }) {
  return <div role="group" aria-label={label} className={className ?? 'flex'}>{options.map((o) => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}
    className={cn('min-h-11 flex-1 text-center text-label', o.value === value ? 'text-foreground' : 'font-normal text-muted-foreground')}>
    <span className={cn('border-b-[3px] px-0.5 pb-0.5', o.value === value ? 'border-primary' : 'border-transparent')}>{o.label}</span>
  </button>)}</div>;
}

export function SearchBox({ value, onChange, label }: { value: string; onChange: (text: string) => void; label: string }) {
  return <div className="flex items-center rounded-md bg-muted pl-4 focus-within:ring-2 focus-within:ring-ring">
    <Search size={18} className="shrink-0 text-muted-foreground" aria-hidden />
    <input type="text" enterKeyHint="search" autoComplete="off" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      className="h-12 w-full min-w-0 bg-transparent px-3 text-body text-foreground !shadow-none !outline-none !ring-0 !ring-offset-0 placeholder:text-muted-foreground" />
    {value ? <button type="button" className="grid size-11 shrink-0 place-items-center text-muted-foreground" aria-label="Clear search" onClick={() => onChange('')}><X size={18} aria-hidden /></button> : null}
  </div>;
}
