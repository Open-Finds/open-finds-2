import { useState, type ReactNode } from 'react';
import { CheckCircle2, MapPin, MoreHorizontal, Pencil, Star, Trash2 } from 'lucide-react';
import type { SavedVenue } from '../lib/supabase';
import { CATEGORY_LABELS, categoryOf } from '../lib/taxonomy';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { shortPlace, suburbOf } from '../lib/shortPlace';
import { cn } from '../lib/utils';
import { CheckItOut } from './CheckItOut';
import { UnconfirmedAddressMark } from './UnconfirmedAddressMark';
import { VenueThumb } from './VenueThumb';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/** The "⋯" on a saved venue (founder, 24 Dec): edit or remove it, in a window like the Calendar's. */
export function VenueMenu({ venue, onEdit, onRemove, className }: {
  venue: SavedVenue; onEdit?: () => void; onRemove?: () => void; className?: string;
}) {
  const [open, setOpen] = useState(false);
  if (!onEdit && !onRemove) return null;
  const choose = (action: () => void) => () => { setOpen(false); action(); };
  const row = 'flex min-h-14 w-full items-center gap-3 rounded-md px-2 text-left text-body transition-colors hover:bg-muted';
  return <>
    <button type="button" aria-label={`More for ${venue.name}`} aria-haspopup="dialog" onClick={() => setOpen(true)}
      className={cn('grid size-11 shrink-0 place-items-center rounded-full', className)}><MoreHorizontal size={20} aria-hidden /></button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="pr-8 [overflow-wrap:anywhere]">{venue.name}</DialogTitle>
          <DialogDescription>{shortPlace(venue.address)}</DialogDescription>
        </DialogHeader>
        <ul className="-mx-2 divide-y divide-border">
          {onEdit && <li><button type="button" className={row} onClick={choose(onEdit)}><Pencil size={20} aria-hidden className="shrink-0 text-info" />Edit venue</button></li>}
          {onRemove && <li><button type="button" className={cn(row, 'text-destructive-text')} onClick={choose(onRemove)}><Trash2 size={20} aria-hidden className="shrink-0" />Remove venue</button></li>}
        </ul>
      </DialogContent>
    </Dialog>
  </>;
}

/** A venue's name on the tilted purple label. The label is as tall as the plain name was (founder, 24 Dec). */
export function VenueLabel({ name, lines = 1, className }: { name: string; lines?: 1 | 2; className?: string }) {
  return <span className={cn('venue-label look-heading', className)}>
    <span className={lines === 1 ? 'block truncate' : 'line-clamp-2'}>{name}</span>
  </span>;
}

/**
 * A saved venue with everything on its photo (founder, 24 Dec): category, "⋯", the name on a purple label,
 * the address, and Check it out level with it. `small`, for two across, has only the name and suburb, on one
 * line. Without a photo it is a soft purple tile with the category's icon.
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
        fallback={<Icon size={small ? 32 : 52} className={cn('text-ai-soft-foreground', small ? 'mb-9' : 'mb-14')} aria-hidden />} />
      {/* The whole card opens the venue; the dots and the link sit above this button. */}
      {onOpen && <button type="button" onClick={onOpen} aria-label={distance ? `${venue.name}, ${distance}` : venue.name}
        className="absolute inset-0 rounded-[inherit] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" />}
      <div className={cn('pointer-events-none absolute flex flex-wrap gap-1.5', small ? 'left-2 right-12 top-2' : 'left-3 right-16 top-4')}>
        <span className={chip}><Icon size={13} aria-hidden />{CATEGORY_LABELS[category]}</span>
        {/* Visited and the rating are the owner's own; other members don't see them. */}
        {!small && canFetch && venue.visited && <span className={chip}><CheckCircle2 size={13} aria-hidden />Visited</span>}
        {!small && canFetch && venue.rating && <span className={chip}><Star size={13} fill="currentColor" aria-hidden />{venue.rating}/5</span>}
      </div>
      <VenueMenu venue={venue} onEdit={onEdit} onRemove={onRemove} className={cn('photo-chip absolute', small ? 'right-1 top-1 size-10' : 'right-2.5 top-2.5')} />
      <div className={cn('pointer-events-none absolute', small ? 'inset-x-2 bottom-2' : 'inset-x-3.5 bottom-3.5')}>
        {small
          // Name and suburb on one line, and no link (founder, 25 Dec): the link is on the venue's page.
          ? <div className="flex items-center gap-1.5">
            <VenueLabel name={venue.name} className="venue-label-small min-w-0" />
            <p className="min-w-14 shrink-[99] truncate text-xs font-medium tabular-nums">{distance ?? suburbOf(venue.address)}</p>
          </div>
          : <>
            <VenueLabel name={venue.name} lines={2} className="venue-label-large" />
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1 basis-32 text-small">
                <p className="flex items-start gap-1.5"><MapPin size={14} className="mt-[3px] shrink-0" aria-hidden />
                  <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">{venue.address}</span>
                  {(venue.lat == null || venue.lon == null) && <UnconfirmedAddressMark />}</p>
                {distance && <p className="font-bold tabular-nums">{distance} away</p>}
              </div>
              {!hideLink && <CheckItOut link={venue.link} variant="pill"
                className="pointer-events-auto relative shrink-0 font-bold after:absolute after:-inset-x-1 after:-inset-y-2 after:content-['']" />}
            </div>
          </>}
        {children && <div className="pointer-events-auto w-fit">{children}</div>}
      </div>
    </div>
  );
}
