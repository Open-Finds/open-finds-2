import { useState } from 'react';
import { LocateFixed, Search } from 'lucide-react';
import { Button } from './ui/button';
import { SegmentedControl } from './ui/segmented-control';
import { geocodeAddress } from '../lib/apiKeys';
import { GeolocationFailure, locateUser, type Coord } from '../lib/geolocation';
import { locateFromSaves } from '../lib/suburbs';

export type DistanceFrom = { coord: Coord; label: string };

/** MD's Settings, tracker 22: where distances are measured from while places are added to a plan. Nothing is looked up until it's asked for. */
export function MdDistanceBar({ saved, from, onFrom, previous, measure, onMeasure }: {
  saved: { address: string; lat: number | null; lon: number | null }[];
  from: DistanceFrom | null;
  onFrom: (from: DistanceFrom | null) => void;
  /** The last stop chosen, when there is one. */
  previous?: string;
  measure: 'start' | 'previous';
  onMeasure: (measure: 'start' | 'previous') => void;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (find: () => Promise<DistanceFrom | null>, failed: string) => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const found = await find();
      if (found) { onFrom(found); onMeasure('start'); } else setError(failed);
    } catch (cause) {
      setError(cause instanceof GeolocationFailure ? cause.message : failed);
    } finally { setBusy(false); }
  };
  const search = () => {
    const place = text.trim();
    if (!place) { setError('Enter an address, suburb or postcode first.'); return; }
    void run(async () => {
      // A suburb you have saves in is free and instant; a street address or postcode is looked up.
      const coord = (/\d/.test(place) ? null : locateFromSaves(place, saved)) ?? await geocodeAddress(place);
      return coord ? { coord, label: place } : null;
    }, `Couldn't find “${place}”. Check the spelling, or add the suburb.`);
  };
  return <div className="mt-3 grid gap-2 rounded-lg border border-border bg-card p-3" role="group" aria-label="Distances">
    <label htmlFor="md-distance-from" className="text-label">Show distance from</label>
    <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2">
      <input id="md-distance-from" type="text" className="ux-field w-full min-w-0" autoComplete="off" enterKeyHint="search" placeholder="Address, suburb or postcode" value={text}
        onChange={event => { setText(event.target.value); setError(''); }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); search(); } }} />
      <Button type="button" size="icon" variant="outline" className="shrink-0" aria-label="Find this place" disabled={busy} onClick={search}><Search aria-hidden="true" /></Button>
      <Button type="button" size="icon" variant="outline" className="shrink-0" aria-label="Use my location" disabled={busy}
        onClick={() => void run(async () => ({ coord: await locateUser(), label: 'your location' }), "Couldn't get your location. Enter a suburb instead.")}><LocateFixed aria-hidden="true" /></Button>
    </div>
    {busy && <p role="status" className="text-small text-muted-foreground">Finding…</p>}
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    {previous && <SegmentedControl ariaLabel="Measure distance from" className="w-full [&>button]:px-2" value={measure} onChange={onMeasure}
      options={[{ value: 'start', label: 'Place entered' }, { value: 'previous', label: 'Previous stop' }]} />}
    {!error && !busy && <p className="text-small text-muted-foreground">{measure === 'previous' && previous ? `Straight-line distance from ${previous}.`
      : from ? `Straight-line distance from ${from.label}.` : 'Enter a place, or use your location, to see distances on your saved venues.'}</p>}
  </div>;
}
