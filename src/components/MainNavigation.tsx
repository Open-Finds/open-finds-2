import { useEffect, useState, type CSSProperties } from 'react';
import { brandAssets } from '../lib/brand';
import { useMode } from './ThemeProvider';
import { CalendarDays, Compass, Home, Plus, Settings, type LucideIcon } from 'lucide-react';
import type { PlanIcon } from './PlanIcon';
import { useKeyboardOpen } from '../lib/keyboard';
import { ProfilePicture } from './ProfileButton';

export type AppView = 'home' | 'events' | 'planner' | 'venues' | 'friends' | 'settings' | 'discover';
type Tab = { id: AppView; label: string; /** Left out: my own picture. */ Icon?: LucideIcon };
/**
 * Four pages that never move, with Add in the middle (founder, 26 Dec 2026; it replaced the wheel of seven that turned).
 * Quick Find is on Home and in Discover, making a plan is inside Add, and what is mine (places, albums, Settings) is behind my picture, as
 * on Instagram and Facebook.
 */
const TABS: Tab[] = [
  { id: 'home', label: 'Home', Icon: Home },
  // Its id stays 'venues': old links use it. For you, and what friends are up to (founder, 27 Dec 2026).
  { id: 'venues', label: 'Discover', Icon: Compass },
  { id: 'events', label: 'Plans', Icon: CalendarDays },
  // Its id stays 'friends': old links use it.
  { id: 'friends', label: 'You' },
];
/** The button a page belongs to: making a plan is part of Plans, and Settings opens from You. */
const homeOf = (view: AppView): AppView => view === 'planner' || view === 'discover' ? 'events' : view === 'settings' ? 'friends' : view;

/** The arc, in px from the top of the menu: its highest point, and how much lower the screen edges are. */
const TOP = 16;
const SAG = 30;

function useHalfWidth() {
  const [half, setHalf] = useState(() => (document.documentElement.clientWidth || window.innerWidth) / 2);
  useEffect(() => {
    const measure = () => setHalf((document.documentElement.clientWidth || window.innerWidth) / 2);
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  return half;
}

type Props = { view: AppView; onChange: (view: AppView) => void; /** Opens the Add window, or closes it. */ onAdd: () => void; addOpen?: boolean;
  /** MD's Settings, tracker 8: another label and icon for the plus, when Michael chose what it opens. */
  addFace?: { label: string; Icon: LucideIcon | typeof PlanIcon } };

function Arc({ view, onChange, onAdd, addOpen, addFace }: Props) {
  const { label: addLabel, Icon: AddIcon } = addFace ?? { label: 'Add', Icon: Plus };
  const half = useHalfWidth(), reach = Math.min(half, 240), active = TABS.findIndex((tab) => tab.id === homeOf(view));
  const spots = [-0.81, -0.43, 0.43, 0.81].map((part): CSSProperties => {
    const x = part * reach;
    return { left: half + x, top: TOP + 20 + SAG * (x / half) ** 2, }; // On the curve, but upright: tilted words are slower to read (founder, 26 Dec 2026).
  });
  // Over a pop-up, a tap here must not move the focus: the pop-up would take it back, and could open the keyboard.
  return <nav className="arc-nav" aria-label="Primary" onMouseDown={(event) => event.preventDefault()}>
    <svg className="arc-band" aria-hidden="true"><path className="arc-fill" d={`M-2 ${TOP + SAG} Q${half} ${TOP - SAG} ${half * 2 + 2} ${TOP + SAG} V300 H-2 Z`} /></svg>
    <span aria-hidden="true" className="arc-line" style={spots[active]} />
    {TABS.flatMap(({ id, label, Icon }, i) => {
      const tab = <button key={id} type="button" aria-current={i !== active ? undefined : id === view ? 'page' : 'true'} className="arc-item" style={spots[i]} onClick={() => onChange(id)}>{Icon ? <Icon size={22} aria-hidden /> : <ProfilePicture className="menu-face" />}<span>{label}</span></button>;
      return i === 2 ? [<button key="add" type="button" aria-haspopup="dialog" aria-expanded={!!addOpen} className="arc-add" onClick={onAdd}><span className="arc-circle"><AddIcon size={addFace ? 26 : 30} aria-hidden /></span><span>{addLabel}</span></button>, tab] : [tab];
    })}
  </nav>;
}

export function MainNavigation(props: Props) {
  useKeyboardOpen();
  const mode = useMode();
  const { view, onChange, onAdd, addOpen, addFace } = props, AddIcon = addFace?.Icon ?? Plus;
  const row = (id: AppView, label: string, Icon?: LucideIcon) => {
    const current = id === (view === 'settings' ? view : homeOf(view));
    return <button key={id} type="button" onClick={() => onChange(id)} aria-current={current ? 'page' : undefined}
      className={`flex min-h-12 w-full items-center gap-3 rounded-md px-4 text-label ${current ? 'bg-card text-foreground ring-2 ring-inset ring-primary' : 'text-muted-foreground hover:bg-muted'}`}>{Icon ? <Icon size={20} aria-hidden /> : <ProfilePicture className="menu-face -mx-[3px]" />}{label}</button>;
  };
  return <>
    <Arc {...props} />
    <aside className="ux-sidebar" onMouseDown={(event) => event.preventDefault()}>
      <div className="mb-10 px-3">
        <img src={brandAssets[mode].mark} alt="The Unsaved" width="64" height="64" className="block size-16 object-contain" />
      </div>
      <nav aria-label="Desktop primary" className="flex flex-1 flex-col gap-2">
        <button type="button" className="btn-primary mb-4 w-full" aria-haspopup="dialog" aria-expanded={!!addOpen} onClick={onAdd}><AddIcon size={20} aria-hidden />{addFace?.label ?? 'Add'}</button>
        {TABS.map(({ id, label, Icon }) => row(id, label, Icon))}
        <div className="mt-auto">{row('settings', 'Settings', Settings)}</div>
      </nav>
    </aside></>;
}
