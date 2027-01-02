import { useLayoutEffect, useRef, useState } from 'react';
import { Cake, ChevronDown, ChevronLeft, ChevronRight, Pencil } from 'lucide-react';
import { localDate } from '../lib/planner';
import { tokenColor } from '../lib/eventColors';
import { weekStart } from '../lib/eventGroups';
import { useCalendarSwipe } from '../lib/useCalendarSwipe';
import { usePostPhotos } from '../lib/usePostPhotos';

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** One event on the calendar: the days it's on, in order, and its colour's token (lib/eventColors). */
export type CalendarMark = { id: string; dates: string[]; token: string; /** An invitation I have not said yes to: a ring instead of a dot. */ open?: boolean; /** A cake instead of a dot. */ birthday?: boolean; /** A pencil instead: a plan not finished yet. */ draft?: boolean };
/** A picture of a day out: an album's photo (private, so it needs a link), or an open address. */
export type DayPicture = { photo?: string; url?: string | null };
const MAX_DOTS = 3;
const MAX_LINES = 2;

/** Which of the rows under the dates each multi-day event keeps, so its line stays level when another one ends. More than fit go back to dots. */
function lineRows(marks: CalendarMark[]): Map<string, number> {
  const rows = new Map<string, number>();
  const long = marks.filter((mark) => mark.dates.length > 1 && !mark.birthday && !mark.draft).sort((a, b) => a.dates[0].localeCompare(b.dates[0]));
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
 * the month, or the handle under it, folds it to one week, and so do swipes (useCalendarSwipe). Each event is a dot in its colour, up to three, or two and then "+2"; one over several days is a
 * line under its dates, joined across each week, two at most on one day (founder, 20 and 23 Dec). Each date is a square to tap, every
 * row is the same height, and the line runs along the bottom edge of the squares, photos too (founder, 29 Dec 2026). A day that has been
 * shows its photo, so the month fills up with what was done (founder, 26 Dec 2026). A birthday shows the person's, with its cake.
 */
export function EventCalendar({ marks, pictures, selected, onSelect }: {
  /** By day. */ pictures?: Map<string, DayPicture>;
  marks: CalendarMark[];
  selected: string | null; onSelect: (date: string | null) => void;
}) {
  // Any day in the week (or month) on show.
  const [anchor, setAnchor] = useState(() => new Date());
  const [open, setOpen] = useState(true);
  /** The month one week was folded from, or of the day chosen in it: a week over two months keeps its name, and opens to it again. */
  const [kept, setKept] = useState<Date | null>(null);
  const today = localDate();
  const box = useRef<HTMLElement>(null), sheet = useRef<HTMLDivElement>(null);
  /** What just changed, so the new days come in from that side, or the month folds from the height it had. */
  const moved = useRef<{ step: number } | { height: number } | null>(null);
  const monday = weekStart(anchor);
  // Else a week over two months goes by the month most of it is in: its Thursday's.
  const month = open ? anchor : kept ?? addDays(monday, 3);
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

  useLayoutEffect(() => {
    const was = moved.current, el = sheet.current;
    moved.current = null;
    if (!was || typeof el?.animate !== 'function' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if ('step' in was) el.animate([{ transform: `translateX(${was.step * 48}px)`, opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' });
    else el.animate([{ height: `${was.height}px`, overflow: 'hidden' }, { height: `${el.offsetHeight}px`, overflow: 'hidden' }], { duration: 220, easing: 'ease-out' });
  }, [anchor, open]);

  const move = (delta: 1 | -1) => {
    moved.current = { step: delta };
    setKept(null);
    setAnchor(open ? new Date(anchor.getFullYear(), anchor.getMonth() + delta, 1) : addDays(anchor, delta * 7));
    onSelect(null);
  };
  const toggle = () => {
    // Opening shows the month named in the heading. Folding shows the week of the day chosen in this month,
    // else this week if today is in it, else the month's first week.
    const chosen = selected ? days.find((d) => localDate(d) === selected) : undefined;
    moved.current = { height: sheet.current?.offsetHeight ?? 0 };
    setAnchor(open ? (chosen ?? (showsToday ? new Date() : first)) : first);
    setKept(first);
    setOpen(!open);
  };
  const choose = (day: Date) => {
    const date = localDate(day);
    onSelect(selected === date ? null : date);
    setAnchor(day); setKept(day);
  };
  useCalendarSwipe(box, sheet, { open, go: move, fold: toggle });

  const step = 'grid h-11 w-9 place-items-center rounded-full hover:bg-muted min-[375px]:w-11';
  return <>
    <header className="page-head page-head-bell"><h1 className="sr-only">Plans</h1>
      <h2 className="plain-title mr-auto min-w-0"><button type="button" className="page-tab flex min-h-11 max-w-full items-center gap-1.5 whitespace-nowrap rounded-md" aria-expanded={open} onClick={toggle}>
        <span aria-hidden className="truncate">{month.getFullYear() === new Date().getFullYear() ? month.toLocaleDateString('en-AU', { month: 'long' }) : month.toLocaleDateString('en-AU', { month: 'short', year: 'numeric' })}</span>
        <span className="sr-only">{month.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })}</span>
        <ChevronDown size={18} aria-hidden className={`shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
        <span className="sr-only">{open ? ', show one week' : ', show the whole month'}</span>
      </button></h2>
      <div className="flex shrink-0 items-center">
        <button type="button" className={step} onClick={() => move(-1)} aria-label={open ? 'Previous month' : 'Previous week'}><ChevronLeft size={20} aria-hidden /></button>
        <button type="button" className={step} onClick={() => move(1)} aria-label={open ? 'Next month' : 'Next week'}><ChevronRight size={20} aria-hidden /></button>
      </div>
    </header>
  <section ref={box} className="mb-4 touch-pan-y overflow-x-clip rounded-lg border border-border bg-card p-3 pb-0" aria-label="Event calendar">
    <div ref={sheet} className="ux-calendar content-start">
      {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label, i) => <span key={i} className="py-1 text-center text-caption text-muted-foreground">{label}</span>)}
      {Array.from({ length: blanks }, (_, i) => <span key={`empty-${i}`} />)}
      {days.map((day) => {
        const date = localDate(day);
        const here = marks.filter((mark) => mark.dates.includes(date));
        const lines = here.filter((mark) => rows.has(mark.id));
        const single = here.filter((mark) => !lines.includes(mark));
        // Monday starts a row and Sunday ends one, so the line stops at the calendar's edge.
        const weekday = (day.getDay() + 6) % 7;
        const picture = pictureOf(date);
        const cakes = single.filter((mark) => mark.birthday), drafts = single.filter((mark) => mark.draft);
        const signs = [...drafts, ...cakes], dots = [...signs, ...single.filter((mark) => !signs.includes(mark))];
        const events = here.length - signs.length;
        // Two and a number when there are more, so "+12" stays inside the square too.
        const fit = dots.length > MAX_DOTS ? MAX_DOTS - 1 : MAX_DOTS;
        return <div key={date} className="calendar-cell"><button type="button" data-photo={picture ? '' : undefined} onClick={() => choose(day)} aria-pressed={selected === date} data-today={date === today ? '' : undefined}
          aria-label={`${day.toLocaleDateString('en-AU')}${date === today ? ', today' : ''}${events ? `, ${events} ${events === 1 ? 'event' : 'events'} planned` : ''}${cakes.length ? `, ${cakes.length} ${cakes.length === 1 ? 'birthday' : 'birthdays'}` : ''}${drafts.length ? `, ${drafts.length} ${drafts.length === 1 ? 'draft' : 'drafts'}` : ''}${lines.length ? ', part of a multi-day event' : ''}`}>
          {picture && <img src={picture} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="calendar-photo" />}
          <span className="calendar-day">{day.getDate()}</span>
          {/* The photo already says there was one, but not whose birthday it is, or that a plan is unfinished. */}
          <span aria-hidden data-many={dots.length > MAX_DOTS ? '' : undefined} className={`calendar-dots ${date < today && !picture ? 'opacity-50' : ''}`}>{dots.length > (picture && !signs.length ? 1 : 0) && <>
            {dots.slice(0, fit).map((mark) => mark.draft ? <Pencil key={mark.id} size={11} strokeWidth={3} className="calendar-cake calendar-draft" />
              : mark.birthday ? <Cake key={mark.id} size={11} strokeWidth={3} className="calendar-cake" style={{ color: tokenColor(mark.token) }} />
              : <span key={mark.id} className="event-dot" data-open={mark.open ? '' : undefined} style={mark.open ? { borderColor: tokenColor(mark.token) } : { background: tokenColor(mark.token) }} />)}
            {dots.length > fit && <span className="calendar-more">+{dots.length - fit}</span>}</>}
          </span>
        </button>
          {lines.map((mark) => <span key={mark.id} aria-hidden data-trip-line={rows.get(mark.id)} style={{ background: mark.open ? `repeating-linear-gradient(90deg, ${tokenColor(mark.token)} 0 6px, transparent 6px 10px)` : tokenColor(mark.token) }}
            className={`trip-line${mark.dates[0] === date || weekday === 0 ? ' trip-line-start' : ''}${mark.dates[mark.dates.length - 1] === date || weekday === 6 ? ' trip-line-end' : ''}`} />)}
        </div>;
      })}
    </div>
    {!showsToday && <button type="button" className="btn-outline btn-sm mt-2 w-full text-info" onClick={() => { setAnchor(new Date()); setKept(new Date()); onSelect(null); }}>Back to today</button>}
    {/* Says that it folds. 44px to tap, reaching into the space under the card. */}
    <button type="button" data-fold aria-label={open ? 'Fold to one week' : 'Open the whole month'} onClick={toggle} className="relative mx-auto grid h-7 w-24 touch-none place-items-center rounded-full after:absolute after:inset-x-0 after:-bottom-4 after:top-0 after:content-['']"><span aria-hidden className="h-1 w-9 rounded-full bg-muted-foreground" /></button>
  </section></>;
}
