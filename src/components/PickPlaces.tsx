import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { SavedVenue } from '../lib/supabase';
import { kindAndPlace } from '../lib/discoverPlaces';
import { categoryOf } from '../lib/taxonomy';
import { matchesVenueSearch } from '../lib/venueSearch';
import { FullPage } from './FullPage';
import { PlaceRow, PlaceThumb, SearchBox } from './planner/Calm';

const PAGE = 40;

/** Places I have saved, ticked into a collection several at once (founder, 30 Dec 2026: an empty collection only said to go to a venue's page). */
export function PickPlaces({ into, venues, onAdd, onBack }: { into: string; /** The ones that aren't in it yet. */ venues: SavedVenue[]; /** Gives back how many could not be added. */ onAdd: (ids: string[]) => Promise<number>; onBack: () => void }) {
  const [query, setQuery] = useState(''), [picked, setPicked] = useState<string[]>([]), [shown, setShown] = useState(PAGE), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const found = venues.filter((v) => matchesVenueSearch(v, query)), n = picked.length;
  const add = async () => {
    setBusy(true); setError('');
    const failed = await onAdd(picked);
    setBusy(false);
    if (failed) { setPicked((now) => now.slice(-failed)); setError(`${failed} could not be added. Check your connection and try again.`); } else onBack();
  };
  return <FullPage title="Add places" onBack={() => { if (!busy) onBack(); }} footer={<>
    {error && <p role="alert" className="mb-2 text-center text-small text-destructive-text">{error}</p>}
    <button type="button" className="btn-primary btn-lg w-full" disabled={!n || busy} onClick={() => void add()}>{busy && <Loader2 size={18} className="animate-spin" aria-hidden />}{busy ? 'Adding…' : n ? `Add ${n} ${n === 1 ? 'place' : 'places'}` : 'Tick places to add'}</button></>}>
    <p className="mb-3 mt-2 text-small text-muted-foreground [overflow-wrap:anywhere]">They go in “{into}”, and stay in your places too.</p>
    <SearchBox value={query} onChange={(text) => { setQuery(text); setShown(PAGE); }} label="Search your places" />
    {found.length ? <div role="group" aria-label="Your places" className="mt-2">{found.slice(0, shown).map((v) => <PlaceRow key={v.id} name={v.name} line={kindAndPlace(v)} thumb={<PlaceThumb category={categoryOf(v)} raw={v} />} on={picked.includes(v.id)} disabled={busy}
      onToggle={() => setPicked((now) => now.includes(v.id) ? now.filter((id) => id !== v.id) : [...now, v.id])} />)}</div>
      : <p className="mt-8 text-center text-small text-muted-foreground">{query ? 'None of your places match that.' : 'Everything you have saved is in it already.'}</p>}
    {found.length > shown && <button type="button" className="btn-ai-soft mt-4 w-full" onClick={() => setShown(shown + PAGE)}>Show more</button>}
  </FullPage>;
}
