import { CloseUpList } from '../CloseUpList';
import { SwipeRow } from '../SwipeRow';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Bookmark, CalendarDays, ChevronRight, GripVertical, Navigation, Search, Shuffle, Trash2, type LucideIcon } from 'lucide-react';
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
import { ClearTime } from '../ClearTime';

export type Way = 'random' | 'saved' | 'own';
const WAYS: { way: Way; Icon: LucideIcon; title: string; hint: string; short: string }[] = [
  { way: 'random', Icon: Shuffle, title: 'Surprise me', hint: 'We pick from your saved places', short: 'Surprise me' },
  { way: 'saved', Icon: Bookmark, title: 'My saved places', hint: 'Search or browse your saves', short: 'Saved' },
  { way: 'own', Icon: Search, title: 'Search on Maps', hint: 'Any place or home address', short: 'Search' },
];
const places = (n: number) => `${n} ${n === 1 ? 'place' : 'places'}`;

/**
 * The plan's days side by side: tap a day on top. A sideways swipe belongs to the places, where it shows Remove, so it no
 * longer changes the day (founder, 29 Dec 2026). Only as tall as the day in view.
 */
export function PlanDays({ days, open, date, first: before, rawOf, onOpen, onWay, onStop, onOrder, onMove, onRemove }: {
  days: DayPlan[]; open: number; date: string | null; /** Over the places of the first day. */ first?: ReactNode; rawOf: (s: DraftStop) => SavedVenue | undefined;
  onOpen: (day: number) => void; onWay: (way: Way) => void; onStop: (stop: DraftStop) => void;
  /** The dots were tapped: up and down, for who can't drag. */
  onOrder: (stop: DraftStop) => void; onRemove: (stop: DraftStop) => void;
  /** A stop of the open day, held and dragged to another place in it. */
  onMove: (from: number, to: number) => void;
}) {
  const drag = useDragOrder(onMove, (i) => { const stop = days[open]?.stops[i]; if (stop) onStop(stop); });
  const [slid, setSlid] = useState<string | null>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  const first = useRef(true);
  useEffect(() => {
    const tab = tabs.current?.children[open] as HTMLElement | undefined;
    if (tabs.current && tab) tabs.current.scrollLeft = tab.offsetLeft - (tabs.current.clientWidth - tab.clientWidth) / 2;
    const el = row.current; const page = el?.children[open] as HTMLElement | undefined;
    const calm = first.current || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    first.current = false;
    if (!el || !page || el.scrollLeft === page.offsetLeft) return;
    el.scrollTo?.({ left: page.offsetLeft, behavior: calm ? 'auto' : 'smooth' });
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
  const stopRow = (s: DraftStop, i: number, all: DraftStop[]) => {
    const key = venueKey(s);
    const where = s.name === NO_PLACE ? '' : suburbOf(s.address) ?? (s.address !== s.name ? s.address : '');
    return <li key={key} {...drag.row(i)} className={cn('relative select-none border-b border-border [-webkit-touch-callout:none]', drag.held === i && 'z-10 rounded-md border-transparent bg-muted shadow-2')}>
      <SwipeRow open={slid === key} onOpen={(on) => setSlid((now) => (on ? key : now === key ? null : now))} label={`Remove ${s.name}`} hint={i === 0 && all === days[open]?.stops} still={drag.held !== null}
        onRemove={() => { setSlid(null); onRemove(s); }} className="flex min-h-[68px] items-center gap-3 py-2">
        <PlaceThumb category={s.category} raw={rawOf(s)} />
        <button type="button" className="min-h-[52px] min-w-0 flex-1 text-left" onClick={() => onStop(s)}>
          <span className="block truncate text-label">{s.name}</span> <span className="block truncate text-small text-muted-foreground"><span className="font-semibold tabular-nums text-info">{s.timeSet && s.time ? formatTime(s.time) : 'Add time'}</span>{where && ` · ${where}`}</span>
        </button>
        {all.length > 1 && <button type="button" data-grip className="-mr-2 grid size-11 shrink-0 cursor-grab touch-none place-items-center text-muted-foreground active:cursor-grabbing" aria-label={`Move ${s.name}, number ${i + 1} of ${all.length}`}
          onClick={() => onOrder(s)} onKeyDown={(e) => {
            const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1;
            if (to >= 0 && to < all.length) { e.preventDefault(); onMove(i, to); }
          }}><GripVertical size={22} aria-hidden /></button>}
      </SwipeRow>
    </li>;
  };
  const page = (stops: DraftStop[], top?: ReactNode) => {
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
        {route && <a href={route} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-label text-info"><Navigation size={18} aria-hidden />Directions</a>}</div>
      {top}
      <CloseUpList ordered label="Itinerary stops">{stops.map(stopRow)}</CloseUpList>
      {stops.length < DAY_STOPS ? <><SectionTitle>Add more</SectionTitle>
        <div className="flex flex-wrap justify-between gap-x-3">{WAYS.map(({ way, Icon, short }) => <TextButton key={way} icon={<Icon size={18} aria-hidden />} onClick={() => onWay(way)}>{short}</TextButton>)}</div></>
        : <p className="pt-3 text-muted-foreground">This day is full.</p>}
    </>;
  };
  if (days.length === 1) return page(days[0].stops, before);
  return <>
    <div ref={tabs} role="group" aria-label="Days" className="relative flex overflow-x-auto border-b border-border [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{days.map((d, i) => {
      const [label, when] = dayHeading(date, i + 1).split(' · ');
      return <button key={i} type="button" aria-pressed={i === open} aria-label={`${label}${when ? `, ${when}` : ''}, ${d.stops.length ? places(d.stops.length) : 'empty'}`} onClick={() => onOpen(i)}
        className={cn('min-h-[52px] min-w-20 flex-1 border-b-[3px] px-2 py-1.5 text-center', i === open ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground')}>
        <span className={cn('block whitespace-nowrap text-label', i !== open && 'font-normal')}>{when ? when.split(' ').slice(0, 2).join(' ') : label}</span>
        <span className="block whitespace-nowrap text-xs tabular-nums text-muted-foreground">{d.stops.length ? places(d.stops.length) : 'Empty'}</span>
      </button>;
    })}</div>
    <div ref={row} style={{ height }}
      className="relative flex items-start overflow-hidden transition-[height] duration-200 motion-reduce:transition-none">
      {days.map((d, i) => <section key={i} aria-label={dayHeading(date, i + 1)} className="w-full shrink-0 px-0.5 pb-1" {...(i === open ? {} : { inert: '', 'aria-hidden': true })}>{page(d.stops, i === 0 ? before : undefined)}</section>)}
    </div>
  </>;
}

const optionRow = 'flex min-h-[50px] w-full items-center gap-3 border-b border-border text-left last:border-b-0 disabled:opacity-50';

/**
 * What a tap on a stop opens: its time, another day, or taking it out. The order is not here: it is on the card (founder,
 * 29 Dec 2026). `onSave` gives back what's wrong, if anything: times stay in order down the day (founder, 20 Dec).
 */
export function StopWindow({ stop, days, onClose, onSave, onMove, onMoveOther, onRemove }: {
  stop: DraftStop;
  /** The other days it can go to. A long trip has one line that opens the list instead. */
  days: { day: number; label: string; full: boolean }[];
  onClose: () => void; onSave: (time: string) => string; onMove: (day: number) => void; onMoveOther: () => void; onRemove: () => void;
}) {
  const [time, setTime] = useState(stop.timeSet ? stop.time : '');
  const [problem, setProblem] = useState('');
  const save = (value: string) => { const wrong = onSave(value); if (wrong) setProblem(wrong); else onClose(); };
  const option = (Icon: LucideIcon, label: string, act: () => void, disabled = false) => <button key={label} type="button" className={optionRow} disabled={disabled} onClick={act}><Icon size={20} className="shrink-0 text-info" aria-hidden />{label}</button>;
  return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}><DialogContent className="max-w-sm">
    <DialogHeader><DialogTitle className="plain-title [overflow-wrap:anywhere]">{stop.name}</DialogTitle><DialogDescription className={stop.address && stop.address !== stop.name ? '' : 'sr-only'}>{stop.address || 'Change this stop.'}</DialogDescription></DialogHeader>
    <div>
      <p className="mb-2 text-label" aria-hidden>Time</p>
      <div className="relative"><input type="time" aria-label={`Time for ${stop.name}`} className={cn('ux-field w-full', time && 'pr-12')} value={time} onChange={(e) => { setTime(e.target.value); setProblem(''); }}
        onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* the phone opens its own */ } }} />
        {time && <ClearTime label={`Clear the time for ${stop.name}`} onClick={() => { setTime(''); setProblem(''); }} />}</div>
      {problem && <p role="alert" className="pt-2 text-small text-destructive-text">{problem}</p>}
    </div>
    <div>
      {days.length <= 3 ? days.map((d) => option(CalendarDays, d.full ? `${d.label} is full` : `Move to ${d.label}`, () => onMove(d.day), d.full)) : option(CalendarDays, 'Move to another day', onMoveOther)}
      <button type="button" className={cn(optionRow, 'text-destructive-text')} onClick={onRemove}><Trash2 size={20} className="shrink-0" aria-hidden />Remove</button>
    </div>
    <button type="button" className="btn-primary w-full" onClick={() => (time || stop.timeSet ? save(time) : setProblem('Pick a time first.'))}>Save time</button>
  </DialogContent></Dialog>;
}

/** What a tap on the dots opens: up and down, for who can't drag. It stays open, so a stop can go up twice. */
export function OrderWindow({ stop, index, total, onClose, onMove }: { stop: DraftStop; index: number; total: number; onClose: () => void; onMove: (to: number) => void }) {
  return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}><DialogContent className="max-w-sm">
    <DialogHeader><DialogTitle className="plain-title [overflow-wrap:anywhere]">{stop.name}</DialogTitle><DialogDescription aria-live="polite">{`Number ${index + 1} of ${total}. You can also drag the dots.`}</DialogDescription></DialogHeader>
    <div>
      <button type="button" className={optionRow} disabled={index === 0} onClick={() => onMove(index - 1)}><ArrowUp size={20} className="shrink-0 text-info" aria-hidden />Move up</button>
      <button type="button" className={optionRow} disabled={index === total - 1} onClick={() => onMove(index + 1)}><ArrowDown size={20} className="shrink-0 text-info" aria-hidden />Move down</button>
    </div>
  </DialogContent></Dialog>;
}
