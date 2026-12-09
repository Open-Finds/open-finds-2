import { Home, CalendarDays, Bookmark, Users, Settings, Zap, type LucideIcon } from 'lucide-react';
import { PlanIcon } from './PlanIcon';
export type AppView = 'home' | 'events' | 'planner' | 'venues' | 'friends' | 'settings' | 'discover';
// Founder (4 Dec): Quick Find takes the big middle button; Create a plan takes Discover's place on the right
// (they opened the same planner). The 'discover' view still exists for old links.
type Tab = { id: AppView | 'quickfind'; label: string; Icon: LucideIcon | typeof PlanIcon };
const baseTabs: Tab[] = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'venues', label: 'Saved', Icon: Bookmark },
  { id: 'quickfind', label: 'Quick Find', Icon: Zap },
  // "Calendar", not Plans, next to Create plans (founder, 8 Dec).
  { id: 'events', label: 'Calendar', Icon: CalendarDays },
  // Two people, not +: + means save (founder, 5 Dec).
  { id: 'planner', label: 'Create plans', Icon: PlanIcon },
];
export function MainNavigation({ view, onChange, onQuickFind, centre }: { view: AppView; onChange: (view: AppView) => void; onQuickFind: () => void;
  /** MD's Settings, tracker 8: the middle button's own label and icon when Michael chose what it opens. */
  centre?: { label: string; Icon: LucideIcon | typeof PlanIcon } }) {
  const tabs = centre ? baseTabs.map(tab => tab.id === 'quickfind' ? { ...tab, ...centre } : tab) : baseTabs;
  const press = (id: Tab['id']) => id === 'quickfind' ? onQuickFind() : onChange(id);
  return <><nav className="ux-bottom reference-nav" aria-label="Primary"><div className="mx-auto flex max-w-xl items-end justify-around">{tabs.map(({ id, label, Icon }) => {
    const centre = id === 'quickfind';
    const current = id === view || (id === 'planner' && view === 'discover');
    return <button key={id} data-tour={`tab-${id}`} onClick={() => press(id)} aria-label={label} aria-current={current ? 'page' : undefined}
      className={`ux-tab ${current ? 'text-primary-text' : 'text-muted-foreground'}`}>
      <span className={centre ? 'ux-plan-button' : 'flex h-8 items-center justify-center'}><Icon size={centre ? 26 : 21} /></span><span className="text-caption">{label}</span>
    </button>;
  })}</div></nav>
    <aside className="ux-sidebar">
      <div className="mb-10 px-3">
        <img src="/brand/orbit-standalone.webp" alt="The Unsaved" width="64" height="64" className="block size-16 object-contain" />
      </div>
      <nav aria-label="Desktop primary" className="space-y-2">{[...tabs, { id: 'friends' as const, label: 'Friends', Icon: Users }, { id: 'settings' as const, label: 'Settings', Icon: Settings }].map(({ id, label, Icon }) => {
        const current = id === view || (id === 'planner' && view === 'discover');
        return <button key={id} onClick={() => press(id)} aria-current={current ? 'page' : undefined}
          className={`flex min-h-12 w-full items-center gap-3 rounded-md px-4 text-label ${current ? 'bg-primary-soft text-primary-text' : 'text-muted-foreground hover:bg-muted'}`}><Icon size={20} />{label}</button>;
      })}</nav>
    </aside></>;
}
