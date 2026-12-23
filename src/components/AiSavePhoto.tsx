import { useEffect, useState } from 'react';
import { fetchPlacePhoto, fetchVenuePhoto } from '../lib/apiKeys';
import { fetchPublicVenue, type SavedVenue } from '../lib/supabase';
import type { SharedVenue } from '../lib/aiSave';
import { cn } from '../lib/utils';
import { categoryOf } from '../lib/taxonomy';
import { CategoryIcon } from './CategoryChips';

/** Each place is looked up once while the app is open: a Google photo costs money every time it is asked for. */
const lookups = new Map<string, Promise<string | null>>();
const once = (key: string, look: () => Promise<string | null>) => {
  let found = lookups.get(key);
  if (!found) lookups.set(key, found = Promise.resolve().then(look).catch(() => null));
  return found;
};

/** Free ways first: the photo on the save, then one another save of a venue we know already has. */
async function findPhoto(venue: SharedVenue, saved?: SavedVenue): Promise<string | null> {
  if (saved?.photo_url) return saved.photo_url;
  // An address nobody confirmed could show another place.
  if (venue.lat == null || venue.lon == null) return null;
  const { knownVenueId, venueToken } = venue;
  if (knownVenueId) {
    const url = await once(`known:${knownVenueId}`, async () => (await fetchPublicVenue(knownVenueId))?.photo_url ?? null);
    if (url) return url;
  }
  if (venueToken) return once(`place:${venueToken}`, () => fetchPlacePhoto(venueToken));
  return saved ? once(`saved:${saved.id}`, () => fetchVenuePhoto(saved.id)) : null;
}

/** The venue's own photo in AI Save and Quick Share, or its category icon when there is none (founder, 22 Dec 2026). */
export function AiSavePhoto({ venue, saved, className }: { venue: SharedVenue; saved?: SavedVenue; className?: string }) {
  const [url, setUrl] = useState<string | null>(saved?.photo_url ?? null);
  useEffect(() => {
    let live = true;
    void findPhoto(venue, saved).then(found => { if (live) setUrl(found); });
    return () => { live = false; };
    // Only what decides the photo, so typing or ticking never looks again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venue.venueToken, venue.knownVenueId, venue.lat, venue.lon, saved?.id, saved?.photo_url]);
  return <span aria-hidden="true" className={cn('flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted', className)}>
    {url ? <img src={url} alt="" referrerPolicy="no-referrer" className="size-full object-cover" onError={() => setUrl(null)} />
      : <CategoryIcon category={categoryOf(venue)} size={22} />}
  </span>;
}
