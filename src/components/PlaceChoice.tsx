import { MapPin } from 'lucide-react';
import type { MemoryStop } from '../lib/supabase';

/** The album's places as buttons, and one for none of them. */
export function PlaceChoice({ stops, chosen, disabled, none, onChoose }: { stops: MemoryStop[]; chosen?: string | null; disabled?: boolean; none?: string; onChoose: (stop: MemoryStop | null) => void }) {
  return <div className="grid gap-2">{[...stops, ...(none ? [null] : [])].map((stop) => <button key={stop?.id ?? 'none'} type="button" disabled={disabled} aria-pressed={chosen === undefined ? undefined : chosen === (stop?.id ?? null)} onClick={() => onChoose(stop)}
    className={`flex min-h-12 items-center gap-2 rounded-md border px-4 py-2 text-left font-semibold [overflow-wrap:anywhere] ${chosen !== undefined && chosen === (stop?.id ?? null) ? 'border-primary bg-primary-soft text-primary-text' : 'border-border bg-card'}`}>
    {stop && <MapPin size={17} className="shrink-0 text-primary-text" aria-hidden />}{stop?.name ?? none}</button>)}</div>;
}
