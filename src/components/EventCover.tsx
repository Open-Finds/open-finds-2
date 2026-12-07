import { useRef, useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { clearEventPhoto, setEventPhoto } from '../lib/eventPhoto';
import type { Plan } from '../lib/supabase';

/**
 * The photo behind "Event summary" (founder, 7 Dec). Without one, a drawing of
 * friends around a table. The host or a co-host can add, change or remove it.
 */
export function EventCover({ plan, canEdit, onChange }: { plan: Plan; canEdit: boolean; onChange: (plan: Plan) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (task: () => Promise<Plan>) => {
    setBusy(true); setError('');
    try { onChange(await task()); } catch (e) { setError(e instanceof Error ? e.message : 'Could not change the photo.'); }
    finally { setBusy(false); }
  };
  return <div className="mb-4">
    <div className="relative h-44 overflow-hidden rounded-lg border border-border bg-muted sm:h-56">
      {plan.cover_url ? <img src={plan.cover_url} alt="" className="absolute inset-0 size-full object-cover" /> : <FriendsTogether />}
      <h2 className="brand-title absolute bottom-3 left-3 rounded-md bg-background/85 px-3 py-1 text-title text-foreground">Event summary</h2>
      {canEdit && <div className="absolute right-3 top-3 flex gap-2">
        {plan.cover_url && <button type="button" className="ux-icon bg-card/90 text-destructive-text" disabled={busy} aria-label="Remove event photo" onClick={() => void run(() => clearEventPhoto(plan))}><Trash2 size={16} /></button>}
        <button type="button" className="ux-icon bg-card/90 text-primary-text" disabled={busy} aria-label={plan.cover_url ? 'Change event photo' : 'Add event photo'} onClick={() => input.current?.click()}><Camera size={18} /></button>
      </div>}
      {busy && <p role="status" className="absolute inset-x-0 top-3 mx-auto w-fit rounded-full bg-card px-3 py-1 text-small">Saving photo…</p>}
    </div>
    {error && <p role="alert" className="mt-2 text-small text-destructive-text">{error}</p>}
    <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true"
      onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void run(() => setEventPhoto(plan, file)); }} />
  </div>;
}

/** Default cover: four friends around a table under string lights, in the app's colours. */
function FriendsTogether() {
  const lights = [30, 80, 130, 180, 230, 280, 330, 380];
  const people = [
    { x: 105, tone: 'fill-primary' }, { x: 170, tone: 'fill-info' },
    { x: 235, tone: 'fill-ai' }, { x: 300, tone: 'fill-success' },
  ];
  return <svg viewBox="0 0 400 180" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" role="img" aria-label="Friends getting together">
    <path d="M0 18 Q100 48 200 22 T400 20" className="fill-none stroke-border" strokeWidth="2" />
    {lights.map((x, i) => <circle key={x} cx={x} cy={18 + (i % 2 ? 14 : 8)} r="5" className={i % 2 ? 'fill-warning' : 'fill-primary'} />)}
    {people.map((p) => <g key={p.x} className={p.tone}>
      <circle cx={p.x} cy="82" r="17" />
      <rect x={p.x - 26} y="104" width="52" height="46" rx="22" />
    </g>)}
    <rect x="60" y="128" width="280" height="14" rx="7" className="fill-card stroke-border" strokeWidth="2" />
    <rect x="70" y="142" width="10" height="38" className="fill-border" />
    <rect x="320" y="142" width="10" height="38" className="fill-border" />
    {[138, 202, 268].map((x) => <g key={x}>
      <rect x={x - 6} y="110" width="12" height="18" rx="3" className="fill-card stroke-foreground/40" strokeWidth="1.5" />
      <rect x={x - 5} y="116" width="10" height="11" rx="2" className="fill-warning/70" />
    </g>)}
  </svg>;
}
