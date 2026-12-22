import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react';
import { DAY_STOPS, type DayPlan } from '../lib/trip';
import { dayHeading, MAX_DAYS } from '../lib/planDays';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { cn } from '../lib/utils';

/** How many days the plan has (founder, 17 Dec: up to 28). */
export function DaysField({ value, onChange }: { value: number; onChange: (days: number) => void }) {
  return <div className="flex items-center justify-between gap-3">
    <label htmlFor="plan-days" className="text-label">How many days?</label>
    <select id="plan-days" className="ux-field w-40 shrink-0" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {Array.from({ length: MAX_DAYS }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} {n === 1 ? 'day' : 'days'}{n % 7 === 0 ? ` (${n / 7} ${n === 7 ? 'week' : 'weeks'})` : ''}</option>)}
    </select>
  </div>;
}

/** One button a day, in a row that scrolls. `date`: the first day, when it's known. `full`: says how many of the six stops are used. */
export function DayTabs({ days, open, date, onOpen, full = true }: { days: { stops: unknown[] }[]; open: number; date: string | null; onOpen: (day: number) => void; full?: boolean }) {
  const row = useRef<HTMLDivElement>(null);
  // Keeps the open day in sight without moving the page.
  useEffect(() => {
    const button = row.current?.children[open] as HTMLElement | undefined;
    if (row.current && button) row.current.scrollLeft = button.offsetLeft - (row.current.clientWidth - button.clientWidth) / 2;
  }, [open, days.length]);
  return <div ref={row} role="group" aria-label="Days" className="relative -mx-4 flex gap-2 overflow-x-auto px-4 py-1">{days.map((day, i) => {
    const [label, when] = dayHeading(date, i + 1).split(' · ');
    const n = day.stops.length;
    return <button key={i} type="button" aria-pressed={i === open} aria-label={`${label}${when ? `, ${when}` : ''}, ${n} ${n === 1 ? 'stop' : 'stops'}`} onClick={() => onOpen(i)}
      className={cn('min-h-11 shrink-0 rounded-lg border px-3 py-1.5 text-center', i === open ? 'border-primary bg-primary-soft' : 'border-border bg-card')}>
      <span className="block whitespace-nowrap text-label">{label}</span>
      <span className="block whitespace-nowrap text-small tabular-nums text-muted-foreground">{full ? `${when ? `${when} · ` : ''}${n}/${DAY_STOPS}` : when ?? `${n} ${n === 1 ? 'stop' : 'stops'}`}</span>
    </button>;
  })}</div>;
}

/**
 * A trip's days side by side (founder, 22 Dec): swipe, or tap a day on top. The next day peeks in from the edge, and
 * the row is only as tall as the day in view.
 */
export function DayPager({ days, date, render }: { days: { stops: unknown[] }[]; date: string | null; render: (day: number) => ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(0);
  const [height, setHeight] = useState<number>();
  const shown = Math.min(open, days.length - 1);
  useEffect(() => {
    const page = row.current?.children[shown] as HTMLElement | undefined;
    if (!page) return;
    const measure = () => setHeight(page.offsetHeight || undefined);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    watch.observe(page);
    return () => watch.disconnect();
  }, [shown, days.length]);
  const goTo = (i: number) => {
    const el = row.current; const page = el?.children[i] as HTMLElement | undefined;
    if (!el || !page) return;
    setOpen(i);
    el.scrollTo?.({ left: page.offsetLeft - (el.clientWidth - page.offsetWidth) / 2, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  // The day nearest the middle is the one in view.
  const onScroll = () => {
    const el = row.current;
    if (!el?.clientWidth) return;
    const middle = el.scrollLeft + el.clientWidth / 2;
    const away = Array.from(el.children as HTMLCollectionOf<HTMLElement>, (p) => Math.abs(p.offsetLeft + p.offsetWidth / 2 - middle));
    setOpen(away.indexOf(Math.min(...away)));
  };
  return <div>
    <DayTabs days={days} open={shown} date={date} onOpen={goTo} full={false} />
    <div ref={row} onScroll={onScroll} style={{ height }}
      className="relative -mx-4 mt-3 flex snap-x snap-mandatory items-start gap-3 overflow-x-auto overflow-y-hidden px-4 transition-[height] duration-200 [scrollbar-width:none] motion-reduce:transition-none [&::-webkit-scrollbar]:hidden">
      {days.map((_, i) => <section key={i} aria-label={dayHeading(date, i + 1)} className="w-[90%] shrink-0 snap-center pb-1">{render(i + 1)}</section>)}
    </div>
  </div>;
}

/** A day's number of stops, when no mix was chosen. */
export function StopsWanted({ value, onChange }: { value: number; onChange: (stops: number) => void }) {
  const button = 'grid size-11 place-items-center rounded-md text-primary-text disabled:opacity-40';
  return <div className="mb-4 flex items-center justify-between gap-3">
    <p className="min-w-0"><span className="block text-label">Stops on this day</span><span className="block text-small text-muted-foreground">Any kind of place, or choose a mix below.</span></p>
    <div className="flex shrink-0 items-center">
      <button type="button" className={button} aria-label="Fewer stops on this day" disabled={value <= 1} onClick={() => onChange(value - 1)}><Minus size={16} /></button>
      <output className="w-6 text-center text-label tabular-nums" aria-label="Stops on this day">{value}</output>
      <button type="button" className={button} aria-label="More stops on this day" disabled={value >= DAY_STOPS} onClick={() => onChange(value + 1)}><Plus size={16} /></button>
    </div>
  </div>;
}

/** "Move to another day" for one stop. */
export function MoveDayDialog({ name, days, open, date, has, onClose, onMove }: {
  name: string; days: DayPlan[]; open: number; date: string | null; has: (day: number) => boolean; onClose: () => void; onMove: (day: number) => void;
}) {
  return <Dialog open onOpenChange={(next) => { if (!next) onClose(); }}><DialogContent className="sm:max-w-md">
    <DialogHeader><DialogTitle className="pr-8">Move to which day?</DialogTitle><DialogDescription className="[overflow-wrap:anywhere]">{name}</DialogDescription></DialogHeader>
    <div className="grid grid-cols-2 gap-2">{days.map((day, i) => i === open ? null : <button key={i} type="button" className="btn-outline h-auto min-h-11 flex-col gap-0 py-2" disabled={day.stops.length >= DAY_STOPS || has(i)} onClick={() => onMove(i)}>
      <span>{dayHeading(date, i + 1)}</span><span className="text-small font-normal tabular-nums text-muted-foreground">{has(i) ? 'Already there' : day.stops.length >= DAY_STOPS ? 'Full' : `${day.stops.length}/${DAY_STOPS}`}</span>
    </button>)}</div>
  </DialogContent></Dialog>;
}
