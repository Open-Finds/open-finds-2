import { useEffect, useRef } from 'react';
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

/** One button a day, in a row that scrolls. `date`: the first day, when it's known. */
export function DayTabs({ days, open, date, onOpen }: { days: DayPlan[]; open: number; date: string | null; onOpen: (day: number) => void }) {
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
      <span className="block whitespace-nowrap text-small tabular-nums text-muted-foreground">{when ? `${when} · ` : ''}{n}/{DAY_STOPS}</span>
    </button>;
  })}</div>;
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
