import { useId, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, LocateFixed, MapPin, Minus, PenLine, Plus, Search } from 'lucide-react';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { CATEGORIES, CATEGORY_LABELS, type Category } from '../lib/taxonomy';
import { formatTime } from '../lib/time';
import { cn } from '../lib/utils';

/**
 * Pieces of the Create plan page that grows one card at a time (founder, 20 Dec): every answer folds into one line
 * with an arrow to open it again, and an open card that was already answered has an arrow to close it.
 */
export function FlowCard({ label, summary, title, open, answered, onOpen, onClose, children, className }: {
  /** The folded line: what was asked, then the answer. */
  label: string; summary: string;
  title: ReactNode; open: boolean; answered: boolean; onOpen: () => void; onClose: () => void; children: ReactNode; className?: string;
}) {
  const headingId = useId();
  return <section aria-labelledby={headingId} className={cn('slide-up rounded-lg border border-border bg-card p-4', className)}>
    {!open ? <button type="button" aria-expanded={false} onClick={onOpen} className="flex min-h-11 w-full items-center justify-between gap-3 text-left">
      <span className="min-w-0"><span className="block text-small text-muted-foreground">{label}</span><span id={headingId} className="block truncate text-label">{summary}</span></span>
      <ChevronDown size={22} className="shrink-0 text-info" aria-hidden />
    </button> : <>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id={headingId} className="text-heading">{title}</h2>
        {answered && <button type="button" className="btn-ghost size-11 shrink-0 p-0 text-info" aria-expanded aria-label={`Close ${label}`} onClick={onClose}><ChevronUp size={22} /></button>}
      </div>
      {children}
    </>}
  </section>;
}

/** A big choice button: icon, name, one line under it. */
export function ChoiceButton({ icon, title, hint, on, onClick }: { icon: ReactNode; title: string; hint: string; on?: boolean; onClick: () => void }) {
  return <button type="button" aria-pressed={on} onClick={onClick}
    className={cn('flex min-h-16 w-full min-w-0 items-center gap-3 rounded-lg border px-4 py-3 text-left', on ? 'border-primary bg-primary-soft' : 'border-border bg-card')}>
    <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-info-soft text-info" aria-hidden>{icon}</span>
    <span className="min-w-0"><span className="block text-label">{title}</span><span className="block text-small text-muted-foreground">{hint}</span></span>
  </button>;
}

export type PlaceOption = { key: string; label: string; sub?: string; kind?: 'place' | 'here' | 'search' | 'typed'; pick: () => void };

/** A search box whose matches drop down under it as you type; tapping one confirms the place (founder, 20 Dec). */
export function PlaceSearch({ id, label, placeholder, options, value, onChange, hint, enter = (list) => list[0] }: {
  id: string; label: ReactNode; placeholder: string; value: string; onChange: (text: string) => void;
  /** What to offer for the words typed so far. */
  options: PlaceOption[]; hint?: ReactNode;
  /** Which one the Enter key takes: the first, unless said. */
  enter?: (options: PlaceOption[]) => PlaceOption | undefined;
}) {
  const [focused, setFocused] = useState(false);
  const listId = `${id}-list`;
  const showing = focused && !!value.trim() && options.length > 0;
  return <div>
    <label htmlFor={id} className="block text-label">{label}</label>
    {hint}
    <div className="relative mt-2">
      <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" size={18} aria-hidden />
      <input id={id} type="text" role="combobox" aria-expanded={showing} aria-controls={listId} aria-autocomplete="list" autoComplete="off"
        className="ux-field w-full !pl-12" value={value} placeholder={placeholder}
        onChange={(e) => { onChange(e.target.value); setFocused(true); }} onFocus={() => setFocused(true)}
        // Late, so a tap on a match lands before the list goes.
        onBlur={() => window.setTimeout(() => setFocused(false), 150)}
        onKeyDown={(e) => { if (e.key === 'Enter' && options[0]) { e.preventDefault(); enter(options)?.pick(); } }} />
      {showing && <ul id={listId} role="listbox" aria-label="Places" className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-border bg-card shadow-2">
        {options.map((o) => {
          const Icon = o.kind === 'here' ? LocateFixed : o.kind === 'search' ? Search : o.kind === 'typed' ? PenLine : MapPin;
          return <li key={o.key} role="option" aria-selected={false}>
            <button type="button" className="flex min-h-12 w-full items-center gap-3 border-b border-border px-4 py-2 text-left last:border-b-0 hover:bg-muted"
              onMouseDown={(e) => e.preventDefault()} onClick={() => { o.pick(); setFocused(false); }}>
              <Icon size={18} className="shrink-0 text-info" aria-hidden />
              <span className="min-w-0"><span className="block truncate text-label">{o.label}</span>{o.sub && <span className="block truncate text-small text-muted-foreground">{o.sub}</span>}</span>
            </button>
          </li>;
        })}
      </ul>}
    </div>
  </div>;
}

/** A confirmed place, in a small blue pill. */
export function FoundPlace({ children }: { children: ReactNode }) {
  return <p className="mt-2 inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full bg-info-soft px-3 text-small font-semibold text-info">
    <MapPin size={15} className="shrink-0" aria-hidden /><span className="truncate">{children}</span>
  </p>;
}

/**
 * The kinds of place as a list: blue icon, name, how many of your saves fit the place and distance chosen, and − +
 * (founder, 20 Dec: the list, with the count for the filter).
 */
export function CategoryList({ counts, available, onChange }: { counts: Record<Category, number>; available: Record<Category, number>; onChange: (category: Category, delta: number) => void }) {
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  return <fieldset className="min-w-0">
    <legend className="text-label">What kind of places? <span className="text-small font-normal text-muted-foreground">· up to 6</span></legend>
    <ul className="mt-1">{CATEGORIES.map((c) => {
      const Icon = CATEGORY_ICONS[c];
      return <li key={c} className="flex min-h-12 items-center justify-between gap-3 border-b border-border last:border-b-0">
        <span className="flex min-w-0 items-center gap-2.5"><Icon size={20} className="shrink-0 text-info" aria-hidden />
          <span className="truncate text-label">{CATEGORY_LABELS[c]}</span>
          <span className="text-small tabular-nums text-muted-foreground" aria-label={`${available[c]} saved`}>({available[c]})</span></span>
        <span className="flex shrink-0 items-center">
          <button type="button" className="flex size-11 items-center justify-center rounded-md text-info disabled:opacity-40" aria-label={`Fewer ${CATEGORY_LABELS[c]} stops`} disabled={!counts[c]} onClick={() => onChange(c, -1)}><Minus size={18} /></button>
          <output className="w-6 text-center text-label tabular-nums" aria-label={`${CATEGORY_LABELS[c]} stops`}>{counts[c]}</output>
          <button type="button" className="flex size-11 items-center justify-center rounded-md text-info disabled:opacity-40" aria-label={`More ${CATEGORY_LABELS[c]} stops`} disabled={total >= 6 || counts[c] >= available[c]} onClick={() => onChange(c, 1)}><Plus size={18} /></button>
        </span>
      </li>;
    })}</ul>
  </fieldset>;
}

/** The stop's time, over the bottom of its photo: "Edit time" until one is chosen (founder, 20 Dec). Opens the phone's own clock. */
export function StopTime({ name, time, set, onChange }: { name: string; time: string; set: boolean; onChange: (time: string) => void }) {
  return <label className="absolute inset-x-0 bottom-0 flex h-7 cursor-pointer items-center justify-center bg-info text-xs font-semibold tabular-nums text-info-foreground">
    {set && time ? formatTime(time) : 'Edit time'}
    <input type="time" aria-label={`Time for ${name}`} value={set ? time : ''} onChange={(e) => onChange(e.target.value)}
      onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* the phone opens its own */ } }}
      className="absolute inset-0 size-full cursor-pointer opacity-0" />
  </label>;
}
