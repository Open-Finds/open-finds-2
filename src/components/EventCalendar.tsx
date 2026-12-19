import { useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { localDate } from '../lib/planner';
import { weekStart } from '../lib/eventGroups';

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/**
 * The whole month above the event list, the size the founder likes (12 Dec). Choosing a day keeps
 * the month open; tapping the month folds it to one week. A trip over several days has a thin line
 * running under its dates (founder, 20 Dec), joined across each week; two at most on one day.
 */
export function EventCalendar({ dates, spans = [], selected, onSelect }: {
  dates: string[];
  /** Each multi-day event's dates, in order. */
  spans?: string[][];
  selected: string | null; onSelect: (date: string | null) => void;
}) {
  // Any day in the week (or month) on show.
  const [anchor, setAnchor] = useState(() => new Date());
  const [open, setOpen] = useState(true);
  const today = localDate();
  const monday = weekStart(anchor);
  // A week over two months goes by the month most of it is in: its Thursday's.
  const month = open ? anchor : addDays(monday, 3);
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const blanks = open ? (first.getDay() + 6) % 7 : 0;
  const days = open
    ? Array.from({ length: new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() }, (_, i) => addDays(first, i))
    : Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const showsToday = days.some((d) => localDate(d) === today);

  const move = (delta: number) => {
    setAnchor(open ? new Date(anchor.getFullYear(), anchor.getMonth() + delta, 1) : addDays(anchor, delta * 7));
    onSelect(null);
  };
  const toggle = () => {
    // Opening shows the month named in the heading. Folding shows the week of the day chosen in this month,
    // else this week if today is in it, else the month's first week.
    const chosen = selected ? days.find((d) => localDate(d) === selected) : undefined;
    setAnchor(open ? (chosen ?? (showsToday ? new Date() : first)) : first);
    setOpen(!open);
  };
  const choose = (day: Date) => {
    const date = localDate(day);
    onSelect(selected === date ? null : date);
    setAnchor(day);
  };

  return <section className="mb-5 rounded-lg border border-border bg-card p-3" aria-label="Event calendar">
    <div className="mb-1 flex items-center justify-between gap-1">
      <h2 className="min-w-0"><button type="button" data-tip="month" className="flex min-h-11 items-center gap-1.5 rounded-md px-1 text-subheading" aria-expanded={open} onClick={toggle}>
        {month.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })}
        <ChevronDown size={18} aria-hidden className={`shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
        <span className="sr-only">{open ? ', show one week' : ', show the whole month'}</span>
      </button></h2>
      <div className="flex shrink-0 items-center gap-1">
        {!showsToday && <button type="button" className="min-h-11 px-2 text-small text-info" onClick={() => { setAnchor(new Date()); onSelect(null); }}>Today</button>}
        <button type="button" className="ux-icon" onClick={() => move(-1)} aria-label={open ? 'Previous month' : 'Previous week'}><ChevronLeft size={16} /></button>
        <button type="button" className="ux-icon" onClick={() => move(1)} aria-label={open ? 'Next month' : 'Next week'}><ChevronRight size={16} /></button>
      </div>
    </div>
    <div className="ux-calendar">
      {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label, i) => <span key={i} className="py-1 text-center text-caption text-muted-foreground">{label}</span>)}
      {Array.from({ length: blanks }, (_, i) => <span key={`empty-${i}`} />)}
      {days.map((day) => {
        const date = localDate(day);
        const hasEvent = dates.includes(date);
        const lines = spans.filter((span) => span.includes(date)).slice(0, 2);
        // Monday starts a row and Sunday ends one, so the line stops at the calendar's edge.
        const weekday = (day.getDay() + 6) % 7;
        return <button key={date} type="button" onClick={() => choose(day)} aria-pressed={selected === date}
          aria-label={`${day.toLocaleDateString('en-AU')}${date === today ? ', today' : ''}${hasEvent ? ', events planned' : ''}${lines.length ? ', part of a multi-day event' : ''}`}
          className={`relative ${date === today ? 'border border-primary' : ''} ${hasEvent && selected !== date ? 'bg-primary-soft text-primary-text' : ''}`}>
          {day.getDate()}{hasEvent && !lines.length && <span className="event-dot" />}
          {lines.map((span, i) => <span key={i} aria-hidden data-trip-line
            className={`trip-line${span[0] === date || weekday === 0 ? ' trip-line-start' : ''}${span[span.length - 1] === date || weekday === 6 ? ' trip-line-end' : ''}`}
            style={{ bottom: `${4 + i * 5}px` }} />)}
        </button>;
      })}
    </div>
  </section>;
}
