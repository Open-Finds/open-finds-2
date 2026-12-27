import type { ReactNode } from 'react';
import { Bookmark, CalendarPlus, Check, Send } from 'lucide-react';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { categoryOf } from '../lib/taxonomy';
import type { SavedVenue } from '../lib/supabase';
import { Cover, PhotoTile } from './HomeTiles';

/** One place in Discover's feed: why it is here, its photo, and what to do with it (founder, 27 Dec 2026). */
export function PlacePost({ venue, face, title, line, about, badge, saved, onOpen, onSave, onPlan, onShare }: {
  venue: SavedVenue; face: ReactNode; title: string; line: string; /** On the photo, under the name. */ about: string; /** "Sponsored". */ badge?: string;
  saved: boolean; onOpen: () => void; onSave: () => void; onPlan: () => void; /** Missing: it has no page to send. */ onShare?: () => void;
}) {
  const Icon = CATEGORY_ICONS[categoryOf(venue)], quiet = 'btn-ghost gap-1.5 px-3 text-small font-semibold';
  return <article aria-label={venue.name} className="min-w-0">
    <div className="mb-2 flex min-h-10 items-center gap-2.5">{face}
      <p className="min-w-0 flex-1 text-small"><strong className="block [overflow-wrap:anywhere]">{title}</strong><span className="block text-muted-foreground">{line}</span></p>
      {badge && <span className="shrink-0 rounded-full bg-foreground px-3 py-1 text-small font-semibold text-background">{badge}</span>}</div>
    <PhotoTile className="h-[min(84vw,348px)]" large plain={!venue.photo_url} icon={<Icon size={56} strokeWidth={1.5} />} name={venue.name} lines={[about]} label={`Open ${venue.name}, ${about}`} onClick={onOpen}><Cover url={venue.photo_url} /></PhotoTile>
    <div className="mt-2 flex items-center">
      <button type="button" className={`${quiet} -ml-3`} onClick={onPlan} aria-label={`Plan ${venue.name}`}><CalendarPlus size={18} aria-hidden />Plan it</button>
      {onShare && <button type="button" className={quiet} onClick={onShare} aria-label={`Share ${venue.name}`}><Send size={18} aria-hidden />Share</button>}
      {saved ? <span role="status" className="ml-auto flex h-10 items-center gap-2 rounded-full bg-muted px-4 text-label"><Check size={18} aria-hidden />Saved</span>
        : <button type="button" className="btn-primary ml-auto !h-10 !px-5 !text-label after:absolute after:-inset-y-0.5 after:inset-x-0 after:content-['']" onClick={onSave} aria-label={`Save ${venue.name}`}><Bookmark size={18} aria-hidden />Save</button>}
    </div>
  </article>;
}
