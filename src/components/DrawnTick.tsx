import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../lib/utils';

/** A tick that draws itself in a quarter of a second: it really worked. Still, with reduced motion. */
export function DrawnTick({ size = 18, className }: { size?: number; className?: string }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={cn('drawn-tick shrink-0', className)}>
    <path d="M4.5 12.5 10 18 19.5 7" pathLength={1} /></svg>;
}

/**
 * A button for something that is saved: its words, then a spinner, then the tick with "Saved" once it has really worked (founder,
 * 28 Dec 2026). A screen reader hears it once. It never holds up the next tap. Not for things done dozens of times a day.
 */
export function SavingButton({ busy, done, doneWords = 'Saved', children, className, disabled, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  busy?: boolean; /** It has worked, for as long as the words should say so. */ done?: boolean; doneWords?: string; children: ReactNode;
}) {
  return <>
    <button type="button" {...props} className={className ?? 'btn-primary w-full'} disabled={disabled || busy} aria-busy={busy || undefined}>
      {done ? <><DrawnTick />{doneWords}</> : <>{busy && <Loader2 size={18} className="animate-spin motion-reduce:animate-none" aria-hidden />}{children}</>}
    </button>
    <span role="status" className="sr-only">{done ? doneWords : ''}</span>
  </>;
}
