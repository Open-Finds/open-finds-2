import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { X, type LucideIcon } from 'lucide-react';
import { cn } from '../lib/utils';

/** Pulled down this far, it closes. */
const FAR = 56;
/**
 * A small panel that comes up inside a window, so the window itself never needs scrolling (founder, 26 Dec 2026). Its X
 * closes it, and so does pulling the handle down or tapping it. `unfolds`: it opens under what is there instead of over it.
 */
export function SlideUp({ label, onClose, unfolds, className, children }: { label: string; onClose: () => void; unfolds?: boolean; className?: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null), from = useRef<number | null>(null), pulled = useRef(false);
  useEffect(() => { root.current?.focus({ preventScroll: true }); }, []);
  const down = (e: PointerEvent<HTMLButtonElement>) => { from.current = e.clientY; pulled.current = false; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = (e: PointerEvent) => {
    if (from.current === null) return;
    const by = Math.max(0, e.clientY - from.current);
    if (by > 8) pulled.current = true;
    root.current!.style.transform = `translateY(${by}px)`;
  };
  const up = (e: PointerEvent) => {
    if (from.current === null) return;
    const far = e.type === 'pointerup' && e.clientY - from.current > FAR;
    from.current = null; root.current!.style.transform = '';
    if (far) onClose();
  };
  return <div ref={root} role="group" aria-label={label} tabIndex={-1} className={cn('bg-popover px-4 pb-4 text-popover-foreground outline-none', unfolds ? 'photo-unfolds flex flex-col overflow-hidden' : 'absolute inset-x-0 bottom-0 z-20 max-h-full overflow-y-auto rounded-t-lg shadow-3 animate-in slide-in-from-bottom-full duration-300 motion-reduce:animate-none', className)}>
    <div className="sticky top-0 z-10 -mx-4 grid shrink-0 grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center bg-popover px-2"><span />
      {/* The same as the X, for a finger: the X is what a keyboard and a screen reader use. */}
      <button type="button" tabIndex={-1} aria-hidden="true" data-pull className="grid h-11 w-full cursor-grab touch-none place-items-center" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onClick={() => { if (!pulled.current) onClose(); }}><span className="h-1.5 w-11 rounded-full bg-input" /></button>
      <button type="button" aria-label={`Close ${label.charAt(0).toLowerCase()}${label.slice(1)}`} onClick={onClose} className="grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-muted"><X size={20} aria-hidden /></button></div>
    {children}</div>;
}

/** One thing to do, in a panel that slid up. */
export function SlideAction({ icon: Icon, danger, onClick, children }: { icon: LucideIcon; danger?: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" className={`flex min-h-12 w-full items-center gap-3 border-t border-border text-left font-semibold ${danger ? 'text-destructive-text' : ''}`} onClick={onClick}><Icon size={19} className={`shrink-0 ${danger ? '' : 'text-info'}`} aria-hidden />{children}</button>;
}
