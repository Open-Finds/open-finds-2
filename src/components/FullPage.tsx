import type { ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ChevronLeft } from 'lucide-react';
import { ignoreMenu } from '../lib/menuTouch';

/**
 * A screen of its own over the page, with a Back arrow, for anything too big to open in place (founder, 17 Dec: not
 * so many pop-up windows). The phone's Back button closes it too. `cover` draws its own top, with `title` inside.
 */
export function FullPage({ title, onBack, cover, action, note, footer, children }: {
  title: string; onBack: () => void;
  /** Instead of the title row: gets the title element to place over a picture. */
  cover?: (title: ReactNode) => ReactNode;
  /** At the right of the title row. */
  action?: ReactNode;
  /** A short message over the bottom of the page, such as one with Undo. */
  note?: ReactNode;
  /** Stays at the bottom, above the menu. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const back = <DialogPrimitive.Close className="reference-bell rounded-full border border-border bg-card text-foreground" aria-label="Back"><ChevronLeft size={24} /></DialogPrimitive.Close>;
  return <DialogPrimitive.Root open onOpenChange={(open) => { if (!open) onBack(); }}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Content aria-describedby={undefined} onInteractOutside={ignoreMenu}
        onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement | null)?.focus({ preventScroll: true }); }}
        className="fixed inset-0 z-50 flex flex-col bg-background text-foreground outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-right-8 motion-reduce:animate-none">
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className={`mx-auto w-full max-w-2xl [overflow-wrap:anywhere] ${footer ? 'pb-8' : 'venue-room pb-32'}`}>
            {cover ? <div className="relative">
              {cover(<DialogPrimitive.Title className="text-title">{title}</DialogPrimitive.Title>)}
              {/* Its own box: .reference-bell brings a position with it. */}
              <div className="absolute left-4 top-[calc(env(safe-area-inset-top,0px)+1rem)]">{back}</div>
            </div> : <header className="flex min-h-16 items-center gap-3 px-4 pt-[calc(env(safe-area-inset-top,0px)+1rem)] sm:px-6">
              {back}<DialogPrimitive.Title className="page-title min-w-0 text-title"><span className="reference-stroke">{title}</span></DialogPrimitive.Title>
              {action && <div className="ml-auto shrink-0">{action}</div>}
            </header>}
            <div className="px-4 sm:px-6">{children}</div>
          </div>
        </div>
        {note && <div className="relative z-10 h-0 shrink-0"><div className={`absolute inset-x-4 mx-auto max-w-xl ${footer ? 'bottom-3' : 'bottom-[calc(7.5rem+env(safe-area-inset-bottom,0px))]'}`}>{note}</div></div>}
        {footer && <div className="venue-dock shrink-0 border-t border-border bg-background px-4 pb-[calc(12px+env(safe-area-inset-bottom,0px))] pt-3"><div className="mx-auto max-w-2xl">{footer}</div></div>}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>;
}
