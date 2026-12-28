import { useRef, useState, type ReactNode } from 'react';
import { Bookmark, CalendarPlus, Check, EyeOff, MessageCircle, Send } from 'lucide-react';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { categoryOf } from '../lib/taxonomy';
import type { SavedVenue } from '../lib/supabase';
import { Cover, PhotoTile } from './HomeTiles';
import { LikeButton, type Liking } from './LikeButton';
import { MoreMenu, MoreWindow, type MoreAction } from './MoreMenu';
import { PlaceReviews } from './PlaceReviews';

/** A place's likes and reviews. Missing on a paid place: it has none. */
export type Social = Liking & { id: string; reviews: number; stars: number | null };

/** One place in Discover's For you: why it is here, its photo, and what to do with it (founder, 27 Dec 2026). Reviews open under it. */
export function PlacePost({ venue, face, title, line, about, badge, saved, social, onSocial, onOpen, onSave, onPlan, onShare, onHide, onSay }: {
  venue: SavedVenue; face: ReactNode; title: string; line: string; /** On the photo, under the name. */ about: string; /** "Sponsored". */ badge?: string;
  saved: boolean; social?: Social; onSocial?: (change: Partial<Social>) => void; onOpen: () => void; onSave: () => void; onPlan: () => void; onShare?: () => void; /** Never again. */ onHide?: () => void; /** A short message over the page. */ onSay?: (text: string, undo?: () => void) => void;
}) {
  const Icon = CATEGORY_ICONS[categoryOf(venue)], quiet = 'btn-ghost shrink-0 gap-1.5 px-2.5 text-small font-semibold', [reading, setReading] = useState(false), [opened, setOpened] = useState(false), [held, setHeld] = useState(false), row = useRef<HTMLDivElement>(null), toggle = useRef<HTMLButtonElement>(null);
  /** From the end of the reviews: back to the place they belong to, not wherever the page ends up without them. */
  const hide = () => { setReading(false); toggle.current?.focus({ preventScroll: true }); row.current?.scrollIntoView?.({ block: 'center', behavior: 'instant' }); };
  const rated = social?.stars ? `★ ${social.stars} · ${about}` : about;
  const actions: MoreAction[] = [{ label: 'Plan it', hint: 'Put it in a plan with friends', icon: CalendarPlus, onChoose: onPlan }, ...(onShare ? [{ label: 'Share', icon: Send, onChoose: onShare }] : []),
    ...(onHide ? [{ label: 'Not for me', hint: 'It won’t come up again, and we learn from it', icon: EyeOff, onChoose: onHide }] : [])];
  return <article aria-label={venue.name} className="min-w-0">
    <div className="mb-2 flex min-h-10 items-center gap-2.5">{face}
      <p className="min-w-0 flex-1 text-small"><strong className="block [overflow-wrap:anywhere]">{title}</strong><span className="block text-muted-foreground">{line}</span></p>
      {badge && <span className="shrink-0 rounded-full bg-foreground px-3 py-1 text-small font-semibold text-background">{badge}</span>}</div>
    <PhotoTile className="h-[min(84vw,348px)]" large plain={!venue.photo_url} icon={<Icon size={56} strokeWidth={1.5} />} name={venue.name} lines={[rated]} label={`Open ${venue.name}, ${social?.stars ? `${social.stars} stars, ` : ''}${about}`} onClick={onOpen} onHold={() => setHeld(true)}><Cover url={venue.photo_url} /></PhotoTile>
    <div ref={row} className="mt-2 flex items-center">
      {social ? <><LikeButton placeId={social.id} name={venue.name} value={social} className={`${quiet} -ml-2.5`} onChange={(v) => onSocial?.(v)} onProblem={(text) => onSay?.(text)} />
        <button ref={toggle} type="button" className={`${quiet} ${reading ? 'bg-muted' : ''}`} aria-expanded={reading} aria-label={`Reviews of ${venue.name}${social.reviews ? `, ${social.stars} stars from ${social.reviews}` : ', none yet'}`} onClick={() => { setOpened(true); setReading(!reading); }}>
          <MessageCircle size={19} aria-hidden /><span className="tabular-nums">Review{social.reviews > 0 && ` (${social.reviews})`}</span></button></>
        : <button type="button" className={`${quiet} -ml-2.5`} onClick={onPlan} aria-label={`Plan ${venue.name}`}><CalendarPlus size={18} aria-hidden />Plan it</button>}
      <span className="ml-auto" />
      {social && <MoreMenu label={`More for ${venue.name}`} title={venue.name} actions={actions} className="mr-1" />}
      {saved ? <span role="status" className="flex h-10 shrink-0 items-center gap-2 rounded-full bg-muted px-4 text-label"><Check size={18} aria-hidden />Saved</span>
        : <button type="button" className="btn-primary !h-10 shrink-0 !px-4 min-[400px]:!px-5 !text-label after:absolute after:-inset-y-0.5 after:inset-x-0 after:content-['']" onClick={onSave} aria-label={`Save ${venue.name}`}><Bookmark size={18} aria-hidden />Save</button>}
    </div>
    {/* Closed, it is only out of sight: a review half written is still there. */}
    {social && opened && <PlaceReviews hidden={!reading} placeId={social.id} name={venue.name} onSay={onSay} onHide={hide} onChange={(reviews, stars) => onSocial?.({ reviews, stars })} />}
    {held && <MoreWindow title={venue.name} actions={actions} onClose={() => setHeld(false)} />}
  </article>;
}
