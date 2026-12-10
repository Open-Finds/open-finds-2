import { useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { localDate } from '../lib/planner';
import { weekStart } from '../lib/eventGroups';

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/**
 * One week of days above the event list, so the events are on screen straight
 * away (founder, 10 Dec). Tapping the month opens the whole month; choosing a
 * day closes it again.
 */
export function EventCalendar({ dates, selected, onSelect }: { dates: string[]; selected: string | null; onSelect: (date: string | null) => void }) {
  // Any day in the week (or month) on show.
  const [anchor, setAnchor] = useState(() => new Date());
  const [open, setOpen] = useState(false);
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
    // Opening shows the month named in the heading; closing a month with today in it goes back to this week.
    setAnchor(open ? (showsToday ? new Date() : first) : first);
    setOpen(!open);
  };
  const choose = (day: Date) => {
    const date = localDate(day);
    onSelect(selected === date ? null : date);
    setAnchor(day);
    setOpen(false);
  };

  return <section className="mb-5 rounded-lg border border-border bg-card p-3" aria-label="Event calendar">
    <div className="mb-1 flex items-center justify-between gap-1">
      <h2 className="min-w-0"><button type="button" className="flex min-h-11 items-center gap-1.5 rounded-md px-1 text-subheading" aria-expanded={open} onClick={toggle}>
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
        return <button key={date} type="button" onClick={() => choose(day)} aria-pressed={selected === date}
          aria-label={`${day.toLocaleDateString('en-AU')}${date === today ? ', today' : ''}${hasEvent ? ', events planned' : ''}`}
          className={`${date === today ? 'border border-primary' : ''} ${hasEvent && selected !== date ? 'bg-primary-soft text-primary-text' : ''}`}>
          {day.getDate()}{hasEvent && <span className="event-dot" />}
        </button>;
      })}
    </div>
  </section>;
}
