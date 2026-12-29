import { CloseUpList } from '../CloseUpList';
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Bookmark, CalendarDays, ChevronRight, Clock, MoreHorizontal, Route, Search, Shuffle, Trash2, type LucideIcon } from 'lucide-react';
import { mapsDirectionsUrl, mapsPlace } from '../../lib/maps';
import { NO_PLACE, venueKey, type DraftStop } from '../../lib/planner';
import { dayHeading } from '../../lib/planDays';
import { suburbOf } from '../../lib/suburbs';
import type { SavedVenue } from '../../lib/supabase';
import { formatTime } from '../../lib/time';
import { useDragOrder } from '../../lib/useDragOrder';
import { DAY_STOPS, type DayPlan } from '../../lib/trip';
import { cn } from '../../lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { PlaceThumb, SectionTitle, TextButton } from './Calm';

export type Way = 'random' | 'saved' | 'own';
const WAYS: { way: Way; Icon: LucideIcon; title: string; hint: string; short: string }[] = [
  { way: 'random', Icon: Shuffle, title: 'Surprise me', hint: 'We pick from your saved places', short: 'Surprise me' },
  { way: 'saved', Icon: Bookmark, title: 'My saved places', hint: 'Search or browse your saves', short: 'Saved' },
  { way: 'own', Icon: Search, title: 'Search on Maps', hint: 'Any place or home address', short: 'Search' },
];
const places = (n: number) => `${n} ${n === 1 ? 'place' : 'places'}`;

/** The plan's days side by side: tap a day on top, or swipe (founder, 22 Dec). Only as tall as the day in view. */
export function PlanDays({ days, open, date, rawOf, onOpen, onWay, onTime, onMenu, onMove }: {
  days: DayPlan[]; open: number; date: string | null; rawOf: (s: DraftStop) => SavedVenue | undefined;
  onOpen: (day: number) => void; onWay: (way: Way) => void; onTime: (stop: DraftStop) => void; onMenu: (stop: DraftStop) => void;
  /** A stop of the open day, held and dragged to another place in it. */
  onMove: (from: number, to: number) => void;
}) {
  const drag = useDragOrder(onMove, (i) => { const stop = days[open]?.stops[i]; if (stop) onMenu(stop); });
  const tabs = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  // The day a tapped tab is scrolling to: the days passed on the way must not open.
  const heading = useRef<{ day: number; timer: number } | null>(null);
  const settle = () => { if (heading.current) { window.clearTimeout(heading.current.timer); heading.current = null; } };
  useEffect(() => settle, []);
  const inView = () => { const el = row.current; return el?.clientWidth ? Math.min(days.length - 1, Math.max(0, Math.round(el.scrollLeft / (el.scrollWidth / days.length)))) : null; };
  const first = useRef(true);
  useEffect(() => {
    const tab = tabs.current?.children[open] as HTMLElement | undefined;
    if (tabs.current && tab) tabs.current.scrollLeft = tab.offsetLeft - (tabs.current.clientWidth - tab.clientWidth) / 2;
    const el = row.current; const page = el?.children[open] as HTMLElement | undefined;
    const calm = first.current || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    first.current = false;
    if (!el || !page || inView() === open) return;
    settle();
    heading.current = { day: open, timer: window.setTimeout(settle, 900) };
    el.scrollTo?.({ left: page.offsetLeft, behavior: calm ? 'auto' : 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the open day or the number of days changes
  }, [open, days.length]);
  useEffect(() => {
    const page = row.current?.children[open] as HTMLElement | undefined;
    if (!page) return;
    const measure = () => setHeight(page.offsetHeight || undefined);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    watch.observe(page);
    return () => watch.disconnect();
  }, [open, days.length]);
  const onScroll = () => {
    const now = inView();
    if (now === null) return;
    if (heading.current) { if (now === heading.current.day) settle(); return; }
    if (now !== open) onOpen(now);
  };

  const stopRow = (s: DraftStop, i: number) => {
    const where = s.name === NO_PLACE ? '' : suburbOf(s.address) ?? (s.address !== s.name ? s.address : '');
    return <li key={venueKey(s)} {...drag.row(i)} className={cn('relative flex min-h-[68px] select-none items-center gap-3 border-b border-border py-2 [-webkit-touch-callout:none]', drag.held === i && 'z-10 rounded-md border-transparent bg-muted shadow-2')}>
      <PlaceThumb category={s.category} raw={rawOf(s)} />
      <button type="button" className="min-h-[52px] min-w-0 flex-1 text-left" onClick={() => onTime(s)}>
        <span className="block truncate text-label">{s.name}</span> <span className="block truncate text-small text-muted-foreground"><span className="font-semibold tabular-nums text-info">{s.timeSet && s.time ? formatTime(s.time) : 'Add time'}</span>{where && ` · ${where}`}</span>
      </button>
      <button type="button" data-still className="-mr-2 grid size-11 shrink-0 place-items-center" aria-label={`More for ${s.name}`} onClick={() => onMenu(s)}><MoreHorizontal size={22} aria-hidden /></button>
    </li>;
  };
  const page = (stops: DraftStop[]) => {
    if (!stops.length) return <>
      <h2 className="plain-title pt-4 text-subheading">How do you want to fill this day?</h2>
      {WAYS.map(({ way, Icon, title, hint }) => <button key={way} type="button" className="flex min-h-[68px] w-full items-center gap-3 border-b border-border py-2 text-left" onClick={() => onWay(way)}>
        <span className="grid size-12 shrink-0 place-items-center rounded-md bg-muted text-info" aria-hidden><Icon size={20} /></span>
        <span className="min-w-0 flex-1"><span className="block text-label">{title}</span> <span className="block text-small text-muted-foreground">{hint}</span></span>
        <ChevronRight size={20} className="shrink-0 text-info" aria-hidden /></button>)}
    </>;
    const route = mapsDirectionsUrl(stops.map(mapsPlace));
    return <>
      <div className="flex min-h-11 items-center justify-between gap-3 text-small text-muted-foreground"><span className="tabular-nums">{stops.length} of {DAY_STOPS} places</span>
        {route && <a href={route} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-label text-info"><Route size={18} aria-hidden />Directions</a>}</div>
      <CloseUpList ordered label="Itinerary stops">{stops.map(stopRow)}</CloseUpList>
      {stops.length > 1 && <p className="pt-2 text-small text-muted-foreground">Hold a place and drag it to change the order.</p>}
      {stops.length < DAY_STOPS ? <><SectionTitle>Add more</SectionTitle>
        <div className="flex flex-wrap justify-between gap-x-3">{WAYS.map(({ way, Icon, short }) => <TextButton key={way} icon={<Icon size={18} aria-hidden />} onClick={() => onWay(way)}>{short}</TextButton>)}</div></>
        : <p className="pt-3 text-muted-foreground">This day is full.</p>}
    </>;
  };
  if (days.length === 1) return page(days[0].stops);
  return <>
    <div ref={tabs} role="group" aria-label="Days" className="relative flex overflow-x-auto border-b border-border [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{days.map((d, i) => {
      const [label, when] = dayHeading(date, i + 1).split(' · ');
      return <button key={i} type="button" aria-pressed={i === open} aria-label={`${label}${when ? `, ${when}` : ''}, ${d.stops.length ? places(d.stops.length) : 'empty'}`} onClick={() => onOpen(i)}
        className={cn('min-h-[52px] min-w-20 flex-1 border-b-[3px] px-2 py-1.5 text-center', i === open ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground')}>
        <span className={cn('block whitespace-nowrap text-label', i !== open && 'font-normal')}>{when ? when.split(' ').slice(0, 2).join(' ') : label}</span>
        <span className="block whitespace-nowrap text-xs tabular-nums text-muted-foreground">{d.stops.length ? places(d.stops.length) : 'Empty'}</span>
      </button>;
    })}</div>
    <div ref={row} onScroll={onScroll} onTouchStart={settle} style={{ height }}
      className="relative flex snap-x snap-mandatory items-start overflow-x-auto overflow-y-hidden overscroll-x-contain transition-[height] duration-200 [scrollbar-width:none] motion-reduce:transition-none [&::-webkit-scrollbar]:hidden">
      {days.map((d, i) => <section key={i} aria-label={dayHeading(date, i + 1)} className="w-full shrink-0 snap-center snap-always px-0.5 pb-1" {...(i === open ? {} : { inert: '', 'aria-hidden': true })}>{page(d.stops)}</section>)}
    </div>
  </>;
}

const optionRow = 'flex min-h-[50px] w-full items-center gap-3 border-b border-border text-left last:border-b-0';

/** What the dots on a stop open: its time, its place in the day, another day, or taking it out. */
export function StopMenu({ stop, index, total, days, onClose, onTime, onShift, onMove, onMoveOther, onRemove }: {
  stop: DraftStop; index: number; total: number;
  /** The other days it can go to. A long trip has one line that opens the list instead. */
  days: { day: number; label: string; full: boolean }[];
  onClose: () => void; onTime: () => void; onShift: (delta: number) => void; onMove: (day: number) => void; onMoveOther: () => void; onRemove: () => void;
}) {
  const option = (Icon: LucideIcon, label: string, act: () => void, disabled = false) => <button key={label} type="button" className={optionRow} disabled={disabled} onClick={act}><Icon size={20} className="shrink-0 text-info" aria-hidden />{label}</button>;
  return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}><DialogContent className="max-w-sm">
    <DialogHeader><DialogTitle className="plain-title [overflow-wrap:anywhere]">{stop.name}</DialogTitle><DialogDescription className={stop.address && stop.address !== stop.name ? '' : 'sr-only'}>{stop.address || 'Change this stop.'}</DialogDescription></DialogHeader>
    <div>
      {option(Clock, stop.timeSet ? `Change time (${formatTime(stop.time)})` : 'Add time', onTime)}
      {index > 0 && option(ArrowUp, 'Move earlier', () => onShift(-1))}
      {index < total - 1 && option(ArrowDown, 'Move later', () => onShift(1))}
      {days.length <= 3 ? days.map((d) => option(CalendarDays, d.full ? `${d.label} is full` : `Move to ${d.label}`, () => onMove(d.day), d.full)) : option(CalendarDays, 'Move to another day', onMoveOther)}
      <button type="button" className={cn(optionRow, 'text-destructive-text')} onClick={onRemove}><Trash2 size={20} className="shrink-0" aria-hidden />Remove</button>
    </div>
  </DialogContent></Dialog>;
}

/** A stop's time. `onSave` gives back what's wrong, if anything: times stay in order down the day (founder, 20 Dec). */
export function TimeWindow({ stop, onClose, onSave }: { stop: DraftStop; onClose: () => void; onSave: (time: string) => string }) {
  const [time, setTime] = useState(stop.timeSet ? stop.time : '');
  const [problem, setProblem] = useState('');
  const save = (value: string) => { const wrong = onSave(value); if (wrong) setProblem(wrong); else onClose(); };
  return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}><DialogContent className="max-w-sm">
    <DialogHeader><DialogTitle className="plain-title">{stop.timeSet ? 'Change time' : 'Add time'}</DialogTitle><DialogDescription className="[overflow-wrap:anywhere]">{stop.name}</DialogDescription></DialogHeader>
    <input type="time" aria-label={`Time for ${stop.name}`} className="ux-field w-full" value={time} onChange={(e) => { setTime(e.target.value); setProblem(''); }}
      onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* the phone opens its own */ } }} />
    {problem && <p role="alert" className="text-small text-destructive-text">{problem}</p>}
    <button type="button" className="btn-primary w-full" onClick={() => (time ? save(time) : setProblem('Pick a time first.'))}>Save time</button>
    {stop.timeSet && <TextButton className="justify-center" onClick={() => save('')}>Remove time</TextButton>}
  </DialogContent></Dialog>;
}
