import { useEffect, useId, useMemo, useState } from 'react';
import { Loader2, Plus, Search } from 'lucide-react';
import { fetchSavedVenues, type MemoryPlace, type SavedVenue } from '../lib/supabase';
import { searchGooglePlaces } from '../lib/apiKeys';
import { samePlace } from '../lib/friendActivity';
import { typeForCategory, venuesForNames } from '../lib/knownVenues';
import { suburbOf } from '../lib/venuePage';

const SUGGESTED = 4;
const FOUND = 5;

const fromMine = (v: SavedVenue): MemoryPlace => ({
  name: v.name, address: v.address, type: v.type, lat: v.lat, lon: v.lon, tags: v.tags, photo_url: v.photo_url, venue_id: v.venue_id ?? null,
  mine: { id: v.id, visited: v.visited },
});

/**
 * Any place, saved or not, opened on the page itself: mine are searched as I type, then places The Unsaved knows,
 * and Google (a paid lookup) only when those have nothing or the person says it isn't there.
 */
export function PlaceSearch({ chosen, disabled, onAdd }: { chosen: { name: string; address: string }[]; disabled?: boolean; onAdd: (place: MemoryPlace) => void }) {
  const id = useId();
  const [venues, setVenues] = useState<SavedVenue[]>([]);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<MemoryPlace[] | null>(null);
  /** The last answer came from places we know, so Google can still be asked. */
  const [canAskGoogle, setCanAskGoogle] = useState(false);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState('');
  // Without them, every place can still be looked up.
  useEffect(() => {
    let live = true;
    fetchSavedVenues().then((rows) => { if (live) setVenues(rows); }, () => {});
    return () => { live = false; };
  }, []);

  const words = search.trim().toLowerCase();
  // Places I've been to come first: that is what a memory is about.
  const mine = useMemo(() => venues.filter((v) => !chosen.some((p) => samePlace(p, v)) && (!words || `${v.name} ${v.address}`.toLowerCase().includes(words)))
    .sort((a, b) => Number(b.visited) - Number(a.visited)).slice(0, words ? FOUND : SUGGESTED), [venues, chosen, words]);

  const add = (place: MemoryPlace) => {
    // A place found by searching may already be one of mine.
    const saved = venues.find((v) => samePlace(v, place));
    onAdd(saved ? fromMine(saved) : place);
    setSearch(''); setFound(null); setError('');
  };
  const look = async (google: boolean) => {
    const query = search.trim();
    if (query.length < 2 || looking) return;
    setLooking(true); setError('');
    try {
      const known = google ? [] : (await venuesForNames([{ name: query }]).catch(() => [])).flatMap((v): MemoryPlace[] => v
        ? [{ name: v.name, address: v.address, type: typeForCategory(v.category), lat: v.lat, lon: v.lon, tags: [], photo_url: null, venue_id: v.id }] : []);
      setCanAskGoogle(known.length > 0);
      setFound(known.length ? known : (await searchGooglePlaces(query, undefined, null, FOUND)).slice(0, FOUND)
        .map((p): MemoryPlace => ({ name: p.name, address: p.address, type: p.type ?? 'food', lat: p.lat, lon: p.lon, tags: [], photo_url: null })));
    } catch { setError('Place search is not working right now. Try again soon, or pick one of your saved places.'); }
    setLooking(false);
  };
  const option = (place: MemoryPlace) => <li key={`${place.name}|${place.address}`}>
    <button type="button" className="flex min-h-12 w-full items-center gap-3 rounded-md px-2 py-1.5 text-left [overflow-wrap:anywhere] hover:bg-muted" disabled={disabled} onClick={() => add(place)}>
      <Plus size={18} className="shrink-0 text-info" aria-hidden />
      <span className="min-w-0"><span className="block font-semibold">{place.name}</span><span className="block text-small text-muted-foreground">{place.mine ? suburbOf(place.address) : place.address}</span></span>
    </button>
  </li>;
  return <div>
    <label className="sr-only" htmlFor={id}>Search for a place</label>
    <input id={id} className="ux-field w-full" value={search} disabled={disabled} placeholder="Search any place, saved or not"
      onChange={(e) => { setSearch(e.target.value); setFound(null); setError(''); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void look(false); } }} />
    {mine.length > 0 && !found && <ul className="mt-1" aria-label="Your places">{mine.map((v) => option(fromMine(v)))}</ul>}
    {found && found.length > 0 && <ul className="mt-1" aria-label="Places found">{found.map(option)}</ul>}
    {found && !found.length && <p role="status" className="mt-2 text-small text-muted-foreground">Nothing found. Try the name with its suburb.</p>}
    {error && <p role="alert" className="mt-2 text-small text-destructive-text">{error}</p>}
    {words.length > 1 && (!found || canAskGoogle) && <button type="button" className="btn-outline btn-sm mt-2 min-h-11 w-full" disabled={looking || disabled} onClick={() => void look(!!found)}>
      {looking ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Search size={16} aria-hidden />}{looking ? 'Looking…' : found ? 'Not here? Look further' : 'Not in your venues? Look it up'}
    </button>}
  </div>;
}
