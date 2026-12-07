import { useState } from 'react';
import { Save, X } from 'lucide-react';
import { detailsOf, saveEventDetails } from '../lib/eventEdit';
import type { Plan, Stop } from '../lib/supabase';

/** The Event summary card in edit mode: name, date, start and end time, meet-up place. */
export function EventDetailsEditor({ plan, stops, onSaved, onCancel }: {
  plan: Plan; stops: Stop[];
  onSaved: (result: { plan: Plan; stops: Stop[] }) => void;
  onCancel: () => void;
}) {
  const [v, setV] = useState(() => detailsOf(plan, stops));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Partial<typeof v>) => setV((old) => ({ ...old, ...patch }));
  const save = async () => {
    setBusy(true); setError('');
    try { onSaved(await saveEventDetails(plan, stops, v)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not save these changes.'); setBusy(false); }
  };
  return <form className="space-y-4 rounded-lg border border-input bg-card p-5 ring-1 ring-ring" onSubmit={(e) => { e.preventDefault(); void save(); }} aria-label="Edit event details">
    <label className="block text-label">Event name
      <input className="ux-field mt-2 w-full" value={v.title} onChange={(e) => set({ title: e.target.value })} /></label>
    <label className="block text-label">Date
      <input type="date" className="ux-field mt-2 w-full" value={v.date} onChange={(e) => set({ date: e.target.value })} /></label>
    <div className="grid grid-cols-2 gap-3">
      <label className="block text-label">Start time
        <input type="time" className="ux-field mt-2 w-full" value={v.startTime} onChange={(e) => set({ startTime: e.target.value })} /></label>
      <label className="block text-label">End time <span className="text-small font-normal text-muted-foreground">· optional</span>
        <input type="time" className="ux-field mt-2 w-full" value={v.endTime} onChange={(e) => set({ endTime: e.target.value })} /></label>
    </div>
    <p className="text-small text-muted-foreground">A new start time moves every stop by the same amount.</p>
    <label className="block text-label">Meet up <span className="text-small font-normal text-muted-foreground">· optional</span>
      <input className="ux-field mt-2 w-full" value={v.location} placeholder="Where everyone meets" onChange={(e) => set({ location: e.target.value })} /></label>
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    <div className="flex gap-2">
      <button type="submit" className="btn-primary flex-1" disabled={busy}><Save size={16} />{busy ? 'Saving…' : 'Save'}</button>
      <button type="button" className="btn-outline" disabled={busy} onClick={onCancel}><X size={16} />Cancel</button>
    </div>
  </form>;
}
