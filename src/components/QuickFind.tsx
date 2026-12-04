import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Navigation, RefreshCw } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './ui/sheet';
import { VenueThumb } from './VenueThumb';
import { fetchPlacePhoto, searchGooglePlaces, type GooglePlaceChoice } from '../lib/apiKeys';
import { locateUser, type Coord } from '../lib/geolocation';
import { mapsDirectionsUrl } from '../lib/maps';
import { QUICK_CATEGORIES, distanceLabel, googlePicks, kmFrom, roughOrigin, savedPicks } from '../lib/quickFind';
import type { SavedVenue } from '../lib/supabase';
import type { Category } from '../lib/taxonomy';

type GoogleState = { status: 'idle' | 'loading' } | { status: 'ready'; places: GooglePlaceChoice[] } | { status: 'error'; message: string };

/**
 * Quick Find: an overlay over Home. Pick one category; the left card is the nearest place you saved,
 * the right card is the nearest new place from Google. One Google search per category (rate-limited
 * by resolve-place); "Another" steps through what that search already returned.
 */
export function QuickFind({ open, onClose, saved, userId, onPlan }: {
  open: boolean;
  onClose: () => void;
  saved: SavedVenue[];
  userId: string | undefined;
  onPlan: (venue: SavedVenue) => void;
}) {
  const [category, setCategory] = useState<Category | null>(null);
  const [origin, setOrigin] = useState<Coord | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [google, setGoogle] = useState<GoogleState>({ status: 'idle' });
  const [savedIndex, setSavedIndex] = useState(0);
  const [googleIndex, setGoogleIndex] = useState(0);
  // Searches already made this visit, so switching back to a category costs nothing.
  const cache = useRef(new Map<Category, GooglePlaceChoice[]>());
  const request = useRef(0);
  // Google photos already fetched this visit (one paid lookup per place shown, never repeated).
  const photos = useRef(new Map<string, Promise<string | null>>());

  useEffect(() => {
    if (open) return;
    setCategory(null);
    setGoogle({ status: 'idle' });
  }, [open]);

  const pick = async (id: Category) => {
    const mine = ++request.current;
    setCategory(id);
    setSavedIndex(0);
    setGoogleIndex(0);
    const cached = cache.current.get(id);
    if (cached) { setGoogle({ status: 'ready', places: cached }); return; }
    setGoogle({ status: 'loading' });
    let here = origin;
    if (!here) {
      try {
        here = await locateUser();
        if (mine !== request.current) return;
        setOrigin(here);
        setLocationError(null);
      } catch (e) {
        if (mine !== request.current) return;
        const message = e instanceof Error ? e.message.replace(/ Enter a suburb or postcode instead\.?| or enter a suburb or postcode\.?/, '') : 'Could not get your location.';
        setLocationError(message);
        setGoogle({ status: 'error', message: 'Turn on location to find new places near you.' });
        return;
      }
    }
    const search = QUICK_CATEGORIES.find((c) => c.id === id)!.search;
    try {
      const places = await searchGooglePlaces(search, undefined, roughOrigin(here));
      if (mine !== request.current) return;
      cache.current.set(id, places);
      setGoogle({ status: 'ready', places });
    } catch {
      if (mine !== request.current) return;
      setGoogle({ status: 'error', message: 'Google search is busy right now. Try again in a minute.' });
    }
  };

  const savedList = category ? savedPicks(saved, category, origin) : [];
  const googleList = google.status === 'ready' ? googlePicks(google.places, saved, origin) : [];
  const mySpot = savedList.length ? savedList[savedIndex % savedList.length] : null;
  const newSpot = googleList.length ? googleList[googleIndex % googleList.length] : null;
  const label = QUICK_CATEGORIES.find((c) => c.id === category);

  return (
    <Sheet open={open} onOpenChange={(value) => !value && onClose()}>
      <SheetContent side="bottom" className="h-[92dvh] lg:mx-auto lg:max-w-2xl">
        <SheetHeader className="pr-10 text-left">
          {category ? (
            <button type="button" className="btn-ghost btn-sm -ml-2 w-fit" onClick={() => { request.current++; setCategory(null); }}>
              <ArrowLeft size={16} aria-hidden />Categories
            </button>
          ) : null}
          <SheetTitle className="text-title">{label ? `${label.emoji} ${label.label} near you` : 'Quick Find'}</SheetTitle>
          <SheetDescription className="text-small text-muted-foreground">
            {category ? 'One of yours, one new. Tap Another to see the next one.' : 'What are you after?'}
          </SheetDescription>
        </SheetHeader>

        {!category ? (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {QUICK_CATEGORIES.map((c) => (
              <button key={c.id} type="button" onClick={() => void pick(c.id)}
                className="flex min-h-[88px] flex-col items-center justify-center gap-1 rounded-lg border border-border bg-card p-3 text-body shadow-1 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className="text-[28px] leading-none" aria-hidden>{c.emoji}</span>
                <span className="text-label">{c.label}</span>
              </button>
            ))}
          </div>
        ) : (
          <>
            {locationError && <p role="status" className="mt-3 text-small text-muted-foreground">{locationError} Showing your saved spots without distances.</p>}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <section aria-label="From your saved places" className="flex min-w-0 flex-col rounded-lg border border-border bg-card shadow-1">
                <SideLabel text="Your saved" />
                {mySpot ? (
                  <PlaceCard
                    name={mySpot.name} address={mySpot.address} distance={distanceLabel(kmFrom(origin, mySpot))}
                    image={<VenueThumb venueId={mySpot.id} type={mySpot.type} photoUrl={mySpot.photo_url} checked={!!mySpot.photo_checked_at}
                      canFetch={mySpot.user_id === userId} className="size-full rounded-none" />}
                    emoji={label!.emoji}
                    more={savedList.length > 1 ? () => setSavedIndex((i) => i + 1) : undefined}
                    extra={<button type="button" className="btn-outline btn-sm w-full" onClick={() => onPlan(mySpot)}>Plan it <ArrowRight size={15} aria-hidden /></button>}
                  />
                ) : <Empty text={`No saved ${label!.label.toLowerCase()} spots yet.`} />}
              </section>

              <section aria-label="New from Google" className="flex min-w-0 flex-col rounded-lg border border-border bg-card shadow-1">
                <SideLabel text="New on Google" />
                {google.status === 'loading' || google.status === 'idle' ? (
                  <p role="status" className="p-3 text-small text-muted-foreground">Looking nearby…</p>
                ) : google.status === 'error' ? (
                  <div className="p-3">
                    <p role="alert" className="text-small text-muted-foreground">{google.message}</p>
                    <button type="button" className="btn-outline btn-sm mt-2 w-full" onClick={() => void pick(category)}><RefreshCw size={15} aria-hidden />Try again</button>
                  </div>
                ) : newSpot ? (
                  <PlaceCard
                    name={newSpot.name} address={newSpot.address} distance={distanceLabel(kmFrom(origin, newSpot))}
                    image={newSpot.venueToken ? <GooglePhoto key={newSpot.venueToken} token={newSpot.venueToken} cache={photos.current} /> : undefined}
                    emoji={label!.emoji}
                    more={googleList.length > 1 ? () => setGoogleIndex((i) => i + 1) : undefined}
                  />
                ) : <Empty text="Nothing new found nearby." />}
              </section>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** The Google place's photo, fetched only when its card is shown. The emoji stays underneath if there is none. */
function GooglePhoto({ token, cache }: { token: string; cache: Map<string, Promise<string | null>> }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (!cache.has(token)) cache.set(token, fetchPlacePhoto(token));
    void cache.get(token)!.then((found) => { if (live) setUrl(found); });
    return () => { live = false; };
  }, [token, cache]);
  if (!url) return null;
  return <img src={url} alt="" referrerPolicy="no-referrer" className="size-full object-cover" onError={() => setUrl(null)} />;
}

function SideLabel({ text }: { text: string }) {
  return <p className="border-b border-border px-3 py-2 text-caption text-muted-foreground">{text}</p>;
}

function Empty({ text }: { text: string }) {
  return <p className="p-3 text-small text-muted-foreground">{text}</p>;
}

function PlaceCard({ name, address, distance, image, emoji, more, extra }: {
  name: string; address: string; distance: string | null; image?: React.ReactNode; emoji: string;
  more?: () => void; extra?: React.ReactNode;
}) {
  const directions = mapsDirectionsUrl([`${name}, ${address}`]);
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-muted">
        <span className="text-[36px]" aria-hidden>{emoji}</span>
        {image && <div className="absolute inset-0">{image}</div>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1 p-3">
        <h3 className="text-subheading break-words">{name}</h3>
        {distance && <p className="text-label tabular-nums text-primary-text">{distance} away</p>}
        <p className="line-clamp-2 text-small text-muted-foreground">{address}</p>
        <div className="mt-auto flex flex-col gap-2 pt-2">
          {extra}
          {directions && <a className="btn-outline btn-sm w-full" href={directions} target="_blank" rel="noreferrer"><Navigation size={15} aria-hidden />Directions</a>}
          {more && <button type="button" className="btn-ghost btn-sm w-full" onClick={more}><RefreshCw size={15} aria-hidden />Another</button>}
        </div>
      </div>
    </div>
  );
}
