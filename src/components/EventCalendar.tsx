import { useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { localDate } from '../lib/planner';
import { tokenColor } from '../lib/eventColors';
import { weekStart } from '../lib/eventGroups';
import { usePostPhotos } from '../lib/usePostPhotos';

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** One event on the calendar: the days it's on, in order, and its colour's token (lib/eventColors). */
export type CalendarMark = { id: string; dates: string[]; token: string };
/** A picture of a day out: an album's photo (private, so it needs a link), or an open address. */
export type DayPicture = { photo?: string; url?: string | null };
const MAX_DOTS = 3;
const MAX_LINES = 2;

/** Which of the rows under the dates each multi-day event keeps, so its line stays level when another one ends. More than fit go back to dots. */
function lineRows(marks: CalendarMark[]): Map<string, number> {
  const rows = new Map<string, number>();
  const long = marks.filter((mark) => mark.dates.length > 1).sort((a, b) => a.dates[0].localeCompare(b.dates[0]));
  const lastDay: string[] = [];
  for (const mark of long) {
    const row = Array.from({ length: MAX_LINES }, (_, i) => i).find((i) => !lastDay[i] || lastDay[i] < mark.dates[0]);
    if (row === undefined) continue;
    rows.set(mark.id, row);
    lastDay[row] = mark.dates[mark.dates.length - 1];
  }
  return rows;
}

/**
 * The top of Plans, and the whole month under it. The month stands where the page's name would, as the menu already says
 * where they are, and stays there while the plans scroll (founder, 27 Dec 2026). The whole month above the event list, the size the founder likes (12 Dec). Choosing a day keeps the month open; tapping
 * the month folds it to one week. Each event is a dot in its colour, up to three and then "+2"; one over several days is a
 * line under its dates, joined across each week, two at most on one day (founder, 20 and 23 Dec). A day that has been
 * shows its photo, so the month fills up with what was done (founder, 26 Dec 2026).
 */
export function EventCalendar({ marks, pictures, selected, onSelect }: {
  /** By day. */ pictures?: Map<string, DayPicture>;
  marks: CalendarMark[];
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
  const rows = lineRows(marks);
  // Only the days on show ask for their links.
  const shown = days.flatMap((d) => pictures?.get(localDate(d))?.photo ?? []), { links } = usePostPhotos(shown);
  const pictureOf = (date: string) => { const p = pictures?.get(date); return p && (p.photo ? links?.[shown.indexOf(p.photo)] : p.url); };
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

  const step = 'grid size-11 place-items-center rounded-full hover:bg-muted';
  return <>
    <header className="page-head page-head-bell"><h1 className="sr-only">Plans</h1>
      <h2 className="plain-title mr-auto min-w-0"><button type="button" className="page-tab flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-md" aria-expanded={open} onClick={toggle}>
        {month.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })}
        <ChevronDown size={18} aria-hidden className={`shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
        <span className="sr-only">{open ? ', show one week' : ', show the whole month'}</span>
      </button></h2>
      <div className="flex shrink-0 items-center">
        <button type="button" className={step} onClick={() => move(-1)} aria-label={open ? 'Previous month' : 'Previous week'}><ChevronLeft size={20} aria-hidden /></button>
        <button type="button" className={step} onClick={() => move(1)} aria-label={open ? 'Next month' : 'Next week'}><ChevronRight size={20} aria-hidden /></button>
      </div>
    </header>
  <section className="mb-4 rounded-lg border border-border bg-card p-3" aria-label="Event calendar">
    <div className="ux-calendar">
      {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label, i) => <span key={i} className="py-1 text-center text-caption text-muted-foreground">{label}</span>)}
      {Array.from({ length: blanks }, (_, i) => <span key={`empty-${i}`} />)}
      {days.map((day) => {
        const date = localDate(day);
        const here = marks.filter((mark) => mark.dates.includes(date));
        const lines = here.filter((mark) => rows.has(mark.id));
        const lowest = Math.max(-1, ...lines.map((mark) => rows.get(mark.id)!));
        const single = here.filter((mark) => !lines.includes(mark));
        // Monday starts a row and Sunday ends one, so the line stops at the calendar's edge.
        const weekday = (day.getDay() + 6) % 7;
        const picture = pictureOf(date);
        return <button key={date} type="button" data-photo={picture ? '' : undefined} onClick={() => choose(day)} aria-pressed={selected === date} data-today={date === today ? '' : undefined}
          aria-label={`${day.toLocaleDateString('en-AU')}${date === today ? ', today' : ''}${here.length ? `, ${here.length} ${here.length === 1 ? 'event' : 'events'} planned` : ''}${lines.length ? ', part of a multi-day event' : ''}`}>
          {picture && <img src={picture} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="calendar-photo" />}
          <span className="calendar-day">{day.getDate()}</span>
          {Array.from({ length: lowest + 1 }, (_, row) => lines.find((mark) => rows.get(mark.id) === row)).map((mark, row) => !mark ? <span key={row} aria-hidden className="h-1" /> : <span key={row} aria-hidden data-trip-line style={{ background: tokenColor(mark.token) }}
            className={`trip-line${mark.dates[0] === date || weekday === 0 ? ' trip-line-start' : ''}${mark.dates[mark.dates.length - 1] === date || weekday === 6 ? ' trip-line-end' : ''}`} />)}
          {/* The photo already says there was one. */}
          {single.length > (picture ? 1 : 0) && <span aria-hidden className={`calendar-dots ${date < today && !picture ? 'opacity-50' : ''}`}>
            {single.slice(0, MAX_DOTS).map((mark) => <span key={mark.id} className="event-dot" style={{ background: tokenColor(mark.token) }} />)}
            {single.length > MAX_DOTS && <span className="calendar-more">+{single.length - MAX_DOTS}</span>}
          </span>}
        </button>;
      })}
    </div>
    {!showsToday && <button type="button" className="btn-outline btn-sm mt-2 w-full text-info" onClick={() => { setAnchor(new Date()); onSelect(null); }}>Back to today</button>}
  </section></>;
}
