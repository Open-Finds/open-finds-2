import { useEffect, useRef } from 'react';
import { Check, MapPin } from 'lucide-react';
import type { MemoryPlace, MemoryStop } from '../lib/supabase';

const idOf = (stop: MemoryStop | MemoryPlace | null) => !stop ? null : 'id' in stop ? stop.id : `${stop.name}|${stop.address}`;

/** The album's shops as small blue buttons on one line that swipes sideways, and one for none of them (founder, 26 Dec 2026). */
export function PlaceChoice<T extends MemoryStop | MemoryPlace>({ stops, chosen, disabled, none, label = 'In this album', onChoose }: { stops: T[]; chosen?: string | null; disabled?: boolean; none?: string; label?: string; onChoose: (stop: T | null) => void }) {
  const row = useRef<HTMLDivElement>(null), first = idOf(stops[0] ?? null);
  // The one chosen, or the one used last, is never off the side.
  useEffect(() => { const el = row.current, on = el?.querySelector<HTMLElement>('[aria-pressed=true]'); if (el) el.scrollLeft = on ? on.offsetLeft - 16 : 0; }, [first]);
  return <div ref={row} role="group" aria-label={label} className="relative -mx-1 flex min-w-0 gap-1.5 overflow-x-auto px-1 [scrollbar-width:none]">{[...(none ? [null] : []), ...stops].map((stop) => {
    const on = chosen !== undefined && chosen === idOf(stop);
    // Small to look at, still a full finger tall to tap.
    return <button key={idOf(stop) ?? 'none'} type="button" disabled={disabled} aria-pressed={chosen === undefined ? undefined : on} onClick={() => onChoose(stop)} className="group flex h-11 shrink-0 items-center disabled:opacity-60">
      <span className={`flex h-8 items-center gap-1 rounded-full px-3 text-xs font-semibold ${on ? 'bg-info text-info-foreground' : 'bg-info-soft text-info'}`}>
        {on ? <Check size={13} className="shrink-0" aria-hidden /> : stop && <MapPin size={13} className="shrink-0" aria-hidden />}<span className="max-w-44 truncate">{stop?.name ?? none}</span></span></button>;
  })}</div>;
}
