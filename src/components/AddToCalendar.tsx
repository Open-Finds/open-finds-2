import { useState } from 'react';
import { Apple, CalendarPlus } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import type { Plan, Stop } from '../lib/supabase';
import { planToCalendarEvent, buildGoogleCalendarUrl, buildOutlookCalendarUrl, saveCalendarFile, type CalendarEvent } from '../lib/calendar';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { cn } from '@/lib/utils';
import { SegmentedControl } from './ui/segmented-control';
import type { CalendarFormat } from '../lib/mdSettings';
import type { StopEnds } from '../lib/mdPlanExtras';
import { calendarItems, googleItemUrl, itemWhen, openCalendarFile, outlookItemUrl, type CalendarChoice } from '../lib/mdCalendar';

const TILE =
  'flex flex-1 flex-col items-center justify-center gap-2 rounded-md border border-border bg-background px-2 py-4 text-sm font-semibold text-foreground transition-all hover:border-input hover:bg-muted active:scale-95';

function Letter({ children, className }: { children: string; className: string }) {
  return (
    <span aria-hidden="true" className={cn('flex h-10 w-10 items-center justify-center rounded-full text-lg font-bold', className)}>
      {children}
    </span>
  );
}

/**
 * Sends one event, or all of them, to the calendar you use. Google and Outlook are prefilled web pages, for one event;
 * everything else takes an .ics file. In the Android app the file opens in the phone's own calendar, because a download
 * link does nothing there (founder, 23 Dec); on iPhone it opens straight into "Add to Calendar".
 */
export function CalendarExportDialog({ events, name, open, onClose }: {
  events: CalendarEvent[];
  /** The file's name, without .ics. */
  name: string;
  open: boolean;
  onClose: () => void;
}) {
  const [error, setError] = useState('');
  const android = Capacitor.getPlatform() === 'android';
  const one = events.length === 1 ? events[0] : null;
  const close = () => { setError(''); onClose(); };
  const saveIcs = async () => {
    setError('');
    try { await saveCalendarFile(events, name); close(); }
    catch { setError(one ? "Couldn't open the calendar file. Try Google or Outlook." : "Couldn't open the calendar file. Please try again."); }
  };

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value) close(); }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-foreground">{one ? 'Add to Calendar' : 'Add all events'}</DialogTitle>
          <DialogDescription>{one ? 'Pick the calendar you use.' : `${events.length} upcoming events with a date.`}</DialogDescription>
        </DialogHeader>
        {(android || !one) && <button type="button" onClick={() => void saveIcs()} className="btn-primary w-full">
          <CalendarPlus size={18} aria-hidden /> {android ? "Open in this phone's calendar" : 'Save as one .ics file'}
        </button>}
        {one && <div className="flex gap-3">
          <a href={buildGoogleCalendarUrl(one)} target="_blank" rel="noopener noreferrer" onClick={close} className={TILE}>
            <Letter className="bg-muted text-foreground">G</Letter> Google
          </a>
          {!android && <button type="button" onClick={() => void saveIcs()} className={TILE}>
            <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-foreground">
              <Apple size={22} />
            </span>
            Apple
          </button>}
          <a href={buildOutlookCalendarUrl(one)} target="_blank" rel="noopener noreferrer" onClick={close} className={TILE}>
            <Letter className="bg-muted text-foreground">O</Letter> Outlook
          </a>
        </div>}
        {one && !android && <button type="button" onClick={() => void saveIcs()} className="min-h-11 text-small text-info underline-offset-2 hover:underline">
          Another calendar? Download the .ics file
        </button>}
        {!one && <p className="text-small text-muted-foreground">Google, Apple and Outlook calendars can all open this file. It's a copy: later changes here won't update your other calendar.</p>}
        {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}

/** "Add to Calendar" on the event page: one button, then the calendar you use. Works for guests too: nothing here needs an account. */
export function AddToCalendar({
  plan,
  stops,
  className,
  tone = 'outline',
  items = false,
  format,
  ends,
}: {
  /** MD's Settings, tracker 35: what each calendar item says. */
  format?: CalendarFormat;
  /** MD's Settings, tracker 36: when you leave each stop. */
  ends?: StopEnds;
  /** MD's Settings, tracker 35: the whole plan and each stop as their own items, and a calendar file that works on Android. */
  items?: boolean;
  plan: Plan;
  stops: Stop[];
  className?: string;
  /** The event page's button is purple (founder, 8 Dec). */
  tone?: 'outline' | 'purple';
}) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<CalendarChoice>('both');
  const [fileError, setFileError] = useState('');
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(tone === 'purple' ? 'btn-ai' : 'btn-outline', 'flex w-full items-center justify-center gap-2', className)}
      >
        <CalendarPlus size={18} /> Add to Calendar
      </button>
      {items && open && <MdCalendarDialog plan={plan} stops={stops} fileName={plan.title} format={format} ends={ends} choice={choice} onChoice={setChoice}
        error={fileError} onError={setFileError} onClose={() => setOpen(false)} />}
      <CalendarExportDialog open={open && !items} events={[planToCalendarEvent(plan, stops)]} name={plan.title} onClose={() => setOpen(false)} />
    </>
  );
}

/** MD's Settings, tracker 35: pick the plan, its stops or both; one calendar file with all of them, or each one in Google or Outlook. */
function MdCalendarDialog({ plan, stops, fileName, format, ends, choice, onChoice, error, onError, onClose }: {
  plan: Plan; stops: Stop[]; fileName: string; format?: CalendarFormat; ends?: StopEnds; choice: CalendarChoice; onChoice: (choice: CalendarChoice) => void;
  error: string; onError: (error: string) => void; onClose: () => void;
}) {
  const list = calendarItems(plan, stops, choice, format, ends);
  const saveFile = async () => {
    onError('');
    try { await openCalendarFile(list, fileName); onClose(); }
    catch { onError("Couldn't open the calendar file. Try Google or Outlook below."); }
  };
  return <Dialog open onOpenChange={(value) => { if (!value) onClose(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-sm">
      <DialogHeader>
        <DialogTitle className="text-foreground">Add to Calendar</DialogTitle>
        <DialogDescription>The whole plan, each stop as its own item, or both.</DialogDescription>
      </DialogHeader>
      {stops.length > 0 && <SegmentedControl ariaLabel="What to add" className="w-full [&>button]:px-2" value={choice} onChange={onChoice}
        options={[{ value: 'both', label: 'Both' }, { value: 'plan', label: 'Plan' }, { value: 'stops', label: 'Stops' }]} />}
      <button type="button" className="btn-ai" onClick={() => void saveFile()}>
        <CalendarPlus size={18} aria-hidden="true" />{list.length === 1 ? 'Calendar file' : `Calendar file with all ${list.length}`}
      </button>
      <p className="text-small text-muted-foreground">Opens in your phone's calendar app. Works with Apple, Samsung and most others.</p>
      {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
      <ul className="grid gap-2" aria-label="One at a time">
        {list.map((item) => <li key={item.uid} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-border p-2">
          <span className="min-w-0"><span className="block truncate text-label">{item.title}</span>
            <span className="block text-small text-muted-foreground tabular-nums">{itemWhen(item)}</span></span>
          <span className="flex shrink-0 gap-1">
            <a href={googleItemUrl(item)} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm min-h-11" aria-label={`Add ${item.title} to Google Calendar`}>Google</a>
            <a href={outlookItemUrl(item)} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm min-h-11" aria-label={`Add ${item.title} to Outlook`}>Outlook</a>
          </span>
        </li>)}
      </ul>
    </DialogContent>
  </Dialog>;
}
