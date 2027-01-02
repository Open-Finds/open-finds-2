import type { ReactNode } from 'react';
import { CheckCircle2, Pencil, Star, Trash2 } from 'lucide-react';
import type { SavedVenue } from '../lib/supabase';
import { categoryOf } from '../lib/taxonomy';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { shortPlace } from '../lib/shortPlace';
import { cn } from '../lib/utils';
import { CheckItOut } from './CheckItOut';
import { MoreMenu } from './MoreMenu';
import { UnconfirmedAddressMark } from './UnconfirmedAddressMark';
import { VenueThumb } from './VenueThumb';
import { VenueWords } from './VenueWords';
import { kindAndPlace } from '../lib/discoverPlaces';

/** The "⋯" on a saved venue (founder, 24 Dec): edit or remove it, in a window like the Calendar's. */
export function VenueMenu({ venue, onEdit, onRemove, className }: {
  venue: SavedVenue; onEdit?: () => void; onRemove?: () => void; className?: string;
}) {
  return <MoreMenu label={`More for ${venue.name}`} title={venue.name} about={shortPlace(venue.address) || undefined} className={className} actions={[
    ...(onEdit ? [{ label: 'Edit venue', icon: Pencil, onChoose: onEdit }] : []),
    ...(onRemove ? [{ label: 'Remove venue', icon: Trash2, danger: true, onChoose: onRemove }] : [])]} />;
}

/** A venue's name on a label: two lines before it is cut (founder, 26 Dec 2026). */
export function VenueLabel({ name, className }: { name: string; className?: string }) {
  return <span className={cn('venue-label look-heading', className)}>
    <span className="line-clamp-2">{name}</span>
  </span>;
}

/**
 * A saved venue, with the same words on its photo as in For you and Quick Find (founder, 28 Dec 2026): its name, then what it is and
 * where. "⋯" and Check it out are on it too, and what is only the owner's: Visited and their stars. `small` is for two across. Without a
 * photo it is a soft purple tile with the category's icon.
 */
export function VenuePhotoCard({ venue, small = false, canFetch = true, distance, onOpen, onEdit, onRemove, hideLink = false, children }: {
  venue: SavedVenue;
  small?: boolean;
  /** Only the owner's own venues look up a photo. */
  canFetch?: boolean;
  distance?: string | null;
  /** Omitted while choosing venues: the tick box around the card takes the tap. */
  onOpen?: () => void;
  onEdit?: () => void;
  onRemove?: () => void;
  hideLink?: boolean;
  /** Under the address, e.g. Save to my venues. */
  children?: ReactNode;
}) {
  const category = categoryOf(venue);
  const Icon = CATEGORY_ICONS[category];
  const chip = cn('photo-chip inline-flex items-center gap-1 rounded-full text-xs font-bold', small ? 'px-2 py-1' : 'px-3 py-1.5');
  return (
    <div className={cn('photo-card relative isolate min-w-0 overflow-hidden', small ? 'aspect-[24/25]' : 'aspect-[7/6]')}>
      <VenueThumb venueId={venue.id} type={venue.type} photoUrl={venue.photo_url} checked={!!venue.photo_checked_at} canFetch={canFetch}
        className="photo-card-thumb absolute inset-0 -z-10 size-full rounded-none"
        fallback={<Icon size={small ? 32 : 52} className={cn('text-ai', small ? 'mb-9' : 'mb-14')} aria-hidden />} />
      {/* The whole card opens the venue; the dots and the link sit above this button. */}
      {onOpen && <button type="button" onClick={onOpen} aria-label={distance ? `${venue.name}, ${distance}` : venue.name}
        className="absolute inset-0 rounded-[inherit] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" />}
      <div className={cn('pointer-events-none absolute flex flex-wrap gap-1.5', small ? 'left-2 right-12 top-2' : 'left-3 right-16 top-4')}>
        {/* Visited and the rating are the owner's own; other members don't see them. */}
        {!small && canFetch && venue.visited && <span className={chip}><CheckCircle2 size={13} aria-hidden />Visited</span>}
        {!small && canFetch && venue.rating && <span className={chip}><Star size={13} fill="currentColor" aria-hidden />{venue.rating}/5</span>}
      </div>
      <VenueMenu venue={venue} onEdit={onEdit} onRemove={onRemove} className={cn("photo-round photo-chip absolute size-10 after:absolute after:-inset-0.5 after:content-['']", small ? 'right-1 top-1' : 'right-2 top-2')} />
      <div className={cn('pointer-events-none absolute', small ? 'inset-x-2 bottom-2' : 'inset-x-3.5 bottom-3.5')}>
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0 flex-1"><VenueWords small={small} name={venue.name} line={<>{small && distance ? distance : [kindAndPlace(venue), !small && distance].filter(Boolean).join(' · ')}{!small && (venue.lat == null || venue.lon == null) && <UnconfirmedAddressMark />}</>} /></div>
          {/* On a small one it is on the venue's page (founder, 25 Dec). */}
          {!small && !hideLink && <CheckItOut link={venue.link} variant="pill"
            className="pointer-events-auto relative shrink-0 font-bold after:absolute after:-inset-x-1 after:-inset-y-2 after:content-['']" />}
        </div>
        {children && <div className="pointer-events-auto w-fit">{children}</div>}
      </div>
    </div>
  );
}
