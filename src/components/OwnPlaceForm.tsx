import { Plus } from 'lucide-react';

export type OwnPlace = { name: string; address: string };

/** A place that isn't a saved venue, such as a house, park or beach (founder, 10 Dec). */
export function OwnPlaceForm({ value, onChange, onAdd, full, hasStops, time }: {
  value: OwnPlace; onChange: (next: OwnPlace) => void; onAdd: () => void; full: boolean; hasStops: boolean;
  /** MD's Settings, tracker 27: the stop's time, typed before it is added. `day` names the day it goes on, for a trip. */
  time?: { value: string; onChange: (time: string) => void; day?: string };
}) {
  const optional = <span className="text-small font-normal text-muted-foreground">· optional</span>;
  const empty = !value.name.trim() && !value.address.trim();
  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!empty && !full) onAdd(); }}>
    <div>
      <label className="block text-label" htmlFor="own-place">Place {optional}</label>
      <input id="own-place" className="ux-field mt-2 w-full" value={value.name} maxLength={120} autoComplete="off" placeholder="Sister's house, the park, the beach"
        onChange={(e) => onChange({ ...value, name: e.target.value })} />
    </div>
    <div>
      <label className="block text-label" htmlFor="own-address">Address {optional}</label>
      <input id="own-address" className="ux-field mt-2 w-full" value={value.address} maxLength={300} autoComplete="off" placeholder="Street and suburb"
        onChange={(e) => onChange({ ...value, address: e.target.value })} />
    </div>
    {time && <div>
      <label className="block text-label" htmlFor="own-time">Time {optional}</label>
      <div className="mt-2 flex items-center gap-2">
        <input id="own-time" type="time" className="ux-field min-w-0 flex-1" value={time.value} onChange={(e) => time.onChange(e.target.value)} />
        {time.value && <button type="button" className="btn-ghost btn-sm min-h-11 shrink-0" onClick={() => time.onChange('')}>Clear time</button>}
      </div>
      <p className="mt-1 text-small text-muted-foreground">{time.day ? `Goes on ${time.day}. Pick another day above first to put it there.` : 'Leave it blank for no set time.'}</p>
    </div>}
    <button type="submit" className="btn-outline w-full" disabled={empty || full}><Plus size={17} />{hasStops ? 'Add another stop' : 'Add stop'}</button>
    {full && <p className="text-small text-muted-foreground">Six stops is the most for one day.</p>}
  </form>;
}
