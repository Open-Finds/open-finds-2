import { useState } from 'react';
import { Check, Loader2, Plus, Search } from 'lucide-react';
import { searchGooglePlaces, type GooglePlaceChoice } from '../lib/apiKeys';
import { ProviderUnavailableError } from '../lib/providerErrors';
import { categoryOf, venueKey, type PlannerVenue } from '../lib/planner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

const asVenue = (p: GooglePlaceChoice): PlannerVenue => ({ id: `google:${p.name}|${p.address}`, name: p.name, address: p.address, category: categoryOf({ type: p.type ?? 'food', tags: null, name: p.name }),
  source: 'external', link: null, lat: p.lat, lon: p.lon, tags: [], entityKind: 'venue' });

/**
 * "Find more places": places from Google, only when someone asks (founder, 17 Dec). Every search costs money, so one
 * is sent per tap on Search, never while typing.
 */
export function FindPlacesDialog({ near, isIn, full, onAdd, onClose }: {
  near: { lat: number; lon: number } | null; isIn: (venue: PlannerVenue) => boolean; full: boolean; onAdd: (venue: PlannerVenue) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [places, setPlaces] = useState<PlannerVenue[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const search = async () => {
    const words = query.trim();
    if (!words || busy) return;
    setBusy(true); setError('');
    try {
      const found = (await searchGooglePlaces(words, undefined, near, 10)).map(asVenue);
      setPlaces(found.filter((v, i) => found.findIndex((x) => venueKey(x) === venueKey(v)) === i));
    } catch (e) {
      setError(e instanceof ProviderUnavailableError ? 'Search is busy right now. Try again in a moment.' : 'Could not search. Check your connection and try again.');
    } finally { setBusy(false); }
  };
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className="sm:max-w-md">
    <DialogHeader><DialogTitle className="pr-8">Find more places</DialogTitle><DialogDescription>New places from Google, not only the ones you saved.</DialogDescription></DialogHeader>
    <form className="grid grid-cols-[minmax(0,1fr)_auto] gap-2" onSubmit={(e) => { e.preventDefault(); void search(); }}>
      <label className="sr-only" htmlFor="find-places">What are you looking for?</label>
      <input id="find-places" className="ux-field w-full min-w-0" value={query} maxLength={200} placeholder="Ramen in Shibuya" onChange={(e) => setQuery(e.target.value)} />
      <button type="submit" className="btn-primary" disabled={busy || !query.trim()}>{busy ? <Loader2 size={17} className="animate-spin" aria-hidden /> : <Search size={17} aria-hidden />}Search</button>
    </form>
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    {full && <p role="status" className="text-small text-muted-foreground">This day has six stops, the most for one day.</p>}
    {places && (places.length ? <ul className="divide-y divide-border" aria-label="Places found">{places.map((v) => {
      const added = isIn(v);
      return <li key={v.id} className="flex items-center gap-3 py-2">
        <p className="min-w-0 flex-1 [overflow-wrap:anywhere]"><span className="look-heading block font-semibold">{v.name}</span><span className="block text-small text-muted-foreground">{v.address}</span></p>
        <button type="button" className="btn-outline btn-sm min-h-11 shrink-0" disabled={added || full} aria-label={added ? `${v.name} is in this day` : `Add ${v.name}`} onClick={() => onAdd(v)}>{added ? <><Check size={16} aria-hidden />Added</> : <><Plus size={16} aria-hidden />Add</>}</button>
      </li>;
    })}</ul> : !busy && <p className="text-small text-muted-foreground">Nothing found. Try adding the city.</p>)}
  </DialogContent></Dialog>;
}
