import { useId } from 'react';
import type { PlanDetails } from '../lib/planner';
import { localDate } from '../lib/planner';

/**
 * Event name, start date and time, finish date and time: all optional. The
 * date and time boxes open Android's own pickers in the app (founder, 8 Dec).
 */
export function PlanDetailsFields({ value, onChange, namePlaceholder = 'Give it a name' }: {
  value: PlanDetails; onChange: (next: PlanDetails) => void; namePlaceholder?: string;
}) {
  const id = useId();
  const set = (patch: Partial<PlanDetails>) => onChange({ ...value, ...patch });
  const optional = <span className="text-small font-normal text-muted-foreground"> · optional</span>;
  return <div className="space-y-4">
    <div>
      <label className="block text-label" htmlFor={`${id}-name`}>Event name{optional}</label>
      <input id={`${id}-name`} className="ux-field mt-2 w-full" value={value.name} maxLength={120} placeholder={namePlaceholder}
        onChange={(e) => set({ name: e.target.value })} />
    </div>
    {/* Date, then Time, each with Start and Finish side by side (founder, 8 Dec). */}
    <fieldset>
      <legend className="text-label">Date{optional}</legend>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <label className="min-w-0 text-small text-muted-foreground">Start
          <input type="date" aria-label="Start date" className="ux-field mt-1 w-full min-w-0" value={value.date}
            onChange={(e) => set({ date: e.target.value, ...(value.endDate && e.target.value > value.endDate ? { endDate: e.target.value } : {}) })} />
        </label>
        <label className="min-w-0 text-small text-muted-foreground">Finish
          <input type="date" aria-label="Finish date" className="ux-field mt-1 w-full min-w-0" value={value.endDate} min={value.date || localDate()}
            onChange={(e) => set({ endDate: e.target.value })} />
        </label>
      </div>
      <p className="mt-1 text-small text-muted-foreground">Today if blank.</p>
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
      <p className="mt-1 text-small text-muted-foreground">Starts at 7:00 pm if blank.</p>
    </fieldset>
  </div>;
}
