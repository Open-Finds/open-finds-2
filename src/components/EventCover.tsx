import { useRef, useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { clearEventPhoto, setEventPhoto } from '../lib/eventPhoto';
import { updatePlan, type Plan } from '../lib/supabase';

/**
 * The event's photo with its name on it (founder, 7-8 Dec). Without one, a drawing of
 * friends around a table. The host or a co-host can add, change or remove it.
 */
export function EventCover({ plan, canEdit, onChange }: { plan: Plan; canEdit: boolean; onChange: (plan: Plan) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState(plan.title);
  const run = async (task: () => Promise<Plan>) => {
    setBusy(true); setError('');
    try { onChange(await task()); } catch (e) { setError(e instanceof Error ? e.message : 'Could not change the photo.'); }
    finally { setBusy(false); }
  };
  // Tap the event's name to rename it (founder, 8 Dec).
  const saveName = async () => {
    const title = name.trim();
    setNaming(false);
    if (!title || title === plan.title) { setName(plan.title); return; }
    setError('');
    try { onChange(await updatePlan(plan.id, { title })); }
    catch (e) { setName(plan.title); setError(e instanceof Error ? e.message : 'Could not rename the event.'); }
  };
  // The photo stays put at the top while the page scrolls under it (founder, 8 Dec).
  return <div className="event-cover sticky top-0 z-20 mb-4">
    <div className="relative h-[calc(env(safe-area-inset-top,0px)+13rem)] overflow-hidden rounded-b-lg border-b border-border bg-muted sm:h-[calc(env(safe-area-inset-top,0px)+15rem)]">
      {plan.cover_url ? <img loading="lazy" src={plan.cover_url} alt="" className="absolute inset-0 size-full object-cover" /> : <FriendsTogether />}
      <div className="absolute inset-x-3 bottom-3 flex">
        {naming ? <form className="w-full" onSubmit={(e) => { e.preventDefault(); void saveName(); }}>
          <label className="sr-only" htmlFor="event-name-input">Event name</label>
          <input id="event-name-input" autoFocus value={name} maxLength={120} onChange={(e) => setName(e.target.value)} onBlur={() => void saveName()}
            onKeyDown={(e) => { if (e.key === 'Escape') { setName(plan.title); setNaming(false); } }}
            className="brand-title w-full rounded-md border border-input bg-background px-3 py-1 text-title text-foreground" />
        </form>
        : canEdit ? <h1 className="reference-stroke max-w-full"><button type="button" className="brand-title block max-w-full truncate rounded-md bg-background/85 px-3 pb-2.5 pt-1 text-left text-title text-foreground" title="Tap to rename"
          onClick={() => { setName(plan.title); setNaming(true); }}>{plan.title}<span className="sr-only">, rename</span></button></h1>
        : <h1 className="reference-stroke max-w-full"><span className="brand-title block max-w-full truncate rounded-md bg-background/85 px-3 pb-2.5 pt-1 text-title text-foreground">{plan.title}</span></h1>}
      </div>
      {canEdit && <div className="absolute bottom-16 right-3 flex gap-2">
        {plan.cover_url && <button type="button" className="ux-icon bg-card/90 text-destructive-text" disabled={busy} aria-label="Remove event photo" onClick={() => void run(() => clearEventPhoto(plan))}><Trash2 size={16} /></button>}
        <button type="button" className="ux-icon bg-card/90 text-primary-text" disabled={busy} aria-label={plan.cover_url ? 'Change event photo' : 'Add event photo'} onClick={() => input.current?.click()}><Camera size={18} /></button>
      </div>}
      {busy && <p role="status" className="absolute inset-x-0 top-[calc(env(safe-area-inset-top,0px)+5rem)] mx-auto w-fit rounded-full bg-card px-3 py-1 text-small">Saving photo…</p>}
    </div>
    {error && <p role="alert" className="event-cover-error mt-2 rounded-md bg-card px-3 py-2 text-small text-destructive-text">{error}</p>}
    <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true"
      onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void run(() => setEventPhoto(plan, file)); }} />
  </div>;
}

/** Default cover: four friends around a table under string lights, in the app's colours. */
export function FriendsTogether() {
  const lights = [30, 80, 130, 180, 230, 280, 330, 380];
  const people = [
    { x: 105, tone: 'fill-primary' }, { x: 170, tone: 'fill-info' },
    { x: 235, tone: 'fill-ai' }, { x: 300, tone: 'fill-success' },
  ];
  return <svg viewBox="0 0 400 180" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" role="img" aria-label="Friends getting together">
    <path d="M0 18 Q100 48 200 22 T400 20" className="fill-none stroke-border" strokeWidth="2" />
    {lights.map((x, i) => <circle key={x} cx={x} cy={18 + (i % 2 ? 14 : 8)} r="5" className={i % 2 ? 'fill-warning' : 'fill-primary'} />)}
    {/* The people and their table have the quokka's white sticker edge (founder, 28 Dec 2026): the same shapes, drawn wider underneath. */}
    {['sticker-edge', ''].map((edge) => <g key={edge} className={edge || undefined} strokeLinejoin="round">
      {people.map((p) => <g key={p.x} className={edge ? undefined : p.tone}>
        <circle cx={p.x} cy="82" r="17" />
        <rect x={p.x - 26} y="104" width="52" height="46" rx="22" />
      </g>)}
      <rect x="70" y="142" width="10" height="38" className={edge ? undefined : 'fill-border'} />
      <rect x="320" y="142" width="10" height="38" className={edge ? undefined : 'fill-border'} />
      <rect x="60" y="128" width="280" height="14" rx="7" className={edge ? undefined : 'fill-card stroke-border'} strokeWidth={edge ? undefined : 2} />
      {[138, 202, 268].map((x) => <g key={x}>
        <rect x={x - 6} y="110" width="12" height="18" rx="3" className={edge ? undefined : 'fill-card stroke-foreground/40'} strokeWidth={edge ? undefined : 1.5} />
        {!edge && <rect x={x - 5} y="116" width="10" height="11" rx="2" className="fill-warning/70" />}
      </g>)}
    </g>)}
  </svg>;
}
