import { useRef, useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { clearEventPhoto, setEventPhoto } from '../lib/eventPhoto';
import { sortStops, updatePlan, type Plan, type Stop } from '../lib/supabase';
import { ConfirmDialog } from './ConfirmDialog';
import { MoreMenu } from './MoreMenu';
import { PhotoCredit, fromGoogle } from './PhotoCredit';

/**
 * The event's photo with its name on it (founder, 7-8 Dec). Without one, a photo of the first of its places that has one, as on Home,
 * and only then a drawing (founder, 30 Dec 2026). The host or a co-host can add, change or remove their own.
 */
export function EventCover({ plan, stops = [], canEdit, onChange }: { plan: Plan; stops?: Stop[]; canEdit: boolean; onChange: (plan: Plan) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState(false);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState(plan.title);
  // Google's addresses stop working after about a month: the next place's photo is tried, never an empty cover.
  const [dead, setDead] = useState<string[]>([]);
  const placePhoto = plan.cover_url ? undefined : sortStops(stops).find((s) => s.photo_url && !dead.includes(s.photo_url))?.photo_url ?? undefined;
  // On the drawing the camera sits on the grass beside the name, so it never covers the paw that waves.
  const drawn = !plan.cover_url && !placePhoto;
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
      {plan.cover_url ? <img loading="lazy" src={plan.cover_url} alt="" className="absolute inset-0 size-full object-cover" />
        : placePhoto ? <img key={placePhoto} src={placePhoto} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" onError={() => setDead((urls) => [...urls, placePhoto])} /> : <QuokkasTogether />}
      <div className={`absolute bottom-3 left-3 flex flex-col items-start gap-1 ${drawn && canEdit ? 'right-[4.25rem]' : 'right-3'}`}>
        {fromGoogle(placePhoto) && <PhotoCredit credit={null} className="rounded-sm bg-background/85 px-2 py-0.5 !text-foreground" />}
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
      {canEdit && <div className={`absolute right-3 flex gap-2 ${drawn ? 'bottom-3' : 'bottom-16'}`}>
        {plan.cover_url ? <MoreMenu label="More for the event photo" title="Event photo" disabled={busy} className="photo-round photo-chip size-10 after:absolute after:-inset-0.5 after:content-['']" actions={[
          { label: 'Change photo', icon: Camera, onChoose: () => input.current?.click() },
          { label: 'Remove photo', icon: Trash2, danger: true, onChoose: () => setRemoving(true) }]} />
          : <button type="button" className="photo-round photo-chip" disabled={busy} aria-label="Add event photo" onClick={() => input.current?.click()}><Camera size={18} /></button>}
      </div>}
      {busy && <p role="status" className="absolute inset-x-0 top-[calc(env(safe-area-inset-top,0px)+5rem)] mx-auto w-fit rounded-full bg-card px-3 py-1 text-small">Saving photo…</p>}
    </div>
    {error && <p role="alert" className="event-cover-error mt-2 rounded-md bg-card px-3 py-2 text-small text-destructive-text">{error}</p>}
    <ConfirmDialog open={removing} onOpenChange={setRemoving} title="Remove this photo?" body="It goes for everyone in the event." confirm="Remove photo"
      onConfirm={() => run(() => clearEventPhoto(plan))} />
    <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true"
      onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void run(() => setEventPhoto(plan, file)); }} />
  </div>;
}

/**
 * A plan with no photo of its own or of its places: two quokkas out together by the harbour, one winking and one waving
 * (founder, 30 Dec 2026). The one exception to "one quokka at a time". They stand above the plan's name, so nothing covers them.
 * The six drawn themes show their own harbour (looks.css) behind the same grass.
 */
export function QuokkasTogether() {
  return <div className="quokka-scene absolute inset-0">
    <div className="absolute inset-x-0 bottom-0 h-52 sm:h-60">
      <svg aria-hidden viewBox="0 0 1200 208" className="absolute bottom-0 left-1/2 h-full w-auto max-w-none -translate-x-1/2">
        <g className="scene-far">
          <circle cx="716" cy="56" r="25" fill="var(--scene-sun)" />
          <path fill="var(--scene-city)" d="M0 126V96h34V84h26v18h30V74h22v26h36V88h28v14h34V80h24v20h40V92h30v10h36V78h24v22h34V90h26v36zM520 126V88h20V70h18v20h16V60h20v24h18V74h22v22h20v30z" />
          <g fill="none" stroke="var(--scene-bridge)"><path strokeWidth="5" d="M690 114Q800 14 910 114" /><path strokeWidth="3" d="M690 122Q800 46 910 122" />
            <path strokeWidth="2" d="M712 97v20M734 81v36M756 71v46M778 65v52M800 63v54M822 65v52M844 71v46M866 81v36M888 97v20" /></g>
          <path fill="var(--scene-bridge)" d="M650 112h300v6H650zM680 90h13v38h-13zM907 90h13v38h-13z" />
          <path fill="var(--scene-water)" d="M0 124h1200v60H0z" />
          <path fill="var(--scene-sail)" d="M434 122q3-22 21-32q5 16 1 32zM456 122q3-29 24-41q7 21 1 41zM481 122q2-20 18-28q5 14 1 28zM430 121h76v6h-76z" />
          <path fill="none" stroke="var(--scene-sail)" strokeWidth="2" strokeLinecap="round" opacity=".7" d="M446 134h22M702 133h26M744 138h16M300 134h26M860 136h24M980 133h20" />
        </g>
        <path fill="var(--scene-grass)" d="M0 158Q300 128 600 137T1200 152V208H0z" />
        <path fill="none" stroke="var(--scene-blade)" strokeWidth="2.5" strokeLinecap="round" d="M446 147l-3-7M450 147v-9M454 147l3-7M494 145l-2-5M498 145l1-7M706 146l-3-7M710 146v-9M714 146l3-7M756 150l-2-5M760 150l1-7M330 149l-3-7M334 149v-9M880 152l-3-7M884 152v-9" />
        <path fill="var(--scene-shade)" d="M524 147a35 4 0 1 0 70 0a35 4 0 1 0-70 0M597 148a35 4 0 1 0 70 0a35 4 0 1 0-70 0" />
      </svg>
      <img src="/brand/quokka/together.webp" alt="Two quokkas out together by the harbour" width="900" height="726" className="absolute bottom-[27.5%] left-1/2 h-[65%] w-auto max-w-none -translate-x-1/2" />
    </div>
  </div>;
}
