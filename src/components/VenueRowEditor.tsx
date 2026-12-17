import { useState } from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { searchGooglePlaces } from '../lib/apiKeys';
import { quietLocation } from '../lib/geolocation';
import type { VenueRow } from '../lib/aiSave';

type Place = Awaited<ReturnType<typeof searchGooglePlaces>>[number];

/**
 * Edit one venue in a list before saving it: pick the right place from Google Maps, or fix the name and address by hand.
 * Either way it stops being the venue The Unsaved already knew (knownVenueId), or the save would keep the old one.
 * A picked place is confirmed; typed changes are not, so they save with the warning mark.
 */
export function VenueRowEditor({ row, attemptId, onDone, onCancel }: {
  row: VenueRow;
  attemptId?: string;
  onDone: (row: VenueRow) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(row.venue.name);
  const [address, setAddress] = useState(row.venue.address);
  const [places, setPlaces] = useState<Place[]>();
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');

  const search = async () => {
    const query = [name.trim(), address.trim()].filter(Boolean).join(', ').slice(0, 200);
    if (!query || searching) return;
    setSearching(true);
    setError('');
    try {
      // Ranked near the phone when location is already allowed (never asks).
      setPlaces(await searchGooglePlaces(query, attemptId, await quietLocation()));
    } catch {
      setError('Search is not available right now. Try again, or type the address.');
    } finally {
      setSearching(false);
    }
  };

  const pick = (place: Place) => onDone({
    verified: true,
    venue: { ...row.venue, name: place.name, address: place.address, type: place.type ?? row.venue.type,
      lat: place.lat, lon: place.lon, venueToken: place.venueToken, knownVenueId: undefined, mentioned: undefined },
  });

  const done = () => {
    if (name.trim() === row.venue.name && address.trim() === row.venue.address) return onCancel();
    onDone({
      verified: false,
      venue: { ...row.venue, name: name.trim(), address: address.trim(), lat: null, lon: null, venueToken: undefined, knownVenueId: undefined, mentioned: undefined },
    });
  };

  return <div className="grid gap-2" role="group" aria-label={`Edit ${row.venue.name}`}>
    <label className="grid gap-1 text-sm">Venue name<Input maxLength={200} value={name} onChange={event => setName(event.target.value)} /></label>
    <label className="grid gap-1 text-sm">Address<Input maxLength={500} value={address} onChange={event => setAddress(event.target.value)} /></label>
    <Button type="button" variant="outline" disabled={searching || !(name.trim() || address.trim())} onClick={() => void search()}>
      {searching ? 'Searching…' : 'Search Google Maps'}
    </Button>
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    {places && (places.length ? <div className="grid gap-2">
      {places.map((place, index) => <Button key={index} type="button" variant="outline" className="h-auto justify-start whitespace-normal py-2 text-left"
        onClick={() => pick(place)}>
        <span className="grid min-w-0"><span className="look-heading break-words font-semibold">{place.name}</span>
          <span className="break-words text-muted-foreground">{place.address}</span></span>
      </Button>)}
    </div> : <p className="text-small text-muted-foreground">No places found. Try adding the suburb or city.</p>)}
    <div className="grid grid-cols-2 gap-2">
      <Button type="button" variant="secondary" disabled={!name.trim() || !address.trim()} onClick={done}>Done</Button>
      <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
    </div>
  </div>;
}
