import { useRef, useState } from 'react';
import { MoreHorizontal, type LucideIcon } from 'lucide-react';
import { cn } from '../lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

export type MoreAction = { label: string; icon: LucideIcon; danger?: boolean; onChoose: () => void };

/** Three dots instead of a row of small icons (founder, 25 Dec 2026). What can be done opens in a window. */
export function MoreMenu({ label, title, about, actions, disabled, className }: { label: string; title: string; about: string; actions: MoreAction[]; disabled?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  /** What was chosen takes the focus, not the dots. */
  const chose = useRef(false);
  if (!actions.length) return null;
  return <>
    <button type="button" className={cn('grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground', className)} aria-label={label} aria-haspopup="dialog" disabled={disabled} onClick={() => { chose.current = false; setOpen(true); }}><MoreHorizontal size={20} aria-hidden /></button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-sm" onCloseAutoFocus={(e) => { if (chose.current) e.preventDefault(); }}>
        <DialogHeader><DialogTitle className="pr-8 [overflow-wrap:anywhere]">{title}</DialogTitle><DialogDescription className="line-clamp-3 [overflow-wrap:anywhere]">{about}</DialogDescription></DialogHeader>
        <div className="grid gap-2">{actions.map(({ label: what, icon: Icon, danger, onChoose }) => <button key={what} type="button" className={`flex min-h-12 items-center gap-3 rounded-md border border-border bg-card px-4 text-left font-semibold ${danger ? 'text-destructive-text' : ''}`}
          onClick={() => { chose.current = true; setOpen(false); onChoose(); }}><Icon size={18} className={`shrink-0 ${danger ? '' : 'text-info'}`} aria-hidden />{what}</button>)}</div>
      </DialogContent>
    </Dialog>
  </>;
}
