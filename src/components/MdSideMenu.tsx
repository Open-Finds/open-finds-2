import { useState } from 'react';
import { Bookmark, CalendarDays, Home, Images, Menu, Settings, Zap, type LucideIcon } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from './ui/sheet';
import { PlanIcon } from './PlanIcon';
import { NAV_PAGES, type NavPage } from '../lib/mdSettings';

const ICONS: Record<NavPage, LucideIcon | typeof PlanIcon> = { friends: Images, planner: PlanIcon, events: CalendarDays, home: Home, quickfind: Zap, venues: Bookmark, settings: Settings };

/** MD's Settings, tracker 15: a menu button at the bottom left, above the menu (page titles and Back have the top), opening a
 *  side menu with the pages Michael ticked. Phones only. */
export function MdSideMenu({ pages, current, onChoose }: {
  pages: { id: NavPage; label?: string }[]; current: string; onChoose: (id: NavPage) => void;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" aria-label="Open side menu" aria-haspopup="dialog" onClick={() => setOpen(true)}
      className="fixed left-3 bottom-[calc(env(safe-area-inset-bottom,0px)+6.5rem)] z-30 flex size-11 items-center justify-center rounded-full border border-border bg-card shadow-1 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden">
      <Menu size={20} aria-hidden="true" />
    </button>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="left" className="overflow-y-auto pb-32 pt-[calc(env(safe-area-inset-top,0px)+1.25rem)]">
        <SheetTitle>Menu</SheetTitle>
        <SheetDescription className="sr-only">Choose a page</SheetDescription>
        <nav aria-label="Side menu" className="mt-4 grid gap-1">
          {pages.map(({ id, label }) => {
            const Icon = ICONS[id];
            const on = id === current;
            return <button key={id} type="button" aria-current={on ? 'page' : undefined} onClick={() => { setOpen(false); onChoose(id); }}
              className={`flex min-h-12 w-full items-center gap-3 rounded-md px-4 text-left text-label focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? 'bg-primary-soft text-primary-text' : 'hover:bg-muted'}`}>
              <Icon size={20} aria-hidden="true" />{label ?? NAV_PAGES.find(page => page.id === id)!.label}
            </button>;
          })}
        </nav>
      </SheetContent>
    </Sheet>
  </>;
}
