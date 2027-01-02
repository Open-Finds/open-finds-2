import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ignoreMenu } from '@/lib/menuTouch';

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      'fixed inset-0 z-50 bg-scrim/60 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
      className
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  /**
   * Every pop-up is a window in the middle of the screen with an X, on phones too (founder, 8 and 11 Dec).
   * A window taller than the screen scrolls from anywhere, the dark area round it too (founder, 11 Dec).
   */
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { /** The X, where the window needs another look for it: over a photo. */ closeClassName?: string }
>(({ className, closeClassName, children, onOpenAutoFocus, onFocus, onPointerDownOutside, onInteractOutside, ...props }, ref) => (
  <DialogPortal>
    {/* The phone's own bars are clear edges of the dark area: a long window scrolls between them, never under them (founder, 30 Dec 2026). */}
    <DialogOverlay className="overflow-y-auto overscroll-contain border-0 border-solid border-transparent [border-bottom-width:env(safe-area-inset-bottom,0px)] [border-top-width:env(safe-area-inset-top,0px)]">
    <div className="dialog-room grid min-h-full grid-cols-1 place-items-center p-4">
    <DialogPrimitive.Content
      ref={ref}
      // The keyboard only opens when someone taps a box (founder, 8 Dec): focus the pop-up itself, not
      // its first field. A screen that wants otherwise passes its own onOpenAutoFocus.
      onOpenAutoFocus={onOpenAutoFocus ?? ((e) => { e.preventDefault(); (e.currentTarget as HTMLElement | null)?.focus({ preventScroll: true }); })}
      // Once the keyboard is up, the tapped box scrolls into view inside the pop-up.
      onFocus={(e) => {
        onFocus?.(e);
        const box = e.target;
        if (box instanceof HTMLInputElement || box instanceof HTMLTextAreaElement || box instanceof HTMLSelectElement) {
          window.setTimeout(() => box.scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 350);
        }
      }}
      onInteractOutside={(e) => { onInteractOutside?.(e); ignoreMenu(e); }}
      // Dragging a computer's scrollbar is not a tap outside.
      onPointerDownOutside={(e) => {
        onPointerDownOutside?.(e);
        const press = e.detail.originalEvent;
        if (press.target instanceof HTMLElement && press.offsetX > press.target.clientWidth) e.preventDefault();
      }}
      className={cn(
        'relative flex w-full min-w-0 max-w-lg flex-col gap-4 focus-visible:outline-none focus-visible:ring-0 border border-border bg-popover text-popover-foreground shadow-3 duration-200',
        'data-[state=open]:animate-in data-[state=closed]:animate-out',
        'rounded-lg p-5 sm:p-6',
        'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
        className
      )}
      {...props}
    >
      {/* Sticks to the top corner, so the X is still there after scrolling down a long window. */}
      <div className="sticky top-3 z-10 -mb-4 h-0 self-end">
        <DialogPrimitive.Close className={cn('-mr-3 -mt-3 flex size-11 items-center justify-center rounded-full bg-popover text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none', closeClassName)}>
          <X className="size-5" />
          <span className="sr-only">Close</span>
        </DialogPrimitive.Close>
      </div>
      {children}
    </DialogPrimitive.Content>
    </div>
    </DialogOverlay>
  </DialogPortal>
));
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex flex-col gap-1.5 pr-10 text-left', className)} {...props} />
);
DialogHeader.displayName = 'DialogHeader';

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)} {...props} />
);
DialogFooter.displayName = 'DialogFooter';

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn('text-heading text-foreground', className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn('text-sm text-muted-foreground', className)} {...props} />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog, DialogPortal, DialogOverlay, DialogClose, DialogTrigger,
  DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription,
};
