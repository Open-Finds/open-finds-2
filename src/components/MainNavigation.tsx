import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { Home, CalendarDays, Bookmark, Users, Settings, Zap, type LucideIcon } from 'lucide-react';
import { PlanIcon } from './PlanIcon';
export type AppView = 'home' | 'events' | 'planner' | 'venues' | 'friends' | 'settings' | 'discover';
// Founder (4 Dec): Quick Find takes the big middle button; Create a plan takes Discover's place on the right
// (they opened the same planner). The 'discover' view still exists for old links.
type TabId = AppView | 'quickfind';
/** `short` is the name on the phone wheel, where seven have to fit side by side. */
type Tab = { id: TabId; label: string; short?: string; Icon: LucideIcon | typeof PlanIcon };
const tabs: Tab[] = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'venues', label: 'Saved', Icon: Bookmark },
  { id: 'quickfind', label: 'Quick Find', short: 'Find', Icon: Zap },
  // "Calendar", not Plans, next to Create plans (founder, 8 Dec).
  { id: 'events', label: 'Calendar', Icon: CalendarDays },
  // Two people, not +: + means save (founder, 5 Dec).
  { id: 'planner', label: 'Create plans', short: 'Create', Icon: PlanIcon },
];
const extras: Tab[] = [
  { id: 'friends', label: 'Friends', Icon: Users },
  { id: 'settings', label: 'Settings', Icon: Settings },
];
// Phones (founder, 11 Dec): every page on one arc that spins; the page you're on sits in the orange circle.
// Pop Market and Discover join here later.
// Left to right, in the founder's order: Home starts in the middle, with three pages either side.
const ORDER: TabId[] = ['friends', 'planner', 'events', 'home', 'quickfind', 'venues', 'settings'];
const wheel: Tab[] = ORDER.map((id) => [...tabs, ...extras].find((tab) => tab.id === id)!);
const COUNT = wheel.length;
const SPIN_MS = 220;
/** How far a thumb moves for one page. */
const STEP_PX = 62;
const SLOP_PX = 8;
/** The arc, in px from the top of the menu: its highest point, and how much lower the screen edges are. */
const TOP = 16;
const SAG = 30;

const mod = (n: number) => ((n % COUNT) + COUNT) % COUNT;
/** The short way round the wheel, from -3.5 to 3.5. */
const wrap = (n: number) => mod(n + COUNT / 2) - COUNT / 2;
const lessMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

function useHalfWidth() {
  const [half, setHalf] = useState(() => (document.documentElement.clientWidth || window.innerWidth) / 2);
  useEffect(() => {
    const measure = () => setHalf((document.documentElement.clientWidth || window.innerWidth) / 2);
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  return half;
}

/** A torn strip of paint ending in >>, like the orange-to-purple strip along the bottom of the cards. */
const PaintArrow = () => <svg width="108" height="22" viewBox="0 0 108 22">
  <defs><linearGradient id="arc-paint" gradientUnits="userSpaceOnUse" x2="108"><stop className="arc-orange" /><stop className="arc-purple" offset="1" /></linearGradient></defs>
  <path fill="url(#arc-paint)" d="M0 8 7 5.5 11 9 22 6.5 28 9 39 6 46 9.5 58 6.5 64 9.5 75 6 84 8.5 82 14.5 77 16.5 70 13.5 61 16 50 13.5 40 16.5 33 13 20 16 12 13.5 3 16.5Z M83 4 88.5 3 97 11 87.5 19 82 17.5 90 11.3Z M93 4 98.5 3 107 11 97.5 19 92 17.5 100 11.3Z" />
</svg>;

function ArcWheel({ active, onChoose }: { active: number; onChoose: (id: TabId) => void }) {
  const half = useHalfWidth();
  const [folded, setFolded] = useState(false);
  const [pos, setPosState] = useState(active);
  const position = useRef(active);
  const goal = useRef(active);
  const frame = useRef(0);
  const settle = useRef(0);
  const drag = useRef<{ x: number; start: number; moved: boolean } | null>(null);
  const skipClick = useRef(false);
  const latest = useRef({ active, onChoose });
  latest.current = { active, onChoose };

  const setPos = useCallback((next: number) => { position.current = next; setPosState(next); }, []);
  const spinTo = useCallback((target: number, choose: boolean) => {
    cancelAnimationFrame(frame.current);
    window.clearTimeout(settle.current);
    const from = position.current;
    goal.current = target;
    const done = () => {
      const index = mod(target);
      goal.current = index;
      setPos(index);
      if (!choose || index === latest.current.active) return;
      latest.current.onChoose(wheel[index].id);
      // The page did not change (an unsaved plan asked first): go back to where they are.
      settle.current = window.setTimeout(() => {
        const now = latest.current.active;
        if (!drag.current && goal.current !== now) spinTo(goal.current + wrap(now - goal.current), false);
      }, 500);
    };
    if (lessMotion()) { done(); return; }
    let began: number | undefined;
    const tick = (now: number) => {
      began ??= now;
      const t = (now - began) / SPIN_MS;
      if (t >= 1) { done(); return; }
      setPos(from + (target - from) * (1 - (1 - t) ** 3));
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [setPos]);
  useEffect(() => () => { cancelAnimationFrame(frame.current); window.clearTimeout(settle.current); }, []);
  // The page changed some other way (Back, a button on the page): the wheel follows.
  useEffect(() => {
    if (!drag.current && mod(goal.current) !== active) spinTo(goal.current + wrap(active - goal.current), false);
  }, [active, spinTo]);

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    skipClick.current = false;
    if (event.button === 0 && !folded) drag.current = { x: event.clientX, start: position.current, moved: false };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const held = drag.current;
    if (!held) return;
    const dx = event.clientX - held.x;
    if (!held.moved) {
      if (Math.abs(dx) < SLOP_PX) return;
      held.moved = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      cancelAnimationFrame(frame.current);
      window.clearTimeout(settle.current);
    }
    setPos(held.start - dx / STEP_PX);
  };
  const endDrag = (choose: boolean) => {
    const held = drag.current;
    drag.current = null;
    if (!held?.moved) return;
    skipClick.current = true;
    const base = Math.round(held.start);
    const turned = position.current - base;
    // A short swipe still counts as one page.
    const steps = Math.round(turned) || (Math.abs(turned) > 0.25 ? Math.sign(turned) : 0);
    spinTo(choose ? base + steps : base, choose);
  };
  const turn = (by: number) => spinTo(Math.round(goal.current) + by, true);
  const pick = (index: number) => {
    const by = wrap(index - mod(goal.current));
    // Already in the middle: go to the top of that page, as the old menu did.
    if (by === 0 && index === active) onChoose(wheel[index].id); else turn(by);
  };

  // Where each button sits: a wider gap beside the orange circle, then even steps to the screen edge.
  const reach = Math.min(half, 240);
  const near = reach * 0.36;
  const step = (reach - 26 - near) / 2;
  const place = (d: number) => {
    const far = Math.abs(d);
    const x = Math.sign(d) * (far <= 1 ? far * near : near + (far - 1) * step);
    return { x, y: TOP + 20 + SAG * (x / half) ** 2, tilt: Math.atan((2 * SAG * x) / half ** 2) };
  };

  const edge = `M-2 ${TOP + SAG} Q${half} ${TOP - SAG} ${half * 2 + 2} ${TOP + SAG}`;
  // The same curve carried on past both edges, so the paint strip starts and ends out of sight.
  const wide = half + 70;
  const dip = SAG * (wide / (half + 2)) ** 2;
  const run = { offsetPath: `path("M-70 ${TOP + dip} Q${half} ${TOP - dip} ${half + wide} ${TOP + dip}")` };
  return <nav className="arc-nav" aria-label="Primary" data-folded={folded || undefined}
    onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => endDrag(true)} onPointerCancel={() => endDrag(false)}
    onClickCapture={(event) => { if (skipClick.current) { skipClick.current = false; event.stopPropagation(); } }}>
    {!folded && <>
      <svg className="arc-band" aria-hidden="true">
        <path className="arc-fill" d={`${edge} V300 H-2 Z`} />
      </svg>
      {/* Once each way when the menu appears, to show it spins. */}
      <span className="arc-runner" data-way="right" style={run} aria-hidden="true"><PaintArrow /></span>
      <span className="arc-runner" data-way="left" style={run} aria-hidden="true"><PaintArrow /></span>
    </>}
    <span className="arc-circle" aria-hidden="true">{folded && <img src="/brand/supplied/icon-mono-white.svg" alt="" width="58" height="58" />}</span>
    {!folded && wheel.map(({ id, label, short, Icon }, index) => {
      const d = wrap(index - pos);
      const { x, y, tilt } = place(d);
      const centre = Math.max(0, 1 - Math.abs(d));
      return <button key={id} type="button" data-tour={`tab-${id}`} aria-label={label} aria-current={index === active ? 'page' : undefined}
        data-centre={Math.abs(d) < 0.5 || undefined} className="arc-item" onClick={() => pick(index)}
        style={{ left: half + x, top: y, opacity: Math.min(1, (3.5 - Math.abs(d)) * 2), transform: `rotate(${tilt}rad)`, '--arc-centre': centre } as CSSProperties}>
        <Icon size={21} /><span>{Math.abs(d) < 0.5 ? label : short ?? label}</span>
      </button>;
    })}
    <button type="button" className="arc-toggle" aria-expanded={!folded} aria-label={folded ? 'Show menu' : 'Hide menu'} onClick={() => setFolded(!folded)} />
  </nav>;
}

export function MainNavigation({ view, onChange, onQuickFind, quickFindOpen = false }: {
  view: AppView; onChange: (view: AppView) => void; onQuickFind: () => void; quickFindOpen?: boolean;
}) {
  const press = (id: TabId) => id === 'quickfind' ? onQuickFind() : onChange(id);
  const isCurrent = (id: TabId) => id === view || (id === 'planner' && view === 'discover');
  return <>
    <ArcWheel active={wheel.findIndex(({ id }) => quickFindOpen ? id === 'quickfind' : isCurrent(id))} onChoose={press} />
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
