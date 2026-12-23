import { Code2 } from 'lucide-react';
import { Switch } from './ui/switch';
import { setChecklistOn, useChecklistOn } from '../lib/eventChecklist';

/** Settings > Advanced settings (founder, 20 Dec): extra features, all off by default. For now just the event checklist. */
export function ChecklistSetting() {
  const on = useChecklistOn();
  return <section className="mb-6 flow-box border border-border bg-card p-5" aria-labelledby="advanced-settings">
    <h2 id="advanced-settings" className="mb-4 flex items-center gap-2 text-caption text-muted-foreground"><Code2 size={13} aria-hidden="true" /> Advanced settings</h2>
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
      <div className="min-w-0">
        <label htmlFor="setting-checklist" className="text-label">Event checklist</label>
        <p id="setting-checklist-help" className="text-small text-muted-foreground">Hosts can add a checklist to an event. Invited guests can see it. Saved on this phone or browser.</p>
      </div>
      <Switch id="setting-checklist" aria-describedby="setting-checklist-help" className="shrink-0" checked={on} onCheckedChange={setChecklistOn} />
    </div>
  </section>;
}
