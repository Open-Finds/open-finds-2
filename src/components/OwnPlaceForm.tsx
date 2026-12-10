import { Plus } from 'lucide-react';

export type OwnPlace = { name: string; address: string };

/** A place that isn't a saved venue, such as a house, park or beach (founder, 10 Dec). */
export function OwnPlaceForm({ value, onChange, onAdd, full, hasStops }: {
  value: OwnPlace; onChange: (next: OwnPlace) => void; onAdd: () => void; full: boolean; hasStops: boolean;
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
    <button type="submit" className="btn-outline w-full" disabled={empty || full}><Plus size={17} />{hasStops ? 'Add another stop' : 'Add stop'}</button>
    {full && <p className="text-small text-muted-foreground">Six stops is the most for one plan.</p>}
  </form>;
}
