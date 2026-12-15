import { useEffect, useState } from 'react';
import { CalendarPlus, Check, Layers, Plus } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { cn } from '../lib/utils';
import { createCollection, fetchCollections, type Collection } from '../lib/supabase';
import { sendRecommendationMessage, type SharedVenue } from '../lib/aiSave';
import { ShareMessageComposer } from './ShareMessageComposer';
import { cleanVenueName } from '../lib/publicRecommendation.js';
import { allLayouts, renderLayout, type MdSettings, type QuickShareLayout } from '../lib/mdSettings';

/** MD's Settings, tracker 6: collections picked while the venue is being found. The venue is saved into them once found. */
export function CollectionChooser({ selected, onChange, note }: {
  selected: string[]; onChange: (ids: string[]) => void;
  /** Said under the ticked collections, when the venue isn't saved by itself once found. */
  note?: string;
}) {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void fetchCollections().then(list => { if (active) setCollections(list); }).catch(() => { if (active) setError("Couldn't load your collections."); });
    return () => { active = false; };
  }, []);
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter(item => item !== id) : [...selected, id]);
  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    const existing = collections.find(item => item.name.trim().toLowerCase() === trimmed.toLowerCase());
    if (existing) { if (!selected.includes(existing.id)) toggle(existing.id); setName(''); return; }
    setBusy(true); setError('');
    try {
      const created = await createCollection(trimmed);
      setCollections(current => [created, ...current]);
      onChange([...selected, created.id]);
      setName('');
    } catch { setError("Couldn't create it. Try again."); }
    finally { setBusy(false); }
  };
  return <div className="grid gap-2">
    <p className="text-label">Save to collections</p>
    {collections.length > 0 && <div className="flex flex-wrap gap-2" role="group" aria-label="Collections">
      {collections.map(collection => {
        const on = selected.includes(collection.id);
        return <button key={collection.id} type="button" aria-pressed={on} onClick={() => toggle(collection.id)}
          className={cn('inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            on ? 'border-primary bg-primary-soft text-primary-text' : 'border-border bg-card')}>
          {on && <Check size={14} aria-hidden="true" />}{collection.name}
        </button>;
      })}
    </div>}
    <div className="flex gap-2">
      <Input aria-label="New collection" placeholder="New collection" maxLength={60} value={name} enterKeyHint="done"
        onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void create(); } }} />
      <Button type="button" variant="outline" disabled={!name.trim() || busy} onClick={() => void create()}><Plus aria-hidden="true" />Add</Button>
    </div>
    {selected.length > 0 && <p className="text-small text-muted-foreground">{note ?? `The venue will be saved into ${selected.length === 1 ? 'this collection' : `these ${selected.length} collections`} once it's found. You can close this.`}</p>}
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
  </div>;
}

/** MD's Settings, tracker 5: queue a plan while the venue is being found. */
export function PlanWhileReading({ queued, onChange }: { queued: boolean; onChange: (queued: boolean) => void }) {
  return <div className="grid gap-1">
    <Button type="button" variant={queued ? 'secondary' : 'outline'} aria-pressed={queued} onClick={() => onChange(!queued)}>
      <CalendarPlus aria-hidden="true" />{queued ? 'Plan will open when found' : 'Create plan'}
    </Button>
    {queued && <p className="text-small text-muted-foreground">The planner opens with this venue as soon as it's found. Tap again to cancel.</p>}
  </div>;
}

/** MD's Settings, tracker 4: the saved Quick Share layouts to pick from. The default is always first. */
export function LayoutPicker({ settings, value, onChange }: { settings: MdSettings; value: string; onChange: (id: string) => void }) {
  return <div className="grid gap-2" role="radiogroup" aria-label="Quick Share layouts">
    {allLayouts(settings).map(layout => {
      const on = layout.id === value;
      return <button key={layout.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(layout.id)}
        className={cn('rounded-md border p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          on ? 'border-primary bg-primary-soft' : 'border-border bg-card')}>
        <span className="block text-label">{layout.name}</span>
        <span className="line-clamp-2 whitespace-pre-line text-small text-muted-foreground">{layout.template}</span>
      </button>;
    })}
  </div>;
}

export function AdvancedQuickShareButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return <Button type="button" variant="outline" aria-expanded={open} onClick={onToggle}>
    <Layers aria-hidden="true" />{open ? 'Hide Advanced Quick Share' : 'Advanced Quick Share'}
  </Button>;
}

/**
 * Michael's Quick Share (tracker 4): one message built from a layout (your message, name, address, the original post link,
 * "Quick Shared using The Unsaved"), shown in a second box, sent in one step. With Advanced Quick Share on, the layouts can be
 * switched and "Create plan and Share" sends the message and then opens the planner.
 */
export function MdQuickSharePanel({ venue, link, message, onMessage, settings, layoutId, onLayout, advanced, onPlan, onEditPlan, onBack }: {
  venue: SharedVenue;
  link: string;
  message: string;
  onMessage: (value: string) => void;
  settings: MdSettings;
  layoutId: string;
  onLayout: (id: string) => void;
  advanced: boolean;
  onPlan: (venue: SharedVenue) => void;
  /** Tracker 17: check the plan's details first. Nothing is shared until that is done. */
  onEditPlan?: () => void;
  onBack: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [planAfter, setPlanAfter] = useState<SharedVenue>();
  const layouts = allLayouts(settings);
  const layout: QuickShareLayout = layouts.find(item => item.id === layoutId) ?? layouts[0];
  const text = renderLayout(layout.template, { message, name: cleanVenueName(venue.name), address: venue.address, link: venue.link ?? link });

  const share = async (thenPlan: boolean) => {
    if (busy || !text) return;
    setBusy(true); setStatus('');
    try {
      const result = await sendRecommendationMessage(text);
      if (result === 'copied') setStatus('Message copied. Paste it into your chat.');
      if (thenPlan && result !== 'cancelled') setPlanAfter(venue);
    } catch {
      setStatus("Couldn't share. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return <div className="grid gap-3">
    <ShareMessageComposer value={message} onChange={onMessage} disabled={busy} />
    {advanced && layouts.length > 1 && <LayoutPicker settings={settings} value={layout.id} onChange={onLayout} />}
    <div className="grid gap-1">
      <p className="text-label">Message to send</p>
      <pre className="whitespace-pre-wrap break-words rounded-md border border-border bg-muted p-3 text-small">{text}</pre>
    </div>
    {status && <p role="status" className="text-small text-muted-foreground">{status}</p>}
    {planAfter ? <div className="grid gap-2 rounded-md border border-border p-3">
      <p className="text-label">Shared. Open the plan?</p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="ghost" onClick={() => setPlanAfter(undefined)}>Close</Button>
        <Button onClick={() => onPlan(planAfter)}>Open plan</Button>
      </div>
    </div> : <div className={cn('grid gap-2', (advanced || onEditPlan) && 'grid-cols-2')}>
      <Button disabled={busy || !text} onClick={() => void share(false)}>Quick Share</Button>
      {(advanced || onEditPlan) && <Button variant="outline" disabled={busy || !text} onClick={() => onEditPlan ? onEditPlan() : void share(true)}>Create plan and Share</Button>}
    </div>}
    <Button variant="ghost" disabled={busy} onClick={onBack}>Back</Button>
  </div>;
}
