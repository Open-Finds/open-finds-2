import { LocateFixed, Ruler } from 'lucide-react';
import type { StopDistanceState } from '../lib/mdStopDistances';
import { distanceKm } from '../lib/planner';
import { formatDistance } from '../lib/mdDistance';
import type { DistanceUnit } from '../lib/mdSettings';
import type { Stop } from '../lib/supabase';

/** The line under a stop: how far it is. Tap it to measure from the other place. */
export function StopDistance({ stops, index, state, units, onToggle }: {
  stops: Stop[]; index: number; state: StopDistanceState; units: DistanceUnit; onToggle: () => void;
}) {
  if (!state.shown) return null;
  const here = state.coords[stops[index].id];
  const before = index > 0 ? state.coords[stops[index - 1].id] : null;
  const origin = state.from === 'you' ? state.you : before;
  if (state.from === 'previous' && index === 0) return null;
  const text = state.busy && !here ? 'Measuring…'
    : !here ? 'Address not found'
    : !origin ? (state.from === 'previous' ? 'Previous stop not found' : 'Your location')
    : `${formatDistance(distanceKm(origin, here), units)} from ${state.from === 'you' ? 'you' : `stop ${index}`}`;
  return <button type="button" onClick={onToggle} aria-label={`${text}. Tap to measure from ${state.from === 'you' ? 'the stop before' : 'where you are'}`}
    className="mt-1.5 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-small text-info hover:bg-muted">
    {state.from === 'you' ? <LocateFixed size={14} aria-hidden="true" /> : <Ruler size={14} aria-hidden="true" />}{text}
  </button>;
}

export function StopDistanceButton({ state, onShow, onHide }: { state: StopDistanceState; onShow: () => void; onHide: () => void }) {
  return <div className="mb-3 grid gap-1">
    <button type="button" className="btn-ghost btn-sm min-h-11 justify-start text-info" onClick={state.shown ? onHide : onShow} disabled={state.busy}>
      <Ruler size={16} aria-hidden="true" />{state.shown ? 'Hide distances' : 'Show distances'}
    </button>
    {state.shown && <p className="text-small text-muted-foreground">Straight-line distances. Tap one to measure from {state.from === 'you' ? 'the stop before' : 'where you are'}.</p>}
    {state.error && <p role="alert" className="text-small text-destructive-text">{state.error}</p>}
  </div>;
}
