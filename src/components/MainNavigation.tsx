import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { Home, CalendarDays, Bookmark, Users, Settings, Zap, type LucideIcon } from 'lucide-react';
import { drawDot, drawTrail, routeThrough } from '../lib/edgeTrail';
import { EdgeCanvas, type Moment } from './EdgeCanvas';
import { PlanIcon } from './PlanIcon';
export type AppView = 'home' | 'events' | 'planner' | 'venues' | 'friends' | 'settings' | 'discover';
// Founder (4 Dec): Quick Find takes the big middle button; Create a plan takes Discover's place on the right
// (they opened the same planner). The 'discover' view still exists for old links.
export type TabId = AppView | 'quickfind';
/** `short` is the name on the phone wheel, where seven have to fit side by side. */
type Tab = { id: TabId; label: string; short?: string; Icon: LucideIcon | typeof PlanIcon; /** Michael's own name: cut short at the sides if it doesn't fit. */ named?: boolean };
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
/** Every page with its icon (MD's Settings, tracker 15, picks from these). */
export const PAGE_TABS: Tab[] = [...tabs, ...extras];
const usualWheel: Tab[] = ORDER.map((id) => PAGE_TABS.find((tab) => tab.id === id)!);
const SPIN_MS = 220;
/** How far a thumb moves for one page. */
const STEP_PX = 62;
const SLOP_PX = 8;
/** The arc, in px from the top of the menu: its highest point, and how much lower the screen edges are. */
const TOP = 16;
const SAG = 30;

const modOf = (n: number, count: number) => ((n % count) + count) % count;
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

/** How far the canvas starts above the menu (.arc-nav > canvas). */
const ABOVE = 20;
const SHOT_S = 0.9;
const LINE_PX = 4;
/** Each turn of the wheel: an orange line grows from the circle to the edge of the screen, the way they swiped, then
 * disappears from the circle outwards. The purple dot overtakes it on the way. */
const shootOut = (way: 1 | -1): Moment => (ctx, seconds, width, _height, colour) => {
  const p = seconds / SHOT_S;
  if (p >= 1) return false;
  const half = width / 2;
  const route = routeThrough(Array.from({ length: 41 }, (_, i): [number, number] => {
    const out = i / 40;
    return [half + way * half * out, ABOVE + TOP + SAG * out ** 2];
  }));
  const end = route.length + 4;
  ctx.strokeStyle = colour('--primary');
  drawTrail(ctx, route, end * Math.max(0, (p - 0.55) / 0.45), end * Math.min(1, p / 0.55), LINE_PX, false);
  const dot = (p - 0.1) * route.length * 2.4;
  // Once its trail no longer shows on the far side of the circle.
  if (dot > 10) drawDot(ctx, route, dot, colour('--ai'), LINE_PX);
  return true;
};

/** MD's Settings, tracker 8: Quick Find's own label and icon when Michael chose what it opens. */
type Centre = { label: string; Icon: Tab['Icon'] };
const face = (tab: Tab, centre?: Centre): Tab => centre && tab.id === 'quickfind' ? { ...tab, short: undefined, ...centre } : tab;

/** `active` is -1 when the page you're on isn't in the menu (only with MD's Settings, tracker 15): the wheel stays where it is. */
function ArcWheel({ wheel, active, onChoose, custom }: { wheel: Tab[]; active: number; onChoose: (id: TabId) => void; custom?: Centre }) {
  const count = wheel.length;
  const mod = useCallback((n: number) => modOf(n, count), [count]);
  /** The short way round the wheel: from -3.5 to 3.5 with all seven pages. */
  const wrap = useCallback((n: number) => modOf(n + count / 2, count) - count / 2, [count]);
  const first = Math.max(0, active);
  const half = useHalfWidth();
  const [folded, setFolded] = useState(false);
  const [shot, setShot] = useState<{ way: 1 | -1 } | null>(null);
  const shooting = useMemo(() => shot && shootOut(shot.way), [shot]);
  const [pos, setPosState] = useState(first);
  const position = useRef(first);
  const goal = useRef(first);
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
        if (now >= 0 && !drag.current && goal.current !== now) spinTo(goal.current + wrap(now - goal.current), false);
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
  }, [setPos, wheel, mod, wrap]);
  useEffect(() => () => { cancelAnimationFrame(frame.current); window.clearTimeout(settle.current); }, []);
  // The page changed some other way (Back, a button on the page): the wheel follows.
  useEffect(() => {
    if (active >= 0 && !drag.current && mod(goal.current) !== active) spinTo(goal.current + wrap(active - goal.current), false);
  }, [active, spinTo, mod, wrap]);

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
  /** Turning on to a page further right moves the icons, and the thumb, to the left. */
  const shoot = (steps: number) => { if (steps) setShot({ way: steps > 0 ? -1 : 1 }); };
  const endDrag = (choose: boolean) => {
    const held = drag.current;
    drag.current = null;
    if (!held?.moved) return;
    skipClick.current = true;
    const base = Math.round(held.start);
    const turned = position.current - base;
    // A short swipe still counts as one page.
    const steps = Math.round(turned) || (Math.abs(turned) > 0.25 ? Math.sign(turned) : 0);
    if (choose) shoot(steps);
    spinTo(choose ? base + steps : base, choose);
  };
  const pick = (index: number) => {
    const by = wrap(index - mod(goal.current));
    // Already in the middle: go to the top of that page, as the old menu did.
    if (by === 0 && index === active) onChoose(wheel[index].id);
    else { shoot(by); spinTo(Math.round(goal.current) + by, true); }
  };

  // Where each button sits: a wider gap beside the orange circle, then even steps to the screen edge.
  const reach = Math.min(half, 240);
  const near = reach * 0.36;
  // Three either side with all seven; fewer spread out to the same edges.
  const step = (reach - 26 - near) / Math.max(1, Math.floor(count / 2) - 1);
  const place = (d: number) => {
    const far = Math.abs(d);
    const x = Math.sign(d) * (far <= 1 ? far * near : near + (far - 1) * step);
    return { x, y: TOP + 20 + SAG * (x / half) ** 2, tilt: Math.atan((2 * SAG * x) / half ** 2) };
  };

  // Pages fade out where the wheel joins up. An even number has one page right on the join, so it stays in view there.
  const join = count % 2 ? count / 2 : count / 2 + 0.5;
  const edge = `M-2 ${TOP + SAG} Q${half} ${TOP - SAG} ${half * 2 + 2} ${TOP + SAG}`;
  return <nav className="arc-nav" aria-label="Primary" data-folded={folded || undefined}
    onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => endDrag(true)} onPointerCancel={() => endDrag(false)}
    // Over a pop-up, a tap here must not move the focus: the pop-up would take it back, and could open the keyboard.
    onMouseDown={(event) => event.preventDefault()}
    onClickCapture={(event) => { if (skipClick.current) { skipClick.current = false; event.stopPropagation(); } }}>
    {!folded && <>
      <svg className="arc-band" aria-hidden="true">
        <path className="arc-fill" d={`${edge} V300 H-2 Z`} />
      </svg>
      {shooting && <EdgeCanvas moment={shooting} className="" />}
    </>}
    <span className="arc-circle" aria-hidden="true">{folded && <img src="/brand/supplied/icon-mono-white.svg" alt="" width="58" height="58" />}</span>
    {!folded && wheel.map((tab) => face(tab, custom)).map(({ id, label, short, Icon, named }, index) => {
      const d = wrap(index - pos);
      const { x, y, tilt } = place(d);
      const centre = Math.max(0, 1 - Math.abs(d));
      return <button key={id} type="button" data-tour={`tab-${id}`} aria-label={label} aria-current={index === active ? 'page' : undefined}
        data-centre={Math.abs(d) < 0.5 || undefined} className="arc-item" onClick={() => pick(index)}
        style={{ left: half + x, top: y, opacity: Math.min(1, (join - Math.abs(d)) * 2), transform: `rotate(${tilt}rad)`, '--arc-centre': centre } as CSSProperties}>
        <Icon size={21} /><span className={named && Math.abs(d) >= 0.5 ? 'truncate' : undefined} style={named && Math.abs(d) >= 0.5 ? { maxWidth: Math.min(step, near) - 4 } : undefined}>{Math.abs(d) < 0.5 ? label : short ?? label}</span>
      </button>;
    })}
    <button type="button" className="arc-toggle" aria-expanded={!folded} aria-label={folded ? 'Show menu' : 'Hide menu'} onClick={() => { setFolded(!folded); setShot(null); }} />
  </nav>;
}

export function MainNavigation({ view, onChange, onQuickFind, quickFindOpen = false, centre, pages }: {
  view: AppView; onChange: (view: AppView) => void; onQuickFind: () => void; quickFindOpen?: boolean; centre?: Centre;
  /** MD's Settings, tracker 15: the phone menu's pages, in order, with their names. Undefined: the usual seven. */
  pages?: { id: TabId; label?: string }[];
}) {
  const press = (id: TabId) => id === 'quickfind' ? onQuickFind() : onChange(id);
  const isCurrent = (id: TabId) => id === view || (id === 'planner' && view === 'discover');
  const key = pages ? JSON.stringify(pages) : '';
  const wheel = useMemo(() => !key ? usualWheel : (JSON.parse(key) as { id: TabId; label?: string }[]).map(({ id, label }) => {
    const tab = PAGE_TABS.find((item) => item.id === id)!;
    return label ? { ...tab, label, short: undefined, named: true } : tab;
  }), [key]);
  // Michael's own name for the middle button's page wins over the one it gets from what it opens.
  const named = pages?.find(({ id }) => id === 'quickfind')?.label;
  const wheelCentre = centre && named ? { ...centre, label: named } : centre;
  return <>
    <ArcWheel key={key} wheel={wheel} active={wheel.findIndex(({ id }) => quickFindOpen ? id === 'quickfind' : isCurrent(id))} onChoose={press} custom={wheelCentre} />
    <aside className="ux-sidebar">
      <div className="mb-10 px-3">
        <img src="/brand/orbit-standalone.webp" alt="The Unsaved" width="64" height="64" className="block size-16 object-contain" />
      </div>
      <nav aria-label="Desktop primary" className="space-y-2">{[...tabs, ...extras].map((tab) => face(tab, centre)).map(({ id, label, Icon }) => {
        const current = isCurrent(id);
        return <button key={id} data-tour={`tab-${id}`} onClick={() => press(id)} aria-current={current ? 'page' : undefined}
          className={`flex min-h-12 w-full items-center gap-3 rounded-md px-4 text-label ${current ? 'bg-primary-soft text-primary-text' : 'text-muted-foreground hover:bg-muted'}`}><Icon size={20} />{label}</button>;
      })}</nav>
    </aside></>;
}
