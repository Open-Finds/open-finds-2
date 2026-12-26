import { Bookmark, CalendarDays, Check, Clock, MapPin, Navigation } from 'lucide-react';
import { mapsDirectionsUrl, mapsPlace } from '../lib/maps';
import { popUpDays, type Pick } from '../lib/picks';
import { localDate } from '../lib/planner';
import { FullPage } from './FullPage';
import { Cover } from './HomeTiles';

/** A pop-up or one of Our picks: what it is and when, then save it or plan it. */
export function PickPage({ pick, saved, onBack, onSave, onPlan }: { pick: Pick; saved: boolean; onBack: () => void; onSave: () => void; onPlan: () => void }) {
  const { venue, about, from, hours, sample } = pick, maps = sample ? null : mapsDirectionsUrl([mapsPlace(venue)], null);
  return <FullPage title={venue.name} onBack={onBack} footer={<div className="flex gap-2">
    {saved ? <p role="status" className="flex h-12 flex-1 items-center justify-center gap-2 font-semibold"><Check size={18} className="text-success" aria-hidden />Saved</p>
      : <button type="button" className="btn-outline flex-1 text-info" onClick={onSave}><Bookmark size={18} aria-hidden />Save</button>}
    <button type="button" className="btn-primary flex-1" onClick={onPlan}>Plan it</button></div>}>
    <div className="relative mt-3 h-60 overflow-hidden rounded-lg bg-muted"><Cover url={venue.photo_url} />
      <span className="photo-chip absolute left-3 top-3 rounded-full px-3 py-1 text-small font-semibold">{[from ? 'Pop-up' : 'Sponsored', sample && 'Sample'].filter(Boolean).join(' · ')}</span></div>
    {about && <p className="mt-4">{about}</p>}
    <ul className="mt-4 grid gap-3">
      {from && <li className="flex items-center gap-3"><CalendarDays size={20} className="shrink-0 text-info" aria-hidden />{popUpDays(pick, localDate())}</li>}
      {hours && <li className="flex items-center gap-3"><Clock size={20} className="shrink-0 text-info" aria-hidden />{hours}</li>}
      <li className="flex items-center gap-3"><MapPin size={20} className="shrink-0 text-info" aria-hidden />{venue.address}</li>
    </ul>
    {maps && <a className="btn-outline btn-sm mt-4" href={maps} target="_blank" rel="noreferrer"><Navigation size={16} aria-hidden />Directions</a>}
    {!from && <p className="mt-4 text-small text-muted-foreground">This venue pays to be in Our picks.</p>}
    {sample && <p className="mt-4 text-small text-muted-foreground">This is a made-up example to show how the page works. It is only in the test app.</p>}
  </FullPage>;
}
