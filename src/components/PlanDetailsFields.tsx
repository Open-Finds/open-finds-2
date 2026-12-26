import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { PlanDetails } from '../lib/planner';
import { localDate } from '../lib/planner';
import { NO_DATE } from '../lib/noDate';
import { whenSummary } from '../lib/planDetails';

/**
 * Event name, start date and time, finish date and time: all optional. The
 * date and time boxes open Android's own pickers in the app (founder, 8 Dec).
 * Date and time fold away under one row showing what's set, so the pop-up
 * fits above the keyboard; it opens by itself when something is already set.
 */
export function PlanDetailsFields({ value, onChange, namePlaceholder = 'Give it a name' }: {
  value: PlanDetails; onChange: (next: PlanDetails) => void; namePlaceholder?: string;
}) {
  const id = useId();
  const set = (patch: Partial<PlanDetails>) => onChange({ ...value, ...patch });
  const optional = <span className="text-small font-normal text-muted-foreground"> · optional</span>;
  const [open, setOpen] = useState(() => !!((value.date && value.date !== localDate()) || value.endDate || value.startTime || value.endTime));
  return <div className="space-y-4">
    <div>
      <label className="block text-label" htmlFor={`${id}-name`}>Event name{optional}</label>
      <input id={`${id}-name`} className="ux-field mt-2 w-full" value={value.name} maxLength={120} placeholder={namePlaceholder}
        onChange={(e) => set({ name: e.target.value })} />
    </div>
    <button type="button" aria-expanded={open} aria-controls={`${id}-when`} onClick={() => setOpen((o) => !o)}
      className="flex min-h-11 w-full items-center gap-3 rounded-md border border-input bg-card px-3 text-left">
      <span className="min-w-0 flex-1"><span className="block text-label">Date and time{optional}</span>
        <span className="block truncate text-small text-muted-foreground">{whenSummary(value)}</span></span>
      <ChevronDown size={18} aria-hidden className={`shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
    </button>
    {open && <div id={`${id}-when`} className="space-y-4">
    {/* Date, then Time, each with Start and Finish side by side (founder, 8 Dec). */}
    <fieldset>
      <legend className="text-label">Date{optional}</legend>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <label className="min-w-0 text-small text-muted-foreground">Start
          <input type="date" aria-label="Start date" className="ux-field mt-1 w-full min-w-0" value={value.date === NO_DATE ? '' : value.date}
            onChange={(e) => set({ date: e.target.value, ...(value.endDate && e.target.value > value.endDate ? { endDate: e.target.value } : {}) })} />
        </label>
        <label className="min-w-0 text-small text-muted-foreground">Finish
          <input type="date" aria-label="Finish date" className="ux-field mt-1 w-full min-w-0" value={value.endDate} min={value.date || localDate()}
            onChange={(e) => set({ endDate: e.target.value })} />
        </label>
      </div>
    </fieldset>
    <fieldset>
      <legend className="text-label">Time{optional}</legend>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <label className="min-w-0 text-small text-muted-foreground">Start
          <input type="time" aria-label="Start time" className="ux-field mt-1 w-full min-w-0" value={value.startTime} onChange={(e) => set({ startTime: e.target.value })} />
        </label>
        <label className="min-w-0 text-small text-muted-foreground">Finish
          <input type="time" aria-label="Finish time" className="ux-field mt-1 w-full min-w-0" value={value.endTime} onChange={(e) => set({ endTime: e.target.value })} />
        </label>
      </div>
      <p className="mt-1 text-small text-muted-foreground">All day if blank.</p>
    </fieldset>
    </div>}
  </div>;
}
