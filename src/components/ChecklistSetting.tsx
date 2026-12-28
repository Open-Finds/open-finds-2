import { Switch } from './ui/switch';
import { setChecklistOn, useChecklistOn } from '../lib/eventChecklist';

/** Settings > Event checklist (founder, 20 Dec): an extra for hosts, off by default. */
export function ChecklistSetting() {
  const on = useChecklistOn();
  return <section className="rounded-lg border border-border bg-card p-4" aria-label="Event checklist">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
      <div className="min-w-0">
        <label htmlFor="setting-checklist" className="text-label">Checklists on events</label>
        <p id="setting-checklist-help" className="text-small text-muted-foreground">Hosts can add a checklist to an event. Invited guests can see it. Saved on this phone or browser.</p>
      </div>
      <Switch id="setting-checklist" aria-describedby="setting-checklist-help" className="shrink-0" checked={on} onCheckedChange={setChecklistOn} />
    </div>
  </section>;
}
