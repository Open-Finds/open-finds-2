import { useEffect, useId, useState } from 'react';
import { CalendarDays, ChevronLeft, Clock, Sun } from 'lucide-react';
import { localDate, type PlanDetails } from '../lib/planner';
import { NO_DATE } from '../lib/noDate';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

export type When = Pick<PlanDetails, 'date' | 'endDate' | 'startTime' | 'endTime'>;

/**
 * "When is it?", asked once when a new plan is created and no date was chosen yet (founder, 17 Dec): today, all day,
 * a date with optional times, or decide later. It is skipped for a plan started from a calendar day. Closing it creates nothing.
 */
export function WhenDialog({ open, days = 1, onClose, onChoose }: { open: boolean;
  /** More than one: it asks for the first day only, and the plan finishes on the last. */
  days?: number; onClose: () => void; onChoose: (when: When) => void }) {
  const id = useId();
  const [picking, setPicking] = useState(false);
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { if (open) { setPicking(false); setDate(''); setStartTime(''); setEndTime(''); setError(''); } }, [open]);
  const submit = () => {
    if (!date) { setError('Choose a date first.'); return; }
    if (date < localDate()) { setError('Choose today or a later date.'); return; }
    onChoose({ date, endDate: '', startTime, endTime });
  };
  const optional = <span className="text-small font-normal text-muted-foreground"> · optional</span>;
  return <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}><DialogContent>
    <DialogHeader><DialogTitle>{days > 1 ? 'When does it start?' : 'When is it?'}</DialogTitle>
      <DialogDescription>{days > 1 ? `It runs for ${days} days. ` : ''}You can change this later on the event page.</DialogDescription></DialogHeader>
    {!picking ? <>
      <button type="button" className="btn-primary" onClick={() => onChoose({ date: localDate(), endDate: '', startTime: '', endTime: '' })}><Sun size={17} aria-hidden />{days > 1 ? 'Today' : 'Today, all day'}</button>
      <button type="button" className="btn-outline" onClick={() => setPicking(true)}><CalendarDays size={17} aria-hidden />Pick a date</button>
      <button type="button" className="btn-outline" onClick={() => onChoose({ date: NO_DATE, endDate: '', startTime: '', endTime: '' })}><Clock size={17} aria-hidden />Decide later</button>
    </> : <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div>
        <label className="block text-label" htmlFor={`${id}-date`}>Date</label>
        <input id={`${id}-date`} type="date" className="ux-field mt-2 w-full min-w-0" min={localDate()} value={date} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => { setDate(e.target.value); setError(''); }} />
        {error && <p id={`${id}-error`} role="alert" className="mt-2 text-small text-destructive-text">{error}</p>}
      </div>
      {days === 1 && <><div className="grid grid-cols-2 gap-3">
        <div className="min-w-0"><label className="block text-label" htmlFor={`${id}-start`}>Start time{optional}</label>
          <input id={`${id}-start`} type="time" className="ux-field mt-2 w-full min-w-0" value={startTime} onChange={(e) => setStartTime(e.target.value)} /></div>
        <div className="min-w-0"><label className="block text-label" htmlFor={`${id}-end`}>Finish time{optional}</label>
          <input id={`${id}-end`} type="time" className="ux-field mt-2 w-full min-w-0" value={endTime} onChange={(e) => setEndTime(e.target.value)} /></div>
      </div>
      <p className="text-small text-muted-foreground">All day if both times are blank.</p></>}
      <button type="submit" className="btn-primary w-full">Create plan</button>
      <button type="button" className="btn-ghost w-full" onClick={() => { setPicking(false); setError(''); }}><ChevronLeft size={17} aria-hidden />Back</button>
    </form>}
  </DialogContent></Dialog>;
}
