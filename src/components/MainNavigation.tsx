import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { Home, CalendarDays, Bookmark, Orbit, Users, Settings, Zap, type LucideIcon } from 'lucide-react';
import { PlanIcon } from './PlanIcon';
export type AppView = 'home' | 'events' | 'planner' | 'venues' | 'friends' | 'settings' | 'discover';
// Founder (4 Dec): Quick Find takes the big middle button; Create a plan takes Discover's place on the right
// (they opened the same planner). The 'discover' view still exists for old links.
type TabId = AppView | 'quickfind';
type Tab = { id: TabId; label: string; Icon: LucideIcon | typeof PlanIcon };
const tabs: Tab[] = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'venues', label: 'Saved', Icon: Bookmark },
  { id: 'quickfind', label: 'Quick Find', Icon: Zap },
  // "Calendar", not Plans, next to Create plans (founder, 8 Dec).
  { id: 'events', label: 'Calendar', Icon: CalendarDays },
  // Two people, not +: + means save (founder, 5 Dec).
  { id: 'planner', label: 'Create plans', Icon: PlanIcon },
];
const extras: Tab[] = [
  { id: 'friends', label: 'Friends', Icon: Users },
  { id: 'settings', label: 'Settings', Icon: Settings },
];
// Phones (founder, 11 Dec): the middle button fans out every page. Where each one sits:
// x from -1 (left edge) to 1 (right edge), y in px above the menu. Pop Market and Discover go here later.
const fan: { id: TabId; x: number; y: number }[] = [
  { id: 'home', x: -1, y: 157 },
  { id: 'venues', x: -0.58, y: 88 },
  { id: 'friends', x: -0.41, y: 224 },
  { id: 'quickfind', x: 0, y: 144 },
  { id: 'settings', x: 0.41, y: 224 },
  { id: 'events', x: 0.58, y: 88 },
  { id: 'planner', x: 1, y: 157 },
];
const HOLD_MS = 300;
const SLIDE_PX = 12;
const isTabId = (id: string | undefined): id is TabId => fan.some((spot) => spot.id === id);

export function MainNavigation({ view, onChange, onQuickFind }: { view: AppView; onChange: (view: AppView) => void; onQuickFind: () => void }) {
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState<TabId | null>(null);
  const middle = useRef<HTMLButtonElement>(null);
  const firstItem = useRef<HTMLButtonElement>(null);
  const focusFirst = useRef(false);
  const hold = useRef<{ x: number; y: number; timer: number; holding: boolean } | null>(null);
  const skipClick = useRef(false);

  const press = (id: TabId) => {
    setOpen(false);
    if (id === 'quickfind') onQuickFind(); else onChange(id);
  };
  const isCurrent = (id: TabId) => id === view || (id === 'planner' && view === 'discover');

  // Escape is also what the phone's Back button sends (lib/back.ts).
  useEffect(() => {
    if (!open) return;
    if (focusFirst.current) firstItem.current?.focus();
    focusFirst.current = false;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      middle.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  useEffect(() => () => window.clearTimeout(hold.current?.timer), []);

  const spotAt = (x: number, y: number): TabId | null => {
    const id = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-orbit]')?.dataset.orbit;
    return isTabId(id) ? id : null;
  };
  const startHolding = () => {
    if (!hold.current) return;
    window.clearTimeout(hold.current.timer);
    hold.current.holding = true;
    skipClick.current = true;
    setOpen(true);
  };
  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    skipClick.current = false;
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    hold.current = { x: event.clientX, y: event.clientY, timer: window.setTimeout(startHolding, HOLD_MS), holding: false };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const held = hold.current;
    if (!held) return;
    if (!held.holding && Math.hypot(event.clientX - held.x, event.clientY - held.y) > SLIDE_PX) startHolding();
    if (held.holding) setOver(spotAt(event.clientX, event.clientY));
  };
  const endHold = (event: ReactPointerEvent<HTMLButtonElement>, choose: boolean) => {
    const held = hold.current;
    hold.current = null;
    window.clearTimeout(held?.timer);
    setOver(null);
    if (!held?.holding || !choose) return;
    // Letting go on a page opens it; anywhere else leaves the fan open to tap.
    const id = spotAt(event.clientX, event.clientY);
    if (id) press(id);
  };

  return <>
    {open && <div role="dialog" aria-label="All pages" data-state="open" className="orbit lg:hidden" onClick={() => setOpen(false)}>
      {fan.map(({ id, x, y }, index) => {
        const { label, Icon } = [...tabs, ...extras].find((tab) => tab.id === id)!;
        return <button key={id} ref={index === 0 ? firstItem : undefined} type="button" data-orbit={id} data-over={over === id || undefined}
          aria-current={isCurrent(id) ? 'page' : undefined} className="orbit-item"
          style={{ '--orbit-x': x, '--orbit-y': `${y}px`, animationDelay: `${index * 25}ms` } as CSSProperties}
          onClick={(event) => { event.stopPropagation(); press(id); }}>
          <span className="orbit-icon"><Icon size={22} /></span><span>{label}</span>
        </button>;
      })}
    </div>}
    <nav className="ux-bottom reference-nav" aria-label="Primary"><div className="mx-auto flex max-w-xl items-end justify-around">{tabs.map(({ id, label, Icon }) => {
      if (id === 'quickfind') {
        // Tap: the fan. Tap again: Quick Find. Hold and slide: straight to a page.
        const name = open ? label : 'More';
        return <button key={id} ref={middle} type="button" data-tour={`tab-${id}`} className="ux-tab orbit-button text-muted-foreground"
          aria-label={name} aria-haspopup="dialog" aria-expanded={open}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove}
          onPointerUp={(event) => endHold(event, true)} onPointerCancel={(event) => endHold(event, false)}
          onContextMenu={(event) => event.preventDefault()}
          onClick={(event) => {
            // detail 0: a keyboard or screen reader press, never the end of a hold.
            if (skipClick.current && event.detail !== 0) { skipClick.current = false; return; }
            if (open) { press('quickfind'); return; }
            focusFirst.current = event.detail === 0;
            setOpen(true);
          }}>
          <span className="ux-plan-button">{open ? <Icon size={26} /> : <Orbit size={28} />}</span><span className="text-caption">{name}</span>
        </button>;
      }
      const current = isCurrent(id);
      return <button key={id} data-tour={`tab-${id}`} onClick={() => press(id)} aria-label={label} aria-current={current ? 'page' : undefined}
        className={`ux-tab ${current ? 'text-primary-text' : 'text-muted-foreground'}`}>
        <span className="flex h-8 items-center justify-center"><Icon size={21} /></span><span className="text-caption">{label}</span>
      </button>;
    })}</div></nav>
    <aside className="ux-sidebar">
      <div className="mb-10 px-3">
        <img src="/brand/orbit-standalone.webp" alt="The Unsaved" width="64" height="64" className="block size-16 object-contain" />
      </div>
      <nav aria-label="Desktop primary" className="space-y-2">{[...tabs, ...extras].map(({ id, label, Icon }) => {
        const current = isCurrent(id);
        return <button key={id} onClick={() => press(id)} aria-current={current ? 'page' : undefined}
          className={`flex min-h-12 w-full items-center gap-3 rounded-md px-4 text-label ${current ? 'bg-primary-soft text-primary-text' : 'text-muted-foreground hover:bg-muted'}`}><Icon size={20} />{label}</button>;
      })}</nav>
    </aside></>;
}
