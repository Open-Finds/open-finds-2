import { useEffect, useState } from 'react';
import { Check, Copy, Save, X } from 'lucide-react';
import { ClearTime } from './ClearTime';
import { detailsOf, passwordProblem, saveEventDetails } from '../lib/eventEdit';
import { getPlanPassword, setPlanPassword, type Plan, type Stop } from '../lib/supabase';
import { EventInfoField } from './EventInfoField';
import { copyToClipboard } from '../lib/invite';
import { addDays } from '../lib/planDays';
import { dayLabel } from '../lib/planDetails';

/**
 * The date card in edit mode: date, start and end time, meet-up place. No finish date. The
 * name is renamed on the cover. For the host of a private event it also holds
 * the event password, so it doesn't sit on the page (founder, 8 Dec).
 */
export function EventDetailsEditor({ plan, stops, onSaved, onCancel, passwordPlanId }: {
  plan: Plan; stops: Stop[];
  onSaved: (result: { plan: Plan; stops: Stop[] }) => void;
  onCancel: () => void;
  /** Set for the host of a private event. */
  passwordPlanId?: string;
}) {
  const [v, setV] = useState(() => detailsOf(plan, stops));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // undefined while loading; '' when there's none.
  const [savedPassword, setSavedPassword] = useState<string | undefined>(passwordPlanId ? undefined : '');
  const [password, setPassword] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!passwordPlanId) return;
    let live = true;
    getPlanPassword(passwordPlanId).then((p) => { if (live) { setSavedPassword(p ?? ''); setPassword(p ?? ''); } },
      () => { if (live) setSavedPassword(''); });
    return () => { live = false; };
  }, [passwordPlanId]);
  const set = (patch: Partial<typeof v>) => setV((old) => ({ ...old, ...patch }));
  const original = detailsOf(plan, stops);
  const changed = (Object.keys(original) as (keyof typeof original)[]).some((k) => original[k] !== v[k])
    || (!!passwordPlanId && savedPassword !== undefined && password.trim() !== savedPassword);
  const save = async () => {
    const problem = passwordPlanId && password.trim() !== savedPassword ? passwordProblem(password) : '';
    if (problem) { setError(problem); return; }
    setBusy(true); setError('');
    try {
      if (passwordPlanId && savedPassword !== undefined && password.trim() !== savedPassword) {
        await setPlanPassword(passwordPlanId, password.trim());
        setSavedPassword(password.trim());
      }
      onSaved(await saveEventDetails(plan, stops, v));
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not save these changes.'); setBusy(false); }
  };
  return <form className="space-y-4 rounded-lg border border-input bg-card p-5 ring-1 ring-ring" onSubmit={(e) => { e.preventDefault(); void save(); }} aria-label="Edit event details">
    {/* Top right, where the pencil was: close without scrolling to the bottom
        (founder, 9 Dec). With changes it saves them, like Save; Save stays below. */}
    <div className="-mr-2 -mt-2 flex items-center justify-between gap-2">
      <h2 className="text-subheading text-foreground">Edit details</h2>
      <button type="button" className="page-round" disabled={busy}
        onClick={() => (changed ? void save() : onCancel())} aria-label={changed ? 'Save and close' : 'Close'}>
        {changed ? <Check size={18} /> : <X size={18} />}
      </button>
    </div>
    <label className="block text-label">Date <span className="text-small font-normal text-muted-foreground">· leave blank to decide later</span>
      <input type="date" className="ux-field mt-2 w-full" value={v.date} onChange={(e) => set({ date: e.target.value })} /></label>
    <div className="grid grid-cols-2 gap-3">
      <div className="relative"><label className="block text-label">Start time
        <input type="time" className={`ux-field mt-2 w-full ${v.startTime ? 'pr-12' : ''}`} value={v.startTime} onChange={(e) => set({ startTime: e.target.value })} /></label>
        {v.startTime && <ClearTime label="Clear the start time" onClick={() => set({ startTime: '' })} />}</div>
      <div className="relative"><label className="block text-label">End time <span className="text-small font-normal text-muted-foreground">· optional</span>
        <input type="time" className={`ux-field mt-2 w-full ${v.endTime ? 'pr-12' : ''}`} value={v.endTime} onChange={(e) => set({ endTime: e.target.value })} /></label>
        {v.endTime && <ClearTime label="Clear the end time" onClick={() => set({ endTime: '' })} />}</div>
    </div>
    {v.days === 1 && !!v.startTime && !!v.endTime && v.endTime <= v.startTime && <p className="text-small text-muted-foreground">Finishes the next morning.</p>}
    {/* The number of days is chosen in Create plan, so a trip only says when it finishes (founder, 22 Dec). */}
    {v.days > 1 && <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-small text-foreground">{v.days} days{v.date && `, finishes ${dayLabel(addDays(v.date, v.days - 1))}`}</p>
      {!stops.some((s) => (s.day ?? 1) > 1) && <button type="button" className="btn-ghost btn-sm text-info" onClick={() => set({ days: 1 })}>Make it one day</button>}
    </div>}
    <p className="text-small text-muted-foreground">Leave both times blank for all day. A new start time moves any stop times you've set by the same amount.</p>
    <label className="block text-label">Meet up <span className="text-small font-normal text-muted-foreground">· optional</span>
      <input className="ux-field mt-2 w-full" value={v.location} placeholder="Where everyone meets" onChange={(e) => set({ location: e.target.value })} /></label>
    {plan.event_info !== undefined && <EventInfoField id="event-info-edit" value={v.info} onChange={(info) => set({ info })} />}
    {passwordPlanId && <div>
      <label className="block text-label" htmlFor="event-password-edit">Event password <span className="text-small font-normal text-muted-foreground">· only you see this</span></label>
      <div className="mt-2 flex items-center gap-2">
        <input id="event-password-edit" className="ux-field min-w-0 flex-1" value={password} maxLength={64} autoComplete="off" disabled={savedPassword === undefined}
          placeholder={savedPassword === undefined ? 'Loading…' : 'None: only in-app invites get in'} onChange={(e) => setPassword(e.target.value)} />
        {savedPassword && <button type="button" className="btn-ghost size-11 shrink-0 p-0 text-info" aria-label="Copy password"
          onClick={async () => { if (await copyToClipboard(savedPassword)) { setCopied(true); window.setTimeout(() => setCopied(false), 1500); } }}>{copied ? <Check size={18} /> : <Copy size={18} />}</button>}
      </div>
      <p className="mt-1 text-small text-muted-foreground">Clear it to remove the password. Changing it locks out people who got in with the old one but haven't RSVP'd.</p>
    </div>}
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    <div className="flex gap-2">
      <button type="submit" className="btn-primary flex-1" disabled={busy}><Save size={16} />{busy ? 'Saving…' : 'Save'}</button>
      <button type="button" className="btn-outline" disabled={busy} onClick={onCancel}><X size={16} />Cancel</button>
    </div>
  </form>;
}
