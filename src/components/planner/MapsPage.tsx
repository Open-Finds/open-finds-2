import { useEffect, useRef, useState } from 'react';
import { MapPin, PenLine, Search } from 'lucide-react';
import { searchGooglePlaces, suggestAddresses, type AddressSuggestion } from '../../lib/apiKeys';
import type { Coord } from '../../lib/geolocation';
import { earlierPlaces } from '../../lib/mapsPlaces';
import { categoryOf, ownPlace, venueKey, type PlannerVenue } from '../../lib/planner';
import { ProviderUnavailableError } from '../../lib/providerErrors';
import { PlaceRow, PlanPage, SearchBox, SectionTitle, TextButton } from './Calm';
import { useToast } from './useToast';

/** `placeId`: Google's own id, to fetch the full address once the place is added. */
export type MapsPick = { venue: PlannerVenue; placeId?: string };
const fromSuggestion = (s: AddressSuggestion): MapsPick[] => { const venue = ownPlace({ name: s.main, address: s.text.replace(/, Australia$/, '') }); return venue ? [{ venue, placeId: s.place_id }] : []; };
const icon = (Icon: typeof MapPin) => <span className="grid size-12 shrink-0 place-items-center rounded-md bg-muted text-info" aria-hidden><Icon size={20} /></span>;

/** Search on Maps: one box for any place or home address, several at once (founder, 22 Dec). */
export function MapsPage({ owner, startQuery, near, room, day, taken, onBack, onAdd, onLater }: {
  owner: string; startQuery: string; near: Coord | null; room: number; day: string; taken: (v: PlannerVenue) => boolean;
  onBack: () => void; onAdd: (picks: MapsPick[]) => void;
  /** "Decide the place later", when the plan can still do without one. */
  onLater?: () => void;
}) {
  const [query, setQuery] = useState(startQuery);
  const [matches, setMatches] = useState<AddressSuggestion[]>([]);
  // A wider search of Google, for words like "ramen in Shibuya". It costs more, so only when asked.
  const [wide, setWide] = useState<{ words: string; places: MapsPick[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Map<string, MapsPick>>(new Map());
  const [earlier] = useState(() => earlierPlaces(owner));
  const [toast, showToast] = useToast();
  const nearRef = useRef(near); nearRef.current = near;
  const words = query.trim();
  // Each lookup costs money, so it waits for a pause.
  useEffect(() => {
    setMatches([]);
    if (words.length < 3) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => { void suggestAddresses(words, nearRef.current, controller.signal).then((list) => { if (!controller.signal.aborted) setMatches(list); }); }, 400);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [words]);
  const searchWide = async () => {
    setBusy(true);
    try {
      const found = await searchGooglePlaces(words, undefined, near, 10);
      setWide({ words, places: found.map((p) => ({ venue: { id: `google:${p.name}|${p.address}`, name: p.name, address: p.address, category: categoryOf({ type: p.type ?? 'food', tags: null, name: p.name }), source: 'external', link: null, lat: p.lat, lon: p.lon, tags: [], entityKind: 'venue' } })) });
    } catch (e) { showToast({ text: e instanceof ProviderUnavailableError ? 'Search is busy right now. Try again in a moment.' : 'Could not search. Check your connection and try again.' }); }
    finally { setBusy(false); }
  };
  const toggle = (p: MapsPick) => {
    const key = venueKey(p.venue);
    if (!picked.has(key) && picked.size >= room) { showToast({ text: 'A day holds six places.' }); return; }
    setPicked((now) => { const next = new Map(now); if (!next.delete(key)) next.set(key, p); return next; });
  };
  const row = (p: MapsPick, line = p.venue.address, Icon = MapPin) => {
    const on = taken(p.venue); const key = venueKey(p.venue);
    return <PlaceRow key={key} name={p.venue.name} line={on ? 'Already on this day' : line} thumb={icon(Icon)} on={picked.has(key)} disabled={on} onToggle={() => toggle(p)} />;
  };
  const chosen = [...picked.values()];
  const all = [...matches.flatMap(fromSuggestion), ...(wide?.words === words ? wide.places : [])];
  const found = all.filter((p, i) => all.findIndex((x) => venueKey(x.venue) === venueKey(p.venue)) === i);
  const typed = words ? ownPlace(/^\d/.test(words) ? { name: '', address: words } : { name: words, address: '' }) : null;
  const past = earlier.filter((v) => !picked.has(venueKey(v)));
  const n = picked.size;
  return <PlanPage title="Search on Maps" note={day} onBack={onBack} toast={toast}
    dock={n > 0 && <button type="button" className="btn-primary w-full shadow-2" onClick={() => onAdd(chosen)}>Add {n} {n === 1 ? 'place' : 'places'}</button>}>
    <SearchBox label="Place name or address" value={query} onChange={setQuery} />
    {!words ? <>
      {chosen.length > 0 && <section aria-label="Chosen"><SectionTitle>Chosen</SectionTitle>{chosen.map((p) => row(p))}</section>}
      {past.length > 0 && <section aria-label="Used in earlier plans"><SectionTitle>Used in earlier plans</SectionTitle>{past.map((venue) => row({ venue }))}</section>}
      {!chosen.length && !past.length && <p className="pt-4 text-muted-foreground">Find a restaurant, a park or a friend’s house. Tap as many as you need.</p>}
      {onLater && !n && <TextButton className="mt-2" onClick={onLater}>Decide the place later</TextButton>}
    </> : <>
      {found.length > 0 && <section aria-label="On the map"><SectionTitle>On the map</SectionTitle>{found.map((p) => row(p))}</section>}
      {wide?.words === words ? !wide.places.length && <p className="pt-3 text-muted-foreground">Google found nothing else. Try adding the city.</p>
        : words.length >= 3 && <TextButton disabled={busy} icon={<Search size={18} className="shrink-0" aria-hidden />} onClick={() => void searchWide()}>{busy ? 'Searching…' : `More places for “${words}”`}</TextButton>}
      {typed && <><SectionTitle>Not there?</SectionTitle>{row({ venue: typed }, 'As typed, no map pin', PenLine)}</>}
    </>}
  </PlanPage>;
}
