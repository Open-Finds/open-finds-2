import { useState, type ReactNode } from 'react';
import { Loader2, MapPin, Move } from 'lucide-react';
import type { MemoryStop } from '../lib/supabase';
import type { Shot } from '../lib/albums';
import { Face } from './Face';
import { FullPage } from './FullPage';
import { PhotoMosaic } from './PhotoMosaic';

const NONE = 'none';
/** Every photo of an album: one person's, one shop's, or the ones still waiting for a shop. Its maker holds one to move it. */
export function AlbumPhotosPage({ shots, stops, placeOf, faces, link, failed, onRetry, add, message, toName, onName, onOpen, onOrder, onBack }: {
  shots: Shot[]; stops: MemoryStop[]; placeOf: (shot: Shot) => string | null; faces: { id: string; name: string; me: boolean }[]; link: (photo: string) => string | null | undefined;
  failed: boolean; onRetry: () => void; add?: ReactNode; /** How adding them went. */ message?: ReactNode;
  /** How many I can still give a shop. */
  toName: number; onName: () => void;
  /** Opens one of these. */
  onOpen: (id: string, among: string[]) => void;
  /** Whoever made the album: the new order. True when it is saved. */
  onOrder?: (ids: string[]) => Promise<boolean>; onBack: () => void;
}) {
  const [who, setWho] = useState<string | null>(null);
  const [shop, setShop] = useState<string | null>(null);
  /** The new order, while they are being moved. */
  const [order, setOrder] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const by = faces.find((f) => f.id === who), used = stops.filter((s) => shots.some((p) => placeOf(p) === s.id)), bare = shots.some((p) => !placeOf(p));
  const pick = shop === NONE ? (bare ? shop : null) : used.some((s) => s.id === shop) ? shop : null;
  const seen = shots.filter((p) => (!by || (p.user_id ? p.user_id === by.id : by.me ? p.is_own : p.by_name === by.name)) && (!pick || (placeOf(p) ?? NONE) === pick));
  const spot = (p: Shot) => { const at = order!.indexOf(p.id); return at < 0 ? Infinity : at; };
  const shown = order ? [...seen].sort((a, b) => spot(a) < spot(b) ? -1 : spot(a) > spot(b) ? 1 : 0) : seen;
  // Only with all of them there: the order is the whole album's.
  const moving = onOrder && !by && !pick && !saving && shots.length > 1 ? { on: !!order, onStart: () => { setError(''); setOrder(shots.map((p) => p.id)); }, onSwap: (a: string, b: string) => setOrder((now) => now && now.map((id) => id === a ? b : id === b ? a : id)) } : undefined;
  const save = async () => {
    if (order!.join() === shots.map((p) => p.id).join()) { setOrder(null); return; }
    setSaving(true); setError('');
    if (await onOrder!(order!)) setOrder(null); else setError('That could not be saved. Check your connection and try again.');
    setSaving(false);
  };
  return <FullPage title="Photos" onBack={() => { if (order) { if (!saving) setOrder(null); } else onBack(); }} action={!order && add}
    footer={order && <><p className="mb-2 text-center text-small">Hold and drag any photo, then tap Done.</p>
      <div className="flex gap-2"><button type="button" className="btn-outline min-h-12 flex-1" disabled={saving} onClick={() => setOrder(null)}>Cancel</button>
        <button type="button" className="btn-primary min-h-12 flex-[1.4]" disabled={saving} onClick={() => void save()}>{saving && <Loader2 size={18} className="animate-spin" aria-hidden />}{saving ? 'Saving…' : 'Done'}</button></div>
      {error && <p role="alert" className="mt-2 text-center text-small text-destructive-text">{error}</p>}</>}>
    {!order && message}
    {!order && faces.length > 1 && <div role="group" aria-label="Whose photos" className="-mx-4 flex gap-1 overflow-x-auto px-3 pt-2 [scrollbar-width:none] sm:-mx-6 sm:px-5">
      {[null, ...faces].map((f) => { const on = who === (f?.id ?? null), label = !f ? 'All' : f.me ? 'You' : f.name.trim().split(/\s+/)[0];
        return <button key={f?.id ?? 'all'} type="button" aria-pressed={on} aria-label={f ? `Photos by ${f.me ? 'you' : f.name}` : 'All photos'} className="grid w-[4.5rem] shrink-0 justify-items-center gap-1 py-1" onClick={() => setWho(f?.id ?? null)}>
          <span className={`rounded-full border-[3px] p-0.5 ${on ? 'border-primary' : 'border-transparent'}`}>{f ? <Face name={f.me ? 'You' : f.name} className="size-10" /> : <span aria-hidden className="grid size-10 place-items-center rounded-full bg-foreground text-small font-bold text-background">{shots.length}</span>}</span>
          <span className={`w-full truncate text-center text-small ${on ? 'font-bold' : 'text-muted-foreground'}`}>{label}</span></button>; })}
    </div>}
    {!order && used.length > 0 && (used.length > 1 || bare) && <div role="group" aria-label="Which shop" className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6">
      {[{ id: null, name: 'Every shop' }, ...(bare ? [{ id: NONE, name: 'No shop' }] : []), ...used].map((s) => <button key={s.id ?? 'all'} type="button" aria-pressed={pick === s.id} onClick={() => setShop(s.id)}
        className={`min-h-11 max-w-[14rem] shrink-0 truncate rounded-full border px-4 text-small font-semibold ${pick === s.id ? 'border-primary bg-primary-soft text-primary-text' : 'border-border bg-card'}`}>{s.name}</button>)}</div>}
    {failed && <button type="button" className="btn-outline btn-sm mt-3 min-h-11 w-full" onClick={onRetry}>Photos didn't load. Try again</button>}
    {!order && toName > 0 && (!pick || pick === NONE) && <button type="button" className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-info-soft px-4 text-small font-semibold text-info" onClick={onName}><MapPin size={16} aria-hidden />{toName === 1 ? 'Add the shop for 1 photo' : `Add shops to ${toName} photos`}</button>}
    {moving && !order && <p className="mt-2 flex items-center gap-1.5 text-small text-muted-foreground"><Move size={15} className="shrink-0" aria-hidden />Hold a photo to move it.</p>}
    {shown.length ? <div className="mt-3"><PhotoMosaic shots={shown} link={link} label="Photos" onOpen={(id) => onOpen(id, shown.map((p) => p.id))} moving={moving} noShop={order || !stops.length ? undefined : (p) => p.can_remove && !placeOf(p)} /></div>
      : <p className="mt-6 text-center text-small text-muted-foreground">No photos {by ? `from ${by.me ? 'you' : by.name}` : 'here'} yet.</p>}
  </FullPage>;
}
