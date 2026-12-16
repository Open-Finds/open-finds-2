import { useState } from 'react';
import { MapPin, Pencil, Save, Trash2, X } from 'lucide-react';
import { updateStop, type Stop } from '../lib/supabase';
import { formatTime } from '../lib/time';
import { TimeSelect } from './ui/select';
import { Checkbox } from './ui/checkbox';
import { CheckItOut } from './CheckItOut';

export function StopCard({
  stop,
  index,
  onSaved,
  onRemove,
  canEdit = true,
  untimed = false,
  when,
}: {
  stop: Stop;
  index: number;
  onSaved: (updated: Stop, when?: { date: string; noTime: boolean }) => void | Promise<void>;
  /** Shown as "Remove stop" while editing; leave out when the stop can't be removed. */
  onRemove?: () => Promise<void>;
  canEdit?: boolean;
  /** An all-day event's stop: no time to show. */
  untimed?: boolean;
  /** MD's Settings, tracker 19: the stop's own day, and whether it has no set time. */
  when?: { date: string; noTime: boolean; min: string };
}) {
  const [editing, setEditing] = useState(false);
  const [time, setTime] = useState(stop.time);
  const [date, setDate] = useState(when?.date ?? '');
  const [noTime, setNoTime] = useState(!!when?.noTime);
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startEdit = () => {
    setTime(stop.time);
    setDate(when?.date ?? '');
    setNoTime(!!when?.noTime);
    setError(null);
    setConfirmRemove(false);
    setEditing(true);
  };

  const cancel = () => {
    setEditing(false);
    setError(null);
  };

  // Only the time changes here; venues are changed with Edit plan (founder, 7 Dec).
  const save = async () => {
    if (when && (!date || date < when.min)) { setError('Choose a date on or after the first day of the event.'); return; }
    setSaving(true);
    setError(null);
    try {
      const updated = await updateStop(stop.id, { time });
      await onSaved(updated, when ? { date, noTime } : undefined);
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
  if (!editing) {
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
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-input bg-card p-4 ring-1 ring-ring">
      <div className="mb-3 flex items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-border bg-background text-sm font-bold text-foreground">
          {index + 1}
        </span>
        {noTime ? <p className="min-w-0 flex-1 text-small text-muted-foreground">No set time</p> : <TimeSelect value={time} onChange={setTime} className="min-w-0 flex-1" />}
      </div>
      {when && <div className="mb-3 grid gap-1">
        <label className="text-label" htmlFor={`stop-date-${stop.id}`}>Date</label>
        <input id={`stop-date-${stop.id}`} type="date" className="ux-field w-full min-w-0" min={when.min} value={date} onChange={(e) => setDate(e.target.value)} />
        <label className="flex min-h-11 items-center gap-3 text-body"><Checkbox checked={noTime} onCheckedChange={(on) => setNoTime(on === true)} />No set time</label>
      </div>}
      <h3 className="font-bold text-foreground">{stop.name}</h3>
      {stop.address && <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
        <MapPin size={14} className="text-muted-foreground" /> {stop.address}
      </p>}
      {error && (
        <p className="mt-2 text-xs text-destructive-text">{error}</p>
      )}
      <div className="mt-3 flex gap-2">
        <button
          onClick={save}
          disabled={saving}
          className="btn-primary btn-sm flex-1"
        >
          <Save size={14} /> {saving ? 'Saving...' : 'Save'}
        </button>
        <button
          onClick={cancel}
          disabled={saving}
          className="flex items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-muted-foreground transition-all hover:text-foreground active:scale-[0.98]"
        >
          <X size={14} /> Cancel
        </button>
      </div>
      {onRemove && (confirmRemove ? (
        <div className="mt-3 rounded-md bg-destructive-soft p-3">
          <p className="text-small text-destructive-text">Remove {stop.name} from this plan?</p>
          <div className="mt-2 flex gap-2">
            <button onClick={remove} disabled={saving} className="btn-destructive btn-sm flex-1"><Trash2 size={14} /> Remove</button>
            <button onClick={() => setConfirmRemove(false)} disabled={saving} className="btn-outline btn-sm flex-1">Keep</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setConfirmRemove(true)} disabled={saving} className="btn-ghost btn-sm mt-2 w-full text-destructive-text">
          <Trash2 size={14} /> Remove stop
        </button>
      ))}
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
