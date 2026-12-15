import { useState } from 'react';
import { Menu } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from './ui/sheet';
import { PAGE_TABS, type TabId } from './MainNavigation';

/** MD's Settings, tracker 15: a menu button at the top left, opening a side menu with the pages Michael ticked. Phones only. */
export function MdSideMenu({ pages, current, onChoose }: {
  pages: { id: TabId; label?: string }[]; current: TabId; onChoose: (id: TabId) => void;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" aria-label="Open side menu" aria-haspopup="dialog" onClick={() => setOpen(true)}
      className="fixed left-4 top-[calc(env(safe-area-inset-top,0px)+1rem)] z-40 flex size-11 items-center justify-center rounded-full border border-border bg-card shadow-1 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden">
      <Menu size={20} aria-hidden="true" />
    </button>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="left" className="overflow-y-auto pb-32 pt-[calc(env(safe-area-inset-top,0px)+1.25rem)]">
        <SheetTitle>Menu</SheetTitle>
        <SheetDescription className="sr-only">Choose a page</SheetDescription>
        <nav aria-label="Side menu" className="mt-4 grid gap-1">
          {pages.map(({ id, label }) => {
            const tab = PAGE_TABS.find(item => item.id === id)!;
            const on = id === current;
            return <button key={id} type="button" aria-current={on ? 'page' : undefined} onClick={() => { setOpen(false); onChoose(id); }}
              className={`flex min-h-12 w-full items-center gap-3 rounded-md px-4 text-left text-label focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? 'bg-primary-soft text-primary-text' : 'hover:bg-muted'}`}>
              <tab.Icon size={20} aria-hidden="true" />{label ?? tab.label}
            </button>;
          })}
        </nav>
      </SheetContent>
    </Sheet>
  </>;
}
