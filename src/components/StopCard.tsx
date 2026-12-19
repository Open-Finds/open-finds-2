import { useState } from 'react';
import { MapPin, Pencil, Save, Trash2 } from 'lucide-react';
import { updateStop, type Plan, type Stop } from '../lib/supabase';
import { moveStopToDate, stopDateOf } from '../lib/mdStopDate';
import { formatTime } from '../lib/time';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { CheckItOut } from './CheckItOut';

export function StopCard({
  stop,
  index,
  onSaved,
  onRemove,
  canEdit = true,
  untimed = false,
  dateEdit,
}: {
  /** MD's Settings, tracker 37: a date box too. Saving can change the plan, so the page gets both back. */
  dateEdit?: { plan: Plan; stops: Stop[]; onChanged: (result: { plan: Plan; stops: Stop[] }) => void };
  stop: Stop;
  index: number;
  onSaved: (updated: Stop) => void;
  /** Shown as "Remove stop" while editing; leave out when the stop can't be removed. */
  onRemove?: () => Promise<void>;
  canEdit?: boolean;
  /** No time was chosen for this stop, so none is shown. */
  untimed?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [time, setTime] = useState('');
  const [date, setDate] = useState('');
  const datable = !!dateEdit && !!stopDateOf(dateEdit.plan, stop);
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startEdit = () => {
    setTime(untimed ? '' : stop.time.slice(0, 5));
    setDate(dateEdit ? stopDateOf(dateEdit.plan, stop) : '');
    setError(null);
    setConfirmRemove(false);
    setEditing(true);
  };

  // Only the time changes here; venues are changed with Edit plan (founder, 7 Dec).
  const save = async () => {
    // A blank time keeps the old one underneath, hidden, so older apps still have something to read.
    const sameTime = untimed ? !time : time === stop.time.slice(0, 5);
    const sameDate = !datable || !date || date === stopDateOf(dateEdit!.plan, stop);
    if (sameTime && sameDate) { setEditing(false); return; }
    setSaving(true);
    setError(null);
    try {
      const updated = sameTime ? stop : await updateStop(stop.id, time ? { time, time_set: true } : { time_set: false });
      if (sameDate || !dateEdit) onSaved(updated);
      else dateEdit.onChanged(await moveStopToDate(dateEdit.plan, dateEdit.stops.map(s => s.id === updated.id ? updated : s), stop.id, date));
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!onRemove) return;
    setSaving(true);
    setError(null);
    try {
      await onRemove();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove this stop.');
      setSaving(false);
    }
  };

  // Looks like the planner's itinerary row (founder, 8 Dec): the venue's photo
  // with its number on the corner, then time, name and address.
  return (
    <div className="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-border bg-card p-2">
      <StopPhoto url={stop.photo_url} number={index + 1} />
      <div className="min-w-0">
        {!untimed && <p className="text-small font-semibold text-primary-text tabular-nums">{formatTime(stop.time)}</p>}
        <h3 className="truncate text-label text-foreground">{stop.name}</h3>
        {stop.address && <p className="line-clamp-2 text-small text-muted-foreground">{stop.address}</p>}
        <CheckItOut link={stop.vibe_link} variant="pill" className="mt-1.5" />
      </div>
      {canEdit ? <button
        onClick={startEdit}
        aria-label="Edit stop"
        className="flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-card text-primary-text transition-all hover:bg-primary-soft"
      >
        <Pencil size={13} strokeWidth={2.5} />
      </button> : <span />}

      {/* The pencil opens a window, not a drop-down in the row (founder, 17 Dec). */}
      <Dialog open={editing} onOpenChange={(open) => { if (!open && !saving) setEditing(false); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="pr-8 [overflow-wrap:anywhere]">{stop.name}</DialogTitle>
            <DialogDescription>{stop.address ? <span className="inline-flex items-start gap-1"><MapPin size={14} className="mt-0.5 shrink-0" aria-hidden />{stop.address}</span> : 'Edit this stop.'}</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            {datable && <div>
              <label className="block text-label" htmlFor={`stop-date-${stop.id}`}>Date</label>
              <input id={`stop-date-${stop.id}`} type="date" className="ux-field mt-2 w-full" value={date} onChange={(e) => setDate(e.target.value)} />
              <p className="mt-1 text-small text-muted-foreground">A date before or after the plan makes the plan longer to fit it.</p>
            </div>}
            <div>
              <label className="block text-label" htmlFor={`stop-time-${stop.id}`}>Time <span className="text-small font-normal text-muted-foreground">· optional</span></label>
              <div className="mt-2 flex items-center gap-2">
                <input id={`stop-time-${stop.id}`} type="time" className="ux-field min-w-0 flex-1" value={time} onChange={(e) => setTime(e.target.value)} />
                {time && <button type="button" className="btn-ghost btn-sm min-h-11 shrink-0" onClick={() => setTime('')}>Clear time</button>}
              </div>
            </div>
            {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
            <button type="submit" disabled={saving} className="btn-primary w-full"><Save size={16} aria-hidden /> {saving ? 'Saving…' : 'Save'}</button>
          </form>
          {onRemove && (confirmRemove ? (
            <div className="rounded-md bg-destructive-soft p-3">
              <p className="text-small text-destructive-text">Remove {stop.name} from this plan?</p>
              <div className="mt-2 flex gap-2">
                <button onClick={remove} disabled={saving} className="btn-destructive btn-sm flex-1"><Trash2 size={14} /> Remove</button>
                <button onClick={() => setConfirmRemove(false)} disabled={saving} className="btn-outline btn-sm flex-1">Keep</button>
              </div>
            </div>
          ) : (
            <button onClick={() => setConfirmRemove(true)} disabled={saving} className="btn-ghost btn-sm w-full text-destructive-text">
              <Trash2 size={14} /> Remove stop
            </button>
          ))}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** The stop's photo as a rounded square with its number on the corner; a pin when there's no photo. */
function StopPhoto({ url, number }: { url?: string | null; number: number }) {
  const [broken, setBroken] = useState(false);
  return <span className="relative block size-16 shrink-0">
    <span className="flex size-16 items-center justify-center overflow-hidden rounded-md bg-muted text-info" aria-hidden="true">
      {url && !broken
        ? <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" onError={() => setBroken(true)} />
        : <MapPin size={24} />}
    </span>
    <span className="absolute -left-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full border border-border bg-card text-small font-semibold tabular-nums shadow-1">{number}</span>
  </span>;
}
