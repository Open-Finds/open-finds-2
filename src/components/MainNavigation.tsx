import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { Home, CalendarDays, Bookmark, Compass, Images, Settings, Zap, type LucideIcon } from 'lucide-react';
import { drawDot, drawTrail, routeThrough } from '../lib/edgeTrail';
import { EdgeCanvas, type Moment } from './EdgeCanvas';
import { PlanIcon } from './PlanIcon';
import { FRIENDS_FEED } from '../lib/features';
import { useKeyboardOpen } from '../lib/keyboard';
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
  // Shared albums (founder, 25 Dec 2026), or the friends feed; its id stays 'friends' because old 'discover' links open the planner.
  FRIENDS_FEED ? { id: 'friends', label: 'Discover', Icon: Compass } : { id: 'friends', label: 'Albums', Icon: Images },
  { id: 'settings', label: 'Settings', Icon: Settings },
];
// Phones (founder, 11 Dec): every page on one arc that spins; the page you're on sits in the orange circle.
// Pop Market joins here later.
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
function ArcWheel({ wheel, active, onChoose, custom, even = false }: { wheel: Tab[]; active: number; onChoose: (id: TabId) => void; custom?: Centre;
  /** MD's Settings, tracker 15: Michael's own menu, spaced evenly however many pages it has. */
  even?: boolean }) {
  const count = wheel.length;
  const mod = useCallback((n: number) => modOf(n, count), [count]);
  /** The short way round the wheel: from -3.5 to 3.5 with all seven pages. */
  const wrap = useCallback((n: number) => modOf(n + count / 2, count) - count / 2, [count]);
  const first = Math.max(0, active);
  const half = useHalfWidth();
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
    if (event.button === 0) drag.current = { x: event.clientX, start: position.current, moved: false };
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
    // The page they're on: back to its first screen (founder, 17 Dec; the circle used to hide the menu).
    if (by === 0 && index === active) onChoose(wheel[index].id);
    else { shoot(by); spinTo(Math.round(goal.current) + by, true); }
  };

  // Where each button sits: a wider gap beside the orange circle, then even steps to the screen edge.
  const reach = Math.min(half, 240);
  const side = Math.max(1, Math.floor(count / 2));
  // Even spacing for Michael's own menu: every page the same step apart, out to the same edges.
  const near = even ? (reach - 26) / side : reach * 0.36;
  // Three either side with all seven; fewer spread out to the same edges.
  const step = even ? near : (reach - 26 - near) / Math.max(1, side - 1);
  const place = (d: number) => {
    const far = Math.abs(d);
    const x = Math.sign(d) * (far <= 1 ? far * near : near + (far - 1) * step);
    return { x, y: TOP + 20 + SAG * (x / half) ** 2, tilt: Math.atan((2 * SAG * x) / half ** 2) };
  };

  // Pages fade out where the wheel joins up. An even number has one page right on the join, so it stays in view there.
  const join = count % 2 ? count / 2 : count / 2 + 0.5;
  const edge = `M-2 ${TOP + SAG} Q${half} ${TOP - SAG} ${half * 2 + 2} ${TOP + SAG}`;
  return <nav className="arc-nav" aria-label="Primary"
    onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => endDrag(true)} onPointerCancel={() => endDrag(false)}
    // Over a pop-up, a tap here must not move the focus: the pop-up would take it back, and could open the keyboard.
    onMouseDown={(event) => event.preventDefault()}
    onClickCapture={(event) => { if (skipClick.current) { skipClick.current = false; event.stopPropagation(); } }}>
    <svg className="arc-band" aria-hidden="true">
      <path className="arc-fill" d={`${edge} V300 H-2 Z`} />
    </svg>
    {shooting && <EdgeCanvas moment={shooting} className="" />}
    <span className="arc-circle" aria-hidden="true" />
    {wheel.map((tab) => face(tab, custom)).map(({ id, label, short, Icon, named }, index) => {
      const d = wrap(index - pos);
      const { x, y, tilt } = place(d);
      const centre = Math.max(0, 1 - Math.abs(d));
      return <button key={id} type="button" aria-label={label} aria-current={index === active ? 'page' : undefined}
        data-centre={Math.abs(d) < 0.5 || undefined} className="arc-item" onClick={() => pick(index)}
        style={{ left: half + x, top: y, opacity: Math.min(1, (join - Math.abs(d)) * 2), transform: `rotate(${tilt}rad)`, '--arc-centre': centre } as CSSProperties}>
        <Icon size={21} /><span className={named && Math.abs(d) >= 0.5 ? 'truncate' : undefined} style={named && Math.abs(d) >= 0.5 ? { maxWidth: Math.min(step, near) - 4 } : undefined}>{Math.abs(d) < 0.5 ? label : short ?? label}</span>
      </button>;
    })}
  </nav>;
}

/**
 * MD's Settings, tracker 39: the menu without the spin. 'static': every page stays where it is and the page you're on is
 * coloured. 'middle': the middle page stays in the orange circle while the rest turn round it, with the page you're on
 * just right of the circle. Same arc and spacing as the usual wheel.
 */
function MdArcWheel({ wheel, active, onChoose, custom, motion }: { wheel: Tab[]; active: number; onChoose: (id: TabId) => void; custom?: Centre; motion: 'static' | 'middle' }) {
  const half = useHalfWidth();
  const count = wheel.length;
  const centre = Math.floor(count / 2);
  const ring = wheel.map((_, i) => i).filter(i => i !== centre);
  const left = Math.ceil(ring.length / 2);
  const [offset, setOffset] = useState(0);
  const drag = useRef<{ x: number } | null>(null);
  const skipClick = useRef(false);
  // The page you're on turns to just right of the circle ('middle'), unless it's the circle's own page.
  useEffect(() => {
    if (motion !== 'middle' || active < 0 || active === centre) return;
    setOffset(modOf(ring.indexOf(active) - left, ring.length));
  }, [motion, active, centre, left, ring.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const reach = Math.min(half, 240);
  const side = Math.max(1, Math.max(left, ring.length - left));
  const stepPx = (reach - 26) / side;
  /** Slot -side…-1, 1…side, or 0 for the circle. */
  const slotOf = (index: number): number => {
    if (motion === 'static') return index - centre;
    if (index === centre) return 0;
    const at = modOf(ring.indexOf(index) - offset, ring.length);
    return at < left ? at - left : at - left + 1;
  };
  const place = (d: number) => {
    const x = d * stepPx;
    return { x, y: TOP + 20 + SAG * (x / half) ** 2, tilt: Math.atan((2 * SAG * x) / half ** 2) };
  };
  const turn = (by: number) => {
    if (motion !== 'middle' || !by) return;
    const next = modOf(offset + by, ring.length);
    setOffset(next);
    onChoose(wheel[ring[modOf(next + left, ring.length)]].id);
  };
  const edge = `M-2 ${TOP + SAG} Q${half} ${TOP - SAG} ${half * 2 + 2} ${TOP + SAG}`;
  return <nav className="arc-nav" aria-label="Primary" data-motion={motion}
    onPointerDown={(event) => { skipClick.current = false; if (motion === 'middle' && event.button === 0) drag.current = { x: event.clientX }; }}
    onPointerUp={(event) => {
      const held = drag.current;
      drag.current = null;
      if (!held) return;
      const dx = event.clientX - held.x;
      if (Math.abs(dx) < STEP_PX / 2) return;
      skipClick.current = true;
      turn(dx < 0 ? 1 : -1);
    }}
    onPointerCancel={() => { drag.current = null; }}
    onMouseDown={(event) => event.preventDefault()}
    onClickCapture={(event) => { if (skipClick.current) { skipClick.current = false; event.stopPropagation(); } }}>
    <svg className="arc-band" aria-hidden="true">
      <path className="arc-fill" d={`${edge} V300 H-2 Z`} />
    </svg>
    <span className="arc-circle" aria-hidden="true" />
    {wheel.map((tab) => face(tab, custom)).map(({ id, label, short, Icon, named }, index) => {
      const d = slotOf(index);
      const { x, y, tilt } = place(d);
      const inCircle = d === 0;
      return <button key={id} type="button" aria-label={label} aria-current={index === active ? 'page' : undefined}
        data-centre={inCircle || undefined} data-current={index === active || undefined} className="arc-item md-arc-item"
        onClick={() => {
          const by = d > 0 ? d - 1 : d;
          if (motion === 'middle' && !inCircle && index !== active && by) turn(by);
          else onChoose(id);
        }}
        style={{ left: half + x, top: y, transform: `rotate(${tilt}rad)`, '--arc-centre': inCircle ? 1 : 0 } as CSSProperties}>
        <Icon size={21} /><span className={named && !inCircle ? 'truncate' : undefined} style={named && !inCircle ? { maxWidth: stepPx - 4 } : undefined}>{inCircle ? label : short ?? label}</span>
      </button>;
    })}
  </nav>;
}

export function MainNavigation({ view, onChange, onQuickFind, quickFindOpen = false, centre, pages, motion = 'moving' }: {
  view: AppView; onChange: (view: AppView) => void; onQuickFind: () => void; quickFindOpen?: boolean; centre?: Centre;
  /** MD's Settings, tracker 39: how the phone menu moves. */
  motion?: 'moving' | 'middle' | 'static';
  /** MD's Settings, tracker 15: the phone menu's pages, in order, with their names. Undefined: the usual seven. */
  pages?: { id: TabId; label?: string }[];
}) {
  useKeyboardOpen();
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
  const activeIndex = wheel.findIndex(({ id }) => quickFindOpen ? id === 'quickfind' : isCurrent(id));
  return <>
    {motion === 'moving'
      ? <ArcWheel key={key} wheel={wheel} active={activeIndex} onChoose={press} custom={wheelCentre} even={!!pages} />
      : <MdArcWheel key={key + motion} wheel={wheel} active={activeIndex} onChoose={press} custom={wheelCentre} motion={motion} />}
    <aside className="ux-sidebar">
      <div className="mb-10 px-3">
        <img src="/brand/orbit-standalone.webp" alt="The Unsaved" width="64" height="64" className="block size-16 object-contain" />
      </div>
      <nav aria-label="Desktop primary" className="space-y-2">{[...tabs, ...extras].map((tab) => face(tab, centre)).map(({ id, label, Icon }) => {
        const current = isCurrent(id);
        return <button key={id} onClick={() => press(id)} aria-current={current ? 'page' : undefined}
          className={`flex min-h-12 w-full items-center gap-3 rounded-md px-4 text-label ${current ? 'bg-primary-soft text-primary-text' : 'text-muted-foreground hover:bg-muted'}`}><Icon size={20} />{label}</button>;
      })}</nav>
    </aside></>;
}
