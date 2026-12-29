import { useEffect, useRef, useState } from 'react';
import { Bookmark, CalendarPlus, Check, EyeOff, Flag, HelpCircle, MapPinOff, MessageCircle, Send, Shapes, Store } from 'lucide-react';
import { fetchSharedPhoto, renewPhoto, type PlacePhoto } from '../lib/apiKeys';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import type { PlaceProblem } from '../lib/placeSocial';
import { categoryOf } from '../lib/taxonomy';
import type { SavedVenue } from '../lib/supabase';
import { DrawnTick } from './DrawnTick';
import { Cover, PhotoTile } from './HomeTiles';
import { LikeButton, type Liking } from './LikeButton';
import { MoreMenu, MoreWindow, type MoreAction } from './MoreMenu';
import { PhotoCredit, fromGoogle } from './PhotoCredit';
import { PlaceReviews } from './PlaceReviews';

/** A place's likes and reviews. Missing on a paid place: it has none. */
export type Social = Liking & { id: string; reviews: number; stars: number | null };
/** Long enough to have looked at it, not only scrolled past. */
const LOOKED_MS = 700;
const PROBLEMS: { reason: PlaceProblem; label: string; hint?: string; icon: MoreAction['icon'] }[] = [
  { reason: 'kind', label: 'Wrong kind of place', hint: 'Such as a gym shown as food', icon: Shapes },
  { reason: 'not_a_place', label: 'Not somewhere to go out', hint: 'An office, a home or a joke', icon: MapPinOff },
  { reason: 'closed', label: 'It has closed', icon: Store },
  { reason: 'details', label: 'Wrong name, address or photo', icon: HelpCircle },
];

/**
 * One place in Discover's For you: its photo with its name on it, and what to do with it (founder, 27 and 28 Dec 2026). No heading over
 * it; a label on the photo only when there is something to say. Reviews open under it.
 */
export function PlacePost({ venue, label, about, credit, photoWanted, loadPhoto, google, planFirst, saved, social, onSocial, onOpen, onSave, onPlan, onShare, onHide, onProblem, onSeen, onSay }: {
  venue: SavedVenue; /** On the photo: "Sponsored", "5 people saved this". */ label?: string; /** On the photo, under the name. */ about: string;
  /** Who took it. */ credit?: { name: string; uri: string | null } | null; /** Nobody has asked Google for its photo yet. */ photoWanted?: boolean;
  /** Another way to get it, for a place straight from Google. */ loadPhoto?: () => Promise<PlacePhoto | null>; /** It comes from Google, so it says so even without a photo. */ google?: boolean;
  /** One of their own places, to go to: planning is the main button. */ planFirst?: boolean;
  saved: boolean; social?: Social; onSocial?: (change: Partial<Social>) => void; onOpen: () => void; onSave: () => void; onPlan: () => void; onShare?: () => void; /** Never again. */ onHide?: () => void;
  /** Something is wrong with the place itself. */ onProblem?: (reason: PlaceProblem) => void; /** It was looked at. */ onSeen?: () => void; /** A short message over the page. */ onSay?: (text: string, undo?: () => void, worked?: boolean) => void;
}) {
  /** It was saved already when it came on screen: no tick has to draw itself. */
  const [savedBefore] = useState(saved);
  const Icon = CATEGORY_ICONS[categoryOf(venue)], quiet = 'btn-ghost shrink-0 gap-1 px-2 text-small font-semibold min-[400px]:gap-1.5 min-[400px]:px-2.5', [reading, setReading] = useState(false), [opened, setOpened] = useState(false), [held, setHeld] = useState(false), [asking, setAsking] = useState(false), row = useRef<HTMLDivElement>(null), toggle = useRef<HTMLButtonElement>(null), whole = useRef<HTMLElement>(null);
  const [found, setFound] = useState<{ url: string; credit: { name: string; uri: string | null } | null } | null>(null), [dead, setDead] = useState(false), kept = dead ? null : venue.photo_url, url = kept ?? found?.url, by = kept ? credit : found?.credit;
  /** The kept photo no longer loads: the new one, whose photographer may be somebody else. */
  const broken = () => { if (!kept) return; setDead(true); if (!google) void renewPhoto(venue.id, !!planFirst).then((photo) => { if (photo) setFound(photo); }); };
  /** From the end of the reviews: back to the place they belong to, not wherever the page ends up without them. */
  const hide = () => { setReading(false); toggle.current?.focus({ preventScroll: true }); row.current?.scrollIntoView?.({ block: 'center', behavior: 'instant' }); };
  const seen = useRef(onSeen), getPhoto = useRef(loadPhoto); seen.current = onSeen; getPhoto.current = loadPhoto;
  useEffect(() => {
    const el = whole.current?.firstElementChild;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    let timer = 0, live = true, asked = !photoWanted;
    const look = new IntersectionObserver(([it]) => {
      window.clearTimeout(timer);
      if (it.isIntersecting) timer = window.setTimeout(() => { look.disconnect(); seen.current?.(); }, LOOKED_MS);
    }, { threshold: 0.6 });
    // Only when it is about to be seen, so a place far down the list costs nothing.
    const near = new IntersectionObserver(([it]) => {
      if (!it.isIntersecting || asked) return;
      asked = true; near.disconnect();
      void (getPhoto.current?.() ?? fetchSharedPhoto(venue.id)).then((photo) => { if (live && photo) setFound(photo); });
    }, { rootMargin: '400px' });
    look.observe(el); if (!asked) near.observe(el);
    return () => { live = false; window.clearTimeout(timer); look.disconnect(); near.disconnect(); };
  }, [venue.id, photoWanted]);
  const rated = social?.stars ? `★ ${social.stars} · ${about}` : about;
  const actions: MoreAction[] = [...(onShare && !planFirst ? [{ label: 'Share', icon: Send, onChoose: onShare }] : []),
    ...(onHide ? [{ label: 'Not for me', hint: 'It won’t come up again, and we learn from it', icon: EyeOff, onChoose: onHide }] : []),
    ...(onProblem ? [{ label: 'Something’s wrong here', hint: 'Wrong kind, closed, or not a real place', icon: Flag, onChoose: () => setAsking(true) }] : [])];
  return <article ref={whole} aria-label={venue.name} className="min-w-0">
    <PhotoTile className="h-[min(84vw,348px)]" large plain={!url} sticker={label} icon={<Icon size={56} strokeWidth={1.5} />} name={venue.name} lines={[rated]} label={`Open ${[venue.name, label, social?.stars && `${social.stars} stars`, about].filter(Boolean).join(', ')}`} onClick={onOpen} onHold={actions.length ? () => setHeld(true) : undefined}
      action={<MoreMenu label={`More for ${venue.name}`} title={venue.name} actions={actions} className="photo-round photo-chip absolute right-2 top-2 size-10 after:absolute after:-inset-0.5 after:content-['']" />}><Cover url={url} onBroken={broken} /></PhotoTile>
    {(by || google || fromGoogle(url)) && <PhotoCredit credit={by ?? null} className="mt-1 px-1" />}
    <div ref={row} className="mt-1.5 flex items-center">
      {social && <><LikeButton placeId={social.id} name={venue.name} value={social} className={`${quiet} -ml-2`} onChange={(v) => onSocial?.(v)} onProblem={(text) => onSay?.(text)} />
        <button ref={toggle} type="button" className={`${quiet} ${reading ? 'bg-muted' : ''}`} aria-expanded={reading} aria-label={`Reviews of ${venue.name}${social.reviews ? `, ${social.stars} stars from ${social.reviews}` : ', none yet'}`} onClick={() => { setOpened(true); setReading(!reading); }}>
          <MessageCircle size={19} aria-hidden /><span className="tabular-nums">Review{social.reviews > 0 && ` (${social.reviews})`}</span></button></>}
      {/* Discover, plan, create memories (founder, 28 Dec 2026): planning is one tap, not behind the dots. */}
      {planFirst ? onShare && <button type="button" className={`${quiet} -ml-2`} onClick={onShare} aria-label={`Share ${venue.name}`}><Send size={19} aria-hidden />Share</button>
        : <button type="button" className={`${quiet} ${social ? '' : '-ml-2'}`} onClick={onPlan} aria-label={`Plan ${venue.name}`}><CalendarPlus size={19} aria-hidden />Plan</button>}
      <span className="ml-auto" />
      {planFirst ? <button type="button" className="btn-primary !h-10 shrink-0 !gap-1.5 !px-5 !text-label after:absolute after:-inset-y-0.5 after:inset-x-0 after:content-['']" onClick={onPlan} aria-label={`Plan ${venue.name}`}><CalendarPlus size={18} aria-hidden />Plan it</button>
        : saved ? <span role="status" className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-muted px-3.5 text-label">{savedBefore ? <Check size={18} aria-hidden /> : <DrawnTick />}Saved</span>
        : <button type="button" className="btn-primary !h-10 shrink-0 !gap-1.5 !px-3.5 min-[400px]:!px-5 !text-label after:absolute after:-inset-y-0.5 after:inset-x-0 after:content-['']" onClick={onSave} aria-label={`Save ${venue.name}`}><Bookmark size={18} aria-hidden />Save</button>}
    </div>
    {/* Closed, it is only out of sight: a review half written is still there. */}
    {social && opened && <PlaceReviews hidden={!reading} placeId={social.id} name={venue.name} onSay={onSay} onHide={hide} onChange={(reviews, stars) => onSocial?.({ reviews, stars })} />}
    {held && <MoreWindow title={venue.name} actions={actions} onClose={() => setHeld(false)} />}
    {asking && onProblem && <MoreWindow title="What’s wrong here?" about={venue.name} actions={PROBLEMS.map(({ reason, ...rest }) => ({ ...rest, onChoose: () => onProblem(reason) }))} onClose={() => setAsking(false)} />}
  </article>;
}
