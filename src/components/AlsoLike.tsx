import { useEffect, useMemo, useState } from 'react';
import { Loader2, LocateFixed } from 'lucide-react';
import { alsoLike, asVenue, markSuggestionsSeen, suggestionsSeen, takeTurns } from '../lib/alsoLike';
import { locateUser, quietLocation, type Coord } from '../lib/geolocation';
import { distanceLabel, roughOrigin } from '../lib/quickFind';
import { fetchSuggestedVenues, type SavedVenue } from '../lib/supabase';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { categoryOf } from '../lib/taxonomy';
import { suburbOf } from '../lib/venuePage';
import { VenueThumb } from './VenueThumb';

/**
 * "You might also like": venues of the same category, closest to the person first. Their location is
 * used straight away only if already allowed; until then it's places near this venue, and a button.
 * Hidden when there is nothing to suggest. Which ones show takes turns (takeTurns).
 */
export function AlsoLike({ venue, saved, onOpen }: { venue: SavedVenue; saved: SavedVenue[]; onOpen: (v: SavedVenue) => void }) {
  // undefined: still checking. null: location not allowed (yet).
  const [me, setMe] = useState<Coord | null | undefined>(undefined);
  const [shared, setShared] = useState<SavedVenue[] | null>(null);
  const [asking, setAsking] = useState(false);
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState('');
  // Read once, so the list doesn't change while this page is open.
  const [seen] = useState(suggestionsSeen);

  useEffect(() => {
    let live = true;
    void quietLocation().then((coord) => { if (live) setMe((now) => now ?? coord); });
    return () => { live = false; };
  }, []);

  const origin: Coord | null = me ?? (venue.lat != null && venue.lon != null ? { lat: venue.lat, lon: venue.lon } : null);
  const ready = me !== undefined;
  const lat = ready ? origin?.lat : undefined, lon = ready ? origin?.lon : undefined;
  const category = categoryOf(venue);
  const CategoryIcon = CATEGORY_ICONS[category];
  useEffect(() => {
    setShared(null);
    if (lat === undefined || lon === undefined) return;
    let live = true;
    // Suggestions are an extra: if they can't be read, the person's own saves still show.
    fetchSuggestedVenues(roughOrigin({ lat, lon }), category).then((rows) => rows.map(asVenue)).catch(() => [])
      .then((rows) => { if (live) setShared(rows); });
    return () => { live = false; };
  }, [lat, lon, category]);

  const locate = async () => {
    setAsking(true); setError('');
    try { setMe(roughOrigin(await locateUser())); setAsked(true); }
    catch { setError('Could not get your location. Check that location is allowed for The Unsaved.'); }
    finally { setAsking(false); }
  };

  const picks = useMemo(() => (shared && lat !== undefined && lon !== undefined
    ? takeTurns(alsoLike(venue, saved, shared, { lat, lon }), seen) : []), [venue, saved, shared, lat, lon, seen]);
  useEffect(() => { if (picks.length) markSuggestionsSeen(picks.map((p) => p.venue)); }, [picks]);

  if (!ready || (origin && !shared)) return null;
  // Nothing nearby: no section, unless they've just asked (an answer) or we have no idea where to look (the button).
  if (!picks.length && origin && !asked) return null;

  return (
    <section aria-labelledby="also-like" className="mt-7">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <h2 id="also-like" className="text-heading font-bold">You might also like</h2>
          {picks.length > 0 && <p className="text-small text-muted-foreground">{me ? 'Closest to you' : 'Near this place'}</p>}
        </div>
        {!me && <button type="button" onClick={() => void locate()} disabled={asking}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-small font-semibold text-info hover:bg-info-soft disabled:opacity-60">
          {asking ? <Loader2 size={16} aria-hidden className="animate-spin" /> : <LocateFixed size={16} aria-hidden />}Use my location
        </button>}
      </div>
      {error && <p role="alert" className="mt-1 text-small text-destructive-text">{error}</p>}
      {!picks.length && me && <p role="status" className="mt-2 text-small text-muted-foreground">No similar places near you yet.</p>}
      {picks.length > 0 && <ul className="-mx-4 mt-3 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:scroll-px-6 sm:px-6">
        {picks.map(({ venue: v, km }) => (
          <li key={v.id} className="w-40 shrink-0 snap-start">
            <button type="button" onClick={() => onOpen(v)} className="block w-full rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-lg bg-muted text-3xl">
                <CategoryIcon size={30} className="text-info" aria-hidden />
                <VenueThumb venueId={v.id} type={v.type} photoUrl={v.photo_url} checked canFetch={false} className="absolute inset-0 size-full rounded-none" />
              </span>
              <span className="look-heading mt-2 block truncate text-small font-bold">{v.name}</span>
              <span className="block truncate text-small tabular-nums text-muted-foreground">{distanceLabel(km)} · {suburbOf(v.address)}</span>
            </button>
          </li>
        ))}
      </ul>}
    </section>
  );
}
