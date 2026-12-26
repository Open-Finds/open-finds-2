import { useRef, useState, type ReactNode } from 'react';
import { MoreHorizontal, type LucideIcon } from 'lucide-react';
import { cn } from '../lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

export type MoreAction = { label: string; /** What it means, in a few words. */ hint?: string; icon: LucideIcon; danger?: boolean; onChoose: () => void };

/** What can be done with one thing, in a window: behind its "…", and when it is held. */
export function MoreWindow({ title, about, picture, actions, onClose }: { title: string; about?: string; /** The thing itself, small. */ picture?: ReactNode; actions: MoreAction[]; onClose: () => void }) {
  /** What was chosen takes the focus, not the dots. */
  const chose = useRef(false);
  return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
    <DialogContent className="max-w-sm gap-3" onCloseAutoFocus={(e) => { if (chose.current) e.preventDefault(); }} {...(about ? {} : { 'aria-describedby': undefined })}>
      <div className="flex items-center gap-3">{picture && <span className="relative size-12 shrink-0 overflow-hidden rounded-sm bg-muted">{picture}</span>}
        <DialogHeader className="min-w-0 flex-1"><DialogTitle className="[overflow-wrap:anywhere]">{title}</DialogTitle>{about && <DialogDescription className="line-clamp-3 [overflow-wrap:anywhere]">{about}</DialogDescription>}</DialogHeader></div>
      <div className="-mx-2 grid">{actions.map(({ label, hint, icon: Icon, danger, onChoose }) => <button key={label} type="button" className={`flex min-h-[52px] items-center gap-3.5 rounded-md px-2 py-1 text-left font-semibold hover:bg-muted active:bg-muted ${danger ? 'mt-2 text-destructive-text' : ''}`}
        onClick={() => { chose.current = true; onClose(); onChoose(); }}><Icon size={20} className={`shrink-0 ${danger ? '' : 'text-info'}`} aria-hidden />
        <span className="min-w-0"><span className="block">{label}</span>{hint && <span className="block text-small text-muted-foreground">{hint}</span>}</span></button>)}</div>
    </DialogContent></Dialog>;
}

/** Three dots instead of a row of small icons (founder, 25 Dec 2026). */
export function MoreMenu({ label, title, about, actions, disabled, className }: { label: string; title: string; about?: string; actions: MoreAction[]; disabled?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  if (!actions.length) return null;
  return <>
    <button type="button" className={cn('grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground', className)} aria-label={label} aria-haspopup="dialog" disabled={disabled} onClick={() => setOpen(true)}><MoreHorizontal size={20} aria-hidden /></button>
    {open && <MoreWindow title={title} about={about} actions={actions} onClose={() => setOpen(false)} />}
  </>;
}
