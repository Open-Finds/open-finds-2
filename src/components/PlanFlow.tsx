import { useId, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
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
