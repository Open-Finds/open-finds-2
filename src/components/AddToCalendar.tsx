import { useState } from 'react';
import { Apple, CalendarPlus } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import type { Plan, Stop } from '../lib/supabase';
import { planToCalendarEvent, buildGoogleCalendarUrl, buildOutlookCalendarUrl, saveCalendarFile, type CalendarEvent } from '../lib/calendar';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { cn } from '@/lib/utils';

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
}: {
  plan: Plan;
  stops: Stop[];
  className?: string;
  /** The event page's button is purple (founder, 8 Dec). */
  tone?: 'outline' | 'purple';
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(tone === 'purple' ? 'btn-ai' : 'btn-outline', 'flex w-full items-center justify-center gap-2', className)}
      >
        <CalendarPlus size={18} /> Add to Calendar
      </button>
      <CalendarExportDialog open={open} events={[planToCalendarEvent(plan, stops)]} name={plan.title} onClose={() => setOpen(false)} />
    </>
  );
}
